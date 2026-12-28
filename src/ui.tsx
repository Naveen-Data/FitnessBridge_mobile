import React, { createContext, useContext } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { Path } from "react-native-svg";

export const light = {
  bg: "#f2f5f3",
  panel: "#ffffff",
  ink: "#112d2c",
  muted: "#556b6a",
  border: "#dce5e2",
  accent: "#087564",
  fill: "#d9f4e8",
  error: "#ad3218",
};
export const dark = {
  bg: "#101918",
  panel: "#1c2a29",
  ink: "#f2fcf9",
  muted: "#adc2bd",
  border: "#324542",
  accent: "#88ebc2",
  fill: "#20483c",
  error: "#ffada2",
};
export const Theme = createContext(light);
export const Busy = createContext(false);
/** Shows a message from a button press. An error left uncaught there closes the app. */
export const Fail = createContext<(message: string) => void>(() => undefined);
export const mint = "#bcf78a";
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
}: React.PropsWithChildren<{
  size?: number;
  color?: string;
  bold?: boolean;
  muted?: boolean;
}>) {
  const c = useContext(Theme);
  return (
    <Text
      style={{
        color: color ?? (muted ? c.muted : c.ink),
        fontSize: size,
        lineHeight: Math.ceil(size * 1.34),
        fontWeight: bold ? "700" : "400",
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
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: c.border,
        padding: 18,
        gap: 13,
        borderRadius: 21,
        flexGrow: 1,
        flexBasis: wide ? 340 : 260,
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
export function Button({
  title,
  action,
  secondary = false,
}: {
  title: string;
  action: () => void;
  secondary?: boolean;
}) {
  const busy = useContext(Busy),
    c = useContext(Theme),
    fail = useContext(Fail);
  return (
    <Pressable
      accessibilityRole="button"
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
        paddingVertical: 13,
        paddingHorizontal: 16,
        alignItems: "center",
        backgroundColor: secondary ? c.fill : mint,
        opacity: busy || pressed ? 0.55 : 1,
      })}
    >
      <Label color={secondary ? c.accent : "#163422"} bold>
        {title}
      </Label>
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
  onFocus?: () => void;
  onBlur?: () => void;
}) {
  const c = useContext(Theme);
  const busy = useContext(Busy);
  return (
    <View style={{ gap: 6, flexGrow: 1, minWidth: 85 }}>
      <Label size={13} muted bold>
        {title}
      </Label>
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
          borderColor: c.border,
          borderWidth: 1,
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
