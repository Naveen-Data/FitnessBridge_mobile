import { ExpoSpeechRecognitionModule as Speech, useSpeechRecognitionEvent } from "expo-speech-recognition";
import React, { useContext, useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { joinSpeech } from "./foods";
import { Photos, Scanner } from "./scan";
import { Busy, Button, Fail, Field, Label, Link, row, Waiting } from "./ui";

const canListen = () => { try { return Speech.isRecognitionAvailable(); } catch { return false; } };
/** Hand the sound back, so music paused for listening plays on. */
const quiet = () => { if (Platform.OS === "ios") try { Speech.setAudioSessionActiveIOS(false, { notifyOthersOnDeactivation: true }); } catch { /* something else is playing */ } };
// The phone cannot do it alone: this language is not downloaded, or not offered.
const needsApple = ["service-not-allowed", "language-not-supported", "not-allowed"];

/** Listens. The words stay in a box, so a misheard one can be fixed by hand. */
export function Say({ title, example, action, names, send: use, close }: {
  title: string; example: string; action: string;
  /** Words dictation would otherwise mishear. */
  names: string[]; send: (text: string) => Promise<void>; close: () => void;
}) {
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
    return () => { try { Speech.abort(); } catch { /* it never started */ } quiet(); };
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
    quiet();
    if (!send.current) return;
    send.current = false;
    if (latest.current.length > 1) void use(latest.current);
    else setProblem("Nothing was heard. Try again, or type it below.");
  });

  return (
    <View style={{ gap: 9 }}>
      <Label bold>{listening ? "Listening…" : title}</Label>
      <Label muted size={13}>For example: {example}.</Label>
      {!!problem && <Label size={13}>{problem}</Label>}
      <Field title="What you said" hideTitle multiline editable={!listening} value={text} set={setText} placeholder={listening ? "Speak now" : "Say it or type it"} />
      {listening
        ? <Button title="Done" action={() => { send.current = true; Speech.stop(); }} />
        : <Button title={action} action={() => {
            if (text.trim().length < 2) throw new Error("Say it or type it first.");
            void use(text.trim());
          }} />}
      <View style={{ ...row, gap: 22 }}>
        {!listening && canListen() && <Link icon="Mic" title="Speak again" action={() => void listen()} />}
        <Link icon="Close" title="Cancel" action={close} />
      </View>
    </View>
  );
}

type CaptureProps = Omit<Parameters<typeof Say>[0], "send" | "close"> & {
  photoTitle: string; photoHint: string;
  /** Throws when nothing usable was found; the words and photos are then kept for another try. */
  send: (text: string, photos: string[]) => Promise<void>;
  /** Opens one of the two at once, for a screen with its own mic and camera buttons. A new object for each press. */
  start?: { how: "say" | "photo" }; onClose?: () => void;
};
/** A mic and a camera button, and what each one opens. */
export function Capture({ photoTitle, photoHint, send, start, onClose, ...say }: CaptureProps) {
  const fail = useContext(Fail), busy = useContext(Busy);
  const [open, setOpen] = useState<"say" | "photo" | null>(start?.how ?? null);
  const dismiss = () => { setOpen(null); onClose?.(); };
  const [working, setWorking] = useState("");
  const [shots, setShots] = useState<string[]>([]);
  // Pressed again after a try that failed: open it again, with the photos so far.
  const [pressed, setPressed] = useState(start);
  if (start !== pressed) {
    setPressed(start);
    if (start && !working) setOpen(start.how);
  }
  async function use(text: string, photos: string[]) {
    if (photos.length) { setOpen(null); setShots(photos); }
    setWorking(photos.length ? "Reading the photo… this can take half a minute." : "Working it out…");
    try {
      await send(text, photos);
      setShots([]);
      dismiss();
    } catch (e) {
      fail(e instanceof Error ? e.message : "That could not be read. Try again.");
    } finally {
      setWorking("");
    }
  }
  return <>
    <Photos photos={shots} />
    <Waiting text={working} />
    <Busy.Provider value={busy || !!working}>
      {open === "say" ? <Say {...say} send={(text) => use(text, [])} close={dismiss} />
        // Opened from elsewhere, the buttons only come back to retry photos.
        : start && !shots.length ? null : <View style={{ ...row, alignItems: "stretch" }}>
          <View style={{ flex: 1 }}><Button secondary icon="Mic" title="Speak" action={() => setOpen("say")} /></View>
          <View style={{ flex: 1 }}><Button secondary icon="Camera" title={shots.length && !working ? "Photos again" : "Add photo"} action={() => setOpen("photo")} /></View>
        </View>}
    </Busy.Provider>
    {open === "photo" && <Scanner mode="label" title={photoTitle} hint={photoHint} onCode={() => undefined} onPhotos={(photos) => void use("", photos)} taken={shots} close={dismiss} />}
  </>;
}
