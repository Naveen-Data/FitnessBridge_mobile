// node scripts/metrics_check.mjs
import assert from "node:assert/strict";
import { activityLine, awaitingBand, besideUsual, bestEffort, effort, hourTicks, matched, nextPeriod, records, splits, streak, summary, usual, week, weekOf } from "../src/metrics.ts";
import { facts, joinSpeech, per100, plateFrom, productCode } from "../src/foods.ts";
import { adjustSet, doneMoves, heardMeasures, heardSets, planDate, plannedMoves, trainedSince, typedWhen } from "../src/stats.ts";

assert.deepEqual(
  ["3017620422003", "3017620422004", "0123456789", "03017620422003", "\x1d0103017620422003172712311012", "(01)03017620422003", "https://id.example/01/03017620422003?17=271231", "https://example.com", "012345678905", "96385074"].map((text) => productCode(text)),
  ["3017620422003", null, null, "3017620422003", "3017620422003", "3017620422003", "3017620422003", null, "012345678905", "96385074"],
);

assert.deepEqual([per100(160, 40, "serving"), per100(400, 40, "100"), per100(400, null, undefined), per100(null, 40, "100")], [400, 400, 400, null]);

const spread = facts({ caloriesKcal: 539, proteinG: 6.3, carbsG: 57.5, fatG: 30.9, fiberG: null, micronutrients: { sodiumMg: 40, vitaminCMg: 1, sugarG: 56, saturatedFatG: 10.6 } }, 50);
assert.deepEqual(spread.map((x) => x.name), ["Calories", "Protein", "Carbs", "Sugar", "Fat", "Saturated fat", "Fiber", "Sodium", "Vitamin C"]);
assert.deepEqual([spread[3].amount, spread[3].unit, spread[6].amount], [28, "g", null]);

assert.deepEqual(
  [["", " two rotis"], ["two rotis", " and dal"], ["two rotis", "Two rotis and dal"], ["two rotis and dal", " dal"], ["two rotis", ""], ["dal", "dalia"]].map(([a, b]) => joinSpeech(a, b)),
  ["two rotis", "two rotis and dal", "Two rotis and dal", "two rotis and dal", "two rotis", "dal dalia"],
);

const heardFood = { said: "x", search: "x", grams: 80, usual: null, food: { name: "Roti", servingG: 40, nutrients: {} }, others: [] };
const { plate, missing } = plateFrom([heardFood, { ...heardFood, usual: 0, grams: null }, { ...heardFood, food: null, search: "zorb" }], [{ food: { name: "Mine" }, grams: "55" }]);
assert.deepEqual([plate.map((item) => [item.food.name, item.grams]), missing], [[["Roti", "80"], ["Mine", "55"]], ["zorb"]]);

const heard = (name, reps, weight, repsRight) => heardSets({ name, sets: [{ reps, weight, setType: "normal", ...(repsRight === undefined ? {} : { repsRight }) }] })[0];
assert.deepEqual([heard("Bench press", 10, null), heard("Push-up", 12, null), heard("Walking lunge", 10, 20), heard("Leg curl", 10, 20, 8)].map((set) => [set.reps, set.repsRight, set.weight]),
  [["10", undefined, ""], ["12", undefined, "0"], ["10", "10", "20"], ["10", "8", "20"]]);
assert.deepEqual(heardMeasures({ activityType: "swimming", measures: { distanceKm: 1.5, laps: 60 } }), { laps: 60, distanceM: 1500 });
assert.throws(() => typedWhen(null, 30), /start time/);
assert.throws(() => typedWhen(new Date(Date.now() + 60000), 30), /future/);

// A straight 2.5 km: one point each 100 m, the first km at 40 s per point, then 30 s.
const lat = (m) => 12 + m / 111195;
let t = 0;
const route = Array.from({ length: 26 }, (_, i) => {
  if (i) t += i <= 10 ? 40 : 30;
  return [lat(i * 100), 77, t, 150, i];
});
const run = { id: 1, date: "2026-12-28", name: "Run", activityType: "running", route, activityData: { distanceKm: 2.5 } };
const s = splits(run);
assert.deepEqual(s.map((x) => [x.km, Math.round(x.seconds), x.bpm, x.climb]), [[1, 400, 150, 10], [2, 300, 150, 10]]);
assert.equal(Math.round(bestEffort(run, 1)), 300);
assert.equal(bestEffort(run, 5), null);
assert.equal(effort({ 100: 60, 180: 120 }, 190), 11);
assert.equal(matched(run, [run, { ...run, id: 2 }]).length, 1);
assert.equal(matched({ ...run, route: undefined }, [run]).length, 0);
assert.equal(weekOf("2026-12-27"), "2026-12-21");
const on = (date) => ({ ...run, date });
assert.equal(streak([on("2026-12-28"), on("2026-12-22"), on("2026-12-15")], "2026-12-28", 1), 3);
const mixed = week([on("2026-12-28"), { ...on("2026-12-28"), name: "Zepp workout" }], "2026-12-28");
assert.deepEqual([mixed.sessions, mixed.km], [1, 5]);
assert.equal(records([{ date: "2026-12-28", exercises: [{ name: "Bench", sets: [{ weight: 60, reps: 8 }, { weight: 70, reps: 3 }] }] }]).lifts[0][1].weight, 70);
assert.deepEqual(activityLine("averageHeartRate", 129), ["Average heart rate", "129 bpm"]);
assert.deepEqual(activityLine("runType", "Outdoor"), ["Run type", "Outdoor"]);
const timed = (phase, ...work) => ({ phase, manual: true, periods: work.map((seconds) => ({ work: seconds })) });
assert.deepEqual(
  [nextPeriod(timed("resting"), []), nextPeriod(timed("working", 30), []), nextPeriod(timed("resting", 30), []), nextPeriod(timed("resting", 30), [0]),
    nextPeriod(timed("resting", 30, 2, 40), [0]), nextPeriod(timed("working", 30, 40, 9), [0]), nextPeriod({ ...timed("resting", 30, 40), manual: false }, [])],
  [null, null, 0, null, 2, 1, 1],
);
assert.deepEqual(
  [awaitingBand(null, true, 9), awaitingBand(undefined, true, 5), awaitingBand(443, true, 9), awaitingBand(null, false, 9), awaitingBand(null, true, 1), awaitingBand(null, true, 15)],
  [true, true, false, false, false, false],
);

// Today's-run shape: 14.7 min in all, 864 s of it moving. Time and pace come from the same clock.
const outing = { duration: 14.7, activityData: { distanceKm: 2.04 }, route: [[0, 0, 0, 92, 0], [0, 0.0183, 864, 176, 6]] };
assert.deepEqual([summary(outing).seconds, summary(outing).pace], [864, "7:04"]);
assert.equal(summary({ duration: 30, activityData: { distanceKm: 5 } }).pace, "6:00");
assert.equal(summary({ duration: 30, activityData: {} }), null);

// A planned day becomes sets to do: cardio stays out, one-sided moves get both sides, a missing weight comes from last time.
const planned = (name, reps, weightKg) => ({ name, sets: 3, reps, weightKg, restSeconds: 90 });
const legs = { day: "Friday 2027-01-01", focus: "Legs", exercises: [planned("Bulgarian split squat", "8-10 each leg", 30), planned("Standing calf raise", "12", null), planned("Easy walk", "20-30 minutes", null), planned("Plank", "45 seconds", null)] };
const todo = plannedMoves(legs, () => [{ reps: 12, weight: 40 }, { reps: 12, weight: 45 }]);
assert.equal(plannedMoves({ ...legs, exercises: [{ ...planned("Bag rounds", "3", null), type: "boxing" }] }, () => undefined).length, 0);
const ran = (date, duration, activityType = "running") => ({ date, name: "x", duration, activityType });
assert.deepEqual(trainedSince([ran("2027-01-01", 20), ran("2027-01-01", 30), ran("2027-01-02", 0.5), ran("2026-12-20", 40), ran("2027-01-02", 60, "strength"), ran("2027-01-02", 25, "custom")], "2026-12-26"), { running: 1, strength: 1 });
assert.equal(planDate(legs), "2027-01-01");
assert.deepEqual(todo.map((move) => [move.name, move.sets.length, move.sets[0].reps, move.sets[0].repsRight, move.sets[0].weight, move.rest]),
  [["Bulgarian split squat", 3, "8", "8", "30", 90], ["Standing calf raise", 3, "12", undefined, "45", 90], ["Plank", 3, "45", undefined, "0", 90]]);
// A new weight carries on to the sets still to do, never back to a finished one.
const sets = [{ ...todo[0].sets[0], period: 0 }, ...todo[0].sets.slice(1)];
assert.deepEqual(adjustSet(sets, 1, "weight", "32.5").map((set) => set.weight), ["30", "32.5", "32.5"]);
assert.deepEqual(adjustSet(sets, 0, "reps", "9").map((set) => set.reps), ["9", "8", "8"]);
// Ending early logs only what was done; without timed sets nothing is dropped.
assert.deepEqual(doneMoves([{ ...todo[0], sets }, todo[1]]).map((move) => [move.name, move.sets.length]), [["Bulgarian split squat", 1]]);
assert.equal(doneMoves(todo).length, 3);

// What is usual needs a week of days; a night's chart is marked on whole hours that cover it.
assert.equal(usual([60, 60, 60, 60, 60, 60]), null);
const range = usual([70, 90, 70, 90, 70, 90, 70, 90]);
assert.deepEqual(range, [70, 90]);
assert.deepEqual([69, 80, 91, null].map((value) => besideUsual(value, range, "ms")), ["Lower than your usual 70 to 90 ms", "In your usual range, 70 to 90 ms", "Higher than your usual 70 to 90 ms", ""]);
const night = [new Date(2026, 11, 30, 2, 11).getTime(), new Date(2026, 11, 30, 9, 44).getTime()], ticks = hourTicks(...night);
assert.deepEqual(ticks.map((at) => [new Date(at).getHours(), new Date(at).getMinutes()]), [[2, 0], [4, 0], [6, 0], [8, 0], [10, 0]]);
console.log("metrics ok");
