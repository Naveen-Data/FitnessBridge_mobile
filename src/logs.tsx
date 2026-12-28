import React, { useRef, useState } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import { ActivityType, NutritionFood, Snapshot, storage, localDate, Workout } from "./data";
import { Button, Card, Field, fmt, grid, Label, row, Theme } from "./ui";
import { DatePicker, History, Progress } from "./insights";
import { clock, useWorkout, WorkoutControls } from "./workout";
import { RouteMap } from "./route";
import { canMerge, oneSided, routeNote, setText, typedStart, volumeOf, workoutStats } from "./stats";
import { effort } from "./metrics";
import { ProgressCard, savedTargets, SessionExtras } from "./progress";
import type { WorkoutStatus } from "../health";

export type Save = (
  path: string,
  body: () => unknown,
  clear?: () => void,
  method?: string,
  quiet?: boolean,
) => void;
type Props = { data: Snapshot; save: Save };
type DatedProps = Props & { draftTabRef: React.MutableRefObject<"Nutrition" | "Training" | null>; date: string; setDate: (date: string) => void };
type DraftFood = { food: NutritionFood; quantity: string; preparation: string };
type MealType = "breakfast" | "lunch" | "snack" | "dinner";
type MealEditDraft = {
  id: number;
  date: string;
  name: string;
  mealType: MealType;
  notes: string;
  ingredients: DraftFood[];
  preservedMacros: { calories: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null } | null;
};
const preparationOptions = ["raw", "boiled", "cooked", "steamed", "roasted", "grilled", "fried"];
function numeric(input: string) {
  const text = input.trim().replace(",", ".");
  if (!/^\d*\.?\d+$/.test(text))
    throw new Error("Enter a non-negative number in each required field.");
  return Number(text);
}
export function Targets({ data, save }: Props) {
  const [form, set] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(data.goals).map(([k, v]) => [k, String(v ?? "")]),
    ),
  );
  const [goalType, setGoalType] = useState(data.goals.goalType || "maintain");
  const goalTypes = [
    ["lose_weight", "Lose weight"],
    ["maintain", "Maintain"],
    ["build_muscle", "Build muscle"],
    ["gain_weight", "Gain weight"],
  ] as const;
  return (
    <Card title="Body & goals">
      {([["calories", "Daily calories (kcal)"], ["protein", "Daily protein (g)"], ["carbs", "Daily carbs (g)"], ["fat", "Daily fat (g)"]] as const).map(([key, title]) => <Field key={key} title={title} number value={form[key] || ""} set={(v) => set({ ...form, [key]: v })} />)}
      <Field title="Height (cm)" number value={form.heightCm || ""} set={(v) => set({ ...form, heightCm: v })} />
      <Label bold>Goal type</Label>
      <View style={{ ...row, flexWrap: "wrap" }}>
        {goalTypes.map(([value, title]) => <Button key={value} title={title} secondary={goalType !== value} action={() => setGoalType(value)} />)}
      </View>
      <Field title="Goal weight (kg)" number value={form.targetWeight || ""} set={(v) => set({ ...form, targetWeight: v })} />
      <Label muted>Choose a goal type and set your target weight.</Label>
      <Button
        title="Save goals"
        action={() =>
          save("goals", () => ({
            currentWeight: null,
            calories: form.calories ? numeric(form.calories) : null,
            protein: form.protein ? numeric(form.protein) : null,
            carbs: form.carbs ? numeric(form.carbs) : null,
            fat: form.fat ? numeric(form.fat) : null,
            heightCm: form.heightCm ? numeric(form.heightCm) : null,
            targetWeight: form.targetWeight ? numeric(form.targetWeight) : null,
            goalType,
          }))
        }
      />
    </Card>
  );
}

export function Nutrition({ draftTabRef, data, save, date, setDate, searchFoods }: DatedProps & { searchFoods: (query: string) => Promise<NutritionFood[]> }) {
  const c = React.useContext(Theme);
  const [name, setName] = useState(""),
    [weight, setWeight] = useState("");
  const [mealType, setMealType] = useState<MealType>("snack");
  const [personalNote, setPersonalNote] = useState("");
  const [foodQuery, setFoodQuery] = useState("");
  const [foodResults, setFoodResults] = useState<NutritionFood[]>([]);
  const [foodPickerOpen, setFoodPickerOpen] = useState(false);
  const [mealTypeOpen, setMealTypeOpen] = useState(false);
  const [foodSearchCompleted, setFoodSearchCompleted] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searching, setSearching] = useState(false);
  const [customFoodOpen, setCustomFoodOpen] = useState(false);
  const [customFoodName, setCustomFoodName] = useState("");
  const [customFoodValues, setCustomFoodValues] = useState<Record<string, string>>({});
  const [ingredients, setIngredients] = useState<DraftFood[]>([]);
  const [editingMeal, setEditingMeal] = useState<MealEditDraft | null>(null);
  const [editingMealTypeOpen, setEditingMealTypeOpen] = useState(false);
  const [deleteMealId, setDeleteMealId] = useState<number | null>(null);
  const hasDraft = Boolean(editingMeal || name || weight || personalNote || foodQuery || ingredients.length || customFoodOpen || mealType !== "snack");
  React.useEffect(() => {
    if (!hasDraft) return;
    draftTabRef.current = "Nutrition";
    return () => { draftTabRef.current = null; };
  }, [draftTabRef, hasDraft]);
  const list = data.meals.filter((meal) => meal.date === date);
  const mealNumber = list.filter((meal) => (meal.mealType || "snack") === mealType).length + 1;
  const defaultMealName = mealType[0].toUpperCase() + mealType.slice(1) + " #" + mealNumber;
  async function search() {
    setFoodSearchCompleted(false);
    if (foodQuery.trim().length < 2) {
      setSearchError("Enter at least two characters to search.");
      return;
    }
    setSearching(true);
    setSearchError("");
    try {
      setFoodResults(await searchFoods(foodQuery.trim()));
    } catch (error) {
      setFoodResults([]);
      setSearchError(error instanceof Error ? error.message : "Food search failed.");
    } finally {
      setSearching(false);
      setFoodSearchCompleted(true);
    }
  }
  function addFood(food: NutritionFood) {
    if (!ingredients.length && !name.trim()) setName(food.name);
    setIngredients((current) => [...current, { food, quantity: "100", preparation: "as entered" }]);
    setFoodPickerOpen(false);
    setFoodQuery("");
    setFoodResults([]);
  }
  function saveCustomFood(addToMeal: boolean) {
    if (!customFoodName.trim()) throw new Error("Enter a custom food name.");
    const profile = {
      caloriesKcal: customFoodValues.calories ? numeric(customFoodValues.calories) : null,
      proteinG: customFoodValues.protein ? numeric(customFoodValues.protein) : null,
      carbsG: customFoodValues.carbs ? numeric(customFoodValues.carbs) : null,
      fatG: customFoodValues.fat ? numeric(customFoodValues.fat) : null,
      fiberG: customFoodValues.fiber ? numeric(customFoodValues.fiber) : null,
      micronutrients: {},
    };
    const food: NutritionFood = {
      id: "custom:" + customFoodName.trim().toLowerCase(),
      provider: "custom",
      sourceId: customFoodName.trim().toLowerCase(),
      name: customFoodName.trim(),
      brand: null,
      basis: "per_100g",
      servingG: 100,
      nutrients: profile,
    };
    save("nutrition/foods", () => ({ name: food.name, nutrientsPer100g: profile }), () => {
      if (addToMeal) {
        if (!ingredients.length && !name.trim()) setName(food.name);
        setIngredients((current) => [...current, { food, quantity: "100", preparation: "as entered" }]);
      }
      setCustomFoodName("");
      setCustomFoodValues({});
      setCustomFoodOpen(false);
      if (addToMeal) setFoodPickerOpen(false);
    });
  }
  function saveMeal() {
    if (!ingredients.length) throw new Error("Add at least one food to the meal.");
    save("nutrition", () => ({
      date,
      name: name.trim() || defaultMealName,
      mealType,
      notes: personalNote.trim(),
      calories: null,
      protein: null,
      carbs: null,
      fat: null,
      fiber: null,
      ingredients: ingredients.map(({ food, quantity, preparation }) => ({
        name: food.name,
        quantity: numeric(quantity),
        preparation,
        source: food.provider,
        sourceId: food.sourceId,
        nutrientsPer100g: food.nutrients,
      })),
    }), () => {
      setName("");
      setMealType("snack");
      setPersonalNote("");
      setIngredients([]);
      setFoodResults([]);
      setFoodQuery("");
      setFoodPickerOpen(false);
      setMealTypeOpen(false);
    });
  }
  function editMeal(meal: Snapshot["meals"][number]) {
    const hasIngredients = !!meal.ingredients?.length;
    setEditingMeal({
      id: meal.id,
      date: meal.date,
      name: meal.name,
      mealType: meal.mealType || "snack",
      notes: meal.notes || "",
      preservedMacros: hasIngredients ? null : {
        calories: meal.calories,
        protein: meal.protein,
        carbs: meal.carbs,
        fat: meal.fat,
        fiber: meal.fiber ?? null,
      },
      ingredients: (meal.ingredients || []).map((ingredient) => ({
        food: {
          id: ingredient.sourceId || `custom:${ingredient.name.toLowerCase()}`,
          provider: ingredient.source || "custom",
          sourceId: ingredient.sourceId || ingredient.name.toLowerCase(),
          name: ingredient.name,
          brand: null,
          basis: "per_100g",
          servingG: 100,
          nutrients: ingredient.nutrientsPer100g || {
            caloriesKcal: null,
            proteinG: null,
            carbsG: null,
            fatG: null,
            fiberG: null,
            micronutrients: {},
          },
        },
        quantity: String(ingredient.quantity),
        preparation: ingredient.preparation,
      })),
    });
    setEditingMealTypeOpen(false);
  }
  function cancelMealEdit() {
    setEditingMeal(null);
    setEditingMealTypeOpen(false);
  }
  function saveEditedMeal() {
    if (!editingMeal) return;
    const draft = editingMeal;
    if (!draft.name.trim()) throw new Error("Enter a meal name.");
    save(`nutrition/${draft.id}`, () => ({
      date: draft.date,
      name: draft.name.trim(),
      mealType: draft.mealType,
      notes: draft.notes.trim(),
      calories: draft.ingredients.length ? null : draft.preservedMacros?.calories ?? null,
      protein: draft.ingredients.length ? null : draft.preservedMacros?.protein ?? null,
      carbs: draft.ingredients.length ? null : draft.preservedMacros?.carbs ?? null,
      fat: draft.ingredients.length ? null : draft.preservedMacros?.fat ?? null,
      fiber: draft.ingredients.length ? null : draft.preservedMacros?.fiber ?? null,
      ingredients: draft.ingredients.map(({ food, quantity, preparation }) => ({
        name: food.name,
        quantity: numeric(quantity),
        preparation,
        source: food.provider,
        sourceId: food.sourceId,
        nutrientsPer100g: food.nutrients,
      })),
    }), () => setEditingMeal(null), "PUT", true);
  }
  function updateEditingMeal(update: Partial<MealEditDraft>) {
    setEditingMeal((current) => current ? { ...current, ...update } : current);
  }
  function deleteMeal(id: number) {
    save(`nutrition/${id}`, () => ({}), () => setDeleteMealId(null), "DELETE", true);
  }
  return (
    <>
      <View style={grid}>
        <Card title="Log a meal" wide>
          <DatePicker value={date} set={setDate} />
          <Field title="Meal name" value={name} set={setName} placeholder={defaultMealName} />
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: mealTypeOpen }} onPress={() => setMealTypeOpen(!mealTypeOpen)} style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, flexDirection: "row", justifyContent: "space-between" }}>
            <View><Label size={13} muted bold>Meal type</Label><Label bold>{mealType[0].toUpperCase() + mealType.slice(1)}</Label></View>
            <Label muted>{mealTypeOpen ? "⌃" : "⌄"}</Label>
          </Pressable>
          {mealTypeOpen && <View style={{ maxHeight: 190, borderWidth: 1, borderColor: c.border, borderRadius: 12, overflow: "hidden" }}>
            <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="always">
              {(["breakfast", "lunch", "snack", "dinner"] as const).map((type) => <Pressable key={type} accessibilityRole="button" onPress={() => { setMealType(type); setMealTypeOpen(false); }} style={{ paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: type === "dinner" ? 0 : 1, borderBottomColor: c.border }}>
                <Label bold>{type[0].toUpperCase() + type.slice(1)}{mealType === type ? "  ✓" : ""}</Label>
              </Pressable>)}
            </ScrollView>
          </View>}
          <Field title="My personal note" value={personalNote} set={setPersonalNote} placeholder="Optional note about this meal" multiline />
          {!!ingredients.length && <View style={{ gap: 8 }}>
            <Label muted>{ingredients.length} food{ingredients.length === 1 ? "" : "s"} added. Adjust quantities below, then log the meal.</Label>
            <Button title={`Log meal · ${ingredients.length}`} action={saveMeal} />
          </View>}
        </Card>
        {!!ingredients.length && <Card title={`Meal ingredients · ${ingredients.length}`}>
          {ingredients.map((ingredient, index) => <View key={ingredient.food.provider + ":" + ingredient.food.sourceId + ":" + index} style={{ gap: 8, paddingVertical: 10, borderBottomWidth: index === ingredients.length - 1 ? 0 : 1, borderBottomColor: c.border }}>
            <Label bold>{ingredient.food.name}</Label>
            <Label muted size={12}>{ingredient.food.provider.replace(/_/g, " ")} · per 100 g</Label>
            <View style={{ ...row, alignItems: "flex-end" }}>
              <Field title="Quantity (g)" number value={ingredient.quantity} set={(quantity) => setIngredients((current) => current.map((item, i) => i === index ? { ...item, quantity } : item))} />
              <Button title="Remove" secondary action={() => setIngredients((current) => current.filter((_, i) => i !== index))} />
            </View>
            <Label size={13} muted bold>Preparation</Label>
            <View style={{ ...row, flexWrap: "wrap" }}>
              {preparationOptions.map((preparation) => <Button key={preparation} title={preparation[0].toUpperCase() + preparation.slice(1)} secondary={ingredient.preparation !== preparation} action={() => setIngredients((current) => current.map((item, i) => i === index ? { ...item, preparation } : item))} />)}
            </View>
            <Field title="Preparation" value={ingredient.preparation} set={(preparation) => setIngredients((current) => current.map((item, i) => i === index ? { ...item, preparation } : item))} placeholder="raw, boiled, cooked" />
          </View>)}
        </Card>}
        <Card title="Add food" wide>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: foodPickerOpen }} onPress={() => { setFoodPickerOpen(!foodPickerOpen); setFoodResults([]); setSearchError(""); setFoodSearchCompleted(false); }} style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 12, flexDirection: "row", justifyContent: "space-between" }}>
            <View><Label bold>{foodPickerOpen ? "Search foods" : "+ Add food to meal"}</Label><Label size={12} muted>Indian foods, international foods, and packaged foods</Label></View>
            <Label muted>{foodPickerOpen ? "⌃" : "⌄"}</Label>
          </Pressable>
          {foodPickerOpen && <View style={{ gap: 10 }}>
            <Field title="Search foods" value={foodQuery} set={(value) => { setFoodQuery(value); setFoodSearchCompleted(false); setSearchError(""); }} placeholder="Cooked rice, oats, or a brand" />
            <Button title={searching ? "Searching…" : "Search foods"} action={() => void search()} />
            {!!searchError && <Label muted>{searchError}</Label>}
            {foodSearchCompleted && !searchError && !foodResults.length && <Label muted>No foods found. Try a shorter name or fewer words.</Label>}
            {!!foodResults.length && <View style={{ maxHeight: 300, borderWidth: 1, borderColor: c.border, borderRadius: 12, overflow: "hidden" }}>
              <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="always">
                {foodResults.map((food, index) => <View key={food.provider + ":" + food.sourceId} style={{ gap: 5, padding: 12, borderBottomWidth: index === foodResults.length - 1 ? 0 : 1, borderBottomColor: c.border }}>
                  <Label bold>{food.name}{food.brand ? ` · ${food.brand}` : ""}</Label>
                  <Label muted size={12}>{food.provider.replace(/_/g, " ")} · per 100 g · {food.nutrients.caloriesKcal == null ? "calories unavailable" : `${fmt(food.nutrients.caloriesKcal)} kcal`}{food.nutrients.proteinG == null ? "" : ` · ${fmt(food.nutrients.proteinG)} g protein`}</Label>
                  <Button title="Add to meal" secondary action={() => addFood(food)} />
                </View>)}
              </ScrollView>
            </View>}
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: customFoodOpen }} onPress={() => setCustomFoodOpen(!customFoodOpen)}><Label bold color={c.accent}>{customFoodOpen ? "Hide custom food" : "+ Create custom food"}</Label></Pressable>
            {customFoodOpen && <View style={{ gap: 9, padding: 10, borderWidth: 1, borderColor: c.border, borderRadius: 12 }}>
              <Label bold>Custom food · values per 100 g</Label>
              <Field title="Food name" value={customFoodName} set={setCustomFoodName} placeholder="Homemade paneer" />
              {([["calories", "Calories (kcal)"], ["protein", "Protein (g)"], ["carbs", "Carbohydrates (g)"], ["fat", "Fat (g)"], ["fiber", "Fiber (g)"]] as const).map(([key, title]) => <Field key={key} title={title} number value={customFoodValues[key] || ""} set={(value) => setCustomFoodValues({ ...customFoodValues, [key]: value })} />)}
              <View style={{ flexDirection: "row", alignItems: "stretch", gap: 8, width: "100%" }}>
                <View style={{ width: "47%" }}><Button title="Save" secondary action={() => saveCustomFood(false)} /></View>
                <View style={{ width: "47%" }}><Button title="Save and log" action={() => saveCustomFood(true)} /></View>
              </View>
            </View>}
          </View>}
        </Card>
      </View>
      <View style={grid}>
        <Card title={`Food log · ${date}`} wide>
          {!list.length && <Label muted>No food logged for this date.</Label>}
          {(["breakfast", "lunch", "snack", "dinner"] as const).map((type) => {
            const meals = list.filter((meal) => (meal.mealType || "snack") === type);
            return meals.length ? <View key={type} style={{ gap: 5 }}>
            <Label bold>{type[0].toUpperCase() + type.slice(1)}</Label>
            {meals.map((m) => <View key={m.id} style={{ gap: 5 }}>
              <Label bold>{m.name} · {m.calories == null ? "nutrition pending" : fmt(m.calories) + " kcal"}</Label>
              {editingMeal?.id === m.id && <View style={{ gap: 10, padding: 12, borderWidth: 1, borderColor: c.border, borderRadius: 12 }}>
                <Label bold>Edit this meal</Label>
                <Field title="Meal name" value={editingMeal.name} set={(value) => updateEditingMeal({ name: value })} placeholder="Meal name" />
                <Field title="My personal note" value={editingMeal.notes} set={(value) => updateEditingMeal({ notes: value })} placeholder="Optional note about this meal" multiline />
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: editingMealTypeOpen }} onPress={() => setEditingMealTypeOpen(!editingMealTypeOpen)} style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10, flexDirection: "row", justifyContent: "space-between" }}>
                  <View><Label size={12} muted bold>Meal type</Label><Label bold>{editingMeal.mealType[0].toUpperCase() + editingMeal.mealType.slice(1)}</Label></View>
                  <Label muted>{editingMealTypeOpen ? "⌃" : "⌄"}</Label>
                </Pressable>
                {editingMealTypeOpen && <View style={{ maxHeight: 170, borderWidth: 1, borderColor: c.border, borderRadius: 12, overflow: "hidden" }}>
                  <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="always">
                    {(["breakfast", "lunch", "snack", "dinner"] as const).map((type) => <Pressable key={type} accessibilityRole="button" onPress={() => { updateEditingMeal({ mealType: type }); setEditingMealTypeOpen(false); }} style={{ paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: type === "dinner" ? 0 : 1, borderBottomColor: c.border }}>
                      <Label bold>{type[0].toUpperCase() + type.slice(1)}{editingMeal.mealType === type ? "  ✓" : ""}</Label>
                    </Pressable>)}
                  </ScrollView>
                </View>}
                {editingMeal.ingredients.length ? editingMeal.ingredients.map((ingredient, index) => <View key={ingredient.food.provider + ":" + ingredient.food.sourceId + ":" + index} style={{ gap: 8, paddingTop: 8, borderTopWidth: 1, borderColor: c.border }}>
                  <View style={{ ...row, justifyContent: "space-between" }}>
                    <Label bold>{ingredient.food.name}</Label>
                    <Button title="Remove" secondary action={() => updateEditingMeal({ ingredients: editingMeal.ingredients.filter((_, itemIndex) => itemIndex !== index) })} />
                  </View>
                  <View style={{ ...row, alignItems: "flex-end" }}>
                    <Field title="Quantity (g)" number value={ingredient.quantity} set={(quantity) => updateEditingMeal({ ingredients: editingMeal.ingredients.map((item, itemIndex) => itemIndex === index ? { ...item, quantity } : item) })} />
                    <Field title="Preparation" value={ingredient.preparation} set={(preparation) => updateEditingMeal({ ingredients: editingMeal.ingredients.map((item, itemIndex) => itemIndex === index ? { ...item, preparation } : item) })} placeholder="raw, boiled, cooked" />
                  </View>
                  <View style={{ ...row, flexWrap: "wrap" }}>
                    {preparationOptions.map((preparation) => <Button key={preparation} title={preparation[0].toUpperCase() + preparation.slice(1)} secondary={ingredient.preparation !== preparation} action={() => updateEditingMeal({ ingredients: editingMeal.ingredients.map((item, itemIndex) => itemIndex === index ? { ...item, preparation } : item) })} />)}
                  </View>
                </View>) : <Label muted>This meal has no saved ingredients. Its nutrition totals will be kept.</Label>}
                <View style={{ ...row, flexWrap: "wrap" }}>
                  <Button title="Save changes" action={saveEditedMeal} />
                  <Button title="Cancel" secondary action={cancelMealEdit} />
                </View>
              </View>}
              <Label muted>
                {m.protein == null ? "Nutrition unavailable for one or more ingredients." : `${fmt(m.protein)}g protein · ${fmt(m.carbs)}g carbs · ${fmt(m.fat)}g fat${m.fiber == null ? "" : ` · ${fmt(m.fiber)}g fiber`}`}
              </Label>
              {!!m.micronutrients && Object.keys(m.micronutrients).length > 0 && <Label muted size={12}>{Object.entries(m.micronutrients).map(([key, value]) => `${fmt(value)} ${key}`).join(" · ")}</Label>}
              {!!m.notes && <Label muted size={12}>My note: {m.notes}</Label>}
              <View style={{ ...row, flexWrap: "wrap" }}>
                <Button title="Edit" secondary action={() => editMeal(m)} />
                <Button title={deleteMealId === m.id ? "Cancel" : "Delete"} secondary action={() => setDeleteMealId(deleteMealId === m.id ? null : m.id)} />
              </View>
              {deleteMealId === m.id && <View style={{ ...row, flexWrap: "wrap" }}>
                <Label color={c.error}>Delete this meal?</Label>
                <Button title="Confirm delete" action={() => deleteMeal(m.id)} />
              </View>}
            </View>)}
            </View> : null;
          })}
        </Card>
      </View>
      <View style={grid}>
        <Card title="Weigh in">
          <Field title="Body weight (kg)" number value={weight} set={setWeight} />
          <Button title="Log weight" action={() => save("weights", () => ({ date, weight: numeric(weight) }), () => setWeight(""))} />
        </Card>
        <Card title="Nutrition analytics">
          <Label bold>Macronutrient split · {date}</Label>
          {(() => {
            const day = data.days.find((item) => item.date === date);
            const proteinKcal = (day?.protein || 0) * 4;
            const carbsKcal = (day?.carbs || 0) * 4;
            const fatKcal = (day?.fat || 0) * 9;
            const total = proteinKcal + carbsKcal + fatKcal;
            return total > 0
              ? <Label muted>{Math.round(100 * proteinKcal / total)}% protein · {Math.round(100 * carbsKcal / total)}% carbs · {Math.round(100 * fatKcal / total)}% fat</Label>
              : <Label muted>No macros logged for this date.</Label>;
          })()}
        </Card>
        <Progress data={data} date={date} />
        <History days={data.days.filter((item) => item.date <= date).slice(-7)} field="calories" title="Calories · 7 days" unit="kcal" selectedDate={date} />
        <History days={data.days.filter((item) => item.date <= date).slice(-7)} field="protein" title="Protein · 7 days" unit="g" selectedDate={date} />
        <History days={data.days.filter((item) => item.date <= date).slice(-7)} field="fiber" title="Fiber · 7 days" unit="g" selectedDate={date} />
        <History days={data.days.filter((item) => item.date <= date).slice(-7)} field="weight" title="Weight · 7 days" unit="kg" selectedDate={date} />
      </View>
    </>
  );
}

type DraftSet = { repsRight?: string; reps: string; weight: string; setType: "normal" | "warm_up" | "drop_set" | "failure"; workSeconds?: number; restSeconds?: number; period?: number };
type DraftExercise = { name: string; sets: DraftSet[] };
const empty = (): DraftExercise => ({ name: "", sets: [{ reps: "", weight: "", setType: "normal" }] });
function createWorkoutSourceId() {
  return `fitnessbridge-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
const activityTitles: Record<ActivityType, string> = {
  strength: "Strength training", running: "Running", hyrox: "HYROX", boxing: "Boxing",
  swimming: "Swimming", cycling: "Cycling", mma: "MMA", custom: "Custom activity",
};
const splitOptions = ["3 Days Split", "4 Days Split", "5 Days Split", "6 Days Split", "Upper / Lower", "Full Body", "One Body Part a Day", "Custom Split"];
const defaultGroups: Record<string, string[]> = {
  Push: ["Chest", "Shoulders", "Triceps"], Pull: ["Back", "Biceps"],
  Legs: ["Quadriceps", "Hamstrings", "Glutes", "Calves"],
  Upper: ["Chest", "Back", "Shoulders", "Biceps", "Triceps"],
  Lower: ["Quadriceps", "Hamstrings", "Glutes", "Calves"],
  "Full body": ["Chest", "Back", "Shoulders", "Quadriceps", "Hamstrings", "Glutes", "Biceps", "Triceps", "Calves", "Abs"],
};
const groupExercises: Record<string, string[]> = {
  Chest: ["Bench press", "Incline bench press", "Decline bench press", "Dumbbell bench press", "Incline dumbbell press", "Machine chest press", "Cable fly", "Dumbbell fly", "Pec deck", "Push-up", "Chest dip"],
  Shoulders: ["Overhead press", "Dumbbell shoulder press", "Arnold press", "Machine shoulder press", "Lateral raise", "Cable lateral raise", "Front raise", "Rear delt fly", "Face pull", "Upright row", "Shrug"],
  Triceps: ["Triceps pushdown", "Rope pushdown", "Skull crusher", "Overhead triceps extension", "Close-grip bench press", "Triceps dip", "Triceps kickback", "Single-arm pushdown"],
  Back: ["Deadlift", "Pull-up", "Chin-up", "Lat pulldown", "Barbell row", "Dumbbell row", "One-arm row", "T-bar row", "Seated cable row", "Chest-supported row", "Straight-arm pulldown", "Back extension", "Rack pull"],
  Biceps: ["Dumbbell curl", "Barbell curl", "EZ-bar curl", "Hammer curl", "Incline dumbbell curl", "Preacher curl", "Concentration curl", "Cable curl"],
  Quadriceps: ["Squat", "Front squat", "Hack squat", "Goblet squat", "Leg press", "Leg extension", "Walking lunge", "Reverse lunge", "Bulgarian split squat", "Step-up"],
  Hamstrings: ["Romanian deadlift", "Stiff-leg deadlift", "Leg curl", "Seated leg curl", "Nordic curl", "Good morning", "Single-leg Romanian deadlift"],
  Glutes: ["Hip thrust", "Glute bridge", "Sumo deadlift", "Cable kickback", "Hip abduction", "Bulgarian split squat", "Kettlebell swing"],
  Calves: ["Standing calf raise", "Seated calf raise", "Leg press calf raise", "Single-leg calf raise", "Tibialis raise"],
  Abs: ["Plank", "Side plank", "Cable crunch", "Crunch", "Hanging leg raise", "Lying leg raise", "Russian twist", "Ab wheel rollout", "Mountain climber"],
};
type ActivityField = { key: string; title: string; number?: boolean; options?: string[] };
function ChoiceScroll({ children }: React.PropsWithChildren) {
  return <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={{ ...row, paddingRight: 8 }}>{children}</ScrollView>;
}
function ValueSelector({ title, value, set, values }: { title: string; value: string; set: (value: string) => void; values: number[] }) {
  const c = React.useContext(Theme);
  const [open, setOpen] = useState(false);
  return <View style={{ flex: 1, minWidth: 95, gap: 5 }}>
    <Field title={title} number value={value} set={set} />
    <Pressable accessibilityRole="button" onPress={() => setOpen(!open)}><Label size={11} muted>{open ? "Hide quick picks" : "Quick picks ▾"}</Label></Pressable>
    {open && <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ ...row, gap: 6, paddingRight: 5 }}>
      {values.map((option) => <Pressable key={option} accessibilityRole="button" accessibilityLabel={title + " " + option} onPress={() => { set(String(option)); setOpen(false); }} style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9, borderWidth: 1, borderColor: c.border, backgroundColor: Number(value) === option && value !== "" ? c.fill : c.panel }}><Label size={12} bold={Number(value) === option && value !== ""}>{option}</Label></Pressable>)}
    </ScrollView>}
  </View>;
}
const activityFields: Partial<Record<ActivityType, ActivityField[]>> = {
  running: [
    { key: "runType", title: "Running type", options: ["Outdoor", "Treadmill", "Trail", "Interval"] },
    { key: "distanceKm", title: "Distance (km)", number: true }, { key: "durationMin", title: "Duration (min)", number: true },
    { key: "averagePace", title: "Average pace (min/km)" }, { key: "averageSpeedKph", title: "Average speed (km/h)", number: true },
    { key: "elevationM", title: "Elevation (m)", number: true }, { key: "averageHeartRate", title: "Average heart rate (bpm)", number: true }, { key: "notes", title: "Notes" },
  ],
  hyrox: [
    { key: "sessionKind", title: "HYROX session", options: ["Full simulation", "Station workout", "Run + stations", "Custom"] },
    { key: "station", title: "Station", options: ["SkiErg", "Sled push", "Sled pull", "Burpee broad jumps", "Rowing", "Farmers carry", "Sandbag lunges", "Wall balls"] },
    { key: "distanceM", title: "Distance (m)", number: true }, { key: "reps", title: "Repetitions", number: true },
    { key: "loadKg", title: "Load (kg)", number: true }, { key: "durationMin", title: "Duration (min)", number: true }, { key: "notes", title: "Notes" },
  ],
  boxing: [
    { key: "boxingKind", title: "Session type", options: ["Shadow boxing", "Heavy bag", "Pad work", "Sparring", "Footwork", "Custom"] },
    { key: "rounds", title: "Rounds", number: true }, { key: "roundDurationMin", title: "Round duration (min)", number: true },
    { key: "restDurationMin", title: "Rest between rounds (min)", number: true }, { key: "intensity", title: "Intensity", options: ["Easy", "Moderate", "Hard"] }, { key: "notes", title: "Notes" },
  ],
  swimming: [
    { key: "waterType", title: "Swim type", options: ["Pool", "Open water"] }, { key: "stroke", title: "Stroke", options: ["Freestyle", "Breaststroke", "Backstroke", "Butterfly", "Mixed", "Drills"] },
    { key: "poolLengthM", title: "Pool length (m)", number: true }, { key: "laps", title: "Laps", number: true },
    { key: "distanceM", title: "Distance (m)", number: true }, { key: "durationMin", title: "Duration (min)", number: true }, { key: "averageHeartRate", title: "Average heart rate (bpm)", number: true },
  ],
  cycling: [
    { key: "rideType", title: "Ride type", options: ["Road", "Indoor", "Mountain", "Intervals", "Endurance"] },
    { key: "distanceKm", title: "Distance (km)", number: true }, { key: "durationMin", title: "Duration (min)", number: true },
    { key: "averageSpeedKph", title: "Average speed (km/h)", number: true }, { key: "maxSpeedKph", title: "Maximum speed (km/h)", number: true },
    { key: "elevationM", title: "Elevation gain (m)", number: true }, { key: "averageHeartRate", title: "Average heart rate (bpm)", number: true }, { key: "averagePowerWatts", title: "Average power (watts)", number: true }, { key: "notes", title: "Notes" },
  ],
  mma: [
    { key: "trainingKind", title: "Training type", options: ["Striking", "Wrestling", "Grappling", "Brazilian Jiu-Jitsu", "Sparring", "Mixed MMA"] },
    { key: "rounds", title: "Rounds", number: true }, { key: "roundDurationMin", title: "Round duration (min)", number: true },
    { key: "restDurationMin", title: "Rest between rounds (min)", number: true }, { key: "intensity", title: "Intensity", options: ["Easy", "Moderate", "Hard"] },
    { key: "techniques", title: "Techniques" }, { key: "notes", title: "Notes" },
  ],
  custom: [
    { key: "durationMin", title: "Duration (min)", number: true }, { key: "distanceKm", title: "Distance (km)", number: true },
    { key: "reps", title: "Repetitions", number: true }, { key: "loadKg", title: "Load (kg)", number: true },
    { key: "rounds", title: "Rounds", number: true }, { key: "notes", title: "Notes" },
  ],
};

export function Training({ draftTabRef, data, save, date, setDate, scrollToTop }: DatedProps & { scrollToTop: () => void }) {
  const c = React.useContext(Theme);
  const [historyPageState, setHistoryPageState] = useState({ date, page: 0 });
  const setHistoryPage = (page: number) => setHistoryPageState({ date, page });
  const [activityType, setActivityType] = useState<ActivityType>("strength");
  const [activityTypeOpen, setActivityTypeOpen] = useState(false);
  const [customSessionName, setCustomSessionName] = useState("");
  const [editingWorkoutId, setEditingWorkoutId] = useState<number | null>(null);
  const [draftDate, setDraftDate] = useState<string | null>(null);
  const [startTime, setStartTime] = useState("");
  const [exercisePickerOpen, setExercisePickerOpen] = useState(false);
  const [exerciseSearch, setExerciseSearch] = useState("");
  const [moves, setMoves] = useState<DraftExercise[]>([]);
  const [expandedExercise, setExpandedExercise] = useState<string | null>(null);
  const [split, setSplit] = useState("3 Days Split");
  const [workoutDay, setWorkoutDay] = useState("Push");
  const [setupOpen, setSetupOpen] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState<number | null>(null);
  const [setTypeOpen, setSetTypeOpen] = useState<string | null>(null);
  const [muscleGroups, setMuscleGroups] = useState(defaultGroups.Push);
  const [activityData, setActivityData] = useState<Record<string, string>>({});
  const [mergeSelectionOpen, setMergeSelectionOpen] = useState(false);
  const [selectedWorkoutState, setSelectedWorkoutState] = useState({ date, ids: [] as number[] });
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const selectedWorkoutIds = selectedWorkoutState.date === date ? selectedWorkoutState.ids : [];
  const selectWorkout = (id: number) => setSelectedWorkoutState((current) => ({
    date,
    ids: (current.date === date ? current.ids : []).includes(id)
      ? (current.date === date ? current.ids : []).filter((selected) => selected !== id)
      : [...(current.date === date ? current.ids : []), id],
  }));
  const draftSourceId = useRef<string | null>(null);
  const live = useWorkout();
  const running = live.status !== null;
  const [timing, setTiming] = useState<{ startedAt: string; duration?: number; route?: Workout["route"] } | null>(null);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const hasDraft = Boolean(timing || editingWorkoutId !== null || moves.length || customSessionName || exercisePickerOpen || Object.keys(activityData).length || activityType !== "strength" || setupOpen || workoutDay !== "Push" || split !== "3 Days Split" || muscleGroups !== defaultGroups.Push);
  React.useEffect(() => {
    if (!hasDraft) return;
    draftTabRef.current = "Training";
    return () => { draftTabRef.current = null; };
  }, [draftTabRef, hasDraft]);
  // Keep the session across tab switches and app restarts: it is filled in during a workout.
  React.useEffect(() => {
    void storage.get("sessionDraft").then((saved) => {
      if (!saved) return;
      const draft = JSON.parse(saved);
      setActivityType(draft.activityType);
      setCustomSessionName(draft.customSessionName);
      setEditingWorkoutId(draft.editingWorkoutId);
      setDraftDate(draft.draftDate);
      setDate(draft.draftDate || draft.date);
      setMoves(draft.moves);
      setSplit(draft.split);
      setWorkoutDay(draft.workoutDay);
      setMuscleGroups(draft.muscleGroups);
      setActivityData(draft.activityData);
      setTiming(draft.timing);
      setStartTime(draft.startTime || "");
      draftSourceId.current = draft.sourceId;
    }).catch(() => {}).finally(() => setDraftLoaded(true));
  }, []);
  React.useEffect(() => {
    if (!draftLoaded) return;
    // The id is stored with the draft, so saving twice can never create two workouts.
    if (hasDraft) draftSourceId.current ||= createWorkoutSourceId();
    void storage.set("sessionDraft", hasDraft ? JSON.stringify({ date, activityType, customSessionName, editingWorkoutId, draftDate, moves, split, workoutDay, muscleGroups, activityData, timing, startTime, sourceId: draftSourceId.current }) : "");
  }, [draftLoaded, date, activityType, customSessionName, editingWorkoutId, draftDate, moves, split, workoutDay, muscleGroups, activityData, timing, startTime]);
  // Siri can start a workout without the form: fill in its activity and start time.
  React.useEffect(() => {
    const status = live.status;
    if (!draftLoaded || !status || timing || editingWorkoutId !== null) return;
    void Promise.resolve().then(() => {
      const today = localDate();
      setActivityType(status.activity as ActivityType);
      setDraftDate(today);
      setDate(today);
      setTiming({ startedAt: new Date(status.startedAt * 1000).toISOString() });
    });
  }, [draftLoaded, live.status?.startedAt]);
  const sameDay = data.workouts.filter((workout) => workout.date === date);
  const lastPage = Math.max(0, Math.ceil(sameDay.length / 10) - 1);
  const historyPage = historyPageState.date === date ? Math.min(historyPageState.page, lastPage) : 0;
  const stored = sameDay.filter((workout) => workout.editable && typeof workout.id === "number");
  const selected = stored.filter((workout) => selectedWorkoutIds.includes(workout.id as number));
  // Offered only for records that can be copies of the same session as another one.
  const canSelect = (workout: typeof sameDay[number]) =>
    (selected.length ? selected : stored).some((other) => other.id !== workout.id && canMerge(workout, other));
  const sessionNumber = data.workouts.filter((workout) => workout.date === date && (workout.activityType || "strength") === activityType).length + 1;
  const defaultSessionName = activityTitles[activityType] + " #" + sessionNumber;
  const sessionName = customSessionName.trim() || defaultSessionName;
  const activityTypes = Object.keys(activityTitles) as ActivityType[];
  function change(i: number, move: DraftExercise) {
    setMoves(moves.map((current, n) => n === i ? move : current));
  }
  function selectDay(day: string) {
    setWorkoutDay(day);
    setMuscleGroups(defaultGroups[day] || []);
  }
  function previousExercise(exerciseName: string) {
    const sameGroups = (groups?: string[]) => [...(groups || [])].sort().join("|") === [...muscleGroups].sort().join("|");
    const sameContext = [...data.workouts]
      .filter((workout) => workout.date <= date && (workout.activityType || "strength") === activityType && workout.workoutDay === workoutDay && sameGroups(workout.muscleGroups))
      .sort((a, b) => b.date.localeCompare(a.date))
      .flatMap((workout) => workout.exercises || [])
      .find((exercise) => exercise.name.toLowerCase() === exerciseName.toLowerCase());
    if (sameContext) return sameContext;
    return [...data.workouts]
      .filter((workout) => workout.date <= date && (workout.activityType || "strength") === "strength")
      .sort((a, b) => b.date.localeCompare(a.date))
      .flatMap((workout) => workout.exercises || [])
      .find((exercise) => exercise.name.toLowerCase() === exerciseName.toLowerCase());
  }
  const muscleOptions = [...new Set(Object.values(defaultGroups).flat())];
  const sameMuscleGroups = (groups?: string[]) => [...(groups || [])].sort().join("|") === [...muscleGroups].sort().join("|");
  const exactHistory = data.workouts.filter((workout) => (workout.activityType || "strength") === activityType && workout.workoutDay === workoutDay && sameMuscleGroups(workout.muscleGroups));
  const dayHistory = data.workouts.filter((workout) => (workout.activityType || "strength") === activityType && workout.workoutDay === workoutDay);
  const relevantWorkouts = exactHistory.length ? exactHistory : dayHistory;
  const frequency = new Map<string, number>();
  for (const workout of relevantWorkouts) {
    for (const exercise of workout.exercises || []) frequency.set(exercise.name, (frequency.get(exercise.name) || 0) + 1);
  }
  const exerciseOptions = [...new Set([
    ...[...frequency.keys()].sort((a, b) => (frequency.get(b) || 0) - (frequency.get(a) || 0)),
    ...muscleGroups.flatMap((group) => groupExercises[group] || []),
  ])];
  // Typing searches every exercise, not only the muscle groups picked for today.
  const searchable = exerciseSearch.trim() ? [...new Set([...exerciseOptions, ...Object.values(groupExercises).flat()])] : exerciseOptions;
  const visibleExercises = searchable.filter((item) => item.toLowerCase().includes(exerciseSearch.trim().toLowerCase()));
  const repOptions = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20];
  function loadOptions(exerciseName: string) {
    const counts = new Map<number, number>();
    for (const workout of relevantWorkouts) for (const exercise of workout.exercises || []) {
      if (exercise.name.toLowerCase() !== exerciseName.toLowerCase()) continue;
      for (const set of exercise.sets) counts.set(set.weight, (counts.get(set.weight) || 0) + 1);
    }
    return counts.size
      ? [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 16).map(([weight]) => weight)
      : [0, 2.5, 5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100];
  }
  function addExercise(exerciseName: string) {
    if (moves.some((move) => move.name.toLowerCase() === exerciseName.toLowerCase())) {
      setExercisePickerOpen(false);
      setExerciseSearch("");
      return;
    }
    const previous = previousExercise(exerciseName);
    const newMove = {
      name: exerciseName,
      sets: previous
        ? previous.sets.map((set) => ({ reps: String(set.reps), ...(set.repsRight != null ? { repsRight: String(set.repsRight) } : {}), weight: String(set.weight), setType: set.setType || "normal" as const }))
        : empty().sets.map((set) => data.zepp?.sides && oneSided(exerciseName) ? { ...set, repsRight: "" } : set),
    };
    setMoves([...moves, newMove]);
    setExpandedExercise(exerciseName);
    setExerciseSearch("");
    setExercisePickerOpen(false);
  }
  function setPreset(index: number, count: number, reps: number) {
    const current = moves[index];
    const load = current.sets[0]?.weight || "";
    change(index, { ...current, sets: Array.from({ length: count }, () => ({ reps: String(reps), ...(current.sets[0].repsRight !== undefined ? { repsRight: String(reps) } : {}), weight: load, setType: "normal" })) });
  }
  function updateSet(index: number, setIndex: number, field: keyof DraftSet, value: string) {
    const move = moves[index];
    change(index, { ...move, sets: move.sets.map((set, n) => n === setIndex ? { ...set, [field]: value } : set) });
  }
  const [statsNote, setStatsNote] = useState("");
  function workoutStarted() {
    setStatsNote("");
    const today = localDate();
    setDraftDate(today);
    setDate(today);
    setTiming({ startedAt: new Date().toISOString() });
    setMoves((current) => current.map((move) => ({ ...move, sets: move.sets.map(({ period: _old, ...set }) => set) })));
    setSetupOpen(false);
  }
  function workoutEnded(last: WorkoutStatus | null) {
    if (!last) return;
    setStatsNote(routeNote(last));
    const duration = Math.round((Date.now() / 1000 - last.startedAt) / 6) / 10;
    setTiming({ startedAt: new Date(last.startedAt * 1000).toISOString(), duration, route: last.route });
    // Measured values fill whatever was not typed in.
    void savedTargets().then((targets) => {
      const score = effort(last.heartBuckets || {}, Number(targets.maxHr) || 190);
      if (score) setActivityData((current) => ({ ...current, effort: current.effort || String(score) }));
    });
    setActivityData((current) => ({ ...workoutStats(last, duration), ...Object.fromEntries(Object.entries(current).filter(([, value]) => value.trim())) }));
  }
  /** "Set done" also starts the break, so one tap covers both. */
  async function setDone(index: number, setIndex: number) {
    const now = live.status?.phase === "working" ? await live.startBreak() : await live.refresh();
    if (!now) return;
    // Resting: the last period is this set's work and the rest now running.
    const period = now.periods.length - 1;
    if (moves.some((move) => move.sets.some((set) => set.period === period))) return;
    setMoves((current) => current.map((move, i) => i !== index ? move : {
      ...move,
      sets: move.sets.map((set, n) => n === setIndex ? { ...set, period, workSeconds: now.periods[period].work } : set),
    }));
  }
  function saveSession() {
    if (activityType === "strength" && !moves.length) throw new Error("Add at least one exercise before saving this strength session.");
    // Every session needs its time: that is how Zepp's copy of it is recognised.
    let when = timing?.duration ? { startedAt: timing.startedAt, duration: timing.duration } : null;
    if (!when) {
      // A start recorded by workout mode is used as it is, even if its end was never seen.
      const start = timing?.startedAt ? new Date(timing.startedAt) : typedStart(draftDate || date, startTime);
      const minutes = Number(activityData.durationMin);
      if (!start) throw new Error("Enter the start time, for example 18:30 or 6:30 pm.");
      if (!(minutes > 0 && minutes <= 1440)) throw new Error("Enter how long the workout lasted, in minutes.");
      if (start.getTime() > Date.now()) throw new Error("The start time is in the future. Check the date and am/pm.");
      when = { startedAt: start.toISOString(), duration: minutes };
    }
    if (!draftSourceId.current) {
      draftSourceId.current = createWorkoutSourceId();
    }
    // Measured values are kept even where the activity has no box for them.
    const numbers = new Set((activityFields[activityType] || []).filter((field) => field.number).map((field) => field.key));
    ["durationMin", "distanceKm", "averageSpeedKph", "maxSpeedKph", "elevationM", "averageHeartRate", "maxHeartRate", "movingMin", "effort", "calories", "steps", "stepCalories", "stepDistanceKm", "bandAverageHeartRate", "bandMaxHeartRate"].forEach((key) => numbers.add(key));
    const metrics = Object.fromEntries(Object.entries(activityData).flatMap(([key, value]) =>
      value.trim() ? [[key, numbers.has(key) ? numeric(value.trim()) : value.trim()]] : []));
    save(editingWorkoutId === null ? "workouts" : `workouts/${editingWorkoutId}`, () => ({
      date: draftDate || date,
      name: sessionName,
      source: "fitnessbridge",
      sourceId: draftSourceId.current,
      activityType,
      // Start and length let the server match this to the strap's and Zepp's copy.
      ...when,
      // A server without split support only takes latitude and longitude.
      ...(data.zepp?.routes && timing?.route?.length ? { route: data.zepp.splits ? timing.route : timing.route.map((point) => point.slice(0, 2)) } : {}),
      activityData: metrics,
      ...(activityType === "strength" ? {
        split,
        workoutDay,
        muscleGroups,
        exercises: moves.map((move) => ({
          name: move.name.trim(),
          sets: move.sets.map((set) => ({
            weight: numeric(set.weight), reps: numeric(set.reps), setType: set.setType,
            ...(data.zepp?.sides && set.repsRight !== undefined ? { repsRight: numeric(set.repsRight) } : {}),
            // Older servers reject unknown fields; only the current one reports Zepp status.
            ...(data.zepp ? { workSeconds: set.workSeconds, restSeconds: set.restSeconds } : {}),
          })),
        })),
      } : {}),
    }), () => {
      setCustomSessionName("");
      setStartTime("");
      setEditingWorkoutId(null);
      setDraftDate(null);
      setMoves([]);
      setExpandedExercise(null);
      setActivityData({});
      setExerciseSearch("");
      setExercisePickerOpen(false);
      setTiming(null);
      draftSourceId.current = null;
      void storage.set("sessionDraft", "");  // also when the tab has been left
    }, editingWorkoutId === null ? undefined : "PUT");
  }
  function editWorkout(workout: NonNullable<typeof sameDay[number]>) {
    if (typeof workout.id !== "number") return;
    const manual = workout.sourceRecords?.find((record) => record.source === "fitnessbridge") as Partial<typeof workout> | undefined;
    const source = manual ? { ...workout, ...manual } : workout;
    setEditingWorkoutId(workout.id);
    setDraftDate(workout.date);
    setActivityType(source.activityType || "strength");
    // A band-detected session has only Zepp's name: start from the default for the chosen type.
    setCustomSessionName(manual ? source.name : "");
    setSplit(source.split || "3 Days Split");
    setWorkoutDay(source.workoutDay || "Push");
    setMuscleGroups(source.muscleGroups || defaultGroups[source.workoutDay || "Push"] || []);
    setMoves((source.exercises || []).map((exercise) => ({
      name: exercise.name,
      sets: exercise.sets.map((set) => ({
        reps: String(set.reps),
        ...(set.repsRight != null ? { repsRight: String(set.repsRight) } : {}),
        weight: String(set.weight),
        setType: set.setType || "normal",
        workSeconds: set.workSeconds,
        restSeconds: set.restSeconds,
      })),
    })));
    setActivityData(Object.fromEntries(Object.entries(source.activityData || {}).map(([key, value]) => [key, value == null ? "" : String(value)])));
    draftSourceId.current = source.sourceId || `fitnessbridge-edit-${workout.id}`;
    setTiming(source.startedAt ? { startedAt: source.startedAt, duration: source.duration, route: source.route } : null);
    setStartTime("");
    setExerciseSearch("");
    setExercisePickerOpen(false);
    setExpandedExercise(null);
    scrollToTop();
  }
  function cancelWorkoutEdit() {
    setEditingWorkoutId(null);
    setDraftDate(null);
    setCustomSessionName("");
    setMoves([]);
    setActivityData({});
    setTiming(null);
    setStartTime("");
    draftSourceId.current = null;
  }
  function mergeSelectedWorkouts() {
    if (selectedWorkoutIds.length < 2) return;
    save("workouts/merge", () => ({ ids: selectedWorkoutIds }), () => {
      setSelectedWorkoutState({ date, ids: [] });
      setMergeSelectionOpen(false);
    });
  }
  function deleteWorkout(id: number) {
    save(`workouts/${id}`, () => ({}), () => {
      setDeleteConfirmId(null);
      if (editingWorkoutId === id) cancelWorkoutEdit();
      setSelectedWorkoutState((current) => ({
        date,
        ids: current.date === date ? current.ids.filter((selected) => selected !== id) : [],
      }));
    }, "DELETE");
  }
  return <>
    <View style={grid}>
      <Card title={editingWorkoutId === null ? "Log a session" : "Edit session"} wide>
        <DatePicker value={date} set={setDate} />
        <Field title="Session name" value={customSessionName || defaultSessionName} set={setCustomSessionName} placeholder="Activity type #" />
        <Label bold>Activity type</Label>
        <Pressable accessibilityRole="button" disabled={running} onPress={() => setActivityTypeOpen(!activityTypeOpen)} style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, flexDirection: "row", justifyContent: "space-between" }}>
          <Label bold>{activityTitles[activityType]}</Label><Label muted>{activityTypeOpen ? "⌃" : "⌄"}</Label>
        </Pressable>
        {activityTypeOpen && <ChoiceScroll>{activityTypes.map((type) => <Button key={type} title={activityTitles[type]} secondary={activityType !== type} action={() => { setActivityType(type); setActivityData({}); setActivityTypeOpen(false); }} />)}</ChoiceScroll>}

        {Platform.OS === "ios" && editingWorkoutId === null && <WorkoutControls activity={activityType} workout={live} onStart={workoutStarted} onEnd={workoutEnded} />}
        {!running && !!statsNote && <Label muted>{statsNote}</Label>}
        {!running && !!timing?.duration && <Label muted>Workout timed: {fmt(timing.duration)} min</Label>}
        {activityType === "strength" ? <>
          <Pressable accessibilityRole="button" onPress={() => setSetupOpen(!setupOpen)} style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10, flexDirection: "row", justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}><Label bold>{split} · {workoutDay || "Choose day"}</Label><Label size={12} muted>{muscleGroups.join(", ") || "Choose muscle groups"}</Label></View><Label muted>{setupOpen ? "Done" : "Edit"}</Label>
          </Pressable>
          {setupOpen && <View style={{ gap: 10, padding: 11, borderRadius: 12, backgroundColor: c.fill }}>
            <Label bold>Training split</Label>
            <ChoiceScroll>{splitOptions.map((option) => <Button key={option} title={option} secondary={split !== option} action={() => {
              setSplit(option);
              if (option === "3 Days Split") selectDay("Push");
              else if (option === "Upper / Lower") selectDay("Upper");
              else if (option === "Full Body") selectDay("Full body");
              else setWorkoutDay("");
            }} />)}</ChoiceScroll>
            {split === "3 Days Split" ? <>
              <Label bold>Workout day</Label>
              <ChoiceScroll>{["Push", "Pull", "Legs"].map((day) => <Button key={day} title={day} secondary={workoutDay !== day} action={() => selectDay(day)} />)}</ChoiceScroll>
            </> : split === "Upper / Lower" ? <ChoiceScroll>{["Upper", "Lower"].map((day) => <Button key={day} title={day} secondary={workoutDay !== day} action={() => selectDay(day)} />)}</ChoiceScroll> : split === "Full Body" ? <Button title="Full body" secondary={false} action={() => selectDay("Full body")} /> : <Field title="Workout day" value={workoutDay} set={setWorkoutDay} placeholder={split === "One Body Part a Day" ? "Chest" : "Day 1"} />}
            <Label bold>Muscle groups</Label>
            <ChoiceScroll>{muscleOptions.map((group) => <Button key={group} title={group} secondary={!muscleGroups.includes(group)} action={() => setMuscleGroups(muscleGroups.includes(group) ? muscleGroups.filter((item) => item !== group) : [...muscleGroups, group])} />)}</ChoiceScroll>
          </View>}
          <View style={{ gap: 12, borderTopWidth: 1, borderColor: c.border, paddingTop: 12 }}>
            <View style={{ ...row, justifyContent: "space-between" }}>
              <View><Label bold>Exercises</Label><Label size={12} muted>{moves.length ? moves.length + " added" : "Add exercises to this session"}</Label></View>
              <Button secondary title={exercisePickerOpen ? "Close list" : "+ Add exercise"} action={() => { setExercisePickerOpen(!exercisePickerOpen); setExerciseSearch(""); }} />
            </View>
            {exercisePickerOpen && <View style={{ gap: 9 }}>
              <Field title="Search exercises" value={exerciseSearch} set={setExerciseSearch} placeholder="Type an exercise name" />
              <View style={{ maxHeight: 250, borderWidth: 1, borderColor: c.border, borderRadius: 12, overflow: "hidden" }}>
                <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="always">
                  {visibleExercises.length ? visibleExercises.map((exerciseName, index) => {
                    const previous = previousExercise(exerciseName);
                    const count = frequency.get(exerciseName);
                    return <Pressable key={exerciseName} accessibilityRole="button" onPress={() => addExercise(exerciseName)} style={{ paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: index === visibleExercises.length - 1 ? 0 : 1, borderBottomColor: c.border }}>
                      <View style={{ ...row, justifyContent: "space-between" }}>
                        <Label bold>{exerciseName}</Label>
                        {count ? <Label size={12} muted>{count}× logged</Label> : null}
                      </View>
                      {previous && <Label size={12} muted>Last: {previous.sets.map(setText).join(" · ")}</Label>}
                    </Pressable>;
                  }) : <View style={{ padding: 14 }}><Label muted>No matching exercise.</Label></View>}
                </ScrollView>
              </View>
              {!!exerciseSearch.trim() && !searchable.some((exercise) => exercise.toLowerCase() === exerciseSearch.trim().toLowerCase()) && <Button secondary title={'Add custom exercise: ' + exerciseSearch.trim()} action={() => addExercise(exerciseSearch.trim())} />}
            </View>}
            {!moves.length && !exercisePickerOpen && <Label muted>No exercises yet. Tap Add exercise to choose one.</Label>}
            {moves.map((move, index) => {
            const previous = move.name ? previousExercise(move.name) : undefined;
            const expanded = expandedExercise === move.name;
            return <View key={move.name} style={{ gap: 12, borderTopWidth: 1, borderColor: c.border, paddingTop: 12 }}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpandedExercise(expanded ? null : move.name)} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <View><Label bold>{"Exercise " + (index + 1) + " · " + move.name}</Label><Label size={12} muted>{move.sets.length + (move.sets.length === 1 ? " set" : " sets")}</Label></View>
                <Label muted>{expanded ? "Hide" : "Edit"}</Label>
              </Pressable>
              {expanded && <>
              {!!previous && <Label muted>Previous session: {previous.sets.map(setText).join(" · ")}</Label>}
              <Pressable accessibilityRole="button" onPress={() => setPresetsOpen(presetsOpen === index ? null : index)}><Label size={12} muted>{presetsOpen === index ? "Hide set presets" : "Set presets ▾"}</Label></Pressable>
              {presetsOpen === index && <ChoiceScroll>{[["5×5", 5, 5], ["3×10", 3, 10], ["5×8", 5, 8], ["8–12 reps", 3, 12]].map(([label, count, reps]) => <Button key={String(label)} title={String(label)} secondary action={() => { setPreset(index, Number(count), Number(reps)); setPresetsOpen(null); }} />)}</ChoiceScroll>}
              {move.sets.map((set, setIndex) => <View key={setIndex} style={{ gap: 8 }}>
                <Label muted>Set #{setIndex + 1}</Label>
                <View style={{ ...row, alignItems: "flex-start" }}>
                  <ValueSelector title={set.repsRight === undefined ? "Reps" : "Left reps"} value={set.reps} set={(value) => updateSet(index, setIndex, "reps", value)} values={repOptions} />
                  {set.repsRight !== undefined && <ValueSelector title="Right reps" value={set.repsRight} set={(value) => updateSet(index, setIndex, "repsRight", value)} values={repOptions} />}
                  <ValueSelector title="Load (kg)" value={set.weight} set={(value) => updateSet(index, setIndex, "weight", value)} values={loadOptions(move.name)} />
                </View>
                <Pressable accessibilityRole="button" onPress={() => setSetTypeOpen(setTypeOpen === index + ":" + setIndex ? null : index + ":" + setIndex)}><Label size={12} muted>Set type: {set.setType.replace("_", " ")} {setTypeOpen === index + ":" + setIndex ? "⌃" : "⌄"}</Label></Pressable>
                {running && set.period === undefined && <Button title="Set done" action={() => void setDone(index, setIndex)} />}
                {set.workSeconds !== undefined && <Label size={12} muted>Work {clock(set.workSeconds)} · Rest {clock((set.period !== undefined ? live.status?.periods[set.period]?.rest : undefined) ?? set.restSeconds ?? 0)}</Label>}
                {setTypeOpen === index + ":" + setIndex && <ChoiceScroll>{(["normal", "warm_up", "drop_set", "failure"] as const).map((setType) => <Button key={setType} title={setType.replace("_", " ")} secondary={set.setType !== setType} action={() => { updateSet(index, setIndex, "setType", setType); setSetTypeOpen(null); }} />)}</ChoiceScroll>}
              </View>)}
              <ChoiceScroll>
                <Button secondary title="+ Set" action={() => change(index, { ...move, sets: [...move.sets, (({ reps, repsRight, weight, setType }) => ({ reps, ...(repsRight !== undefined ? { repsRight } : {}), weight, setType }))(move.sets[move.sets.length - 1])] })} />
                {move.sets.length > 1 && <Button secondary title="Remove set" action={() => change(index, { ...move, sets: move.sets.slice(0, -1) })} />}
                {!!data.zepp?.sides && <Button secondary title={move.sets[0].repsRight === undefined ? "Left and right reps" : "Same reps both sides"} action={() => change(index, { ...move, sets: move.sets.map(({ repsRight, ...set }) => move.sets[0].repsRight === undefined ? { ...set, repsRight: set.reps } : set) })} />}
                <Button secondary title="Remove exercise" action={() => { setMoves(moves.filter((_, n) => n !== index)); setExpandedExercise(null); }} />
              </ChoiceScroll>
              </>}
            </View>;
            })}
          </View>
        </> : <View style={{ gap: 12 }}>
          <Label bold>{activityTitles[activityType]} details</Label>
          {(activityFields[activityType] || []).map((field) => field.options ? <View key={field.key} style={{ gap: 7 }}>
            <Label muted bold size={13}>{field.title}</Label>
            <ChoiceScroll>{field.options.map((option) => <Button key={option} title={option} secondary={activityData[field.key] !== option} action={() => setActivityData({ ...activityData, [field.key]: option })} />)}</ChoiceScroll>
          </View> : <Field key={field.key} title={field.title} number={field.number} value={activityData[field.key] || ""} set={(value) => setActivityData({ ...activityData, [field.key]: value })} multiline={field.key === "notes"} />)}
        </View>}
        {!running && !timing?.duration && <View style={{ gap: 12 }}>
          {timing?.startedAt
            ? <Label muted>Started at {new Date(timing.startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</Label>
            : <Field title="Start time (required)" value={startTime} set={setStartTime} placeholder="18:30 or 6:30 pm" />}
          {!(activityFields[activityType] || []).some((field) => field.key === "durationMin") && <Field title="Duration in minutes (required)" number value={activityData.durationMin || ""} set={(durationMin) => setActivityData({ ...activityData, durationMin })} />}
        </View>}
        {!running && (editingWorkoutId !== null || !!timing || !!moves.length) && <Button title={editingWorkoutId !== null ? "Cancel editing" : "Discard draft"} secondary action={cancelWorkoutEdit} />}
        {running ? <Label muted>End the workout to save it.</Label> : <Button title={editingWorkoutId === null ? "Save workout" : "Save changes"} action={saveSession} />}
      </Card>
      <Card title="Session history">
        {stored.some(canSelect) || mergeSelectionOpen ? <View style={{ gap: 8 }}>
          <Button title={mergeSelectionOpen ? "Cancel merge selection" : "Merge sessions"} secondary action={() => {
            setMergeSelectionOpen(!mergeSelectionOpen);
            setSelectedWorkoutState({ date, ids: [] });
          }} />
          {mergeSelectionOpen && <Label muted>Select records of the same session. Only those whose times overlap can be merged.</Label>}
          {selectedWorkoutIds.length > 1 && <Button title={`Merge ${selectedWorkoutIds.length} sessions`} action={mergeSelectedWorkouts} />}
        </View> : null}
        {!sameDay.length && <Label muted>No sessions logged for this date.</Label>}
        {sameDay.slice(historyPage * 10, historyPage * 10 + 10).map((workout, index) => {
          const workoutId = typeof workout.id === "number" ? workout.id : null;
          return <View key={workoutId ?? String(workout.date) + workout.name + index} style={{ gap: 6, borderTopWidth: index ? 1 : 0, borderTopColor: c.border, paddingTop: index ? 14 : 0 }}>
          <Label muted size={13}>{workout.date} · {activityTitles[workout.activityType || "strength"]}{workout.sources && workout.sources.length > 1 ? ` · Combined: ${workout.sources.join(" + ")}` : ""}</Label>
          <Label bold size={17}>{workout.name}{workout.duration != null ? " · " + fmt(workout.duration) + " min" : ""}</Label>
          {workout.workoutDay ? <Label muted>{workout.split} · {workout.workoutDay}{workout.muscleGroups?.length ? " · " + workout.muscleGroups.join(", ") : ""}</Label> : null}
          {Platform.OS === "ios" && (workout.route?.length ?? 0) > 1 && <RouteMap workout={workout} />}
          <SessionExtras workout={workout} all={data.workouts} />
          {workout.exercises?.map((exercise, exerciseIndex) => <View key={exercise.name + exerciseIndex}>
            <Label>{exercise.name}</Label>
            <Label muted>{exercise.sets.map((set) => setText(set) + (set.setType && set.setType !== "normal" ? " (" + set.setType.replace("_", " ") + ")" : "") + (set.workSeconds != null ? " · work " + clock(set.workSeconds) + ", rest " + clock(set.restSeconds ?? 0) : "")).join("  /  ")}</Label>
          </View>)}
          {!!workout.exercises?.length && <Label muted>Volume: {fmt(volumeOf(workout.exercises))} kg</Label>}
          {!!workout.activityData && Object.entries(workout.activityData).filter(([, value]) => value != null && value !== "").map(([key, value]) => <Label key={key} muted>{key.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase())}: {String(value)}</Label>)}
          {!running && workout.editable && workoutId !== null && <View style={{ ...row, flexWrap: "wrap" }}>
            {mergeSelectionOpen && (selectedWorkoutIds.includes(workoutId) || canSelect(workout)) && <Button title={selectedWorkoutIds.includes(workoutId) ? "Selected" : "Select"} secondary action={() => selectWorkout(workoutId)} />}
            <Button title={workout.sourceRecords?.some((record) => record.source === "fitnessbridge") ? "Edit" : "Classify and edit"} secondary action={() => editWorkout(workout)} />
            <Button title="Delete" secondary action={() => setDeleteConfirmId(deleteConfirmId === workoutId ? null : workoutId)} />
          </View>}
          {workout.editable && workoutId !== null && deleteConfirmId === workoutId && <View style={{ ...row, flexWrap: "wrap" }}>
            <Label color={c.error}>Delete this workout?</Label>
            <Button title="Keep workout" secondary action={() => setDeleteConfirmId(null)} />
            <Button title="Confirm delete" action={() => workoutId !== null && deleteWorkout(workoutId)} />
          </View>}
        </View>;
        })}
        {sameDay.length > 10 && <View style={row}><Button title="Previous" secondary action={() => setHistoryPage(Math.max(0, historyPage - 1))} /><Label>{historyPage + 1} / {Math.ceil(sameDay.length / 10)}</Label><Button title="Next" secondary action={() => setHistoryPage(Math.min(Math.ceil(sameDay.length / 10) - 1, historyPage + 1))} /></View>}
      </Card>
    </View>
    <View style={grid}><ProgressCard workouts={data.workouts} /></View>
    {activityType === "strength" && <View style={grid}><History days={data.days.filter((item) => item.date <= date).slice(-30)} field="volume" title="Volume · 30 days" unit="kg" /></View>}
  </>;
}
