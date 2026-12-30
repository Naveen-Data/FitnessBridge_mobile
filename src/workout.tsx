import React, { useEffect, useState } from "react";
import { startBreak, startSet, startWorkout, stopWorkout, workoutStatus, WorkoutStatus } from "../health";
import { ActivityType, storage } from "./data";
import { View } from "react-native";
import { Button, confirm, Field, Label, Link, row, Theme } from "./ui";

export const clock = (seconds: number) => Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");

/** The native monitor is the source of truth, so a running workout survives leaving the tab. */
export function useWorkout() {
  const [status, setStatus] = useState<WorkoutStatus | null>(null);
  const refresh = async () => {
    const next = await workoutStatus();
    setStatus(next);
    return next;
  };
  useEffect(() => {
    const timer = setInterval(() => { void refresh().catch(() => {}); }, 1000);
    void workoutStatus().then(setStatus).catch(() => {});  // no wait for the first tick
    return () => clearInterval(timer);
  }, []);
  return {
    status,
    refresh,
    startBreak: async () => { await startBreak(); return refresh(); },
    startSet: async () => { await startSet(); return refresh(); },
    end: async () => {
      const last = await stopWorkout();
      setStatus(null);
      return last;
    },
  };
}

/** The heart-rate limits this activity was last started with. */
async function savedLimits(activity: ActivityType) {
  const [high, low, gps] = ((await storage.get("limits_" + activity)) || "160,110").split(",");
  return { high, low, gps: gps ? gps === "1" : activity === "running" || activity === "cycling" };
}
/** Start without the form, with the limits used last. */
export async function beginWorkout(activity: ActivityType) {
  const limits = await savedLimits(activity);
  await startWorkout(activity, Math.round(Number(limits.high)) || 0, Math.round(Number(limits.low)) || 0, limits.gps);
}

type Props = {
  activity: ActivityType;
  workout: ReturnType<typeof useWorkout>;
  onStart: () => void;
  /** A planned workout above already has the main start button. */
  quiet?: boolean;
  /** Takes the place of the plain timer and its buttons. */
  panel?: React.ReactNode;
  onEnd: (last: WorkoutStatus | null) => void;
  /** The link that shows or hides the settings under the start button. */
  options: React.ReactNode;
  optionsOpen: boolean;
};

/** Live heart-rate strip inside the session form. Limits are remembered per activity. */
export function WorkoutControls({ activity, workout, onStart, onEnd, panel, quiet, options, optionsOpen }: Props) {
  const c = React.useContext(Theme);
  const [limits, setLimits] = useState({ high: "160", low: "110", gps: false });
  const [message, setMessage] = useState("");
  const [alertsOpen, setAlertsOpen] = useState(false);
  const { status } = workout;

  useEffect(() => {
    let current = true;
    void savedLimits(activity).then((saved) => { if (current) setLimits(saved); });
    return () => { current = false; };
  }, [activity]);

  async function start() {
    try {
      await startWorkout(activity, Math.round(Number(limits.high)) || 0, Math.round(Number(limits.low)) || 0, limits.gps);
      await storage.set("limits_" + activity, limits.high + "," + limits.low + "," + (limits.gps ? "1" : "0"));
      setMessage("");
      await workout.refresh();
      onStart();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not start the workout.");
    }
  }

  const lost = status && (status.signalAge === undefined || status.signalAge > 10);
  // Finding the strap takes a while at first; only after that is something wrong.
  const looking = status && !status.problem && status.signalAge === undefined && status.workSeconds + status.restSeconds < 30;
  return <>
    {status ? <>
      {panel ?? <Label size={40} bold color={c.accent}>{status.manual && !status.periods.length ? "Ready " : status.phase === "resting" ? "Rest " : "Work "}{clock(status.phaseSeconds)}</Label>}
      <Label bold color={looking ? c.muted : lost ? c.error : c.ink}>
        {status.problem ?? (looking ? "Connecting to the strap…" : status.signalAge === undefined ? "Strap not found yet, still looking…" : lost ? "Reconnecting to the strap…" : status.bpm + " bpm")}
      </Label>
      {!panel && <Label muted>Working {clock(status.workSeconds)} · Resting {clock(status.restSeconds)}</Label>}
      <Label bold>
        {[
          clock(status.workSeconds + status.restSeconds),
          status.distance !== undefined ? (status.distance / 1000).toFixed(2) + " km" : "",
          status.distance && status.distance >= 50 ? clock(Math.round(((status.movingSeconds || 0) * 1000) / status.distance)) + " /km" : "",
          status.climb !== undefined ? Math.round(status.climb) + " m up" : "",
          status.averageBpm ? status.averageBpm + " bpm avg" : "",
        ].filter(Boolean).join("  ·  ")}
      </Label>
      {!!status.routeProblem && <Label color={c.error}>{status.routeProblem}</Label>}
      {!panel && (status.phase === "working"
        ? <Button title={status.manual ? "Stop set" : "Start break"} action={() => void workout.startBreak()} />
        : status.manual && <Button title="Start set" action={() => void workout.startSet()} />)}
      <Button title="End workout" secondary action={() => confirm("End this workout?", "End workout", () => void workout.end().then(onEnd))} />
    </> : <>
      <Button title="Start workout" secondary={quiet} action={() => void start()} />
      {options}
      {optionsOpen && <View style={{ ...row, justifyContent: "space-between" }}>
        <View style={{ flex: 1 }}><Label size={13} muted>{activity === "strength" ? "Remind me to rest" : "Break"} at {limits.high || 0} bpm, back at {limits.low || 0} · GPS {limits.gps ? "on" : "off"}</Label></View>
        <Link icon={alertsOpen ? "Check" : "Edit"} title={alertsOpen ? "Done" : "Change"} action={() => setAlertsOpen(!alertsOpen)} />
      </View>}
      {optionsOpen && alertsOpen && <>
        <View style={{ ...row, alignItems: "flex-start" }}>
          <View style={{ flex: 1 }}><Field title="Break at (bpm)" value={limits.high} set={(high) => setLimits({ ...limits, high })} number /></View>
          <View style={{ flex: 1 }}><Field title="Back at (bpm)" value={limits.low} set={(low) => setLimits({ ...limits, low })} number /></View>
        </View>
        <Button title={limits.gps ? "Turn GPS route off" : "Turn GPS route on"} secondary action={() => setLimits({ ...limits, gps: !limits.gps })} />
      </>}
    </>}
    {!!message && <Label muted>{message}</Label>}
  </>;
}
