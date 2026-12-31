import React, { useContext, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { ActivityType, Advice, Goals, localDate, PlanDay, Progress, request, Server, TrainingPlan, Workout } from "./data";
import { activityName, activityTitles, goalTypes } from "./logs";
import { eased, liftsToday, planLabel, PlannedLine } from "./session";
import { planDate, trainedSince } from "./stats";
import { Bar, Button, Card, Fail, Field, fmt, Icon, Label, Link, row, Segmented, Tap, Theme, Waiting } from "./ui";

/** One line that opens on a tap. */
export function Fold({ title, text, note, children }: React.PropsWithChildren<{ title: string; text: string; /** A second line, such as how the day went. */ note?: string }>) {
  const c = useContext(Theme), [open, setOpen] = useState(false);
  return <View style={{ gap: 10, borderTopWidth: 1, borderColor: c.border, paddingTop: 12 }}>
    <Tap accessibilityRole="button" accessibilityState={{ expanded: open }} disabled={!children} onPress={() => setOpen(!open)} style={{ ...row, justifyContent: "space-between" }}>
      <View style={{ width: 92 }}><Label bold size={14}>{title}</Label></View>
      <View style={{ flex: 1, gap: 2 }}><Label muted size={14}>{text}</Label>{!!note && <Label bold size={13} color={c.accent}>{note}</Label>}</View>
      {!!children && <Icon name={open ? "Up" : "Down"} color={c.muted} />}
    </Tap>
    {open && children}
  </View>;
}

type Compared = Progress["days"][number];
const went: Record<Compared["status"], string> = { done: "Done", partly: "Partly done", other: "Did something else", none: "Nothing logged", rest: "Rested", extra: "Extra training" };

/** Suggested beside done, exercise by exercise. */
function ComparedDay({ day }: { day: Compared }) {
  const side = (title: string, text: string, muted: boolean) => <View style={{ flex: 1 }}><Label muted size={12}>{title}</Label><Label size={14} muted={muted}>{text}</Label></View>;
  return <>
    {day.moves.map((move, at) => <View key={at} style={{ gap: 2 }}>
      <Label bold size={14}>{move.name}</Label>
      <View style={{ ...row, alignItems: "flex-start" }}>{side("Suggested", move.suggested, false)}{side("Did", move.done ?? (move.detail ? "Not done" : "Sets not logged"), !move.done)}</View>
    </View>)}
    {!!day.extra.length && <Label muted size={13}>Not in the plan: {day.extra.map((name) => name in activityTitles ? activityName(name as ActivityType) : name).join(", ")}</Label>}
  </>;
}

/** Sessions of each type and sets, done of suggested. */
function ComparedWeek({ progress }: { progress: Progress }) {
  const bar = (title: string, done: number, suggested: number) => <Bar key={title} title={title} text={suggested ? `${suggested} planned, ${done} done` : `${done} done, not planned`} share={suggested ? done / suggested : 1} hue="training" />;
  return <View style={{ gap: 10 }}>
    {progress.week.map(({ type, done, suggested }) => bar(activityName(type), done, suggested))}
    {!!progress.sets.suggested && bar("Strength sets", progress.sets.done, progress.sets.suggested)}
  </View>;
}

/** What to train this week. Starts from the last 7 days. */
function PlanForm({ goals, workouts, setGoal, make, back }: { goals: Goals; workouts: Workout[]; setGoal: () => void; /** A type with null leaves its number of sessions to the coach. */ make: (training: Partial<Record<ActivityType, number | null>>, request: string) => void; back: () => void }) {
  const c = useContext(Theme);
  const [training, setTraining] = useState(() => { const since = new Date(); since.setDate(since.getDate() - 6); return trainedSince(workouts, localDate(since)); });
  const [mode, setMode] = useState<"auto" | "manual">("auto");
  const [wish, setWish] = useState("");
  const types = (Object.keys(activityTitles) as ActivityType[]).filter((type) => type !== "custom");
  const set = (type: ActivityType, count: number) => setTraining(({ [type]: _, ...rest }) => count > 0 ? { ...rest, [type]: Math.min(7, count) } : rest);
  const goal = goalTypes.find(([value]) => value === goals.goalType)?.[1];
  const step = (type: ActivityType, by: 1 | -1) => <Tap accessibilityRole="button" accessibilityLabel={`${activityName(type)}, one session ${by > 0 ? "more" : "less"}`} onPress={() => set(type, (training[type] ?? 0) + by)}
    style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Icon name={by > 0 ? "Plus" : "Minus"} color={c.accent} /></Tap>;
  return <>
    <View style={{ ...row, justifyContent: "space-between" }}>
      <View style={{ flex: 1 }}><Label muted size={14}>{goal ? `Goal: ${goal}${goals.targetWeight ? `, ${fmt(goals.targetWeight)} kg` : ""}` : "No goal set yet"}</Label></View>
      <Link title={goal ? "Change goal" : "Set a goal"} action={setGoal} />
    </View>
    <Label bold>What will you train this week?</Label>
    <Segmented options={[["auto", "Auto"], ["manual", "Manual"]]} value={mode} set={setMode} />
    <Label muted size={13}>{mode === "auto" ? "Pick the types. The coach decides how many sessions of each." : "Pick the types and how many sessions of each."}</Label>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {types.map((type) => <Button key={type} title={activityName(type)} selected={!!training[type]} action={() => set(type, training[type] ? 0 : 1)} />)}
    </View>
    {mode === "manual" && types.filter((type) => training[type]).map((type) => <View key={type} style={{ ...row, justifyContent: "space-between" }}>
      <View style={{ flex: 1 }}><Label>{activityName(type)}</Label></View>
      {step(type, -1)}<Label bold>{training[type]}×</Label>{step(type, 1)}
    </View>)}
    {!Object.keys(training).length && <Label muted size={13}>With none picked, the coach chooses the types too.</Label>}
    <Field title="Anything else? (optional)" value={wish} set={setWish} multiline placeholder="No training on Friday, sessions under an hour" />
    <Button title="Make the plan" action={() => make(mode === "auto" ? Object.fromEntries(Object.keys(training).map((type) => [type, null])) : training, wish.trim())} />
    <Link title="Back" action={back} />
  </>;
}

/** A coach's note and what to do about it. */
export const Said = ({ part }: { part: Advice }) => <>
  {!!part.note && <Label size={14}>{part.note}</Label>}
  {part.actions.map((action, at) => <Label key={at} muted size={13}>• {action}</Label>)}
</>;

/** The coach's plan for the week: drafted on the server, then kept or changed here. */
export function PlanCard({ server, zone, goals, workouts, setGoal, toTop, drafted, train, trained }: { server: Server; zone: string; goals: Goals; /** The card changes height when the form opens or closes. */ toTop: () => void; /** A draft came back, so AI was used. */ drafted: () => void; workouts: Workout[]; setGoal: () => void; /** Today's lifting is already saved. */ trained: boolean; /** Opens the Training tab, where today's workout waits. */ train: () => void }) {
  const c = useContext(Theme), fail = useContext(Fail);
  const [job, setJob] = useState<TrainingPlan | null>(null);
  const [change, setChange] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [planning, setForm] = useState(false);
  // Short until it is opened, so the chat stays in view. A plan just drafted opens by itself.
  const [open, setOpen] = useState(false);
  const setPlanning = (open: boolean) => { setForm(open); toTop(); };
  const lock = useRef(false);
  const drafting = job?.status === "drafting";

  useEffect(() => { request<TrainingPlan | null>(server, `plans/latest?timeZone=${encodeURIComponent(zone)}`).then(setJob, () => undefined); }, [server, zone]);
  useEffect(() => {
    if (!drafting) return;
    const timer = setInterval(() => { request<TrainingPlan | null>(server, `plans/latest?timeZone=${encodeURIComponent(zone)}`).then((found) => { setJob(found); if (found?.status !== "drafting") { setOpen(true); drafted(); } }, () => undefined); }, 2000);
    return () => clearInterval(timer);
  }, [server, zone, drafting, drafted]);

  async function send(path: string, body: object) {
    if (lock.current) return;
    lock.current = true;
    setSending(true);
    try {
      setJob(await request<TrainingPlan>(server, path, body));
      setChange(null);
      if (planning) setPlanning(false);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Could not reach the coach.");
    } finally {
      lock.current = false;
      setSending(false);
    }
  }
  const decide = (approve: boolean) => void send(`plans/${job!.id}/decision`, { approve, change: approve ? "" : change!.trim() });

  const advice = (title: string, text: string, part?: Advice) => !!part && <Fold title={title} text={text}><Said part={part} /></Fold>;
  // An approved week that has begun has something to check in on.
  const begun = job?.status === "saved" && ((job.plan?.days[0] && planDate(job.plan.days[0])) ?? localDate()) < localDate();
  const trainable = !trained && job?.status === "saved" && !!job.plan && liftsToday(job.plan);

  const form = <PlanForm goals={goals} workouts={workouts} setGoal={setGoal} back={() => setPlanning(false)}
    make={(training, wish) => void send("plans", { timeZone: zone, request: wish, training })} />;
  if (!job) return planning ? <Card title="Plan my week">{form}</Card> : <Button secondary title="Plan my week" action={() => setPlanning(true)} />;
  if (planning) return <Card title={begun ? "Check in and plan ahead" : "Plan my week"}>{form}</Card>;
  const saved = job.status === "saved", progress = job.progress;
  const line = (day: PlanDay) => {
    const past = saved ? progress?.days.find((other) => other.day === day.day) : undefined;
    return <Fold key={day.day} title={planLabel(day)} text={day.focus} note={past ? went[past.status] : day.level && eased[day.level]}>
      {past && (past.moves.length || past.extra.length) ? <ComparedDay day={past} /> : day.exercises.length ? day.exercises.map((move, at) => <PlannedLine key={at} move={move} />) : null}
    </Fold>;
  };
  const isPast = (day: PlanDay) => saved && (planDate(day) ?? localDate()) < localDate();
  const past = job.plan?.days.filter(isPast) ?? [];
  const today = job.plan?.days.find((day) => planDate(day) === localDate());
  const over = saved && !!job.plan?.days.length && job.plan.days.every(isPast);
  const about = drafting || !job.plan ? "" : !saved ? "Waiting for your approval" : over ? "This week is over" : today ? "Today: " + today.focus : job.plan.goal ?? "";
  const folded = !open && !!job.plan && !drafting;
  const checkIn = begun && !sending && <Button secondary={trainable} title="Check in and plan the next week" action={() => setPlanning(true)} />;
  const heading = <Tap accessibilityRole="button" accessibilityLabel={(saved ? "Your week" : "Weekly plan") + (about ? ", " + about : "")} accessibilityState={{ expanded: !folded }} disabled={!job.plan || drafting} onPress={() => setOpen(!open)} style={{ ...row, justifyContent: "space-between", minHeight: 44 }}>
    <View style={{ flex: 1, gap: 2 }}><Label size={18} bold>{saved ? "Your week" : "Weekly plan"}</Label>{!!about && <Label muted size={14}>{about}</Label>}</View>
    {!!job.plan && !drafting && <Icon name={folded ? "Down" : "Up"} color={c.muted} />}
  </Tap>;
  if (folded) return <Card>
    {heading}
    {!drafting && !!job.error && <Label color={c.error}>{job.error}</Label>}
    {trainable && <Button title="Open today's workout" action={train} />}
    {over && checkIn}
  </Card>;
  return <Card>
    {heading}
    {drafting && <Waiting text={job.plan ? "Working on the plan…" : "Your coaches are drafting a week… this can take a minute or two."} />}
    {!drafting && !!job.error && <Label color={c.error}>{job.error}</Label>}
    {trainable && <Button title="Open today's workout" action={train} />}
    {!!job.plan && <>
      {!!job.plan.goal && <Label bold size={14}>{job.plan.goal}</Label>}
      <Label>{job.plan.summary}</Label>
      {saved && !!progress && <View style={{ gap: 10 }}><Label bold>Done so far</Label><ComparedWeek progress={progress} /></View>}
      {!saved && (!!progress || !!job.plan.checkin) && <Fold title="Last week" text="Suggested and done">
        {!!progress && <ComparedWeek progress={progress} />}
        {!!job.plan.checkin && <Said part={job.plan.checkin} />}
        {progress?.days.map((day) => <Fold key={day.day} title={planLabel(day)} text={day.focus} note={went[day.status]}>{day.moves.length || day.extra.length ? <ComparedDay day={day} /> : null}</Fold>)}
      </Fold>}
      {!!past.length && <Fold title="Earlier" text={past.length === 1 ? "1 day, suggested and done" : `${past.length} days, suggested and done`}>{past.map(line)}</Fold>}
      {job.plan.days.filter((day) => !isPast(day)).map(line)}
      {advice("Recovery", "How hard to go", job.plan.recovery)}
      {advice("Nutrition", "What to eat", job.plan.nutrition)}
    </>}
    {job.status === "waiting" && !sending && (change === null ? <>
      <Button title="Approve plan" action={() => decide(true)} />
      <Button secondary title="Change it" action={() => setChange("")} />
    </> : <>
      <Field title="What should change?" value={change} set={setChange} multiline placeholder="Move legs to Friday, keep sessions under an hour" />
      <Button title="Send changes" action={() => { if (!change.trim()) throw new Error("Say what to change."); decide(false); }} />
      <Link title="Back" action={() => setChange(null)} />
    </>)}
    {checkIn}
    {!begun && !drafting && !sending && change === null && <Link title="Make a new plan" action={() => setPlanning(true)} />}
  </Card>;
}
