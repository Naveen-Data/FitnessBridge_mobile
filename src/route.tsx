import React, { useState } from "react";
import { Image, Share } from "react-native";
import { routeImage } from "../health";
import { Workout } from "./data";
import { Button, fmt, Label } from "./ui";

function stats(workout: Workout) {
  const km = Number(workout.activityData?.distanceKm) || 0;
  const minutes = workout.duration || 0;
  const heart = workout.activityData?.averageHeartRate;
  const pace = km && minutes ? Math.round((minutes * 60) / km) : 0;
  return [
    km ? km.toFixed(2) + " km" : "",
    minutes ? fmt(minutes) + " min" : "",
    pace ? Math.floor(pace / 60) + ":" + String(pace % 60).padStart(2, "0") + " /km" : "",
    heart ? heart + " bpm avg" : "",
  ].filter(Boolean).join("  ·  ");
}

/** The route drawn on a map on request, ready for the share sheet (Instagram Stories and others). */
export function RouteMap({ workout }: { workout: Workout }) {
  const [uri, setUri] = useState("");
  const [message, setMessage] = useState("");
  async function show() {
    setMessage("Drawing the map…");
    try {
      setUri(await routeImage([workout.route as number[][]], workout.name, stats(workout)));
      setMessage("");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not draw the map.");
    }
  }
  return <>
    {uri ? <>
      <Image source={{ uri }} style={{ width: "100%", aspectRatio: 9 / 16, borderRadius: 14 }} />
      <Button icon="Share" title="Share" action={() => void Share.share({ url: uri })} />
    </> : <Button title="Show route map" secondary action={() => void show()} />}
    {!!message && <Label muted>{message}</Label>}
  </>;
}
