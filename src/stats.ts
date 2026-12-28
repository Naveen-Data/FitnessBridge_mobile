import type { WorkoutStatus } from "../health";

const minutesPerKm = (seconds: number) => Math.floor(seconds / 60) + ":" + String(Math.round(seconds) % 60).padStart(2, "0");

/** Everything the workout measured, ready for the session's detail fields. */
export function workoutStats(last: WorkoutStatus, minutes: number): Record<string, string> {
  const stats: Record<string, string> = { durationMin: String(Math.round(minutes)) };
  if (last.averageBpm) stats.averageHeartRate = String(last.averageBpm);
  if (last.maxBpm) stats.maxHeartRate = String(last.maxBpm);
  const km = (last.distance || 0) / 1000;
  // Standing still is auto-paused: pace and speed use the time actually moving.
  const moving = (last.movingSeconds || minutes * 60) / 60;
  if (km >= 0.05) {
    stats.distanceKm = km.toFixed(2);
    stats.movingMin = String(Math.round(moving));
    stats.averagePace = minutesPerKm((moving * 60) / km);
    stats.averageSpeedKph = ((km * 60) / moving).toFixed(1);
    if (last.maxSpeed) stats.maxSpeedKph = (last.maxSpeed * 3.6).toFixed(1);
    if (last.climb !== undefined) stats.elevationM = String(Math.round(last.climb));
  }
  return stats;
}
