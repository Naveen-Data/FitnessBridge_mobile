import React, { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import type { NutritionFood, Snapshot } from "./data";
import { brandText, kcalOf, lastMeal, Meal, MealType, mealTypeAt, mealTypes, microLabel, PlateItem, portionOf, recentFoods, step, toItem } from "./foods";
import { DatePicker, History, Progress } from "./insights";
import { DatedProps, numeric } from "./logs";
import { Button, Card, Field, fmt, grid, Label, row, Theme } from "./ui";

type Props = DatedProps & { searchFoods: (query: string) => Promise<NutritionFood[]>; scrollToTop: () => void };
const cap = (word: string) => word[0].toUpperCase() + word.slice(1);
const macroKeys = [["calories", "Calories (kcal)"], ["protein", "Protein (g)"], ["carbs", "Carbs (g)"], ["fat", "Fat (g)"], ["fiber", "Fiber (g)"]] as const;
const optional = (value?: string) => (value?.trim() ? numeric(value) : null);
const wrap = { ...row, flexWrap: "wrap" } as const;

export function Nutrition({ draftTabRef, data, save, date, setDate, searchFoods, scrollToTop }: Props) {
  const c = React.useContext(Theme);
  const [view, setView] = useState<"log" | "trends">("log");
  const [mealType, setMealType] = useState<MealType>(() => mealTypeAt(new Date().getHours()));
  const [items, setItems] = useState<PlateItem[]>([]);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [details, setDetails] = useState(false);
  const [editing, setEditing] = useState<{ id: number; date: string } | null>(null);
  const [panel, setPanel] = useState<"quick" | "custom" | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [portionFor, setPortionFor] = useState<number | null>(null);
  const [portionName, setPortionName] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<{ text: string; results: NutritionFood[]; error: string }>({ text: "", results: [], error: "" });
  const [openMeal, setOpenMeal] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [weight, setWeight] = useState("");

  const hasDraft = Boolean(editing || items.length || name || note || query || weight || Object.values(values).some(Boolean));
  useEffect(() => {
    if (!hasDraft) return;
    draftTabRef.current = "Nutrition";
    return () => { draftTabRef.current = null; };
  }, [draftTabRef, hasDraft]);

  // Search while typing. Each reply is kept with its words, so a slow earlier one never shows.
  const latest = useRef(searchFoods);
  useEffect(() => { latest.current = searchFoods; });
  const wanted = query.trim();
  useEffect(() => {
    if (wanted.length < 2) return;
    let stale = false;
    const timer = setTimeout(() => {
      latest.current(wanted).then(
        (found) => { if (!stale) setSearch({ text: wanted, results: found, error: "" }); },
        (error) => { if (!stale) setSearch({ text: wanted, results: [], error: error instanceof Error ? error.message : "Food search failed." }); },
      );
    }, 400);
    return () => { stale = true; clearTimeout(timer); };
  }, [wanted]);
  const answered = wanted.length >= 2 && search.text === wanted;
  const results = answered ? search.results : [];
  const status = wanted.length < 2 ? "" : !answered ? "Searching…" : search.error || (results.length ? "" : "No foods found. Try fewer words, or create it below.");

  const day = data.days.find((item) => item.date === date);
  const list = data.meals.filter((meal) => meal.date === date);
  const unknown = list.filter((meal) => meal.calories == null).length;
  const recent = recentFoods(data.meals);
  const previous = lastMeal(data.meals, mealType);
  const total = items.reduce((sum, item) => sum + (kcalOf(item) ?? 0), 0);
  const defaultName = items.length === 1 ? items[0].food.name : cap(mealType) + " #" + (list.filter((meal) => (meal.mealType || "snack") === mealType).length + 1);

  function reset() {
    setItems([]); setName(""); setNote(""); setDetails(false); setEditing(null);
    setPanel(null); setValues({}); setQuery(""); setPortionFor(null);
    setMealType(mealTypeAt(new Date().getHours()));
  }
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
    save(editing ? `nutrition/${editing.id}` : "nutrition", payload, reset, editing ? "PUT" : undefined);
  }
  function logPlate() {
    send(() => body({
      name: name.trim() || defaultName,
      ingredients: items.map(({ food, grams, preparation, servingG, servingName }) => ({
        name: food.name, quantity: numeric(grams), preparation,
        source: food.provider, sourceId: food.sourceId, nutrientsPer100g: food.nutrients,
        ...(data.zepp?.portions && servingG ? { servingG, servingName } : {}),
      })),
    }));
  }
  function logQuick() {
    send(() => {
      const macros = Object.fromEntries(macroKeys.map(([key]) => [key, optional(values[key])]));
      if (macros.calories == null) throw new Error("Enter the calories.");
      return body({ ...macros, name: name.trim() || cap(mealType) + " (quick add)", ingredients: [] });
    });
  }
  /** A packet or a recipe usually gives values per portion, so convert them to per 100 g. */
  function createFood() {
    const size = optional(values.servingG);
    const scale = size ? 100 / size : 1;
    const per100 = (key: string) => { const value = optional(values[key]); return value == null ? null : Math.round(value * scale * 100) / 100; };
    const profile = { caloriesKcal: per100("calories"), proteinG: per100("protein"), carbsG: per100("carbs"), fatG: per100("fat"), fiberG: per100("fiber"), micronutrients: {} };
    const title = (values.name || "").trim();
    save("nutrition/foods", () => {
      if (!title) throw new Error("Enter the food's name.");
      return { name: title, nutrientsPer100g: profile, ...(data.zepp?.portions && size ? { servingG: size } : {}) };
    }, () => {
      add({
        food: { id: "custom:" + title.toLowerCase(), provider: "custom", sourceId: title.toLowerCase(), name: title, brand: null, basis: "per_100g", servingG: size, nutrients: profile },
        grams: String(size || 100), preparation: "as entered", ...(size ? { servingG: size, servingName: "serving" } : {}),
      });
      setValues({});
      setPanel(null);
    });
  }
  function edit(meal: Meal) {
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

  const chip = (label: string, selected: boolean, action: () => void) =>
    <Button key={label} title={label} secondary={!selected} action={action} />;
  const link = (label: string, action: () => void) =>
    <Pressable accessibilityRole="button" onPress={action} style={{ paddingVertical: 6 }}><Label bold color={c.accent}>{label}</Label></Pressable>;
  const foodRow = (item: PlateItem, detail: string) =>
    <Pressable key={item.food.provider + ":" + item.food.sourceId} accessibilityRole="button" accessibilityLabel={"Add " + item.food.name} onPress={() => add(item)}
      style={{ ...row, justifyContent: "space-between", paddingVertical: 9, borderBottomWidth: 1, borderColor: c.border }}>
      <View style={{ flex: 1 }}><Label bold>{item.food.name}{brandText(item.food.brand) ? " · " + brandText(item.food.brand) : ""}</Label><Label muted size={12}>{detail}</Label></View>
      <Label bold color={c.accent} size={20}>+</Label>
    </Pressable>;

  const goal = (key: "calories" | "protein" | "carbs" | "fat", unit: string, what: string) => {
    const target = data.goals[key], eaten = day?.[key] ?? 0;
    if (!target) return `${fmt(eaten)} ${unit}${what && " " + what}`;
    const left = Math.round(target - eaten);
    return `${fmt(Math.abs(left))} ${unit}${what && " " + what} ${left < 0 ? "over" : "left"}`;
  };

  return (
    <>
      <View style={wrap}>
        {chip("Log", view === "log", () => setView("log"))}
        {chip("Trends", view === "trends", () => setView("trends"))}
      </View>
      {view === "log" ? <>
        <View style={grid}>
          <Card wide>
            <DatePicker value={date} set={setDate} />
            <Label size={26} bold>{goal("calories", "kcal", "")}</Label>
            <Label muted>{goal("protein", "g", "protein")} · {goal("carbs", "g", "carbs")} · {goal("fat", "g", "fat")}</Label>
            {!data.goals.calories && <Label muted size={12}>Choose a goal in Settings and log your weight once to see what is left.</Label>}
            {unknown > 0 && <Label muted size={12}>{unknown === 1 ? "1 meal has" : unknown + " meals have"} no calories, so the total is low.</Label>}
          </Card>
          <Card title={editing ? "Edit meal" : "Add food"} wide>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {mealTypes.map((type) => <Pressable key={type} accessibilityRole="button" accessibilityState={{ selected: mealType === type }} onPress={() => setMealType(type)}
                style={{ flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: mealType === type ? c.accent : c.border }}>
                <Label size={13} bold color={mealType === type ? c.accent : c.muted}>{cap(type)}</Label>
              </Pressable>)}
            </View>

            {items.map((item, index) => <View key={item.food.provider + ":" + item.food.sourceId + ":" + index} style={{ gap: 7, paddingBottom: 10, borderBottomWidth: 1, borderColor: c.border }}>
              <View style={{ ...row, justifyContent: "space-between" }}>
                <View style={{ flex: 1 }}><Label bold>{item.food.name}</Label>
                  <Label muted size={12}>{kcalOf(item) == null ? "calories unknown" : fmt(kcalOf(item)) + " kcal"}{item.servingG ? ` · ${fmt(Number(item.grams) / item.servingG)} × ${item.servingName} (${fmt(item.servingG)} g)` : ""}</Label></View>
                {link("Remove", () => { setItems((current) => current.filter((_, i) => i !== index)); setPortionFor(null); })}
              </View>
              <View style={{ ...row, alignItems: "flex-end" }}>
                <Button secondary title="−" action={() => change(index, { grams: step(item, -1) })} />
                <Field title="Grams" number value={item.grams} set={(grams) => change(index, { grams })} />
                <Button secondary title="+" action={() => change(index, { grams: step(item, 1) })} />
              </View>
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

            {!!items.length && <>
              <Button title={`${editing ? "Save changes" : "Log " + mealType}${total ? " · " + fmt(Math.round(total)) + " kcal" : ""}`} action={logPlate} />
              {details ? <>
                <Field title="Meal name" value={name} set={setName} placeholder={defaultName} />
                <Field title="Note" value={note} set={setNote} placeholder="Optional" multiline />
              </> : link("Add a name or note", () => setDetails(true))}
            </>}
            {(editing || !!items.length) && link(editing ? "Cancel editing" : "Clear", reset)}

            {panel !== "quick" && <>
              <Field title="Search foods" value={query} set={setQuery} placeholder="Roti, oats, or a brand" />
              {!!status && <Label muted>{status}</Label>}
              {results.map((food) => foodRow(
                recent.find((item) => item.food.provider === food.provider && item.food.sourceId === food.sourceId)
                  ?? { food, grams: String(portionOf(food).servingG || 100), preparation: "as entered", ...portionOf(food) },
                `${food.nutrients.caloriesKcal == null ? "calories unknown" : fmt(food.nutrients.caloriesKcal) + " kcal"}${food.nutrients.proteinG == null ? "" : " · " + fmt(food.nutrients.proteinG) + " g protein"} per 100 g · ${food.provider.replace(/_/g, " ")}`,
              ))}
              {!query.trim() && !editing && previous && !items.length &&
                <Button secondary title={`Same as last ${mealType}: ${previous.name}`} action={() => setItems((previous.ingredients || []).map(toItem))} />}
              {!query.trim() && !!recent.length && <View>
                <Label size={13} muted bold>Your usual foods</Label>
                {recent.map((item) => foodRow(item, `${item.servingG ? fmt(Number(item.grams) / item.servingG) + " × " + item.servingName : item.grams + " g"}${kcalOf(item) == null ? "" : " · " + fmt(kcalOf(item)) + " kcal"}`))}
              </View>}
              <View style={wrap}>
                {link(panel === "custom" ? "Hide new food" : "+ Create a food", () => { setValues({ name: query.trim() }); setPanel(panel === "custom" ? null : "custom"); })}
                {!editing && !items.length && link("+ Quick add calories", () => { setValues({}); setPanel("quick"); })}
              </View>
            </>}

            {panel === "custom" && <View style={{ gap: 9 }}>
              <Field title="Food name" value={values.name || ""} set={(value) => setValues({ ...values, name: value })} placeholder="Homemade paneer" />
              <Field title="Portion size in grams (empty means per 100 g)" number value={values.servingG || ""} set={(value) => setValues({ ...values, servingG: value })} />
              <Label muted size={12}>Enter the values for {values.servingG ? values.servingG + " g" : "100 g"}.</Label>
              {macroKeys.map(([key, title]) => <Field key={key} title={title} number value={values[key] || ""} set={(value) => setValues({ ...values, [key]: value })} />)}
              <Button title="Create and add" action={createFood} />
            </View>}

            {panel === "quick" && <View style={{ gap: 9 }}>
              <Label muted size={12}>For eating out: just the totals. Only calories are needed.</Label>
              <Field title="Meal name" value={name} set={setName} placeholder={cap(mealType) + " (quick add)"} />
              {macroKeys.map(([key, title]) => <Field key={key} title={title} number value={values[key] || ""} set={(value) => setValues({ ...values, [key]: value })} />)}
              <Button title={editing ? "Save changes" : "Log " + mealType} action={logQuick} />
              {!editing && link("Back to food search", () => { setValues({}); setPanel(null); })}
            </View>}
          </Card>
          <Card title="Food log" wide>
            {!list.length && <Label muted>No food logged for this date.</Label>}
            {mealTypes.map((type) => {
              const meals = list.filter((meal) => (meal.mealType || "snack") === type);
              return meals.length ? <View key={type} style={{ gap: 4 }}>
                <Label size={13} muted bold>{cap(type)}</Label>
                {meals.map((meal) => <View key={meal.id} style={{ gap: 6, borderBottomWidth: 1, borderColor: c.border }}>
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: openMeal === meal.id }} onPress={() => { setOpenMeal(openMeal === meal.id ? null : meal.id); setDeleteId(null); }} style={{ paddingVertical: 8 }}>
                    <Label bold>{meal.name}</Label>
                    <Label muted size={12}>{meal.calories == null ? "calories unknown" : fmt(meal.calories) + " kcal"}{meal.protein == null ? "" : " · " + fmt(meal.protein) + " g protein"}</Label>
                  </Pressable>
                  {openMeal === meal.id && <View style={{ gap: 6, paddingBottom: 10 }}>
                    {meal.ingredients?.map((ingredient, index) => <Label key={index} size={12}>{ingredient.name} · {ingredient.servingG ? fmt(ingredient.quantity / ingredient.servingG) + " × " + ingredient.servingName : fmt(ingredient.quantity) + " g"}</Label>)}
                    <Label muted size={12}>Carbs {fmt(meal.carbs)} g · Fat {fmt(meal.fat)} g · Fiber {fmt(meal.fiber)} g</Label>
                    {Object.entries(meal.micronutrients || {}).map(([key, value]) => <Label key={key} muted size={12}>{microLabel(key, fmt(value))}</Label>)}
                    {!!meal.notes && <Label muted size={12}>Note: {meal.notes}</Label>}
                    <View style={wrap}>
                      <Button secondary title="Edit or add food" action={() => edit(meal)} />
                      <Button secondary title={deleteId === meal.id ? "Keep" : "Delete"} action={() => setDeleteId(deleteId === meal.id ? null : meal.id)} />
                      {deleteId === meal.id && <Button title="Confirm delete" action={() => save(`nutrition/${meal.id}`, () => ({}), () => { setDeleteId(null); if (editing?.id === meal.id) reset(); }, "DELETE", true)} />}
                    </View>
                  </View>}
                </View>)}
              </View> : null;
            })}
          </Card>
        </View>
      </> : <Trends data={data} date={date} setDate={setDate} weight={weight} setWeight={setWeight} save={save} />}
    </>
  );
}

function Trends({ data, date, setDate, weight, setWeight, save }: { data: Snapshot; weight: string; setWeight: (value: string) => void } & Pick<DatedProps, "date" | "setDate" | "save">) {
  const day = data.days.find((item) => item.date === date);
  const parts = [(day?.protein || 0) * 4, (day?.carbs || 0) * 4, (day?.fat || 0) * 9];
  const total = parts[0] + parts[1] + parts[2];
  const week = data.days.filter((item) => item.date <= date).slice(-7);
  return (
    <View style={grid}>
      <Card title="Weigh in">
        <DatePicker value={date} set={setDate} />
        <Field title="Body weight (kg)" number value={weight} set={setWeight} />
        <Button title="Log weight" action={() => save("weights", () => ({ date, weight: numeric(weight) }), () => setWeight(""))} />
      </Card>
      <Card title="Macro split">
        <Label muted>{total > 0 ? `${Math.round((100 * parts[0]) / total)}% protein · ${Math.round((100 * parts[1]) / total)}% carbs · ${Math.round((100 * parts[2]) / total)}% fat` : "No macros logged for this date."}</Label>
      </Card>
      <Progress data={data} date={date} />
      {([["calories", "Calories", "kcal"], ["protein", "Protein", "g"], ["fiber", "Fiber", "g"], ["weight", "Weight", "kg"]] as const).map(([field, title, unit]) =>
        <History key={field} days={week} field={field} title={title + " · 7 days"} unit={unit} selectedDate={date} />)}
    </View>
  );
}
