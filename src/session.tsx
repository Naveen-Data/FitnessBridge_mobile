import React, { useContext, useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { localDate, PlanDay, Week } from "./data";
import { MIN_SET, nextPeriod } from "./metrics";
import { DraftExercise, picksFor, planDate, plannedMoves } from "./stats";
import { Button, Card, fmt, Icon, Label, Link, row, Tap, Theme } from "./ui";
import { clock } from "./workout";
import { setRest, WorkoutStatus } from "../health";

/** One planned exercise on a line: what to do, in the coach's words. */
export function PlannedLine({ move }: { move: PlanDay["exercises"][number] }) {
  return <View style={{ ...row, justifyContent: "space-between", alignItems: "flex-start" }}>
    <View style={{ flex: 1 }}><Label size={14}>{move.name}</Label></View>
    <Label size={13} muted>{move.sets > 1 || move.type === "strength" ? `${move.sets} × ` : ""}{move.reps.replace(/ (each|per) (leg|arm|side)/, "/side")}{move.weightKg ? ` · ${fmt(move.weightKg)} kg` : ""}</Label>
  </View>;
}

/** "Today" or "Fri, Jan 1": a planned week needs no year. */
export const planLabel = (day: Pick<PlanDay, "day">) => {
  const date = planDate(day);
  return !date ? day.day : date === localDate() ? "Today" : new Date(date + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
};
/** What was changed for last night's sleep and recovery. */
export const eased = { easier: "One set less today", light: "About half the work today", rest: "Rest today" };
const liftable = (day: PlanDay) => plannedMoves(day, () => undefined).length > 0;
/** Today has planned sets to start. */
export const liftsToday = (week: Week) => week.days.some((day) => planDate(day) === localDate() && liftable(day));

/** Today in the approved plan, ready to start. A missed day can be picked instead. */
export function PlannedDay({ week, start, adjust }: { week: Week; start?: (day: PlanDay) => void; adjust: (day: PlanDay) => void }) {
  const c = useContext(Theme);
  const today = week.days.find((day) => planDate(day) === localDate());
  const [picked, setPicked] = useState<PlanDay | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [asPlanned, setAsPlanned] = useState(false);
  const day = picked ?? (asPlanned ? today?.full : undefined) ?? today;
  if (!day) return null;
  const others = week.days.filter((other) => other !== day && other !== today && liftable(other));
  return <Card title={picked ? "Planned workout" : "Today's plan"} wide>
    <Label bold>{day.focus}</Label>
    {!!day.level && <View style={{ gap: 2 }}>
      <Label bold size={14}>{eased[day.level]}</Label>
      {day.reasons?.map((reason) => <Label key={reason} muted size={13}>{reason}</Label>)}
    </View>}
    {day.exercises.map((move, at) => <PlannedLine key={at} move={move} />)}
    {liftable(day) && <>
      {start && <Button title="Start this workout" action={() => start(day)} />}
      <Button secondary title={start ? "Adjust first" : "Use this workout"} action={() => adjust(day)} />
    </>}
    {!picked && !!today?.full && <Link title={asPlanned ? "Go back to the lighter day" : "Do the full workout instead"} action={() => setAsPlanned(!asPlanned)} />}
    {!!others.length && <Link title={choosing ? "Close" : "Do another day's workout"} action={() => setChoosing(!choosing)} />}
    {choosing && others.map((other, at) => <Tap key={at} accessibilityRole="button" onPress={() => { setPicked(other); setChoosing(false); }} style={{ ...row, justifyContent: "space-between", borderTopWidth: 1, borderColor: c.border, paddingVertical: 12 }}>
      <View style={{ flex: 1 }}><Label>{other.focus}</Label></View><Label size={13} muted>{planLabel(other)}</Label>
    </Tap>)}
  </Card>;
}

/** One row of numbers, with − and +, for whichever box is being set. Give it a key per box, so the numbers stay put while tapping. */
export function NumberPicks({ title, field, value, target, set }: { title: string; field: "reps" | "repsRight" | "weight"; value: string; target?: string; set: (value: string) => void }) {
  const c = useContext(Theme);
  const [first] = useState(value);
  const step = field === "weight" ? 2.5 : 1;
  const now = Number(value.replace(",", ".")) || 0;
  // Stays put while tapping, and moves only once − or + has left it.
  const held = picksFor(field, first, target);
  const options = value === "" || held.includes(now) ? held : picksFor(field, value, target);
  const nudge = (icon: "Minus" | "Plus", amount: number) => <Tap accessibilityRole="button" accessibilityLabel={`${title} ${amount > 0 ? "up" : "down"} ${step}`} onPress={() => set(String(Math.max(0, Math.round((now + amount) * 100) / 100)))}
    style={{ width: 52, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: c.soft }}><Icon name={icon} color={c.accent} /></Tap>;
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
    {nudge("Minus", -step)}
    {options.map((option) => {
      const chosen = value !== "" && Number(value.replace(",", ".")) === option;
      return <Tap key={option} accessibilityRole="button" accessibilityLabel={`${title} ${option}`} accessibilityState={{ selected: chosen }} onPress={() => set(String(option))}
        style={{ minWidth: 52, height: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 10, borderRadius: 12, borderWidth: 1.5, borderColor: chosen ? c.accent : "transparent", backgroundColor: chosen ? c.fill : c.soft }}>
        <Label size={16} bold={chosen}>{option}</Label>
      </Tap>;
    })}
    {nudge("Plus", step)}
  </View>;
}

/** The set's numbers side by side. Tap one to choose it from the row below, and again to type it. */
function SetNumbers({ set, target, change }: { set: DraftExercise["sets"][number]; target?: string; change: (field: "reps" | "repsRight" | "weight", value: string) => void }) {
  const c = useContext(Theme);
  const [box, setBox] = useState<"reps" | "repsRight" | "weight">("reps");
  const [typing, setTyping] = useState(false);
  const boxes = [["reps", set.repsRight === undefined ? "Reps" : "Left reps"], ...(set.repsRight === undefined ? [] : [["repsRight", "Right reps"]]), ["weight", "Load (kg)"]] as ["reps" | "repsRight" | "weight", string][];
  const [field, title] = boxes.find(([name]) => name === box) ?? boxes[0];
  return <View style={{ gap: 10 }}>
    <View style={{ flexDirection: "row", gap: 8 }}>
      {boxes.map(([name, label]) => {
        const on = name === field, style = { height: 52, borderRadius: 14, borderWidth: 1.5, borderColor: on ? c.accent : "transparent", backgroundColor: c.soft };
        const value = set[name] ?? "";
        return <View key={name} style={{ flex: 1, gap: 5 }}>
          <Label size={13} muted bold>{label}</Label>
          {on && typing
            ? <TextInput accessibilityLabel={label} autoFocus selectTextOnFocus value={value} onChangeText={(text) => change(name, text)} onBlur={() => setTyping(false)} keyboardType="decimal-pad" style={{ ...style, padding: 0, textAlign: "center", fontSize: 22, fontWeight: "700", color: c.ink }} />
            : <Tap accessibilityRole="button" accessibilityLabel={`${label} ${value || "not set"}`} accessibilityHint={on ? "Type another number" : "Choose from the numbers below"} accessibilityState={{ selected: on }} onPress={() => { if (on) setTyping(true); else { setBox(name); setTyping(false); } }} style={{ ...style, alignItems: "center", justifyContent: "center" }}>
              <Label size={22} bold>{value || "–"}</Label>
            </Tap>}
        </View>;
      })}
    </View>
    <NumberPicks key={field} title={title} field={field} value={set[field] ?? ""} target={target} set={(value) => { setTyping(false); change(field, value); }} />
  </View>;
}

const REST = 90;

/** The running strength workout, one set at a time: do it, rest, do the next. */
export function SetPanel({ status, moves, focus, startSet, finishSet, adjust, addSet, rest, swap }: {
  status: WorkoutStatus; moves: DraftExercise[];
  /** The exercise picked from the list; otherwise the first with sets left. */
  focus: string | null;
  startSet: () => void;
  /** Gives the timed work to this set, ending it first if it still runs. False when there was nothing to give. */
  finishSet: (move: number, set: number) => Promise<boolean>;
  adjust: (move: number, set: number, field: "reps" | "repsRight" | "weight", value: string) => void;
  addSet: (move: number) => void;
  rest: (move: number, seconds: number) => void;
  swap: (move: number) => void;
}) {
  const c = useContext(Theme);
  // A set tapped to look at or correct, by exercise name and place.
  const [picked, setPicked] = useState<{ name: string; set: number; focus: string | null } | null>(null);
  const left = (move: DraftExercise) => move.sets.findIndex((set) => set.period === undefined);
  const chosen = moves.findIndex((move) => move.name === focus && left(move) >= 0);
  const next = chosen >= 0 ? chosen : moves.findIndex((move) => left(move) >= 0);
  const nextSet = next >= 0 ? left(moves[next]) : -1;

  const working = status.phase === "working";
  const used = moves.flatMap((move) => move.sets.flatMap((set) => set.period === undefined ? [] : [set.period]));
  const unlogged = nextPeriod(status, used) !== null && !working;  // timed from the Lock Screen
  // Too short to be a set, so there is nothing to rest from either.
  const slipped = !working && status.periods.length > 0 && status.periods[status.periods.length - 1].work < MIN_SET;
  const resting = !working && !slipped && status.periods.length > 0 && next >= 0;
  const lastMove = moves.findIndex((move) => move.sets.some((set) => set.period === status.periods.length - 1));
  const restMove = lastMove >= 0 ? lastMove : Math.max(next, 0);
  const goal = moves[restMove]?.rest ?? REST;
  const over = resting && status.phaseSeconds >= goal;
  // iOS gives the alert, so it also comes with the iPhone locked. None once everything is done.
  const alertAfter = next < 0 || slipped ? 0 : goal;
  useEffect(() => { void setRest(alertAfter).catch(() => {}); }, [alertAfter]);

  // Going to another exercise lets go of it.
  const seen = picked && picked.focus === focus ? moves.findIndex((move) => move.name === picked.name) : -1;
  const at = seen >= 0 && picked && picked.set < moves[seen].sets.length ? seen : next;
  const setAt = at === seen && picked ? picked.set : nextSet;
  const move = moves[at] ?? moves[moves.length - 1], set = move.sets[setAt];
  const index = at >= 0 ? at : moves.length - 1;
  const done = set?.period !== undefined;

  async function finish() {
    // Stays on the set just done, so its reps can be put right while resting.
    if (await finishSet(next, nextSet)) setPicked({ name: moves[next].name, set: nextSet, focus });
  }

  return <View style={{ gap: 14 }}>
    {working || resting ? <View style={{ gap: 8 }}>
      <View style={{ ...row, justifyContent: "space-between" }}>
        <Label size={40} bold color={c.accent}>{working ? "Set " + clock(status.phaseSeconds) : over ? "Go again" : "Rest " + clock(goal - status.phaseSeconds)}</Label>
        {resting && <View style={{ ...row, gap: 16 }}>
          <Link title="−15 s" action={() => rest(restMove, Math.max(15, goal - 15))} />
          <Link title="+15 s" action={() => rest(restMove, goal + 15)} />
        </View>}
      </View>
      {resting && <View style={{ height: 6, borderRadius: 3, backgroundColor: c.soft }}>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: c.accent, width: `${Math.min(100, (status.phaseSeconds / goal) * 100)}%` }} />
      </View>}
    </View> : <Label size={28} bold color={c.accent}>{next < 0 ? "All sets done" : "Ready"}</Label>}
    {slipped && next >= 0 && <Label muted>{`Not counted: that set was under ${MIN_SET} seconds.`}</Label>}

    <View style={{ gap: 2 }}>
      <Label size={20} bold>{move.name}</Label>
      <Label muted>{set ? `Set ${setAt + 1} of ${move.sets.length}${done ? " · done, change it if needed" : move.target ? ` · aim for ${move.target}` : ""}` : `${move.sets.length} sets done`}</Label>
    </View>
    <View style={{ ...row, flexWrap: "wrap", gap: 8 }}>
      {move.sets.map((item, n) => <Tap key={n} accessibilityRole="button" accessibilityLabel={`Set ${n + 1}${item.period !== undefined ? ", done" : ""}`} accessibilityState={{ selected: n === setAt }} onPress={() => setPicked({ name: move.name, set: n, focus })}
        style={{ ...row, gap: 5, paddingHorizontal: 12, minHeight: 44, borderRadius: 12, borderWidth: 1.5, borderColor: n === setAt ? c.accent : "transparent", backgroundColor: item.period !== undefined ? c.fill : c.soft }}>
        {item.period !== undefined && <Icon name="Check" color={c.accent} />}
        <Label size={13} bold={n === setAt}>{item.reps || "–"}{item.repsRight !== undefined && item.repsRight !== item.reps ? "/" + (item.repsRight || "–") : ""}{Number(item.weight) ? ` × ${item.weight}` : ""}</Label>
      </Tap>)}
      <Tap accessibilityRole="button" accessibilityLabel="Add a set" onPress={() => addSet(index)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Icon name="Plus" color={c.accent} /></Tap>
    </View>
    {set && <SetNumbers key={`${move.name} ${setAt}`} set={set} target={move.target} change={(field, value) => adjust(index, setAt, field, value)} />}

    {next >= 0 && (working || unlogged
      ? <Button title={working ? "Set done" : "Log the set you timed"} action={() => void finish()} />
      : <Button title={next === index ? `Start set ${nextSet + 1}` : `Next: ${moves[next].name}`} action={() => { setPicked(null); startSet(); }} />)}
    {!working && <Link title="Swap this exercise" action={() => swap(index)} />}
  </View>;
}
