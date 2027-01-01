import React, { useRef, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { ActivityType, HeardWorkout, packets, PlanDay, Snapshot, storage, localDate, Week, Workout, WorkoutReview } from "./data";
import { Button, Card, dayName, Fail, Field, fmt, grid, Icon, Label, Link, row, Segmented, Theme, Tap, confirm, HoldPage } from "./ui";
import { DatePicker, History, workoutLine } from "./insights";
import { beginWorkout, clock, useWorkout, WorkoutControls } from "./workout";
import { RouteMap } from "./route";
import { adjustSet, bodyweightMove, canMerge, doneMoves, dropAt, DraftExercise, DraftSet, heardMeasures, heardSets, oneSided, plannedMoves, routeNote, setText, typedStart, typedWhen, volumeOf, workoutStats } from "./stats";
import { activityLine, clockText, effort, nextPeriod, summary } from "./metrics";
import { ProgressCard, savedTargets, SessionExtras } from "./progress";
import { Capture } from "./voice";
import { Review } from "./review";
import { liftsToday, NumberPicks, PlannedDay, SetPanel } from "./session";
import type { WorkoutStatus } from "../health";

export type Save = (
  path: string,
  body: () => unknown,
  clear?: () => void,
  method?: string,
  quiet?: boolean,
) => void;
type Props = { data: Snapshot; save: Save };

/** The numbers of one saved session: for a distance, the four that matter large and the rest on request. */
function SessionNumbers({ workout }: { workout: Workout }) {
  const [more, setMore] = useState(false);
  const main = summary(workout);
  const shown = main ? ["distanceKm", "averagePace", "averageHeartRate", "movingMin", "durationMin", "averageSpeedKph"] : [];
  const rest = Object.entries(workout.activityData || {}).filter(([name, value]) => !shown.includes(name) && value != null && value !== "").map(([name, value]) => [name, ...activityLine(name, value)]);
  // The whole session, pauses included, where that differs from the moving time above.
  if (main && workout.duration && Math.abs(workout.duration * 60 - main.seconds) >= 1) rest.unshift(["total", "Total time", clockText(workout.duration * 60)]);
  return <>
    {main && <View style={{ ...row, flexWrap: "wrap", rowGap: 10 }}>
      {[["Distance", main.km.toFixed(2) + " km"], [main.moving ? "Moving time" : "Time", main.seconds ? clockText(main.seconds) : "—"], ["Pace", main.pace ? main.pace + " /km" : "—"], ["Heart rate", main.bpm ? main.bpm + " bpm" : "—"]].map(([title, text]) =>
        <View key={title} style={{ width: "46%", gap: 2 }}><Label size={12} muted>{title}</Label><Label bold size={20}>{text}</Label></View>)}
    </View>}
    {!!main && !!rest.length && <Link title={more ? "Less" : "More"} action={() => setMore(!more)} />}
    {(!main || more) && rest.map(([name, title, text]) => <View key={name} style={{ ...row, justifyContent: "space-between" }}><Label size={13} muted>{title}</Label><Label size={13}>{text}</Label></View>)}
  </>;
}
export type DatedProps = Props & { draftTabRef: React.MutableRefObject<"Nutrition" | "Training" | null>; date: string; setDate: (date: string) => void };
export function numeric(input: string) {
  const text = input.trim().replace(",", ".");
  if (!/^\d*\.?\d+$/.test(text))
    throw new Error("Enter a non-negative number in each required field.");
  return Number(text);
}
const levels = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };
const gear = { gym: "Full gym", dumbbells: "Dumbbells at home", none: "No equipment" };
const pick = <T extends string>(options: Record<T, string>, value: T | null, set: (value: T | null) => void) =>
  (Object.keys(options) as T[]).map((key) => <Button key={key} title={options[key]} selected={value === key} action={() => set(value === key ? null : key)} />);
export function Targets({ data, save }: Props) {
  const [form, set] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(data.goals).map(([k, v]) => [k, String(v ?? "")]),
    ),
  );
  const [goalType, setGoalType] = useState(data.goals.goalType || "maintain");
  const [sex, setSex] = useState(data.goals.sex || null);
  const [experience, setExperience] = useState(data.goals.experience || null);
  const [equipment, setEquipment] = useState(data.goals.equipment || null);
  // A saved goal is shown, not asked for again.
  const [editing, setEditing] = useState(false);
  function edit() {
    set(Object.fromEntries(Object.entries(data.goals).map(([k, v]) => [k, String(v ?? "")])));
    setGoalType(data.goals.goalType || "maintain");
    setSex(data.goals.sex || null);
    setExperience(data.goals.experience || null);
    setEquipment(data.goals.equipment || null);
    setEditing(true);
  }
  const intake = <>
      {data.goals.currentWeight ? <>
        <Label bold>{data.goals.calories ? `Without a workout: ${fmt(data.goals.calories)} kcal` : "Save your goal to get daily targets."}</Label>
        {!!data.goals.calories && <Label muted>{fmt(data.goals.protein)} g protein · {fmt(data.goals.carbs)} g carbs · {fmt(data.goals.fat)} g fat</Label>}
        <Label muted size={12}>From your weight ({fmt(data.goals.currentWeight)} kg) and goal. Each workout adds what it burned to that day. Strength is capped, as bands read lifting high.{data.goals.heightCm && data.goals.age && data.goals.sex ? "" : " Add height, age and sex for a better estimate."}</Label>
      </> : <Label muted>Log your weight once under Nutrition → Trends to get daily targets.</Label>}
  </>;
  if (data.goals.goalType && !editing) {
    const { goalType: saved, targetWeight, heightCm, age, sex: savedSex } = data.goals;
    return (
      <Card title="Body & goals">
        <Label bold>{goalTypes.find(([value]) => value === saved)?.[1]}{targetWeight ? " · goal " + fmt(targetWeight) + " kg" : ""}</Label>
        <Label muted>{[heightCm && fmt(heightCm) + " cm", age && age + " years", savedSex && (savedSex === "male" ? "Male" : "Female")].filter(Boolean).join(" · ") || "Height, age and sex not filled in"}</Label>
        {!!data.zepp?.daily && <Label muted>{[data.goals.experience && levels[data.goals.experience], data.goals.equipment && gear[data.goals.equipment], data.goals.injuries && "Injuries: " + data.goals.injuries].filter(Boolean).join(" · ") || "Tap Edit to add your experience, equipment and injuries for better plans"}</Label>}
        {intake}
        <Button secondary icon="Edit" title="Edit" action={edit} />
      </Card>
    );
  }
  return (
    <Card title="Body & goals">
      <Label bold>Goal type</Label>
      <View style={{ ...row, flexWrap: "wrap" }}>
        {goalTypes.map(([value, title]) => <Button key={value} title={title} selected={goalType === value} action={() => setGoalType(value)} />)}
      </View>
      <Field title="Goal weight (kg)" number value={form.targetWeight || ""} set={(v) => set({ ...form, targetWeight: v })} />
      <Field title="Height (cm)" number value={form.heightCm || ""} set={(v) => set({ ...form, heightCm: v })} />
      {!!data.zepp?.profile && <>
        <Field title="Age (years)" number value={form.age || ""} set={(v) => set({ ...form, age: v })} />
        <Label bold>Sex</Label>
        <View style={{ ...row, flexWrap: "wrap" }}>
          {(["male", "female"] as const).map((value) => <Button key={value} title={value === "male" ? "Male" : "Female"} selected={sex === value} action={() => setSex(value)} />)}
        </View>
      </>}
      {!!data.zepp?.daily && <>
        <Label bold>Training experience</Label>
        <View style={{ ...row, flexWrap: "wrap" }}>{pick(levels, experience, setExperience)}</View>
        <Label bold>Equipment</Label>
        <View style={{ ...row, flexWrap: "wrap" }}>{pick(gear, equipment, setEquipment)}</View>
        <Field title="Injuries or moves to avoid (optional)" value={form.injuries || ""} set={(v) => set({ ...form, injuries: v.slice(0, 300) })} multiline placeholder="Left shoulder hurts on overhead press" />
        <Label muted size={12}>The coach plans around these. They are used from the next plan you make.</Label>
      </>}
      {intake}
      <Button
        title="Save goals"
        action={() =>
          save("goals", () => ({
            // The server works out the daily intake from these.
            currentWeight: null,
            calories: null,
            protein: null,
            carbs: null,
            fat: null,
            heightCm: form.heightCm ? numeric(form.heightCm) : null,
            ...(data.zepp?.profile ? { age: form.age ? numeric(form.age) : null, sex } : {}),
            ...(data.zepp?.daily ? { experience, equipment, injuries: form.injuries?.trim() || null } : {}),
            targetWeight: form.targetWeight ? numeric(form.targetWeight) : null,
            goalType,
          }), () => setEditing(false))
        }
      />
      {!!data.goals.goalType && <Button secondary title="Cancel" action={() => setEditing(false)} />}
    </Card>
  );
}

const empty = (): DraftExercise => ({ name: "", sets: [{ reps: "", weight: "", setType: "normal" }] });
export function createWorkoutSourceId() {
  return `fitnessbridge-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
export const activityTitles: Record<ActivityType, string> = {
  strength: "Strength training", running: "Running", hyrox: "HYROX", boxing: "Boxing",
  swimming: "Swimming", cycling: "Cycling", mma: "MMA", custom: "Custom activity",
};
export const activityName = (type: ActivityType) => activityTitles[type].replace(/ (training|activity)$/, "");
export const goalTypes = [
  ["lose_weight", "Lose weight"],
  ["maintain", "Maintain"],
  ["build_muscle", "Build muscle"],
  ["gain_weight", "Gain weight"],
] as const;
const splitOptions = ["3 Days Split", "4 Days Split", "5 Days Split", "6 Days Split", "Upper / Lower", "Full Body", "One Body Part a Day", "Custom Split"];
const defaultGroups: Record<string, string[]> = {
  Push: ["Chest", "Shoulders", "Triceps"], Pull: ["Back", "Biceps"],
  Legs: ["Quadriceps", "Hamstrings", "Glutes", "Calves"],
  Upper: ["Chest", "Back", "Shoulders", "Biceps", "Triceps"],
  Lower: ["Quadriceps", "Hamstrings", "Glutes", "Calves"],
  "Full body": ["Chest", "Back", "Shoulders", "Quadriceps", "Hamstrings", "Glutes", "Biceps", "Triceps", "Calves", "Abs"],
};
const groupExercises: Record<string, string[]> = {
  Chest: ["Bench press", "Incline bench press", "Decline bench press", "Dumbbell bench press", "Incline dumbbell press", "Machine chest press", "Cable fly", "Dumbbell fly", "Pec deck", "Push-up", "Chest dip"],
  Shoulders: ["Overhead press", "Dumbbell shoulder press", "Arnold press", "Machine shoulder press", "Lateral raise", "Cable lateral raise", "Front raise", "Rear delt fly", "Face pull", "Upright row", "Shrug"],
  Triceps: ["Triceps pushdown", "Rope pushdown", "Skull crusher", "Overhead triceps extension", "Close-grip bench press", "Triceps dip", "Triceps kickback", "Single-arm pushdown"],
  Back: ["Deadlift", "Pull-up", "Chin-up", "Lat pulldown", "Barbell row", "Dumbbell row", "One-arm row", "T-bar row", "Seated cable row", "Chest-supported row", "Straight-arm pulldown", "Back extension", "Rack pull"],
  Biceps: ["Dumbbell curl", "Barbell curl", "EZ-bar curl", "Hammer curl", "Incline dumbbell curl", "Preacher curl", "Concentration curl", "Cable curl"],
  Quadriceps: ["Squat", "Front squat", "Hack squat", "Goblet squat", "Leg press", "Leg extension", "Walking lunge", "Reverse lunge", "Bulgarian split squat", "Step-up"],
  Hamstrings: ["Romanian deadlift", "Stiff-leg deadlift", "Leg curl", "Seated leg curl", "Nordic curl", "Good morning", "Single-leg Romanian deadlift"],
  Glutes: ["Hip thrust", "Glute bridge", "Sumo deadlift", "Cable kickback", "Hip abduction", "Bulgarian split squat", "Kettlebell swing"],
  Calves: ["Standing calf raise", "Seated calf raise", "Leg press calf raise", "Single-leg calf raise", "Tibialis raise"],
  Abs: ["Plank", "Side plank", "Cable crunch", "Crunch", "Hanging leg raise", "Lying leg raise", "Russian twist", "Ab wheel rollout", "Mountain climber"],
};
/** Every exercise name known, the user's own first. */
export const exerciseNames = (workouts: Workout[]) =>
  [...new Set([...workouts.flatMap((workout) => (workout.exercises || []).map((exercise) => exercise.name)), ...Object.values(groupExercises).flat()])].slice(0, 300);
/** The muscle groups these exercises train, and the push, pull or legs day they make up, if one does. */
export function dayOf(names: string[]) {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  const groups = Object.keys(groupExercises).filter((group) => groupExercises[group].some((name) => wanted.has(name.toLowerCase())));
  return { groups, day: groups.length ? ["Push", "Pull", "Legs"].find((day) => groups.every((group) => defaultGroups[day].includes(group))) : undefined };
}
type ActivityField = { key: string; title: string; number?: boolean; options?: string[] };
function ChoiceScroll({ children }: React.PropsWithChildren) {
  return <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={{ ...row, paddingRight: 8 }}>{children}</ScrollView>;
}
/** The grip that drags a row up or down its list. */
function Grip({ label, drag, drop, step }: { label: string; drag: (dy: number) => void; drop: (dy: number) => void; step: (by: number) => void }) {
  const c = React.useContext(Theme);
  const start = useRef(0);
  const hold = React.useContext(HoldPage);
  return <View onStartShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
    onResponderGrant={({ nativeEvent }) => { start.current = nativeEvent.pageY; hold(true); }}
    onResponderMove={({ nativeEvent }) => drag(nativeEvent.pageY - start.current)}
    onResponderRelease={({ nativeEvent }) => { hold(false); drop(nativeEvent.pageY - start.current); }}
    onResponderTerminate={() => { hold(false); drop(0); }}
    accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
    onAccessibilityAction={(event) => step(event.nativeEvent.actionName === "increment" ? -1 : 1)} style={{ width: 32, height: 44, justifyContent: "center" }}>
    <Icon name="Grip" color={c.muted} />
  </View>;
}
const activityFields: Partial<Record<ActivityType, ActivityField[]>> = {
  running: [
    { key: "runType", title: "Running type", options: ["Outdoor", "Treadmill", "Trail", "Interval"] },
    { key: "distanceKm", title: "Distance (km)", number: true }, { key: "durationMin", title: "Duration (min)", number: true },
    { key: "averagePace", title: "Average pace (min/km)" }, { key: "averageSpeedKph", title: "Average speed (km/h)", number: true },
    { key: "elevationM", title: "Elevation (m)", number: true }, { key: "averageHeartRate", title: "Average heart rate (bpm)", number: true }, { key: "notes", title: "Notes" },
  ],
  hyrox: [
    { key: "sessionKind", title: "HYROX session", options: ["Full simulation", "Station workout", "Run + stations", "Custom"] },
    { key: "station", title: "Station", options: ["SkiErg", "Sled push", "Sled pull", "Burpee broad jumps", "Rowing", "Farmers carry", "Sandbag lunges", "Wall balls"] },
    { key: "distanceM", title: "Distance (m)", number: true }, { key: "reps", title: "Repetitions", number: true },
    { key: "loadKg", title: "Load (kg)", number: true }, { key: "durationMin", title: "Duration (min)", number: true }, { key: "notes", title: "Notes" },
  ],
  boxing: [
    { key: "boxingKind", title: "Session type", options: ["Shadow boxing", "Heavy bag", "Pad work", "Sparring", "Footwork", "Custom"] },
    { key: "rounds", title: "Rounds", number: true }, { key: "roundDurationMin", title: "Round duration (min)", number: true },
    { key: "restDurationMin", title: "Rest between rounds (min)", number: true }, { key: "intensity", title: "Intensity", options: ["Easy", "Moderate", "Hard"] }, { key: "notes", title: "Notes" },
  ],
  swimming: [
    { key: "waterType", title: "Swim type", options: ["Pool", "Open water"] }, { key: "stroke", title: "Stroke", options: ["Freestyle", "Breaststroke", "Backstroke", "Butterfly", "Mixed", "Drills"] },
    { key: "poolLengthM", title: "Pool length (m)", number: true }, { key: "laps", title: "Laps", number: true },
    { key: "distanceM", title: "Distance (m)", number: true }, { key: "durationMin", title: "Duration (min)", number: true }, { key: "averageHeartRate", title: "Average heart rate (bpm)", number: true },
  ],
  cycling: [
    { key: "rideType", title: "Ride type", options: ["Road", "Indoor", "Mountain", "Intervals", "Endurance"] },
    { key: "distanceKm", title: "Distance (km)", number: true }, { key: "durationMin", title: "Duration (min)", number: true },
    { key: "averageSpeedKph", title: "Average speed (km/h)", number: true }, { key: "maxSpeedKph", title: "Maximum speed (km/h)", number: true },
    { key: "elevationM", title: "Elevation gain (m)", number: true }, { key: "averageHeartRate", title: "Average heart rate (bpm)", number: true }, { key: "averagePowerWatts", title: "Average power (watts)", number: true }, { key: "notes", title: "Notes" },
  ],
  mma: [
    { key: "trainingKind", title: "Training type", options: ["Striking", "Wrestling", "Grappling", "Brazilian Jiu-Jitsu", "Sparring", "Mixed MMA"] },
    { key: "rounds", title: "Rounds", number: true }, { key: "roundDurationMin", title: "Round duration (min)", number: true },
    { key: "restDurationMin", title: "Rest between rounds (min)", number: true }, { key: "intensity", title: "Intensity", options: ["Easy", "Moderate", "Hard"] },
    { key: "techniques", title: "Techniques" }, { key: "notes", title: "Notes" },
  ],
  custom: [
    { key: "durationMin", title: "Duration (min)", number: true }, { key: "distanceKm", title: "Distance (km)", number: true },
    { key: "reps", title: "Repetitions", number: true }, { key: "loadKg", title: "Load (kg)", number: true },
    { key: "rounds", title: "Rounds", number: true }, { key: "notes", title: "Notes" },
  ],
};

/** The approved plan as last read, so the tab opens with it and nothing moves when the new copy arrives. */
let lastWeek: Week | null = null;
export function Training({ draftTabRef, data, save, date, setDate, scrollToTop, hear, review, incoming, taken, loadPlan }: DatedProps & {
  scrollToTop: () => void; hear: ReturnType<typeof packets>["hear"];
  review: (id: number, explain: boolean) => Promise<WorkoutReview>;
  /** Handed over from the Coach to change before logging; "taken" is called once it is in the form. */
  incoming?: HeardWorkout | null; taken?: () => void;
  /** The approved week, on servers that plan one. */
  loadPlan?: () => Promise<Week | null>;
}) {
  const c = React.useContext(Theme);
  const fail = React.useContext(Fail);
  const [historyPageState, setHistoryPageState] = useState({ date, page: 0 });
  const setHistoryPage = (page: number) => setHistoryPageState({ date, page });
  const [activityType, setActivityType] = useState<ActivityType>("strength");
  const [view, setView] = useState<"log" | "history" | "progress">("log");
  const [manualOpen, setManualOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [openWorkout, setOpenWorkout] = useState<string | null>(null);
  const [customSessionName, setCustomSessionName] = useState("");
  const [editingWorkoutId, setEditingWorkoutId] = useState<number | null>(null);
  const [draftDate, setDraftDate] = useState<string | null>(null);
  const [startTime, setStartTime] = useState("");
  const [exercisePickerOpen, setExercisePickerOpen] = useState(false);
  const [exerciseSearch, setExerciseSearch] = useState("");
  const [moves, setMoves] = useState<DraftExercise[]>([]);
  const [expandedExercise, setExpandedExercise] = useState<string | null>(null);
  const [split, setSplit] = useState("3 Days Split");
  const [workoutDay, setWorkoutDay] = useState("Push");
  const [setupOpen, setSetupOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState<number | null>(null);
  /** The box being set in the exercise list, so one row of numbers can follow it. */
  const [box, setBox] = useState<{ name: string; set: number; field: "reps" | "repsRight" | "weight" } | null>(null);
  /** The exercise being dragged to another place, and the rows' heights to tell where it is. */
  const [drag, setDrag] = useState<{ from: number; dy: number } | null>(null);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [muscleGroups, setMuscleGroups] = useState(defaultGroups.Push);
  const [activityData, setActivityData] = useState<Record<string, string>>({});
  const [mergeSelectionOpen, setMergeSelectionOpen] = useState(false);
  const [selectedWorkoutState, setSelectedWorkoutState] = useState({ date, ids: [] as number[] });
  const selectedWorkoutIds = selectedWorkoutState.date === date ? selectedWorkoutState.ids : [];
  const selectWorkout = (id: number) => setSelectedWorkoutState((current) => ({
    date,
    ids: (current.date === date ? current.ids : []).includes(id)
      ? (current.date === date ? current.ids : []).filter((selected) => selected !== id)
      : [...(current.date === date ? current.ids : []), id],
  }));
  const [week, setWeek] = useState(lastWeek);
  const [focus, setFocus] = useState<string | null>(null);
  const [swapping, setSwapping] = useState<string | null>(null);
  // Once per visit to the tab: the plan only changes in the Coach tab.
  React.useEffect(() => { loadPlan?.().then((read) => { lastWeek = read; setWeek(read); }, () => undefined); }, []);
  const draftSourceId = useRef<string | null>(null);
  const live = useWorkout();
  const running = live.status !== null;
  const [timing, setTiming] = useState<{ startedAt: string; duration?: number; route?: Workout["route"] } | null>(null);
  const [draftLoaded, setDraftLoaded] = useState(false);
  // Entered work keeps its date. A chosen split or activity is remembered too, but must not hold an old date.
  const entered = Boolean(timing || editingWorkoutId !== null || moves.length || customSessionName || Object.keys(activityData).length);
  const hasDraft = Boolean(entered || exercisePickerOpen || activityType !== "strength" || setupOpen || workoutDay !== "Push" || split !== "3 Days Split" || muscleGroups !== defaultGroups.Push);
  React.useEffect(() => {
    if (!entered) return;
    draftTabRef.current = "Training";
    return () => { draftTabRef.current = null; };
  }, [draftTabRef, entered]);
  // Keep the session across tab switches and app restarts: it is filled in during a workout.
  React.useEffect(() => {
    void storage.get("sessionDraft").then((saved) => {
      if (!saved) return;
      const draft = JSON.parse(saved);
      setActivityType(draft.activityType);
      setCustomSessionName(draft.customSessionName);
      setEditingWorkoutId(draft.editingWorkoutId);
      setDraftDate(draft.draftDate);
      if (draft.timing || draft.editingWorkoutId !== null || draft.moves.length || draft.customSessionName || Object.keys(draft.activityData).length) setDate(draft.draftDate || draft.date);
      setMoves(draft.moves);
      setSplit(draft.split);
      setWorkoutDay(draft.workoutDay);
      setMuscleGroups(draft.muscleGroups);
      setActivityData(draft.activityData);
      setTiming(draft.timing);
      setStartTime(draft.startTime || "");
      draftSourceId.current = draft.sourceId;
    }).catch(() => {}).finally(() => setDraftLoaded(true));
  }, []);
  React.useEffect(() => {
    if (!draftLoaded) return;
    // The id is stored with the draft, so saving twice can never create two workouts.
    if (hasDraft) draftSourceId.current ||= createWorkoutSourceId();
    void storage.set("sessionDraft", hasDraft ? JSON.stringify({ date, activityType, customSessionName, editingWorkoutId, draftDate, moves, split, workoutDay, muscleGroups, activityData, timing, startTime, sourceId: draftSourceId.current }) : "");
  }, [draftLoaded, date, activityType, customSessionName, editingWorkoutId, draftDate, moves, split, workoutDay, muscleGroups, activityData, timing, startTime]);
  // Siri can start a workout without the form: fill in its activity and start time.
  React.useEffect(() => {
    const status = live.status;
    if (!draftLoaded || !status || timing || editingWorkoutId !== null) return;
    void Promise.resolve().then(() => {
      const today = localDate();
      setActivityType(status.activity as ActivityType);
      setDraftDate(today);
      setDate(today);
      setTiming({ startedAt: new Date(status.startedAt * 1000).toISOString() });
    });
  }, [draftLoaded, live.status?.startedAt]);
  const sameDay = data.workouts.filter((workout) => workout.date === date);
  const lastPage = Math.max(0, Math.ceil(sameDay.length / 10) - 1);
  const historyPage = historyPageState.date === date ? Math.min(historyPageState.page, lastPage) : 0;
  const stored = sameDay.filter((workout) => workout.editable && typeof workout.id === "number");
  const selected = stored.filter((workout) => selectedWorkoutIds.includes(workout.id as number));
  // Offered only for records that can be copies of the same session as another one.
  const canSelect = (workout: typeof sameDay[number]) =>
    (selected.length ? selected : stored).some((other) => other.id !== workout.id && canMerge(workout, other));
  const sessionNumber = data.workouts.filter((workout) => workout.date === date && (workout.activityType || "strength") === activityType).length + 1;
  const defaultSessionName = activityTitles[activityType] + " #" + sessionNumber;
  const sessionName = customSessionName.trim() || defaultSessionName;
  const activityTypes = Object.keys(activityTitles) as ActivityType[];
  function change(i: number, move: DraftExercise) {
    setMoves(moves.map((current, n) => n === i ? move : current));
  }
  function selectDay(day: string) {
    setWorkoutDay(day);
    setMuscleGroups(defaultGroups[day] || []);
  }
  function previousExercise(exerciseName: string) {
    const sameGroups = (groups?: string[]) => [...(groups || [])].sort().join("|") === [...muscleGroups].sort().join("|");
    const sameContext = [...data.workouts]
      .filter((workout) => workout.date <= date && (workout.activityType || "strength") === activityType && workout.workoutDay === workoutDay && sameGroups(workout.muscleGroups))
      .sort((a, b) => b.date.localeCompare(a.date))
      .flatMap((workout) => workout.exercises || [])
      .find((exercise) => exercise.name.toLowerCase() === exerciseName.toLowerCase());
    if (sameContext) return sameContext;
    return [...data.workouts]
      .filter((workout) => workout.date <= date && (workout.activityType || "strength") === "strength")
      .sort((a, b) => b.date.localeCompare(a.date))
      .flatMap((workout) => workout.exercises || [])
      .find((exercise) => exercise.name.toLowerCase() === exerciseName.toLowerCase());
  }
  const muscleOptions = [...new Set(Object.values(defaultGroups).flat())];
  const sameMuscleGroups = (groups?: string[]) => [...(groups || [])].sort().join("|") === [...muscleGroups].sort().join("|");
  const exactHistory = data.workouts.filter((workout) => (workout.activityType || "strength") === activityType && workout.workoutDay === workoutDay && sameMuscleGroups(workout.muscleGroups));
  const dayHistory = data.workouts.filter((workout) => (workout.activityType || "strength") === activityType && workout.workoutDay === workoutDay);
  const relevantWorkouts = exactHistory.length ? exactHistory : dayHistory;
  const frequency = new Map<string, number>();
  for (const workout of relevantWorkouts) {
    for (const exercise of workout.exercises || []) frequency.set(exercise.name, (frequency.get(exercise.name) || 0) + 1);
  }
  const exerciseOptions = [...new Set([
    ...[...frequency.keys()].sort((a, b) => (frequency.get(b) || 0) - (frequency.get(a) || 0)),
    ...muscleGroups.flatMap((group) => groupExercises[group] || []),
  ])];
  // Typing searches every exercise, not only the muscle groups picked for today.
  const searchable = exerciseSearch.trim() ? [...new Set([...exerciseOptions, ...Object.values(groupExercises).flat()])] : exerciseOptions;
  const visibleExercises = searchable.filter((item) => !(swapping !== null && moves.some((move) => move.name.toLowerCase() === item.toLowerCase())) && item.toLowerCase().includes(exerciseSearch.trim().toLowerCase()));
  function closePicker() {
    setExercisePickerOpen(false);
    setExerciseSearch("");
    setSwapping(null);
  }
  function addExercise(exerciseName: string) {
    if (moves.some((move) => move.name.toLowerCase() === exerciseName.toLowerCase())) {
      closePicker();
      return;
    }
    const previous = previousExercise(exerciseName);
    const newMove = {
      name: exerciseName,
      sets: previous
        ? previous.sets.map((set) => ({ suggested: true, reps: String(set.reps), ...(set.repsRight != null ? { repsRight: String(set.repsRight) } : {}), weight: String(set.weight), setType: set.setType || "normal" as const }))
        : empty().sets.map((set) => ({ ...set, suggested: true, ...(data.zepp?.sides && oneSided(exerciseName) ? { repsRight: "" } : {}), ...(bodyweightMove(exerciseName) ? { weight: "0" } : {}) })),
    };
    // A swap keeps the sets already done under the old name, and takes over as many as were left.
    setMoves(swapping === null ? [...moves, newMove] : moves.flatMap((move) => {
      if (move.name !== swapping) return [move];
      const finished = move.sets.filter((set) => set.period !== undefined), count = move.sets.length - finished.length || move.sets.length;
      const sets = Array.from({ length: count }, (_, n) => {
        const set = newMove.sets[Math.min(n, newMove.sets.length - 1)], { reps } = move.sets[move.sets.length - 1];
        // Never logged before: the reps that were planned here still say what to aim for.
        return previous ? set : { ...set, reps, ...(set.repsRight !== undefined ? { repsRight: reps } : {}) };
      });
      return [...(finished.length ? [{ ...move, sets: finished }] : []), { ...newMove, sets, ...(move.rest ? { rest: move.rest } : {}) }];
    }));
    // Not while a set is being timed: "Set done" must still mean the exercise it was started on.
    if (!running) setExpandedExercise(exerciseName); else if (live.status?.phase !== "working") setFocus(exerciseName);
    closePicker();
  }
  // ponytail: the page does not scroll while dragging; add it if lists outgrow the screen.
  function reorder(from: number, to: number) {
    if (to === from || to < 0 || to >= moves.length) return;
    const next = [...moves];
    next.splice(to, 0, ...next.splice(from, 1));
    setMoves(next);
    setMoreOpen(null);
    setFocus(null);
  }
  function setPreset(index: number, count: number, reps: number) {
    const current = moves[index];
    const load = current.sets[0]?.weight || "";
    change(index, { ...current, sets: Array.from({ length: count }, () => ({ reps: String(reps), ...(current.sets[0].repsRight !== undefined ? { repsRight: String(reps) } : {}), weight: load, setType: "normal" })) });
  }
  function updateSet(index: number, setIndex: number, field: keyof DraftSet, value: string) {
    const move = moves[index];
    change(index, { ...move, sets: move.sets.map((set, n) => n === setIndex ? { ...set, [field]: value, suggested: undefined } : set) });
  }
  function addSet(index: number) {
    const { sets } = moves[index], { reps, repsRight, weight, setType } = sets[sets.length - 1];
    change(index, { ...moves[index], sets: [...sets, { suggested: running || undefined, reps, ...(repsRight !== undefined ? { repsRight } : {}), weight, setType }] });
  }
  const [statsNote, setStatsNote] = useState("");
  /** Put a said or photographed workout into the form, next to anything already there. */
  function fill(heard: HeardWorkout) {
    const type = entered || running ? activityType : heard.activityType;
    if (type !== heard.activityType && !(type === "strength" && heard.exercises.length))
      throw new Error(`That sounds like ${activityTitles[heard.activityType].toLowerCase()}, but ${activityTitles[type].toLowerCase()} is open here. Save or discard it first.`);
    const measures = heardMeasures(heard);
    // A timed workout knows its own length.
    if (running || timing) delete measures.durationMin;
    const next = [...moves];
    for (const exercise of heard.exercises) {
      const at = next.findIndex((move) => move.name.toLowerCase() === exercise.name.toLowerCase());
      if (at < 0) next.push({ name: exercise.name, sets: heardSets(exercise) });
      else next[at] = { ...next[at], sets: [...next[at].sets.filter((set) => !set.suggested), ...heardSets(exercise)] };
    }
    const { day } = dayOf(heard.exercises.map((exercise) => exercise.name));
    if (!moves.length && !running && editingWorkoutId === null && split === "3 Days Split" && day && day !== workoutDay) selectDay(day);
    setActivityType(type);
    setMoves(next);
    setActivityData((current) => ({ ...current, ...Object.fromEntries(Object.entries(measures).map(([key, value]) => [key, String(value)])) }));
    if (heard.startTime && !timing) setStartTime(heard.startTime);
    if (!running) setManualOpen(true);
    const blank = next.find((move) => move.sets.some((set) => !set.reps || !set.weight));
    setExpandedExercise(blank?.name ?? null);
    setStatsNote(blank ? "Fill in the empty boxes, and check the rest before saving." : "Check these before saving.");
  }
  async function hearWorkout(text: string, photos: string[]) {
    const heard = await hear({ text, photos, exercises: exerciseNames(data.workouts), expect: "workout" });
    if (heard.kind !== "workout") throw new Error("No workout was found. Try again.");
    fill(heard.workout);
    if (heard.daysAgo && !entered && !running) {
      const day = new Date();
      day.setDate(day.getDate() - heard.daysAgo);
      setDate(localDate(day));
    }
  }
  // The saved draft comes back first, so nothing in it is lost.
  const waiting = React.useRef(incoming);
  React.useEffect(() => {
    const heard = waiting.current;
    if (!draftLoaded || !heard) return;
    waiting.current = null;
    void Promise.resolve().then(() => {
      try { fill(heard); taken?.(); } catch (e) { fail(e instanceof Error ? e.message : "That could not be added."); }
    });
  });
  /** Put a planned day into the form, in place of the empty one. */
  function fillPlanned(day: PlanDay) {
    const next = plannedMoves(day, (name) => previousExercise(name)?.sets);
    const named = Object.keys(defaultGroups).find((name) => day.focus.toLowerCase().includes(name.toLowerCase()));
    const { groups } = dayOf(next.map((move) => move.name));
    setActivityType("strength");
    setSplit(named === "Upper" || named === "Lower" ? "Upper / Lower" : named === "Full body" ? "Full Body" : named ? "3 Days Split" : "Custom Split");
    setWorkoutDay(named ?? day.focus);
    setMuscleGroups(named ? defaultGroups[named] : groups);
    setMoves(next);
    setFocus(null);
    setExpandedExercise(null);
  }
  function startPlanned(day: PlanDay) {
    fillPlanned(day);
    void beginWorkout("strength").then(() => { workoutStarted(); scrollToTop(); return live.refresh(); })
      .catch((e) => fail(e instanceof Error ? e.message : "Could not start the workout."));
  }
  function workoutStarted() {
    setStatsNote("");
    const today = localDate();
    setDraftDate(today);
    setDate(today);
    setTiming({ startedAt: new Date().toISOString() });
    setMoves((current) => current.map((move) => ({ ...move, sets: move.sets.map(({ period: _old, ...set }) => set) })));
    setSetupOpen(false);
  }
  function workoutEnded(last: WorkoutStatus | null) {
    if (!last) return;
    const count = (list: DraftExercise[]) => list.reduce((sum, move) => sum + move.sets.length, 0);
    setStatsNote([routeNote(last), count(doneMoves(moves)) < count(moves) ? "Sets you did not do were left out." : ""].filter(Boolean).join(" "));
    const duration = Math.round((Date.now() / 1000 - last.startedAt) / 6) / 10;
    // The timer is gone after this, so keep the rests with their sets.
    setMoves((current) => doneMoves(current).map((move) => ({ ...move, sets: move.sets.map((set) => set.period === undefined ? set : { ...set, restSeconds: last.periods[set.period]?.rest }) })));
    setFocus(null);
    setExpandedExercise(null);
    setTiming({ startedAt: new Date(last.startedAt * 1000).toISOString(), duration, route: last.route });
    // Measured values fill whatever was not typed in.
    void savedTargets().then((targets) => {
      const score = effort(last.heartBuckets || {}, Number(targets.maxHr) || 190);
      if (score) setActivityData((current) => ({ ...current, effort: current.effort || String(score) }));
    });
    setActivityData((current) => ({ ...workoutStats(last, duration), ...Object.fromEntries(Object.entries(current).filter(([, value]) => value.trim())) }));
  }
  const usedPeriods = moves.flatMap((move) => move.sets.flatMap((set) => set.period === undefined ? [] : [set.period]));
  /** "Set done" also starts the break, so one tap covers both. */
  async function setDone(index: number, setIndex: number) {
    // A set already timed but not filled in goes first, without stopping the one running now.
    const waiting = live.status?.manual && nextPeriod(live.status, usedPeriods) !== null;
    const now = live.status?.phase === "working" && !waiting ? await live.startBreak() : await live.refresh();
    const period = now && nextPeriod(now, usedPeriods);
    if (!now || period === null) return false;
    setMoves((current) => current.map((move, i) => i !== index ? move : {
      ...move,
      sets: move.sets.map((set, n) => n === setIndex ? { ...set, suggested: undefined, period, workSeconds: now.periods[period].work } : set),
    }));
    return true;
  }
  function saveSession() {
    if (activityType === "strength" && !moves.length) throw new Error("Add at least one exercise before saving this strength session.");
    // Every session needs its time: that is how Zepp's copy of it is recognised.
    let when = timing?.duration ? { startedAt: timing.startedAt, duration: timing.duration } : null;
    // A workout already saved without them stays editable; a typed start time is still checked.
    if (!when && editingWorkoutId !== null && !startTime.trim()) {
      const minutes = Number(activityData.durationMin);
      when = { ...(timing?.startedAt ? { startedAt: timing.startedAt } : {}), ...(minutes > 0 && minutes <= 1440 ? { duration: minutes } : {}) } as NonNullable<typeof when>;
    }
    if (!when) {
      // A start recorded by workout mode is used as it is, even if its end was never seen.
      const start = timing?.startedAt ? new Date(timing.startedAt) : typedStart(draftDate || date, startTime);
      when = typedWhen(start, Number(activityData.durationMin));
    }
    if (!draftSourceId.current) {
      draftSourceId.current = createWorkoutSourceId();
    }
    // Measured values are kept even where the activity has no box for them.
    const numbers = new Set((activityFields[activityType] || []).filter((field) => field.number).map((field) => field.key));
    ["durationMin", "distanceKm", "averageSpeedKph", "maxSpeedKph", "elevationM", "averageHeartRate", "maxHeartRate", "movingMin", "effort", "calories", "steps", "stepCalories", "stepDistanceKm", "bandAverageHeartRate", "bandMaxHeartRate"].forEach((key) => numbers.add(key));
    const metrics = Object.fromEntries(Object.entries(activityData).flatMap(([key, value]) =>
      value.trim() ? [[key, numbers.has(key) ? numeric(value.trim()) : value.trim()]] : []));
    save(editingWorkoutId === null ? "workouts" : `workouts/${editingWorkoutId}`, () => ({
      date: draftDate || date,
      name: sessionName,
      source: "fitnessbridge",
      sourceId: draftSourceId.current,
      activityType,
      // Start and length let the server match this to the strap's and Zepp's copy.
      ...when,
      // A server without split support only takes latitude and longitude.
      ...(data.zepp?.routes && timing?.route?.length ? { route: data.zepp.splits ? timing.route : timing.route.map((point) => point.slice(0, 2)) } : {}),
      activityData: metrics,
      ...(activityType === "strength" ? {
        split,
        workoutDay,
        muscleGroups,
        exercises: moves.map((move) => ({
          name: move.name.trim(),
          sets: move.sets.map((set) => ({
            weight: numeric(set.weight), reps: numeric(set.reps), setType: set.setType,
            ...(data.zepp?.sides && set.repsRight !== undefined ? { repsRight: numeric(set.repsRight) } : {}),
            // Older servers reject unknown fields; only the current one reports Zepp status.
            ...(data.zepp ? { workSeconds: set.workSeconds, restSeconds: set.restSeconds } : {}),
          })),
        })),
      } : {}),
    }), () => {
      setCustomSessionName("");
      setStartTime("");
      setEditingWorkoutId(null);
      setDraftDate(null);
      setMoves([]);
      setExpandedExercise(null);
      setActivityData({});
      setExerciseSearch("");
      setExercisePickerOpen(false);
      setTiming(null);
      setStatsNote("");
      setManualOpen(false);
      setMoreOpen(null);
      setView("history");
      setOpenWorkout(draftSourceId.current);  // shows its review
      draftSourceId.current = null;
      void storage.set("sessionDraft", "");  // also when the tab has been left
    }, editingWorkoutId === null ? undefined : "PUT");
  }
  function discard() {
    if (!entered) return cancelWorkoutEdit();
    confirm(editingWorkoutId === null ? "Discard this workout?" : "Discard your changes?", "Discard", cancelWorkoutEdit);
  }
  function editWorkout(workout: NonNullable<typeof sameDay[number]>) {
    if (!entered) return openForEdit(workout);
    confirm("Replace your unsaved workout?", "Replace", () => openForEdit(workout), "What is in the Log tab has not been saved.");
  }
  function openForEdit(workout: NonNullable<typeof sameDay[number]>) {
    if (typeof workout.id !== "number") return;
    const manual = workout.sourceRecords?.find((record) => record.source === "fitnessbridge") as Partial<typeof workout> | undefined;
    // A blank in the typed copy must not hide a time or length the saved workout already has.
    const source = manual ? { ...workout, ...Object.fromEntries(Object.entries(manual).filter(([, value]) => value != null)) as typeof manual } : workout;
    setEditingWorkoutId(workout.id);
    setDraftDate(workout.date);
    setActivityType(source.activityType || "strength");
    // A band-detected session has only Zepp's name: start from the default for the chosen type.
    setCustomSessionName(manual ? source.name : "");
    setSplit(source.split || "3 Days Split");
    setWorkoutDay(source.workoutDay || "Push");
    setMuscleGroups(source.muscleGroups || defaultGroups[source.workoutDay || "Push"] || []);
    setMoves((source.exercises || []).map((exercise) => ({
      name: exercise.name,
      sets: exercise.sets.map((set) => ({
        reps: String(set.reps),
        ...(set.repsRight != null ? { repsRight: String(set.repsRight) } : {}),
        weight: String(set.weight),
        setType: set.setType || "normal",
        workSeconds: set.workSeconds,
        restSeconds: set.restSeconds,
      })),
    })));
    setActivityData({
      ...(source.duration ? { durationMin: String(source.duration) } : {}),
      ...Object.fromEntries(Object.entries(source.activityData || {}).map(([key, value]) => [key, value == null ? "" : String(value)])),
    });
    draftSourceId.current = source.sourceId || `fitnessbridge-edit-${workout.id}`;
    setTiming(source.startedAt ? { startedAt: source.startedAt, duration: source.duration, route: source.route } : null);
    setStartTime("");
    setExerciseSearch("");
    setExercisePickerOpen(false);
    setExpandedExercise(null);
    setMoreOpen(null);
    setView("log");
    scrollToTop();
  }
  // The boxes to fill in by hand stay closed until there is something to fill in.
  const picker = <View style={{ gap: 9 }}>
    {swapping !== null && <Label bold>Swap {swapping} for</Label>}
    <Field title="Search exercises" value={exerciseSearch} set={setExerciseSearch} placeholder="Type an exercise name" />
    <View style={{ maxHeight: 250, borderWidth: 1, borderColor: c.border, borderRadius: 12, overflow: "hidden" }}>
      <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="always">
        {visibleExercises.length ? visibleExercises.map((exerciseName, index) => {
          const previous = previousExercise(exerciseName);
          const count = frequency.get(exerciseName);
          return <Tap key={exerciseName} accessibilityRole="button" onPress={() => addExercise(exerciseName)} style={{ paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: index === visibleExercises.length - 1 ? 0 : 1, borderBottomColor: c.border }}>
            <View style={{ ...row, justifyContent: "space-between" }}>
              <Label bold>{exerciseName}</Label>
              {count ? <Label size={12} muted>{count}× logged</Label> : null}
            </View>
            {previous && <Label size={12} muted>Last: {previous.sets.map((set) => setText(set).replace(/ /g, "\u00a0")).join(" · ")}</Label>}
          </Tap>;
        }) : <View style={{ padding: 14 }}><Label muted>No matching exercise.</Label></View>}
      </ScrollView>
    </View>
    {!!exerciseSearch.trim() && !searchable.some((exercise) => exercise.toLowerCase() === exerciseSearch.trim().toLowerCase()) && <Button secondary title={'Add custom exercise: ' + exerciseSearch.trim()} action={() => addExercise(exerciseSearch.trim())} />}
  </View>;
  const guided = running && !!live.status?.manual && moves.length > 0;
  const panel = guided && exercisePickerOpen && swapping !== null ? <>{picker}<Link title="Keep it" action={closePicker} /></> : guided ? <SetPanel status={live.status!} moves={moves} focus={focus} startSet={() => void live.startSet()} finishSet={setDone}
    adjust={(index, setIndex, field, value) => change(index, { ...moves[index], sets: adjustSet(moves[index].sets, setIndex, field, value) })}
    addSet={addSet} rest={(index, seconds) => change(index, { ...moves[index], rest: seconds })}
    swap={(index) => { setSwapping(moves[index].name); setExercisePickerOpen(true); setExerciseSearch(""); }} /> : undefined;
  // Offered only before anything is entered, and not again once today's session is saved.
  const offerPlan = week && !running && !entered && date === localDate() && !sameDay.some((workout) => workout.exercises?.length);
  // Just ended, waiting to be saved. Saving comes first once there is something to save.
  const finished = !!timing?.duration && !running && editingWorkoutId === null;
  const saveFirst = finished && (activityType !== "strength" || !!moves.length);
  const filling = manualOpen || editingWorkoutId !== null || (!!timing && !running);
  // Before a start, everything but the type and the button waits under Options.
  const idle = !running && !filling, detailed = !idle || optionsOpen;
  const optionsLink = <Tap accessibilityRole="button" accessibilityState={{ expanded: optionsOpen }} onPress={() => setOptionsOpen(!optionsOpen)} style={{ ...row, justifyContent: "space-between", minHeight: 44 }}>
    <Label bold color={c.accent}>Options</Label><Icon name={optionsOpen ? "Up" : "Down"} color={c.accent} />
  </Tap>;
  const earlier = data.workouts.filter((workout) => workout.date < date).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const nameField = <Field title="Name" value={customSessionName || defaultSessionName} set={setCustomSessionName} placeholder={defaultSessionName} />;
  const saveButton = <Button title={editingWorkoutId === null ? "Save workout" : "Save changes"} action={saveSession} />;
  function cancelWorkoutEdit() {
    setStatsNote("");
    setManualOpen(false);
    setMoreOpen(null);
    setEditingWorkoutId(null);
    setDraftDate(null);
    setCustomSessionName("");
    setMoves([]);
    setActivityData({});
    setTiming(null);
    setStartTime("");
    draftSourceId.current = null;
  }
  function mergeSelectedWorkouts() {
    if (selectedWorkoutIds.length < 2) return;
    save("workouts/merge", () => ({ ids: selectedWorkoutIds }), () => {
      setSelectedWorkoutState({ date, ids: [] });
      setMergeSelectionOpen(false);
    });
  }
  function deleteWorkout(id: number) {
    save(`workouts/${id}`, () => ({}), () => {
      if (editingWorkoutId === id) cancelWorkoutEdit();
      setSelectedWorkoutState((current) => ({
        date,
        ids: current.date === date ? current.ids.filter((selected) => selected !== id) : [],
      }));
    }, "DELETE");
  }
  return <>
    <Segmented value={view} set={setView} options={[["log", "Log"], ["history", "History"], ["progress", "Progress"]]} />
    {view !== "progress" && !(view === "log" && guided) && <DatePicker value={date} set={setDate} />}
    {view === "log" && <View style={grid}>
      {offerPlan && <PlannedDay week={week} start={Platform.OS === "ios" ? startPlanned : undefined} adjust={fillPlanned} />}
      <Card title={running ? activityTitles[activityType] : finished ? "Workout done" : editingWorkoutId === null ? "New workout" : "Edit workout"} wide>
        {!running && !finished && <ChoiceScroll>{activityTypes.map((type) => <Button key={type} title={activityName(type)} selected={activityType === type} action={() => { if (type === activityType) return; setActivityType(type); if (!timing?.duration) setActivityData({}); }} />)}</ChoiceScroll>}
        {Platform.OS === "ios" && editingWorkoutId === null && (running || !filling) && <WorkoutControls activity={activityType} workout={live} panel={panel} options={optionsLink} optionsOpen={optionsOpen} quiet={!!offerPlan && liftsToday(week)} onStart={workoutStarted} onEnd={workoutEnded} />}
        {Platform.OS !== "ios" && idle && optionsLink}
        {finished && <Label muted>{activityName(activityType)} · {fmt(timing.duration!)} min</Label>}
        {!!statsNote && <Label muted>{statsNote}</Label>}
        {saveFirst && <>{nameField}{saveButton}</>}
        {detailed && data.zepp?.capture && draftLoaded && !guided && !saveFirst && <Capture title="What did you do?" example={activityType === "strength" ? "bench press, 3 sets of 10 at 60 kilos, then 12 push-ups" : "ran 5 kilometres in 28 minutes at 6:30 this morning"}
          action="Fill in the workout" names={exerciseNames(data.workouts)} photoTitle="Photograph the workout" photoHint="A notebook, a whiteboard, or the screen of a treadmill or bike. Up to 3 photos." send={hearWorkout} />}
        {!running && !finished && !!timing?.duration && <Label muted>Workout timed: {fmt(timing.duration)} min</Label>}
        {activityType === "strength" ? <>
          {detailed && !guided && <Tap accessibilityRole="button" onPress={() => setSetupOpen(!setupOpen)} style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10, flexDirection: "row", justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}><Label bold>{split} · {workoutDay || "Choose day"}</Label><Label size={12} muted>{muscleGroups.join(", ") || "Choose muscle groups"}</Label></View><Icon name={setupOpen ? "Check" : "Edit"} color={c.muted} />
          </Tap>}
          {detailed && setupOpen && <View style={{ gap: 10, padding: 11, borderRadius: 12, backgroundColor: c.fill }}>
            <Label bold>Training split</Label>
            <ChoiceScroll>{splitOptions.map((option) => <Button key={option} title={option} selected={split === option} action={() => {
              setSplit(option);
              if (option === "3 Days Split") selectDay("Push");
              else if (option === "Upper / Lower") selectDay("Upper");
              else if (option === "Full Body") selectDay("Full body");
              else setWorkoutDay("");
            }} />)}</ChoiceScroll>
            {split === "3 Days Split" ? <>
              <Label bold>Workout day</Label>
              <ChoiceScroll>{["Push", "Pull", "Legs"].map((day) => <Button key={day} title={day} selected={workoutDay === day} action={() => selectDay(day)} />)}</ChoiceScroll>
            </> : split === "Upper / Lower" ? <ChoiceScroll>{["Upper", "Lower"].map((day) => <Button key={day} title={day} selected={workoutDay === day} action={() => selectDay(day)} />)}</ChoiceScroll> : split === "Full Body" ? <Button title="Full body" selected={workoutDay === "Full body"} action={() => selectDay("Full body")} /> : <Field title="Workout day" value={workoutDay} set={setWorkoutDay} placeholder={split === "One Body Part a Day" ? "Chest" : "Day 1"} />}
            <Label bold>Muscle groups</Label>
            <ChoiceScroll>{muscleOptions.map((group) => <Button key={group} title={group} selected={muscleGroups.includes(group)} action={() => setMuscleGroups(muscleGroups.includes(group) ? muscleGroups.filter((item) => item !== group) : [...muscleGroups, group])} />)}</ChoiceScroll>
          </View>}
          <View style={{ gap: 12, borderTopWidth: 1, borderColor: c.border, paddingTop: 12 }}>
            <View style={{ ...row, justifyContent: "space-between" }}>
              <Label bold>Exercises{moves.length ? " · " + moves.length : ""}</Label>
              <Link icon={exercisePickerOpen ? "Close" : "Plus"} title={exercisePickerOpen ? "Close" : "Add exercise"} action={() => { if (exercisePickerOpen) closePicker(); else setExercisePickerOpen(true); }} />
            </View>
            {exercisePickerOpen && !(guided && swapping !== null) && picker}
            {moves.map((move, index) => {
            const previous = move.name ? previousExercise(move.name) : undefined;
            const expanded = expandedExercise === move.name;
            const finished = move.sets.filter((set) => set.period !== undefined).length;
            // Each row's height with the gap under it.
            const sizes = moves.map((item) => (heights[item.name] ?? 60) + 12);
            const over = drag ? dropAt(sizes, drag.from, drag.dy) : 0;
            const offset = !drag ? 0 : index === drag.from ? drag.dy : index > drag.from && index <= over ? -sizes[drag.from] : index < drag.from && index >= over ? sizes[drag.from] : 0;
            return <View key={move.name} onLayout={({ nativeEvent: { layout } }) => setHeights((known) => known[move.name] === layout.height ? known : { ...known, [move.name]: layout.height })}
              style={{ gap: 12, borderTopWidth: 1, borderColor: c.border, paddingTop: 12, transform: [{ translateY: offset }], ...(drag?.from === index ? { zIndex: 1, backgroundColor: c.panel } : {}) }}>
              <View style={{ ...row }}>
              {moves.length > 1 && live.status?.phase !== "working" && <Grip label={"Move " + move.name} step={(by) => reorder(index, index + by)} drag={(dy) => setDrag({ from: index, dy })}
                drop={(dy) => { setDrag(null); reorder(index, dropAt(sizes, index, dy)); }} />}<Tap accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => {
                if (!guided || expanded || finished === move.sets.length) return setExpandedExercise(expanded ? null : move.name);
                setFocus(move.name);
                scrollToTop();
              }} style={{ flex: 1, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <View style={{ flex: 1 }}><Label bold>{move.name}</Label><Label size={12} muted>{guided && !expanded ? `${finished} of ${move.sets.length} sets done` : expanded && previous ? "Last time: " + previous.sets.map((set) => setText(set).replace(/ /g, "\u00a0")).join(" · ") : move.sets.every((set) => set.reps && set.weight && !set.suggested)
                  ? move.sets.map((set) => setText({ reps: Number(set.reps), repsRight: set.repsRight ? Number(set.repsRight) : null, weight: Number(set.weight) }).replace(/ /g, "\u00a0")).join(" · ")
                  : move.sets.length + (move.sets.length === 1 ? " set" : " sets")}</Label></View>
                {!(guided && !expanded) && <Icon name={expanded ? "Up" : "Down"} color={c.muted} />}
              </Tap>
              {guided && !expanded && <Link icon={finished === move.sets.length ? "Check" : "Edit"} title={"Edit " + move.name} action={() => setExpandedExercise(move.name)} />}</View>
              {expanded && <>
              {move.sets.map((set, setIndex) => <View key={setIndex} style={{ gap: 7 }}>
                <View style={{ ...row, alignItems: "flex-start" }}>
                  <View style={{ width: 20, paddingTop: setIndex ? 13 : 37 }}><Label bold muted>{setIndex + 1}</Label></View>
                  {([["reps", set.repsRight === undefined ? "Reps" : "Left reps"], ["repsRight", "Right reps"], ["weight", "Load (kg)"]] as const)
                    .filter(([field]) => field === "reps" || (field === "repsRight" ? set.repsRight !== undefined : !move.sets.every((item) => item.weight === "0")))
                    .map(([field, title]) => <View key={field} style={{ flex: 1, minWidth: 70 }}><Field title={title} hideTitle={!!setIndex} number value={set[field] ?? ""} set={(value) => updateSet(index, setIndex, field, value)} onFocus={() => setBox({ name: move.name, set: setIndex, field })} /></View>)}
                </View>
                {box?.name === move.name && box.set === setIndex && (box.field !== "repsRight" || set.repsRight !== undefined) && <NumberPicks key={box.field} title={box.field === "weight" ? "Load (kg)" : "Reps"} field={box.field} value={set[box.field] ?? ""} target={move.target} set={(value) => updateSet(index, setIndex, box.field, value)} />}
                {moreOpen === index
                  ? <ChoiceScroll>{(["normal", "warm_up", "drop_set", "failure"] as const).map((setType) => <Tap key={setType} accessibilityRole="button" accessibilityState={{ selected: set.setType === setType }} onPress={() => updateSet(index, setIndex, "setType", setType)} hitSlop={{ top: 4, bottom: 4 }} style={{ minHeight: 38, justifyContent: "center", paddingHorizontal: 11, borderRadius: 9, backgroundColor: set.setType === setType ? c.fill : c.soft }}><Label size={12} bold={set.setType === setType}>{setType.replace("_", " ").replace(/^./, (letter) => letter.toUpperCase())}</Label></Tap>)}</ChoiceScroll>
                  : set.setType !== "normal" && <Label size={12} muted>{set.setType.replace("_", " ")}</Label>}
                {running && !guided && setIndex === move.sets.findIndex((item) => item.period === undefined) && (live.status?.manual && live.status.phase === "resting" && nextPeriod(live.status, usedPeriods) === null
                  ? <Button title="Start set" action={() => void live.startSet()} />
                  : <Button title="Set done" action={() => void setDone(index, setIndex)} />)}
                {set.workSeconds !== undefined && <Label size={12} muted>Work {clock(set.workSeconds)} · Rest {clock((set.period !== undefined ? live.status?.periods[set.period]?.rest : undefined) ?? set.restSeconds ?? 0)}</Label>}
              </View>)}
              <View style={{ ...row, justifyContent: "space-between" }}>
                <Link title="+ Add set" action={() => addSet(index)} />
                <Link icon={moreOpen === index ? "Up" : "More"} title={moreOpen === index ? "Fewer options" : "More options"} action={() => setMoreOpen(moreOpen === index ? null : index)} />
              </View>
              {moreOpen === index && <View style={{ ...row, flexWrap: "wrap" }}>
                {([["5×5", 5, 5], ["3×10", 3, 10], ["5×8", 5, 8]] as const).map(([label, count, reps]) => <Button key={label} title={label} secondary action={() => setPreset(index, count, reps)} />)}
                {move.sets.length > 1 && <Button secondary title="Remove last set" action={() => change(index, { ...move, sets: move.sets.slice(0, -1) })} />}
                {!!data.zepp?.sides && <Button secondary title={move.sets[0].repsRight === undefined ? "Left and right reps" : "Same reps both sides"} action={() => change(index, { ...move, sets: move.sets.map(({ repsRight, ...set }) => move.sets[0].repsRight === undefined ? { ...set, repsRight: set.reps } : set) })} />}
                <Button secondary title={move.sets.every((item) => item.weight === "0") ? "Add weight" : "Body weight only"} action={() => change(index, { ...move, sets: move.sets.map((set) => ({ ...set, weight: move.sets.every((item) => item.weight === "0") ? "" : "0" })) })} />
                <Button secondary icon="Trash" title="Remove exercise" action={() => { setMoves(moves.filter((_, n) => n !== index)); setExpandedExercise(null); setMoreOpen(null); }} />
              </View>}
              </>}
            </View>;
            })}
          </View>
        </> : filling && <View style={{ gap: 12 }}>
          {(activityFields[activityType] || []).map((field) => field.options ? <View key={field.key} style={{ gap: 7 }}>
            <Label muted bold size={13}>{field.title}</Label>
            <ChoiceScroll>{field.options.map((option) => <Button key={option} title={option} selected={activityData[field.key] === option} action={() => setActivityData({ ...activityData, [field.key]: option })} />)}</ChoiceScroll>
          </View> : <Field key={field.key} title={field.title} number={field.number} value={activityData[field.key] || ""} set={(value) => setActivityData({ ...activityData, [field.key]: value })} multiline={field.key === "notes"} />)}
        </View>}
        {filling && !saveFirst && nameField}
        {filling && !running && !timing?.duration && <View style={{ gap: 12 }}>
          {timing?.startedAt
            ? <Label muted>Started at {new Date(timing.startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</Label>
            : <Field title={editingWorkoutId === null ? "Start time" : "Start time (optional)"} value={startTime} set={setStartTime} placeholder="18:30 or 6:30 pm" />}
          {!(activityFields[activityType] || []).some((field) => field.key === "durationMin") && <Field title={editingWorkoutId === null ? "Duration in minutes" : "Duration in minutes (optional)"} number value={activityData.durationMin || ""} set={(durationMin) => setActivityData({ ...activityData, durationMin })} />}
        </View>}
        {!filling && !(running && activityType === "strength") && <Link title={running ? "Add details" : "Log a finished workout"} action={() => setManualOpen(true)} />}
        {!filling && !running && !!moves.length && <Link title="Discard" action={discard} />}
        {running ? <Label muted>End the workout to save it.</Label> : filling && <>
          {!saveFirst && saveButton}
          <Link title={editingWorkoutId !== null ? "Cancel editing" : "Discard"} action={discard} />
        </>}
      </Card>
    </View>}
    {view === "history" && <View style={grid}>
      <Card title={dayName(date)} wide>
        {stored.some(canSelect) || mergeSelectionOpen ? <View style={{ gap: 8 }}>
          <Link title={mergeSelectionOpen ? "Cancel merge" : "Merge copies of one session"} action={() => {
            setMergeSelectionOpen(!mergeSelectionOpen);
            setSelectedWorkoutState({ date, ids: [] });
          }} />
          {mergeSelectionOpen && <Label muted size={13}>Select records of the same session. Only those whose times overlap can be merged.</Label>}
          {selectedWorkoutIds.length > 1 && <Button title={`Merge ${selectedWorkoutIds.length} sessions`} action={mergeSelectedWorkouts} />}
        </View> : null}
        {!sameDay.length && <Label muted>No workouts on this day.</Label>}
        {sameDay.slice(historyPage * 10, historyPage * 10 + 10).map((workout, index) => {
          const workoutId = typeof workout.id === "number" ? workout.id : null;
          const key = String(workout.id ?? workout.name + index), open = openWorkout === key || (!!workout.sourceId && openWorkout === workout.sourceId);
          return <View key={key} style={{ gap: 10, borderTopWidth: index ? 1 : 0, borderTopColor: c.border, paddingTop: index ? 14 : 0 }}>
          <Tap accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpenWorkout(open ? null : key)} style={{ ...row, justifyContent: "space-between" }}>
            <View style={{ flex: 1, gap: 2 }}><Label bold size={16}>{workout.name}</Label><Label muted size={13}>{workoutLine(workout) || activityTitles[workout.activityType || "strength"]}</Label></View>
            <Icon name={open ? "Up" : "Down"} color={c.muted} />
          </Tap>
          {mergeSelectionOpen && workoutId !== null && (selectedWorkoutIds.includes(workoutId) || canSelect(workout)) && <Button title={selectedWorkoutIds.includes(workoutId) ? "Selected" : "Select"} selected={selectedWorkoutIds.includes(workoutId)} action={() => selectWorkout(workoutId)} />}
          {open && <>
          {workout.workoutDay ? <Label muted size={13}>{workout.workoutDay}{workout.muscleGroups?.length ? " · " + workout.muscleGroups.join(", ") : ""}</Label> : null}
          {workout.exercises?.map((exercise, exerciseIndex) => <View key={exercise.name + exerciseIndex}>
            <Label bold size={14}>{exercise.name}</Label>
            <Label muted size={13}>{exercise.sets.map((set) => setText(set) + (set.setType && set.setType !== "normal" ? " (" + set.setType.replace("_", " ") + ")" : "")).join("  ·  ")}</Label>
          </View>)}
          {!!volumeOf(workout.exercises || []) && <Label size={13}>Volume: {fmt(volumeOf(workout.exercises || []))} kg</Label>}
          <SessionNumbers workout={workout} />
          <SessionExtras workout={workout} all={data.workouts} />
          {Platform.OS === "ios" && (workout.route?.length ?? 0) > 1 && <RouteMap workout={workout} />}
          {data.zepp?.review && workoutId !== null && (data.zepp.daily || !!workout.exercises?.length) && <Review workout={workout} load={review} ai={!!data.zepp.ai} />}
          {!!workout.sources && workout.sources.length > 1 && <Label muted size={12}>Combined from {workout.sources.map((source) => ({ zepp: "Zepp", fitnessbridge: "FitnessBridge", apple_health: "Apple Health" })[source]).join(" and ")}</Label>}
          {!running && workout.editable && workoutId !== null && <View style={{ ...row, flexWrap: "wrap" }}>
            <Button icon={workout.sourceRecords?.some((record) => record.source === "fitnessbridge") ? "Edit" : undefined} title={workout.sourceRecords?.some((record) => record.source === "fitnessbridge") ? "Edit" : "Classify and edit"} secondary action={() => editWorkout(workout)} />
            <Button icon="Trash" title="Delete" secondary action={() => confirm("Delete this workout?", "Delete", () => deleteWorkout(workoutId), workout.name)} />
          </View>}
          </>}
        </View>;
        })}
        {sameDay.length > 10 && <View style={row}><Button iconOnly icon="Left" title="Previous" secondary action={() => setHistoryPage(Math.max(0, historyPage - 1))} /><Label>{historyPage + 1} / {Math.ceil(sameDay.length / 10)}</Label><Button iconOnly icon="Right" title="Next" secondary action={() => setHistoryPage(Math.min(Math.ceil(sameDay.length / 10) - 1, historyPage + 1))} /></View>}
      </Card>
      {!!earlier.length && <Card title="Earlier" wide>
        {earlier.map((workout, index) => <Tap key={String(workout.id) + index} accessibilityRole="button" onPress={() => { setDate(workout.date); setOpenWorkout(String(workout.id)); scrollToTop(); }} style={{ gap: 2, borderTopWidth: index ? 1 : 0, borderColor: c.border, paddingTop: index ? 11 : 0 }}>
          <View style={{ ...row, justifyContent: "space-between" }}><View style={{ flex: 1 }}><Label bold>{workout.name}</Label></View><Label size={13} muted>{dayName(workout.date)}</Label></View>
          <Label muted size={13}>{workoutLine(workout)}</Label>
        </Tap>)}
      </Card>}
    </View>}
    {view === "progress" && <View style={grid}>
      <ProgressCard workouts={data.workouts} />
      <History days={data.days.slice(-30)} field="volume" title="Weight lifted · 30 days" unit="kg" />
    </View>}
  </>;
}
