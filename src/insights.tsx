import React, { useContext, useEffect, useState } from "react";
import { Linking, Platform, useWindowDimensions, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from "react-native-svg";
import { CoachReply, PhysiologyPoint, Snapshot, localDate, Macros, Week, Workout } from "./data";
import { awaitingBand, besideUsual, hourTicks, usual } from "./metrics";
import { eased } from "./session";
import { planDate } from "./stats";
import { Icon, Bar, Button, Card, dayName, Dot, duration, fmt, grid, Hue, Label, Link, row, Segmented, Theme, Tile, Tap, Waiting } from "./ui";

const hues: Record<HistoryKey, Hue> = {
  calories: "energy", protein: "protein", carbs: "carbs", fat: "fat", fiber: "steps",
  sleep: "sleep", hrv: "hrv", restingHeartRate: "heart", weight: "weight", volume: "training",
};
/** Zepp publishes no link of its own, so after the likely ones comes its App Store page, which has an Open button. */
async function openZepp() {
  for (const link of ["zepp://", "amazfit://", "huami://", "https://apps.apple.com/app/id1127269366"]) {
    try { return void await Linking.openURL(link); } catch { /* no app answers to it */ }
  }
}

/** "4:52 PM · 133 min · 1,153 kcal" */
export const workoutLine = (workout: Workout) => [
  workout.startedAt && new Date(workout.startedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
  workout.duration ? fmt(workout.duration) + " min" : "",
  workout.activityData?.distanceKm ? fmt(Number(workout.activityData.distanceKm)) + " km" : "",
  workout.activityData?.calories ? fmt(Number(workout.activityData.calories)) + " kcal" : "",
].filter(Boolean).join(" · ");
const shortDate = (value: string) => new Date(value + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" });

type HistoryKey = "restingHeartRate" | "hrv" | "sleep" | "weight" | "volume" | "fiber" | keyof Macros;
export function DatePicker({ value, set, minDate, maxDate, calendarOnly = false, span = 1 }: { value: string; /** `picked` when chosen in the calendar, not stepped to. */ set: (value: string, picked?: boolean) => void; /** Days shown, ending at the value. */ span?: number; minDate?: string; maxDate?: string; calendarOnly?: boolean }) {
  const c = useContext(Theme);
  const today = localDate();
  const [open, setOpen] = useState(false);
  const shift = (amount: number) => {
    const date = new Date(value + "T12:00:00");
    date.setDate(date.getDate() + amount * span);
    const next = localDate(date), shifted = next > today ? today : next;
    set(minDate && shifted < minDate ? minDate : maxDate && shifted > maxDate ? maxDate : shifted);
  };
  const first = new Date(value + "T12:00:00");
  first.setDate(first.getDate() - span + 1);
  const shown = span > 1 ? shortDate(localDate(first)) + " – " + shortDate(value) : dayName(value);
  const chooser = { accessibilityRole: "button", accessibilityLabel: `${shown}, choose date from calendar`, accessibilityState: { expanded: open }, onPress: () => setOpen(!open),
    style: { minHeight: 44, flexDirection: "row", gap: 4, alignItems: "center", justifyContent: "center" } } as const;
  const chosen = <><View style={{ flexShrink: 1 }}><Label bold>{shown}</Label></View><Icon name={open ? "Up" : "Down"} color={c.muted} /></>;
  return <View style={{ gap: 8 }}><View style={calendarOnly ? { ...row, justifyContent: "flex-start" } : { flexDirection: "row", alignItems: "center", gap: 6, width: "100%" }}>
    {calendarOnly ? <Tap {...chooser}>{chosen}</Tap> : <>
    <Tap accessibilityRole="button" accessibilityLabel={span > 1 ? `Previous ${span} days` : "Previous day"} onPress={() => shift(-1)} style={{ width: 48, minHeight: 44, alignItems: "center", justifyContent: "center" }}><Icon name="Left" color={c.ink} /></Tap>
    <Tap {...chooser} style={{ ...chooser.style, flex: 1, minWidth: 0 }}>{chosen}</Tap>
    {value < today ? <Tap accessibilityRole="button" accessibilityLabel={span > 1 ? `Next ${span} days` : "Next day"} onPress={() => shift(1)} style={{ width: 48, minHeight: 44, alignItems: "center", justifyContent: "center" }}><Icon name="Right" color={c.ink} /></Tap> : <View style={{ width: 48 }} />}
    </>}
  </View>{open && <DateTimePicker style={{ alignSelf: "center" }} accentColor={c.accent} value={new Date(`${value}T12:00:00`)} mode="date" display={Platform.OS === "ios" ? "inline" : "calendar"} minimumDate={minDate ? new Date(`${minDate}T00:00:00`) : undefined} maximumDate={new Date(`${maxDate && maxDate < today ? maxDate : today}T23:59:59`)} onChange={(event, selected) => { if (event.type === "dismissed") { setOpen(false); return; } if (selected) { const y = selected.getFullYear(); const m = String(selected.getMonth() + 1).padStart(2, "0"); const d = String(selected.getDate()).padStart(2, "0"); const picked = `${y}-${m}-${d}`; set(minDate && picked < minDate ? minDate : maxDate && picked > maxDate ? maxDate : picked, true); } setOpen(false); }} />}</View>;
}
const barGap = (count: number) => (count > 40 ? 0 : count > 7 ? 3 : 6);
/** One bar per day with its date under it. Values below zero hang from the line. A tap says the number. */
function DayBars({ dates, value, text, color, height = 86, labels = 7 }: {
  dates: string[]; value: (date: string) => number | null | undefined; text: (value: number) => string; color: (value: number) => string; height?: number;
  /** At most this many dates. */
  labels?: number;
}) {
  const c = useContext(Theme);
  const [picked, setPicked] = useState("");
  const all = dates.map(value).filter((n): n is number => n != null);
  const below = Math.max(0, ...all.map((n) => -n)), scale = height / (Math.max(0, ...all) + below || 1), zero = below * scale;
  const every = Math.ceil(dates.length / labels), gap = barGap(dates.length);
  const chosen = dates.includes(picked) ? value(picked) : null;
  return <View style={{ gap: 6 }}>
    <View style={{ flexDirection: "row", gap, height }}>
      {dates.map((date) => {
        const n = value(date), tall = Math.max(3, Math.abs(n ?? 0) * scale);
        return <Tap key={date} accessibilityRole="button" accessibilityLabel={dayName(date) + ", " + (n == null ? "no reading" : text(n))} disabled={n == null} onPress={() => setPicked(date)} style={{ flex: 1, height }}>
          <View style={{ position: "absolute", left: 0, right: 0, borderRadius: Math.min(4, 60 / dates.length), ...(n == null ? { bottom: zero, height: 2, backgroundColor: c.border } : { bottom: n < 0 ? zero - tall : zero, height: tall, backgroundColor: color(n) }) }} />
        </Tap>;
      })}
      {below > 0 && <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: zero, height: 1, backgroundColor: c.muted }} />}
    </View>
    <View style={{ flexDirection: "row", gap }}>
      {/* Two labels name the ends of the chart. */}
      {labels === 2 && every > 1 ? <View style={{ flex: 1, flexDirection: "row", justifyContent: "space-between" }}>{[dates[0], dates[dates.length - 1]].map((date) => <Label key={date} size={12} muted line>{shortDate(date)}</Label>)}</View>
      : dates.filter((_, at) => at % every === 0).map((date, at) => {
        const wide = Math.min(every, dates.length - at * every);
        return <View key={date} style={{ flex: wide, alignItems: every === 1 ? "center" : "flex-start" }}>
          {every === 1 ? <><Label size={12} muted line>{new Date(date + "T12:00:00").toLocaleDateString(undefined, { weekday: "short" })}</Label><Label size={12} muted line>{Number(date.slice(8))}</Label></>
            : wide * 2 > every && <Label size={12} muted line>{shortDate(date)}</Label>}
        </View>;
      })}
    </View>
    {chosen != null && <Label color={c.accent} bold size={14}>{dayName(picked)} · {text(chosen)}</Label>}
  </View>;
}
export function History({
  days,
  field,
  title,
  unit,
  selectedDate,
  target,
}: Pick<Snapshot, "days"> & {
  /** The day's goal, drawn as a line. */
  target?: number | null;
  field: HistoryKey;
  title: string;
  unit: string;
  selectedDate?: string;
}) {
  const c = useContext(Theme);
  const [selectionState, setSelectionState] = useState({ key: "", value: "" });
  const selectionKey = `${field}:${selectedDate || ""}:${days.length}`;
  const selection = selectionState.key === selectionKey ? selectionState.value : "";
  const setSelection = (value: string) => setSelectionState({ key: selectionKey, value });
  const values = days
    .map((d) => d[field])
    .filter((v): v is number => v != null);
  const max = Math.max(...values, 1), low = Math.min(...values);
  const oneDayScale: Record<HistoryKey, number> = {
    hrv: 120,
    restingHeartRate: 120,
    sleep: 720,
    weight: 120,
    volume: 10000,
    calories: 4000,
    protein: 200,
    carbs: 500,
    fat: 200,
    fiber: 100,
  };
  const barScale = Math.max(target || 0, selectedDate && days.length === 1 ? Math.max(max, oneDayScale[field]) : max);
  const ends = [days[0], days[days.length - 1]].map((day) => shortDate(day?.date || localDate()) + (field === "weight" && day?.weight != null ? ` · ${fmt(day.weight)} ${unit}` : ""));
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const selected = days.find((item) => item.date === selectedDate) ?? days[days.length - 1];
  // With nothing on the chosen day there is no bar to point out, so none is dimmed.
  const pointOut = days.length > 1 && days.some((item) => item.date === selectedDate && item[field] != null);
  return (
    <Card title={title}>
      {!values.length ? (
        <Label muted>No readings in this period.</Label>
      ) : (
        <>
          <Label size={24} bold>
            {days.length > 1
              ? field === "sleep" ? duration(avg) : fmt(field === "weight" ? avg : Math.round(avg)) + " " + unit
              : field === "sleep" ? duration(selected?.sleep) : fmt(selected?.[field]) + " " + unit}{" "}
            <Label muted size={13}>
              {days.length > 1 ? `average · ${values.length} days` : selected ? dayName(selected.date) : ""}
            </Label>
          </Label>
          <View style={{ ...row, gap: 4, height: 88, alignItems: "flex-end", justifyContent: selectedDate && days.length === 1 ? "center" : "flex-start" }}>
            {days.map((day) => {
              const n = day[field];
              // Weight moves by fractions of a kilo, so it is a dot on a close scale, not a bar from zero.
              const spot = field === "weight" && n != null ? 8 + (64 * (n - low)) / Math.max(2, max - low) : null;
              return (
                <Tap
                  key={day.date}
                  accessible
                  disabled={n == null}
                  accessibilityLabel={dayName(day.date) + ", " + (n == null ? "no reading" : field === "sleep" ? duration(n) : fmt(n) + " " + unit)}
                  accessibilityRole="button"
                  onPress={() => setSelection(dayName(day.date) + " · " + (field === "sleep" ? duration(n) : fmt(n) + " " + unit))}
                  style={{
                    flex: selectedDate && days.length === 1 ? undefined : 1,
                    width: selectedDate && days.length === 1 ? 48 : undefined,
                    justifyContent: "flex-end",
                    height: 86,
                  }}
                >{spot == null && <View style={{
                    backgroundColor: n == null ? c.border : c.hue[hues[field]],
                    opacity: n != null && pointOut && day.date !== selectedDate ? 0.45 : 1,
                    borderRadius: 4,
                    height: n == null ? 2 : Math.max(4, (86 * n) / barScale),
                  }} />}{spot != null && <View style={{ position: "absolute", bottom: spot - 5, alignSelf: "center", opacity: pointOut && day.date !== selectedDate ? 0.45 : 1, width: 10, height: 10, borderRadius: 5, backgroundColor: c.hue.weight }} />}</Tap>
              );
            })}
            {!!target && <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: (86 * target) / barScale, height: 2, backgroundColor: c.muted }} />}
          </View>
          <View style={{ ...row, justifyContent: selectedDate && days.length === 1 ? "center" : "space-between" }}>
            <Label muted size={12}>{ends[0]}</Label>
            {days.length > 1 && <Label muted size={12}>{ends[1]}</Label>}
          </View>
          {!!target && <Label muted size={12}>Line: goal of {fmt(target)} {unit}</Label>}
          {!!selection && <Label color={c.accent} bold size={14}>{selection}</Label>}
        </>
      )}
    </Card>
  );
}

/** Calories left as the headline, with a bar for each macro. */
export function FoodSummary({ data, date }: { data: Snapshot; date: string }) {
  const day = data.days.find((item) => item.date === date);
  const unknown = data.meals.filter((meal) => meal.date === date && meal.calories == null).length;
  const eaten = day?.calories ?? 0, goals = day?.targets ?? data.goals, target = goals.calories;
  const left = target ? Math.round(target - eaten) : null;
  return <>
    <View>
      <Label size={34} bold>{fmt(Math.round(left == null ? eaten : Math.abs(left)))} <Label size={15} muted>{left == null ? "kcal eaten" : left < 0 ? "kcal over" : "kcal left"}</Label></Label>
    </View>
    <Bar title="Calories" text={`${fmt(Math.round(eaten))}${target ? " / " + fmt(target) : ""} kcal`} share={target ? eaten / target : 0} hue="energy" />
    {!!target && !!day?.targets?.workoutCalories && <Label muted size={12}>Goal: {fmt(target - day.targets.workoutCalories)} + {fmt(day.targets.workoutCalories)} from workouts</Label>}
    {(["protein", "carbs", "fat"] as const).map((key) => {
      const value = day?.[key] ?? 0, goal = goals[key];
      return <Bar key={key} title={key[0].toUpperCase() + key.slice(1)} text={`${fmt(Math.round(value))}${goal ? " / " + fmt(goal) : ""} g`} share={goal ? value / goal : 0} hue={key} />;
    })}
    {unknown > 0 && <Label muted size={12}>{unknown === 1 ? "1 meal has" : unknown + " meals have"} no calories, so these totals are low.</Label>}
  </>;
}

function RangeCalendar({ start, end, selectingStart, onSelect }: { start: string; end: string; selectingStart: boolean; onSelect: (value: string) => void }) {
  const c = useContext(Theme);
  const today = localDate();
  const [month, setMonth] = useState(() => new Date(end + "T12:00:00"));
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const monthStart = year + "-" + String(monthIndex + 1).padStart(2, "0") + "-01";
  const moveMonth = (amount: number) => setMonth(new Date(year, monthIndex + amount, 1, 12));
  const inRange = (value: string) => value >= start && value <= end;
  return <View style={grid}><Card>
    <View style={{ ...row, justifyContent: "space-between" }}>
      <Tap accessibilityRole="button" accessibilityLabel="Previous month" hitSlop={12} style={{ paddingHorizontal: 14, paddingVertical: 6 }} onPress={() => moveMonth(-1)}><Icon name="Left" color={c.ink} /></Tap>
      <Label bold>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</Label>
      <Tap accessibilityRole="button" accessibilityLabel="Next month" hitSlop={12} style={{ paddingHorizontal: 14, paddingVertical: 6 }} disabled={monthStart >= today.slice(0, 7) + "-01"} onPress={() => moveMonth(1)}><Icon name="Right" color={monthStart >= today.slice(0, 7) + "-01" ? c.border : c.ink} /></Tap>
    </View>
    <Label muted>{selectingStart ? "Pick the first day" : "Pick the last day"} · {shortDate(start)} – {shortDate(end)}</Label>
    <View style={{ flexDirection: "row", justifyContent: "space-around" }}>{["S", "M", "T", "W", "T", "F", "S"].map((day, index) => <View key={day + index} style={{ width: "14.28%", alignItems: "center", paddingVertical: 6 }}><Label size={12} muted>{day}</Label></View>)}</View>
    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
      {Array.from({ length: firstWeekday }, (_, index) => <View key={"blank-" + index} style={{ width: "14.28%", height: 42 }} />)}
      {Array.from({ length: daysInMonth }, (_, index) => {
        const day = index + 1;
        const value = year + "-" + String(monthIndex + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
        const endpoint = value === start || value === end;
        const disabled = value > today || (!selectingStart && Math.abs(Date.parse(value) - Date.parse(start)) > 729 * 86400000);
        return <Tap key={value} accessibilityRole="button" accessibilityLabel={dayName(value)} accessibilityState={{ selected: endpoint, disabled }} disabled={disabled} onPress={() => onSelect(value)} style={{ width: "14.28%", height: 42, alignItems: "center", justifyContent: "center", backgroundColor: start !== end && inRange(value) ? c.fill : "transparent",
          borderTopLeftRadius: value === start ? 21 : 0, borderBottomLeftRadius: value === start ? 21 : 0, borderTopRightRadius: value === end ? 21 : 0, borderBottomRightRadius: value === end ? 21 : 0, opacity: disabled ? 0.35 : 1 }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: endpoint ? c.accent : "transparent" }}><Label size={14} bold={endpoint} color={endpoint ? c.onAccent : c.ink}>{day}</Label></View>
        </Tap>;
      })}
    </View>
  </Card></View>;
}

/** With a real minus sign, not a hyphen. */
const minus = (text: string | number) => String(text).replace(/-(?=\d)/g, "−");
const loadNames = { atl: "Fatigue", ctl: "Fitness", tsb: "Form" };
const loadMeaning = {
  atl: "How hard the last week or so was.",
  ctl: "What you have built up over about six weeks.",
  tsb: "Fitness minus fatigue. Below zero means tired, above means fresh.",
};
function ZeppCharts({ data, date, span }: { data: Snapshot; date: string; span: number }) {
  const c = useContext(Theme);
  const [selectionState, setSelectionState] = useState({ key: "", value: "" });
  const selectionKey = `${date}:${span}:stress`;
  const selection = selectionState.key === selectionKey ? selectionState.value : "";
  const setSelection = (value: string) => setSelectionState({ key: selectionKey, value });
  const startDate = new Date(date + "T12:00:00");
  startDate.setDate(startDate.getDate() - span + 1);
  const startKey = startDate.getFullYear() + "-" + String(startDate.getMonth() + 1).padStart(2, "0") + "-" + String(startDate.getDate()).padStart(2, "0");
  const stressDays = data.zeppCharts.filter((item) => item.kind === "zepp_stress" && item.date >= startKey && item.date <= date);
  const stress = stressDays.find((item) => item.date === date);
  const stressAvg = stressDays.length ? stressDays.reduce((sum, item) => sum + (item.avg_stress || 0), 0) / stressDays.length : null;
  const dates = data.days.filter((item) => item.date >= startKey && item.date <= date).map((item) => item.date);
  const allLoads = data.zeppCharts.filter((item) => item.kind === "zepp_training_load");
  const loads = allLoads.filter((item) => item.date >= startKey && item.date <= date);
  const week = [...loads].reverse().find((item) => item.weekly_load != null);
  const levels = [["Relaxed", "0–25", c.hue.steps], ["Normal", "26–50", c.hue.weight], ["Medium", "51–75", c.hue.carbs], ["High", "76–100", c.hue.heart]] as const;
  const stressColors = (value: number) => levels[value <= 25 ? 0 : value <= 50 ? 1 : value <= 75 ? 2 : 3][2];
  const metric = (field: "atl" | "ctl" | "tsb", color: string) => {
    const values = loads.map((item) => item[field]).filter((value): value is number => value != null);
    const shown = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    const before = allLoads.filter((item) => item.date < startKey).map((item) => item[field]).filter((value): value is number => value != null).slice(-30);
    const beside = besideUsual(shown, usual(before));
    return <View style={{ flexDirection: "row", gap: 14, borderTopWidth: 1, borderColor: c.border, paddingTop: 12 }}>
      <View style={{ flex: 1, gap: 3 }}>
        <Label bold size={14}>{loadNames[field]}</Label>
        <Label size={20} bold>{shown == null ? "—" : minus(Math.round(shown))}</Label>
        <Label muted size={12}>{loadMeaning[field]}</Label>
        {!!beside && <Label size={12}>{minus(beside)}</Label>}
      </View>
      {span > 1 && <View style={{ flex: 1, justifyContent: "center" }}><DayBars dates={dates} value={(at) => loads.find((item) => item.date === at)?.[field]} text={(n) => minus(Math.round(n))} color={() => color} height={58} labels={2} /></View>}
    </View>;
  };
  return <>
    <Card title="Stress">
      {stressDays.length ? <>
        <Label size={24} bold>{fmt(span === 1 ? stress?.avg_stress : stressAvg)} <Label size={13} muted>average{span === 1 && stress ? ` · ${fmt(stress.min_stress)} to ${fmt(stress.max_stress)}` : ""}</Label></Label>
        {!!selection && <Label color={c.accent} bold>{selection}</Label>}
        {span === 1 && stress?.readings?.length ? <View style={{ ...row, gap: 1, height: 86, alignItems: "flex-end" }}>{stress.readings.map((point, index) => <Tap key={point.time + "-" + index} accessibilityRole="button" accessibilityLabel={new Date(point.time).toLocaleTimeString() + " stress " + point.value} onPress={() => setSelection(new Date(point.time).toLocaleTimeString() + " · stress " + point.value)} style={{ flex: 1, justifyContent: "flex-end", height: 86 }}><View style={{ height: Math.max(3, point.value * 0.84), backgroundColor: stressColors(point.value), borderRadius: 2 }} /></Tap>)}</View> : <DayBars dates={dates} value={(at) => stressDays.find((item) => item.date === at)?.avg_stress} text={(n) => "average stress " + fmt(n)} color={stressColors} />}
        {span === 1 && !!stress?.readings?.length && <View style={{ ...row, justifyContent: "space-between" }}>{[stress.readings[0], stress.readings[stress.readings.length - 1]].map((point, index) => <Label key={index} size={12} muted>{new Date(point.time).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false })}</Label>)}</View>}
        <View style={{ ...row, flexWrap: "wrap", rowGap: 4, columnGap: 14 }}>{levels.map(([label, from, color]) => <View key={label} style={{ ...row, gap: 6 }}><View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color }} /><Label size={12} muted>{label} {from}</Label></View>)}</View>
      </> : <Label muted>No stress readings for these dates.</Label>}
    </Card>
    <Card title="Training load">
      {loads.length ? <>{week?.weekly_load != null && <Label size={24} bold>{fmt(week.weekly_load)} <Label size={13} muted>over 7 days · best between {fmt(week.optimal_min)} and {fmt(week.optimal_max)}</Label></Label>}{metric("atl", c.hue.heart)}{metric("ctl", c.hue.training)}{metric("tsb", c.hue.awake)}</> : <Label muted>No training load for these dates.</Label>}
    </Card>
  </>;
}

function PhysiologyChart({ data, date, span, metric, title, unit, meaning, children }: React.PropsWithChildren<{
  data: Snapshot;
  date: string;
  span: number;
  metric: PhysiologyPoint["metric"];
  title: string;
  unit: string;
  /** What the number says, in a few words. */
  meaning?: string;
}>) {
  const c = useContext(Theme);
  const color = c.hue[hues[metric]];
  const [selectionState, setSelectionState] = useState({ key: "", value: "" });
  const selectionKey = `${date}:${span}:${metric}`;
  const selection = selectionState.key === selectionKey ? selectionState.value : "";
  const setSelection = (value: string) => setSelectionState({ key: selectionKey, value });
  const startDate = new Date(date + "T12:00:00");
  startDate.setDate(startDate.getDate() - span + 1);
  const startKey = startDate.getFullYear() + "-" + String(startDate.getMonth() + 1).padStart(2, "0") + "-" + String(startDate.getDate()).padStart(2, "0");
  const points = data.physiology.filter((point) => point.metric === metric && point.date >= startKey && point.date <= date);
  const sleep = metric === "sleep";
  const selectedDay = data.days.find((item) => item.date === date);
  const dailyValues = data.days
    .filter((item) => item.date >= startKey && item.date <= date)
    .map((item) => item[metric])
    .filter((value): value is number => value != null);
  const periodAverage = dailyValues.length
    ? dailyValues.reduce((sum, value) => sum + value, 0) / dailyValues.length
    : null;
  const weekly = span > 1 && span <= 7, height = weekly ? 138 : 124;
  const values = points.map((point) => point.value).filter((value): value is number => value != null);
  // Heart readings move by a few beats, so the scale follows them. Sleep bars start at zero.
  const min = sleep ? 0 : Math.floor((Math.min(...values) - 5) / 5) * 5;
  const max = sleep ? 720 : Math.ceil((Math.max(...values) + 5) / 5) * 5;
  const y = (value: number) => 12 + 86 * (1 - Math.max(0, Math.min(1, (value - min) / (max - min || 1))));
  const plottedTimes = points.flatMap((point) => [new Date(point.start).getTime(), new Date(point.end).getTime()]);
  const time = (at: string | number) => new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
  // One day is marked on whole hours; longer stretches at noon of each day, or of a few evenly apart.
  const ticks = span === 1 && plottedTimes.length
    ? hourTicks(Math.min(...plottedTimes), Math.max(...plottedTimes))
    : data.days.filter((item) => item.date >= startKey && item.date <= date).map((item) => new Date(item.date + "T12:00:00").getTime()).filter((_, at) => at % Math.ceil(span / 7) === 0);
  const domainStart = span === 1 ? ticks[0] : new Date(startKey + "T00:00:00").getTime();
  const domainEnd = span === 1 ? ticks[ticks.length - 1] : new Date(date + "T00:00:00").setHours(24);
  const x = (timestamp: string | number) => 20 + ((new Date(timestamp).getTime() - domainStart) / Math.max(60000, domainEnd - domainStart)) * 306;
  // A day's only reading stands over its date, not at the hour it was taken.
  const at = (point: PhysiologyPoint) => x(span > 1 && points.filter((other) => other.date === point.date).length === 1 ? point.date + "T12:00:00" : point.start);
  const shown = span === 1 ? selectedDay?.[metric] : periodAverage;
  // Compared with the days before the ones shown.
  const before = data.days.filter((item) => item.date < startKey).map((item) => item[metric]).filter((value): value is number => value != null).slice(-30);
  const beside = sleep ? "" : besideUsual(shown, usual(before), unit);
  return <Card title={title}>
    <Label size={23} bold>{sleep ? duration(shown) : shown == null ? "—" : Math.round(shown)} <Label size={13} muted>{sleep ? "" : unit + " "}{span > 1 ? "average" : ""}</Label></Label>
    {(!!beside || !!meaning) && <Label size={13} muted>{[beside, meaning].filter(Boolean).join(". ")}</Label>}
    {points.length < (sleep ? 1 : 2) && !(sleep && span > 1) ? null : sleep && span > 1 ? !!dailyValues.length && <DayBars dates={data.days.filter((item) => item.date >= startKey && item.date <= date).map((item) => item.date)}
      value={(at) => data.days.find((item) => item.date === at)?.sleep} text={(n) => duration(n) + " asleep"} color={() => color} /> : <Svg width="100%" height={height} viewBox={`0 0 360 ${height}`}>
      <Line x1="20" y1="102" x2="326" y2="102" stroke={c.border} />
      {ticks.map((at) => <React.Fragment key={at}><Line x1={x(at)} y1="8" x2={x(at)} y2="102" stroke={c.border} strokeDasharray="2 4" />
        <SvgText x={x(at)} y="120" fill={c.muted} fontSize="13" textAnchor="middle">{span === 1 ? time(at) : weekly ? new Date(at).toLocaleDateString(undefined, { weekday: "short" }) : shortDate(localDate(new Date(at)))}</SvgText>
        {weekly && <SvgText x={x(at)} y="135" fill={c.muted} fontSize="13" textAnchor="middle">{new Date(at).getDate()}</SvgText>}</React.Fragment>)}
      {sleep ? points.map((point, index) => {
        const left = Math.max(20, x(point.start));
        const right = Math.min(326, x(point.end));
        return <Rect key={point.start + index} x={left} y="40" width={Math.max(1, right - left)} height="32" rx="3" fill={c.hue[point.stage as Hue] || color} onPress={() => setSelection(new Date(point.start).toLocaleString() + "–" + new Date(point.end).toLocaleTimeString() + " · " + (point.stage || "sleep") + " · " + duration(point.value))} accessibilityLabel={(point.stage || "sleep") + " " + duration(point.value)} />;
      }) : <>
        <SvgText x="332" y={y(max) + 4} fill={c.muted} fontSize="13">{max}</SvgText>
        <SvgText x="332" y={y(min) + 4} fill={c.muted} fontSize="13">{min}</SvgText>
        <Polyline points={points.filter((point) => point.value != null).map((point) => at(point) + "," + y(point.value!)).join(" ")} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
        {points.map((point, index) => point.value == null ? null : <React.Fragment key={point.start + index}><Circle cx={at(point)} cy={y(point.value)} r="4" fill={color} />
          <Circle cx={at(point)} cy={y(point.value)} r="16" fill="transparent" onPress={() => setSelection(dayName(point.date) + " · " + fmt(point.value) + " " + unit)} accessibilityLabel={point.date + " " + new Date(point.start).toLocaleTimeString() + " " + point.value + " " + unit} /></React.Fragment>)}
      </>}
    </Svg>}
    {!!selection && <Label color={c.accent} bold size={14}>{selection}</Label>}
    {(sleep && span > 1 ? !dailyValues.length : !points.length) && <Label muted>No readings for this date range.</Label>}
    {children}
  </Card>;
}

const stageHue = (name: string): Hue => (name === "asleep" ? "sleep" : (name as Hue));

export function Recovery({ data, date, setDate, recoveryStart, setRecoveryStart }: { recoveryStart?: string; setRecoveryStart: (date?: string) => void; data: Snapshot; date: string; setDate: (value: string) => void }) {
  const c = useContext(Theme);
  const [span, setSpan] = useState(7);
  const customRange = !!recoveryStart;
  const [selectingStart, setSelectingStart] = useState(true);
  const customStart = recoveryStart || date;
  const rangeLength = Math.max(1, Math.round((new Date(date + "T12:00:00").getTime() - new Date(customStart + "T12:00:00").getTime()) / 86400000) + 1);
  const chartSpan = customRange ? rangeLength : span;
  const rangeStart = customRange ? customStart : (() => {
    const start = new Date(date + "T12:00:00");
    start.setDate(start.getDate() - span + 1);
    return localDate(start);
  })();
  const days = data.days.filter((item) => item.date >= rangeStart && item.date <= date);
  const day = data.days.find((d) => d.date === date);
  const stageNames = ["rem", "core", "deep", "asleep", "awake"];
  const stageValues = Object.fromEntries(stageNames.map((name) => {
    if (chartSpan === 1) return [name, day?.stages?.[name] ?? null];
    const values = days.filter((item) => item.sleep != null).map((item) => item.stages?.[name] ?? 0);
    if (!values.some(Boolean)) return [name, null];
    return [name, values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null];
  })) as Record<string, number | null>;
  const stageTotal = Object.values(stageValues).reduce<number>((sum, minutes) => sum + (minutes ?? 0), 0);
  const sleepValues = days.map((item) => item.sleep).filter((value): value is number => value != null);
  const sleepAverage = sleepValues.length ? sleepValues.reduce((sum, value) => sum + value, 0) / sleepValues.length : null;
  return (
    <>
      <Segmented value={customRange ? "custom" : String(span)} options={[["1", "Day"], ["7", "7 days"], ["30", "30 days"], ["custom", "Custom"]]} set={(value) => {
        if (value === "custom") {
          setRecoveryStart(date);
          setSelectingStart(true);
        } else {
          setSpan(Number(value));
          setRecoveryStart(undefined);
        }
      }} />
      {customRange ? <RangeCalendar start={customStart} end={date} selectingStart={selectingStart} onSelect={(selected) => {
        if (selectingStart) {
          setRecoveryStart(selected);
          setDate(selected);
          setSelectingStart(false);
        } else if (selected >= customStart) {
          setDate(selected);
          setSelectingStart(true);
        } else {
          const priorStart = customStart;
          setRecoveryStart(selected);
          setDate(priorStart);
          setSelectingStart(true);
        }
      }} /> : <DatePicker value={date} span={span} set={(selected, picked) => { setDate(selected); if (picked) setSpan(1); }} />}
      {days.length < chartSpan || rangeStart < data.physiologyFrom || date > data.physiologyTo
        ? <Label muted>Loading these dates…</Label>
        : <>
      {chartSpan === 1 && day?.sleep == null && day?.hrv == null && day?.restingHeartRate == null && !data.physiology.some((point) => point.date === date) ? <View style={grid}><Card>
        <Label muted>{date === localDate() ? "No sleep or heart readings for today yet. They appear after your band syncs." : "No sleep or heart readings on this day."}</Label>
        {date === localDate() && <Button secondary title="Show yesterday" action={() => { const day = new Date(); day.setDate(day.getDate() - 1); setDate(localDate(day)); }} />}
      </Card></View> : <View style={grid}>
        <PhysiologyChart data={data} date={date} span={chartSpan} metric="sleep" title="Sleep" unit="">
          {(chartSpan === 1 ? day?.sleep : sleepAverage) != null && stageTotal > 0 && <>
            {chartSpan > 1 && <>
              <Label muted size={13}>Average night</Label>
              <View style={{ flexDirection: "row", gap: 2, height: 14, overflow: "hidden", borderRadius: 7 }}>
                {Object.entries(stageValues).filter(([, minutes]) => minutes != null && minutes > 0).map(([name, minutes]) =>
                  <View key={name} accessibilityLabel={`${name} ${duration(minutes)}`} style={{ flex: minutes || 0, backgroundColor: c.hue[stageHue(name)] }} />)}
              </View>
            </>}
            <View style={{ ...row, flexWrap: "wrap", rowGap: 6, columnGap: 18 }}>
              {Object.entries(stageValues).filter(([, minutes]) => minutes != null).map(([name, minutes]) =>
                <View key={name} style={{ ...row, gap: 6 }}><Dot hue={stageHue(name)} /><Label size={13} muted>{name === "rem" ? "REM" : name === "asleep" ? "Other sleep" : name[0].toUpperCase() + name.slice(1)}</Label><Label size={13} bold>{duration(minutes)}</Label></View>)}
            </View>
          </>}
        </PhysiologyChart>
        <PhysiologyChart data={data} date={date} span={chartSpan} metric="hrv" title="Heart rate variability" unit="ms" meaning="Higher usually means better rested." />
        <PhysiologyChart data={data} date={date} span={chartSpan} metric="restingHeartRate" title="Resting heart rate" unit="bpm" meaning="Lower usually means better rested." />
      </View>}
      <View style={grid}><ZeppCharts data={data} date={date} span={chartSpan} /></View>
      </>}
    </>
  );
}

export function Today({
  data,
  open,
  last,
  syncing,
  date,
  setDate,
  loadPlan,
  morning,
}: {
  data?: Snapshot;
  /** The approved week, on servers that make plans. */
  loadPlan?: () => Promise<Week | null>;
  /** The coach's plan for the day. */
  morning?: React.ReactNode;
  open: (tab: "Recovery" | "Nutrition" | "Training" | "Coach" | "Settings", weigh?: boolean) => void;
  last: string;
  syncing: boolean;
  date: string;
  setDate: (date: string) => void;
}) {
  const c = useContext(Theme);
  const [week, setWeek] = useState<Week | null>(null);
  // Large text leaves no room for a button beside the words.
  const large = useWindowDimensions().fontScale > 1.3;
  const beside = large ? { gap: 12 } : { ...row, justifyContent: "space-between" } as const;
  const words = { flex: large ? undefined : 1, gap: 3 };
  const plans = !!loadPlan;
  // Again when new data comes in: last night's sleep can make today lighter.
  useEffect(() => { if (plans) loadPlan?.().then(setWeek, () => undefined); }, [plans, data?.days]);
  if (!data && syncing) return <Waiting text="Loading your data…" />;
  if (!data) return <View style={grid}><Card title="Connect your private server">
    <Label muted>Set it up in Settings to log meals and workouts and see your trends.</Label>
    <Button title="Open settings" action={() => open("Settings")} />
  </Card></View>;
  const day = data.days.find((d) => d.date === date);
  const workouts = data.workouts.filter((workout) => workout.date === date);
  const title = (text: string) => <Label bold size={17}>{text}</Label>;
  const isToday = date === localDate(), missing = isToday ? "Not synced yet" : "Not recorded";
  const planned = isToday ? week?.days.find((item) => planDate(item) === date) : undefined;
  const types = ((planned?.full ?? planned)?.exercises ?? []).map((move) => move.type ?? "strength");
  const toTrain = planned && types.some((type) => type !== "custom") && !workouts.some((workout) => workout.activityType !== "custom" && types.includes(workout.activityType ?? "strength"));
  const eaten = data.meals.some((meal) => meal.date === date) || !!day?.calories, target = (day?.targets ?? data.goals).calories;
  return (
    <>
      <DatePicker value={date} set={setDate} />
      {!syncing && date === localDate() && awaitingBand(day?.sleep, data.zepp?.ok, new Date().getHours()) && <View style={grid}><Card>
        {title("Waiting for last night’s data")}
        <Label muted>Your band has not synced with Zepp yet. Open Zepp, let it sync, then come back. This page updates by itself.</Label>
        <Button title="Open Zepp" action={() => void openZepp()} />
      </Card></View>}
      {toTrain && <View style={grid}><Card><View style={beside}>
        <View style={words}>{title("Today’s workout")}<Label muted size={14}>{planned.focus}{planned.level === "rest" ? "" : planned.exercises.length === 1 ? " · 1 exercise" : ` · ${planned.exercises.length} exercises`}</Label>{!!planned.level && <Label size={13}>{eased[planned.level]}, for your recovery</Label>}</View>
        <Button title="Open" action={() => open("Training")} />
      </View></Card></View>}
      <View style={grid}><Card>
        {eaten || !isToday ? <>
          <View style={{ ...row, justifyContent: "space-between" }}>{title("Food")}<Link icon="Plus" title="Log food" action={() => open("Nutrition")} /></View>
          {eaten ? <FoodSummary data={data} date={date} /> : <Label muted>Nothing logged on this day.</Label>}
        </> : <View style={beside}>
          <View style={words}>{title("Food")}<Label muted size={14}>Nothing yet{target ? ` · ${fmt(Math.round(target))} kcal to go` : ""}</Label></View>
          <Button secondary={!!toTrain} title="Log a meal" action={() => open("Nutrition")} />
        </View>}
      </Card></View>
      {morning}
      {title("Body")}
      <View style={grid}>
        <Tile title="Steps" value={fmt(day?.steps)} hue="steps" missing={missing} />
        <Tile title="Active" value={fmt(day?.activeCalories)} unit="kcal" hue="energy" missing={missing} />
        <Tile title="Weight" value={fmt(day?.weight)} unit="kg" hue="weight" missing={missing} action={() => open("Nutrition", true)} />
      </View>
      {title("Sleep and recovery")}
      <View style={grid}>
        <Tile title="Sleep" value={duration(day?.sleep)} hue="sleep" missing={missing} action={() => open("Recovery")} />
        <Tile title="Rest HR" value={fmt(day?.restingHeartRate)} unit="bpm" hue="heart" missing={missing} action={() => open("Recovery")} />
        <Tile title="HRV" value={fmt(day?.hrv)} unit="ms" hue="hrv" missing={missing} action={() => open("Recovery")} />
      </View>
      <View style={grid}><Card>
        <View style={{ ...row, justifyContent: "space-between" }}>{title("Workouts")}<Link title={date === localDate() ? "Start one" : "Open training"} action={() => open("Training")} /></View>
        {!workouts.length && <Label muted>None on this day.</Label>}
        {workouts.map((workout, index) => <View key={String(workout.id) + index} style={{ gap: 2, borderTopWidth: index ? 1 : 0, borderColor: c.border, paddingTop: index ? 11 : 0 }}>
          <Label bold>{workout.name}</Label>
          <Label muted size={13}>{workoutLine(workout)}</Label>
        </View>)}
      </Card></View>
      <Button secondary title="Ask the coach about your day" action={() => open("Coach")} />
      {!!last && <Label size={12} muted>Last synced {new Date(last).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</Label>}
    </>
  );
}

/** The coach's numbers, one short line or bar each. */
/** One measurement: the number large, then how it moved over the last seven days. */
function Figure({ item, hue, days }: { item: NonNullable<CoachReply["sections"]>[number]["rows"][number]; hue: Hue; days: number | null }) {
  const c = useContext(Theme);
  const known = (item.trend ?? []).filter((value): value is number => !!value), top = Math.max(0, ...known);
  // Weight moves by fractions of a kilo, so it is a dot on a close scale, not a bar from zero.
  const low = Math.min(...known), dot = item.key === "weight";
  return <View style={{ flexGrow: 1, flexBasis: 120, gap: 6, padding: 12, borderRadius: 16, backgroundColor: c.soft }}>
    <View style={{ ...row, gap: 6 }}><Dot hue={hue} /><Label muted size={12}>{item.label}</Label></View>
    <Label bold size={20}>{item.value}</Label>
    {!!(item.change || item.goal) && <Label muted size={12}>{[item.goal && `of ${item.goal}`, item.change === "same" ? "no change" : item.change].filter(Boolean).join(" · ")}</Label>}
    {days != null && <Label muted size={12}>{days} of 7 days</Label>}
    {top > 0 && <View accessibilityLabel={`${item.label}, last 7 days`} style={{ flexDirection: "row", alignItems: "flex-end", gap: 3, height: 32 }}>
      {item.trend!.map((value, index) => dot && value ? <View key={index} style={{ flex: 1, alignItems: "center" }}><View style={{ width: 8, height: 8, borderRadius: 4, marginBottom: (24 * (value - low)) / Math.max(2, top - low), backgroundColor: c.hue[hue] }} /></View> : <View key={index} style={{ flex: 1, borderRadius: 2, height: value ? Math.max(3, (value / top) * 32) : 2, backgroundColor: value ? c.hue[hue] : c.border }} />)}
    </View>}
    {item.share != null && <View style={{ height: 5, borderRadius: 3, backgroundColor: c.panel }}><View style={{ height: 5, borderRadius: 3, backgroundColor: c.hue[hue], width: `${Math.min(100, item.share * 100)}%` }} /></View>}
  </View>;
}
export function CoachReview({ reply }: { reply: CoachReply }) {
  const c = useContext(Theme);
  if (!reply.sections) return <Label>{reply.text}</Label>;
  const hueOf = (key: string): Hue => key === "steps" ? "steps" : key === "activeCalories" ? "energy" : hues[key as HistoryKey] ?? "energy";
  return <>
    {!!reply.advice && <Label>{reply.advice}</Label>}
    {!!reply.caption && <Label muted size={12}>{reply.caption}</Label>}
    {reply.sections.map((section) => <View key={section.title} style={{ gap: 12, borderTopWidth: 1, borderColor: c.border, paddingTop: 14 }}>
      <View style={{ ...row, justifyContent: "space-between" }}>
        <Label bold>{section.title}</Label>
        {reply.weekly && section.days > 0 && <Label muted size={12}>{section.days} of 7 days</Label>}
      </View>
      {!!section.rows.length && <View style={grid}>
        {section.rows.map((item) => <Figure key={item.key} item={item} hue={hueOf(item.key)} days={reply.weekly && item.days !== section.days ? item.days : null} />)}
      </View>}
      {!!section.note && <Label muted size={12}>{section.note}</Label>}
    </View>)}
  </>;
}
