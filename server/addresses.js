import { addressParts, addressLines } from "../public/address-system.js";
import { text, id, fail } from "./model.js";
import { addressBookPhone } from "./features.js";
export function addressInput(input, existing = {}) {
  const keys = ["street", "city", "state", "zip"];
  const legacyEdit =
    input.lines !== undefined &&
    input.lines !== existing.lines &&
    keys.every(
      (key) => input[key] === undefined || input[key] === existing[key],
    );
  const structured =
    !legacyEdit && keys.some((key) => input[key] !== undefined);
  const parts = addressParts(
    structured
      ? { ...addressParts(existing), ...input }
      : { lines: input.lines ?? existing.lines ?? "" },
  );
  for (const key of ["street", "city", "state", "zip"])
    parts[key] = text(
      parts[key],
      key === "street" ? 500 : key === "zip" ? 30 : 100,
    );
  return {
    ...existing,
    label: text(input.label ?? existing.label, 100, true),
    ...parts,
    lines: structured
      ? text(addressLines(parts), 500)
      : text(input.lines ?? existing.lines ?? "", 500),
    notes: text(input.notes ?? existing.notes ?? "", 20000),
    phone: addressBookPhone(input.phone ?? existing.phone ?? ""),
  };
}

export function saveAddressDraft(store, household, draft) {
  if (!draft || typeof draft !== "object" || Array.isArray(draft))
    fail(400, "Invalid shared address.");
  const key = draft.id ? text(draft.id, 100) : id();
  const current = draft.id ? store.get("address", key, household) : null;
  if (draft.id && !current) fail(404, "Record not found.");
  if (current && !Number.isSafeInteger(draft.version))
    fail(409, "Address changed. Review it before saving.");
  return store.put(
    "address",
    key,
    household,
    addressInput(draft, current || {}),
    current ? draft.version : undefined,
  ).id;
}
