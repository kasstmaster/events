import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { application, password } from "./helpers/application.js";
import {
  publicEventReference,
  reserveShortHouseholdID,
} from "../server/public-invitations.js";
import { Store } from "../server/node-store.js";
import { verifyGoogleHostToken } from "../server/google-host.js";
const mode = {
  HOST_ONLY_MODEL_ENABLED: "true",
  HOST_ONLY_MODEL_ACTIVATION_APPROVED: "true",
};
async function prepare(f) {
  const plan = await f.request("/api/admin/host-transition", {
    method: "POST",
    cookie: f.admin,
    data: { password },
  });
  assert.equal(plan.status, 200);
  const result = await f.request("/api/admin/host-transition", {
    method: "POST",
    cookie: f.admin,
    data: {
      password,
      operation: "prepare",
      fingerprint: plan.body.fingerprint,
      confirm: "PREPARE HOST-ONLY TRANSITION",
      approvedAdults: plan.body.households.flatMap((h) =>
        h.users.map((u) => u.id),
      ),
    },
  });
  assert.equal(result.status, 200);
  return result;
}
test("new four-digit codes exclude legacy reservations from other hosts and stay retired", (t) => {
  const store = new Store();
  t.after(() => store.db.close());
  store.run(`WITH RECURSIVE numbers(n) AS (
    SELECT 0 UNION ALL SELECT n+1 FROM numbers WHERE n<9999
  ) INSERT INTO records(kind,id,household,body)
  SELECT 'invitation-short-code', 'old-host:' || printf('%04d', n), 'old-host',
    json_object('code',printf('%04d', n))
  FROM numbers WHERE n<>42`);
  assert.equal(
    store.transaction(() =>
      reserveShortHouseholdID(store, "first-host", "group"),
    ),
    "0042",
  );
  store.run("DELETE FROM records WHERE household='first-host'");
  assert.throws(
    () =>
      store.transaction(() =>
        reserveShortHouseholdID(store, "second-host", "group"),
      ),
    { status: 409 },
  );
});
test("only a password-confirmed administrator can prepare before enabling host-only mode", async (t) => {
  const f = await application(t);
  const host = await f.host("Alpha");
  const path = "/api/admin/host-transition";
  for (const [cookie, candidatePassword] of [
    [host.cookie, password],
    [f.admin, "incorrect-password"],
  ]) {
    const result = await f.request(path, {
      method: "POST",
      cookie,
      data: { password: candidatePassword },
    });
    assert.equal(result.status, 403);
  }
  await prepare(f);
  const config = await f.request("/api/host-auth/config");
  assert.equal(config.body.enabled, false);
  assert.equal(
    (await f.request("/api/host", { cookie: host.cookie })).status,
    200,
  );
});
test("transition prepares historical invitations without inventing a household owner", async (t) => {
  const f = await application(t);
  const host = await f.host("Alpha");
  const guest = await f.guest(host);
  const event = await f.event(host, [guest]);
  f.store.run("DELETE FROM family_owners WHERE household=?", host.household.id);
  f.store.run("DELETE FROM users WHERE household=?", host.household.id);
  await prepare(f);
  assert.equal(f.store.household(host.household.id).name, "Alpha");
  assert.equal(f.store.list("host-family-roster", host.household.id).length, 0);
  assert.equal(f.store.list("guest", host.household.id).length, 1);
  assert.equal(f.store.list("event", host.household.id)[0].id, event.id);
});
test("replacement mode retires guest authorities and preserves independent recipients/history", async (t) => {
  const f = await application(t, mode),
    a = await f.host("Alpha"),
    b = await f.host("Beta");
  assert.equal(
    (await f.request("/api/host", { cookie: a.cookie })).status,
    503,
  );
  await prepare(f);
  const guest = await f.guest(a),
    duplicate = await f.guest(b),
    event = await f.event(a, [guest]);
  assert.match(guest.inviteCode, /^\d{4}$/);
  assert.match(duplicate.inviteCode, /^\d{4}$/);
  assert.notEqual(guest.inviteCode, duplicate.inviteCode);
  const legacy = f.store.newSession(
    { household: a.household.id, guest: guest.id, role: "guest" },
    "http://127.0.0.1:3000",
  );
  const cookie = "events_session=" + legacy.token;
  assert.equal((await f.request("/api/session", { cookie })).body.role, null);
  for (const path of [
    "/api/guest",
    "/api/personal/contacts",
    "/api/firebase/config",
    "/api/passwordless/start",
    "/api/host/guest-matches",
    "/api/central/approve",
  ])
    assert.equal(
      (await f.request(path, { method: "POST", cookie, data: {} })).status,
      410,
      path,
    );
  assert.equal((await f.guestLogin(a, guest)).status, 410);
  assert.equal(
    (await f.request("/api/host", { cookie: a.cookie })).body.receivedEvents
      .length,
    0,
  );
  assert.equal(f.store.list("guest", a.household.id).length, 1);
  assert.equal(f.store.list("guest", b.household.id).length, 1);
  const reference = publicEventReference(f.store, a.household.id, event.id);
  assert.equal(
    (await f.request(`/api/public/events/${reference}`, { cookie: b.cookie }))
      .status,
    200,
  );
  assert.deepEqual(
    (await f.request(`/api/public/events/${reference}`)).body.events[0].members,
    [],
  );
});
test("local family roster uses no guest accounts, batch children and stable RSVP identities", async (t) => {
  const f = await application(t, mode),
    h = await f.host("Alpha");
  await prepare(f);
  const before = await f.request("/api/personal", { cookie: h.cookie });
  const profile = before.body.profile,
    parent = profile.members.find((m) => m.owner);
  const missingSex = await f.request("/api/personal/family", {
    method: "PUT",
    cookie: h.cookie,
    version: profile.version,
    data: {
      ...profile,
      members: [...profile.members, { first: "Riley", parent: parent.id }],
    },
  });
  assert.equal(missingSex.status, 400);
  const saved = await f.request("/api/personal/family", {
    method: "PUT",
    cookie: h.cookie,
    version: profile.version,
    data: {
      ...profile,
      members: [
        ...profile.members,
        {
          first: "Riley",
          sex: "female",
          last: "Discard",
          phone: "+15005550123",
          parent: parent.id,
          suffix: "Jr",
          sharedAddress: "physical",
        },
        {
          first: "Sam",
          sex: "male",
          parent: parent.id,
          sharedAddress: "physical",
        },
      ],
    },
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.profile.members.length, 3);
  assert.equal(saved.body.profile.members[1].last, "");
  assert.equal(saved.body.profile.members[1].phone, "");
  const event = await f.event(h, []),
    roster = await f.request(`/api/host/events/${event.id}/family-rsvp`, {
      cookie: h.cookie,
    });
  assert.equal(roster.body.members.length, 3);
  assert.equal(roster.body.members[0].id, parent.rsvpID);
  assert.equal(f.store.list("guest", h.household.id).length, 0);
  assert.equal(f.store.all("SELECT * FROM guest_identity_links").length, 0);
});
const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const jwk = {
  ...publicKey.export({ format: "jwk" }),
  kid: "synthetic",
  alg: "RS256",
  use: "sig",
};
const google = {
  HOST_SIGNUP_INVITATIONS_ENABLED: "true",
  HOST_GOOGLE_CLIENT_ID: "synthetic.apps.googleusercontent.com",
  HOST_GOOGLE_CLIENT_SECRET: "synthetic-test-only-secret",
};
function jwt(nonce, overrides = {}) {
  const header = Buffer.from(
    JSON.stringify({ alg: "RS256", kid: "synthetic" }),
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      iss: "https://accounts.google.com",
      aud: google.HOST_GOOGLE_CLIENT_ID,
      sub: "synthetic-google-adult",
      nonce,
      email: "new@example.test",
      email_verified: true,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 300,
      ...overrides,
    }),
  ).toString("base64url");
  const data = header + "." + payload;
  return (
    data +
    "." +
    sign("RSA-SHA256", Buffer.from(data), privateKey).toString("base64url")
  );
}
test("Google uses actual OIDC signatures, invited verified email and a one-shot browser-bound PKCE exchange", async (t) => {
  let nonce = "",
    calls = [];
  const fetcher = async (url, options) => {
    calls.push(url);
    if (url.endsWith("/certs")) return Response.json({ keys: [jwk] });
    assert.equal(url, "https://oauth2.googleapis.com/token");
    const body = new URLSearchParams(options.body);
    assert.equal(
      body.get("redirect_uri"),
      "http://127.0.0.1:3000/api/host-auth/google/callback",
    );
    assert.ok(body.get("code_verifier"));
    return Response.json({ id_token: jwt(nonce) });
  };
  const f = await application(t, google, { hostGoogleFetcher: fetcher });
  const issued = await f.request("/api/admin/host-signup-invitations", {
    method: "POST",
    cookie: f.admin,
    data: { email: "new@example.test", password },
  });
  const invite = new URL(issued.body.url).hash.slice(8);
  const start = await f.request("/api/host-auth/google/start", {
    method: "POST",
    data: {
      intent: "signup",
      invite,
      email: "new@example.test",
      name: "New Family",
    },
  });
  assert.equal(start.status, 200);
  const url = new URL(start.body.url);
  nonce = url.searchParams.get("nonce");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  const callback =
    f.url +
    "/api/host-auth/google/callback?state=" +
    url.searchParams.get("state") +
    "&code=synthetic-code";
  const missing = await fetch(callback, { redirect: "manual" });
  assert.equal(missing.headers.get("location"), "/signin#host=google-failed");
  const result = await fetch(callback, {
    redirect: "manual",
    headers: { Cookie: start.cookie },
  });
  assert.equal(result.headers.get("location"), "/signin#host=complete");
  assert.equal(
    f.store.one("SELECT role FROM users WHERE email=?", "new@example.test")
      .role,
    "host",
  );
  assert.equal(f.store.list("host-google-account", "platform").length, 1);
  const repeat = await fetch(callback, {
    redirect: "manual",
    headers: { Cookie: start.cookie },
  });
  assert.equal(repeat.headers.get("location"), "/signin#host=google-failed");
  assert.equal(calls.filter((s) => s.includes("/token")).length, 1);
  await assert.rejects(
    verifyGoogleHostToken(
      jwt(nonce, { email_verified: false }),
      google,
      nonce,
      { fetcher },
    ),
    /verification/,
  );
  await assert.rejects(
    verifyGoogleHostToken(
      jwt(nonce, { aud: "other.apps.googleusercontent.com" }),
      google,
      nonce,
      { fetcher },
    ),
    /verification/,
  );
  await assert.rejects(
    verifyGoogleHostToken(jwt("wrong"), google, nonce, { fetcher }),
    /verification/,
  );
});

test("startup host configuration matches the existing endpoint without changing providers or exposing secrets", async (t) => {
  for (const firebase of [false, true]) {
    await t.test(
      firebase ? "ordinary Firebase host" : "Gather password host",
      async (t) => {
        const env = {
          ...mode,
          HOST_GOOGLE_CLIENT_ID: "synthetic.apps.googleusercontent.com",
          HOST_GOOGLE_CLIENT_SECRET: "synthetic-private-oauth-secret",
          HOST_FIREBASE_ENABLED: firebase ? "true" : "false",
          HOST_FIREBASE_ACTIVATION_APPROVED: firebase ? "true" : "false",
          FIREBASE_PROJECT_ID: "gather-58a79",
          FIREBASE_AUTH_DOMAIN: "gather-58a79.firebaseapp.com",
          FIREBASE_API_KEY: "AIza" + "a".repeat(35),
          HOST_FIREBASE_ADMIN_PRIVATE_KEY: "synthetic-private-admin-secret",
        };
        const f = await application(t, env),
          startup = await f.request("/api/passwordless/config"),
          existing = await f.request("/api/host-auth/config");
        assert.equal(startup.status, 200);
        assert.equal(existing.status, 200);
        assert.deepEqual(startup.body.hostAuth, existing.body);
        assert.equal(!!startup.body.hostAuth.firebase, firebase);
        assert.equal(startup.body.hostAuth.google, !firebase);
        const output = JSON.stringify(startup.body);
        assert.equal(output.includes(env.HOST_GOOGLE_CLIENT_SECRET), false);
        assert.equal(
          output.includes(env.HOST_FIREBASE_ADMIN_PRIVATE_KEY),
          false,
        );
      },
    );
  }
});

test("Independent contacts can be matched without sharing records or Household IDs", async (t) => {
  const f = await application(t, mode);
  const a = await f.host("Alpha");
  const b = await f.host("Beta");
  await prepare(f);
  const guest = await f.guest(a, {
    first: "Casey",
    last: "Example",
    phone: "(555) 123-4567",
  });
  const input = { first: "Casey", last: "Example", phone: "+1 555 123 4567" };
  const matches = await f.request("/api/host/contact-matches", {
    method: "POST",
    cookie: b.cookie,
    data: input,
  });
  assert.equal(matches.status, 200);
  const [match] = matches.body;
  assert.deepEqual(Object.keys(match).sort(), ["matches", "ticket"]);
  assert.deepEqual(match.matches, ["last", "phone"]);
  const saved = await f.request("/api/host/guests", {
    method: "POST",
    cookie: b.cookie,
    data: { ...input, matchTicket: match.ticket },
  });
  assert.equal(saved.status, 201);
  assert.equal(saved.body.matchedContact, true);
  assert.ok(saved.body.inviteCode);
  assert.notEqual(saved.body.inviteCode, guest.inviteCode);
  assert.equal(
    f.store.get("independent-contact-link", saved.body.id, b.household.id)
      .target,
    guest.id,
  );

  const path = "/api/host/family-relationships";
  const directory = (await f.request(path, { cookie: b.cookie })).body;
  const contact = directory.people.find(({ name }) => name === "Casey Example");
  const owner = directory.people.find(({ name }) => name === "Beta");
  assert.ok(contact && owner);
  assert.equal(
    directory.people.filter(({ name }) => name === "Casey Example").length,
    1,
  );
  const missingSex = await f.request(path, {
    method: "POST",
    cookie: b.cookie,
    data: { first: owner.key, second: contact.key, relation: "Sibling" },
  });
  assert.equal(missingSex.status, 400);
  const relationship = await f.request(path, {
    method: "POST",
    cookie: b.cookie,
    data: {
      first: owner.key,
      second: contact.key,
      relation: "Sibling",
      reciprocal: "Sibling",
      secondSex: "male",
    },
  });
  assert.equal(relationship.status, 200);
  const history = "/api/host/family-biography-archive";
  const recorded = (await f.request(history, { cookie: b.cookie })).body;
  assert.ok(
    recorded
      .find(({ name }) => name === "Beta")
      .connections.some(({ relative }) => relative === "Casey Example"),
  );
  const contactHousehold = recorded.find(
    ({ surname }) => surname === "Example",
  );
  assert.ok(
    contactHousehold.members.some(({ name }) => name === "Casey Example"),
  );
  const contactUpdate = await f.request("/api/host/guests/" + saved.body.id, {
    method: "PUT",
    cookie: b.cookie,
    version: saved.body.version,
    data: { ...input, sex: "female" },
  });
  assert.equal(contactUpdate.status, 200);
  assert.equal(contactUpdate.body.sex, "female");
  const hostView = (await f.request("/api/host", { cookie: b.cookie })).body;
  assert.equal(
    hostView.guests.find(({ id }) => id === saved.body.id).sex,
    "female",
  );
  const afterUpdate = (await f.request(history, { cookie: b.cookie })).body;
  assert.ok(
    afterUpdate
      .find(({ surname }) => surname === "Example")
      .connections.some(
        ({ relationship, relative }) =>
          relationship === "Sister" && relative === "Beta",
      ),
  );
  const unlinked = await f.guest(b, { first: "Unrelated", last: "Neighbor" });
  assert.ok(unlinked.id);
  const withUnlinked = (await f.request(history, { cookie: b.cookie })).body;
  assert.ok(!withUnlinked.some(({ surname }) => surname === "Neighbor"));
  const other = (await f.request(history, { cookie: a.cookie })).body;
  assert.equal(
    other.some(({ name }) => name === "Beta"),
    false,
  );
});
