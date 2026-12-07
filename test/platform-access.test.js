import { runAccountCleanup } from "../cloudflare/account-cleanup.js";
import test from "node:test";
import assert from "node:assert/strict";
import { application, password } from "./helpers/application.js";
test("a password-confirmed administrator can grant separate platform tools without changing host identity or household data", async (t) => {
  const f = await application(t),
    host = await f.host("Alpha"),
    other = await f.host("Beta"),
    guest = await f.guest(host),
    event = await f.event(host, [guest]);
  const before = (await f.request("/api/host", { cookie: host.cookie })).body;
  const path = "/api/admin/platform-access/" + host.user;
  assert.equal(
    (
      await f.request(path, {
        method: "POST",
        cookie: other.cookie,
        data: { password, confirmEmail: "alpha@example.test" },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await f.request(path, {
        method: "POST",
        cookie: f.admin,
        data: { password: "wrong", confirmEmail: "alpha@example.test" },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await f.request(path, {
        method: "POST",
        cookie: f.admin,
        data: { password, confirmEmail: "beta@example.test" },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await f.request(path, {
        method: "POST",
        cookie: f.admin,
        data: { password, confirmEmail: "alpha@example.test" },
      })
    ).status,
    200,
  );
  const session = (await f.request("/api/session", { cookie: host.cookie }))
    .body;
  assert.equal(session.role, "host");
  assert.equal(session.platformAdmin, true);
  assert.equal(
    (await f.request("/api/session", { cookie: other.cookie })).body
      .platformAdmin,
    false,
  );
  assert.deepEqual(
    (await f.request("/api/host", { cookie: host.cookie })).body,
    before,
  );
  assert.equal(
    (await f.request("/api/admin/defaults", { cookie: host.cookie })).status,
    200,
  );
  assert.equal(
    (await f.request("/api/admin", { cookie: other.cookie })).status,
    403,
  );
  assert.equal(
    f.store.one("SELECT role FROM users WHERE id=?", host.user).role,
    "host",
  );
  assert.deepEqual(f.store.get("event", event.id, host.household.id), event);
});
test("retiring an old administrator requires the promoted host's fresh verified sign-in and password, revokes old sessions and keeps setup closed", async (t) => {
  const f = await application(t),
    host = await f.host("Alpha");
  await f.request("/api/admin/platform-access/" + host.user, {
    method: "POST",
    cookie: f.admin,
    data: { password, confirmEmail: "alpha@example.test" },
  });
  const retire = (cookie, data = {}) =>
    f.request("/api/admin/retire-legacy", {
      method: "POST",
      cookie,
      data: { confirmEmail: "admin@example.test", password, ...data },
    });
  assert.equal((await retire(f.admin)).status, 403);
  assert.equal((await retire(host.cookie)).status, 403);
  const fresh = (
    await f.request("/api/login", {
      method: "POST",
      data: { email: "alpha@example.test", password },
    })
  ).cookie;
  assert.equal((await retire(fresh, { password: "wrong" })).status, 403);
  assert.equal(
    (await retire(fresh, { confirmEmail: "alpha@example.test" })).status,
    400,
  );
  assert.equal((await retire(fresh)).status, 200);
  assert.equal(
    (await f.request("/api/admin", { cookie: f.admin })).status,
    401,
  );
  assert.equal((await f.request("/api/admin", { cookie: fresh })).status, 200);
  assert.equal((await f.request("/api/host", { cookie: fresh })).status, 200);
  assert.deepEqual((await f.request("/api/setup")).body, {
    required: false,
    enabled: false,
  });
  assert.equal(
    (
      await f.request("/api/login", {
        method: "POST",
        data: { email: "admin@example.test", password },
      })
    ).status,
    401,
  );
});
test("host guest preview is scoped, read-only and excludes notes, contact data and invitation credentials", async (t) => {
  const f = await application(t),
    host = await f.host("Alpha"),
    other = await f.host("Beta"),
    guest = await f.guest(host, {
      notes: "private-note",
      phone: "+15551234567",
    }),
    event = await f.event(host, [guest], { notes: "private-event-note" });
  assert.equal(
    (
      await f.request("/api/host/preview", {
        method: "POST",
        cookie: host.cookie,
        data: {},
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await f.request("/api/admin/platform-access/" + host.user, {
        method: "POST",
        cookie: f.admin,
        data: { password, confirmEmail: "alpha@example.test" },
      })
    ).status,
    200,
  );
  const before = f.store.all(
    "SELECT kind,id,version,body FROM records ORDER BY kind,id",
  );
  const preview = await f.request("/api/host/preview", {
    method: "POST",
    cookie: host.cookie,
    data: { household: host.household.id, event: event.id },
  });
  assert.equal(preview.status, 200);
  assert.equal(preview.body.preview, true);
  assert.doesNotMatch(
    JSON.stringify(preview.body),
    /private-note|private-event-note|15551234567|inviteCode|smsConsent/,
  );
  assert.equal(
    (
      await f.request("/api/host/preview", {
        method: "POST",
        cookie: host.cookie,
        data: { household: other.household.id },
      })
    ).status,
    404,
  );
  const guestCookie = (await f.guestLogin(host, guest)).cookie;
  assert.equal(
    (
      await f.request("/api/host/preview", {
        method: "POST",
        cookie: guestCookie,
        data: {},
      })
    ).status,
    403,
  );
  assert.deepEqual(
    f.store.all("SELECT kind,id,version,body FROM records ORDER BY kind,id"),
    before,
  );
  assert.equal(f.store.list("response", host.household.id).length, 0);
});

test("a predecessor can revoke a successor during overlap and retirement preserves only the inherited family history", async (t) => {
  const f = await application(t);
  const alpha = await f.host("Alpha");
  const beta = await f.host("Beta");
  const stranger = await f.host("Other");
  const outgoing = "/api/admin/administrator-inheritance";
  const incoming = "/api/host/administrator-inheritance";
  const archive = "/api/admin/family-biography-archive";
  const post = (path, cookie, data) =>
    f.request(path, { method: "POST", cookie, data: { password, ...data } });
  const handoffs = async (cookie) =>
    (await f.request("/api/session", { cookie })).body.administratorInheritance;
  const schedule = {
    successor: alpha.user,
    confirmEmail: "alpha@example.test",
    date: "2099-12-01",
    timeZone: "America/Los_Angeles",
    version: 0,
  };
  const claim = (item) => ({
    source: item.id,
    version: item.version,
    revision: item.revision,
  });
  assert.equal((await post(outgoing, alpha.cookie, schedule)).status, 403);
  assert.equal(
    (await post(outgoing, f.admin, { ...schedule, date: "2099-02-30" })).status,
    400,
  );
  assert.equal((await post(outgoing, f.admin, schedule)).status, 200);
  const [nomination] = await handoffs(alpha.cookie);
  assert.equal(nomination.canAccept, true);
  assert.deepEqual(await handoffs(beta.cookie), []);
  assert.equal(
    (await post(incoming, beta.cookie, claim(nomination))).status,
    404,
  );
  assert.equal(
    (
      await post(incoming, alpha.cookie, {
        ...claim(nomination),
        password: "wrong",
      })
    ).status,
    403,
  );
  assert.equal(
    (await post(incoming, alpha.cookie, claim(nomination))).status,
    200,
  );
  assert.equal(
    (await post(incoming, alpha.cookie, claim(nomination))).status,
    404,
  );
  for (const cookie of [f.admin, alpha.cookie])
    assert.equal((await f.request("/api/admin", { cookie })).status, 200);
  assert.equal(
    (
      await post("/api/admin/retire-legacy", alpha.cookie, {
        confirmEmail: "admin@example.test",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await post("/api/admin/platform-access/" + beta.user, alpha.cookie, {
        confirmEmail: "beta@example.test",
      })
    ).status,
    403,
  );
  const [accepted] = await handoffs(f.admin);
  assert.equal(
    (await post(outgoing, f.admin, { ...claim(accepted), cancel: true }))
      .status,
    200,
  );
  assert.equal(
    (await f.request("/api/admin", { cookie: alpha.cookie })).status,
    403,
  );
  assert.equal(
    (await f.request("/api/host", { cookie: alpha.cookie })).status,
    200,
  );
  assert.equal((await post(outgoing, f.admin, schedule)).status, 200);
  const [second] = await handoffs(alpha.cookie);
  assert.equal(
    (await post(incoming, alpha.cookie, claim(nomination))).status,
    409,
  );
  assert.equal((await post(incoming, alpha.cookie, claim(second))).status, 200);
  const setPast = (source) => {
    const item = f.store.get("administrator-inheritance", source, "platform");
    f.store.put(
      "administrator-inheritance",
      source,
      "platform",
      { ...item, date: "2020-01-01" },
      item.version,
    );
  };
  setPast(second.id);
  assert.equal(
    (await f.request("/api/admin", { cookie: alpha.cookie })).status,
    200,
  );
  assert.equal(
    (await f.request("/api/admin", { cookie: f.admin })).status,
    401,
  );

  const biography = "/api/host/family-biography";
  const photo =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";
  const data = {
    content: [
      { text: "Our family history" },
      {
        image: {
          source: photo,
          alt: "Family photo",
          width: 100,
          position: "center",
        },
      },
    ],
    priorAddresses: "2004-05-01 | 123 Main Street",
  };
  const saved = await f.request(biography, {
    method: "PUT",
    cookie: alpha.cookie,
    version: 0,
    data,
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.deepEqual(
    (await f.request(biography, { cookie: beta.cookie })).body.content,
    [],
  );
  const event = await f.event(alpha, [], {
    title: "Family reunion",
    date: "2017-06-02",
    address: "Community Hall",
  });
  f.store.put(
    "host-family-roster",
    "family:" + alpha.household.id,
    alpha.household.id,
    {
      physical: { lines: "456 Oak Street" },
      members: [
        { first: "Avery", last: "Example", relationship: "Father" },
        { first: "Riley", parent: "adult", relationship: "Adopted daughter" },
      ],
    },
  );
  const nextSchedule = {
    ...schedule,
    successor: beta.user,
    confirmEmail: "beta@example.test",
    confirmRetirement: true,
  };
  assert.equal((await post(outgoing, alpha.cookie, nextSchedule)).status, 200);
  const [next] = await handoffs(beta.cookie);
  assert.equal((await post(incoming, beta.cookie, claim(next))).status, 200);
  const summary = await f.request(
    "/api/admin/hosts/" + alpha.user + "/deletion",
    { cookie: beta.cookie },
  );
  assert.equal(summary.status, 200);
  const directDeletion = await post(
    "/api/admin/hosts/" + alpha.user + "/deletion",
    beta.cookie,
    {
      confirmEmail: summary.body.email,
      confirmDomain: summary.body.domain,
      confirmRevision: summary.body.revision,
      householdVersion: summary.body.householdVersion,
    },
  );
  assert.equal(directDeletion.status, 403);
  const queued = () =>
    f.store.one(
      "SELECT * FROM household_deletions WHERE household=?",
      alpha.household.id,
    );
  assert.equal(queued().phase, "scheduled");
  assert.ok(queued().next_attempt > Date.now());
  await runAccountCleanup(
    f.store,
    {},
    {
      fetcher: async () => {
        assert.fail("Cleanup contacted a provider before expiration");
      },
    },
  );
  assert.equal(queued().phase, "scheduled");
  assert.equal(
    (await f.request("/api/host", { cookie: alpha.cookie })).status,
    200,
  );
  setPast(next.id);
  await runAccountCleanup(
    f.store,
    { HOUSEHOLD_DNS_TOKEN: "synthetic-token" },
    {
      fetcher: async (_url, options) => {
        assert.equal(options.method, "GET");
        return Response.json({
          success: true,
          result: [],
          result_info: { total_pages: 1 },
        });
      },
    },
  );
  const archived = await f.request(archive, { cookie: beta.cookie });
  assert.equal(archived.status, 200);
  assert.deepEqual(archived.body[0].events, [
    { title: event.title, date: event.date, address: event.address },
  ]);
  assert.deepEqual(archived.body[0].addresses, [
    { address: "123 Main Street", movedIn: "2004-05-01" },
    { address: "456 Oak Street", movedIn: "" },
  ]);
  assert.deepEqual(
    archived.body[0].members.map((member) => member.relationship),
    ["Father", "Adopted daughter"],
  );
  assert.match(JSON.stringify(archived.body[0].content), /Family photo/);
  assert.equal(queued().phase, "complete");
  assert.equal(
    f.store.one("SELECT id FROM users WHERE id=?", alpha.user),
    undefined,
  );
  assert.equal(f.store.get("event", event.id, alpha.household.id), null);
  assert.deepEqual(
    (await f.request(archive, { cookie: beta.cookie })).body,
    archived.body,
  );
  const sharedArchive = "/api/host/family-biography-archive";
  assert.deepEqual(
    (await f.request(sharedArchive, { cookie: stranger.cookie })).body,
    archived.body,
  );
  assert.equal((await f.request(sharedArchive)).status, 401);
});
