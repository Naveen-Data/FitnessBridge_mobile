import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import type { NutritionFood, packets, Snapshot } from "./data";
import { brandText, facts, kcalOf, labelMicros, lastMeal, Meal, mealName, MealType, mealTypeAt, mealTypes, microLabel, microParts, per100, plateFrom, PlateItem, portionOf, recentFoods, step, toItem, usualNames } from "./foods";
import { DatePicker, FoodSummary, History } from "./insights";
import { DatedProps, numeric } from "./logs";
import { codeIn, noCode, Photos, Scanner, systemScan } from "./scan";
import { canPickPhotos, pickPhotos } from "../health";
import { Say } from "./voice";
import { Busy, Button, Card, confirm, Fail, Field, fmt, grid, Icon, Label, Link, row, Segmented, Tap, Theme, Waiting } from "./ui";
import { readMealDraft, writeMealDraft } from "./cache";

type Props = DatedProps & { searchFoods: (query: string) => Promise<NutritionFood[]>; packets: ReturnType<typeof packets>; scrollToTop: () => void;
  /** Handed over from the Coach: foods to change before logging, or photos of a packet. */
  incoming?: { mealType?: MealType; items?: PlateItem[]; missing?: string[]; photos?: string[] } | null;
  /** The coach on this day's food. */
  review?: React.ReactNode;
  /** Body composition scans, under Trends. */
  scans?: React.ReactNode;
  /** Opened to log a weight, which is under Trends. */
  weigh?: boolean };
/** Helps dictation with names it would otherwise mishear. */
export const foodWords = "roti,chapati,paratha,naan,phulka,dosa,idli,vada,sambar,rasam,upma,poha,pongal,uttapam,dal,dal tadka,dal makhani,rajma,chole,chana,paneer,palak paneer,curd,raita,lassi,buttermilk,ghee,khichdi,biryani,pulao,jeera rice,sabzi,aloo gobi,bhindi,baingan bharta,kadhi,pakora,samosa,chutney,pickle,papad,halwa,kheer,ladoo,chikki,besan chilla,sprouts,makhana,tofu,oats,muesli,whey protein,peanut butter,egg bhurji,omelette,chicken curry,tandoori chicken,fish curry,keema,ragi,jowar,bajra,katori".split(",");
const cap = (word: string) => word[0].toUpperCase() + word.slice(1);
const macroKeys = [["calories", "Calories (kcal)"], ["protein", "Protein (g)"], ["carbs", "Carbs (g)"], ["fat", "Fat (g)"], ["fiber", "Fiber (g)"]] as const;
const optional = (value?: string) => (value?.trim() ? numeric(value) : null);
const wrap = { ...row, flexWrap: "wrap" } as const;

const amountText = (value: number | null) => (value != null && value > 0 && value < 1 ? String(Number(value.toFixed(2))) : fmt(value));

/** The plate as the server stores it. */
export const ingredientsOf = (items: PlateItem[], portions?: boolean) =>
  items.map(({ food, grams, preparation, servingG, servingName }) => ({
    name: food.name, quantity: numeric(grams), preparation,
    source: food.provider, sourceId: food.sourceId, nutrientsPer100g: food.nutrients,
    ...(portions && servingG ? { servingG, servingName } : {}),
  }));

/** All that is known about one food, per 100 g and in the amount eaten. */
function FoodFacts({ food, grams }: { food: NutritionFood; grams: number }) {
  const c = React.useContext(Theme);
  const code = food.sourceId.startsWith("barcode:") ? food.sourceId.slice(8) : food.provider === "open_food_facts" ? food.sourceId : "";
  const about = [
    brandText(food.brand), food.servingG && food.servingG !== 100 ? `Serving ${fmt(food.servingG)} g` : "", code ? "Barcode " + code : "",
    "Source: " + ({ custom: "your foods", open_food_facts: "Open Food Facts", usda: "USDA", indb: "Indian food database" }[food.provider] ?? food.provider),
  ].filter(Boolean).join(" · ");
  const cells = (name: string, per100g: string, amount: string, part = false, head = false) =>
    <View key={name} accessible style={{ flexDirection: "row", paddingVertical: 6, borderBottomWidth: 1, borderColor: c.border }}>
      <View style={{ flex: 1.3 }}><View style={{ paddingLeft: part ? 14 : 0 }}><Label size={13} muted={head || part} bold={!head && !part}>{name}</Label></View></View>
      {[per100g, amount].map((text, index) => <View key={index} style={{ flex: 1, alignItems: "flex-end" }}><Label size={13} muted={head || !index} line>{text}</Label></View>)}
    </View>;
  return <View style={{ backgroundColor: c.soft, borderRadius: 12, padding: 12 }}>
    {cells("", "Per 100 g", grams > 0 ? `In ${fmt(grams)} g` : "Your amount", false, true)}
    {facts(food.nutrients, grams).map(({ name, unit, part, per100: value, amount }) =>
      cells(name, value == null ? "not listed" : `${amountText(value)} ${unit}`, amount == null ? "—" : `${amountText(amount)} ${unit}`, part))}
    <View style={{ paddingTop: 8 }}><Label muted size={12}>{about}</Label></View>
  </View>;
}

type Editing = { id: number; date: string } | null;
type MealDraft = { date: string; mealType: MealType; items: PlateItem[]; name: string; note: string; details: boolean; editing: Editing; panel: "quick" | "custom" | null; values: Record<string, string>; unmatched: string[]; query: string; weight: string };
/** Clears the plate now on screen: a save can finish after the tab was left and opened again. */
let clearOnScreen = () => {};

export function Nutrition({ draftTabRef, data, save, date, setDate, searchFoods, packets, scrollToTop, incoming, weigh, review, scans }: Props) {
  const c = React.useContext(Theme), fail = React.useContext(Fail), busy = React.useContext(Busy);
  const [view, setView] = useState<"log" | "trends">(weigh ? "trends" : "log");
  // Foods handed over from the Coach join an unsaved plate, but not one that is a logged meal being edited.
  const [draft] = useState(() => {
    const saved = readMealDraft<MealDraft>();
    return incoming?.items && saved?.editing ? undefined : saved;
  });
  const [mealType, setMealType] = useState<MealType>(() => incoming?.mealType ?? draft?.mealType ?? mealTypeAt(new Date().getHours()));
  const [items, setItems] = useState<PlateItem[]>(() => [...(draft?.items ?? []), ...(incoming?.items ?? [])]);
  const [name, setName] = useState(draft?.name ?? "");
  const [note, setNote] = useState(draft?.note ?? "");
  const [details, setDetails] = useState(draft?.details ?? false);
  const [editing, setEditing] = useState<Editing>(draft?.editing ?? null);
  const [panel, setPanel] = useState<"quick" | "custom" | null>(draft?.panel ?? null);
  const [values, setValues] = useState<Record<string, string>>(draft?.values ?? {});
  const [saying, setSaying] = useState(false);
  /** Said, but not in any food list. */
  const [unmatched, setUnmatched] = useState<string[]>(incoming?.missing ?? draft?.unmatched ?? []);
  const [camera, setCamera] = useState<"code" | "fill" | "label" | null>(null);
  const [working, setWorking] = useState("");
  // The last packet scanned, so its label can be photographed when nobody knows it or its values are wrong.
  const [packet, setPacket] = useState<{ code: string; sourceId: string; food: NutritionFood | null } | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  /** Photos the form was read from; kept when reading fails so they need not be taken again. */
  const [shots, setShots] = useState<string[]>([]);
  const [portionFor, setPortionFor] = useState<number | null>(null);
  const [othersFor, setOthersFor] = useState<number | null>(null);
  const [portionName, setPortionName] = useState("");
  const [query, setQuery] = useState(draft?.query ?? "");
  const [search, setSearch] = useState<{ text: string; results: NutritionFood[]; error: string }>({ text: "", results: [], error: "" });
  const [more, setMore] = useState(false);
  const [allRecent, setAllRecent] = useState(false);
  const [openMeal, setOpenMeal] = useState<number | null>(null);
  /** The food whose nutrients are open: its place on the plate, or its meal and place there. */
  const [factsFor, setFactsFor] = useState("");
  const [weight, setWeight] = useState(draft?.weight ?? "");

  const hasDraft = Boolean(editing || saying || items.length || name || note || query || weight || Object.values(values).some(Boolean));
  useEffect(() => {
    if (!hasDraft) return;
    draftTabRef.current = "Nutrition";
    return () => { draftTabRef.current = null; };
  }, [draftTabRef, hasDraft]);

  const unsaved = Boolean(editing || items.length || name || note || Object.values(values).some(Boolean));
  const keep = unsaved || Boolean(query || weight);
  useEffect(() => {
    writeMealDraft(keep ? { date, mealType, items, name, note, details, editing, panel, values, unmatched, query, weight } satisfies MealDraft : undefined);
  }, [keep, date, mealType, items, name, note, details, editing, panel, values, unmatched, query, weight]);
  // A kept meal goes back to its own day; the Coach has already chosen the day for what it hands over.
  const restored = useRef(draft && !incoming && (draft.editing || draft.items.length || draft.name || draft.note || Object.values(draft.values).some(Boolean)) ? draft.date : null);
  useEffect(() => {
    const day = restored.current;
    restored.current = null;
    if (day) setDate(day);
  });

  // Search while typing. Each reply is kept with its words, so a slow earlier one never shows.
  const latest = useRef(searchFoods);
  useEffect(() => { latest.current = searchFoods; });
  const wanted = query.trim();
  /** A barcode number typed instead of a name. */
  const typedCode = data.zepp?.barcodes && /^\d{8,14}$/.test(wanted.replace(/\s/g, "")) ? wanted.replace(/\s/g, "") : "";
  useEffect(() => {
    if (wanted.length < 2 || typedCode) return;
    let stale = false;
    const timer = setTimeout(() => {
      latest.current(wanted).then(
        (found) => { if (!stale) setSearch({ text: wanted, results: found, error: "" }); },
        (error) => { if (!stale) setSearch({ text: wanted, results: [], error: error instanceof Error ? error.message : "Food search failed." }); },
      );
    }, 400);
    return () => { stale = true; clearTimeout(timer); };
  }, [wanted, typedCode]);
  const answered = wanted.length >= 2 && search.text === wanted;
  const results = answered ? search.results : [];
  const status = wanted.length < 2 || typedCode ? "" : !answered ? "Searching…" : search.error || (results.length ? "" : "No foods found. Try fewer words, or create it below.");

  const list = data.meals.filter((meal) => meal.date === date);
  const recent = recentFoods(data.meals);
  const previous = lastMeal(data.meals, mealType);
  const total = items.reduce((sum, item) => sum + (kcalOf(item) ?? 0), 0);
  const defaultName = mealName(items, data.meals, date, mealType);

  /** Typed values stay as typed and only change meaning; values read from a photo are shown for the other amount. */
  function switchColumn(per: "100" | "serving") {
    const size = Number((values.servingG || "").replace(",", ".")), now = values.per === "100" ? "100" : "serving";
    if (per === now) return;
    const convert = (text?: string) => {
      const value = Number((text || "").replace(",", "."));
      return text?.trim() && Number.isFinite(value) ? String(Math.round(value * (per === "100" ? 100 / size : size / 100) * 100) / 100) : text || "";
    };
    const keys = shots.length && size > 0 ? [...macroKeys.map(([key]) => key), ...labelMicros] : [];
    setValues({ ...values, per, ...Object.fromEntries(keys.map((key) => [key, convert(values[key])])) });
  }
  /** The new food in the amount its values were not entered for, to compare with the packet's other column. */
  const otherColumn = (() => {
    const typed = (key: string) => (values[key]?.trim() ? Number(values[key].replace(",", ".")) : NaN);
    const size = typed("servingG"), toHundred = values.per !== "100";
    if (!(size > 0) || size === 100) return "";
    const parts = macroKeys.filter(([key]) => Number.isFinite(typed(key))).map(([key]) =>
      `${fmt(typed(key) * (toHundred ? 100 / size : size / 100))} ${key === "calories" ? "kcal" : "g " + key}`);
    return parts.length ? `${toHundred ? "Per 100 g" : `Per ${values.servingName || "serving"} (${fmt(size)} g)`}: ${parts.join(" · ")}` : "";
  })();

  const clearLabel = () => { setWarnings([]); setShots([]); setMore(false); };
  function reset() {
    setItems([]); setName(""); setNote(""); setDetails(false); setEditing(null);
    setPanel(null); setValues({}); setQuery(""); setPortionFor(null); setFactsFor(""); setUnmatched([]); setOthersFor(null); setSaying(false); setPacket(null); clearLabel();
    setMealType(mealTypeAt(new Date().getHours()));
  }
  useEffect(() => { clearOnScreen = reset; });
  function add(item: PlateItem) {
    setItems((current) => [...current, item]);
    setQuery("");
  }
  const change = (index: number, update: Partial<PlateItem>) =>
    setItems((current) => current.map((item, i) => (i === index ? { ...item, ...update } : item)));

  function body(extra: Record<string, unknown>) {
    return {
      date: editing?.date || date, mealType, notes: note.trim(),
      calories: null, protein: null, carbs: null, fat: null, fiber: null,
      ...extra,
    };
  }
  function send(payload: () => unknown) {
    save(editing ? `nutrition/${editing.id}` : "nutrition", payload, () => { writeMealDraft(); clearOnScreen(); }, editing ? "PUT" : undefined);
  }
  function logPlate() {
    send(() => body({
      name: name.trim() || defaultName,
      ingredients: ingredientsOf(items, data.zepp?.portions),
    }));
  }
  function logQuick() {
    send(() => {
      const macros = Object.fromEntries(macroKeys.map(([key]) => [key, optional(values[key])]));
      if (macros.calories == null) throw new Error("Enter the calories.");
      return body({ ...macros, name: name.trim() || cap(mealType) + " (quick add)", ingredients: [] });
    });
  }
  /** Take the latest helping of this food off the plate. */
  const unplate = (food: NutritionFood) => {
    setFactsFor("");
    setItems((current) => {
      const last = current.map((item) => item.food.sourceId).lastIndexOf(food.sourceId);
      return current.filter((_, index) => index !== last);
    });
  };
  /** A packet or a recipe usually gives values per portion, so convert them to per 100 g. */
  function createFood(log: boolean) {
    const size = optional(values.servingG);
    const value = (key: string) => per100(optional(values[key]), size, values.per);
    const profile = { caloriesKcal: value("calories"), proteinG: value("protein"), carbsG: value("carbs"), fatG: value("fat"), fiberG: value("fiber"),
      micronutrients: Object.fromEntries(labelMicros.flatMap((key) => { const amount = value(key); return amount == null ? [] : [[key, amount]]; })) };
    const title = (values.name || "").trim();
    const brand = (values.brand || "").trim() || null, barcode = (values.barcode || "").replace(/\s/g, "");
    const sourceId = barcode ? "barcode:" + barcode.replace(/^0+/, "") : title.toLowerCase();
    save("nutrition/foods", () => {
      if (!title) throw new Error("Enter the food's name.");
      if (barcode && !/^\d{8,14}$/.test(barcode)) throw new Error("A barcode has 8 to 14 digits.");
      return { name: title, nutrientsPer100g: profile, ...(brand ? { brand } : {}), ...(barcode ? { barcode } : {}), ...(data.zepp?.portions && size ? { servingG: size } : {}) };
    }, () => {
      // Corrected values replace the ones the scan put on the plate.
      if (packet?.food) unplate(packet.food);
      if (log) add({
        food: { id: "custom:" + sourceId, provider: "custom", sourceId, name: title, brand, basis: "per_100g", servingG: size, nutrients: profile },
        grams: String(size || 100), preparation: "as entered", ...(size ? { servingG: size, servingName: values.servingName || "serving" } : {}),
      });
      setValues({});
      setPanel(null);
      setPacket(null);
      clearLabel();
    });
  }
  /** The packet just scanned, while it is still on the plate. */
  const scanned = items.some((item) => item.food.sourceId === packet?.food?.sourceId) ? packet?.food : null;
  const fillBarcode = (barcode: string) => { setCamera(null); setValues((current) => ({ ...current, barcode })); };
  /** Look a packet up, or only fill in the number of the food being entered. */
  async function scan(use: "code" | "fill" = "code") {
    if (!(await systemScan((code) => void (use === "fill" ? fillBarcode(code) : findPacket(code)), () => fail("That code has no product number in it. Scan the striped barcode, or type the number under it.")))) setCamera(use);
  }
  /** The same from photos already taken. Without a barcode, a packet's photos are read as its label. */
  async function fromGallery(use: "code" | "fill" = "code") {
    try {
      const picked = await pickPhotos(use === "fill" ? 1 : 3), code = codeIn(picked);
      if (!picked.length) return;
      if (code) { if (use === "fill") fillBarcode(code); else await findPacket(code); }
      else if (use === "code" && data.zepp?.ai) await readPacket(picked.map((photo) => photo.image));
      else fail(noCode);
    } catch (e) {
      fail(e instanceof Error ? e.message : "The photo could not be opened.");
    }
  }
  async function findPacket(code: string) {
    setCamera(null);
    clearLabel();
    setWorking("Looking up the barcode…");
    try {
      const { sourceId, food } = await packets.find(code);
      setPacket({ code, sourceId, food });
      if (food) {
        setPanel(null);
        // The amount used last time, with the values as they are known now.
        add({ grams: String(portionOf(food).servingG || 100), preparation: "as entered", ...portionOf(food),
          ...recent.find((item) => item.food.provider === food.provider && item.food.sourceId === food.sourceId), food });
      } else {
        setValues({ barcode: code });
        setPanel("custom");
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : "The barcode could not be looked up.");
    } finally {
      setWorking("");
    }
  }
  async function readPacket(photos: string[]) {
    setCamera(null);
    setShots(photos);
    setPanel("custom");
    setWorking("Reading the label… this can take half a minute.");
    try {
      const { warnings: notes, name: title, brand, per, servingG, servingName, barcode, micronutrients, ...macros } = await packets.read(photos);
      const text = (value: number | null) => (value == null ? "" : String(value));
      setValues({
        name: title, brand: brand || "", per, servingG: text(servingG), servingName: servingName || "",
        // The photo's number beats one left in the form, which may be from the packet before.
        barcode: packet?.code || barcode || values.barcode || "",
        ...Object.fromEntries(macroKeys.map(([key]) => [key, text(macros[key])])),
        ...Object.fromEntries(labelMicros.map((key) => [key, text(micronutrients?.[key] ?? null)])),
      });
      setMore(Object.keys(micronutrients || {}).length > 0);
      setWarnings(["Check these against the packet before saving.", ...notes]);
    } catch (e) {
      fail(e instanceof Error ? e.message : "The label could not be read.");
    } finally {
      setWorking("");
    }
  }
  const firstPhotos = useRef(incoming?.photos);
  useEffect(() => {
    const photos = firstPhotos.current;
    firstPhotos.current = undefined;
    if (photos) void Promise.resolve().then(() => readPacket(photos));
  });
  async function findSpoken(text: string) {
    setWorking("Finding your foods…");
    try {
      const usual = recentFoods(data.meals, 30);
      const { plate, missing } = plateFrom(await packets.spoken(text, usualNames(usual)), usual);
      setItems((current) => [...current, ...plate]);
      setUnmatched(missing);
      setSaying(false);
    } catch (e) {
      fail(e instanceof Error ? e.message : "The foods could not be found.");
    } finally {
      setWorking("");
    }
  }
  /** Clear and Cancel ask first when there is a plate to lose. */
  function discard() {
    if (!editing && !items.length) return reset();
    confirm(editing ? "Discard your changes?" : "Clear this meal?", editing ? "Discard" : "Clear", reset);
  }
  function edit(meal: Meal) {
    if (!unsaved) return openForEdit(meal);
    confirm("Replace your unsaved meal?", "Replace", () => openForEdit(meal), "What is under Add food has not been logged.");
  }
  function openForEdit(meal: Meal) {
    reset();
    setEditing({ id: meal.id, date: meal.date });
    setMealType(meal.mealType || "snack");
    setName(meal.name);
    setNote(meal.notes || "");
    setDetails(true);
    if (meal.ingredients?.length) setItems(meal.ingredients.map(toItem));
    else {
      setPanel("quick");
      setValues(Object.fromEntries(macroKeys.map(([key]) => [key, meal[key] == null ? "" : String(meal[key])])));
    }
    scrollToTop();
  }

  /** Tapping a food opens or closes everything known about it. */
  const factsToggle = (key: string, children: React.ReactNode) =>
    <Tap accessibilityRole="button" accessibilityState={{ expanded: factsFor === key }} onPress={() => setFactsFor(factsFor === key ? "" : key)}>
      {children}
      <Label bold size={12} color={c.accent}>{factsFor === key ? "Hide nutrients" : "All nutrients"}</Label>
    </Tap>;
  const link = (label: string, action: () => void) =>
    <Link title={label} action={action} />;
  const foodRow = (item: PlateItem, detail: string) =>
    <Tap key={item.food.provider + ":" + item.food.sourceId} accessibilityRole="button" accessibilityLabel={"Add " + item.food.name} onPress={() => add(item)}
      style={{ ...row, justifyContent: "space-between", paddingVertical: 9, borderBottomWidth: 1, borderColor: c.border }}>
      <View style={{ flex: 1 }}><Label bold>{item.food.name}{brandText(item.food.brand) ? " · " + brandText(item.food.brand) : ""}</Label><Label muted size={12}>{detail}</Label></View>
      <Icon name="Plus" color={c.accent} />
    </Tap>;

  return (
    <>
      <Segmented value={view} set={setView} options={[["log", "Log"], ["trends", "Trends"]]} />
      <DatePicker value={date} set={setDate} />
      {view === "log" ? <>
        <View style={grid}>
          <Card wide>
            {data.goals.calories && !data.meals.some((meal) => meal.date === date) && !data.days.find((item) => item.date === date)?.calories
              // Nothing eaten yet: one line, so that adding food is on screen.
              ? <Label bold size={17}>{fmt(Math.round(data.days.find((item) => item.date === date)?.targets?.calories ?? data.goals.calories))} kcal to go{data.goals.protein ? ` · ${fmt(data.goals.protein)} g protein` : ""}</Label>
              : <FoodSummary data={data} date={date} />}
            {!data.goals.calories && <Label muted size={12}>Choose a goal in Settings and log your weight once to see what is left.</Label>}
          </Card>
          {review}
          <Card title={editing ? "Edit meal" : "Add food"} wide><Busy.Provider value={busy || !!working}>
            {panel !== "quick" && !saying && <>
              <View style={{ ...row, gap: 8 }}>
                <View style={{ flex: 1 }}><Field title="Search foods" hideTitle value={query} set={setQuery} placeholder={data.zepp?.barcodes ? "Food or barcode" : "Search foods"} /></View>
                {data.zepp?.spoken && <Button secondary iconOnly icon="Mic" title="Say what you ate" action={() => setSaying(true)} />}
                {data.zepp?.barcodes && <Button secondary iconOnly icon="Barcode" title="Scan a packet" action={() => void scan()} />}
              </View>
              {data.zepp?.barcodes && canPickPhotos() && !query.trim() && link("Use a packet photo from your gallery", () => void fromGallery())}
              {!!typedCode && <Button secondary title={"Look up barcode " + typedCode} action={() => { setQuery(""); void findPacket(typedCode); }} />}
              {!!status && <Label muted>{status}</Label>}
              {results.map((food) => foodRow(
                recent.find((item) => item.food.provider === food.provider && item.food.sourceId === food.sourceId)
                  ?? { food, grams: String(portionOf(food).servingG || 100), preparation: "as entered", ...portionOf(food) },
                `${food.nutrients.caloriesKcal == null ? "calories unknown" : fmt(food.nutrients.caloriesKcal) + " kcal"}${food.nutrients.proteinG == null ? "" : " · " + fmt(food.nutrients.proteinG) + " g protein"} per 100 g · ${food.provider.replace(/_/g, " ")}`,
              ))}
            </>}
            <Segmented value={mealType} set={setMealType} options={mealTypes.map((type) => [type, cap(type)] as const)} />

            {items.map((item, index) => <View key={item.food.provider + ":" + item.food.sourceId + ":" + index} style={{ gap: 7, paddingBottom: 10, borderBottomWidth: 1, borderColor: c.border }}>
              <View style={{ ...row, justifyContent: "space-between" }}>
                <View style={{ flex: 1 }}>{factsToggle("plate:" + index, <><Label bold>{item.food.name}</Label>
                  <Label muted size={12}>{kcalOf(item) == null ? "calories unknown" : fmt(Math.round(kcalOf(item)!)) + " kcal"}{item.servingG ? ` · ${fmt(Number(item.grams) / item.servingG)} × ${item.servingName} (${fmt(item.servingG)} g)` : ""}</Label></>)}</View>
                <Link icon="Close" title={"Remove " + item.food.name} action={() => { setFactsFor(""); setItems((current) => current.filter((_, i) => i !== index)); setPortionFor(null); setOthersFor(null); }} />
              </View>
              <View style={{ ...row, alignItems: "flex-end" }}>
                <Button secondary iconOnly icon="Minus" title="Less" action={() => change(index, { grams: step(item, -1) })} />
                <Field title="Grams" number value={item.grams} set={(grams) => change(index, { grams })} />
                <Button secondary iconOnly icon="Plus" title="More" action={() => change(index, { grams: step(item, 1) })} />
              </View>
              {!!item.said && <Label muted size={12}>You said “{item.said}”</Label>}
              {!!item.others?.length && (othersFor === index
                ? <View>{item.others.map((food) => <Link key={food.provider + food.sourceId} title={`${food.name}${food.nutrients.caloriesKcal == null ? "" : " · " + fmt(food.nutrients.caloriesKcal) + " kcal per 100 g"}`} action={() => {
                    change(index, { food, servingG: undefined, servingName: undefined, ...portionOf(food), others: [item.food, ...item.others!.filter((other) => other !== food)] });
                    setOthersFor(null);
                  }} />)}</View>
                : link("Not this food? Choose another", () => setOthersFor(index)))}
              {factsFor === "plate:" + index && <FoodFacts food={item.food} grams={Number(item.grams)} />}
              {!!data.zepp?.portions && (portionFor === index
                ? <View style={{ ...row, alignItems: "flex-end" }}>
                    <Field title={`Call ${item.grams || 0} g one…`} value={portionName} set={setPortionName} placeholder="roti, bowl, scoop" />
                    <Button secondary title="Save" action={() => {
                      if (Number(item.grams) > 0 && portionName.trim()) change(index, { servingG: Number(item.grams), servingName: portionName.trim().slice(0, 40) });
                      setPortionFor(null);
                    }} />
                  </View>
                : link("Name this amount as a portion", () => { setPortionFor(index); setPortionName(""); }))}
            </View>)}

            {unmatched.map((words) => <Link key={words} title={`“${words}” was not found. Search for it`} action={() => { setQuery(words); setUnmatched((current) => current.filter((other) => other !== words)); }} />)}
            {!!items.length && <>
              <Button title={`${editing ? "Save changes" : "Log " + mealType}${total ? " · " + fmt(Math.round(total)) + " kcal" : ""}`} action={logPlate} />
              {details ? <>
                <Field title="Meal name" value={name} set={setName} placeholder={defaultName} />
                <Field title="Note" value={note} set={setNote} placeholder="Optional" multiline />
              </> : link("Add a name or note", () => setDetails(true))}
            </>}
            {(editing || !!items.length) && link(editing ? "Cancel editing" : "Clear", discard)}

            {(panel !== "custom" || saying) && <Waiting text={working} />}
            {saying && <Say title="What did you eat?" example="two rotis, a bowl of dal and 200 grams of curd" action="Find these foods"
              names={[...recent.map((item) => item.food.name), ...foodWords]} send={findSpoken} close={() => setSaying(false)} />}
            {panel !== "quick" && !saying && <>
              {scanned && <Label muted size={13}>{scanned.name} is saved in your foods.</Label>}
              {scanned && link("Don't log it, scan another", () => { unplate(scanned); setPacket(null); void scan(); })}
              {scanned && data.zepp?.ai && link("Numbers don't match the packet? Photograph the label", () => setCamera("label"))}
              {!query.trim() && panel !== "custom" && !editing && previous && !items.length &&
                <Button secondary title={`Repeat last ${mealType}: ${previous.name}`} action={() => setItems((previous.ingredients || []).map(toItem))} />}
              {!query.trim() && panel !== "custom" && !items.length && !!recent.length && <View>
                <Label size={13} muted bold>Your usual foods</Label>
                {(allRecent ? recent : recent.slice(0, 3)).map((item) => foodRow(item, `${item.servingG ? fmt(Number(item.grams) / item.servingG) + " × " + item.servingName : item.grams + " g"}${kcalOf(item) == null ? "" : " · " + fmt(Math.round(kcalOf(item)!)) + " kcal"}`))}
                {recent.length > 3 && link(allRecent ? "Show fewer" : `Show ${recent.length - 3} more`, () => setAllRecent(!allRecent))}
              </View>}
              <View style={wrap}>
                {link(panel === "custom" ? "Hide new food" : "+ Create a food", () => { setValues({ name: query.trim() }); setPacket(null); clearLabel(); setPanel(panel === "custom" ? null : "custom"); })}
                {!editing && !items.length && link("+ Quick add calories", () => { setValues({}); setPanel("quick"); })}
              </View>
            </>}

            {panel === "custom" && <View style={{ gap: 9 }}>
              {packet && !packet.food && !warnings.length && <Label>This packet is new. {data.zepp?.ai ? "Photograph its label, or fill it in" : "Fill it in"} once, and the next scan will find it.</Label>}
              {data.zepp?.ai && <Button secondary icon="Camera" title={shots.length ? "Add or change photos" : "Photograph the label"} action={() => setCamera("label")} />}
              <Photos photos={shots} />
              {!saying && <Waiting text={working} />}
              {warnings.map((text) => <Label key={text} bold size={13}>{text}</Label>)}
              <Field title="Food name" value={values.name || ""} set={(value) => setValues({ ...values, name: value })} placeholder="Homemade paneer" />
              <Field title="Portion size (g)" placeholder="Empty means per 100 g" number value={values.servingG || ""} set={(value) => setValues({ ...values, servingG: value })} />
              {data.zepp?.barcodes && <View style={{ ...row, alignItems: "flex-end" }}>
                <Field title="Barcode number" number placeholder="So the next scan finds it" value={values.barcode || ""} set={(value) => setValues({ ...values, barcode: value })} />
                <Button secondary iconOnly icon="Barcode" title="Scan" action={() => void scan("fill")} />
              </View>}
              {data.zepp?.barcodes && canPickPhotos() && link("Find the barcode in a gallery photo", () => void fromGallery("fill"))}
              {(packet || !!values.brand) && <Field title="Brand" value={values.brand || ""} set={(value) => setValues({ ...values, brand: value })} />}
              {!!values.servingG && <Segmented value={values.per === "100" ? "100" : "serving"} set={switchColumn} options={[["100", "Values per 100 g"], ["serving", `Per ${values.servingG} g`]]} />}
              <Label muted size={12}>{shots.length ? "These are" : "Enter"} the values for {values.servingG && values.per !== "100" ? values.servingG + " g" : "100 g"}.</Label>
              {macroKeys.map(([key, title]) => <Field key={key} title={title} number value={values[key] || ""} set={(value) => setValues({ ...values, [key]: value })} />)}
              {!!otherColumn && <Label muted size={13}>{otherColumn}</Label>}
              {more ? labelMicros.map((key) => {
                const { name: title, unit } = microParts(key);
                return <Field key={key} title={`${title} (${unit})`} number value={values[key] || ""} set={(value) => setValues({ ...values, [key]: value })} />;
              }) : link("Add sugar, saturated fat, sodium…", () => setMore(true))}
              <Button title="Save and add to meal" action={() => createFood(true)} />
              <Button secondary title="Save only, don't log" action={() => createFood(false)} />
            </View>}

            {panel === "quick" && <View style={{ gap: 9 }}>
              <Label muted size={12}>For eating out: just the totals. Only calories are needed.</Label>
              <Field title="Meal name" value={name} set={setName} placeholder={cap(mealType) + " (quick add)"} />
              {macroKeys.map(([key, title]) => <Field key={key} title={title} number value={values[key] || ""} set={(value) => setValues({ ...values, [key]: value })} />)}
              <Button title={editing ? "Save changes" : "Log " + mealType} action={logQuick} />
              {!editing && link("Back to food search", () => { setValues({}); setPanel(null); })}
            </View>}
          </Busy.Provider></Card>
          <Card title="Food log" wide>
            {!list.length && <Label muted>Nothing logged yet.</Label>}
            {mealTypes.map((type) => {
              const meals = list.filter((meal) => (meal.mealType || "snack") === type);
              return meals.length ? <View key={type} style={{ gap: 4 }}>
                <View style={{ ...row, justifyContent: "space-between" }}><Label size={13} muted bold>{cap(type)}</Label><Label size={13} muted>{fmt(Math.round(meals.reduce((sum, meal) => sum + (meal.calories ?? 0), 0)))} kcal</Label></View>
                {meals.map((meal) => <View key={meal.id} style={{ gap: 6, borderBottomWidth: 1, borderColor: c.border }}>
                  <Tap accessibilityRole="button" accessibilityState={{ expanded: openMeal === meal.id }} onPress={() => setOpenMeal(openMeal === meal.id ? null : meal.id)} style={{ paddingVertical: 8 }}>
                    <Label bold>{meal.name}</Label>
                    <Label muted size={12}>{meal.calories == null ? "calories unknown" : fmt(Math.round(meal.calories)) + " kcal"}{meal.protein == null ? "" : " · " + fmt(meal.protein) + " g protein"}</Label>
                  </Tap>
                  {openMeal === meal.id && <View style={{ gap: 6, paddingBottom: 10 }}>
                    {meal.ingredients?.map((ingredient, index) => {
                      const key = `meal:${meal.id}:${index}`;
                      const text = <Label size={13}>{ingredient.name} · {ingredient.servingG ? fmt(ingredient.quantity / ingredient.servingG) + " × " + ingredient.servingName : fmt(ingredient.quantity) + " g"}</Label>;
                      return <View key={index} style={{ gap: 6 }}>
                        {ingredient.nutrientsPer100g ? factsToggle(key, text) : text}
                        {factsFor === key && <FoodFacts food={toItem(ingredient).food} grams={ingredient.quantity} />}
                      </View>;
                    })}
                    <Label muted size={12}>Carbs {fmt(meal.carbs)} g · Fat {fmt(meal.fat)} g · Fiber {fmt(meal.fiber)} g</Label>
                    {Object.entries(meal.micronutrients || {}).map(([key, value]) => <Label key={key} muted size={12}>{microLabel(key, fmt(value))}</Label>)}
                    {!!meal.notes && <Label muted size={12}>Note: {meal.notes}</Label>}
                    <View style={wrap}>
                      <Button secondary icon="Edit" title="Edit or add food" action={() => edit(meal)} />
                      <Button secondary icon="Trash" title="Delete" action={() => confirm("Delete this meal?", "Delete", () => save(`nutrition/${meal.id}`, () => ({}), () => { if (editing?.id === meal.id) reset(); }, "DELETE", true), meal.name)} />
                    </View>
                  </View>}
                </View>)}
              </View> : null;
            })}
          </Card>
        </View>
        {camera && <Scanner mode={camera === "label" ? "label" : "code"} onCode={(code) => camera === "fill" ? fillBarcode(code) : void findPacket(code)} onPhotos={(photos) => void readPacket(photos)} taken={shots} close={() => setCamera(null)} />}
      </> : <Trends weigh={weigh} scans={scans} data={data} date={date} weight={weight} setWeight={setWeight} save={save} />}
    </>
  );
}

function Trends({ weigh, scans, data, date, weight, setWeight, save }: { /** Opened to log a weight or a scan, which then come first. */ weigh?: boolean; scans: React.ReactNode; data: Snapshot; weight: string; setWeight: (value: string) => void } & Pick<DatedProps, "date" | "save">) {
  const day = data.days.find((item) => item.date === date);
  const week = data.days.filter((item) => item.date <= date).slice(-7);
  const entry = <>
      <Card title="Weigh in">
        <Field title={`Body weight (kg)${day?.weight ? " · last " + fmt(day.weight) : ""}`} number value={weight} set={setWeight} />
        <Button title="Log weight" action={() => save("weights", () => ({ date, weight: numeric(weight) }), () => setWeight(""))} />
      </Card>
      {scans}
  </>;
  return (
    <View style={grid}>
      {weigh && entry}
      {([["calories", "Calories", "kcal"], ["protein", "Protein", "g"], ["fiber", "Fiber", "g"], ["weight", "Weight", "kg"]] as const).map(([field, title, unit]) =>
        <History key={field} days={week} field={field} title={title + " · 7 days"} unit={unit} selectedDate={date} target={field === "calories" || field === "protein" ? data.goals[field] : undefined} />)}
      <Card title="Vitamins and minerals">
        {Object.entries(day?.micronutrients || {}).map(([key, value]) => <Label key={key} muted>{microLabel(key, fmt(value))}</Label>)}
        {!Object.keys(day?.micronutrients || {}).length && <Label muted>Nothing recorded for this day.</Label>}
      </Card>
      {!weigh && entry}
    </View>
  );
}
