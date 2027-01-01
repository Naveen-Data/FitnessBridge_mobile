import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  Appearance,
  useColorScheme,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { listenHeartRate, onHealthSynced, requestReadAccess, syncHealth } from "./health";
import {
  load,
  changedBy,
  Part,
  CoachReply,
  Day,
  PhysiologyPoint,
  request,
  server,
  Server,
  Snapshot,
  SavedChat,
  storage,
  configureSync,
  syncZeppRecovery,
  AiUsage,
  packets,
  searchNutritionFoods,
  uploadBluetooth,
  BluetoothReading,
  zone,
  localDate,
  Week,
} from "./src/data";
import { Recovery, Today } from "./src/insights";
import { ChatThread, Composer } from "./src/chat";
import { streamChat } from "./src/stream";
import { BodyScans } from "./src/body";
import { FoodReview, MorningPlan } from "./src/day";
import { PlanCard } from "./src/plan";
import { Chats } from "./src/chats";
import { CoachCapture, Entry, EntryCard } from "./src/coach";
import { readCache, writeCache } from "./src/cache";
import { Save, Targets, Training } from "./src/logs";
import { Nutrition } from "./src/nutrition";
import {
  Busy,
  Fail,
  Button,
  Card,
  dark,
  Field,
  grid,
  Icon,
  Label,
  light,
  Link,
  row,
  Segmented,
  Tap,
  Theme,
  themeFor,
  HoldPage,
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
  const [look, setLook] = useState<"auto" | "light" | "dark">("auto");
  useEffect(() => { void storage.get("look").then((saved) => { if (saved === "light" || saved === "dark") setLook(saved); }).catch(() => undefined); }, []);
  const base = (look === "auto" ? system === "dark" : look === "dark") ? dark : light;
  // Alerts, keyboards, the calendar and the photo chooser are Apple's, and follow this.
  useEffect(() => { if (Platform.OS !== "web") Appearance.setColorScheme(look === "auto" ? "unspecified" : look); }, [look]);
  const [tab, setTab] = useState<Tab>("Today");
  /** Where closing Settings goes back to. */
  const beforeSettings = useRef<Tab>("Today");
  const c = themeFor(base, tab);
  const [dates, setDates] = useState<Record<Tab, string>>(() => ({
    Today: localDate(), Recovery: localDate(), Nutrition: localDate(),
    Training: localDate(), Coach: localDate(), Settings: localDate(),
  }));
  const selectedDate = dates[tab];
  const [recoveryStart, setRecoveryStart] = useState<string>();
  /** Nutrition was opened to log a weight. */
  const [weighing, setWeighing] = useState(false);
  const [held, setHeld] = useState(false);
  const setSelectedDate = (date: string) => setDates((current) => ({ ...current, [tab]: date }));
  const [refreshing, setRefreshing] = useState(true);  // until the saved server is read
  const [busy, setBusy] = useState(false),
    lock = useRef(false);
  const [note, setNote] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 4000);
    return () => clearTimeout(timer);
  }, [note]);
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
  const [messages, setMessages] = useState<{ title: string; reply: CoachReply }[]>(
    [],
  );
  /** The question on its way, shown in the chat before the answer arrives. */
  const [asking, setAsking] = useState("");
  const [draft, setDraft] = useState("");
  const [history, setHistory] = useState(false);
  const [capturing, setCapturing] = useState<{ how: "say" | "photo" } | null>(null);
  /** The conversation on screen, saved on the server under this name. */
  const [chatId, setChatId] = useState(newRequestId);
  const [chats, setChats] = useState<SavedChat[]>([]);
  /** Said or photographed in the Coach and not logged yet; "handed" once it is being changed in its own tab. */
  const [entry, setEntry] = useState<Entry | null>(null);
  const [handed, setHanded] = useState<Entry | { kind: "label" | "body_scan"; photos: string[] } | null>(null);
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [zeppToken, setZeppToken] = useState("");
  const [zeppUser, setZeppUser] = useState("");
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const loadSeq = useRef(0);
  const loading = useRef(0);
  const [syncing, setSyncing] = useState(false),
    syncLock = useRef(false),
    syncAgain = useRef(false);
  const background = useRef(false);
  const bluetoothBuffer = useRef<BluetoothReading[]>([]);
  const bluetoothUploading = useRef(false);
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
    } finally {
      bluetoothUploading.current = false;
    }
  }

  async function storePendingBluetooth() {
    // Taken out first: more readings arrive while this one is being stored.
    const taken = bluetoothBuffer.current.splice(0);
    try {
      const pending = JSON.parse((await storage.get("pendingBluetooth")) || "[]") as BluetoothReading[];
      await storage.set("pendingBluetooth", JSON.stringify([...pending, ...taken].slice(-5000)));
    } catch {
      bluetoothBuffer.current.unshift(...taken);
    }
  }

  function navigate(to: Tab, weigh = false) {
    setWeighing(weigh);
    if (to === "Settings" && tab !== to) beforeSettings.current = tab;
    if (draftTab.current !== to) setDates((current) => ({ ...current, [to]: localDate() }));
    setRecoveryStart(undefined);
    setHanded(null);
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
    if (!s) return;
    // Not through run(): that locks every input, and this fires each time the app is reopened.
    setRefreshing(true);
    setError("");
    reload(s)
      .catch((e) => setError(e instanceof Error ? e.message : "Could not refresh."))
      .finally(() => setRefreshing(false));
  }
  async function reload(s: Server, only?: Part[]) {
    // A partial load would discard a full one still on its way, so then ask for everything.
    const parts = data && !loading.current ? only : undefined;
    const seq = ++loadSeq.current;
    loading.current++;
    try {
      const snapshot = await load(s, parts);
      if (seq === loadSeq.current && config.current === s)
        setData((current) => (parts && current ? { ...current, ...snapshot } : snapshot));
    } finally {
      loading.current--;
    }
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
          setNote(zepp ? "Synced." : "Apple Health synced. Zepp was unavailable. It will retry on the next sync.");
      } catch (e) {
        if (config.current === s) {
          await reload(s).catch(() => undefined);
          setError(e instanceof Error ? e.message : "Could not sync.");
        }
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
    const seq = ++loadSeq.current;
    if (saved) {
      config.current = s;
      setUrl(s.url);
      setToken(s.token);
      setEditingServer(false);
      const cached = await readCache(s.url);
      if (cached) setData(cached);
      const enabled = ios && (await storage.get("background")) === s.url;
      const native = await configureNative(s, enabled);
      background.current = !!native && enabled;
      nativeLast = native?.last ?? null;
    }
    const snapshot = await load(s);
    const stamp = JSON.parse((await storage.get("lastSync")) || "null");
    if (!saved) {
      await storage.set("server", JSON.stringify(s));
      newChat();
      setChats([]);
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
    // At launch nothing is locked, so a save or another connection may already have newer data.
    if (saved && (seq !== loadSeq.current || config.current !== s)) return;
    setData(snapshot);
  }
  useEffect(() => {
    if (data && config.current) void writeCache(config.current.url, data).catch(() => undefined);
  }, [data]);
  // The strap streams only during a workout; upload whatever it sends.
  useEffect(() => {
    const stopListening = listenHeartRate((event) => {
      const now = new Date().toISOString();
      bluetoothBuffer.current.push({
        uuid: newRequestId(), metric: "heartRate", start: now, end: now,
        source: "Helio Bluetooth", unit: "bpm", value: event.bpm,
      });
      // A reading comes every second; the timer below sends what is left.
      if (bluetoothBuffer.current.length >= 30) void flushBluetooth().catch(() => { void storePendingBluetooth(); });
    });
    const uploadTimer = setInterval(() => {
      void flushBluetooth().catch(() => { void storePendingBluetooth(); });
    }, 60_000);
    return () => {
      clearInterval(uploadTimer);
      stopListening();
    };
  }, []);

  useEffect(() => {
    // Not through run(): the saved copy is on screen and stays usable while the server answers.
    void (async () => {
      try {
        const saved = await storage.get("server");
        if (!saved) return;
        const s: Server = JSON.parse(saved);
        await storage.set("server", saved).catch(() => undefined); // older versions let it into backups
        await connect(server(s.url, s.token), true);
        if (ios) void syncNow();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not reach the server.");
      } finally {
        setRefreshing(false);
      }
    })();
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
      // On resume, iPhone syncs and then reloads once; loading here too would fetch everything twice.
      if ((resumed || today !== previous) && !(resumed && ios && config.current)) refresh();
      clearTimeout(timer);
      const midnight = new Date();
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(checkDay, Math.max(100, midnight.getTime() - Date.now()));
    }
    checkDay();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        checkDay(true);
        if (ios && config.current) void syncNow();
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

  // Zepp is failing: make sure the Apple Health backup is on, and send it now.
  useEffect(() => {
    const s = config.current;
    if (!ios || !s || data?.zepp?.ok !== false) return;
    void (async () => {
      if (!background.current) {
        if (!(await configureNative(s, true))) return;
        background.current = true;
        await storage.set("background", s.url);
      }
      syncNow();
    })();
  }, [data?.zepp?.since]);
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
        await reload(s, changedBy(path));
      } catch {
        if (!create) clear?.();
        throw new Error(create ? "Saved, but refresh failed. Retry the same entry to refresh safely." : "Changes saved. Refresh to update this screen.");
      }
      pendingCreates.current.delete(key);
      clear?.();
      setNote(verb === "DELETE" ? "Deleted." : "Saved.");
    }, quiet);
  // After each question, entry or drafted plan, and on opening the tab: labels use tokens too.
  const [plansDrafted, setPlansDrafted] = useState(0);
  const planDrafted = useCallback(() => setPlansDrafted((count) => count + 1), []);
  const aiOn = Boolean(data?.zepp?.ai);
  useEffect(() => {
    if (tab !== "Coach" || !aiOn || !config.current) return;
    request<AiUsage>(config.current, "ai/usage").then(setUsage, () => setUsage(null));
  }, [tab, aiOn, messages, entry, plansDrafted]);
  const saved = Boolean(data?.zepp?.chats);
  const loadChats = () => request<SavedChat[]>(config.current!, "chats").then(setChats, () => undefined);
  useEffect(() => {
    if (tab === "Coach" && saved && config.current) void loadChats();
  }, [tab, saved, messages]);
  function newChat() {
    setHistory(false);
    setCapturing(null);
    setMessages([]);
    setChatId(newRequestId());
  }
  function openChat(id: string) {
    void run(async () => {
      setMessages(await request<typeof messages>(config.current!, `chats/${id}`));
      setChatId(id);
      setHistory(false);
    }, true);
  }
  function deleteChat(id: string) {
    void run(async () => {
      await request(config.current!, `chats/${id}`, {}, "DELETE");
      await loadChats();
      setNote("Chat deleted.");
    });
  }
  function saveZepp() {
    void run(async () => {
      if (!zeppToken.trim()) throw new Error("Paste your Zepp token.");
      const { daysToFetch } = await request<{ daysToFetch: number }>(
        config.current!, "zepp/login", { token: zeppToken.trim(), ...(zeppUser.trim() ? { userId: zeppUser.trim() } : {}) }, "PUT",
      );
      setZeppToken("");
      setZeppUser("");
      await reload(config.current!);
      setNote(daysToFetch ? `Zepp is connected. Fetching ${daysToFetch} missed ${daysToFetch === 1 ? "day" : "days"} in the background.` : "Zepp is connected.");
    });
  }
  /** Open what the Coach found in its own tab, filled in. */
  function handOver(found: NonNullable<typeof handed>) {
    const to = found.kind === "workout" ? "Training" : "Nutrition";
    navigate(to);
    setHanded(found);
    if ("photos" in found) return;
    if (draftTab.current !== to) setDates((current) => ({ ...current, [to]: found.date }));
    // Training keeps it until it is in the form, which may hold another workout.
    if (found.kind === "food") setEntry(null);
  }
  function ask(period?: "daily" | "weekly", spoken?: string) {
    void run(async () => {
      const message = (spoken ?? question).trim();
      if (!period && !message) throw new Error("Enter a question.");
      const title = period ? (period === "weekly" ? "Weekly review" : "Daily report") : message;
      setHistory(false);
      setCapturing(null);
      setAsking(title);
      if (!period) setQuestion("");
      // Older servers refuse the extra fields.
      const extra = saved ? { chatId } : {};
      const reply = await (period
        ? request<CoachReply>(config.current!, "reports", { period, timeZone: zone(), ...extra })
        : streamChat(config.current!, {
          message, timeZone: zone(), ...extra,
          ...(data?.zepp?.ai ? { history: messages.slice(0, 6).reverse().map((m) => ({ question: m.title, answer: m.reply.text.slice(0, 8000) })) } : {}),
        }, (words) => setDraft((so) => so + words))
      ).catch((failure) => {
        if (!period) setQuestion(message); // give the words back to send again
        throw failure;
      }).finally(() => { setAsking(""); setDraft(""); });
      setMessages([{ title, reply }, ...messages]);
    }, true);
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
      {tabs.filter((name) => name !== "Settings").map((name) => {
        const selected = tab === name,
          color = selected ? c.accent : c.muted;
        return (
          <Tap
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
              backgroundColor: selected && desktop ? c.fill : "transparent",
            }}
          >
            <Icon name={name} color={color} />
            <Label
              color={color}
              size={desktop ? 15 : width < 370 ? 9 : 10}
              bold
              line
              maxScale={1.3}
            >
              {name}
            </Label>
          </Tap>
        );
      })}
    </View>
  );
  const today = (
    <Today
      loadPlan={data?.zepp?.plans ? () => request<Week | null>(config.current!, "plans/approved?timeZone=" + encodeURIComponent(zone())) : undefined}
      morning={data?.zepp?.daily && data.zepp.ai && config.current ? <MorningPlan server={config.current} date={selectedDate} fresh={data.days} /> : undefined}
      data={data}
      syncing={syncing || refreshing}
      date={selectedDate}
      setDate={setSelectedDate}
      open={navigate}
      last={last}
    />
  );
  const current = config.current;
  const roundButton = { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: c.panel } as const;
  const linked = !!data && current?.url === url && current.token === token;

  return (
    <Theme.Provider value={c}>
      <Busy.Provider value={busy}>
      <Fail.Provider value={(message) => { setNote(""); setError(message); scroll.current?.scrollTo({ y: 0, animated: true }); }}>
        <SafeAreaView
          edges={desktop ? ["top", "right", "bottom", "left"] : ["top", "right", "left"]}
          style={{
            flex: 1,
            backgroundColor: c.bg,
            flexDirection: desktop ? "row" : "column",
          }}
        >
          <StatusBar barStyle={base === dark ? "light-content" : "dark-content"} />
          {desktop && nav}
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={ios ? "padding" : undefined}
          >
            <HoldPage.Provider value={setHeld}>
            <ScrollView
              ref={scroll}
              scrollEnabled={!held}
              // A chat keeps its latest message in view.
              onContentSizeChange={() => { if (tab === "Coach" && !history && (messages.length || asking)) scroll.current?.scrollToEnd(); }}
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
                  <Label size={32} bold line maxScale={1.6}>{tab}</Label>
                </View>
                {(busy || syncing || refreshing) && <ActivityIndicator color={c.accent} />}
                {current && (
                  <Tap
                    accessibilityRole="button"
                    accessibilityLabel="Refresh data"
                    onPress={refresh}
                    style={roundButton}
                  >
                    <Icon name="Refresh" color={c.ink} />
                  </Tap>
                )}
                <Tap
                  accessibilityRole="button"
                  accessibilityLabel={tab === "Settings" ? "Close settings" : "Settings"}
                  onPress={() => navigate(tab === "Settings" ? beforeSettings.current : "Settings")}
                  style={roundButton}
                >
                  <Icon name={tab === "Settings" ? "Close" : "Settings"} color={c.ink} />
                </Tap>
              </View>
              {!!note && (
                <Label color={c.accent} bold>
                  {note}
                </Label>
              )}
              {!!error && (tab !== "Coach" || history) && (
                <Label color={c.error} bold>
                  {error}
                </Label>
              )}
              {data?.zepp?.ok === false && (
                <View style={grid}><Card>
                  <Label color={c.error} bold>{data.zepp.message}</Label>
                  <Label muted size={13}>
                    Showing Apple Health where Zepp is missing
                    {data.zepp.since ? ", since " + new Date(data.zepp.since).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) + "." : "."}
                  </Label>
                  {data.zepp.login && tab !== "Settings" && <Link title="Open Settings to update the token" action={() => navigate("Settings")} />}
                </Card></View>
              )}
              {tab === "Settings" ? (
                <>
                  {linked && (
                    <View style={grid}>
                      <Targets data={data} save={save} />
                    </View>
                  )}
                  <View style={grid}>
                    <Card title="Appearance">
                      <Segmented value={look} options={[["auto", "Automatic"], ["light", "Light"], ["dark", "Dark"]]} set={(value) => { setLook(value); void storage.set("look", value); }} />
                    </Card>
                    <Card title="Server">
                      {config.current && !editingServer ? (
                        <>
                          <Label bold>{config.current.url}</Label>
                          <Label muted>Connected.</Label>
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
                    {data?.zepp?.login && (
                      <Card title="Zepp">
                        <Label muted>{data.zepp.ok ? "Connected. Paste a new token here when this one expires." : "Paste a new token to reconnect."}</Label>
                        <Field title="Token" value={zeppToken} set={setZeppToken} secret placeholder="apptoken" />
                        <Field title="User ID" value={zeppUser} set={setZeppUser} number placeholder="Only for a different account" />
                        <Label muted size={13}>On a computer, sign in at user.huami.com/privacy/index.html and copy the “apptoken” cookie. The token is checked with Zepp, then stored encrypted on your server.</Label>
                        <Button title="Check and save" action={saveZepp} />
                      </Card>
                    )}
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
                              ? "Last synced " + new Date(last).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
                              : "Not synced yet"}
                          </Label>
                          <Label muted size={13}>Read-only. If something is missing, check permissions in the Health app.</Label>
                          <Button
                            secondary
                            title="Request access"
                            action={() =>
                              void run(async () => {
                                await requestReadAccess();
                                setNote(
                                  "Access requested. Data syncs the next time you open the app.",
                                );
                              })
                            }
                          />
                          {linked ? (
                            <>
                              {syncing && <Label muted>Syncing…</Label>}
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
                                The app also syncs each time you open it.
                              </Label>
                            </>
                          ) : (
                            <Label muted>Connect the server to sync.</Label>
                          )}
                        </>
                      )}
                    </Card>
                  </View>
                </>
              ) : tab === "Today" || !data ? (
                today
              ) : tab === "Recovery" ? (
                <Recovery recoveryStart={recoveryStart} setRecoveryStart={setRecoveryStart} data={data} date={selectedDate} setDate={setSelectedDate} />
              ) : tab === "Training" ? (
                <Training draftTabRef={draftTab} data={data} save={save} date={selectedDate} setDate={setSelectedDate} hear={packets(() => config.current!).hear} review={(id, explain) => request(config.current!, `workouts/${id}/review?timeZone=${encodeURIComponent(zone())}&explain=${explain}`)} incoming={handed?.kind === "workout" ? handed.workout : null} taken={() => { setHanded(null); setEntry(null); }} loadPlan={data.zepp?.plans ? () => request<Week | null>(config.current!, "plans/approved?timeZone=" + encodeURIComponent(zone())) : undefined} scrollToTop={() => scroll.current?.scrollTo({ y: 0, animated: true })} />
              ) : tab === "Nutrition" ? (
                <Nutrition scans={data.zepp?.body && data.zepp.ai && config.current ? <BodyScans server={config.current} photos={handed?.kind === "body_scan" ? handed.photos : undefined} taken={() => setHanded(null)} toTop={() => scroll.current?.scrollTo({ y: 0, animated: true })} /> : undefined} review={data.zepp?.daily && data.zepp.ai && config.current ? <FoodReview server={config.current} date={selectedDate} logged={JSON.stringify(data.meals.filter((meal) => meal.date === selectedDate))} /> : undefined} weigh={weighing || handed?.kind === "body_scan"} draftTabRef={draftTab} data={data} save={save} date={selectedDate} setDate={setSelectedDate} searchFoods={(query) => searchNutritionFoods(config.current!, query)} packets={packets(() => config.current!)} incoming={handed?.kind === "food" ? handed : handed?.kind === "label" ? { photos: handed.photos } : null} scrollToTop={() => scroll.current?.scrollTo({ y: 0, animated: true })} />
              ) : (
                <>
                  <View style={{ ...row, gap: 24, justifyContent: "flex-end" }}>
                    {saved && <Link title={history ? "Back to chat" : "Past chats"} action={() => setHistory(!history)} />}
                    <Link title="New chat" action={newChat} />
                  </View>
                  {history ? (
                    chats.some(({ id }) => id !== chatId) ? <View style={grid}><Chats chats={chats.filter(({ id }) => id !== chatId)} open={openChat} remove={deleteChat} /></View> : <Label muted>No earlier chats.</Label>
                  ) : <>
                    {data.zepp?.ai && data.zepp.plans && !messages.length && !asking && config.current && <PlanCard server={config.current} zone={zone()} goals={data.goals} workouts={data.workouts} setGoal={() => navigate("Settings")} toTop={() => scroll.current?.scrollTo({ y: 0, animated: false })} drafted={planDrafted} train={() => navigate("Training")} trained={data.workouts.some((workout) => workout.date === localDate() && !!workout.exercises?.length)} />}
                    <ChatThread messages={messages} asking={asking} draft={draft} send={(text) => ask(undefined, text)} report={ask} />
                    {entry && <View style={grid}><EntryCard key={JSON.stringify(entry)} entry={entry} data={data} save={save} done={() => setEntry(null)} change={handOver} /></View>}
                    {capturing && data.zepp?.capture && !entry && <CoachCapture start={capturing} close={() => setCapturing(null)} data={data} hear={packets(() => config.current!).hear} found={setEntry} label={(photos) => handOver({ kind: "label", photos })} scan={(photos) => handOver({ kind: "body_scan", photos })} ask={(text) => ask(undefined, text)} />}
                    {!messages.length && !asking && <>
                      {!data.zepp?.ai && <Label muted size={12}>AI is off on your server, so answers show your numbers only.</Label>}
                    </>}
                  </>}
                </>
              )}
            </ScrollView>
            </HoldPage.Provider>
            {tab === "Coach" && data && !history && <>
              {!!error && <View style={{ paddingHorizontal: 16 }}><Label color={c.error} bold>{error}</Label></View>}
              <Composer value={question} set={setQuestion} send={() => ask()} usage={aiOn ? usage : null} attach={data.zepp?.capture ? (how) => setCapturing({ how }) : undefined} />
            </>}
          </KeyboardAvoidingView>
          {!desktop && <SafeAreaView edges={["bottom"]} style={{ backgroundColor: c.panel }}>{nav}</SafeAreaView>}
        </SafeAreaView>
      </Fail.Provider>
      </Busy.Provider>
    </Theme.Provider>
  );
}
