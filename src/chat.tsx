import React, { useContext, useState } from "react";
import { TextInput, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import type { AiUsage, CoachReply } from "./data";
import { CoachReview } from "./insights";
import { Busy, Button, fmt, Icon, Label, Tap, Theme, Waiting } from "./ui";

const suggestions = ["How was my training this week?", "How did I sleep last night?", "Am I eating enough protein?"];

/** The conversation, oldest first: what was asked on the right, the answer under it. */
export function ChatThread({ messages, asking, draft, send, report }: {
  messages: { title: string; reply: CoachReply }[]; asking: string;
  /** The answer so far, while it is still being written. */
  draft: string;
  send: (question: string) => void; report: (period: "daily" | "weekly") => void;
}) {
  const c = useContext(Theme);
  if (!messages.length && !asking) return <View style={{ gap: 10, paddingTop: 24 }}>
    <Label size={22} bold>What would you like to know?</Label>
    <Label muted>Ask about your training, food, sleep or recovery.</Label>
    <Button secondary title="Daily report" action={() => report("daily")} />
    <Button secondary title="Weekly review" action={() => report("weekly")} />
    {suggestions.map((text) => <Button key={text} secondary title={text} action={() => send(text)} />)}
  </View>;
  const asked = (text: string) => <View style={{ alignSelf: "flex-end", maxWidth: "85%", backgroundColor: c.accent, borderRadius: 20, borderBottomRightRadius: 6, paddingVertical: 10, paddingHorizontal: 14 }}>
    <Label color={c.onAccent}>{text}</Label>
  </View>;
  return <>
    {[...messages].reverse().map((message, index) => <View key={index} style={{ gap: 10 }}>
      {asked(message.title)}
      <View style={{ alignSelf: message.reply.sections?.length ? "stretch" : "flex-start", maxWidth: message.reply.sections?.length ? "100%" : "95%", backgroundColor: c.panel, borderRadius: 20, borderBottomLeftRadius: 6, padding: 14, gap: 12 }}>
        <CoachReview reply={message.reply} />
      </View>
    </View>)}
    {!!asking && <View style={{ gap: 10 }}>
      {asked(asking)}
      {draft ? <View style={{ alignSelf: "flex-start", maxWidth: "95%", backgroundColor: c.panel, borderRadius: 20, borderBottomLeftRadius: 6, padding: 14 }}>
        <Label>{draft}</Label>
      </View> : <Waiting text="Looking at your data…" />}
    </View>}
  </>;
}

/** The message box that stays above the tab bar, with speaking and photos inside it. */
/** Today's AI use as a ring that fills up. Red when little is left. */
function UsageRing({ share }: { share: number }) {
  const c = useContext(Theme), around = 2 * Math.PI * 8;
  return <Svg width={22} height={22} viewBox="0 0 22 22">
    <Circle cx={11} cy={11} r={8} stroke={c.fill} strokeWidth={3} fill="none" />
    {share > 0 && <Circle cx={11} cy={11} r={8} stroke={share >= 0.9 ? c.error : c.accent} strokeWidth={3} strokeLinecap="round" fill="none" strokeDasharray={[Math.min(1, share) * around, around]} transform="rotate(-90 11 11)" />}
  </Svg>;
}
export function Composer({ value, set, send, attach, usage }: { usage?: AiUsage | null; value: string; set: (text: string) => void; send: () => void; attach?: (how: "say" | "photo") => void }) {
  const c = useContext(Theme), busy = useContext(Busy);
  const ready = !busy && !!value.trim();
  const [showUsage, setShowUsage] = useState(false);
  const share = usage ? usage.tokens / usage.limit : 0, percent = `${share > 0 && share < 0.001 ? "under 0.1" : fmt(share * 100)}%`;
  const round = { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" } as const;
  return <View style={{ paddingHorizontal: 12, paddingVertical: 8, backgroundColor: c.bg, width: "100%", maxWidth: 1020, alignSelf: "center" }}>
    {usage && showUsage && <View accessibilityLiveRegion="polite" style={{ paddingHorizontal: 12, paddingBottom: 8 }}><Label muted size={13}>AI used today: {percent} · {fmt(usage.tokens)} of {fmt(usage.limit)} tokens</Label></View>}
    <View style={{ flexDirection: "row", alignItems: "flex-end", backgroundColor: c.panel, borderRadius: 26, padding: 4 }}>
      {usage && <Tap accessibilityRole="button" accessibilityLabel={`AI used today, ${percent}`} accessibilityState={{ expanded: showUsage }} onPress={() => setShowUsage(!showUsage)} style={round}><UsageRing share={share} /></Tap>}
      <TextInput accessibilityLabel="Message" value={value} onChangeText={set} multiline placeholder="Ask your coach" placeholderTextColor={c.muted}
        style={{ flex: 1, color: c.ink, paddingLeft: usage ? 4 : 12, paddingRight: 12, paddingTop: 11, paddingBottom: 11, fontSize: 16, minHeight: 44, maxHeight: 130 }} />
      {attach && <>
        <Tap accessibilityRole="button" accessibilityLabel="Speak" onPress={() => attach("say")} style={round}><Icon name="Mic" color={c.muted} /></Tap>
        <Tap accessibilityRole="button" accessibilityLabel="Take photo" onPress={() => attach("photo")} style={round}><Icon name="Camera" color={c.muted} /></Tap>
      </>}
      <Tap accessibilityRole="button" accessibilityLabel="Send" accessibilityState={{ disabled: !ready }} disabled={!ready} onPress={send} style={{ ...round, backgroundColor: c.accent, opacity: ready ? 1 : 0.4 }}>
        <Icon name="Send" color={c.onAccent} />
      </Tap>
    </View>
  </View>;
}
