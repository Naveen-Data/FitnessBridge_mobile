import React, { useContext, useEffect, useState } from "react";
import { View } from "react-native";
import { Advice, DayPlan, localDate, request, Server, zone } from "./data";
import { Said } from "./plan";
import { Button, Card, grid, Icon, Label, row, Tap, Theme, Waiting } from "./ui";

type Kept<T> = { review: T | null; notice: string | null };
const ask = <T,>(server: Server, date: string, kind: "plan" | "food", create: boolean) =>
  request<Kept<T>>(server, `days/${date}/${kind}?timeZone=${encodeURIComponent(zone())}&create=${create}`);

/** The coach's note in full; what to do about it opens on a tap. */
function Part({ title, advice, more }: { title: string; advice: Advice; /** What the tap shows. */ more: string }) {
  const c = useContext(Theme), [open, setOpen] = useState(false), some = advice.actions.length > 0;
  return <Tap accessibilityRole="button" accessibilityState={{ expanded: open }} disabled={!some} onPress={() => setOpen(!open)} style={{ gap: 6, borderTopWidth: 1, borderColor: c.border, paddingTop: 12 }}>
    <View style={{ ...row, justifyContent: "space-between" }}>
      <View style={{ flex: 1 }}><Label bold size={14} color={c.accent}>{title}</Label></View>
      {some && <><Label muted size={13}>{more}</Label><Icon name={open ? "Up" : "Down"} color={c.muted} /></>}
    </View>
    <Label size={14}>{advice.note}</Label>
    {open && <Said part={{ note: "", actions: advice.actions }} />}
  </Tap>;
}

/** The coach's plan for the day: recovery, training and food. Written once each morning and kept on the server. */
export function MorningPlan({ server, date, fresh }: { server: Server; date: string; /** Changes when new data arrives, such as last night's sleep. */ fresh: unknown }) {
  const [found, setFound] = useState<Kept<DayPlan> & { date: string } | null>(null);
  const isToday = date === localDate();
  useEffect(() => {
    let current = true;
    ask<DayPlan>(server, date, "plan", isToday).then((kept) => { if (current) setFound({ ...kept, date }); }, () => { if (current) setFound({ review: null, notice: null, date }); });
    return () => { current = false; };
  }, [server, date, isToday, fresh]);
  if (found?.date !== date) return isToday ? <View style={grid}><Card><Waiting text="Getting today’s plan…" /></Card></View> : null;
  const plan = found.review;
  if (!plan) return found.notice ? <View style={grid}><Card><Label muted size={14}>{found.notice}</Label></Card></View> : null;
  return <View style={grid}><Card>
    <View style={{ gap: 3 }}><Label bold size={17}>{isToday ? "Your plan for today" : "The plan for this day"}</Label><Label>{plan.headline}</Label></View>
    <Part title="Recovery" advice={plan.recovery} more="Tips" />
    <Part title="Training" advice={plan.training} more="Tips" />
    <Part title="Food" advice={plan.food} more="Meals" />
  </Card></View>;
}

/** The coach on a finished day's food. Written once at the end of the day; an older day only when asked. */
export function FoodReview({ server, date, logged }: { server: Server; date: string; /** The day's meals: a changed day has to be reviewed again. */ logged: string }) {
  const [found, setFound] = useState<Kept<Advice> & { of: string } | null>(null);
  const [asking, setAsking] = useState("");
  const of = date + logged;
  useEffect(() => {
    let current = true;
    ask<Advice>(server, date, "food", false).then((kept) => { if (current) setFound({ ...kept, of }); }, () => undefined);
    return () => { current = false; };
  }, [server, date, of]);
  if (found?.of !== of) return null;
  const review = found.review;
  if (!review && date >= localDate()) return null;
  return <Card title="Food review" wide>
    {review ? <Said part={review} /> : asking === of ? <Waiting text="The coach is reading your meals…" /> : <>
      <Label muted size={14}>{found.notice ?? "The coach has not reviewed this day."}</Label>
      <Button secondary title="Review this day" action={() => {
        setAsking(of);
        void ask<Advice>(server, date, "food", true).then((kept) => setFound({ ...kept, of }), () => setFound({ review: null, notice: "Could not reach the coach. Try again.", of })).finally(() => setAsking(""));
      }} />
    </>}
  </Card>;
}
