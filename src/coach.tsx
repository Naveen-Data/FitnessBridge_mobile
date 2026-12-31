import React, { useState } from "react";
import { View } from "react-native";
import { HeardWorkout, localDate, Snapshot } from "./data";
import { kcalOf, mealName, MealType, mealTypeAt, mealTypes, plateFrom, PlateItem, recentFoods, usualNames } from "./foods";
import { activityTitles, createWorkoutSourceId, dayOf, exerciseNames, numeric, Save } from "./logs";
import { activityLine } from "./metrics";
import { foodWords, ingredientsOf } from "./nutrition";
import { heardMeasures, heardSets, setText, typedStart, typedWhen } from "./stats";
import { Button, Card, dayName, Field, fmt, Label, Link, row, Segmented } from "./ui";
import { Capture } from "./voice";
import type { packets } from "./data";

/** Something said or photographed in the Coach, shown for a check before it is logged. */
export type Entry =
  | { kind: "food"; date: string; mealType: MealType; items: PlateItem[]; missing: string[] }
  | { kind: "workout"; date: string; workout: HeardWorkout; sourceId: string };

export function CoachCapture({ data, hear, found, label, scan, ask, start, close }: {
  start: { how: "say" | "photo" }; close: () => void;
  data: Snapshot; hear: ReturnType<typeof packets>["hear"];
  found: (entry: Entry) => void; label: (photos: string[]) => void; scan: (photos: string[]) => void; ask: (question: string) => void;
}) {
  const usual = recentFoods(data.meals, 30), exercises = exerciseNames(data.workouts);
  async function send(text: string, photos: string[]) {
    const heard = await hear({ text, photos, exercises, usual: usualNames(usual), ...(data.zepp?.captureScans && { scans: true }) });
    const day = new Date();
    day.setDate(day.getDate() - heard.daysAgo);
    const date = localDate(day);
    if (heard.kind === "food") {
      const { plate, missing } = plateFrom(heard.foods, usual);
      found({ kind: "food", date, mealType: heard.mealType ?? mealTypeAt(new Date().getHours()), items: plate, missing });
    } else if (heard.kind === "workout") found({ kind: "workout", date, workout: heard.workout, sourceId: createWorkoutSourceId() });
    else if (heard.kind === "label") label(photos);
    else if (heard.kind === "body_scan") scan(photos);
    else ask(text);
  }
  return <Capture start={start} onClose={close} title="What would you like to log or ask?" example="I had two rotis and dal, or bench press 3 sets of 10 at 60 kilos" action="Send"
    names={[...usual.slice(0, 20).map((item) => item.food.name), ...exercises.slice(0, 45), ...foodWords]}
    photoTitle="Photograph a meal, workout or body scan" photoHint="Your plate, a packet's nutrition table, a workout notebook, a treadmill screen or an InBody sheet. Up to 3 photos." send={send} />;
}

/** Log it as it is, or open it in its own tab to change it first. */
export function EntryCard({ entry, data, save, done, change }: { entry: Entry; data: Snapshot; save: Save; done: () => void; change: (entry: Entry) => void }) {
  const [mealType, setMealType] = useState<MealType>(entry.kind === "food" ? entry.mealType : "snack");
  const [start, setStart] = useState(entry.kind === "workout" ? entry.workout.startTime ?? "" : "");
  const [minutes, setMinutes] = useState(entry.kind === "workout" ? String(entry.workout.measures.durationMin ?? "") : "");
  const links = <View style={{ ...row, flexWrap: "wrap" }}><Link title="Discard" action={done} /></View>;

  if (entry.kind === "food") {
    const { items, missing, date } = entry;
    const total = items.reduce((sum, item) => sum + (kcalOf(item) ?? 0), 0);
    return <Card title={"Food · " + dayName(date)}>
      <Segmented value={mealType} set={setMealType} options={mealTypes.map((type) => [type, type[0].toUpperCase() + type.slice(1)] as const)} />
      {items.map((item, index) => <View key={index}>
        <Label bold>{item.food.name}</Label>
        <Label muted size={13}>{fmt(Number(item.grams))} g · {kcalOf(item) == null ? "calories unknown" : fmt(Math.round(kcalOf(item)!)) + " kcal"}{item.said ? ` · from “${item.said}”` : ""}</Label>
      </View>)}
      {!!missing.length && <Label size={13}>Not found: {missing.join(", ")}. Choose “Change it first” to search for {missing.length === 1 ? "it" : "them"}.</Label>}
      {!!items.length && <Button title={`Log ${mealType}${total ? " · " + fmt(Math.round(total)) + " kcal" : ""}`} action={() => save("nutrition", () => ({
        date, mealType, notes: "", calories: null, protein: null, carbs: null, fat: null, fiber: null,
        name: mealName(items, data.meals, date, mealType), ingredients: ingredientsOf(items, data.zepp?.portions),
      }), done)} />}
      <Button secondary title="Change it first" action={() => change({ ...entry, mealType })} />
      {links}
    </Card>;
  }

  const { workout, date, sourceId } = entry;
  const type = workout.activityType, strength = type === "strength";
  const moves = workout.exercises.map((exercise) => ({ name: exercise.name, sets: heardSets(exercise) }));
  const complete = strength ? !!moves.length && moves.every((move) => move.sets.every((set) => set.reps && set.weight)) : !moves.length;
  const measures = Object.entries(heardMeasures(workout)).filter(([key]) => key !== "durationMin");
  function log() {
    save("workouts", () => {
      const length = minutes.trim() ? numeric(minutes) : 0, when = typedWhen(typedStart(date, start), length);
      const { groups, day } = dayOf(moves.map((move) => move.name));
      return {
        date, source: "fitnessbridge", sourceId, activityType: type, ...when,
        name: `${activityTitles[type]} #${data.workouts.filter((other) => other.date === date && (other.activityType || "strength") === type).length + 1}`,
        activityData: { ...Object.fromEntries(measures), durationMin: length },
        ...(strength ? {
          ...(day ? { split: "3 Days Split", workoutDay: day } : {}), muscleGroups: groups,
          exercises: moves.map((move) => ({ name: move.name, sets: move.sets.map(({ reps, repsRight, weight, setType }) => ({
            reps: numeric(reps), weight: numeric(weight), setType, ...(repsRight !== undefined ? { repsRight: numeric(repsRight) } : {}),
          })) })),
        } : {}),
      };
    }, done);
  }
  return <Card title={`${activityTitles[type]} · ${dayName(date)}`}>
    {moves.map((move, index) => <View key={index}>
      <Label bold>{move.name}</Label>
      <Label muted size={13}>{move.sets.map((set) => set.reps && set.weight
        ? setText({ reps: Number(set.reps), repsRight: set.repsRight ? Number(set.repsRight) : null, weight: Number(set.weight) })
        : `${set.reps || "?"} reps × ${set.weight || "?"} kg`).join(" · ")}</Label>
    </View>)}
    {measures.map(([key, value]) => {
      const [title, text] = activityLine(key, value);
      return <View key={key} style={{ ...row, justifyContent: "space-between" }}><Label muted size={13}>{title}</Label><Label size={13}>{text}</Label></View>;
    })}
    {complete ? <>
      <View style={{ ...row, alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}><Field title="Start time" value={start} set={setStart} placeholder="6:30 pm" /></View>
        <View style={{ flex: 1 }}><Field title="Minutes" number value={minutes} set={setMinutes} /></View>
      </View>
      <Button title="Log workout" action={log} />
    </> : <Label size={13}>Some sets are missing their reps or load.</Label>}
    <Button secondary={complete} title={complete ? "Change it first" : "Fill in the rest"} action={() => change({ ...entry, workout: { ...workout, startTime: start.trim() || null, measures: { ...workout.measures, ...(Number(minutes) > 0 ? { durationMin: Number(minutes) } : {}) } } })} />
    {links}
  </Card>;
}
