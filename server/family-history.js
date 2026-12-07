import { fail, text } from "./model.js";

export function familyMoveDate(value) {
  const date = text(value || "", 10);
  if (date) {
    const time = Date.parse(date + "T12:00:00Z");
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(time) ||
      new Date(time).toISOString().slice(0, 10) !== date
    )
      fail(400, "Choose a valid move-in date.");
  }
  return date;
}

export function trackFamilyAddress(
  store,
  household,
  previous,
  physical,
  moveIn,
) {
  const existing = store.get("family-address-history", household, household);
  if (!previous?.lines && !physical?.lines) return;
  const addresses = [...(existing?.addresses || [])];
  if (!addresses.length && previous?.lines)
    addresses.push({ address: previous.lines, movedIn: "" });
  const latest = addresses.at(-1);
  const movedIn = familyMoveDate(moveIn);
  if (physical?.lines && latest?.address !== physical.lines)
    addresses.push({ address: physical.lines, movedIn });
  else if (latest && physical?.lines && moveIn !== undefined)
    addresses[addresses.length - 1] = { ...latest, movedIn };
  if (JSON.stringify(addresses) !== JSON.stringify(existing?.addresses || []))
    store.put(
      "family-address-history",
      household,
      household,
      { addresses },
      existing?.version,
    );
}

export function familyHistoryArchive(store, household, expiration) {
  const owner =
    store.one("SELECT owner FROM family_owners WHERE household=?", household)
      ?.owner ||
    store.one(
      "SELECT id FROM users WHERE household=? AND role='host' ORDER BY rowid LIMIT 1",
      household,
    )?.id;
  const identity =
    owner && store.get("host-person", owner, household)?.identity;
  const profile =
    identity && store.get("personal-member", identity, "platform")?.profile;
  const roster =
    store.get("host-family-roster", "family:" + household, household) ||
    (profile && store.get("personal-household", profile, "platform"));
  const biography = store.get("family-biography", household, "platform");
  const recentAddresses =
    store.get("family-address-history", household, household)?.addresses || [];
  const historicalAddresses = biography?.priorAddresses || [];
  const addresses = [...historicalAddresses, ...recentAddresses];
  if (
    roster?.physical?.lines &&
    !addresses.some(({ address }) => address === roster.physical.lines)
  )
    addresses.push({ address: roster.physical.lines, movedIn: "" });
  return {
    name: store.household(household)?.name || biography?.name || "",
    content: biography?.content || [],
    addresses,
    members: (roster?.members || []).map(
      ({ first, last, suffix, parent, relationship }) => ({
        name: [first, parent ? "" : last, suffix].filter(Boolean).join(" "),
        relationship: relationship || (parent ? "Child" : ""),
      }),
    ),
    events: store
      .list("event", household)
      .filter((event) => event.date && event.date <= expiration)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(({ title, date, address }) => ({ title, date, address })),
  };
}
