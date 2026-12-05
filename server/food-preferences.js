import { fail, text } from "./model.js";

export function foodTerms(values = []) {
  if (!Array.isArray(values) || values.length > 100)
    fail(400, "Enter up to 100 food names or ingredients per list.");
  return [
    ...new Map(
      values.map((value) => {
        const term = text(value, 160, true);
        return [
          term.normalize("NFKC").replace(/\s+/g, " ").toLowerCase(),
          term,
        ];
      }),
    ).values(),
  ];
}
export function foodPreferences(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    fail(400, "Invalid food preferences.");
  return Object.fromEntries(
    ["allergens", "allergic", "disliked", "fine"].map((key) => [
      key,
      foodTerms(value[key]),
    ]),
  );
}

export function eventFoodAllergies(store, event, household) {
  const invited = new Set(event.invited);
  const people = store
    .list("guest", household)
    .filter((person) => !person.deceased && invited.has(person.id));
  const labels = (key) =>
    [
      ...new Map(
        people
          .flatMap((person) => person.foodPreferences?.[key] || [])
          .map((term) => [
            term.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase(),
            term,
          ]),
      ).values(),
    ].sort((a, b) => a.localeCompare(b));
  return { ingredients: labels("allergens"), dishes: labels("allergic") };
}
