const normalize = (value) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const citrus = [
  "citrus",
  "lemon",
  "lime",
  "orange",
  "grapefruit",
  "mandarin",
  "tangerine",
  "clementine",
  "pomelo",
  "kumquat",
  "bergamot",
  "yuzu",
  "calamansi",
];
const dairy = [
  "dairy",
  "milk",
  "butter",
  "buttermilk",
  "cream",
  "cheese",
  "yogurt",
  "yoghurt",
  "ghee",
  "whey",
  "casein",
  "caseinate",
  "custard",
  "kefir",
  "mozzarella",
  "cheddar",
  "parmesan",
  "ricotta",
  "feta",
  "mascarpone",
];
const nonDairy =
  /\b(?:almond|oat|soy|soya|coconut|rice|cashew|pea|hemp|plant based) (?:milk|cream|butter|yogurt)\b|\b(?:peanut|almond|cashew|cocoa|apple) butter\b|\b(?:cream of tartar|butter beans?)\b|\b(?:dairy free|plant based|vegan) (?:milk|butter|cream|cheese|yogurt)\b/g;
const includesFood = (ingredient, term) => {
  const [last] = term.split(" ").slice(-1);
  const plural = /[^aeiou]y$/.test(last)
    ? term.slice(0, -1) + "ies"
    : /(?:s|x|z|ch|sh)$/.test(last)
      ? term + "es"
      : term + "s";
  const singular = /[^aeiou]ies$/.test(last)
    ? term.slice(0, -3) + "y"
    : /(?:ches|shes|xes|zes|sses)$/.test(last)
      ? term.slice(0, -2)
      : /[^suia]s$/.test(last)
        ? term.slice(0, -1)
        : term;
  return [term, plural, singular].some((name) =>
    (" " + ingredient + " ").includes(" " + name + " "),
  );
};

export function ingredientAllergens(ingredients, allergens) {
  const lines = ingredients.map(normalize);
  return allergens.filter((allergen) => {
    const key = normalize(allergen);
    if (!key) return false;
    return lines.some((line) => {
      if (key === "citrus")
        return citrus.some((term) =>
          includesFood(
            line.replace(/\borange (?:bell )?peppers?\b/g, ""),
            term,
          ),
        );
      const dairyLine = line.replace(nonDairy, "");
      if (key === "dairy")
        return dairy.some((term) => includesFood(dairyLine, term));
      return includesFood(dairy.includes(key) ? dairyLine : line, key);
    });
  });
}
