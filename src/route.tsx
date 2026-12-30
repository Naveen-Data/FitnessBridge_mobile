import React, { useState } from "react";
import { Image, Share } from "react-native";
import { routeImage } from "../health";
import { savedTargets } from "./progress";
import { Workout } from "./data";
import { Button, Label } from "./ui";
import { clockText, summary } from "./metrics";

function stats(workout: Workout) {
  const km = Number(workout.activityData?.distanceKm) || 0;
  const main = summary(workout);
  const minutes = main ? main.seconds / 60 : workout.duration || 0;
  const heart = workout.activityData?.averageHeartRate;
  return [
    km ? km.toFixed(2) + " km" : "",
    minutes ? clockText(minutes * 60) : "",
    main?.pace ? main.pace + " /km" : "",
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
      // The maximum set under Training, Progress, decides where each zone begins.
      const maxHr = Number((await savedTargets()).maxHr) || 0;
      setUri(await routeImage([workout.route as number[][]], workout.name, stats(workout), maxHr));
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
