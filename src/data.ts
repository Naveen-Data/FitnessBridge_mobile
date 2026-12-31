import { Platform } from "react-native";
import * as Store from "expo-secure-store";
import { configureHealth, metrics } from "../health";

export type Server = { url: string; token: string };
export type Macros = {
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
};
export type NutritionProfile = {
  caloriesKcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fiberG: number | null;
  micronutrients: Record<string, number>;
};
export type NutritionFood = {
  id: number | string;
  provider: "indb" | "usda" | "open_food_facts" | "custom";
  sourceId: string;
  name: string;
  brand: string | null;
  basis: "per_100g" | "per_serving";
  servingG: number | null;
  nutrients: NutritionProfile;
};
export type Goals = Record<keyof Macros, number | null> & {
  currentWeight: number | null;
  targetWeight: number | null;
  heightCm: number | null;
  age?: number | null;
  sex?: "male" | "female" | null;
  experience?: "beginner" | "intermediate" | "advanced" | null;
  equipment?: "gym" | "dumbbells" | "none" | null;
  injuries?: string | null;
  goalType: "lose_weight" | "maintain" | "build_muscle" | "gain_weight" | null;
};
export type Exercise = {
  name: string;
  sets: { reps: number; repsRight?: number | null; weight: number; setType?: "normal" | "warm_up" | "drop_set" | "failure"; workSeconds?: number; restSeconds?: number }[];
};
export type ActivityType = "strength" | "running" | "hyrox" | "boxing" | "swimming" | "cycling" | "mma" | "custom";
export type Workout = {
  id?: number | string;
  date: string;
  name: string;
  editable?: boolean;
  mergedWorkoutIds?: number[];
  source?: "fitnessbridge" | "zepp" | "apple_health";
  sourceId?: string | null;
  sources?: ("fitnessbridge" | "zepp" | "apple_health")[];
  sourceRecords?: Record<string, unknown>[];
  activityType?: ActivityType;
  exercises?: Exercise[];
  startedAt?: string | null;
  duration?: number;
  route?: [number, number][] | number[][] | null;
  split?: string | null;
  workoutDay?: string | null;
  muscleGroups?: string[];
  activityData?: Record<string, string | number | boolean | null>;
  notes?: string | null;
};
export type Day = {
  date: string;
  summary: string;
  stages: Record<string, number | null>;
  micronutrients?: Record<string, number>;
  /** Intake for this day: the base from the goal, plus what its workouts burned. */
  targets?: (Macros & { workoutCalories?: number }) | null;
} & Record<
  | keyof Macros
  | "steps"
  | "activeCalories"
  | "heartRate"
  | "restingHeartRate"
  | "hrv"
  | "sleep"
  | "weight"
  | "volume"
  | "bmi"
  | "fiber",
  number | null
>;
export type Snapshot = {
  physiologyFrom: string;
  physiologyTo: string;
  days: Day[];
  meals: (Macros & { id: number; name: string; date: string; mealType?: "breakfast" | "lunch" | "snack" | "dinner"; notes?: string; fiber?: number | null; micronutrients?: Record<string, number>; ingredients?: { name: string; quantity: number; preparation: string; source?: NutritionFood["provider"]; sourceId?: string | null; nutrientsPer100g?: NutritionProfile | null; servingG?: number | null; servingName?: string | null }[] })[];
  workouts: Workout[];
  goals: Goals;
  zeppCharts: ZeppChart[];
  physiology: PhysiologyPoint[];
  zepp?: ZeppStatus | null;
};
/** A saved conversation, named after its first question. */
export type SavedChat = { id: string; title: string; date: string; questions: number };
export type ZeppStatus = { /** Keeps and compares body composition scans. */ body?: boolean; /** Knows one when the coach is shown its photo. */ captureScans?: boolean; chats?: boolean; plans?: boolean; review?: boolean; /** Reviews any workout and a day's food, and plans each morning. */ daily?: boolean; routes?: boolean; splits?: boolean; sides?: boolean; portions?: boolean; profile?: boolean; barcodes?: boolean; ai?: boolean; spoken?: boolean; capture?: boolean; login?: boolean; ok: boolean; message: string | null; since: string | null };
/** Lines ready to show, worked out by the server. "advice" is the AI's comment and "notice" why there is none. */
export type WorkoutReview = { summary: string; sections: { title: string; lines: string[] }[]; advice?: string; notice?: string };
/** A coach reply. Older servers send only the text. */
export type CoachReply = {
  text: string; advice?: string; caption?: string; weekly?: boolean;
  sections?: { title: string; days: number; note?: string; rows: { key: string; label: string; value: string; days: number; change?: string; goal?: string; share?: number; trend?: (number | null)[] }[] }[];
};
/** A body composition scan. "rows" are its figures ready to show, with the change since the scan before. */
export type BodyScan = { date: string; values: Partial<Record<string, number>>; rows: { key: string; label: string; value: string; change?: string; since?: string }[] };
export type Advice = { note: string; actions: string[] };
export type DayPlan = { headline: string; recovery: Advice; training: Advice; food: Advice };
export type PlanDay = { day: string; focus: string; exercises: { type?: ActivityType; name: string; sets: number; reps: string; weightKg: number | null; restSeconds?: number }[];
  /** Set when the server made today lighter for last night's sleep and recovery: why, and the day as it was approved. */
  level?: "easier" | "light" | "rest"; reasons?: string[]; full?: PlanDay };
/** The plan beside what was logged. `none` is a planned day with nothing logged, `other` one spent on something else, `extra` training on a rest day. */
export type Progress = {
  days: { day: string; focus: string; status: "done" | "partly" | "other" | "none" | "rest" | "extra"; moves: { name: string; suggested: string; done: string | null; /** False when a watch logged the session without its sets. */ detail: boolean }[]; extra: string[] }[];
  week: { type: ActivityType; suggested: number; done: number }[];
  sets: { suggested: number; done: number };
};
export type Week = { goal?: string; summary: string; days: PlanDay[]; checkin?: Advice; recovery?: Advice; nutrition?: Advice };
export type TrainingPlan = {
  id: number; status: "drafting" | "waiting" | "saved" | "failed"; error: string | null;
  plan: Week | null;
  /** Of the week in use, or for a draft of the week before it. */
  progress?: Progress | null;
};
export type ZeppChart = { kind: "zepp_stress" | "zepp_training_load"; date: string; avg_stress?: number; max_stress?: number; min_stress?: number; zone_percentages?: Record<string, number>; readings?: { time: number; value: number }[]; atl?: number; ctl?: number; tsb?: number; weekly_load?: number; optimal_min?: number; optimal_max?: number; trimp?: number };
export type PhysiologyPoint = { metric: "hrv" | "restingHeartRate" | "sleep"; date: string; start: string; end: string; value: number | null; stage: string | null };

export const storage = {
  get(key: string) {
    return Platform.OS === "web"
      ? Promise.resolve(sessionStorage.getItem(key))
      : Store.getItemAsync(key, { keychainAccessible: Store.AFTER_FIRST_UNLOCK }).catch((error) => {
          if (String(error).includes("User interaction is not allowed")) return null;
          throw error;
        });
  },
  set(key: string, value: string) {
    if (Platform.OS === "web") {
      sessionStorage.setItem(key, value);
      return Promise.resolve();
    }
    // Readable while the phone is locked, for Siri and workouts, and never copied into a backup.
    return Store.setItemAsync(key, value, { keychainAccessible: Store.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
  },
};

export const zone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export function localDate(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}

export function server(url: string, token: string): Server {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    throw new Error("Enter a full URL including http:// or https://");
  }
  const local =
    /^(?:localhost|(?:10|127)(?:\.\d+){3}|(?:192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d+){2})$/.test(
      parsed.hostname,
    );
  if (
    parsed.username ||
    parsed.password ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash ||
    !(parsed.protocol === "https:" || (parsed.protocol === "http:" && local))
  ) {
    throw new Error(
      "Use a server origin with HTTPS. HTTP is limited to localhost and private IPs.",
    );
  }
  if (!token.trim()) throw new Error("Enter the API token from your server.");
  return { url: parsed.origin, token: token.trim() };
}

export async function request<T>(
  config: Server,
  path: string,
  body?: unknown,
  method = "POST",
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(config.url + "/api/v1/" + path, {
      method: body === undefined ? "GET" : method,
      headers: {
        Authorization: "Bearer " + config.token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      redirect: "error",
    });
    if ([401, 403].includes(response.status))
      throw new Error("Check your API token in Settings.");
    if (response.status === 422)
      throw new Error(
        "Check the date and values. One or more entries are invalid.",
      );
    if (response.status === 424 || response.status === 502) {
      // The server explains itself when the AI could not help (older ones with 502); a proxy's own 502 does not.
      const detail = await response.json().then((body) => body?.detail, () => null);
      if (typeof detail === "string") throw new Error(detail);
    }
    if (!response.ok)
      throw new Error(
        "Server error (" + response.status + "). Check the backend.",
      );
    return await response.json();
  } catch (err) {
    if (
      err instanceof TypeError ||
      err instanceof SyntaxError ||
      (err instanceof Error && err.name === "AbortError")
    ) {
      throw new Error(
        "Could not reach FitnessBridge. Check your server URL and Wi-Fi.",
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function searchNutritionFoods(config: Server, query: string) {
  return request<NutritionFood[]>(
    config,
    "nutrition/search?q=" + encodeURIComponent(query),
  );
}

/** Tokens used today against the server's daily limit. */
export type AiUsage = { tokens: number; limit: number };

/** A packet's values as printed, to be checked before saving. */
export type PacketLabel = {
  name: string; brand: string | null; per: "100" | "serving"; servingG: number | null; warnings: string[];
  /** Older servers do not read it. */
  barcode?: string | null;
  micronutrients?: Record<string, number>;
  servingName?: string | null;
  calories: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null;
};
/** One food from a spoken sentence: a place in the usual foods sent along, or the closest food known. */
export type SpokenFood = { said: string; search: string; grams: number | null; usual: number | null; food: NutritionFood | null; others: NutritionFood[] };
/** A workout as said or photographed. Whatever was not given is null. */
export type HeardWorkout = {
  activityType: ActivityType; startTime: string | null; measures: Record<string, number>;
  exercises: { name: string; sets: { reps: number | null; repsRight?: number; weight: number | null; setType: NonNullable<Exercise["sets"][number]["setType"]> }[] }[];
};
/** What a sentence or photos turned out to be. */
export type Heard = { daysAgo: number } & (
  | { kind: "food"; mealType: Snapshot["meals"][number]["mealType"] | null; foods: SpokenFood[] }
  | { kind: "workout"; workout: HeardWorkout }
  | { kind: "label" | "body_scan" | "question" });
type UsualFood = { name: string; servingG?: number; servingName?: string };
export const packets = (config: () => Server) => ({
  find: (code: string) => request<{ sourceId: string; food: NutritionFood | null }>(config(), "nutrition/barcode/" + code),
  read: (photos: string[]) => request<PacketLabel>(config(), "nutrition/label", { photos }),
  spoken: (text: string, usual: UsualFood[]) =>
    request<{ foods: SpokenFood[] }>(config(), "nutrition/spoken", { text, usual }).then((reply) => reply.foods),
  /** Work out what was said or photographed. Nothing is saved. */
  hear: (entry: { text: string; photos: string[]; exercises: string[]; usual?: UsualFood[]; expect?: "workout"; /** Body scans can be opened. */ scans?: true }) =>
    request<Heard>(config(), "capture", { ...entry, text: entry.text.slice(0, 1000), timeZone: zone() }),
});

export type Part = "days" | "meals" | "workouts" | "goals" | "zeppCharts" | "physiology" | "zepp";
/** What a save to this path can change; the rest of what is on screen stays. */
export function changedBy(path: string): Part[] {
  return path.startsWith("nutrition") ? ["days", "meals"] : path.startsWith("workouts") ? ["days", "workouts"] : ["days", "goals"];
}

/** Everything, or only the named parts. */
export async function load(config: Server, only?: Part[]): Promise<Snapshot> {
  const query = "timeZone=" + encodeURIComponent(zone());
  const toDate = localDate();
  const from = new Date(`${toDate}T12:00:00`);
  from.setDate(from.getDate() - 29);
  const fromDate = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-${String(from.getDate()).padStart(2, "0")}`;
  const get = <T,>(part: Part, fetch: () => Promise<T>) => (!only || only.includes(part) ? fetch() : Promise.resolve(undefined as T));
  const [days, meals, workouts, goals, zeppCharts, physiology, zepp] = await Promise.all([
    get("days", () => request<Snapshot["days"]>(config, "trends?days=30&date=" + toDate + "&" + query)),
    get("meals", () => request<Snapshot["meals"]>(config, "nutrition?" + query)),
    get("workouts", () => request<Workout[]>(config, "workouts?" + query)),
    get("goals", () => request<Goals>(config, "goals")),
    get("zeppCharts", () => request<ZeppChart[]>(config, `zepp/charts?fromDate=${fromDate}&toDate=${toDate}`)),
    get("physiology", () => request<PhysiologyPoint[]>(config, `charts/physiology?fromDate=${fromDate}&toDate=${toDate}&timeZone=${encodeURIComponent(zone())}`)),
    // Older servers have no status route. Any other failure counts: without the answer, a workout would be saved without its route.
    get("zepp", () => request<ZeppStatus | null>(config, "zepp/status").catch((error) => { if (String(error).includes("(404)")) return null; throw error; })),
  ]);
  const all: Snapshot = {
    days, meals, goals,
    // Apple Health can hold an empty record of a session that was started and dropped at once.
    workouts: workouts?.filter((workout) => workout.editable || workout.duration !== 0),
    zeppCharts, physiology, zepp, physiologyFrom: fromDate, physiologyTo: toDate };
  if (!only) return all;
  return Object.fromEntries(only.map((part) => [part, all[part]])) as unknown as Snapshot; // to merge over what is there
}

export async function configureSync(config: Server, enabled: boolean) {
  const anchors: Record<string, string> = {};
  for (const metric of metrics) {
    const saved = JSON.parse((await storage.get("anchor." + metric)) || "null");
    if (saved?.url === config.url) anchors[metric] = saved.anchor;
  }
  const last = await configureHealth(config.url, config.token, enabled, anchors);
  for (const metric of Object.keys(anchors)) await storage.set("anchor." + metric, "");
  return last;
}

export async function syncZeppRecovery(config: Server) {
  return request<{heartRateSamples:number;sleepStages:number}>(
    config,
    "zepp/recovery?date=" + localDate() + "&timeZone=" + encodeURIComponent(zone()),
    {},
  );
}

export type BluetoothReading = {uuid:string;metric:"heartRate"|"hrv";start:string;end:string;source:string;unit:string;value:number}
export async function uploadBluetooth(config:Server, samples:BluetoothReading[]) {
  if (!samples.length) return 0
  let sent=0
  while(sent<samples.length) {
    const page=samples.slice(sent,sent+500)
    await request<{upserted:number}>(config,"bluetooth/samples",page)
    sent+=page.length
  }
  return sent
}
