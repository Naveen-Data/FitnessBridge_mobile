import type { NutritionFood, Snapshot, SpokenFood } from "./data";

export type Meal = Snapshot["meals"][number];
export type MealType = "breakfast" | "lunch" | "snack" | "dinner";
export const mealTypes: MealType[] = ["breakfast", "lunch", "snack", "dinner"];
export type PlateItem = { food: NutritionFood; grams: string; preparation: string; servingG?: number; servingName?: string;
  /** From a spoken sentence: the words for this food, and other foods it may have been. */
  said?: string; others?: NutritionFood[] };

export const mealTypeAt = (hour: number): MealType =>
  hour >= 4 && hour < 11 ? "breakfast" : hour >= 11 && hour < 16 ? "lunch" : hour >= 19 || hour < 4 ? "dinner" : "snack";

/** 100 g is the basis every food is listed in, not a portion anyone chose. */
export const portionOf = (food: NutritionFood) =>
  food.servingG && food.servingG !== 100 ? { servingG: food.servingG, servingName: "serving" } : {};

export function toItem(ingredient: NonNullable<Meal["ingredients"]>[number]): PlateItem {
  const sourceId = ingredient.sourceId || ingredient.name.toLowerCase();
  return {
    food: {
      id: sourceId, provider: ingredient.source || "custom", sourceId, name: ingredient.name, brand: null, basis: "per_100g",
      servingG: ingredient.servingG ?? null,
      nutrients: ingredient.nutrientsPer100g || { caloriesKcal: null, proteinG: null, carbsG: null, fatG: null, fiberG: null, micronutrients: {} },
    },
    grams: String(ingredient.quantity),
    preparation: ingredient.preparation,
    ...(ingredient.servingG ? { servingG: ingredient.servingG, servingName: ingredient.servingName || "serving" } : {}),
  };
}

/** The product number in a scanned code, or null for a batch number, a web link and the like. */
export function productCode(text: string, type = "") {
  // Square codes can wrap it: (01) and 14 digits, or a link with /01/ and the digits.
  const wrapped = text.match(/^(?:\][A-Za-z]\d)?\x1d?\(?01\)?(\d{14})/) ?? text.match(/\/01\/(\d{8,14})(?!\d)/);
  const code = wrapped?.[1] ?? text;
  if (/^\d{8}$/.test(code) && /upc_?e/i.test(type)) return code; // its check digit belongs to the longer form
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return null;
  const sum = [...code].reverse().reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
  return sum % 10 ? null : code.replace(/^0(?=\d{13}$)/, "");
}

/** Dictation arrives in pieces, and sometimes the last piece repeats everything before it. */
export function joinSpeech(before: string, part: string) {
  const [a, b] = [before.trim(), part.trim()];
  if (!a || (b + " ").toLowerCase().startsWith(a.toLowerCase() + " ")) return b || a;
  return !b || a.toLowerCase().endsWith(" " + b.toLowerCase()) ? a : a + " " + b;
}

/** Form values for one amount as values per 100 g. Without a portion size they already are. */
export const per100 = (value: number | null, size: number | null, per: string | undefined) =>
  value == null ? null : Math.round(value * (size && per !== "100" ? 100 / size : 1) * 100) / 100;

/** Foods logged before, most used first, each with the amount and portion last used. */
export function recentFoods(meals: Meal[], limit = 8): PlateItem[] {
  const seen = new Map<string, { item: PlateItem; count: number; last: string }>();
  for (const meal of [...meals].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)) {
    for (const ingredient of meal.ingredients || []) {
      if (!ingredient.nutrientsPer100g) continue;
      const item = toItem(ingredient);
      const key = item.food.provider + ":" + item.food.sourceId;
      seen.set(key, { item, count: (seen.get(key)?.count || 0) + 1, last: meal.date });
    }
  }
  return [...seen.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last)).slice(0, limit).map((entry) => entry.item);
}

/** The user's foods as sent along with a sentence. */
export const usualNames = (usual: PlateItem[]) =>
  usual.map(({ food, servingG, servingName }) => ({ name: food.name.slice(0, 120), ...(servingG ? { servingG, servingName } : {}) }));

/** Foods found for a sentence or photo as plate items, and the words nothing was found for. */
export function plateFrom(found: SpokenFood[], usual: PlateItem[]) {
  const plate: PlateItem[] = [], missing: string[] = [];
  for (const { said, search, grams, usual: known, food, others } of found) {
    const item = known != null && usual[known] ? usual[known]
      : food ? { food, grams: String(portionOf(food).servingG || 100), preparation: "as entered", ...portionOf(food) } : null;
    if (item) plate.push({ ...item, ...(grams ? { grams: String(grams) } : {}), said, others });
    else missing.push(search);
  }
  return { plate, missing };
}

const capital = (word: string) => word[0].toUpperCase() + word.slice(1);
/** The name a meal gets when none is typed. */
export const mealName = (items: PlateItem[], meals: Meal[], date: string, type: MealType) =>
  items.length === 1 ? items[0].food.name
    : capital(type) + " #" + (meals.filter((meal) => meal.date === date && (meal.mealType || "snack") === type).length + 1);

/** The latest earlier meal of this type, to log again. */
export const lastMeal = (meals: Meal[], type: MealType) =>
  meals.filter((meal) => (meal.mealType || "snack") === type && meal.ingredients?.length)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)[0];

export const kcalOf = (item: PlateItem) => {
  const per100 = item.food.nutrients.caloriesKcal, grams = Number(item.grams);
  return per100 == null || !Number.isFinite(grams) ? null : (per100 * grams) / 100;
};

/** One step of the +/- buttons: half a portion, or 10 g. */
export function step(item: PlateItem, direction: 1 | -1) {
  const size = item.servingG ? item.servingG / 2 : 10;
  return String(Math.round(Math.max(size, (Number(item.grams) || 0) + direction * size) * 10) / 10);
}

/** Brands arrive as text or a list, sometimes with a language prefix such as "xx:". */
export const brandText = (brand: unknown) =>
  [brand || []].flat().join(", ").replace(/^\{|\}$/g, "").replace(/"/g, "").replace(/\b[a-z]{2}:/g, "");

/** "saturatedFatG" as its name and unit. */
export function microParts(key: string) {
  const [, name, unit] = key.match(/^(.*?)(Mg|Mcg|G)?$/) || [];
  const words = (name || key).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/^vitamin (\w+)$/, (_, letter) => "vitamin " + letter.toUpperCase());
  return { name: words[0].toUpperCase() + words.slice(1), unit: unit === "Mcg" ? "µg" : (unit || "").toLowerCase() };
}
export const microLabel = (key: string, value: string) => {
  const { name, unit } = microParts(key);
  return name + " " + value + (unit ? " " + unit : "");
};

/** Printed on most packets, in this order, so they can be typed in or read from a photo. */
export const labelMicros = ["sugarG", "addedSugarG", "saturatedFatG", "transFatG", "cholesterolMg", "sodiumMg"];

/** Every value known about a food in packet order: per 100 g, and in the amount eaten. */
export function facts(profile: NutritionFood["nutrients"], grams: number) {
  const { micronutrients: micros = {}, caloriesKcal, proteinG, carbsG, fatG, fiberG } = profile;
  const line = (name: string, unit: string, value: number | null | undefined, part = false) =>
    ({ name, unit, part, per100: value ?? null, amount: value == null || !(grams > 0) ? null : (value * grams) / 100 });
  const parts = (keys: string[], part: boolean) => keys.filter((key) => micros[key] != null).map((key) => {
    const { name, unit } = microParts(key);
    return line(name, unit, micros[key], part);
  });
  const sugars = ["sugarG", "addedSugarG"], fats = ["saturatedFatG", "transFatG"];
  return [
    line("Calories", "kcal", caloriesKcal), line("Protein", "g", proteinG),
    line("Carbs", "g", carbsG), ...parts(sugars, true),
    line("Fat", "g", fatG), ...parts(fats, true),
    line("Fiber", "g", fiberG),
    ...parts(Object.keys(micros).filter((key) => ![...sugars, ...fats].includes(key)).sort(), false),
  ];
}
