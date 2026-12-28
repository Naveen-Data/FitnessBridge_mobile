import React, { useContext, useState } from "react";
import { microLabel } from "./foods";
import { Platform, Pressable, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import Svg, { Circle, Line, Rect, Text as SvgText } from "react-native-svg";
import { PhysiologyPoint, Snapshot, localDate, Macros } from "./data";
import {
  Button,
  Card,
  duration,
  fmt,
  grid,
  Icon,
  Label,
  mint,
  row,
  Theme,
} from "./ui";

const names = {
  calories: "Calories",
  protein: "Protein",
  carbs: "Carbs",
  fat: "Fat",
};
export const macros = Object.keys(names) as (keyof Macros)[];
export const macroLabel = (key: keyof Macros) =>
  names[key] + (key === "calories" ? " (kcal)" : " (g)");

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
    {calendarOnly ? <Pressable accessibilityRole="button" accessibilityLabel="Choose date from calendar" onPress={() => setOpen(!open)}><Label bold>{value} ▾</Label></Pressable> : <>
    <Pressable accessibilityRole="button" accessibilityLabel="Previous day" onPress={() => shift(-1)} style={{ width: 48, minHeight: 44, alignItems: "center", justifyContent: "center" }}><Label bold size={26}>‹</Label></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Choose date from calendar" onPress={() => setOpen(!open)} style={{ flex: 1, minWidth: 0, alignItems: "center" }}><Label bold>{value} ▾</Label></Pressable>
    {value < today ? <Pressable accessibilityRole="button" accessibilityLabel="Next day" onPress={() => shift(1)} style={{ width: 48, minHeight: 44, alignItems: "center", justifyContent: "center" }}><Label bold size={26}>›</Label></Pressable> : <Label muted>Today</Label>}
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
  const max = Math.max(...values, 1);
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
              {days.length > 1 ? `average · ${values.length} days` : selected?.date ?? ""}
            </Label>
          </Label>
          {!!selection && <Label color={c.accent} bold>{selection}</Label>}
          <View style={{ ...row, gap: 4, height: 88, alignItems: "flex-end", justifyContent: selectedDate && days.length === 1 ? "center" : "flex-start" }}>
            {days.map((day) => {
              const n = day[field];
              return (
                <Pressable
                  key={day.date}
                  accessible
                  accessibilityLabel={day.date + " " + fmt(n) + " " + unit}
                  accessibilityRole="button"
                  onPress={() => setSelection(day.date + " · " + (field === "sleep" ? duration(n) : fmt(n) + " " + unit))}
                  style={{
                    flex: selectedDate && days.length === 1 ? undefined : 1,
                    width: selectedDate && days.length === 1 ? 48 : undefined,
                    justifyContent: "flex-end",
                    backgroundColor: n == null ? c.border : selectedDate && day.date !== selectedDate ? c.fill : c.accent,
                    borderRadius: 6,
                    height: n == null ? 2 : Math.max(4, (86 * n) / barScale),
                  }}
                />
              );
            })}
          </View>
          <View style={{ ...row, justifyContent: selectedDate && days.length === 1 ? "center" : "space-between" }}>
            <Label muted size={12}>{days[0].date.slice(5)}</Label>
            {days.length > 1 && <Label muted size={12}>{days[days.length - 1].date.slice(5)}</Label>}
          </View>
        </>
      )}
    </Card>
  );
}

export function Progress({ data, date = localDate() }: { data: Snapshot; date?: string }) {
  const c = useContext(Theme);
  const day = data.days.find((d) => d.date === date);
  const unknown = data.meals.filter((meal) => meal.date === date && meal.calories == null).length;
  return (
    <Card title="Daily intake">
      {macros.map((key) => {
        const value = day?.[key],
          target = data.goals[key];
        return (
          <View key={key} style={{ gap: 8 }}>
            <View style={{ ...row, justifyContent: "space-between" }}>
              <Label>{names[key]}</Label>
              <Label bold>
                {fmt(value)} / {fmt(target)} {key === "calories" ? "kcal" : "g"}
              </Label>
            </View>
            <View
              style={{ height: 7, backgroundColor: c.border, borderRadius: 5 }}
            >
              {target && value != null ? (
                <View
                  style={{
                    height: 7,
                    width: (Math.min(100, (100 * value) / target) +
                      "%") as `${number}%`,
                    backgroundColor: c.accent,
                    borderRadius: 5,
                  }}
                />
              ) : null}
            </View>
          </View>
        );
      })}
      <Label muted>Fiber {fmt(day?.fiber)} g</Label>
      {unknown > 0 && <Label muted>{unknown === 1 ? "1 meal has" : unknown + " meals have"} no calories, so these totals are low.</Label>}
      {!!day?.micronutrients && Object.keys(day.micronutrients).length > 0 && <Label muted>{Object.entries(day.micronutrients).map(([key, value]) => microLabel(key, fmt(value))).join(" · ")}</Label>}
      <Label muted>
        Weight {fmt(day?.weight)} / {fmt(data.goals.targetWeight)} kg
      </Label>
    </Card>
  );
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
  return <Card>
    <View style={{ ...row, justifyContent: "space-between" }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => moveMonth(-1)}><Label size={22} bold>‹</Label></Pressable>
      <Label bold>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</Label>
      <Pressable accessibilityRole="button" accessibilityLabel="Next month" disabled={monthStart >= today.slice(0, 7) + "-01"} onPress={() => moveMonth(1)}><Label size={22} bold muted={monthStart >= today.slice(0, 7) + "-01"}>›</Label></Pressable>
    </View>
    <Label muted>{selectingStart ? "Select start date" : "Select end date (up to 730 days)"} · {start} – {end}</Label>
    <View style={{ flexDirection: "row", justifyContent: "space-around" }}>{["S", "M", "T", "W", "T", "F", "S"].map((day, index) => <View key={day + index} style={{ width: "14.28%", alignItems: "center", paddingVertical: 6 }}><Label size={12} muted>{day}</Label></View>)}</View>
    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
      {Array.from({ length: firstWeekday }, (_, index) => <View key={"blank-" + index} style={{ width: "14.28%", height: 42 }} />)}
      {Array.from({ length: daysInMonth }, (_, index) => {
        const day = index + 1;
        const value = year + "-" + String(monthIndex + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
        const endpoint = value === start || value === end;
        const disabled = value > today || (!selectingStart && Math.abs(Date.parse(value) - Date.parse(start)) > 729 * 86400000);
        return <Pressable key={value} accessibilityRole="button" accessibilityLabel={value} accessibilityState={{ selected: endpoint, disabled }} disabled={disabled} onPress={() => onSelect(value)} style={{ width: "14.28%", height: 42, alignItems: "center", justifyContent: "center", backgroundColor: inRange(value) ? c.fill : "transparent", opacity: disabled ? 0.35 : 1 }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: endpoint ? c.accent : "transparent" }}><Label size={14} bold={endpoint} color={endpoint ? c.panel : c.ink}>{day}</Label></View>
        </Pressable>;
      })}
    </View>
  </Card>;
}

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
      <Label muted size={13} bold>{field.toUpperCase()}</Label>
      <Label size={20} bold>{fmt(span === 1 ? loads.find((item) => item.date === date)?.[field] : average)}</Label>
      <View style={{ ...row, gap: 2, height: 58, alignItems: "flex-end" }}>{loads.map((item) => {
        const value = item[field];
        return <Pressable key={item.date} accessibilityRole="button" accessibilityLabel={item.date + " " + field + " " + fmt(value)} onPress={() => setSelection(item.date + " · " + field.toUpperCase() + " " + fmt(value))} style={{ flex: 1, justifyContent: "flex-end", height: 58 }}><View style={{ height: value == null ? 2 : Math.max(3, 54 * Math.abs(value) / maximum), backgroundColor: value == null ? c.border : color, borderRadius: 3, opacity: item.date === date ? 1 : 0.55 }} /></Pressable>;
      })}</View>
    </View>;
  };
  return <>
    <Card title={span === 1 ? `Zepp stress · ${date}` : `Zepp stress · ${span} days`}>
      {stressDays.length ? <>
        <Label>{span === 1 ? "Average " + fmt(stress?.avg_stress) + " · range " + fmt(stress?.min_stress) + "–" + fmt(stress?.max_stress) : "Average " + fmt(stressAvg) + " across " + stressDays.length + " days"}</Label>
        {!!selection && <Label color={c.accent} bold>{selection}</Label>}
        {span === 1 && stress?.readings?.length ? <View style={{ ...row, gap: 1, height: 86, alignItems: "flex-end" }}>{stress.readings.map((point, index) => <Pressable key={point.time + "-" + index} accessibilityRole="button" accessibilityLabel={new Date(point.time).toLocaleTimeString() + " stress " + point.value} onPress={() => setSelection(new Date(point.time).toLocaleTimeString() + " · stress " + point.value)} style={{ flex: 1, justifyContent: "flex-end", height: 86 }}><View style={{ height: Math.max(3, point.value * 0.84), backgroundColor: stressColors(point.value), borderRadius: 2 }} /></Pressable>)}</View> : <View style={{ ...row, gap: 4, height: 86, alignItems: "flex-end" }}>{stressDays.map((item) => <Pressable key={item.date} accessibilityRole="button" accessibilityLabel={item.date + " average stress " + fmt(item.avg_stress)} onPress={() => setSelection(item.date + " · average stress " + fmt(item.avg_stress))} style={{ flex: 1, justifyContent: "flex-end", height: 86 }}><View style={{ height: Math.max(3, (item.avg_stress || 0) * 0.84), backgroundColor: stressColors(item.avg_stress || 0), borderRadius: 4 }} /></Pressable>)}</View>}
        <View style={row}>{[["Relaxed", "#67d6a0"], ["Normal", "#65a9ee"], ["Medium", "#f1b456"], ["High", "#ef6e72"]].map(([label, color]) => <View key={label} style={row}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /><Label size={11} muted>{label}</Label></View>)}</View>
      </> : <Label muted>No Zepp stress readings for this date range. Sync or backfill the range.</Label>}
    </Card>
    <Card title={`Training load · ${span} day${span === 1 ? "" : "s"}`}>
      {loads.length ? <>{week?.weekly_load != null && <Label>7-day load {fmt(week.weekly_load)} · optimal {fmt(week.optimal_min)}–{fmt(week.optimal_max)}</Label>}<View style={{ ...row, alignItems: "flex-start" }}>{metric("atl", "#ef777c")}{metric("ctl", "#64b9e8")}{metric("tsb", "#9b85e9")}</View></> : <Label muted>No Zepp training-load data. Run the chart backfill for this date range.</Label>}
    </Card>
  </>;
}

function PhysiologyChart({ data, date, span, metric, title, unit }: {
  data: Snapshot;
  date: string;
  span: number;
  metric: PhysiologyPoint["metric"];
  title: string;
  unit: string;
}) {
  const c = useContext(Theme);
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
  const stageColor: Record<string, string> = { deep: "#6158d9", core: "#5a9deb", rem: "#ba79e4", awake: "#e89a58", asleep: "#74b8d8" };
  const values = points.map((point) => point.value).filter((value): value is number => value != null);
  const min = metric === "hrv" ? 0 : metric === "restingHeartRate" ? 35 : 0;
  const max = metric === "hrv" ? Math.max(150, ...values) : metric === "restingHeartRate" ? Math.max(120, ...values) : 720;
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
    <Label muted size={13}>{overnight ? "From 6 pm the previous day" : span === 1 ? "Samples across the day" : "Daily samples · ending " + date} · {unit} · Tap a mark for details</Label>
    <Label size={23} bold>{sleep ? duration(span === 1 ? selectedDay?.sleep : periodAverage) : fmt(span === 1 ? selectedDay?.[metric] : periodAverage)} <Label size={13} muted>{span > 1 ? "average" : sleep ? "sleep" : unit}</Label></Label>
    {!!selection && <Label color={c.accent} bold>{selection}</Label>}
    {sleep && span > 1 ? <Svg width="100%" height={height} viewBox="0 0 360 124">
      <Line x1="20" y1="102" x2="340" y2="102" stroke={c.border} />
      {[0, 1, 2, 3, 4].map((index) => {
        const position = 20 + index * 80;
        const timestamp = domainStart + (index / 4) * (domainEnd - domainStart);
        const label = new Date(timestamp).toLocaleDateString(undefined, { month: "2-digit", day: "2-digit" });
        return <React.Fragment key={label + index}><Line x1={position} y1="8" x2={position} y2="102" stroke={c.border} strokeDasharray="2 4" /><SvgText x={position} y="120" fill={c.muted} fontSize="9" textAnchor="middle">{label}</SvgText></React.Fragment>;
      })}
      {[...sleepTotals].map(([key, total]) => {
        return <Circle key={key} cx={x(new Date(key + "T12:00:00").getTime())} cy={y(total)} r="5" fill={c.accent} onPress={() => setSelection(key + " · " + duration(total) + " asleep")} accessibilityLabel={key + " " + duration(total)} />;
      })}
    </Svg> : <Svg width="100%" height={height} viewBox="0 0 360 124">
      <Line x1="20" y1="102" x2="340" y2="102" stroke={c.border} />
      {[0, 1, 2, 3, 4].map((index) => {
        const position = 20 + index * 80;
        const timestamp = domainStart + (index / 4) * (domainEnd - domainStart);
        const label = span === 1
          ? new Date(timestamp).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false })
          : new Date(timestamp).toLocaleDateString(undefined, { month: "2-digit", day: "2-digit" });
        return <React.Fragment key={label + "-" + index}><Line x1={position} y1="8" x2={position} y2="102" stroke={c.border} strokeDasharray="2 4" /><SvgText x={position} y="120" fill={c.muted} fontSize="9" textAnchor="middle">{label}</SvgText></React.Fragment>;
      })}
      {sleep ? points.map((point, index) => {
        const left = Math.max(20, x(point.start));
        const right = Math.min(340, x(point.end));
        return <Rect key={point.start + index} x={left} y="40" width={Math.max(1, right - left)} height="32" rx="3" fill={stageColor[point.stage || ""] || c.accent} onPress={() => setSelection(new Date(point.start).toLocaleString() + "–" + new Date(point.end).toLocaleTimeString() + " · " + (point.stage || "sleep") + " · " + duration(point.value))} accessibilityLabel={(point.stage || "sleep") + " " + duration(point.value)} />;
      }) : points.map((point, index) => point.value == null ? null : <Circle key={point.start + index} cx={x(point.start)} cy={y(point.value)} r="4" fill={c.accent} onPress={() => setSelection(point.date + " " + new Date(point.start).toLocaleTimeString() + " · " + fmt(point.value) + " " + unit)} accessibilityLabel={point.date + " " + new Date(point.start).toLocaleTimeString() + " " + point.value + " " + unit} />)}
    </Svg>}
    {(sleep && span > 1 ? !sleepTotals.size : !points.length) && <Label muted>No readings for this date range.</Label>}
    {sleep && span === 1 && <View style={row}>{[["Deep", "#6158d9"], ["Core", "#5a9deb"], ["REM", "#ba79e4"], ["Awake", "#e89a58"]].map(([label, color]) => <View key={label} style={row}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /><Label size={11} muted>{label}</Label></View>)}</View>}
  </Card>;
}

export function Recovery({ data, date, setDate, recoveryStart, setRecoveryStart }: { recoveryStart?: string; setRecoveryStart: (date?: string) => void; data: Snapshot; date: string; setDate: (value: string) => void }) {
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
      <View style={{ ...row, flexWrap: "wrap" }}>
        {[1, 7, 30].map((n) => (
          <Button
            key={n}
            title={n === 1 ? "1 day" : n + " days"}
            secondary={customRange || span !== n}
            action={() => { setSpan(n); setRecoveryStart(undefined); }}
          />
        ))}
        <Button title="Custom range" secondary={!customRange} action={() => {
          setRecoveryStart(date);
          setSelectingStart(true);
        }} />
      </View>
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
        ? <Label muted>Waiting for the full date range…</Label>
        : <>
      <View style={grid}>
        <PhysiologyChart data={data} date={date} span={chartSpan} metric="hrv" title="Heart rate variability" unit="ms" />
        <PhysiologyChart data={data} date={date} span={chartSpan} metric="restingHeartRate" title="Resting heart rate" unit="bpm" />
        <PhysiologyChart data={data} date={date} span={chartSpan} metric="sleep" title="Sleep duration" unit={chartSpan === 1 ? "sleep stages by hour" : "daily sleep"} />
        <Card title={chartSpan === 1 ? date + " sleep" : `Average sleep stages · ${customRange ? `${customStart} to ${date}` : span + " days"}`}>
          {(chartSpan === 1 ? day?.sleep : sleepAverage) != null ? (
            <>
              {chartSpan > 1 && <Label size={20} bold>{duration(sleepAverage)} <Label size={13} muted>average asleep per day</Label></Label>}
              <View style={{ flexDirection: "row", height: 18, overflow: "hidden", borderRadius: 9, backgroundColor: "#324542" }}>
                {Object.entries(stageValues).filter(([, minutes]) => minutes != null && minutes > 0).map(([name, minutes]) => {
                  const colors: Record<string, string> = { deep: "#6158d9", core: "#5a9deb", rem: "#ba79e4", asleep: "#74b8d8", awake: "#e89a58" };
                  return <View key={name} accessibilityLabel={`${name} ${duration(minutes)}`} style={{ width: `${Math.max(1, (100 * (minutes || 0)) / (stageTotal || 1))}%` as `${number}%`, backgroundColor: colors[name] || "#74b8d8" }} />;
                })}
              </View>
              {Object.entries(stageValues).filter(([, minutes]) => minutes != null).map(([name, min]) => {
                const colors: Record<string, string> = { deep: "#6158d9", core: "#5a9deb", rem: "#ba79e4", asleep: "#74b8d8", awake: "#e89a58" };
                return <View key={name} style={{ ...row, justifyContent: "space-between" }}>
                  <View style={row}><View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors[name] || "#74b8d8" }} /><Label>{name === "rem" ? "REM" : name === "asleep" ? "Unspecified sleep" : name[0].toUpperCase() + name.slice(1)}</Label></View>
                  <Label bold>{duration(min)}</Label>
                </View>;
              })}
            </>
          ) : (
            <Label muted>{chartSpan === 1 ? "Sleep stages appear after syncing Zepp." : "No sleep data in this date range."}</Label>
          )}
        </Card>
      </View>
      <View style={grid}><ZeppCharts data={data} date={date} span={chartSpan} /></View>
      <View style={grid}>
        <Card title="Recovery notes">
          <Label>{day?.summary?.replace(/(\d+(?:\.\d+)?) min asleep/, (_m, min) => `${duration(Number(min))} asleep`) || "Sync more days to establish a baseline."}</Label>
        </Card>
      </View>
      </>}
    </>
  );
}

export function Today({
  data,
  coach,
  settings,
  last,
  date,
  setDate,
}: {
  data?: Snapshot;
  coach: () => void;
  settings: () => void;
  last: string;
  date: string;
  setDate: (date: string) => void;
}) {
  const day = data?.days.find((d) => d.date === date),
    c = useContext(Theme);
  const weight = day?.weight;
  const bmi = day?.bmi ?? (weight != null && data?.goals.heightCm ? weight / (data.goals.heightCm / 100) ** 2 : null);
  const metrics = [
    ["Steps", fmt(day?.steps), "steps"],
    ["Active energy", fmt(day?.activeCalories), "kcal"],
    ["Sleep", duration(day?.sleep), ""],
    ["Resting HR", fmt(day?.restingHeartRate), "bpm"],
    ["HRV", fmt(day?.hrv), "ms"],
    ["Latest HR", fmt(day?.heartRate), "bpm"],
    ["Oxygen", fmt(day?.oxygen), "%"],
    ["Body weight", fmt(weight), "kg"],
    ["BMI", fmt(bmi), "kg/m²"],
  ];
  return (
    <>
      <DatePicker value={date} set={setDate} />
      <View
        style={{
          backgroundColor: "#133e39",
          borderRadius: 24,
          padding: 22,
          gap: 14,
        }}
      >
        <View style={row}>
          <Icon name="Coach" color={mint} />
          <Label color={mint} bold size={13}>
            COACH BRIEF
          </Label>
        </View>
        <Label color="#f5fff9" size={data ? 18 : 24} bold={!data}>
          {data
              ? day?.summary?.replace(/(\d+(?:\.\d+)?) min asleep/, (_m, min) => `${duration(Number(min))} asleep`) ||
              "Sync Apple Health or add a log to see your daily summary."
            : "Connect your private fitness server"}
        </Label>
        {!data && (
          <Label color="#c2ded9">
            Set up the backend in Settings to log meals and workouts, review
            trends and start coaching.
          </Label>
        )}
        <View style={row}>
          <Button
            title={data ? "Ask coach  →" : "Open settings  →"}
            action={data ? coach : settings}
          />
        </View>
      </View>
      <View
        style={{ ...row, justifyContent: "space-between", flexWrap: "wrap" }}
      >
        <Label bold size={19}>
          Daily metrics
        </Label>
        <Label size={12} muted>
          {last
            ? "Synced " + new Date(last).toLocaleString()
            : "No Health sync yet"}
        </Label>
      </View>
      <View style={grid}>
        {metrics.map(([name, value, unit]) => (
          <View
            key={name}
            style={{
              backgroundColor: c.panel,
              borderRadius: 18,
              padding: 16,
              flexBasis: "22%",
              flexGrow: 1,
              minWidth: 130,
              gap: 8,
            }}
          >
            <Label muted size={14} bold>
              {name}
            </Label>
            <Label size={24} bold>
              {value}{" "}
              <Label muted size={13}>
                {unit}
              </Label>
            </Label>
          </View>
        ))}
      </View>
      {data && (
        <View style={grid}>
          <Progress data={data} date={date} />
          <History
          days={data.days.filter((item) => item.date <= date).slice(-7)}
            field="volume"
            title="Training · 7 days"
            unit="kg"
          selectedDate={date}
          />
        </View>
      )}
      <Label muted size={13}>
        Dashes indicate missing data. Wearable energy and recovery readings are
        estimates.
      </Label>
    </>
  );
}
