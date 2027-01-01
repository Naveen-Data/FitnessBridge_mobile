import Svg, { Polyline } from "react-native-svg";
import React, { useEffect, useState } from "react";
import { Image, Platform, Share, View } from "react-native";
import { routeImage } from "../health";
import { localDate, storage, Workout } from "./data";
import { clockText, metres, records, splits, heartTrace, matched, streak, week, weekOf } from "./metrics";
import { Bar, Button, Card, dayName, Field, fmt, Label, Link, row, Theme } from "./ui";

export const defaultTargets = { sessions: "4", km: "10", maxHr: "190" };
export async function savedTargets() {
  const saved = await storage.get("trainingTargets");
  return saved ? { ...defaultTargets, ...JSON.parse(saved) } as typeof defaultTargets : defaultTargets;
}

/** Splits and earlier runs of the same course, under a session in history. */
export function SessionExtras({ workout, all }: { workout: Workout; all: Workout[] }) {
  const c = React.useContext(Theme);
  const parts = splits(workout);
  const beats = heartTrace(workout);
  const low = Math.min(...beats.map((point) => point[1])), high = Math.max(...beats.map((point) => point[1]));
  const end = beats.length ? beats[beats.length - 1][0] : 0;
  const others = matched(workout, all);
  const fastest = Math.min(...parts.map((part) => part.seconds));
  return <>
    {beats.length > 1 && end > 0 && <View accessible accessibilityLabel={`Heart rate from ${low} to ${high} beats per minute`} style={{ gap: 4 }}>
      <Label size={12} muted>Heart rate · {low}–{high} bpm</Label>
      <Svg width="100%" height={90} viewBox="0 0 100 90" preserveAspectRatio="none">
        <Polyline points={beats.map(([time, bpm]) => `${(time / end) * 100},${86 - ((bpm - low) / Math.max(1, high - low)) * 82}`).join(" ")} fill="none" stroke={c.accent} strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </Svg>
      <View style={{ ...row, justifyContent: "space-between" }}><Label size={12} muted>0:00</Label><Label size={12} muted>{clockText(end)}</Label></View>
    </View>}
    {parts.map((part) => <View key={part.km} style={{ gap: 2 }}>
      <Label size={12} muted>km {part.km} · {clockText(part.seconds)} /km{part.bpm ? " · " + part.bpm + " bpm" : ""} · {part.climb >= 0 ? "+" : ""}{Math.round(part.climb)} m</Label>
      {/* Longer bar = faster kilometre. */}
      <View style={{ height: 6, borderRadius: 3, backgroundColor: c.accent, width: `${Math.round((fastest / part.seconds) * 100)}%` }} />
    </View>)}
    {!!others.length && <Label size={12} muted>Same route: {others.slice(0, 5).map((other) => dayName(other.date) + " " + fmt(other.duration) + " min").join(" · ")}</Label>}
  </>;
}

/** Weekly targets, streak, month calendar, personal records and the route heatmap. */
export function ProgressCard({ workouts }: { workouts: Workout[] }) {
  const c = React.useContext(Theme);
  const [targets, setTargets] = useState(defaultTargets);
  const [editing, setEditing] = useState(false);
  const [heatmap, setHeatmap] = useState("");
  const [message, setMessage] = useState("");
  const [back, setBack] = useState(0);
  useEffect(() => { void savedTargets().then(setTargets).catch(() => {}); }, []);
  const change = (next: typeof defaultTargets) => {
    setTargets(next);
    void storage.set("trainingTargets", JSON.stringify(next));
  };

  const today = localDate();
  const current = week(workouts, weekOf(today));
  const best = records(workouts);
  const trained = new Set(workouts.map((workout) => workout.date));
  const [thisYear, thisMonth] = today.split("-").map(Number);
  const shown = new Date(thisYear, thisMonth - 1 - back, 1);
  const year = shown.getFullYear(), month = shown.getMonth() + 1;
  const blanks = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const days = new Date(year, month, 0).getDate();

  async function showHeatmap() {
    const routes = workouts.filter((workout) => (workout.route?.length ?? 0) > 1).map((workout) => workout.route as number[][]);
    if (!routes.length) { setMessage("No recorded routes yet."); return; }
    // Keep to the area of the latest route, so one trip elsewhere does not shrink the map to a dot.
    const home = routes[0][0];
    const near = routes.filter((route) => metres(home, route[0]) < 20000);
    setMessage("Drawing the map…");
    try {
      setHeatmap(await routeImage(near, "My routes", near.length + (near.length === 1 ? " route" : " routes")));
      setMessage("");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not draw the map.");
    }
  }

  const weeks = streak(workouts, today, Number(targets.sessions) || 0);
  const record = (title: string, value: string, date: string) => <View key={title} style={{ ...row, justifyContent: "space-between" }}>
    <View style={{ flex: 1 }}><Label size={14}>{title}</Label></View>
    <View style={{ alignItems: "flex-end" }}><Label size={14} bold>{value}</Label><Label size={12} muted>{dayName(date)}</Label></View>
  </View>;
  return <><Card title="This week" wide>
    <Bar title="Sessions" text={`${current.sessions} / ${targets.sessions || 0}`} share={Number(targets.sessions) ? current.sessions / Number(targets.sessions) : 0} hue="training" />
    <Bar title="Distance" text={`${fmt(current.km)} / ${targets.km || 0} km`} share={Number(targets.km) ? current.km / Number(targets.km) : 0} hue="steps" />
    <View style={{ ...row, justifyContent: "space-between" }}>
      <Label size={13} muted>{weeks} {weeks === 1 ? "week" : "weeks"} in a row on target</Label>
      <Link icon={editing ? "Check" : "Edit"} title={editing ? "Done" : "Edit targets"} action={() => setEditing(!editing)} />
    </View>
    {editing && <View style={{ ...row, alignItems: "flex-start" }}>
      <View style={{ flex: 1 }}><Field title="Sessions" number value={targets.sessions} set={(sessions) => change({ ...targets, sessions })} /></View>
      <View style={{ flex: 1 }}><Field title="Distance (km)" number value={targets.km} set={(km) => change({ ...targets, km })} /></View>
      <View style={{ flex: 1 }}><Field title="Max HR (bpm)" number value={targets.maxHr} set={(maxHr) => change({ ...targets, maxHr })} /></View>
    </View>}
  </Card>
  <Card title={shown.toLocaleDateString(undefined, { month: "long", year: "numeric" })}>
    <View style={{ ...row, justifyContent: "space-between" }}>
      <Link icon="Left" title="Previous month" action={() => setBack(back + 1)} />
      {back > 0 && <Link icon="Right" title="Next month" action={() => setBack(back - 1)} />}
    </View>
    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => <View key={name} style={{ width: "14.28%", alignItems: "center", paddingVertical: 4 }}><Label size={12} muted line>{name}</Label></View>)}
      {Array.from({ length: blanks + days }, (_, i) => {
        const number = i - blanks + 1;
        const done = number > 0 && trained.has(`${year}-${String(month).padStart(2, "0")}-${String(number).padStart(2, "0")}`);
        return <View key={i} style={{ width: "14.28%", alignItems: "center", paddingVertical: 4 }}>
          <View style={{ width: 28, height: 28, borderRadius: 14, justifyContent: "center", alignItems: "center", backgroundColor: done ? c.accent : "transparent" }}>
            <Label size={12} bold={done} color={done ? c.onAccent : c.muted}>{number > 0 ? number : ""}</Label>
          </View>
        </View>;
      })}
    </View>
  </Card>
  <Card title="Personal records">
    {best.fastest1 && record("Fastest 1 km", clockText(best.fastest1.seconds), best.fastest1.date)}
    {best.fastest5 && record("Fastest 5 km", clockText(best.fastest5.seconds), best.fastest5.date)}
    {best.longestRun && record("Longest run", best.longestRun.activityData?.distanceKm + " km", best.longestRun.date)}
    {best.longestRide && record("Longest ride", best.longestRide.activityData?.distanceKm + " km", best.longestRide.date)}
    {best.lifts.slice(0, 5).map(([name, lift]) => record(name, `${lift.weight} kg × ${lift.reps}`, lift.date))}
    {!best.fastest1 && !best.longestRun && !best.lifts.length && <Label muted>Records appear after you log lifts or record a run.</Label>}
    {Platform.OS === "ios" && <Button secondary title="Show route heatmap" action={() => void showHeatmap()} />}
    {!!message && <Label muted>{message}</Label>}
    {!!heatmap && <>
      <Image source={{ uri: heatmap }} style={{ width: "100%", aspectRatio: 9 / 16, borderRadius: 14 }} />
      <Button icon="Share" title="Share" action={() => void Share.share({ url: heatmap })} />
    </>}
  </Card></>;
}
