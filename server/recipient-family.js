import { createHash } from "node:crypto";
import { addressInput } from "./addresses.js";
import { fail, id, text } from "./model.js";

function roster(store, subject) {
  const { household, guest } = subject;
  const primary = store.get("guest", guest, household);
  const address =
    primary.address && store.get("address", primary.address, household);
  const contacts = store.list("guest", household);
  const adults = new Set(
    contacts
      .filter(
        (person) =>
          !person.parent &&
          (person.id === guest || (address && person.address === address.id)),
      )
      .map((person) => person.id),
  );
  const members = contacts.filter((person) =>
    adults.has(person.parent || person.id),
  );
  const revision = createHash("sha256")
    .update(
      JSON.stringify([
        address?.id || "",
        address?.version || 0,
        members.map(({ id, version }) => [id, version]),
      ]),
    )
    .digest("hex");
  return { primary, address, members, revision };
}

export function recipientFamilyView(store, subject) {
  const { members, revision } = roster(store, subject);
  return {
    revision,
    members: members.map(({ id, first, last, suffix, parent }) => ({
      id,
      first,
      last: parent ? "" : last,
      suffix,
      child: !!parent,
    })),
  };
}

export function saveRecipientFamily(store, subject, input, validateGuest) {
  const { household } = subject;
  const { primary, address, members, revision } = roster(store, subject);
  if (revision !== input.revision)
    fail(
      409,
      "Family information changed. Close and reopen this editor before saving.",
    );
  if (!Array.isArray(input.members) || input.members.length > 200)
    fail(400, "Check your family members.");
  const existing = new Map(members.map((person) => [person.id, person]));
  const updates = new Map();
  for (const value of input.members) {
    if (!value || typeof value !== "object" || Array.isArray(value))
      fail(400, "Check your family members.");
    const previous = value.id && existing.get(value.id);
    if (value.id && (!previous || updates.has(value.id)))
      fail(400, "Check your family members.");
    const parent = previous
      ? previous.parent
      : value.child === true
        ? primary.id
        : "";
    updates.set(value.id || id(), {
      first: text(value.first, 80, true),
      last: parent ? "" : text(value.last || "", 80),
      suffix: text(value.suffix || "", 30),
      phone: parent ? "" : text(value.phone || "", 50),
      parent,
    });
  }
  const addressLines = text(input.address || "", 500);
  let destination = address?.id || "";
  if (
    addressLines ||
    (!address &&
      [...updates].some(
        ([key, member]) => !existing.has(key) && !member.parent,
      ))
  ) {
    destination ||= id();
    const label =
      address?.label ||
      text((primary.last || primary.first) + " Household", 100, true);
    store.put(
      "address",
      destination,
      household,
      addressInput(
        { label, ...(addressLines ? { lines: addressLines } : {}) },
        address || {},
      ),
      address?.version,
    );
  }
  for (const key of new Set([...existing.keys(), ...updates.keys()])) {
    const before = existing.get(key);
    const update = updates.get(key);
    if (!update && before.address === destination) continue;
    const raw = {
      ...before,
      ...update,
      address: destination,
      phone: update?.phone || before?.phone || "",
    };
    const next = validateGuest(raw, store, household, before);
    if (
      !before ||
      Object.keys(next).some(
        (field) =>
          JSON.stringify(next[field]) !== JSON.stringify(before[field]),
      )
    )
      store.put("guest", key, household, next, before?.version);
  }
  return !address && destination ? destination : "";
}
