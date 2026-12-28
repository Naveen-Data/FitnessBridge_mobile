import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  useColorScheme,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { listenBluetooth, onHealthSynced, requestReadAccess, restoreBluetooth, scanBluetooth, stopBluetooth, syncHealth } from "./health";
import {
  load,
  Day,
  PhysiologyPoint,
  request,
  server,
  Server,
  Snapshot,
  storage,
  configureSync,
  syncZeppRecovery,
  searchNutritionFoods,
  uploadBluetooth,
  BluetoothReading,
  zone,
  localDate,
} from "./src/data";
import { Recovery, Today } from "./src/insights";
import { Nutrition, Save, Targets, Training } from "./src/logs";
import {
  Busy,
  Button,
  Card,
  dark,
  Field,
  grid,
  Icon,
  Label,
  light,
  row,
  Theme,
} from "./src/ui";

const tabs = [
  "Today",
  "Recovery",
  "Nutrition",
  "Training",
  "Coach",
  "Settings",
] as const;
type Tab = (typeof tabs)[number];
const ios = Platform.OS === "ios";

export default function App() {
  return (
    <SafeAreaProvider>
      <Fitness />
    </SafeAreaProvider>
  );
}

function Fitness() {
  const { width } = useWindowDimensions();
  const desktop = width >= 870;
  const system = useColorScheme();
  const [night, setNight] = useState<boolean>();
  const c = (night ?? system === "dark") ? dark : light;
  const [tab, setTab] = useState<Tab>("Today");
  const [dates, setDates] = useState<Record<Tab, string>>(() => ({
    Today: localDate(), Recovery: localDate(), Nutrition: localDate(),
    Training: localDate(), Coach: localDate(), Settings: localDate(),
  }));
  const selectedDate = dates[tab];
  const [recoveryStart, setRecoveryStart] = useState<string>();
  const setSelectedDate = (date: string) => setDates((current) => ({ ...current, [tab]: date }));
  const [busy, setBusy] = useState(false),
    lock = useRef(false);
  const [note, setNote] = useState(""),
    [error, setError] = useState("");
  const [url, setUrl] = useState(ios ? "" : "http://127.0.0.1:8000"),
    [token, setToken] = useState("");
  const [editingServer, setEditingServer] = useState(true);
  const [data, setData] = useState<Snapshot>(),
    config = useRef<Server | undefined>(undefined);
  const draftTab = useRef<"Nutrition" | "Training" | null>(null);
  const dayRef = useRef(localDate());
  const pendingCreates = useRef(new Map<string, string>());
  const [last, setLast] = useState("");
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<{ title: string; text: string }[]>(
    [],
  );
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const loadSeq = useRef(0);
  const [syncing, setSyncing] = useState(false),
    syncLock = useRef(false),
    syncAgain = useRef(false);
  const background = useRef(false);
  const bluetoothBuffer = useRef<BluetoothReading[]>([]);
  const bluetoothStop = useRef<(() => void) | undefined>(undefined);
  const bluetoothUploading = useRef(false);
  const [bluetoothState, setBluetoothState] = useState("stopped");
  const [bluetoothMessage, setBluetoothMessage] = useState("Bluetooth monitoring is off.");
  const [bluetoothCount, setBluetoothCount] = useState(0);
  const [bluetoothDevice, setBluetoothDevice] = useState("");
  function newRequestId() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
      const random = Math.floor(Math.random() * 16);
      return (character === "x" ? random : ((random & 3) | 8)).toString(16);
    });
  }

  async function flushBluetooth() {
    const s = config.current;
    if (!s) return;
    if (bluetoothUploading.current) return;
    bluetoothUploading.current = true;
    try {
      const pending = JSON.parse((await storage.get("pendingBluetooth")) || "[]") as BluetoothReading[];
      const fromPending = pending.slice(0, 400);
      const fromBuffer = bluetoothBuffer.current.slice(0, 400 - fromPending.length);
      const batch = [...fromPending, ...fromBuffer];
      if (!batch.length) return;
      await uploadBluetooth(s, batch);
      bluetoothBuffer.current.splice(0, fromBuffer.length);
      await storage.set("pendingBluetooth", JSON.stringify(pending.slice(fromPending.length)));
      setBluetoothCount((n) => n + batch.length);
    } finally {
      bluetoothUploading.current = false;
    }
  }

  async function storePendingBluetooth() {
    const pending = JSON.parse((await storage.get("pendingBluetooth")) || "[]") as BluetoothReading[];
    await storage.set("pendingBluetooth", JSON.stringify([...pending, ...bluetoothBuffer.current].slice(-5000)));
    bluetoothBuffer.current = [];
  }

  async function startBluetooth() {
    if (!ios) throw new Error("Bluetooth streaming requires the iPhone app.");
    const s = config.current;
    if (!s) throw new Error("Save the backend URL and API token first.");
    bluetoothStop.current?.();
    bluetoothStop.current = listenBluetooth((event) => {
      const now = new Date();
      const reading: BluetoothReading = {
        uuid: newRequestId(),
        metric: "heartRate",
        start: now.toISOString(),
        end: now.toISOString(),
        source: "Helio Bluetooth",
        unit: "bpm",
        value: event.bpm,
      };
      bluetoothBuffer.current.push(reading);
      setBluetoothMessage("Receiving " + event.bpm + " bpm");
      void flushBluetooth().catch(() => { void storePendingBluetooth(); });
    }, (event) => {
      setBluetoothState(event.state);
      setBluetoothMessage(event.message);
    });
    const device = await scanBluetooth();
    setBluetoothDevice(device.name);
    setBluetoothState("connected");
    setBluetoothMessage("Connected. Waiting for heart-rate readings.");
  }

  function navigate(to: Tab) {
    if (draftTab.current !== to) setDates((current) => ({ ...current, [to]: localDate() }));
    setRecoveryStart(undefined);
    setTab(to);
    setNote("");
    setError("");
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  async function run(task: () => Promise<void>, quiet = false) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNote("");
    try {
      await task();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not complete this action.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
      if (!quiet) scroll.current?.scrollTo({ y: 0, animated: true });
    }
  }
  function refresh() {
    const s = config.current;
    if (s) void run(async () => reload(s), true);
  }
  async function reload(s: Server) {
    const seq = ++loadSeq.current;
    const snapshot = await load(s);
    if (seq === loadSeq.current && config.current === s) setData(snapshot);
  }
  async function syncNow() {
    if (syncLock.current) {
      syncAgain.current = true;
      return;
    }
    syncLock.current = true;
    setSyncing(true);
    do {
      syncAgain.current = false;
      const s = config.current;
      if (!s) break;
      setError("");
      setNote("");
      try {
        const time = await syncHealth();
        if (config.current !== s) continue;
        setLast(time);
        const zepp = await syncZeppRecovery(s).catch(() => null);
        if (config.current !== s) continue;
        await reload(s);
        if (config.current !== s) continue;
        await flushBluetooth();
        if (config.current === s)
          setNote(zepp ? "Sync complete. Zepp synced " + zepp.heartRateSamples + " heart-rate readings and " + zepp.sleepStages + " sleep stages." : "Apple Health synced. Zepp was unavailable. Retry Sync to update recovery.");
      } catch (e) {
        if (config.current === s) setError(e instanceof Error ? e.message : "Could not sync.");
      }
    } while (syncAgain.current);
    syncLock.current = false;
    setSyncing(false);
  }
  function backgroundSync() {
    const s = config.current;
    if (background.current && s) void reload(s).catch(() => undefined);
  }
  const configureNative = (s: Server, enabled: boolean) =>
    configureSync(s, enabled).then(
      (last) => ({ last }),
      (e) => {
        setError(e instanceof Error ? e.message : "Could not set up Health sync.");
        return null;
      },
    );
  useEffect(() => onHealthSynced(backgroundSync), []);
  async function connect(s: Server, saved = false) {
    let nativeLast: string | null = null;
    if (saved) {
      config.current = s;
      setUrl(s.url);
      setToken(s.token);
      setEditingServer(false);
      const enabled = ios && (await storage.get("background")) === s.url;
      const native = await configureNative(s, enabled);
      background.current = !!native && enabled;
      nativeLast = native?.last ?? null;
    }
    const snapshot = await load(s);
    const stamp = JSON.parse((await storage.get("lastSync")) || "null");
    if (!saved) {
      await storage.set("server", JSON.stringify(s));
      setMessages([]);
      setQuestion("");
      setUrl(s.url);
      setToken(s.token);
      setEditingServer(false);
      navigate("Today");
      setNote("Server connected.");
      config.current = s;
      const native = await configureNative(s, false);
      if (!native) {
        config.current = undefined;
        setData(undefined);
        setEditingServer(true);
        return;
      }
      background.current = false;
      await storage.set("background", "");
      nativeLast = native.last;
    }
    setLast(nativeLast || (stamp?.url === s.url ? stamp.time : ""));
    setData(snapshot);
  }
  useEffect(() => {
    if (!ios) return;
    let cancel: (() => void) | undefined;
    void (async () => {
      const enabled = await storage.get("bluetoothEnabled");
      if (!enabled) return;
      try {
        cancel = listenBluetooth((event) => {
          const now = new Date();
          bluetoothBuffer.current.push({
            uuid: newRequestId(), metric: "heartRate", start: now.toISOString(),
            end: now.toISOString(), source: "Helio Bluetooth", unit: "bpm", value: event.bpm,
          });
          void flushBluetooth().catch(() => { void storePendingBluetooth(); });
        }, (event) => {
          setBluetoothState(event.state);
          setBluetoothMessage(event.message);
        });
        await restoreBluetooth();
      } catch {
        setBluetoothMessage("Open Settings and reconnect the strap.");
      }
    })();
    const uploadTimer = setInterval(() => {
      void flushBluetooth().catch(() => { void storePendingBluetooth(); });
    }, 60_000);
    return () => {
      clearInterval(uploadTimer);
      cancel?.();
    };
  }, []);

  useEffect(() => {
    void run(async () => {
      const saved = await storage.get("server");
      if (saved) {
        const s: Server = JSON.parse(saved);
        await connect(server(s.url, s.token), true);
      }
    });
    let timer: ReturnType<typeof setTimeout>;
    function checkDay(resumed = false) {
      const today = localDate();
      const previous = dayRef.current;
      if (today !== previous) {
        dayRef.current = today;
        const pinned = draftTab.current;
        setDates((current) => {
          const next = { ...current };
          for (const key of tabs) {
            if (key === pinned) continue;
            if (current[key] === previous || current[key] > today) next[key] = today;
          }
          return next;
        });
      }
      if (resumed || today !== previous) refresh();
      clearTimeout(timer);
      const midnight = new Date();
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(checkDay, Math.max(100, midnight.getTime() - Date.now()));
    }
    checkDay();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        checkDay(true);
        if (background.current) void syncNow();
      }
    });
    return () => { clearTimeout(timer); listener.remove(); };
  }, []);

  useEffect(() => {
    const saved = config.current;
    if (!saved || !data) return;
    const firstRequired = new Date(`${selectedDate}T12:00:00`);
    firstRequired.setDate(firstRequired.getDate() - 29);
    const fromDate = tab === "Recovery" && recoveryStart && recoveryStart < localDate(firstRequired)
      ? recoveryStart : localDate(firstRequired);
    const available = new Set(data.days.map(({ date }) => date));
    const missing: string[] = [];
    const cursor = new Date(selectedDate + "T12:00:00");
    while (localDate(cursor) >= fromDate) {
      const end = localDate(cursor);
      if (!available.has(end)) missing.push(end);
      cursor.setDate(cursor.getDate() - (available.has(end) ? 1 : 30));
    }
    const needPhysiology = tab === "Recovery" && (fromDate < data.physiologyFrom || selectedDate > data.physiologyTo);
    if (!missing.length && !needPhysiology) return;
    let active = true;
    async function fetchDays(server: Server) {
      const days: Day[] = [];
      for (const end of missing) {
        if (!active) break;
        days.push(...await request<Day[]>(server, `trends?days=30&date=${end}&timeZone=${encodeURIComponent(zone())}`));
      }
      return days;
    }
    void Promise.all([
      fetchDays(saved),
      needPhysiology ? request<PhysiologyPoint[]>(saved, `charts/physiology?fromDate=${fromDate}&toDate=${selectedDate}&timeZone=${encodeURIComponent(zone())}`) : Promise.resolve([]),
      needPhysiology ? request<Snapshot["zeppCharts"]>(saved, `zepp/charts?fromDate=${fromDate}&toDate=${selectedDate}`) : Promise.resolve([]),
    ])
      .then(([range, points, charts]) => {
        if (!active) return;
        setData((currentData) => currentData === data ? {
          ...currentData,
          days: [...new Map([...currentData.days, ...range].map((day) => [day.date, day])).values()].sort((a, b) => a.date.localeCompare(b.date)),
          ...(needPhysiology ? {
            zeppCharts: [...currentData.zeppCharts.filter((point) => point.date < fromDate || point.date > selectedDate), ...charts],
            physiologyFrom: fromDate,
            physiologyTo: selectedDate,
            physiology: [...currentData.physiology.filter((point) => point.date < fromDate || point.date > selectedDate), ...points],
          } : {}),
        } : currentData);
      })
      .catch(() => { if (active) setError("Could not load these dates. Refresh to retry."); });
    return () => { active = false; };
  }, [selectedDate, tab, data, recoveryStart]);

  useEffect(() => {
    if (!config.current) return;
    void flushBluetooth().catch(() => undefined);
  }, [data]);
  const save: Save = (path, body, clear, method, quiet) =>
    void run(async () => {
      const s = config.current!;
      const payload = body();
      const verb = method || (path === "goals" ? "PUT" : "POST");
      const create = verb === "POST" && ["nutrition", "workouts", "weights"].includes(path);
      const key = JSON.stringify([s.url, path, payload]);
      const requestId = pendingCreates.current.get(key) || newRequestId();
      if (create) pendingCreates.current.set(key, requestId);
      await request(s, path, create ? { ...payload as object, requestId } : payload, verb);
      try {
        await reload(s);
      } catch {
        if (!create) clear?.();
        throw new Error(create ? "Saved, but refresh failed. Retry the same entry to refresh safely." : "Changes saved. Refresh to update this screen.");
      }
      pendingCreates.current.delete(key);
      clear?.();
      setNote("Saved.");
    }, quiet);
  function ask(period?: "daily" | "weekly") {
    void run(async () => {
      const message = question.trim();
      if (!period && !message) throw new Error("Enter a question.");
      const { text } = await request<{ text: string }>(
        config.current!,
        period ? "reports" : "chat",
        period ? { period, timeZone: zone() } : { message, timeZone: zone() },
      );
      setMessages([
        {
          title: period
            ? period === "weekly"
              ? "Weekly review"
              : "Daily report"
            : message,
          text,
        },
        ...messages,
      ]);
      if (!period) setQuestion("");
    });
  }
  const nav = (
    <View
      style={{
        flexDirection: desktop ? "column" : "row",
        padding: desktop ? 14 : 3,
        gap: desktop ? 8 : 0,
        backgroundColor: c.panel,
        width: desktop ? 202 : "100%",
      }}
    >
      {desktop && (
        <View style={{ ...row, paddingVertical: 24, paddingHorizontal: 6 }}>
          <Icon name="Recovery" color={c.accent} />
          <Label bold size={18}>
            FitnessBridge
          </Label>
        </View>
      )}
      {tabs.map((name) => {
        const selected = tab === name,
          color = selected ? c.accent : c.muted;
        return (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => navigate(name)}
            style={{
              flex: desktop ? undefined : 1,
              flexDirection: desktop ? "row" : "column",
              alignItems: "center",
              gap: desktop ? 12 : 4,
              paddingVertical: desktop ? 14 : 9,
              paddingHorizontal: desktop ? 14 : 0,
              borderRadius: 14,
              backgroundColor: selected ? c.fill : "transparent",
            }}
          >
            <Icon name={name} color={color} />
            <Label
              color={color}
              size={desktop ? 15 : width < 370 ? 9 : 10}
              bold
            >
              {name}
            </Label>
          </Pressable>
        );
      })}
    </View>
  );
  const today = (
    <Today
      data={data}
      date={selectedDate}
      setDate={setSelectedDate}
      settings={() => navigate("Settings")}
      coach={() => navigate("Coach")}
      last={last}
    />
  );
  const current = config.current;
  const linked = !!data && current?.url === url && current.token === token;

  return (
    <Theme.Provider value={c}>
      <Busy.Provider value={busy}>
        <SafeAreaView
          style={{
            flex: 1,
            backgroundColor: c.bg,
            flexDirection: desktop ? "row" : "column",
          }}
        >
          <StatusBar barStyle={c === dark ? "light-content" : "dark-content"} />
          {desktop && nav}
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={ios ? "padding" : undefined}
          >
            <ScrollView
              ref={scroll}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={{
                width: "100%",
                maxWidth: 1020,
                alignSelf: "center",
                padding: desktop ? 36 : 16,
                paddingBottom: 52,
                gap: 18,
              }}
            >
              <View style={{ ...row, justifyContent: "space-between" }}>
                <View style={{ flex: 1 }}>
                  <Label size={13} bold color={c.accent}>
                    {new Date((tab === "Settings" || tab === "Coach" ? localDate() : selectedDate) + "T12:00:00")
                      .toLocaleDateString(undefined, {
                        weekday: "long",
                        month: "short",
                        day: "numeric",
                      })
                      .toUpperCase()}
                  </Label>
                  <Label size={32} bold>
                    {tab === "Coach" ? "AI Coach" : tab === "Today" && selectedDate !== localDate() ? "Daily overview" : tab}
                  </Label>
                </View>
                {(busy || syncing) && <ActivityIndicator color={c.accent} />}
                {current && (
                  <Pressable
                    accessibilityLabel="Refresh data"
                    onPress={refresh}
                    style={{
                      padding: 10,
                      backgroundColor: c.panel,
                      borderRadius: 22,
                    }}
                  >
                    <Icon name="Refresh" color={c.ink} />
                  </Pressable>
                )}
                <Pressable
                  accessibilityLabel="Change theme"
                  onPress={() => setNight(c !== dark)}
                  style={{
                    padding: 10,
                    backgroundColor: c.panel,
                    borderRadius: 22,
                  }}
                >
                  <Icon name={c === dark ? "Sun" : "Moon"} color={c.ink} />
                </Pressable>
              </View>
              {!!note && (
                <Label color={c.accent} bold>
                  {note}
                </Label>
              )}
              {!!error && (
                <Label color={c.error} bold>
                  {error}
                </Label>
              )}
              {tab === "Settings" ? (
                <>
                  <View style={grid}>
                    <Card title="Private backend">
                      {config.current && !editingServer ? (
                        <>
                          <Label bold>{config.current.url}</Label>
                          <Label muted>Connected to your private backend.</Label>
                          <Button title="Edit connection" secondary action={() => setEditingServer(true)} />
                        </>
                      ) : (
                      <>
                      <Field
                        title="Server URL"
                        value={url}
                        set={setUrl}
                        placeholder="http://192.168.1.10:8000"
                      />
                      <Field
                        title="API token"
                        value={token}
                        set={setToken}
                        secret
                      />
                      <Label size={13} muted>
                        {ios
                          ? "Enter the Mac’s private IP on the same Wi-Fi."
                          : "Credentials stay in this browser tab for the current session."}{" "}
                        Use HTTP only on a trusted local network.
                      </Label>
                      <Button
                        title="Save and connect"
                        action={() =>
                          void run(async () => { await connect(server(url, token)); setEditingServer(false); })
                        }
                      />
                      </>
                      )}
                    </Card>
                    <Card title="Apple Health">
                      {!ios ? (
                        <Label muted>
                          Install the iPhone development build to read
                          HealthKit. You can still log food, weight and training
                          here.
                        </Label>
                      ) : (
                        <>
                          <Label muted>
                            {last
                              ? "Last sync " + new Date(last).toLocaleString()
                              : "No completed sync"}
                          </Label>
                          <Label muted>
                            Read-only access. An empty result may mean missing
                            data or restricted access. Review permissions in
                            Health.
                          </Label>
                          <Button
                            secondary
                            title="Request access"
                            action={() =>
                              void run(async () => {
                                await requestReadAccess();
                                setNote(
                                  "Access requested. Use Sync now to check for data.",
                                );
                              })
                            }
                          />
                          {linked ? (
                            <>
                              <Button
                                title={syncing ? "Syncing…" : "Sync now"}
                                action={() => void syncNow()}
                              />
                              {ios && <Card title="Live Bluetooth heart rate">
                                <Label>{bluetoothDevice || "Helio Strap"} · {bluetoothMessage}</Label>
                                <Label muted>{bluetoothCount} readings sent · uploads as readings arrive and at least once a minute while active</Label>
                                <Button
                                  title={bluetoothState === "connected" ? "Stop Bluetooth monitoring" : "Connect to Helio Strap"}
                                  action={() => void run(async () => {
                                    if (bluetoothState === "connected") {
                                      await flushBluetooth();
                                      await stopBluetooth();
                                      bluetoothStop.current?.();
                                      bluetoothStop.current = undefined;
                                      await storage.set("bluetoothEnabled", "");
                                      setBluetoothState("stopped");
                                    } else {
                                      await startBluetooth();
                                      await storage.set("bluetoothEnabled", "1");
                                    }
                                  })}
                                />
                              </Card>}
                              <Button
                                secondary
                                title={
                                  background.current
                                    ? "Turn off automatic sync"
                                    : "Enable automatic sync"
                                }
                                action={() =>
                                  void run(async () => {
                                    const native = await configureNative(current, !background.current);
                                    if (!native) return;
                                    background.current = !background.current;
                                    await storage.set("background", background.current ? current.url : "");
                                    setNote(
                                      background.current
                                        ? "Automatic sync enabled."
                                        : "Automatic sync off.",
                                    );
                                  })
                                }
                              />
                              <Label muted size={13}>
                                iOS controls background delivery. Use manual
                                sync if updates are delayed.
                              </Label>
                            </>
                          ) : (
                            <Label muted>Connect the server to sync.</Label>
                          )}
                        </>
                      )}
                    </Card>
                  </View>
                  {linked && (
                    <View style={grid}>
                      <Targets data={data} save={save} />
                    </View>
                  )}
                </>
              ) : tab === "Today" || !data ? (
                today
              ) : tab === "Recovery" ? (
                <Recovery recoveryStart={recoveryStart} setRecoveryStart={setRecoveryStart} data={data} date={selectedDate} setDate={setSelectedDate} />
              ) : tab === "Training" ? (
                <Training draftTabRef={draftTab} data={data} save={save} date={selectedDate} setDate={setSelectedDate} scrollToTop={() => scroll.current?.scrollTo({ y: 0, animated: true })} />
              ) : tab === "Nutrition" ? (
                <Nutrition draftTabRef={draftTab} data={data} save={save} date={selectedDate} setDate={setSelectedDate} searchFoods={(query) => searchNutritionFoods(config.current!, query)} />
              ) : (
                <>
                  <View style={grid}>
                    <Card title="Lean bulk coach">
                      <Label muted>
                        Review your recorded activity and intake. Coaching is
                        local unless an external provider is enabled on your
                        server.
                      </Label>
                      <View style={grid}>
                        <Button
                          secondary
                          title="Daily report"
                          action={() => ask("daily")}
                        />
                        <Button
                          secondary
                          title="Weekly review"
                          action={() => ask("weekly")}
                        />
                      </View>
                      <Field
                        title="Your question"
                        multiline
                        value={question}
                        set={setQuestion}
                        placeholder="How has my training volume changed?"
                      />
                      <Button title="Ask coach" action={() => ask()} />
                    </Card>
                  </View>
                  {messages.map((m, i) => (
                    <View key={i} style={grid}>
                      <Card title={m.title}>
                        <Label>{m.text}</Label>
                      </Card>
                    </View>
                  ))}
                </>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
          {!desktop && nav}
        </SafeAreaView>
      </Busy.Provider>
    </Theme.Provider>
  );
}
