import test from "node:test";
import assert from "node:assert/strict";
import { newCard } from "../public/card-system.js";
import { application } from "./helpers/application.js";
import {
  addressBookCheckpoint,
  isolateAddressBook,
} from "../server/recipient-isolation.js";
import {
  recipientHouseholdID,
  publicEventReference,
} from "../server/public-invitations.js";
const env = { PUBLIC_INVITATIONS_ENABLED: "true" };

test("public invitation is default-off and does not disclose contacts", async (t) => {
  const f = await application(t),
    host = await f.host("Alpha"),
    guest = await f.guest(host),
    event = await f.event(host, [guest]);
  const reference = publicEventReference(f.store, host.household.id, event.id);
  assert.equal(
    (await f.request(`/api/public/events/${reference}`)).status,
    404,
  );
});

test("a parent can RSVP for a child-only invitation without attending", async (t) => {
  const f = await application(t, env);
  const host = await f.host("Alpha");
  const parent = await f.guest(host, { first: "Parent" });
  const child = await f.guest(host, { first: "Child", parent: parent.id });
  const sibling = await f.guest(host, { first: "Sibling", parent: parent.id });
  const event = await f.event(host, [child]);
  const prepare = await f.request(
    `/api/host/events/${event.id}/public-invitation`,
    {
      method: "POST",
      cookie: host.cookie,
      data: { version: event.version },
    },
  );
  assert.equal(prepare.status, 200);
  assert.deepEqual(
    prepare.body.recipients.map(({ guest }) => guest),
    [parent.id],
  );
  assert.equal(prepare.body.recipients[0].invited, false);
  assert.deepEqual(
    prepare.body.recipients[0].children.map(({ first }) => first),
    ["Child"],
  );
  const path = `/api/public/events/${prepare.body.reference}`;
  const access = await f.request(path + "/access", {
    method: "POST",
    data: { householdID: prepare.body.recipients[0].householdID },
  });
  assert.equal(access.status, 200);
  assert.deepEqual(
    access.body.event.members.map(({ id }) => id),
    [child.id],
  );
  const submit = (attendance) =>
    f.request(path + "/rsvp", {
      method: "PUT",
      data: { grant: access.body.grant, version: 0, attendance, claims: {} },
    });
  assert.equal((await submit({ [parent.id]: "yes" })).status, 400);
  assert.equal((await submit({ [sibling.id]: "yes" })).status, 400);
  assert.equal((await submit({ [child.id]: "yes" })).status, 200);
  const totals = f.store.totals(event, host.household.id);
  assert.deepEqual([totals.invited, totals.attending], [1, 1]);
  const revoked = await f.request(
    `/api/host/events/${event.id}/uninvite-guests`,
    {
      method: "POST",
      cookie: host.cookie,
      version: event.version,
      data: { guestIds: [child.id] },
    },
  );
  assert.equal(revoked.status, 200);
  assert.equal((await submit({ [child.id]: "no" })).status, 404);
});

test("anonymous scoped RSVP preserves history, children and independent host books", async (t) => {
  const f = await application(t, env),
    a = await f.host("Alpha"),
    b = await f.host("Beta");
  const guest = await f.guest(a),
    child = await f.guest(a, { first: "Child", parent: guest.id }),
    unrelated = await f.guest(a, { first: "Other" });
  const duplicate = await f.guest(b),
    event = await f.event(a, [guest, child, unrelated]),
    otherEvent = await f.event(b, [duplicate]);
  const prepare = await f.request(
    `/api/host/events/${event.id}/public-invitation`,
    { method: "POST", cookie: a.cookie, data: { version: event.version } },
  );
  assert.equal(prepare.status, 200);
  const reference = prepare.body.reference,
    path = `/api/public/events/${reference}`,
    code = prepare.body.recipients.find(
      (r) => r.guest === guest.id,
    ).householdID;
  assert.equal(
    code,
    recipientHouseholdID(f.store, a.household.id, guest.id).code,
  );
  assert.notEqual(
    code,
    recipientHouseholdID(f.store, b.household.id, duplicate.id).code,
  );
  const view = await f.request(path);
  assert.equal(view.status, 200);
  assert.equal(view.cookie, undefined);
  assert.deepEqual(view.body.events[0].members, []);
  for (const field of ["invited", "notes", "reminders"])
    assert.equal(Object.hasOwn(view.body.events[0], field), false);
  assert.equal(JSON.stringify(view.body).includes(guest.first), false);
  assert.equal(
    (
      await f.request(`/api/host/events/${event.id}/public-invitation`, {
        method: "POST",
        cookie: b.cookie,
        data: { version: event.version },
      })
    ).status,
    404,
  );
  const access = await f.request(path + "/access", {
    method: "POST",
    data: { householdID: code },
  });
  assert.equal(access.status, 200);
  assert.equal(access.cookie, undefined);
  assert.deepEqual(
    access.body.event.members.map((p) => p.id),
    [guest.id, child.id],
  );
  const data = {
    grant: access.body.grant,
    version: 0,
    partyVersions: access.body.event.partyVersions,
    attendance: { [guest.id]: "yes", [child.id]: "no" },
    claims: {},
  };
  assert.equal(
    (await f.request(path + "/rsvp", { method: "PUT", data })).status,
    200,
  );
  assert.equal(f.store.totals(event, a.household.id).attending, 1);
  assert.equal(
    (await f.request(path + "/rsvp", { method: "PUT", data })).status,
    409,
  );
  const foreign = publicEventReference(f.store, b.household.id, otherEvent.id);
  assert.equal(
    (
      await f.request(`/api/public/events/${foreign}/rsvp`, {
        method: "PUT",
        data,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await f.request(`/api/public/events/${foreign}/access`, {
        method: "POST",
        data: { householdID: code },
      })
    ).status,
    404,
  );
  const before = f.store.get(
    "response",
    `${event.id}:${guest.id}`,
    a.household.id,
  );
  f.store.put(
    "event",
    event.id,
    a.household.id,
    { ...event, invited: [unrelated.id] },
    event.version,
  );
  assert.equal(
    (
      await f.request(path + "/rsvp", {
        method: "PUT",
        data: { ...data, version: 1 },
      })
    ).status,
    404,
  );
  assert.deepEqual(
    f.store.get("response", `${event.id}:${guest.id}`, a.household.id),
    before,
  );
});

test("uniform invalid ID failures are rate limited and never grant host rights", async (t) => {
  const f = await application(t, env),
    host = await f.host("Alpha"),
    guest = await f.guest(host),
    event = await f.event(host, [guest]);
  const reference = publicEventReference(f.store, host.household.id, event.id),
    path = `/api/public/events/${reference}/access`;
  for (let i = 0; i < 8; i++)
    assert.equal(
      (
        await f.request(path, {
          method: "POST",
          data: { householdID: i ? "A".repeat(32) : "1234" },
        })
      ).status,
      404,
    );
  assert.equal(
    (
      await f.request(path, {
        method: "POST",
        data: { householdID: "B".repeat(32) },
      })
    ).status,
    429,
  );
  const code = recipientHouseholdID(f.store, host.household.id, guest.id).code;
  assert.equal(
    (await f.request("/api/host", { cookie: `session=${code}` })).status,
    401,
  );
});

test("public QR enclosures include all invited household people and direct event links without authenticating", async (t) => {
  const f = await application(t, env, {
      householdHosts: new Set(["alpha.ilymmd.com"]),
    }),
    host = await f.host("Alpha"),
    adult = await f.guest(host),
    child = await f.guest(host, { first: "Riley", parent: adult.id }),
    event = await f.event(host, [adult, child]);
  const cards = await f.request(`/api/host/events/${event.id}/rsvp-cards`, {
    method: "POST",
    cookie: host.cookie,
    version: event.version,
    data: { guestIds: [adult.id] },
  });
  assert.equal(cards.status, 200);
  assert.equal(cards.body.cards.length, 1);
  const card = cards.body.cards[0];
  assert.match(
    card.url,
    /^https:\/\/gather\.ilymmd\.com\/event\/[A-Za-z0-9_-]{43}$/,
  );
  assert.deepEqual(card.guestIds.sort(), [adult.id, child.id].sort());
  assert.match(card.svg, /Riley/);
  assert.match(card.svg, /Household ID:/);
  assert.equal(card.publicInvitation, true);
  assert.equal(
    (
      await f.request(
        new URL(card.url).pathname.replace("/event/", "/api/public/events/"),
      )
    ).status,
    200,
  );
});

test("host-only RSVP cards and a shared event link use the same four-digit Household ID", async (t) => {
  const f = await application(t, {
    HOST_ONLY_MODEL_ENABLED: "true",
    HOST_ONLY_MODEL_ACTIVATION_APPROVED: "true",
  });
  const host = await f.host("ShortCodes");
  const household = host.household.id;
  isolateAddressBook(
    f.store,
    household,
    addressBookCheckpoint(f.store, household).fingerprint,
    "synthetic",
  );
  const first = await f.guest(host, { first: "First" });
  const original = recipientHouseholdID(f.store, household, first.id);
  if (original.shortCode !== "0042")
    f.store.transaction(() => {
      f.store.put("invitation-short-code", household + ":0042", household, {
        code: "0042",
        group: original.id,
      });
      f.store.put(
        "invitation-household",
        original.id,
        household,
        { ...original, shortCode: "0042" },
        original.version,
      );
    });
  const second = await f.guest(host, { first: "Second" });
  const event = await f.event(host, [first, second]);
  const issuance = await f.request(
    `/api/host/events/${event.id}/public-invitation`,
    {
      method: "POST",
      cookie: host.cookie,
      data: { version: event.version },
    },
  );
  assert.equal(issuance.status, 200);
  const code = issuance.body.recipients.find(
    (entry) => entry.guest === first.id,
  ).householdID;
  const other = issuance.body.recipients.find(
    (entry) => entry.guest === second.id,
  ).householdID;
  assert.equal(code, "0042");
  assert.match(other, /^\d{4}$/);
  assert.notEqual(code, other);
  const layout = newCard("Invitation");
  layout.elements.push(
    {
      ...layout.elements[0],
      id: "household",
      field: "recipient.householdName",
      y: 320,
      whenNoRSVP: true,
    },
    {
      ...layout.elements[0],
      id: "code",
      field: "recipient.inviteCode",
      y: 400,
      whenNoRSVP: true,
    },
  );
  layout.rsvpCard = { ...newCard("Custom card"), color: "#112233" };
  const personalized = (includeRSVPCard, cardDraft = layout) =>
    f.request(`/api/host/events/${event.id}/rsvp-cards`, {
      method: "POST",
      cookie: host.cookie,
      version: event.version,
      data: { guestIds: [first.id], includeRSVPCard, cardDraft },
    });
  const separate = await personalized(true);
  assert.equal(separate.status, 200);
  assert.match(separate.body.cards[0].svg, /#112233/);
  assert.match(separate.body.cards[0].svg, /0042/);
  assert.doesNotMatch(separate.body.cards[0].invitation, /0042/);
  const standalone = await personalized(false);
  assert.equal(standalone.status, 200);
  assert.equal(standalone.body.cards[0].invitationOnly, true);
  assert.equal(standalone.body.cards[0].height, layout.height);
  assert.match(standalone.body.cards[0].svg, /0042/);
  assert.match(standalone.body.cards[0].svg, /First/);
  const fallback = await personalized(false, newCard("Legacy layout"));
  assert.equal(fallback.status, 200);
  assert.ok(fallback.body.cards[0].height > layout.height);
  assert.match(fallback.body.cards[0].svg, /Household ID: 0042/);
  const cards = await f.request(`/api/host/events/${event.id}/rsvp-cards`, {
    method: "POST",
    cookie: host.cookie,
    version: event.version,
    data: { guestIds: [first.id, second.id] },
  });
  assert.equal(cards.status, 200);
  assert.equal(cards.body.cards.length, 2);
  for (const [guest, id] of [
    [first, code],
    [second, other],
  ]) {
    const card = cards.body.cards.find((entry) =>
      entry.guestIds.includes(guest.id),
    );
    assert.ok(card.url.endsWith(issuance.body.path));
    assert.ok(card.svg.includes(`Household ID: ${id}`));
  }
  assert.match(
    (await f.request(issuance.body.path)).body,
    /inputmode="numeric"/,
  );
  const access = (householdID) =>
    f.request(`/api/public/events/${issuance.body.reference}/access`, {
      method: "POST",
      data: { householdID },
    });
  const admitted = await access(code);
  assert.equal(admitted.status, 200);
  assert.deepEqual(
    admitted.body.event.members.map((member) => member.id),
    [first.id],
  );
  assert.equal((await access(original.code)).status, 200);
  const management = (data) =>
    f.request("/api/host/recipient-access", {
      method: "POST",
      cookie: host.cookie,
      data: { guest: first.id, ...data },
    });
  const current = await management({});
  assert.equal(current.body.householdID, code);
  const rotated = await management({
    operation: "rotate",
    confirm: true,
    version: current.body.version,
  });
  assert.equal(rotated.status, 200);
  assert.match(rotated.body.householdID, /^\d{4}$/);
  assert.notEqual(rotated.body.householdID, code);
  assert.equal((await access(code)).status, 404);
  assert.equal((await access(original.code)).status, 404);
  assert.equal((await access(rotated.body.householdID)).status, 200);
  const revoked = await management({
    operation: "revoke",
    confirm: true,
    version: rotated.body.version,
  });
  assert.equal(revoked.status, 200);
  assert.equal((await access(rotated.body.householdID)).status, 404);
});

test("meal choices are per attendee and do not consume contribution quantities", async (t) => {
  const f = await application(t, env);
  const host = await f.host("Meals");
  const adult = await f.guest(host);
  const child = await f.guest(host, { first: "Riley", parent: adult.id });
  const other = await f.guest(host, { first: "Someone", last: "Else" });
  const event = await f.event(host, [adult, child, other], {
    menu: [
      { id: "pasta", name: "Pasta", kind: "choice", quantity: 1 },
      { id: "salad", name: "Salad", kind: "potluck", quantity: 2 },
    ],
  });
  const reference = publicEventReference(f.store, host.household.id, event.id);
  const path = `/api/public/events/${reference}`;
  const { shortCode, code } = recipientHouseholdID(
    f.store,
    host.household.id,
    adult.id,
  );
  const access = await f.request(path + "/access", {
    method: "POST",
    data: { householdID: shortCode || code },
  });
  assert.equal(access.status, 200);
  const save = (data) =>
    f.request(path + "/rsvp", {
      method: "PUT",
      data: {
        grant: access.body.grant,
        version: 0,
        attendance: { [adult.id]: "yes", [child.id]: "yes" },
        claims: { salad: 1 },
        ...data,
      },
    });
  assert.equal((await save({ choices: { [other.id]: "pasta" } })).status, 400);
  assert.equal((await save({ choices: { [adult.id]: "salad" } })).status, 400);
  const chosen = await save({
    choices: { [adult.id]: "pasta", [child.id]: "pasta" },
  });
  assert.equal(chosen.status, 200);
  assert.deepEqual(chosen.body.event.partyChoices, {
    [adult.id]: "pasta",
    [child.id]: "pasta",
  });
  assert.deepEqual(chosen.body.event.response.claims, { salad: 1 });
  assert.equal(
    chosen.body.event.menu.find(({ id }) => id === "pasta").claimed,
    0,
  );
  const changed = await save({
    version: chosen.body.event.response.version,
    attendance: { [child.id]: "no" },
  });
  assert.equal(changed.status, 200);
  assert.deepEqual(changed.body.event.partyChoices, { [adult.id]: "pasta" });
});
