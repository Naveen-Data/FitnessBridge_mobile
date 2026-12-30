import React, { useContext, useState } from "react";
import { Linking, Platform, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from "react-native-svg";
import { CoachReply, PhysiologyPoint, Snapshot, localDate, Macros, Workout } from "./data";
import { awaitingBand } from "./metrics";
import { Bar, Button, Card, dayName, Dot, duration, fmt, grid, Hue, Label, Link, row, Segmented, Theme, Tile, Tap } from "./ui";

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
export function DatePicker({ value, set, minDate, maxDate, calendarOnly = false }: { value: string; set: (value: string) => void; minDate?: string; maxDate?: string; calendarOnly?: boolean }) {
  const today = localDate();
  const [open, setOpen] = useState(false);
  const shift = (amount: number) => {
    const date = new Date(value + "T12:00:00");
    date.setDate(date.getDate() + amount);
    const shifted = localDate(date);
    set(minDate && shifted < minDate ? minDate : maxDate && shifted > maxDate ? maxDate : shifted);
  };
  return <View style={{ gap: 8 }}><View style={calendarOnly ? { ...row, justifyContent: "flex-start" } : { flexDirection: "row", alignItems: "center", gap: 6, width: "100%" }}>
    {calendarOnly ? <Tap accessibilityRole="button" accessibilityLabel="Choose date from calendar" onPress={() => setOpen(!open)}><Label bold>{dayName(value)} ▾</Label></Tap> : <>
    <Tap accessibilityRole="button" accessibilityLabel="Previous day" onPress={() => shift(-1)} style={{ width: 48, minHeight: 44, alignItems: "center", justifyContent: "center" }}><Label bold size={26}>‹</Label></Tap>
    <Tap accessibilityRole="button" accessibilityLabel="Choose date from calendar" onPress={() => setOpen(!open)} style={{ flex: 1, minWidth: 0, alignItems: "center" }}><Label bold>{dayName(value)} ▾</Label></Tap>
    {value < today ? <Tap accessibilityRole="button" accessibilityLabel="Next day" onPress={() => shift(1)} style={{ width: 48, minHeight: 44, alignItems: "center", justifyContent: "center" }}><Label bold size={26}>›</Label></Tap> : <View style={{ width: 48 }} />}
    </>}
  </View>{open && <DateTimePicker value={new Date(`${value}T12:00:00`)} mode="date" display={Platform.OS === "ios" ? "inline" : "calendar"} minimumDate={minDate ? new Date(`${minDate}T00:00:00`) : undefined} maximumDate={new Date(`${maxDate && maxDate < today ? maxDate : today}T23:59:59`)} onChange={(event, selected) => { if (event.type === "dismissed") { setOpen(false); return; } if (selected) { const y = selected.getFullYear(); const m = String(selected.getMonth() + 1).padStart(2, "0"); const d = String(selected.getDate()).padStart(2, "0"); const picked = `${y}-${m}-${d}`; set(minDate && picked < minDate ? minDate : maxDate && picked > maxDate ? maxDate : picked); } setOpen(false); }} />}</View>;
}
export function History({
  days,
  field,
  title,
  unit,
  selectedDate,
}: Pick<Snapshot, "days"> & {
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
  const barScale = selectedDate && days.length === 1
    ? Math.max(max, oneDayScale[field])
    : max;
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const selected = days.find((item) => item.date === selectedDate) ?? days[days.length - 1];
  return (
    <Card title={title}>
      {!values.length ? (
        <Label muted>No readings in this period.</Label>
      ) : (
        <>
          <Label size={24} bold>
            {days.length > 1
              ? field === "sleep" ? duration(avg) : fmt(avg) + " " + unit
              : field === "sleep" ? duration(selected?.sleep) : fmt(selected?.[field]) + " " + unit}{" "}
            <Label muted size={13}>
              {days.length > 1 ? `average · ${values.length} days` : selected ? dayName(selected.date) : ""}
            </Label>
          </Label>
          {!!selection && <Label color={c.accent} bold>{selection}</Label>}
          <View style={{ ...row, gap: 4, height: 88, alignItems: "flex-end", justifyContent: selectedDate && days.length === 1 ? "center" : "flex-start" }}>
            {days.map((day) => {
              const n = day[field];
              // Weight moves by fractions of a kilo, so it is a dot on a close scale, not a bar from zero.
              const spot = field === "weight" && n != null ? 8 + (64 * (n - low)) / Math.max(2, max - low) : null;
              return (
                <Tap
                  key={day.date}
                  accessible
                  accessibilityLabel={day.date + " " + fmt(n) + " " + unit}
                  accessibilityRole="button"
                  onPress={() => setSelection(dayName(day.date) + " · " + (field === "sleep" ? duration(n) : fmt(n) + " " + unit))}
                  style={{
                    flex: selectedDate && days.length === 1 ? undefined : 1,
                    width: selectedDate && days.length === 1 ? 48 : undefined,
                    justifyContent: "flex-end",
                    backgroundColor: spot != null ? "transparent" : n == null ? c.border : c.hue[hues[field]],
                    opacity: n != null && selectedDate && day.date !== selectedDate ? 0.45 : 1,
                    borderRadius: 4,
                    height: spot != null ? 86 : n == null ? 2 : Math.max(4, (86 * n) / barScale),
                  }}
                >{spot != null && <View style={{ position: "absolute", bottom: spot - 5, alignSelf: "center", width: 10, height: 10, borderRadius: 5, backgroundColor: c.hue.weight }} />}</Tap>
              );
            })}
          </View>
          <View style={{ ...row, justifyContent: selectedDate && days.length === 1 ? "center" : "space-between" }}>
            <Label muted size={12}>{shortDate(days[0].date)}</Label>
            {days.length > 1 && <Label muted size={12}>{shortDate(days[days.length - 1].date)}</Label>}
          </View>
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
      <Tap accessibilityRole="button" accessibilityLabel="Previous month" hitSlop={12} style={{ paddingHorizontal: 14, paddingVertical: 6 }} onPress={() => moveMonth(-1)}><Label size={22} bold>‹</Label></Tap>
      <Label bold>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</Label>
      <Tap accessibilityRole="button" accessibilityLabel="Next month" hitSlop={12} style={{ paddingHorizontal: 14, paddingVertical: 6 }} disabled={monthStart >= today.slice(0, 7) + "-01"} onPress={() => moveMonth(1)}><Label size={22} bold muted={monthStart >= today.slice(0, 7) + "-01"}>›</Label></Tap>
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
        return <Tap key={value} accessibilityRole="button" accessibilityLabel={value} accessibilityState={{ selected: endpoint, disabled }} disabled={disabled} onPress={() => onSelect(value)} style={{ width: "14.28%", height: 42, alignItems: "center", justifyContent: "center", backgroundColor: inRange(value) ? c.fill : "transparent", opacity: disabled ? 0.35 : 1 }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: endpoint ? c.accent : "transparent" }}><Label size={14} bold={endpoint} color={endpoint ? c.onAccent : c.ink}>{day}</Label></View>
        </Tap>;
      })}
    </View>
  </Card></View>;
}

const loadNames = { atl: "Fatigue", ctl: "Fitness", tsb: "Form" };
function ZeppCharts({ data, date, span }: { data: Snapshot; date: string; span: number }) {
  const c = useContext(Theme);
  const [selectionState, setSelectionState] = useState({ key: "", value: "" });
  const selectionKey = `${date}:${span}`;
  const selection = selectionState.key === selectionKey ? selectionState.value : "";
  const setSelection = (value: string) => setSelectionState({ key: selectionKey, value });
  const startDate = new Date(date + "T12:00:00");
  startDate.setDate(startDate.getDate() - span + 1);
  const startKey = startDate.getFullYear() + "-" + String(startDate.getMonth() + 1).padStart(2, "0") + "-" + String(startDate.getDate()).padStart(2, "0");
  const stressDays = data.zeppCharts.filter((item) => item.kind === "zepp_stress" && item.date >= startKey && item.date <= date);
  const stress = stressDays.find((item) => item.date === date);
  const stressAvg = stressDays.length ? stressDays.reduce((sum, item) => sum + (item.avg_stress || 0), 0) / stressDays.length : null;
  const loads = data.zeppCharts.filter((item) => item.kind === "zepp_training_load" && item.date >= startKey && item.date <= date);
  const week = [...loads].reverse().find((item) => item.weekly_load != null);
  const stressColors = (value: number) => value <= 25 ? "#67d6a0" : value <= 50 ? "#65a9ee" : value <= 75 ? "#f1b456" : "#ef6e72";
  const metric = (field: "atl" | "ctl" | "tsb", color: string) => {
    const values = loads.map((item) => item[field]).filter((value): value is number => value != null);
    const maximum = Math.max(1, ...values.map(Math.abs));
    const average = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    return <View style={{ flex: 1, minWidth: 85, gap: 8 }}>
      <Label muted size={13} bold>{loadNames[field]}</Label>
      <Label size={20} bold>{fmt(span === 1 ? loads.find((item) => item.date === date)?.[field] : average)}</Label>
      {span > 1 && <View style={{ ...row, gap: 2, height: 58, alignItems: "flex-end" }}>{loads.map((item) => {
        const value = item[field];
        return <Tap key={item.date} accessibilityRole="button" accessibilityLabel={item.date + " " + field + " " + fmt(value)} onPress={() => setSelection(dayName(item.date) + " · " + loadNames[field] + " " + fmt(value))} style={{ flex: 1, justifyContent: "flex-end", height: 58 }}><View style={{ height: value == null ? 2 : Math.max(3, 54 * Math.abs(value) / maximum), backgroundColor: value == null ? c.border : color, borderRadius: 3, opacity: item.date === date ? 1 : 0.55 }} /></Tap>;
      })}</View>}
    </View>;
  };
  return <>
    <Card title="Stress">
      {stressDays.length ? <>
        <Label size={24} bold>{fmt(span === 1 ? stress?.avg_stress : stressAvg)} <Label size={13} muted>average{span === 1 && stress ? ` · ${fmt(stress.min_stress)} to ${fmt(stress.max_stress)}` : ""}</Label></Label>
        {!!selection && <Label color={c.accent} bold>{selection}</Label>}
        {span === 1 && stress?.readings?.length ? <View style={{ ...row, gap: 1, height: 86, alignItems: "flex-end" }}>{stress.readings.map((point, index) => <Tap key={point.time + "-" + index} accessibilityRole="button" accessibilityLabel={new Date(point.time).toLocaleTimeString() + " stress " + point.value} onPress={() => setSelection(new Date(point.time).toLocaleTimeString() + " · stress " + point.value)} style={{ flex: 1, justifyContent: "flex-end", height: 86 }}><View style={{ height: Math.max(3, point.value * 0.84), backgroundColor: stressColors(point.value), borderRadius: 2 }} /></Tap>)}</View> : <View style={{ ...row, gap: 4, height: 86, alignItems: "flex-end" }}>{stressDays.map((item) => <Tap key={item.date} accessibilityRole="button" accessibilityLabel={item.date + " average stress " + fmt(item.avg_stress)} onPress={() => setSelection(dayName(item.date) + " · average stress " + fmt(item.avg_stress))} style={{ flex: 1, justifyContent: "flex-end", height: 86 }}><View style={{ height: Math.max(3, (item.avg_stress || 0) * 0.84), backgroundColor: stressColors(item.avg_stress || 0), borderRadius: 4 }} /></Tap>)}</View>}
        <View style={row}>{[["Relaxed", "#67d6a0"], ["Normal", "#65a9ee"], ["Medium", "#f1b456"], ["High", "#ef6e72"]].map(([label, color]) => <View key={label} style={row}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /><Label size={11} muted>{label}</Label></View>)}</View>
      </> : <Label muted>No stress readings for these dates.</Label>}
    </Card>
    <Card title="Training load">
      {loads.length ? <>{week?.weekly_load != null && <Label size={24} bold>{fmt(week.weekly_load)} <Label size={13} muted>over 7 days · best between {fmt(week.optimal_min)} and {fmt(week.optimal_max)}</Label></Label>}<View style={{ ...row, alignItems: "flex-start" }}>{metric("atl", c.hue.heart)}{metric("ctl", c.hue.training)}{metric("tsb", c.hue.awake)}</View></> : <Label muted>No training load for these dates.</Label>}
    </Card>
  </>;
}

function PhysiologyChart({ data, date, span, metric, title, unit, children }: React.PropsWithChildren<{
  data: Snapshot;
  date: string;
  span: number;
  metric: PhysiologyPoint["metric"];
  title: string;
  unit: string;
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
  const height = 124;
  const values = points.map((point) => point.value).filter((value): value is number => value != null);
  // Heart readings move by a few beats, so the scale follows them. Sleep bars start at zero.
  const min = sleep ? 0 : Math.floor((Math.min(...values) - 5) / 5) * 5;
  const max = sleep ? 720 : Math.ceil((Math.max(...values) + 5) / 5) * 5;
  const y = (value: number) => 12 + 86 * (1 - Math.max(0, Math.min(1, (value - min) / (max - min || 1))));
  const sleepTotals = new Map<string, number>();
  if (sleep && span > 1) for (const day of data.days) {
    if (day.date >= startKey && day.date <= date && day.sleep != null) sleepTotals.set(day.date, day.sleep);
  }
  const plottedTimes = sleep && span > 1
    ? [...sleepTotals.keys()].map((key) => new Date(key + "T12:00:00").getTime())
    : points.flatMap((point) => [new Date(point.start).getTime(), new Date(point.end).getTime()]);
  const overnight = sleep && span === 1;
  const windowStart = new Date(startKey + "T00:00:00").setHours(overnight ? -6 : 0);
  const windowEnd = new Date(date + "T00:00:00").setHours(overnight ? 18 : 24);
  const padding = span === 1 ? 30 * 60000 : 12 * 3600000;
  const domainStart = Math.max(windowStart, plottedTimes.length ? Math.min(...plottedTimes) - padding : windowStart);
  const domainEnd = Math.min(windowEnd, plottedTimes.length ? Math.max(...plottedTimes) + padding : windowEnd);
  const x = (timestamp: string | number) => 20 + ((new Date(timestamp).getTime() - domainStart) / Math.max(60000, domainEnd - domainStart)) * 320;
  return <Card title={title}>
    <Label size={23} bold>{sleep ? duration(span === 1 ? selectedDay?.sleep : periodAverage) : fmt(span === 1 ? selectedDay?.[metric] : periodAverage)} <Label size={13} muted>{sleep ? "" : unit + " "}{span > 1 ? "average" : ""}</Label></Label>
    {!!selection && <Label color={c.accent} bold>{selection}</Label>}
    {!sleep && points.length < 2 ? null : sleep && span > 1 ? <Svg width="100%" height={height} viewBox="0 0 360 124">
      <Line x1="20" y1="102" x2="340" y2="102" stroke={c.border} />
      {[0, 1, 2, 3, 4].map((index) => {
        const position = 20 + index * 80;
        const timestamp = domainStart + (index / 4) * (domainEnd - domainStart);
        const label = shortDate(localDate(new Date(Math.min(timestamp, new Date(date + "T12:00:00").getTime()))));
        return <React.Fragment key={label + index}><Line x1={position} y1="8" x2={position} y2="102" stroke={c.border} strokeDasharray="2 4" /><SvgText x={position} y="120" fill={c.muted} fontSize="9" textAnchor="middle">{label}</SvgText></React.Fragment>;
      })}
      {[...sleepTotals].map(([key, total]) => {
        const width = Math.min(26, 240 / span);
        return <Rect key={key} x={Math.min(340 - width, Math.max(20, x(new Date(key + "T12:00:00").getTime()) - width / 2))} y={y(total)} width={width} height={102 - y(total)} rx="3" fill={color} onPress={() => setSelection(dayName(key) + " · " + duration(total) + " asleep")} accessibilityLabel={key + " " + duration(total)} />;
      })}
    </Svg> : <Svg width="100%" height={height} viewBox="0 0 360 124">
      <Line x1="20" y1="102" x2="340" y2="102" stroke={c.border} />
      {[0, 1, 2, 3, 4].map((index) => {
        const position = 20 + index * 80;
        const timestamp = domainStart + (index / 4) * (domainEnd - domainStart);
        const label = span === 1
          ? new Date(timestamp).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false })
          : shortDate(localDate(new Date(Math.min(timestamp, new Date(date + "T12:00:00").getTime()))));
        return <React.Fragment key={label + "-" + index}><Line x1={position} y1="8" x2={position} y2="102" stroke={c.border} strokeDasharray="2 4" /><SvgText x={position} y="120" fill={c.muted} fontSize="9" textAnchor="middle">{label}</SvgText></React.Fragment>;
      })}
      {sleep ? points.map((point, index) => {
        const left = Math.max(20, x(point.start));
        const right = Math.min(340, x(point.end));
        return <Rect key={point.start + index} x={left} y="40" width={Math.max(1, right - left)} height="32" rx="3" fill={c.hue[point.stage as Hue] || color} onPress={() => setSelection(new Date(point.start).toLocaleString() + "–" + new Date(point.end).toLocaleTimeString() + " · " + (point.stage || "sleep") + " · " + duration(point.value))} accessibilityLabel={(point.stage || "sleep") + " " + duration(point.value)} />;
      }) : <>
        <SvgText x="342" y={y(max) + 4} fill={c.muted} fontSize="9">{max}</SvgText>
        <SvgText x="342" y={y(min) + 4} fill={c.muted} fontSize="9">{min}</SvgText>
        <Polyline points={points.filter((point) => point.value != null).map((point) => x(point.start) + "," + y(point.value!)).join(" ")} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
        {points.map((point, index) => point.value == null ? null : <Circle key={point.start + index} cx={x(point.start)} cy={y(point.value)} r="4" fill={color} onPress={() => setSelection(dayName(point.date) + " · " + fmt(point.value) + " " + unit)} accessibilityLabel={point.date + " " + new Date(point.start).toLocaleTimeString() + " " + point.value + " " + unit} />)}
      </>}
    </Svg>}
    {(sleep && span > 1 ? !sleepTotals.size : !points.length) && <Label muted>No readings for this date range.</Label>}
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
      }} /> : <DatePicker value={date} set={(selected) => { setDate(selected); setSpan(1); }} />}
      {days.length < chartSpan || rangeStart < data.physiologyFrom || date > data.physiologyTo
        ? <Label muted>Loading these dates…</Label>
        : <>
      <View style={grid}>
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
        <PhysiologyChart data={data} date={date} span={chartSpan} metric="hrv" title="Heart rate variability" unit="ms" />
        <PhysiologyChart data={data} date={date} span={chartSpan} metric="restingHeartRate" title="Resting heart rate" unit="bpm" />
      </View>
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
}: {
  data?: Snapshot;
  open: (tab: "Recovery" | "Nutrition" | "Training" | "Coach" | "Settings") => void;
  last: string;
  syncing: boolean;
  date: string;
  setDate: (date: string) => void;
}) {
  const c = useContext(Theme);
  if (!data) return <View style={grid}><Card title="Connect your private server">
    <Label muted>Set it up in Settings to log meals and workouts and see your trends.</Label>
    <Button title="Open settings" action={() => open("Settings")} />
  </Card></View>;
  const day = data.days.find((d) => d.date === date);
  const workouts = data.workouts.filter((workout) => workout.date === date);
  const title = (text: string) => <Label bold size={17}>{text}</Label>;
  return (
    <>
      <DatePicker value={date} set={setDate} />
      {!syncing && date === localDate() && awaitingBand(day?.sleep, data.zepp?.ok, new Date().getHours()) && <View style={grid}><Card>
        {title("Waiting for last night’s data")}
        <Label muted>Your band has not synced with Zepp yet. Open Zepp, let it sync, then come back. This page updates by itself.</Label>
        <Button title="Open Zepp" action={() => void openZepp()} />
      </Card></View>}
      <View style={grid}><Card>
        <View style={{ ...row, justifyContent: "space-between" }}>{title("Food")}<Link icon="Plus" title="Log food" action={() => open("Nutrition")} /></View>
        <FoodSummary data={data} date={date} />
      </Card></View>
      {title("Body")}
      <View style={grid}>
        <Tile title="Steps" value={fmt(day?.steps)} hue="steps" />
        <Tile title="Active" value={fmt(day?.activeCalories)} unit="kcal" hue="energy" />
        <Tile title="Weight" value={fmt(day?.weight)} unit="kg" hue="weight" />
      </View>
      {title("Sleep and recovery")}
      <View style={grid}>
        <Tile title="Sleep" value={duration(day?.sleep)} hue="sleep" action={() => open("Recovery")} />
        <Tile title="Rest HR" value={fmt(day?.restingHeartRate)} unit="bpm" hue="heart" action={() => open("Recovery")} />
        <Tile title="HRV" value={fmt(day?.hrv)} unit="ms" hue="hrv" action={() => open("Recovery")} />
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
  const top = Math.max(0, ...(item.trend ?? []).map((value) => value ?? 0));
  return <View style={{ flexGrow: 1, flexBasis: 120, gap: 6, padding: 12, borderRadius: 16, backgroundColor: c.soft }}>
    <View style={{ ...row, gap: 6 }}><Dot hue={hue} /><Label muted size={12}>{item.label}</Label></View>
    <Label bold size={20}>{item.value}</Label>
    {!!(item.change || item.goal) && <Label muted size={12}>{[item.goal && `of ${item.goal}`, item.change === "same" ? "no change" : item.change].filter(Boolean).join(" · ")}</Label>}
    {days != null && <Label muted size={12}>{days} of 7 days</Label>}
    {top > 0 && <View accessibilityLabel={`${item.label}, last 7 days`} style={{ flexDirection: "row", alignItems: "flex-end", gap: 3, height: 32 }}>
      {item.trend!.map((value, index) => <View key={index} style={{ flex: 1, borderRadius: 2, height: value ? Math.max(3, (value / top) * 32) : 2, backgroundColor: value ? c.hue[hue] : c.border }} />)}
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
      <View style={grid}>
        {section.rows.map((item) => <Figure key={item.key} item={item} hue={hueOf(item.key)} days={reply.weekly && item.days !== section.days ? item.days : null} />)}
      </View>
      {!!section.note && <Label muted size={12}>{section.note}</Label>}
    </View>)}
  </>;
}
