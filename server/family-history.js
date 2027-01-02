import { familyOwner, householdDeletionStarted } from "./store-access.js";
import { householdGroups } from "../public/address-system.js";
import { fail, image, text } from "./model.js";
import {
  deriveFamilyConnections,
  familyConnections,
  relationshipLabels,
  editableRelationshipLabel,
  editableRelationshipLabels,
  updateFamilyConnection,
} from "./family-relationships.js";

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
    familyOwner(store, household) ||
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
  const name = store.household(household)?.name || biography?.name || "";
  const members = roster?.members
    ? roster.members.filter(({ archived }) => !archived)
    : owner
      ? [{ id: owner, first: name, owner: true }]
      : [];
  const keys = new Map(
    members
      .filter((member) => member.id)
      .map((member) => [
        member.id,
        JSON.stringify([
          household,
          member.rsvpID ||
            (member.owner || (identity && member.identity === identity)
              ? "family-" + owner
              : roster?.sourceHousehold && profile && roster.id === profile
                ? "person-" + member.id
                : member.id),
        ]),
      ]),
  );
  const surname = members.find((member) => member.owner)?.last || name;
  const lineage = members.map(
    ({ id, first, last, suffix, parent, relationship, archived, sex }) => ({
      key: keys.get(id),
      name: [first, parent ? "" : last, suffix].filter(Boolean).join(" "),
      parent: parent ? keys.get(parent) || "unknown" : "",
      sex,
      historyName: [first, parent ? surname : last, suffix]
        .filter(Boolean)
        .join(" "),
      relationship: relationship || (parent ? "Child" : ""),
      archived: !!archived,
    }),
  );
  return {
    name,
    householdID: household,
    surname,
    lineage,
    content: biography?.content || [],
    addresses,
    members: lineage.map(({ name, relationship }) => ({ name, relationship })),
    events: store
      .list("event", household)
      .filter((event) => event.date && event.date <= expiration)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(({ title, date, address }) => ({ title, date, address })),
  };
}

function familyHistoryData(store) {
  const today = new Date().toISOString().slice(0, 10);
  const archived = store
    .list("family-biography-archive", "platform")
    .map((entry) => ({ ...entry, live: false }));
  const active = store
    .all(
      "SELECT DISTINCT household FROM users WHERE role='host' AND household IS NOT NULL",
    )
    .filter(
      ({ household }) =>
        store.household(household) &&
        !householdDeletionStarted(store, household),
    )
    .map(({ household }) => ({
      ...familyHistoryArchive(store, household, today),
      live: true,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const entries = [...archived, ...active];
  const people = new Map();
  for (const entry of entries)
    for (const person of entry.lineage || [])
      if (person.key && person.name)
        people.set(person.key, {
          ...person,
          household: entry.name,
          householdID: entry.householdID,
          active: entry.live && !person.archived,
        });
  return { entries, people };
}

function addPrivateContacts(store, householdID, people) {
  const keys = [];
  if (!householdID) return keys;
  const contacts = store
    .list("guest", householdID)
    .filter((guest) => !guest.deceased);
  const keyFor = (id) => JSON.stringify([householdID, "contact:" + id]);
  const byID = new Map(contacts.map((contact) => [contact.id, contact]));
  for (const guest of contacts) {
    const key = keyFor(guest.id);
    keys.push(key);
    people.set(key, {
      key,
      name: [guest.first, guest.parent ? "" : guest.last, guest.suffix]
        .filter(Boolean)
        .join(" "),
      parent: guest.parent ? keyFor(guest.parent) : "",
      historyName: [
        guest.first,
        guest.parent ? byID.get(guest.parent)?.last : guest.last,
        guest.suffix,
      ]
        .filter(Boolean)
        .join(" "),
      household: store.household(householdID).name + " · Address Book",
      householdID,
      active: true,
      contact: true,
      contactID: guest.id,
      sex: store.get("family-contact-sex", guest.id, householdID)?.sex,
    });
  }
  return keys;
}

export function familyMemberPhoto(store, key, householdID, change, version) {
  let pair;
  try {
    pair = JSON.parse(key || "");
  } catch {
    fail(400, "Choose a family member.");
  }
  if (
    !Array.isArray(pair) ||
    pair.length !== 2 ||
    pair.some(
      (value) => typeof value !== "string" || !value || value.length > 200,
    )
  )
    fail(400, "Choose a family member.");
  const [household] = pair;
  if (householdID && householdID !== household)
    fail(403, "You can only edit photos for your own household.");
  if (!store.household(household) || householdDeletionStarted(store, household))
    fail(404, "Family member unavailable.");
  const member = familyHistoryArchive(store, household, "").lineage.find(
    (person) => person.key === key,
  );
  if (!member) fail(404, "Family member unavailable.");
  const kind = "family-member-photo";
  const current = store.get(kind, key, household);
  if (!change)
    return {
      name: member.name,
      source: current?.source || "",
      version: current?.version || 0,
    };
  if ((current?.version || 0) !== version)
    fail(409, "The member photo changed. Reopen the editor first.");
  if (typeof change.source !== "string") fail(400, "Choose a profile photo.");
  // Keep the encoded photo comfortably under the Worker database row limit.
  if (change.source.length > 1_400_000)
    fail(400, "Choose a profile photo up to 1 MB.");
  const source = image(change.source);
  if (!source) {
    if (current) store.remove(kind, key, household, current.version);
    return { source: "", version: 0 };
  }
  const saved = store.put(kind, key, household, { source }, current?.version);
  return { source: saved.source, version: saved.version };
}

export function familyHistory(store, householdID, includeUnconnected = false) {
  const { entries, people } = familyHistoryData(store);
  const privateContacts = addPrivateContacts(store, householdID, people);
  const links = deriveFamilyConnections(
    people,
    familyConnections(store, people),
  );
  const entryByPerson = new Map();
  for (const entry of entries)
    for (const person of entry.lineage || [])
      entryByPerson.set(person.key, entry);
  const visibleEntries = new Set(
    entries.filter((entry) => entry.householdID === householdID),
  );
  for (const [person, relatives] of links) {
    const entry = entryByPerson.get(person);
    if (
      entry &&
      [...relatives.keys()].some((key) => {
        const other = entryByPerson.get(key);
        return other && other !== entry;
      })
    )
      visibleEntries.add(entry);
  }

  const linkedPeople = new Set(entryByPerson.keys());
  const pending = [...linkedPeople];
  while (pending.length) {
    const person = pending.pop();
    for (const relative of links.get(person)?.keys() || []) {
      if (linkedPeople.has(relative)) continue;
      linkedPeople.add(relative);
      pending.push(relative);
    }
  }
  const visible = entries.filter(
    (entry) => includeUnconnected || visibleEntries.has(entry),
  );
  if (privateContacts.length) {
    const contacts = store.list("guest", householdID);
    const byID = new Map(contacts.map((contact) => [contact.id, contact]));
    const contactKey = (id) => JSON.stringify([householdID, "contact:" + id]);
    const groups = householdGroups(
      contacts
        .filter((contact) => !contact.deceased)
        .map((contact) => {
          const adult = byID.get(contact.parent) || contact;
          return {
            ...contact,
            address: adult.address
              ? "address:" + adult.address
              : "adult:" + adult.id,
          };
        }),
    );
    for (const { people: group } of groups) {
      const lineage = group.map(({ id }) => people.get(contactKey(id)));
      if (!lineage.some(({ key }) => linkedPeople.has(key))) continue;
      const adult =
        group.find((person) => !person.parent) ||
        byID.get(group[0].parent) ||
        group[0];
      const name =
        people.get(contactKey(adult.id))?.historyName || lineage[0].historyName;
      visible.push({
        name,
        surname: adult.last || name,
        live: true,
        lineage,
        members: lineage.map(({ name }) => ({ name })),
      });
    }
  }
  const historyIDs = new Map(
    [...people.keys()].map((key, index) => [key, index]),
  );
  let legacyPersonID = historyIDs.size;
  return visible.map(
    ({
      name,
      content = [],
      surname = name,
      addresses = [],
      members = [],
      events = [],
      live,
      lineage,
    }) => ({
      name,
      content,
      surname,
      addresses,
      members: members.map((member, index) => ({
        ...member,
        personID: historyIDs.get(lineage?.[index]?.key) ?? legacyPersonID++,
        historyName: lineage?.[index]?.historyName || member.name,
      })),
      events,
      live,
      connections: (lineage || []).flatMap((person, personIndex) =>
        [...(links.get(person.key) || [])]
          .filter(([key]) => linkedPeople.has(key))
          .map(([key, relationship]) => {
            const relative = people.get(key);
            return {
              name: person.name,
              personIndex,
              personID: historyIDs.get(person.key),
              relativeID: historyIDs.get(key),
              relativeName: relative.historyName || relative.name,
              relationship,
              relationshipType: relationshipLabels[relationship],
              relative: relative.name,
              household: relative.household,
            };
          }),
      ),
    }),
  );
}

export function familyRelationshipDirectory(
  store,
  change,
  householdID,
  contactHousehold = householdID,
) {
  const { people } = familyHistoryData(store);
  addPrivateContacts(store, contactHousehold, people);
  const canEdit = (first, second) =>
    (!householdID ||
      (people.get(first)?.householdID === householdID &&
        people.get(second)?.householdID === householdID)) &&
    (![first, second].some((key) => people.get(key)?.contact) ||
      [first, second].every(
        (key) => people.get(key)?.householdID === contactHousehold,
      ));
  if (change) updateFamilyConnection(store, people, change, canEdit);
  return {
    people: [...people.values()]
      .filter(({ active, key }) => active && canEdit(key, key))
      .map(({ key, name, household, contact, sex }) => ({
        key,
        name,
        household,
        needsSex: !!contact && !sex,
      })),
    connections: familyConnections(store, people)
      .filter(({ first, second }) => canEdit(first, second))
      .map((connection) => ({
        ...connection,
        relationOption: editableRelationshipLabel(connection.relation),
        reciprocalOption: editableRelationshipLabel(connection.reciprocal),
      })),
    labels: editableRelationshipLabels,
  };
}
