import type { WorkoutStatus } from "../health";
import type { HeardWorkout } from "./data";

const minutesPerKm = (seconds: number) => Math.floor(seconds / 60) + ":" + String(Math.round(seconds) % 60).padStart(2, "0");

const MIN_KM = 0.05;

/** Exercises usually done one side at a time, where left and right reps can differ. */
export const oneSided = (name: string) => /split squat|lunge|step[- ]?up|pistol|(single|one)[- ](arm|leg)/i.test(name);

/** Usually done with no added weight; a logged weight of 0 means body weight alone. */
export const bodyweightMove = (name: string) => /push[- ]?up|pull[- ]?up|chin[- ]?up|\bdips?\b|plank|^crunch|leg raise|mountain climber|nordic|russian twist|ab wheel|back extension/i.test(name);

type LoggedSet = { reps: number; repsRight?: number | null; weight: number };
export const setText = (set: LoggedSet) =>
  (set.repsRight == null ? String(set.reps) : set.reps + "L / " + set.repsRight + "R") + (set.weight ? " × " + set.weight + " kg" : " reps · bodyweight");
/** Load moved: both sides count. */
export const volumeOf = (exercises: { sets: LoggedSet[] }[]) =>
  exercises.reduce((sum, exercise) => sum + exercise.sets.reduce((total, set) => total + set.weight * (set.reps + (set.repsRight || 0)), 0), 0);

type Mergeable = { activityType?: string; startedAt?: string | null; duration?: number | null };
/** Whether two records can be copies of one session: compatible sport, and times that overlap if both have one. */
export function canMerge(a: Mergeable, b: Mergeable) {
  const type = (w: Mergeable) => w.activityType || "strength";
  if (type(a) !== type(b) && type(a) !== "custom" && type(b) !== "custom") return false;
  if (!a.startedAt || !a.duration || !b.startedAt || !b.duration) return true;
  const span = (w: Mergeable) => [Date.parse(w.startedAt!), Date.parse(w.startedAt!) + w.duration! * 60000];
  const [from, to] = span(a), [otherFrom, otherTo] = span(b);
  // Over a minute, as the server requires.
  return Math.min(to, otherTo) - Math.max(from, otherFrom) > 60000;
}

/** A typed start time ("18:30" or "6:30 pm") on the given day, or nothing if it is not one. */
export function typedStart(day: string, text: string) {
  const match = /^\s*(\d{1,2})[:.](\d{2})\s*([ap])?\.?(m\.?)?\s*$/i.exec(text);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]), half = match[3]?.toLowerCase();
  if (minute > 59 || (half ? hour < 1 || hour > 12 : hour > 23)) return null;
  if (half) hour = (hour % 12) + (half === "p" ? 12 : 0);
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date, hour, minute);
}

/** When a hand-entered workout was, or an explanation of what is missing. */
export function typedWhen(start: Date | null, minutes: number) {
  if (!start) throw new Error("Enter the start time, for example 18:30 or 6:30 pm.");
  if (!(minutes > 0 && minutes <= 1440)) throw new Error("Enter how long the workout lasted, in minutes.");
  if (start.getTime() > Date.now()) throw new Error("The start time is in the future. Check the date and am/pm.");
  return { startedAt: start.toISOString(), duration: minutes };
}

/** Said or photographed sets as form text. What was not given stays blank, except the zero of a bodyweight move. */
export const heardSets = ({ name, sets }: HeardWorkout["exercises"][number]) => sets.map((set) => {
  const text = (value: number | null | undefined) => (value == null ? "" : String(value));
  // One-sided moves count each side, so one number means both.
  const right = set.repsRight ?? (oneSided(name) ? set.reps : undefined);
  return { reps: text(set.reps), ...(right !== undefined ? { repsRight: text(right) } : {}), weight: text(set.weight ?? (bodyweightMove(name) ? 0 : null)), setType: set.setType };
});

/** Said or photographed values under the names the activity's boxes use. */
export function heardMeasures({ activityType, measures: { distanceKm, ...rest } }: HeardWorkout): Record<string, number> {
  if (!distanceKm) return rest;
  return ["swimming", "hyrox"].includes(activityType) ? { ...rest, distanceM: Math.round(distanceKm * 1000) } : { ...rest, distanceKm };
}

/** Why some figures are blank after a GPS workout, or nothing. */
export const routeNote = (last: WorkoutStatus) =>
  last.distance !== undefined && last.distance < MIN_KM * 1000 ? "Moved less than 50 m, so pace and speed were left blank." : "";

/** Everything the workout measured, ready for the session's detail fields. */
export function workoutStats(last: WorkoutStatus, minutes: number): Record<string, string> {
  const stats: Record<string, string> = { durationMin: String(Math.round(minutes)) };
  if (last.averageBpm) stats.averageHeartRate = String(last.averageBpm);
  if (last.maxBpm) stats.maxHeartRate = String(last.maxBpm);
  const km = (last.distance || 0) / 1000;
  // Standing still is auto-paused: pace and speed use the time actually moving.
  const moving = (last.movingSeconds || minutes * 60) / 60;
  // With GPS on, distance and climb are real even when tiny; pace and speed are not.
  if (last.distance !== undefined) {
    stats.distanceKm = km.toFixed(2);
    if (last.climb !== undefined) stats.elevationM = String(Math.round(last.climb));
  }
  if (km >= MIN_KM) {
    stats.movingMin = String(Math.round(moving));
    stats.averagePace = minutesPerKm((moving * 60) / km);
    stats.averageSpeedKph = ((km * 60) / moving).toFixed(1);
    if (last.maxSpeed) stats.maxSpeedKph = (last.maxSpeed * 3.6).toFixed(1);
  }
  return stats;
}
