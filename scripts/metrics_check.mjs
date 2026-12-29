// node scripts/metrics_check.mjs
import assert from "node:assert/strict";
import { activityLine, bestEffort, effort, matched, records, splits, streak, weekOf } from "../src/metrics.ts";
import { facts, joinSpeech, per100, productCode } from "../src/foods.ts";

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
assert.equal(records([{ date: "2026-12-28", exercises: [{ name: "Bench", sets: [{ weight: 60, reps: 8 }, { weight: 70, reps: 3 }] }] }]).lifts[0][1].weight, 70);
assert.deepEqual(activityLine("averageHeartRate", 129), ["Average heart rate", "129 bpm"]);
assert.deepEqual(activityLine("runType", "Outdoor"), ["Run type", "Outdoor"]);
console.log("metrics ok");
