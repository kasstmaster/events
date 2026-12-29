import { householdDeletionStarted } from "./store-access.js";
import { isolatedAddressBook } from "./recipient-isolation.js";
import { recipientHouseholdID } from "./public-invitations.js";
import { registeredMethod, recipientBlocked } from "./personal-accounts.js";
import { addressEvent } from "./address-rsvp.js";
import { accessFor, accessCandidates } from "./guest-access.js";
import { fail, id, text, normalizeName } from "./model.js";
import { addressInput } from "./addresses.js";
import { effectiveUI } from "./features.js";
export const compareName = (value) =>
  normalizeName(
    String(value || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " "),
  ).replace(/\s/g, "");
const addressKey = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(
      /\b(street|avenue|road|drive|lane|court|apartment|suite)\b/g,
      (v) =>
        ({
          street: "st",
          avenue: "ave",
          road: "rd",
          drive: "dr",
          lane: "ln",
          court: "ct",
          apartment: "apt",
          suite: "ste",
        })[v],
    )
    .replace(/[^a-z0-9]/g, "");
export function identityFor(store, guest, household) {
  if (isolatedAddressBook(store, household))
    return { id: guest.id, creator: household, local: true };
  let link = store.one(
    "SELECT identity FROM guest_identity_links WHERE household=? AND guest=?",
    household,
    guest.id,
  );
  if (!link)
    return store.transaction(() => {
      link = store.one(
        "SELECT identity FROM guest_identity_links WHERE household=? AND guest=?",
        household,
        guest.id,
      );
      if (link) return store.get("guest-identity", link.identity, "platform");
      const key = id();
      const identity = store.put("guest-identity", key, "platform", {
        creator: household,
        revision: 1,
      });
      store.run(
        "INSERT INTO guest_identity_links(household,guest,identity) VALUES(?,?,?)",
        household,
        guest.id,
        key,
      );
      return identity;
    });
  return store.get("guest-identity", link.identity, "platform");
}
export function guestContact(
  store,
  guest,
  household,
  previous,
  shortHouseholdID = false,
) {
  if (guest.deceased) return { ...guest, inviteCode: "", linked: false };
  if (isolatedAddressBook(store, household)) {
    const credential = recipientHouseholdID(
      store,
      household,
      guest.id,
      shortHouseholdID,
    );
    return {
      ...guest,
      inviteCode: shortHouseholdID
        ? credential.shortCode || ""
        : credential.code,
      linked: false,
      ...(store.get("independent-contact-link", guest.id, household)
        ? { matchedContact: true }
        : {}),
    };
  }
  identityFor(store, guest, household);
  const credential = accessFor(
    store,
    guest,
    household,
    !!previous && (previous.address || "") !== (guest.address || ""),
  );
  const linked = !!store.one(
    "SELECT linked FROM guest_identity_links WHERE household=? AND guest=?",
    household,
    guest.id,
  )?.linked;
  return {
    ...guest,
    inviteCode: credential.code,
    linked,
  };
}
export function guestRelations(store, identity) {
  return store
    .all(
      "SELECT household,guest FROM guest_identity_links WHERE identity=?",
      identity,
    )
    .filter(
      (link) =>
        !isolatedAddressBook(store, link.household) &&
        !householdDeletionStarted(store, link.household),
    )
    .map((link) => ({
      ...link,
      record: store.get("guest", link.guest, link.household),
    }))
    .filter(
      (link) => link.record && !link.record.deceased && !link.record.parent,
    );
}
export function authenticateGuest(store, input) {
  const code = text(input.inviteCode || "", 100);
  const first = compareName(text(input.first, 80, true)),
    last = compareName(text(input.last, 80, true)),
    suffix = compareName(text(input.suffix || "", 30));
  const candidates = accessCandidates(store, code).filter(
    (link) =>
      !isolatedAddressBook(store, link.household) &&
      !link.record.parent &&
      compareName(link.record.first) === first &&
      compareName(link.record.last) === last,
  );
  const suffixRequired =
    new Set(
      candidates.map(
        (link) =>
          store.one(
            "SELECT identity FROM guest_identity_links WHERE household=? AND guest=?",
            link.household,
            link.guest,
          )?.identity || link.guest,
      ),
    ).size > 1;
  const qualified = candidates.filter(
    (link) => !suffixRequired || compareName(link.record.suffix) === suffix,
  );
  const identities = new Set(
    qualified.map((link) => identityFor(store, link.record, link.household).id),
  );
  let relation = identities.size === 1 ? qualified[0] : null;
  if (relation) {
    const method = registeredMethod(
      store,
      identityFor(store, relation.record, relation.household).id,
    );
    if (method)
      fail(
        401,
        method === "private"
          ? "Use your private sign-in link and verify your phone."
          : method === "email"
            ? "Use your registered email and password."
            : "Use your registered username and Household ID.",
      );
  }
  return {
    identity: relation
      ? identityFor(store, relation.record, relation.household)
      : null,
    candidates,
    relation,
    suffixRequired,
  };
}

export function invitationView(store, session) {
  const proof = store.one(
    "SELECT identity FROM guest_identity_sessions WHERE token=?",
    session.token,
  );
  if (!proof) fail(401, "Please sign in using your invite code.");
  return invitationsForIdentity(store, proof.identity);
}
export function invitationsForIdentity(store, identity) {
  const relations = guestRelations(store, identity).filter(
    (r) => !recipientBlocked(store, r.household, r.guest),
  );
  const events = relations.flatMap((link) =>
    store
      .list("event", link.household)
      .filter((event) => store.canRSVP(event, link.household, link.guest))
      .map((event) => ({
        ...addressEvent(store, event, {
          household: link.household,
          guest: link.guest,
        }),
        invitationKey: event.id + ":" + link.guest,
        guestEntry: link.guest,
        invitingHousehold: {
          name: store.household(link.household).name,
          slug: store.household(link.household).slug,
          logo: store.household(link.household).logo || "",
          ui: {
            design: effectiveUI(store, store.household(link.household)).design,
          },
        },
        ui: effectiveUI(store, store.household(link.household), event),
      })),
  );
  return { relations, events, identity };
}
function rememberLink(store, household, guest) {
  const link = store.one(
    "SELECT identity,linked FROM guest_identity_links WHERE household=? AND guest=?",
    household,
    guest,
  );
  const position =
    (store.one(
      "SELECT max(position) AS position FROM guest_identity_history WHERE household=? AND guest=?",
      household,
      guest,
    )?.position || 0) + 1;
  store.run(
    "INSERT INTO guest_identity_history VALUES(?,?,?,?,?)",
    household,
    guest,
    position,
    link.identity,
    link.linked,
  );
}
function closeLinkRequests(store, household, guest) {
  for (const request of store
    .list("guest-link-request", "platform")
    .filter((r) => r.household === household && r.guest === guest))
    store.remove("guest-link-request", request.id, "platform", request.version);
}
export function invalidateIdentity(store, key) {
  store.run(
    "DELETE FROM sessions WHERE token IN (SELECT token FROM guest_identity_sessions WHERE identity=?)",
    key,
  );
  store.run("DELETE FROM guest_identity_sessions WHERE identity=?", key);
}
function distance(a, b, limit = 2) {
  a = Array.from(a);
  b = Array.from(b);
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = Array(b.length + 1).fill(limit + 1);
    row[0] = i;
    let best = limit + 1;
    for (
      let j = Math.max(1, i - limit);
      j <= Math.min(b.length, i + limit);
      j++
    ) {
      row[j] = Math.min(
        previous[j] + 1,
        row[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      best = Math.min(best, row[j]);
    }
    if (best > limit) return limit + 1;
    previous = row;
  }
  return previous[b.length];
}
function localMatchFields(store, household, input) {
  const address =
    input.address && store.get("address", input.address, household);
  const phone = text(input.phone || "", 100)
    .replace(/\D/g, "")
    .replace(/^1(?=\d{10}$)/, "");
  return {
    first: compareName(text(input.first || "", 80)),
    last: compareName(text(input.last || "", 80)),
    suffix: compareName(text(input.suffix || "", 30)),
    phone: phone.length >= 7 ? phone : "",
    address: addressKey(
      input.addressDraft
        ? addressInput(input.addressDraft, address || {}).lines
        : address?.lines,
    ),
  };
}

function independentGuestMatch(store, household, input) {
  const own = localMatchFields(store, household, input);
  if (!own.first && !own.last && !own.phone && !own.address) return [];
  let best = null;
  let tied = false;
  for (const row of store.all(
    "SELECT id,household FROM records WHERE kind='guest' AND household<>?",
    household,
  )) {
    if (
      !isolatedAddressBook(store, row.household) ||
      householdDeletionStarted(store, row.household)
    )
      continue;
    const guest = store.get("guest", row.id, row.household);
    if (!guest || guest.deceased || !!guest.parent !== !!input.parent) continue;
    const candidate = localMatchFields(store, row.household, guest);
    const matches = ["last", "phone", "address"].filter(
      (field) => own[field] && own[field] === candidate[field],
    );
    if (!matches.length) continue;
    const score =
      matches.length * 4 +
      (own.first === candidate.first ? 2 : 0) +
      (own.suffix === candidate.suffix ? 1 : 0);
    if (!best || score > best.score) {
      best = { guest: row.id, household: row.household, score, matches };
      tied = false;
    } else if (score === best.score) tied = true;
  }
  if (!best || tied) return [];
  const ticket = id();
  store.put("guest-match", ticket, household, {
    target: best.guest,
    targetHousehold: best.household,
    fields: own,
    expires: Date.now() + 900000,
  });
  return [{ ticket, matches: best.matches }];
}

export function linkIndependentGuest(store, household, guest, ticket) {
  const match = store.get("guest-match", ticket, household);
  const target =
    match?.target && store.get("guest", match.target, match.targetHousehold);
  const fields = localMatchFields(store, household, guest);
  if (
    !match ||
    !target ||
    target.deceased ||
    match.expires < Date.now() ||
    householdDeletionStarted(store, match.targetHousehold) ||
    JSON.stringify(fields) !== JSON.stringify(match.fields)
  )
    fail(409, "Review the contact match again.");
  const other = localMatchFields(store, match.targetHousehold, target);
  if (
    !["last", "phone", "address"].some(
      (field) => fields[field] && fields[field] === other[field],
    )
  )
    fail(409, "Review the contact match again.");
  store.put("independent-contact-link", guest.id, household, {
    target: target.id,
    targetHousehold: match.targetHousehold,
  });
  store.remove("guest-match", match.id, household, match.version);
}

export function matchingGuests(store, household, input) {
  if (isolatedAddressBook(store, household)) return [];
  const first = compareName(text(input.first, 80, true)),
    last = compareName(text(input.last, 80, true)),
    suffix = compareName(input.suffix);
  if (!first || !last)
    fail(400, "Choose valid guest names before checking matches.");
  for (const old of store
    .list("guest-match", household)
    .filter((m) => m.expires < Date.now()))
    store.remove("guest-match", old.id, household, old.version);
  const ownAddress = addressKey(
    input.addressLines !== undefined
      ? text(input.addressLines, 500)
      : input.address
        ? store.get("address", input.address, household)?.lines
        : "",
  );
  const current = input.existingId
    ? store.one(
        "SELECT identity FROM guest_identity_links WHERE household=? AND guest=?",
        household,
        input.existingId,
      )?.identity
    : null;
  const candidates = [];
  for (const row of store.all(
    "SELECT id,household FROM records WHERE kind='guest'",
  )) {
    if (
      householdDeletionStarted(store, row.household) ||
      (row.household === household && row.id === input.existingId)
    )
      continue;
    const known = store.one(
      "SELECT identity FROM guest_identity_links WHERE household=? AND guest=?",
      row.household,
      row.id,
    )?.identity;
    if (known && known === current) continue;
    const guest = store.get("guest", row.id, row.household);
    if (!guest || guest.deceased) continue;
    const otherFirst = compareName(guest.first),
      otherLast = compareName(guest.last);
    const firstExact = otherFirst === first,
      lastExact = otherLast === last,
      firstNear = distance(first, otherFirst) <= 2,
      lastNear = distance(last, otherLast) <= 2;
    const address = addressKey(
      guest.address
        ? store.get("address", guest.address, row.household)?.lines
        : "",
    );
    const exactAddress = !!ownAddress && ownAddress === address,
      nearAddress =
        !!ownAddress && !!address && distance(ownAddress, address, 3) <= 3;
    if (
      !(firstExact && lastExact) &&
      !(firstNear && lastNear && first.length >= 3 && last.length >= 3) &&
      !(firstExact && nearAddress)
    )
      continue;
    candidates.push({
      guest,
      household: row.household,
      score:
        (firstExact ? 3 : firstNear ? 2 : 0) +
        (lastExact ? 3 : lastNear ? 2 : 0) +
        (compareName(guest.suffix) === suffix ? 1 : 0) +
        (exactAddress ? 4 : nearAddress ? 3 : 0),
    });
  }
  const results = [],
    seen = new Set();
  for (const candidate of candidates.sort((a, b) => b.score - a.score)) {
    const identity = identityFor(store, candidate.guest, candidate.household);
    if (seen.has(identity.id)) continue;
    seen.add(identity.id);
    const ticket = id();
    store.put("guest-match", ticket, household, {
      identity: identity.id,
      first,
      last,
      suffix,
      expires: Date.now() + 900000,
    });
    results.push({
      ticket,
      name: [
        candidate.guest.first,
        candidate.guest.last,
        candidate.guest.suffix,
      ]
        .filter(Boolean)
        .join(" "),
      household: store.household(candidate.household).name,
    });
    if (results.length === 5) break;
  }
  return results;
}
export function requestGuestLink(store, household, guest, ticket) {
  if (isolatedAddressBook(store, household))
    fail(403, "This Address Book is independent.");
  const match = store.get("guest-match", ticket, household);
  if (
    !match ||
    match.expires < Date.now() ||
    compareName(guest.first) !== match.first ||
    compareName(guest.last) !== match.last ||
    compareName(guest.suffix) !== match.suffix
  )
    fail(409, "Review matching guests again.");
  const current = identityFor(store, guest, household);
  if (
    guest.parent &&
    store.one(
      "SELECT identity FROM guest_identity_links WHERE household=? AND guest=?",
      household,
      guest.parent,
    )?.identity === match.identity
  )
    fail(400, "A child and their designated adult need separate identities.");
  if (current.id === match.identity) return;
  store.put("guest-link-request", id(), "platform", {
    household,
    guest: guest.id,
    identity: match.identity,
    from: current.id,
    expires: Date.now() + 30 * 86400000,
  });
}
export async function identityAPI(ctx) {
  const {
    path,
    method,
    session,
    store,
    body,
    req,
    res,
    json,
    requireRole,
    version,
  } = ctx;
  if (
    ["/api/host/guest-matches", "/api/host/contact-matches"].includes(path) &&
    method === "POST"
  ) {
    requireRole("host");
    store.limit("guest-match:" + session.household, 60);
    const input = await body(req);
    const independent = isolatedAddressBook(store, session.household);
    if (path === "/api/host/guest-matches") {
      json(res, matchingGuests(store, session.household, input));
      return true;
    }
    if (!independent) fail(409, "Prepare the independent Address Book first.");
    if (session.role !== "host") fail(403, "Host access is required.");
    for (const expired of store.list("guest-match", session.household))
      if (expired.expires < Date.now())
        store.remove(
          "guest-match",
          expired.id,
          session.household,
          expired.version,
        );
    json(res, independentGuestMatch(store, session.household, input));
    return true;
  }
  const unlink = path.match(/^\/api\/host\/guests\/([\w-]+)\/unlink$/);
  if (unlink && method === "POST") {
    requireRole("host");
    const guest = store.get("guest", unlink[1], session.household);
    if (!guest) fail(404, "Guest not found.");
    if (
      !store.one(
        "SELECT linked FROM guest_identity_links WHERE household=? AND guest=?",
        session.household,
        guest.id,
      )?.linked
    )
      fail(400, "This entry has no shared link to correct.");
    const input = await body(req);
    if (
      input.confirm !==
      [guest.first, guest.last, guest.suffix].filter(Boolean).join(" ")
    )
      fail(400, "Confirm the exact guest name.");
    store.transaction(() => {
      if (guest.version !== version(req)) fail(409, "Guest changed.");
      const previous = identityFor(store, guest, session.household);
      invalidateIdentity(store, previous.id);
      const history = store.one(
        "SELECT * FROM guest_identity_history WHERE household=? AND guest=? ORDER BY position DESC LIMIT 1",
        session.household,
        guest.id,
      );
      if (history) {
        store.run(
          "UPDATE guest_identity_links SET identity=?,linked=? WHERE household=? AND guest=?",
          history.identity,
          history.linked,
          session.household,
          guest.id,
        );
        store.run(
          "DELETE FROM guest_identity_history WHERE household=? AND guest=? AND position=?",
          session.household,
          guest.id,
          history.position,
        );
        invalidateIdentity(store, history.identity);
      } else {
        store.run(
          "DELETE FROM guest_identity_links WHERE household=? AND guest=?",
          session.household,
          guest.id,
        );
        identityFor(store, guest, session.household);
      }
      closeLinkRequests(store, session.household, guest.id);
      store.put("guest", guest.id, session.household, guest, guest.version);
    });
    json(
      res,
      guestContact(
        store,
        store.get("guest", guest.id, session.household),
        session.household,
      ),
    );
    return true;
  }
  if (path === "/api/guest/link-requests") {
    requireRole("guest");
    const proof = store.one(
      "SELECT identity FROM guest_identity_sessions WHERE token=?",
      session.token,
    );
    if (!proof) fail(401, "Please sign in.");
    const permitted = new Set([proof.identity]);
    for (const relation of guestRelations(store, proof.identity))
      for (const child of store
        .list("guest", relation.household)
        .filter((g) => !g.deceased && g.parent === relation.guest))
        permitted.add(identityFor(store, child, relation.household).id);
    const pending = store
      .list("guest-link-request", "platform")
      .filter(
        (r) =>
          permitted.has(r.identity) &&
          !store.get("guest", r.guest, r.household)?.deceased &&
          r.expires > Date.now() &&
          !householdDeletionStarted(store, r.household),
      );
    if (method === "GET") {
      json(
        res,
        pending.map((r) => ({
          id: r.id,
          household: store.household(r.household)?.name,
          name: [
            store.get("guest", r.guest, r.household)?.first,
            store.get("guest", r.guest, r.household)?.last,
            store.get("guest", r.guest, r.household)?.suffix,
          ]
            .filter(Boolean)
            .join(" "),
        })),
      );
      return true;
    }
    if (method === "POST") {
      const input = await body(req),
        request = pending.find((r) => r.id === input.id);
      if (!request) fail(404, "Request not found.");
      store.transaction(() => {
        if (input.approve === true) {
          const guest = store.get("guest", request.guest, request.household);
          if (!guest) fail(404, "Guest no longer available.");
          const current = identityFor(store, guest, request.household);
          if (current.id !== request.from)
            fail(409, "The guest relationship changed.");
          if (
            guest.parent &&
            store.one(
              "SELECT identity FROM guest_identity_links WHERE household=? AND guest=?",
              request.household,
              guest.parent,
            )?.identity !== proof.identity
          )
            fail(403, "Link the designated adult before linking a child.");
          rememberLink(store, request.household, request.guest);
          store.run(
            "UPDATE guest_identity_links SET identity=?,linked=1 WHERE household=? AND guest=?",
            request.identity,
            request.household,
            request.guest,
          );
          store.put("guest", guest.id, request.household, guest, guest.version);
          invalidateIdentity(store, current.id);
        }
        store.remove(
          "guest-link-request",
          request.id,
          "platform",
          request.version,
        );
        if (input.approve === true)
          closeLinkRequests(store, request.household, request.guest);
      });
      json(res, { ok: true });
      return true;
    }
  }
  return false;
}

export function claimPermanentCode(store, input, household) {
  const newProof = authenticateGuest(store, input),
    oldProof = authenticateGuest(store, {
      ...input,
      inviteCode: input.permanentCode,
    });
  const old = oldProof?.identity;
  const relation = newProof?.relation;
  if (!old || !relation || relation.household !== household)
    fail(401, "Unable to confirm both invite codes.");
  if (old.id === newProof.identity.id) return;
  store.transaction(() => {
    rememberLink(store, household, relation.guest);
    store.run(
      "UPDATE guest_identity_links SET identity=?,linked=1 WHERE household=? AND guest=?",
      old.id,
      household,
      relation.guest,
    );
    store.put(
      "guest",
      relation.guest,
      household,
      relation.record,
      relation.record.version,
    );
    invalidateIdentity(store, newProof.identity.id);
    invalidateIdentity(store, old.id);
    closeLinkRequests(store, household, relation.guest);
  });
}

export function guestBrandHousehold(store, session) {
  const entry = store.one(
    "SELECT entry_household FROM guest_identity_sessions WHERE token=?",
    session.token,
  )?.entry_household;
  if (
    entry &&
    store.household(entry) &&
    !householdDeletionStarted(store, entry)
  )
    return store.household(entry);
  const household = store.household(session.household);
  if (!household) fail(401, "Please sign in again.");
  return household;
}
