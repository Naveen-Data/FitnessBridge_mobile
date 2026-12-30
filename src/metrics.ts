import type { Workout } from "./data";

// Route points are [latitude, longitude, moving seconds, bpm, metres climbed]; older ones have only the first two.
type Route = number[][];

export function metres(a: number[], b: number[]) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

export const clockText = (seconds: number) => Math.floor(Math.round(seconds) / 60) + ":" + String(Math.round(seconds) % 60).padStart(2, "0");

/** Distance covered at each point. Stretched to the recorded total, which thinning the points shortens. */
function along(route: Route, totalKm?: number) {
  const at = [0];
  for (let i = 1; i < route.length; i++) at.push(at[i - 1] + metres(route[i - 1], route[i]));
  const scale = totalKm && at[at.length - 1] ? (totalKm * 1000) / at[at.length - 1] : 1;
  return at.map((value) => value * scale);
}

const timed = (route?: Workout["route"]): route is Route => !!route && route.length > 1 && route[0].length >= 5;

export function splits(workout: Workout) {
  const route = workout.route;
  if (!timed(route)) return [];
  const at = along(route, Number(workout.activityData?.distanceKm) || undefined);
  const result: { km: number; seconds: number; bpm: number; climb: number }[] = [];
  let start = 0, startTime = 0;
  for (let i = 1; i < route.length; i++) {
    while (at[i] >= (result.length + 1) * 1000 - 1) {
      const mark = (result.length + 1) * 1000;
      const share = at[i] === at[i - 1] ? 1 : Math.min(1, (mark - at[i - 1]) / (at[i] - at[i - 1]));
      const time = route[i - 1][2] + share * (route[i][2] - route[i - 1][2]);
      const beats = route.slice(start, i + 1).map((point) => point[3]).filter(Boolean);
      result.push({
        km: result.length + 1, seconds: time - startTime,
        bpm: beats.length ? Math.round(beats.reduce((a, b) => a + b, 0) / beats.length) : 0,
        climb: route[i][4] - route[start][4],
      });
      start = i;
      startTime = time;
    }
  }
  return result;
}

/** Distance, time and pace of a session, from one clock so that the three always agree. Null without a distance. */
export function summary(workout: Workout) {
  const data = workout.activityData || {};
  const km = Number(data.distanceKm) || 0;
  if (!km) return null;
  // Recorded routes count only time spent moving, which is what the saved pace uses.
  const moving = timed(workout.route) ? workout.route[workout.route.length - 1][2] : Number(data.movingMin) * 60 || 0;
  const seconds = moving || (workout.duration || 0) * 60;
  return {
    km, seconds, moving: moving > 0,
    pace: data.averagePace ? String(data.averagePace) : seconds ? clockText(seconds / km) : "",
    bpm: Number(data.averageHeartRate) || 0,
  };
}

/** Heart rate along a recorded route, as [moving seconds, bpm]. */
export const heartTrace = (workout: Workout) => (timed(workout.route) ? workout.route.filter((point) => point[3]).map((point) => [point[2], point[3]]) : []);

/** Fastest moving time over any stretch of this length, in seconds. */
export function bestEffort(workout: Workout, km: number) {
  const route = workout.route;
  if (!timed(route)) return null;
  const at = along(route, Number(workout.activityData?.distanceKm) || undefined);
  let best: number | null = null;
  for (let from = 0, to = 0; from < route.length; from++) {
    while (to < route.length && at[to] - at[from] < km * 1000 - 1) to++;
    if (to === route.length) break;
    // The stretch overshoots by up to one point, so count only the asked distance of it.
    const seconds = ((route[to][2] - route[from][2]) * km * 1000) / Math.max(km * 1000, at[to] - at[from]);
    if (seconds > 0 && (best === null || seconds < best)) best = seconds;
  }
  return best;
}

/** Edwards training load: minutes in each heart-rate zone, weighted 1 to 5. */
export function effort(buckets: Record<string, number>, maxHeartRate: number) {
  let total = 0;
  for (const [bpm, seconds] of Object.entries(buckets)) {
    const share = (Number(bpm) + 5) / maxHeartRate;
    total += seconds * Math.max(0, Math.min(5, Math.floor(share * 10) - 4));
  }
  return Math.round(total / 60);
}

/** Earlier or later sessions over the same course. */
export function matched(workout: Workout, all: Workout[]) {
  const route = workout.route;
  const km = Number(workout.activityData?.distanceKm);
  if (!route || route.length < 2 || !km) return [];
  return all.filter((other) => other.id !== workout.id && other.activityType === workout.activityType &&
    !!other.route && other.route.length > 1 &&
    metres(route[0], other.route[0]) < 150 && metres(route[route.length - 1], other.route[other.route.length - 1]) < 150 &&
    Math.abs(Number(other.activityData?.distanceKm) - km) < km * 0.1);
}

/** Seconds. Anything shorter is a slip of the finger, not a set. */
export const MIN_SET = 5;
/** Which timed set a "Set done" belongs to: the first finished one not used yet, so sets timed with the
 * Action button can be matched afterwards. */
export function nextPeriod(status: { phase: string; manual?: boolean; periods: { work: number }[] }, used: number[]) {
  const last = status.periods.length - 1;
  // Heart rate splits a set by itself in the older mode, so there only the latest one is certain.
  if (!status.manual) return status.phase === "resting" && !used.includes(last) ? last : null;
  const from = Math.max(-1, ...used) + 1, until = status.phase === "working" ? last : last + 1;
  const found = status.periods.findIndex((period, n) => n >= from && n < until && period.work >= MIN_SET);
  return found < 0 ? null : found;
}

/** Last night is missing in the morning. Zepp only has it once its own app has synced with the band. */
export const awaitingBand = (sleep: number | null | undefined, zeppOk: boolean | undefined, hour: number) =>
  sleep == null && zeppOk === true && hour >= 5 && hour < 15;

/** Where a number usually falls: its average, one standard deviation either way. Under a week of days says nothing. */
export function usual(values: number[]): [number, number] | null {
  if (values.length < 7) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const spread = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
  return [Math.round(mean - spread), Math.round(mean + spread)];
}
/** "Lower than your usual 62 to 92 ms" */
export function besideUsual(value: number | null | undefined, range: [number, number] | null, unit = "") {
  if (value == null || !range) return "";
  const text = `${range[0]} to ${range[1]}${unit && " " + unit}`, rounded = Math.round(value);
  return rounded < range[0] ? "Lower than your usual " + text : rounded > range[1] ? "Higher than your usual " + text : "In your usual range, " + text;
}
/** Five whole hours that cover this stretch of time, evenly apart. */
export function hourTicks(from: number, to: number) {
  const start = new Date(from).setMinutes(0, 0, 0);
  const step = Math.max(1, Math.ceil((to - start) / 4 / 3600000)) * 3600000;
  return [0, 1, 2, 3, 4].map((index) => start + index * step);
}

const day = (date: string) => new Date(date + "T12:00:00Z");
/** The Monday of that date's week. */
export function weekOf(date: string) {
  const d = day(date);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** The band also records walks and three-minute bursts by itself. They count once they are given a name. */
const isSession = (workout: Workout) => workout.name !== "Zepp workout";

export function week(workouts: Workout[], monday: string) {
  const inWeek = workouts.filter((workout) => weekOf(workout.date) === monday);
  return { sessions: inWeek.filter(isSession).length, km: inWeek.reduce((sum, workout) => sum + (Number(workout.activityData?.distanceKm) || 0), 0) };
}

/** Consecutive weeks meeting the session target. The running week counts once it gets there. */
export function streak(workouts: Workout[], today: string, target: number) {
  const monday = day(weekOf(today));
  let count = week(workouts, weekOf(today)).sessions >= target ? 1 : 0;
  for (;;) {
    monday.setUTCDate(monday.getUTCDate() - 7);
    if (week(workouts, monday.toISOString().slice(0, 10)).sessions < target || target < 1) return count;
    count++;
  }
}

export function records(workouts: Workout[]) {
  const runs = workouts.filter((workout) => workout.activityType === "running");
  const fastest = (km: number) => {
    const found = runs.flatMap((workout) => { const s = bestEffort(workout, km); return s === null ? [] : [{ seconds: s, date: workout.date }]; });
    return found.sort((a, b) => a.seconds - b.seconds)[0];
  };
  const longest = (type: string) => workouts.filter((w) => w.activityType === type && Number(w.activityData?.distanceKm) > 0)
    .sort((a, b) => Number(b.activityData?.distanceKm) - Number(a.activityData?.distanceKm))[0];
  const lifts = new Map<string, { weight: number; reps: number; date: string }>();
  for (const workout of workouts) for (const exercise of workout.exercises || []) for (const set of exercise.sets) {
    const best = lifts.get(exercise.name);
    if (set.weight > 0 && (!best || set.weight > best.weight || (set.weight === best.weight && set.reps > best.reps))) {
      lifts.set(exercise.name, { weight: set.weight, reps: set.reps, date: workout.date });
    }
  }
  return {
    fastest1: fastest(1), fastest5: fastest(5), longestRun: longest("running"), longestRide: longest("cycling"),
    lifts: [...lifts].sort((a, b) => b[1].weight - a[1].weight),
  };
}

const labels: Record<string, [string, string]> = {
  calories: ["Calories", "kcal"], effort: ["Effort", ""], steps: ["Steps", ""],
  averageHeartRate: ["Average heart rate", "bpm"], maxHeartRate: ["Highest heart rate", "bpm"],
  bandAverageHeartRate: ["Average heart rate (band)", "bpm"], bandMaxHeartRate: ["Highest heart rate (band)", "bpm"],
  distanceKm: ["Distance", "km"], stepDistanceKm: ["Distance by steps", "km"], stepCalories: ["Calories by steps", "kcal"],
  durationMin: ["Duration", "min"], movingMin: ["Moving time", "min"], averagePace: ["Average pace", "/km"],
  averageSpeedKph: ["Average speed", "km/h"], maxSpeedKph: ["Top speed", "km/h"], elevationM: ["Climb", "m"],
  averagePowerWatts: ["Average power", "W"], distanceM: ["Distance", "m"], poolLengthM: ["Pool length", "m"], loadKg: ["Load", "kg"],
  roundDurationMin: ["Round length", "min"], restDurationMin: ["Rest between rounds", "min"],
};
/** A stored workout detail as a readable name and value. */
export function activityLine(key: string, value: unknown): [string, string] {
  const [title, unit] = labels[key] ?? [key.replace(/([A-Z])/g, " $1").toLowerCase().replace(/^./, (letter) => letter.toUpperCase()), ""];
  return [title, `${typeof value === "number" ? value.toLocaleString() : value}${unit && " " + unit}`];
}
