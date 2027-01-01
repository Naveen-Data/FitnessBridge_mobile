import React, { useEffect, useState } from "react";
import { View } from "react-native";
import type { Workout, WorkoutReview } from "./data";
import { Icon, Label, row, Tap, Theme, Waiting } from "./ui";

/** How a workout went and what to do next. The coach's words are kept on the server; only a new workout waits for them. */
export function Review({ workout, load, ai }: { workout: Workout; load: (id: number, explain: boolean) => Promise<WorkoutReview>; ai: boolean }) {
  const c = React.useContext(Theme);
  const [review, setReview] = useState<WorkoutReview | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [opened, setOpened] = useState<string[]>([]);
  const id = workout.id as number, done = JSON.stringify([workout.exercises, workout.duration, workout.activityData?.distanceKm]);
  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const found = await load(id, false);
        if (!current) return;
        setReview(found);
        setError("");
        if (!ai || found.advice) return;
        setAsking(true);
        const explained = await load(id, true);
        if (current) setReview(explained);
      } catch (e) {
        if (current) setError(e instanceof Error ? e.message : "The review could not be loaded.");
      } finally {
        if (current) setAsking(false);
      }
    })();
    return () => { current = false; };
    // An edited workout needs a new review; `load` is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, done, ai]);
  if (!review) return error ? <Label muted size={13}>{error}</Label> : <Waiting text="Reviewing your workout…" />;
  // The verdict, or without one the next weights, is read first; the rest waits for a tap.
  const main = review.sections.some((section) => section.title === "Verdict") ? "Verdict" : "Next time";
  return <View style={{ gap: 12, borderTopWidth: 1, borderColor: c.border, paddingTop: 12 }}>
    <View style={{ gap: 2 }}><Label bold>Workout review</Label><Label muted size={13}>{review.summary}</Label></View>
    {review.advice ? <Label size={14}>{review.advice}</Label> : asking ? <Waiting text="The coach is reading it…" /> : null}
    {!!(review.notice || error) && <Label muted size={12}>{review.notice || error}</Label>}
    {review.sections.map((section) => {
      const open = section.title === main || opened.includes(section.title);
      return <View key={section.title} style={{ gap: 5 }}>
        <Tap accessibilityRole="button" accessibilityState={{ expanded: open }} disabled={section.title === main} onPress={() => setOpened(open ? opened.filter((title) => title !== section.title) : [...opened, section.title])}
          style={{ ...row, justifyContent: "space-between", minHeight: section.title === main ? 0 : 36 }}>
          <View style={{ flex: 1 }}><Label bold size={14} color={c.accent}>{section.title}</Label></View>
          {section.title !== main && <Icon name={open ? "Up" : "Down"} color={c.muted} />}
        </Tap>
        {open && section.lines.map((line) => <Label key={line} size={13}>{line}</Label>)}
      </View>;
    })}
  </View>;
}
