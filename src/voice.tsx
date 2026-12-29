import { ExpoSpeechRecognitionModule as Speech, useSpeechRecognitionEvent } from "expo-speech-recognition";
import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { joinSpeech } from "./foods";
import { Button, Field, Label, Link, row } from "./ui";

const canListen = () => { try { return Speech.isRecognitionAvailable(); } catch { return false; } };
// The phone cannot do it alone: this language is not downloaded, or not offered.
const needsApple = ["service-not-allowed", "language-not-supported", "not-allowed"];

/** Listens for what was eaten. The words stay in a box, so a misheard one can be fixed by hand. */
export function SayFood({ names, find, close }: { names: string[]; find: (text: string) => Promise<void>; close: () => void }) {
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState("");
  /** Settled pieces, and those plus the piece still changing. */
  const heard = useRef("");
  const latest = useRef("");
  const send = useRef(false);
  // "phone" keeps the sound on the iPhone; "apple" uses Apple's servers when the phone cannot.
  const where = useRef<"phone" | "apple">("phone");
  const retry = useRef(false);

  function begin() {
    retry.current = false;
    Speech.start({
      lang: "en-IN", interimResults: true, continuous: true, maxAlternatives: 1, iosTaskHint: "dictation",
      requiresOnDeviceRecognition: where.current === "phone", contextualStrings: names.slice(0, 100),
    });
  }
  async function listen() {
    setProblem("");
    heard.current = latest.current = "";
    send.current = false;
    setText("");
    try {
      if (!(await Speech.requestPermissionsAsync()).granted) {
        setProblem("Allow the microphone and speech recognition for FitnessBridge in iPhone Settings, or type below.");
        return;
      }
      setListening(true);
      begin();
    } catch {
      setListening(false);
      setProblem("Listening could not start. Type it below instead.");
    }
  }
  // Start at once: the button that opened this already said so.
  const first = useRef(listen);
  useEffect(() => {
    if (canListen()) void first.current();
    return () => { try { Speech.abort(); } catch { /* it never started */ } };
  }, []);

  useSpeechRecognitionEvent("result", (event) => {
    const part = event.results[0]?.transcript ?? "";
    const all = joinSpeech(heard.current, part);
    if (event.isFinal) heard.current = all;
    latest.current = all;
    setText(all);
  });
  useSpeechRecognitionEvent("error", (event) => {
    if (event.error === "aborted") return;
    if (where.current === "phone" && needsApple.includes(event.error)) {
      where.current = "apple";
      retry.current = true;
      return;
    }
    setListening(false);
    send.current = false;
    setProblem(event.error === "no-speech" ? "Nothing was heard. Try again, or type it below."
      : event.error === "service-not-allowed" ? "Turn on Dictation in iPhone Settings, General, Keyboard, or type it below."
      : "Listening stopped. Try again, or type it below.");
  });
  useSpeechRecognitionEvent("end", () => {
    if (retry.current) { begin(); return; }
    setListening(false);
    if (!send.current) return;
    send.current = false;
    if (latest.current.length > 1) void find(latest.current);
    else setProblem("Nothing was heard. Try again, or type it below.");
  });

  return (
    <View style={{ gap: 9 }}>
      <Label bold>{listening ? "Listening…" : "What did you eat?"}</Label>
      <Label muted size={13}>For example: two rotis, a bowl of dal and 200 grams of curd.</Label>
      {!!problem && <Label size={13}>{problem}</Label>}
      <Field title="What you ate" hideTitle multiline editable={!listening} value={text} set={setText} placeholder={listening ? "Speak now" : "Say it or type it"} />
      {listening
        ? <Button title="Done" action={() => { send.current = true; Speech.stop(); }} />
        : <Button title="Find these foods" action={() => {
            if (text.trim().length < 2) throw new Error("Say or type what you ate.");
            void find(text.trim());
          }} />}
      <View style={row}>
        {!listening && canListen() && <Link title="Speak again" action={() => void listen()} />}
        <Link title="Cancel" action={close} />
      </View>
    </View>
  );
}
