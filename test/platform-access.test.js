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
test("standalone administrators transition in place, with the same ID, password, history and origin-bound session", async (t) => {
  const f = await application(t);
  const id = "legacy-administrator";
  const hash = f.store.one(
    "SELECT password FROM users WHERE email='admin@example.test'",
  ).password;
  f.store.run(
    "INSERT INTO users VALUES(?,?,?,?,NULL)",
    id,
    "legacy@example.test",
    hash,
    "admin",
  );
  f.store.put("account-admin-audit", "legacy-audit", "platform", { actor: id });
  const origin = "http://127.0.0.1:3000";
  const previous = f.store.newSession({ user: id, role: "admin" }, origin);
  f.store.migrateLegacyAdministrators();
  f.store.migrateLegacyAdministrators();
  const user = f.store.one("SELECT * FROM users WHERE id=?", id);
  assert.equal(user.role, "host");
  assert.equal(user.password, hash);
  assert.equal(
    f.store.get("account-admin-audit", "legacy-audit", "platform").actor,
    id,
  );
  assert.equal(
    f.store.session(previous.token, origin).household,
    user.household,
  );
  assert.equal(f.store.session(previous.token, "https://wrong.example"), null);
  const cookie = "events_session=" + previous.token;
  assert.equal((await f.request("/api/admin", { cookie })).status, 200);
  assert.equal(
    (await f.request("/api/host", { cookie })).body.household.id,
    user.household,
  );
  assert.equal(
    (
      await f.request("/api/login", {
        method: "POST",
        data: { email: user.email, password },
      })
    ).status,
    200,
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
    confirmRetirement: true,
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
  const familyArchive = archived.body.find(({ events }) =>
    events.some(({ title }) => title === event.title),
  );
  assert.ok(familyArchive);
  assert.deepEqual(familyArchive.events, [
    { title: event.title, date: event.date, address: event.address },
  ]);
  assert.deepEqual(familyArchive.addresses, [
    { address: "123 Main Street", movedIn: "2004-05-01" },
    { address: "456 Oak Street", movedIn: "" },
  ]);
  assert.deepEqual(
    familyArchive.members.map((member) => member.relationship),
    ["Father", "Adopted daughter"],
  );
  assert.match(JSON.stringify(familyArchive.content), /Family photo/);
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
  const shared = await f.request(sharedArchive, { cookie: stranger.cookie });
  assert.deepEqual(
    shared.body.map(({ name }) => name),
    ["Other"],
  );
  assert.equal((await f.request(sharedArchive)).status, 401);
});

test("Family History lists connected households and derives cousins from explicitly connected adults", async (t) => {
  const f = await application(t);
  const a = await f.host("Alpha"),
    b = await f.host("Beta"),
    viewer = await f.host("Viewer");
  const historyPath = "/api/host/family-biography-archive";
  const editPath = "/api/admin/family-relationships";
  const view = () => f.request(historyPath, { cookie: viewer.cookie });
  const fresh = await view();
  assert.equal(fresh.status, 200);
  assert.deepEqual(
    fresh.body.map(({ name }) => name),
    ["Viewer"],
  );
  for (const [host, first, child, relation, address] of [
    [a, "Alex", "Avery", "Father", "123 Main Street"],
    [b, "Jordan", "Blake", "Mother", "456 Oak Street"],
  ]) {
    const household = host.household.id;
    f.store.put("host-family-roster", "family:" + household, household, {
      physical: { lines: address },
      members: [
        { id: host.user, first, owner: true, relationship: relation },
        {
          id: child,
          first: child,
          parent: host.user,
          relationship: "Child",
          phone: "private-phone",
        },
        { id: "removed-contact", first: "Removed contact", archived: true },
      ],
    });
  }
  assert.equal(
    (await f.request(editPath, { cookie: viewer.cookie })).status,
    403,
  );
  assert.equal((await f.request(historyPath)).status, 401);
  const directory = await f.request(editPath, { cookie: f.admin });
  assert.ok(
    directory.body.people.every(({ name }) => name !== "Removed contact"),
  );
  const first = directory.body.people.find(({ name }) => name === "Alex");
  const second = directory.body.people.find(({ name }) => name === "Jordan");
  const relationship = {
    first: first.key,
    relation: "Brother",
    second: second.key,
    reciprocal: "Sister",
  };
  const post = (data, cookie = f.admin) =>
    f.request(editPath, { method: "POST", cookie, data });
  assert.equal((await post(relationship, viewer.cookie)).status, 403);
  assert.equal(
    (await post({ ...relationship, reciprocal: "Mother" })).status,
    400,
  );
  const saved = await post(relationship);
  assert.equal(saved.status, 200);
  assert.equal((await post(relationship)).status, 409);
  const alpha = (await view()).body.find(({ name }) => name === "Alpha");
  assert.deepEqual(alpha.addresses, [
    { address: "123 Main Street", movedIn: "" },
  ]);
  assert.ok(
    alpha.connections.some(
      ({ name, relationship, relative }) =>
        name === "Avery" && relationship === "Cousin" && relative === "Blake",
    ),
  );
  assert.ok(
    alpha.connections.some(
      ({ name, relationship, relative }) =>
        name === "Alex" && relationship === "Uncle" && relative === "Blake",
    ),
  );
  assert.doesNotMatch(
    JSON.stringify(alpha),
    /Removed contact|private-phone|example\.test/,
  );
  const child = directory.body.people.find(({ name }) => name === "Avery");
  const parentLink = await post({
    first: child.key,
    second: first.key,
    relation: "Son",
    reciprocal: "Father",
  });
  assert.equal(parentLink.status, 200);
  const stepLink = await post({
    first: child.key,
    second: second.key,
    relation: "Stepson",
    reciprocal: "Stepmother",
  });
  assert.equal(stepLink.status, 200);
  const relationships = (await view()).body.find(
    ({ name }) => name === "Alpha",
  ).connections;
  assert.ok(
    relationships.some(
      ({ name, relationship, relative }) =>
        name === "Avery" && relationship === "Son" && relative === "Alex",
    ),
  );
  assert.ok(
    relationships.some(
      ({ name, relationship, relative }) =>
        name === "Avery" && relationship === "Stepson" && relative === "Jordan",
    ),
  );
  const storedStep = stepLink.body.connections.find(
    ({ relation }) => relation === "Stepson",
  );
  assert.equal(
    (
      await post({
        id: storedStep.id,
        version: storedStep.version,
        remove: true,
      })
    ).status,
    200,
  );
  const [{ id, version }] = saved.body.connections;
  assert.equal((await post({ id, version, remove: true })).status, 200);
  assert.deepEqual(
    (await view()).body.map(({ name }) => name),
    ["Viewer"],
  );
});

test("Family History recomputes household defaults, reverse cousin links, and host corrections", async (t) => {
  const f = await application(t);
  const a = await f.host("Meyer");
  const b = await f.host("Dubois");
  const c = await f.host("Older");
  for (const [host, adults, children] of [
    [a, ["Kassandra", "Steven"], ["Tyson"]],
    [b, ["Weston", "Danielle"], ["Drew"]],
    [c, ["Morgan", "Avery"], []],
  ]) {
    const household = host.household.id;
    f.store.put("host-family-roster", "family:" + household, household, {
      members: [
        ...adults.map((first, index) => ({
          id: index === 0 ? host.user : first,
          first,
          owner: index === 0,
        })),
        ...children.map((first) => ({
          id: first,
          first,
          parent: host.user,
          sex: "male",
        })),
      ],
    });
  }
  const adminPath = "/api/admin/family-relationships";
  const ownPath = "/api/host/family-relationships";
  const directory = (await f.request(adminPath, { cookie: f.admin })).body;
  const key = (name) =>
    directory.people.find((person) => person.name === name).key;
  const post = (
    first,
    second,
    relation,
    reciprocal,
    cookie = f.admin,
    path = adminPath,
  ) =>
    f.request(path, {
      method: "POST",
      cookie,
      data: { first: key(first), second: key(second), relation, reciprocal },
    });
  const view = async () =>
    (
      await f.request("/api/host/family-biography-archive", {
        cookie: a.cookie,
      })
    ).body.flatMap((item) => item.connections);
  const has = (links, name, relationship, relative) =>
    links.some(
      (link) =>
        link.name === name &&
        link.relationship === relationship &&
        link.relative === relative,
    );
  const parentLinks = await view();
  assert.ok(has(parentLinks, "Steven", "Parent", "Tyson"));
  assert.ok(has(parentLinks, "Tyson", "Son", "Steven"));
  const direct = parentLinks.find(
    ({ name, relative }) => name === "Tyson" && relative === "Steven",
  );
  assert.equal(direct.relationshipType, "child");
  assert.notEqual(direct.personID, direct.relativeID);
  assert.equal(
    (await post("Weston", "Kassandra", "Cousin", "", a.cookie, ownPath)).status,
    403,
  );
  assert.equal((await post("Morgan", "Weston", "Father", "Son")).status, 200);
  assert.equal((await post("Avery", "Weston", "Mother", "Son")).status, 200);
  assert.equal(
    (await post("Weston", "Danielle", "Spouse", "Spouse")).status,
    200,
  );
  const bridge = await post("Weston", "Kassandra", "Cousin", "Cousin");
  assert.equal(bridge.status, 200);
  assert.ok(has(await view(), "Drew", "Second cousin", "Tyson"));
  assert.equal(
    (
      await post(
        "Kassandra",
        "Tyson",
        "Stepmother",
        "Stepson",
        a.cookie,
        ownPath,
      )
    ).status,
    200,
  );
  let links = await view();
  assert.ok(has(links, "Tyson", "Stepson", "Kassandra"));
  assert.ok(has(links, "Morgan", "Uncle", "Kassandra"));
  assert.ok(has(links, "Avery", "Aunt", "Kassandra"));
  assert.ok(has(links, "Drew", "Cousin once removed", "Kassandra"));
  assert.ok(has(links, "Danielle", "Cousin-in-law", "Kassandra"));
  assert.ok(!has(links, "Drew", "Second cousin", "Tyson"));
  const { id, version } = bridge.body.connections.find(
    (link) => link.first === key("Weston") && link.second === key("Kassandra"),
  );
  assert.equal(
    (
      await f.request(adminPath, {
        method: "POST",
        cookie: f.admin,
        data: { id, version, remove: true },
      })
    ).status,
    200,
  );
  links = await view();
  assert.ok(!has(links, "Morgan", "Uncle", "Kassandra"));
  assert.ok(!has(links, "Danielle", "Cousin-in-law", "Kassandra"));
  assert.equal(
    (await post("Steven", "Tyson", "No relationship", "", a.cookie, ownPath))
      .status,
    200,
  );
  assert.ok(
    !(await view()).some(
      ({ name, relative }) => name === "Steven" && relative === "Tyson",
    ),
  );
});

test("Family member profile photos are editable only by their household or a platform administrator", async (t) => {
  const f = await application(t);
  const a = await f.host("Alpha");
  const b = await f.host("Beta");
  const directory = "/api/host/family-relationships";
  const entries = (await f.request(directory, { cookie: a.cookie })).body
    .people;
  const { key } = entries.find(({ name }) => name === "Alpha");
  assert.equal(
    entries.some(({ name }) => name === "Beta"),
    false,
  );
  const path =
    "/api/host/family-member-photo?member=" + encodeURIComponent(key);
  const write = (cookie, version, source) =>
    f.request(path, { method: "PUT", cookie, version, data: { source } });
  const png =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/V/QAAAAASUVORK5CYII=";
  assert.equal(
    (await write(a.cookie, 0, "data:text/html;base64,QQ==")).status,
    400,
  );
  const saved = await write(a.cookie, 0, png);
  assert.equal(saved.status, 200);
  assert.equal((await f.request(path, { cookie: a.cookie })).body.source, png);
  assert.equal((await f.request(path, { cookie: b.cookie })).status, 403);
  assert.equal((await write(b.cookie, saved.body.version, "")).status, 403);
  assert.equal((await write(f.admin, 0, "")).status, 409);
  assert.equal((await write(f.admin, saved.body.version, "")).status, 200);
  assert.equal((await f.request(path, { cookie: a.cookie })).body.source, "");
  assert.equal((await write(f.admin, 0, png)).status, 200);
});

test("cousins by marriage connect through siblings and across both descendant lines", async (t) => {
  const { deriveFamilyConnections } =
    await import("../server/family-relationships.js");
  const names = [
    "Melissa",
    "Tracie",
    "Weston",
    "Ben",
    "Danielle",
    "Ben child",
    "Weston child",
    "Ben grandchild",
    "Weston grandchild",
  ];
  const people = new Map(
    names.map((key) => [
      key,
      {
        key,
        name: key,
        sex: ["Danielle", "Melissa", "Tracie"].includes(key)
          ? "female"
          : "male",
      },
    ]),
  );
  const explicit = [
    ["Melissa", "Tracie", "Sibling"],
    ["Weston", "Tracie", "Child"],
    ["Ben", "Melissa", "Child"],
    ["Danielle", "Weston", "Spouse"],
    ["Ben", "Ben child", "Parent"],
    ["Weston", "Weston child", "Parent"],
    ["Ben child", "Ben grandchild", "Parent"],
    ["Weston child", "Weston grandchild", "Parent"],
  ].map(([first, second, relation]) => ({ first, second, relation }));
  const links = deriveFamilyConnections(people, explicit);
  assert.equal(links.get("Ben").get("Danielle"), "Cousin-in-law");
  assert.equal(links.get("Tracie").get("Danielle"), "Mother-in-law");
  assert.equal(links.get("Danielle").get("Tracie"), "Daughter-in-law");
  assert.equal(links.get("Melissa").get("Ben grandchild"), "Great-grandmother");
  assert.equal(links.get("Melissa").get("Weston child"), "Great-aunt");

  assert.equal(
    links.get("Danielle").get("Ben child"),
    "Cousin-in-law once removed",
  );
  assert.equal(links.get("Ben child").get("Weston child"), "Second cousin");
  assert.equal(
    links.get("Ben grandchild").get("Weston grandchild"),
    "3rd cousin",
  );
  const corrected = deriveFamilyConnections(people, [
    ...explicit,
    { first: "Danielle", second: "Ben", relation: "No relationship" },
  ]);
  assert.equal(corrected.get("Danielle").has("Ben"), false);
});
