import React, { createContext, useContext } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, PressableProps, StyleProp, Text, TextInput, View, ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";

/** Fixed colour per measurement, so it looks the same on every screen. */
const lightHues = {
  // At least 3:1 on a white card, so bars and dots stay visible.
  energy: "#e55f1b", steps: "#008f73", sleep: "#6a4ce2", heart: "#ec4647", hrv: "#d9508a", weight: "#257de0",
  protein: "#257de0", carbs: "#b57a00", fat: "#d9508a", training: "#257de0",
  deep: "#6a4ce2", core: "#008f73", rem: "#257de0", awake: "#b57a00",
};
const darkHues: typeof lightHues = {
  energy: "#e76624", steps: "#00a888", sleep: "#9887ef", heart: "#eb6263", hrv: "#e24d8b", weight: "#338ced",
  protein: "#338ced", carbs: "#d28e05", fat: "#e24d8b", training: "#338ced",
  deep: "#9887ef", core: "#00a888", rem: "#338ced", awake: "#d28e05",
};
export type Hue = keyof typeof lightHues;
export const light = {
  bg: "#f3f3f6",
  panel: "#ffffff",
  soft: "#ececf1",
  ink: "#17171b",
  muted: "#66666f",
  border: "#e2e2e8",
  accent: "#17171b",
  onAccent: "#ffffff",
  fill: "#e2e2e8",
  error: "#c8322f",
  hue: lightHues,
};
export const dark: typeof light = {
  bg: "#101013",
  panel: "#1b1b20",
  soft: "#2b2b32",
  ink: "#f4f4f6",
  muted: "#a3a3ad",
  border: "#33333b",
  accent: "#f4f4f6",
  onAccent: "#121215",
  fill: "#3a3a43",
  error: "#ff8f8f",
  hue: darkHues,
};
/** Each tab has its own accent, [light, dark]. Today and Settings stay neutral. */
const accents: Record<string, [string, string]> = {
  Recovery: ["#6a4ce2", "#a899f5"],
  Nutrition: ["#c2500f", "#f28a4d"],
  Training: ["#2370cd", "#5aa5f2"],
  Coach: ["#c02a6b", "#f07fae"],
};
export function themeFor(base: typeof light, tab: string) {
  const accent = accents[tab]?.[base === dark ? 1 : 0];
  return accent ? { ...base, accent, fill: accent + "2b" } : base;
}
export const Theme = createContext(light);
/** Holds the page still while something on it is being dragged. */
export const HoldPage = createContext((_held: boolean) => {});
export const Busy = createContext(false);
/** Shows a message from a button press. An error left uncaught there closes the app. */
export const Fail = createContext<(message: string) => void>(() => undefined);
export const row = {
  flexDirection: "row",
  alignItems: "center",
  gap: 10,
} as const;
export const grid = {
  flexDirection: "row",
  flexWrap: "wrap",
  gap: 12,
} as const;
export const grow = { flexGrow: 1, flexBasis: 145 } as const;
export const icons = {
  Today: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  Recovery: "M2 12h5l3-9 4 18 3-9h5",
  Nutrition:
    "M3 11a9 9 0 0018 0z M12 11Q3 10 4 3Q12 3 12 11Q12 4 20 3Q21 10 12 11 M7 21h10",
  Training: "M3 8v8 M6 5v14 M6 12h12 M18 5v14 M21 8v8",
  Coach: "M10 4Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 4 M19 2v6 M16 5h6",
  Settings:
    "M3 7h4m6 0h8M3 17h8m6 0h4 M7 7a3 3 0 106 0a3 3 0 10-6 0 M11 17a3 3 0 106 0a3 3 0 10-6 0",
  Refresh: "M21 4v6h-6 M20 9a9 9 0 10-1 8",
  Sun: "M12 7a5 5 0 100 10a5 5 0 100-10 M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
  Moon: "M20 16A9 9 0 018 4A9 9 0 1020 16z",
  Mic: "M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3z M5 11a7 7 0 0014 0 M12 18v3",
  Camera: "M4 7h3.5l1.5-2.5h6L16.5 7H20a1.5 1.5 0 011.5 1.5v9A1.5 1.5 0 0120 19H4a1.5 1.5 0 01-1.5-1.5v-9A1.5 1.5 0 014 7z M12 9.5a3.5 3.5 0 100 7a3.5 3.5 0 100-7",
  Barcode: "M3 8V4h4 M17 4h4v4 M21 16v4h-4 M7 20H3v-4 M7 8v8 M10.5 8v8 M13.5 8v8 M17 8v8",
  Edit: "M4 20l1-4.5L16 4.5a2 2 0 013 0l.5.5a2 2 0 010 3L8.5 19z M14 6.5l3.5 3.5",
  Trash: "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v5 M14 11v5",
  Share: "M12 3v12 M8 7l4-4 4 4 M7 11H5v10h14V11h-2",
  More: "M4 12a1 1 0 102 0a1 1 0 10-2 0 M11 12a1 1 0 102 0a1 1 0 10-2 0 M18 12a1 1 0 102 0a1 1 0 10-2 0",
  Close: "M6 6l12 12 M18 6L6 18",
  Plus: "M12 5v14 M5 12h14",
  Minus: "M5 12h14",
  Check: "M5 13l4.5 4.5L19 7",
  Send: "M12 20V5 M6 11l6-6 6 6",
  Down: "M6 9l6 6 6-6",
  Up: "M6 15l6-6 6 6",
  Left: "M15 6l-6 6 6 6",
  Right: "M9 6l6 6-6 6",
  Grip: "M5 9h14 M5 15h14",
};
export function Icon({
  name,
  color,
}: {
  name: keyof typeof icons;
  color: string;
}) {
  return (
    <Svg width={21} height={21} viewBox="0 0 24 24">
      <Path
        d={icons[name]}
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
export function Label({
  children,
  size = 15,
  color,
  bold = false,
  muted = false,
  line = false,
  center = false,
  maxScale,
}: React.PropsWithChildren<{
  size?: number;
  color?: string;
  bold?: boolean;
  muted?: boolean;
  /** Keep to one line, shrinking the text if needed, so neighbours stay level. */
  line?: boolean;
  center?: boolean;
  /** How far the iPhone's text size may enlarge this. Only for places with a fixed width. */
  maxScale?: number;
}>) {
  const c = useContext(Theme);
  return (
    <Text
      maxFontSizeMultiplier={maxScale}
      {...(line ? { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.7 } : {})}
      style={{
        color: color ?? (muted ? c.muted : c.ink),
        fontSize: size,
        lineHeight: Math.ceil(size * 1.34),
        fontWeight: bold ? "700" : "400",
        textAlign: center ? "center" : undefined,
        letterSpacing: size >= 22 ? -0.7 : 0,
      }}
    >
      {children}
    </Text>
  );
}
export function Card({
  children,
  title,
  wide = false,
}: React.PropsWithChildren<{ title?: string; wide?: boolean }>) {
  const c = useContext(Theme);
  return (
    <View
      style={{
        backgroundColor: c.panel,
        padding: 18,
        gap: 13,
        borderRadius: 20,
        flexGrow: 1,
        flexBasis: wide ? 340 : 260,
        maxWidth: "100%",
      }}
    >
      {title && (
        <Label size={18} bold>
          {title}
        </Label>
      )}
      {children}
    </View>
  );
}
/** A Pressable that dims while pressed, as Button does. */
export function Tap({ style, ...props }: Omit<PressableProps, "style"> & { style?: StyleProp<ViewStyle> }) {
  return <Pressable {...props} style={({ pressed }) => [style, pressed && { opacity: 0.55 }]} />;
}
/** Asks before something that cannot be undone. */
export function confirm(title: string, action: string, run: () => void, message?: string) {
  if (Platform.OS === "web") {
    if (window.confirm([title, message].filter(Boolean).join("\n"))) run();
    return;
  }
  Alert.alert(title, message, [{ text: "Cancel", style: "cancel" }, { text: action, style: "destructive", onPress: run }]);
}
export function Button({
  title,
  action,
  secondary = false,
  selected,
  icon,
  iconOnly = false,
}: {
  title: string;
  action: () => void;
  secondary?: boolean;
  /** For one of several choices: outlined when chosen, so it is not taken for the main button, and VoiceOver says which. */
  selected?: boolean;
  icon?: keyof typeof icons;
  /** Leave the title to VoiceOver. Only where there is no room for it and the picture is obvious. */
  iconOnly?: boolean;
}) {
  const busy = useContext(Busy),
    c = useContext(Theme),
    fail = useContext(Fail);
  if (selected !== undefined) secondary = true;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ selected, disabled: busy }}
      disabled={busy}
      onPress={() => {
        try {
          action();
        } catch (e) {
          fail(e instanceof Error ? e.message : "Could not complete this action.");
        }
      }}
      style={({ pressed }) => ({
        borderRadius: 14,
        minHeight: 47,
        paddingVertical: 13,
        paddingHorizontal: 16,
        flexDirection: "row",
        gap: 8,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: selected ? c.fill : secondary ? c.soft : c.accent,
        ...(selected !== undefined && { borderWidth: 1.5, borderColor: selected ? c.accent : "transparent" }),
        opacity: busy || pressed ? 0.55 : 1,
      })}
    >
      {icon && <Icon name={icon} color={secondary ? c.ink : c.onAccent} />}
      {!iconOnly && <View style={{ flexShrink: 1 }}><Label color={secondary ? c.ink : c.onAccent} bold center>
        {title}
      </Label></View>}
    </Pressable>
  );
}
export function Field({
  title,
  value,
  set,
  number = false,
  secret = false,
  placeholder,
  multiline = false,
  editable = true,
  hideTitle = false,
  onFocus,
  onBlur,
}: {
  title: string;
  value: string;
  set: (s: string) => void;
  number?: boolean;
  secret?: boolean;
  placeholder?: string;
  multiline?: boolean;
  editable?: boolean;
  hideTitle?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
}) {
  const c = useContext(Theme);
  const busy = useContext(Busy);
  return (
    <View style={{ gap: 6, flexGrow: 1, minWidth: 85 }}>
      {!hideTitle && <Label size={13} muted bold line>
        {title}
      </Label>}
      <TextInput
        accessibilityLabel={title}
        value={value}
        onChangeText={set}
        onFocus={onFocus}
        onBlur={onBlur}
        secureTextEntry={secret}
        editable={!busy && editable}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        autoCorrect={false}
        autoCapitalize="none"
        multiline={multiline}
        keyboardType={number ? "decimal-pad" : "default"}
        style={{
          color: c.ink,
          backgroundColor: c.soft,
          borderRadius: 12,
          padding: 12,
          fontSize: 16,
          minHeight: multiline ? 90 : 46,
        }}
      />
    </View>
  );
}
export const fmt = (n?: number | null) =>
  n == null ? "—" : Number(n.toFixed(1)).toLocaleString();
export function duration(min?: number | null) {
  return min == null
    ? "—"
    : Math.floor(Math.round(min) / 60) + "h " + (Math.round(min) % 60) + "m";
}

/** One row of choices where exactly one is on. */
export function Segmented<T extends string>({ options, value, set }: { options: readonly (readonly [T, string])[]; value: T; set: (value: T) => void }) {
  const c = useContext(Theme);
  return <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: c.soft, borderRadius: 13, padding: 3 }}>
    {options.map(([key, title]) => {
      const selected = key === value;
      return <Tap key={key} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => set(key)}
        style={{ flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", paddingVertical: 10, paddingHorizontal: 4, borderRadius: 10, backgroundColor: selected ? c.accent : "transparent" }}>
        <Label size={14} bold line maxScale={options.length > 3 ? 1.1 : undefined} color={selected ? c.onAccent : c.muted}>{title}</Label>
      </Tap>;
    })}
  </View>;
}
/** Says what is being waited for. What it was started from stays on screen around it. */
export function Waiting({ text }: { text: string }) {
  const c = useContext(Theme);
  return text ? <View accessibilityLiveRegion="polite" style={{ ...row, backgroundColor: c.fill, borderRadius: 12, padding: 12 }}>
    <ActivityIndicator color={c.accent} /><View style={{ flex: 1 }}><Label size={14}>{text}</Label></View>
  </View> : null;
}
/** A quiet text button, or a bare icon. */
export function Link({ title, action, icon, danger }: { title: string; action: () => void; icon?: keyof typeof icons; /** Red, for what throws work away. */ danger?: boolean }) {
  const c = useContext(Theme), busy = useContext(Busy);
  return <Tap accessibilityRole="button" accessibilityLabel={title} hitSlop={icon ? 12 : 8} disabled={busy} onPress={action} style={{ paddingVertical: 6, opacity: busy ? 0.55 : 1 }}>{icon ? <Icon name={icon} color={c.accent} /> : <Label bold color={danger ? c.error : c.accent}>{title}</Label>}</Tap>;
}
export function Dot({ hue }: { hue: Hue }) {
  const c = useContext(Theme);
  return <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c.hue[hue] }} />;
}
/** A labelled number; the dot carries the measurement's colour. */
export function Tile({ title, value, unit = "", hue, action, missing }: { title: string; value: string; unit?: string; hue: Hue; action?: () => void; /** Why there is no reading. */ missing?: string }) {
  const c = useContext(Theme);
  return <Tap accessibilityRole={action ? "button" : undefined} accessibilityLabel={value === "—" ? `${title}, no reading` : `${title} ${value} ${unit}`} disabled={!action} onPress={action}
    style={{ backgroundColor: c.panel, borderRadius: 18, padding: 15, gap: 6, flexGrow: 1, flexBasis: "28%", minWidth: 96 }}>
    <View style={{ ...row, gap: 6 }}><Dot hue={hue} /><View style={{ flexShrink: 1 }}><Label muted size={13} bold line>{title}</Label></View></View>
    <Label size={22} bold line>{value}{!!unit && value !== "—" && <Label muted size={13}> {unit}</Label>}</Label>
    {value === "—" && !!missing && <Label muted size={12}>{missing}</Label>}
  </Tap>;
}
/** A target bar: name and numbers above, coloured fill below. */
export function Bar({ title, text, share, hue }: { title: string; text: string; share: number; hue: Hue }) {
  const c = useContext(Theme);
  return <View style={{ gap: 6 }}>
    <View style={{ ...row, justifyContent: "space-between" }}><Label size={14}>{title}</Label><Label size={14} muted>{text}</Label></View>
    <View style={{ height: 8, backgroundColor: c.soft, borderRadius: 4 }}>
      {share > 0 && <View style={{ height: 8, borderRadius: 4, backgroundColor: c.hue[hue], width: `${Math.min(100, share * 100)}%` }} />}
    </View>
  </View>;
}
/** "Today", "Yesterday" or "Sat, 26 Dec" for a YYYY-MM-DD date. */
export function dayName(value: string, now = new Date()) {
  const date = new Date(value + "T12:00:00");
  const ago = Math.round((new Date(now).setHours(12, 0, 0, 0) - date.getTime()) / 86400000);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  return date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}
