import { randomToken } from "./tokens.js";
import { sha256Hex } from "./digests.js";
import {
  recipientFamilyView,
  saveRecipientFamily,
} from "./recipient-family.js";
import {
  displayMedia,
  mediaPath,
  sendDisplayMedia,
  visibleDesignMedia,
} from "./display-media.js";
import { publicEventPages, householdPageMembers } from "./event-pages.js";
import { hostOnlyMode } from "./host-model.js";
import { isolatedAddressBook } from "./recipient-isolation.js";
// Additive, opt-in invitation capabilities. These are not user accounts or sessions.
import { randomBytes } from "node:crypto";
import { fail } from "./model.js";
import { allocateFourDigitHouseholdID } from "./guest-access.js";
import { addressEvent, saveAddressResponse } from "./address-rsvp.js";
import { effectiveUI } from "./features.js";
const unavailable = () => fail(404, "Invitation unavailable.");
export const publicInvitationsEnabled = (env) =>
  hostOnlyMode(env) || env.PUBLIC_INVITATIONS_ENABLED === "true";
export function groupFor(store, household, guest) {
  const person = store.get("guest", guest, household);
  if (!person) unavailable();
  const adult = person.parent
    ? store.get("guest", person.parent, household)
    : person;
  if (!adult || adult.parent) unavailable();
  return {
    key: adult.address ? `address:${adult.address}` : `adult:${adult.id}`,
    adult,
  };
}
const shortCodeKey = (household, code) => `${household}:${code}`;
// Called inside the recipient record transaction. Keep retired entries
// reserved so a printed card can never open a different party's RSVP.
export function reserveShortHouseholdID(store, household, group) {
  const code = allocateFourDigitHouseholdID(store);
  store.put("invitation-short-code-claim", code, "platform", {});
  store.put("invitation-short-code", shortCodeKey(household, code), household, {
    code,
    group,
  });
  return code;
}
// Stable per inviting host/address, never derived from a global identity or phone.
export function recipientHouseholdID(store, household, guest, short = false) {
  if (store.get("guest", guest, household)?.deceased) unavailable();
  const { key } = groupFor(store, household, guest);
  return store.transaction(() => {
    const existing = store.get("invitation-household", key, household);
    if (existing) {
      if (!short || existing.shortCode || existing.revoked) return existing;
      return store.put(
        "invitation-household",
        key,
        household,
        {
          ...existing,
          shortCode: reserveShortHouseholdID(store, household, key),
        },
        existing.version,
      );
    }
    const code = randomBytes(16)
      .toString("hex")
      .toUpperCase()
      .match(/.{4}/g)
      .join("-");
    const record = store.put("invitation-household", key, household, {
      code,
      generation: 1,
      ...(short
        ? { shortCode: reserveShortHouseholdID(store, household, key) }
        : {}),
    });
    store.put(
      "invitation-household-index",
      sha256Hex(code.replaceAll("-", "")),
      household,
      { group: key },
    );
    return record;
  });
}
// An address created by the verified party represents the same household.
function moveRecipientAddress(store, subject, address) {
  const { household, guest } = subject;
  const previous = store.get(
    "invitation-household",
    "adult:" + guest,
    household,
  );
  const group = "address:" + address;
  store.put("invitation-household", group, household, previous);
  const indexKey = sha256Hex(previous.code.replaceAll("-", ""));
  const index = store.get("invitation-household-index", indexKey, household);
  store.put(
    "invitation-household-index",
    indexKey,
    household,
    { group },
    index.version,
  );
  if (previous.shortCode) {
    const key = shortCodeKey(household, previous.shortCode);
    const short = store.get("invitation-short-code", key, household);
    store.put(
      "invitation-short-code",
      key,
      household,
      { ...short, group },
      short.version,
    );
  }
  for (const grant of store.list("invitation-rsvp-grant", household))
    if (grant.group === previous.id)
      store.put(
        "invitation-rsvp-grant",
        grant.id,
        household,
        { ...grant, group },
        grant.version,
      );
  store.remove(
    "invitation-household",
    previous.id,
    household,
    previous.version,
  );
}
export function publicEventReference(store, household, event) {
  if (!store.get("event", event, household)) unavailable();
  return store.transaction(() => {
    const existing = store.get("public-event-key", event, household);
    if (existing) return existing.reference;
    const reference = randomToken();
    store.put("public-event", reference, "platform", { household, event });
    store.put("public-event-key", event, household, { reference });
    return reference;
  });
}
export function resolvePublicEvent(store, reference, selected) {
  const link = store.get("public-event", reference, "platform");
  if (!link || link.revoked || (selected && selected.id !== link.household))
    unavailable();
  const event = store.get("event", link.event, link.household);
  const household = store.household(link.household);
  if (!event || !household) unavailable();
  return { link, event, household };
}
const stateCodes = new Set(
  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(
    " ",
  ),
);
function publicLocality(address) {
  const match = String(address || "")
    .trim()
    .match(
      /(?:^|[,\n])\s*([\p{L} .’'-]+?)(?:\s*,\s*|\s+)([A-Z]{2})(?:\s+\d{5}(?:-\d{4})?)?\s*$/iu,
    );
  if (!match) return "";
  const city = match[1].trim();
  const state = match[2].toUpperCase();
  if (
    /\b(?:ave|avenue|blvd|boulevard|ct|court|dr|drive|hwy|highway|ln|lane|road|rd|st|street|way)\.?$/i.test(
      city,
    )
  )
    return "";
  return stateCodes.has(state) ? `${city}, ${state}` : "";
}
// Allowlist: never spread event/contact/account records onto a public response.
export function publicEventView(
  store,
  event,
  household,
  platform,
  locked = false,
) {
  const fields = [
    "id",
    "version",
    "title",
    "description",
    "date",
    "time",
    "deadline",
    "location",
    "address",
    "icon",
    "information",
    "secondaryInformation",
    "secondaryInformationTitle",
    "registries",
    "rsvpConfirmation",
    "uploadURL",
    "viewURL",
    "informationLayout",
    "customItemsEnabled",
    "requireMenuSelectionForCustomItems",
  ];
  const result = Object.fromEntries(
    fields
      .filter((key) => Object.hasOwn(event, key))
      .map((key) => [key, event[key]]),
  );
  return {
    ...result,
    ...(locked ? { address: publicLocality(event.address), location: "" } : {}),
    extraPages: locked ? [] : publicEventPages(store, event, household.id),
    totals: store.guestTotals(event, household.id),
    menu: store.menuView(event, household.id),
    members: [],
    response: { version: 0, attendance: {}, claims: {} },
    ui: effectiveUI(store, household, event, platform),
  };
}
function recipient(store, link, event, record) {
  const adult = store
    .eventRSVPAdults(event, link.household)
    .find(
      (person) => groupFor(store, link.household, person.id).key === record.id,
    );
  if (!adult) unavailable();
  return {
    household: link.household,
    guest: adult.id,
    householdID: record.shortCode || record.code,
  };
}
export function authorizedRecipient(store, link, event, raw) {
  if (typeof raw !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(raw))
    unavailable();
  const grant = store.get(
    "invitation-rsvp-grant",
    sha256Hex(raw),
    link.household,
  );
  if (!grant || grant.event !== event.id || grant.expires <= Date.now())
    unavailable();
  const record = store.get("invitation-household", grant.group, link.household);
  if (!record || record.generation !== grant.generation || record.revoked)
    unavailable();
  const subject = recipient(store, link, event, record);
  // Moving a person/address or uninviting them revokes previously issued access.
  if (subject.guest !== grant.guest) unavailable();
  return subject;
}
function publicMedia(store, event, household, reference) {
  return {
    household: displayMedia(household, "event/" + reference + "/household"),
    event: displayMedia(event, "event/" + reference + "/event"),
    platform: displayMedia(store.get("ui", "defaults", "platform"), "platform"),
  };
}
function partyView(store, event, household, subject, reference, short) {
  const party = addressEvent(store, event, subject);
  const guest = short && store.get("guest", subject.guest, household.id);
  const householdName =
    guest?.address && store.get("address", guest.address, household.id)?.label;
  const members = householdName
    ? party.members.map((member) =>
        member.parent ? { ...member, householdName } : member,
      )
    : party.members;
  const display = publicMedia(store, event, household, reference);
  return {
    ...publicEventView(
      store,
      display.event,
      display.household,
      display.platform,
    ),
    members,
    foodAllergies: party.foodAllergies,
    ...(short
      ? {
          recipientVerified: true,
          householdID: subject.householdID,
          pageMembers: householdPageMembers(
            store,
            event,
            household.id,
            members,
          ),
        }
      : {}),
    response: party.response,
    partyAttendance: party.partyAttendance,
    partyChoices: party.partyChoices,
    partyVersions: party.partyVersions,
  };
}
function eventSnapshot(store, env, event, household, reference) {
  const display = publicMedia(store, event, household, reference);
  return {
    hostOnly: hostOnlyMode(env),
    household: {
      name: household.name,
      slug: household.slug,
      logo: display.household.logo,
    },
    ui: effectiveUI(store, display.household, undefined, display.platform),
    events: [
      publicEventView(
        store,
        display.event,
        display.household,
        display.platform,
        hostOnlyMode(env),
      ),
    ],
  };
}
export function readPublicEvent(store, env, reference, selected, peer) {
  if (!publicInvitationsEnabled(env)) unavailable();
  store.limit(`public-invitation:${peer}`, 100, 60000);
  const { link, event, household } = resolvePublicEvent(
    store,
    reference,
    selected,
  );
  if (hostOnlyMode(env) && !isolatedAddressBook(store, link.household))
    unavailable();
  return eventSnapshot(store, env, event, household, reference);
}
export function publicDisplayMedia({
  path,
  method,
  store,
  env,
  selected,
  req,
  res,
}) {
  if (!path.startsWith(mediaPath + "event/")) return false;
  const parts = path.slice(mediaPath.length).split("/");
  const [, reference, source, slot, hash] = parts;
  if (
    method !== "GET" ||
    parts.length !== 5 ||
    !publicInvitationsEnabled(env) ||
    !/^[A-Za-z0-9_-]{43}$/.test(reference) ||
    !["event", "household"].includes(source) ||
    ![
      source === "event" ? "icon" : "logo",
      "container",
      "ui-container",
    ].includes(slot)
  )
    unavailable();
  const { link, event, household } = resolvePublicEvent(
    store,
    reference,
    selected,
  );
  if (hostOnlyMode(env) && !isolatedAddressBook(store, link.household))
    unavailable();
  store.limit(
    `public-invitation-media:${req.socket.remoteAddress}`,
    240,
    60000,
  );
  const record = source === "event" ? event : household;
  if (!visibleDesignMedia(record, slot)) unavailable();
  sendDisplayMedia(req, res, record, slot, hash);
  return true;
}
export function readLegacyInvitation(store, env, legacy, selected, peer) {
  if (!publicInvitationsEnabled(env)) unavailable();
  const ref = store.get("rsvp-reference", legacy, "platform");
  if (
    !ref ||
    (selected && selected.id !== ref.household) ||
    (hostOnlyMode(env) && !isolatedAddressBook(store, ref.household))
  )
    unavailable();
  const reference = publicEventReference(store, ref.household, ref.event);
  return {
    path: `/event/${reference}`,
    ...(peer !== undefined
      ? { event: readPublicEvent(store, env, reference, selected, peer) }
      : {}),
  };
}
export async function publicInvitationsAPI(ctx) {
  const {
    path,
    method,
    store,
    env,
    req,
    res,
    json,
    body,
    session,
    requireRole,
    selected,
    validateGuest,
  } = ctx;
  const legacy = path.match(
    /^\/api\/public\/invitations\/([A-Za-z0-9_-]{43})$/,
  );
  if (legacy) {
    if (!publicInvitationsEnabled(env) || method !== "GET") unavailable();
    json(
      res,
      readLegacyInvitation(
        store,
        env,
        legacy[1],
        selected,
        ctx.includeEvent ? req.socket.remoteAddress : undefined,
      ),
    );
    return true;
  }
  const host = path.match(
    /^\/api\/host\/events\/([A-Za-z0-9-]+)\/public-invitation$/,
  );
  const visitor = path.match(
    /^\/api\/public\/events\/([A-Za-z0-9_-]{43})(?:\/(access|rsvp|family))?$/,
  );
  if (!host && !visitor) return false;
  if (!publicInvitationsEnabled(env)) unavailable();
  if (host) {
    if (method !== "POST") fail(405, "Method not allowed.");
    requireRole("host");
    const event = store.get("event", host[1], session.household);
    if (!event) unavailable();
    const input = await body(req);
    if (input.version !== event.version)
      fail(409, "Event changed. Refresh before preparing invitations.");
    const result = store.transaction(() => {
      const reference = publicEventReference(
        store,
        session.household,
        event.id,
      );
      const invited = new Set(event.invited);
      const childrenByAdult = new Map();
      for (const child of store.list("guest", session.household)) {
        if (!child.parent || child.deceased || !invited.has(child.id)) continue;
        const children = childrenByAdult.get(child.parent) || [];
        children.push({ first: child.first, suffix: child.suffix });
        childrenByAdult.set(child.parent, children);
      }
      const recipients = store
        .eventRSVPAdults(event, session.household)
        .map((g) => {
          const short = hostOnlyMode(env);
          const record = recipientHouseholdID(
            store,
            session.household,
            g.id,
            short,
          );
          const address =
            g.address && store.get("address", g.address, session.household);
          return {
            guest: g.id,
            invited: invited.has(g.id),
            children: childrenByAdult.get(g.id) || [],
            first: g.first,
            last: g.last,
            suffix: g.suffix,
            phone: g.phone || "",
            householdPhone: address?.phone || "",
            householdID: short ? record.shortCode || "" : record.code,
          };
        });
      return { reference, path: `/event/${reference}`, recipients };
    });
    json(res, result);
    return true;
  }
  if (!visitor[2] && method === "GET") {
    json(
      res,
      readPublicEvent(
        store,
        env,
        visitor[1],
        selected,
        req.socket.remoteAddress,
      ),
    );
    return true;
  }
  store.limit(`public-invitation:${req.socket.remoteAddress}`, 100, 60000);
  const { link, event, household } = resolvePublicEvent(
    store,
    visitor[1],
    selected,
  );
  if (hostOnlyMode(env) && !isolatedAddressBook(store, link.household))
    unavailable();
  if (visitor[2] === "access" && method === "POST") {
    store.limit(
      `recipient-lookup:${req.socket.remoteAddress}:${visitor[1]}`,
      8,
      60000,
    );
    const input = await body(req);
    const code =
      typeof input.householdID === "string" && input.householdID.length <= 64
        ? input.householdID
            .toUpperCase()
            .replaceAll("-", "")
            .replaceAll(" ", "")
        : "";
    const short = hostOnlyMode(env) && /^[0-9]{4}$/.test(code);
    if (!short && !/^[A-F0-9]{32}$/.test(code)) unavailable();
    if (short) store.limit(`recipient-short-lookup:${visitor[1]}`, 40, 60000);
    const index = short
      ? store.get(
          "invitation-short-code",
          shortCodeKey(link.household, code),
          link.household,
        )
      : store.get(
          "invitation-household-index",
          sha256Hex(code),
          link.household,
        );
    const record =
      index && store.get("invitation-household", index.group, link.household);
    if (!record || record.revoked || (short && record.shortCode !== code))
      unavailable();
    const subject = recipient(store, link, event, record),
      grant = randomToken();
    for (const expired of store
      .list("invitation-rsvp-grant", link.household)
      .filter((row) => row.expires <= Date.now()))
      store.remove(
        "invitation-rsvp-grant",
        expired.id,
        link.household,
        expired.version,
      );
    store.put("invitation-rsvp-grant", sha256Hex(grant), link.household, {
      event: event.id,
      group: record.id,
      generation: record.generation,
      guest: subject.guest,
      expires: Date.now() + 30 * 60000,
    });
    json(res, {
      grant,
      ...(hostOnlyMode(env)
        ? { family: recipientFamilyView(store, subject) }
        : {}),
      event: partyView(
        store,
        event,
        household,
        subject,
        visitor[1],
        hostOnlyMode(env),
      ),
    });
    return true;
  }
  if (visitor[2] === "access" && method === "DELETE") {
    const { grant } = await body(req);
    if (typeof grant === "string" && /^[A-Za-z0-9_-]{43}$/.test(grant)) {
      const record = store.get(
        "invitation-rsvp-grant",
        sha256Hex(grant),
        link.household,
      );
      if (record?.event === event.id)
        store.remove(
          "invitation-rsvp-grant",
          record.id,
          link.household,
          record.version,
        );
    }
    json(res, { ok: true });
    return true;
  }
  if (visitor[2] === "family" && ["POST", "PUT"].includes(method)) {
    if (!hostOnlyMode(env)) unavailable();
    const input = await body(req);
    const result = store.transaction(() => {
      const current = store.get("event", event.id, link.household);
      if (!current) unavailable();
      const subject = authorizedRecipient(store, link, current, input.grant);
      if (method === "PUT") {
        const address = saveRecipientFamily(
          store,
          subject,
          input,
          validateGuest,
        );
        if (address) moveRecipientAddress(store, subject, address);
        return {
          family: recipientFamilyView(store, subject),
          event: partyView(
            store,
            current,
            household,
            subject,
            visitor[1],
            true,
          ),
        };
      }
      return { family: recipientFamilyView(store, subject) };
    });
    json(res, result);
    return true;
  }
  if (visitor[2] === "rsvp" && ["PUT", "POST"].includes(method)) {
    const input = await body(req),
      subject = authorizedRecipient(store, link, event, input.grant);
    if (method === "PUT") saveAddressResponse(store, event, subject, input, {});
    json(res, {
      event: partyView(
        store,
        store.get("event", event.id, link.household),
        household,
        subject,
        visitor[1],
        hostOnlyMode(env),
      ),
    });
    return true;
  }
  fail(405, "Method not allowed.");
}
