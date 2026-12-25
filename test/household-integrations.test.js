import test from "node:test";
import assert from "node:assert/strict";
import { application } from "./helpers/application.js";
import {
  startAnyListSync,
  syncStatus,
} from "../server/household-integrations.js";
import { addressParts } from "../public/address-system.js";
import { convertAddressBook } from "../integrations/anylist/convert.js";

const configuration = () => ({
  MEYER_HOST_EMAIL: "alpha@example.test",
  GITHUB_TOKEN: "synthetic-actions-token",
  ANYLIST_IMPORT_SECRET: "synthetic-import-secret-for-isolated-tests-only",
});
const source = () => [
  {
    id: "category",
    label: "Example home",
    lines: "PO Box 12, Sample City, CA 90210",
    people: [
      { id: "adult", first: "Casey", last: "Example" },
      { id: "kid", first: "Riley", last: "Example", parentId: "adult" },
    ],
  },
];
async function start(f, env, host) {
  return startAnyListSync(
    f.store,
    env,
    host.household.id,
    async (url, init) => {
      assert.equal(
        url,
        "https://api.github.com/repos/kasstmaster/events/actions/workflows/sync-meyer-anylist.yml/dispatches",
      );
      assert.equal(init.method, "POST");
      assert.equal(init.redirect, "manual");
      assert.equal(JSON.parse(init.body).ref, "main");
      return new Response(null, { status: 204 });
    },
  );
}
const deliver = (f, env, job, addresses, extra = {}) =>
  f.request("/api/integrations/anylist/import", {
    method: "POST",
    headers: { "X-Events-Import-Secret": env.ANYLIST_IMPORT_SECRET },
    data: { syncId: job.id, addresses, ...extra },
  });

test("structured addresses preserve old mailing text, support prefilling and keep the address credential", async (t) => {
  const f = await application(t),
    host = await f.host("Alpha");
  const guest = await f.guest(host, {
    addressDraft: {
      label: "Home",
      street: "PO Box 12",
      city: "Sample City",
      state: "CA",
      zip: "90210",
    },
  });
  const saved = f.store.get("address", guest.address, host.household.id);
  assert.equal(saved.lines, "PO Box 12\nSample City, CA 90210");
  assert.deepEqual(
    addressParts({ lines: "123 Main St, Sample City, CA 90210-1234" }),
    {
      street: "123 Main St",
      city: "Sample City",
      state: "CA",
      zip: "90210-1234",
    },
  );
  assert.equal(
    addressParts({ lines: "An unfamiliar international mailing format" })
      .street,
    "An unfamiliar international mailing format",
  );
  const updated = await f.request("/api/host/guests/" + guest.id, {
    method: "PUT",
    cookie: host.cookie,
    version: guest.version,
    data: { ...guest, addressDraft: { ...saved, city: "New City" } },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.inviteCode, guest.inviteCode);
  const legacy = await f.request("/api/host/addresses/" + saved.id, {
    method: "PUT",
    cookie: host.cookie,
    version: saved.version + 1,
    data: {
      ...f.store.get("address", saved.id, host.household.id),
      lines: "456 Other Road",
    },
  });
  assert.equal(legacy.status, 200);
  assert.equal(legacy.body.street, "456 Other Road");
  assert.equal(legacy.body.city, "");
});

test("AnyList is restricted to the configured verified host household, including direct API calls", async (t) => {
  const env = configuration(),
    f = await application(t, env),
    host = await f.host("Alpha"),
    other = await f.host("Beta");
  assert.equal(
    (await f.request("/api/host", { cookie: host.cookie })).body.integrations
      .anylist,
    true,
  );
  assert.deepEqual(
    (await f.request("/api/host", { cookie: other.cookie })).body.integrations,
    {},
  );
  for (const cookie of [
    other.cookie,
    f.admin,
    (await f.member(host, "member", "Avery")).cookie,
  ])
    assert.equal(
      (
        await f.request("/api/host/integrations/anylist", {
          method: "POST",
          cookie,
          data: {},
        })
      ).status,
      403,
    );
  const guest = await f.guest(host),
    login = await f.guestLogin(host, guest);
  assert.equal(
    (
      await f.request("/api/host/integrations/anylist", {
        cookie: login.cookie,
      })
    ).status,
    403,
  );
  const job = await start(f, env, host);
  assert.equal(
    (await f.request("/api/host", { cookie: host.cookie })).body.integrations
      .anylistStatus.state,
    "running",
  );
  assert.equal(
    (
      await f.request("/api/integrations/anylist/import", {
        method: "POST",
        cookie: host.cookie,
        data: { syncId: job.id, addresses: source() },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await f.request("/api/integrations/anylist/import", {
        method: "POST",
        headers: {
          Origin: "https://wrong.example",
          "X-Events-Import-Secret": env.ANYLIST_IMPORT_SECRET,
        },
        data: { syncId: job.id, addresses: source() },
      })
    ).status,
    403,
  );
  env.MEYER_HOUSEHOLD_ID = other.household.id;
  assert.deepEqual(
    (await f.request("/api/host", { cookie: host.cookie })).body.integrations,
    {},
  );
  assert.equal((await deliver(f, env, job, source())).status, 403);
});

test("AnyList import is idempotent, keeps stable address/person IDs and preserves website data and existing credentials", async (t) => {
  const env = configuration(),
    f = await application(t, env),
    host = await f.host("Alpha"),
    other = await f.host("Beta");
  const original = await f.guest(host, {
    notes: "Website private note",
    phone: "+15551234567",
    addressDraft: { label: "Example home", lines: source()[0].lines },
  });
  const outside = await f.guest(other),
    event = await f.event(host, [original]);
  const response = f.store.put(
    "response",
    "saved-response",
    host.household.id,
    {
      event: event.id,
      guest: original.id,
      attendance: "yes",
      claims: {},
      privateMarker: "retain",
    },
  );
  const job = await start(f, env, host),
    imported = await deliver(f, env, job, source());
  assert.equal(imported.status, 200);
  assert.equal(imported.body.state, "complete");
  assert.equal(imported.body.added, 1);
  assert.deepEqual((await deliver(f, env, job, source())).body, imported.body);
  let data = (await f.request("/api/host", { cookie: host.cookie })).body;
  assert.equal(data.guests.length, 2);
  assert.equal(data.addresses.length, 1);
  const kid = data.guests.find((g) => g.parent);
  assert.equal(kid.parent, original.id);
  assert.equal(kid.inviteCode, original.inviteCode);
  const oldAddress = f.store.get(
    "address",
    original.address,
    host.household.id,
  );
  f.store.put(
    "address",
    oldAddress.id,
    host.household.id,
    { ...oldAddress, street: oldAddress.lines, city: "", state: "", zip: "" },
    oldAddress.version,
  );
  const repair = await start(f, env, host);
  assert.equal(
    (await deliver(f, env, repair, source())).body.state,
    "complete",
  );
  const repaired = f.store.get("address", original.address, host.household.id);
  assert.equal(repaired.id, oldAddress.id);
  assert.equal(
    repaired.city,
    "Sample City",
    "Unchanged source lines still repair previously unparsed address fields",
  );
  const changed = source();
  changed[0].label = "Updated title";
  changed[0].lines = "45 New St, New City CA 90001";
  const privateAddress = f.store.get(
    "address",
    original.address,
    host.household.id,
  );
  f.store.put(
    "address",
    privateAddress.id,
    host.household.id,
    { ...privateAddress, notes: "Private address note" },
    privateAddress.version,
  );
  changed[0].people[0].first = "Casey Updated";
  const next = await start(f, env, host);
  assert.equal((await deliver(f, env, next, changed)).body.state, "complete");
  data = (await f.request("/api/host", { cookie: host.cookie })).body;
  const adult = data.guests.find((g) => g.id === original.id);
  assert.equal(adult.first, "Casey Updated");
  assert.equal(adult.notes, original.notes);
  assert.equal(adult.phone, original.phone);
  assert.equal(adult.inviteCode, original.inviteCode);
  assert.equal(adult.address, original.address);
  assert.equal(data.addresses[0].city, "New City");
  assert.equal(data.addresses[0].street, "45 New St");
  assert.equal(data.addresses[0].state, "CA");
  assert.equal(data.addresses[0].zip, "90001");
  assert.equal(data.addresses[0].notes, "Private address note");
  assert.deepEqual(f.store.get("event", event.id, host.household.id), event);
  assert.deepEqual(
    f.store.get("response", response.id, host.household.id),
    response,
  );
  assert.equal(
    f.store.get("guest", outside.id, other.household.id).first,
    outside.first,
  );
  const emptyJob = await start(f, env, host);
  await deliver(f, env, emptyJob, []);
  assert.equal(f.store.list("guest", host.household.id).length, 2);
  const movedSource = source();
  movedSource[0].id = "new-category";
  movedSource[0].label = "Another home";
  movedSource[0].lines = "45 Another Road";
  const movedJob = await start(f, env, host);
  const movedResult = await deliver(f, env, movedJob, movedSource);
  assert.equal(movedResult.body.added, 0);
  assert.equal(movedResult.body.skipped, 2);
  assert.equal(
    f.store.list("guest", host.household.id).length,
    2,
    "A source address move must not duplicate people or silently move their credentials",
  );
});

test("contact changes during sync reject the whole import and malformed batches roll back", async (t) => {
  const env = configuration(),
    f = await application(t, env),
    host = await f.host("Alpha");
  const job = await start(f, env, host);
  await assert.rejects(start(f, env, host), /already running/);
  await f.guest(host, { first: "New" });
  assert.equal((await deliver(f, env, job, source())).body.state, "conflict");
  assert.equal(f.store.list("address", host.household.id).length, 0);
  const next = await start(f, env, host),
    bad = source();
  bad[0].people.push({ id: "broken", first: "", last: "Example" });
  assert.equal((await deliver(f, env, next, bad)).status, 400);
  assert.equal(f.store.list("address", host.household.id).length, 0);
  assert.equal(f.store.list("guest", host.household.id).length, 1);
  assert.equal(
    (await deliver(f, env, next, [], { failed: true })).body.state,
    "failed",
  );
  await assert.rejects(
    startAnyListSync(
      f.store,
      env,
      host.household.id,
      async () => new Response("private", { status: 401 }),
    ),
    /GitHub rejected contact sync/,
  );
  assert.equal(syncStatus(f.store, host.household.id).state, "failed");
});

test("distinct source records with identical names or address titles are skipped instead of merged", async (t) => {
  const env = configuration(),
    f = await application(t, env),
    host = await f.host("Alpha"),
    batch = source();
  batch[0].people.push({ ...batch[0].people[0], id: "different-person" });
  batch.push({ ...source()[0], id: "different-address" });
  const job = await start(f, env, host),
    result = await deliver(f, env, job, batch);
  assert.equal(result.body.state, "complete");
  assert.equal(result.body.skipped, 3);
  assert.equal(f.store.list("guest", host.household.id).length, 2);
  assert.equal(f.store.list("address", host.household.id).length, 1);
});

test("AnyList protobuf adapter reads categories and designated children without issuing writes", () => {
  const result = convertAddressBook(
    {
      shoppingListsResponse: {
        newLists: [
          {
            identifier: "book",
            items: [
              {
                identifier: "adult",
                name: "Casey Example Jr.",
                details: "Phone: (555) 123-4567\nRiley\nJordan Example",
                categoryAssignments: [
                  { categoryId: "c", categoryGroupId: "g" },
                ],
              },
            ],
          },
        ],
        listResponses: [
          {
            listId: "book",
            categoryGroupResponses: [
              {
                categoryGroup: {
                  identifier: "g",
                  categories: [
                    {
                      identifier: "c",
                      name: "Example - 123 Main St, Sample City, CA 90210",
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
    },
    "book",
  );
  assert.equal(result.length, 1);
  assert.equal(result[0].people.length, 3);
  assert.equal(result[0].people[0].suffix, "Jr.");
  assert.equal(result[0].people[0].phone, "+15551234567");
  assert.equal(result[0].people[1].parentId, "adult");
  assert.equal(result[0].people[1].last, "Example");
});

test("Gatherings variable names keep dispatch Events-only and retain legacy token compatibility", async (t) => {
  for (const legacy of [false, true]) {
    const env = configuration();
    if (legacy) {
      env.EVENTS_ACTIONS_TOKEN = env.GITHUB_TOKEN;
      delete env.GITHUB_TOKEN;
    } else {
      env.EVENTS_ACTIONS_TOKEN = "must-not-take-precedence";
      env.GITHUB_TOKEN = "  synthetic-actions-token\n";
    }
    env.GITHUB_WORKFLOW_REPOSITORY = "kasstmaster/events";
    env.GITHUB_WORKFLOW_BRANCH = "main";
    const f = await application(t, { env }),
      host = await f.host("Alpha");
    await startAnyListSync(
      f.store,
      env,
      host.household.id,
      async (url, init) => {
        assert.equal(
          new URL(url).pathname,
          "/repos/kasstmaster/events/actions/workflows/sync-meyer-anylist.yml/dispatches",
        );
        assert.ok(
          init.headers.Authorization === "Bearer synthetic-actions-token",
        );
        return new Response(null, { status: 204 });
      },
    );
  }
});

test("AnyList rejects copied Gatherings destinations and malformed credentials without transport or secret diagnostics", async (t) => {
  for (const override of [
    { GITHUB_WORKFLOW_REPOSITORY: "kasstmaster/themeyersgatherings" },
    { GITHUB_WORKFLOW_BRANCH: "other" },
    { GITHUB_TOKEN: "Bearer private-synthetic-value" },
    { GITHUB_TOKEN: '"private-synthetic-value"' },
  ]) {
    const env = { ...configuration(), ...override },
      f = await application(t, { env }),
      host = await f.host("Alpha");
    await assert.rejects(
      startAnyListSync(f.store, env, host.household.id, async () => {
        assert.fail("Invalid configuration must never dispatch");
      }),
      (error) => {
        assert.equal(error.status, 503);
        assert.ok(!error.message.includes("private-synthetic-value"));
        return true;
      },
    );
    assert.equal(syncStatus(f.store, host.household.id).state, "idle");
  }
});

test("AnyList dispatch failures use fixed actionable messages and never store provider bodies or transport errors", async (t) => {
  for (const status of [302, 401, 403, 404, 422, 429, 500, 0]) {
    const env = configuration(),
      f = await application(t, { env }),
      host = await f.host("Alpha");
    await assert.rejects(
      startAnyListSync(f.store, env, host.household.id, async () => {
        if (!status) throw new Error("private-provider-diagnostic");
        return new Response("private-provider-diagnostic", { status });
      }),
      (error) => {
        assert.equal(error.status, 503);
        assert.ok(!error.message.includes("private-provider-diagnostic"));
        assert.match(
          error.message,
          status === 401
            ? /rejected/
            : status === 403 || status === 404
              ? /Actions read\/write/
              : status === 422
                ? /sync_id/
                : /unavailable/,
        );
        return true;
      },
    );
    const jobs = f.store.list("anylist-job", host.household.id);
    assert.equal(jobs[0].dispatchStatus, status);
    assert.ok(!JSON.stringify(jobs).includes("private-provider-diagnostic"));
  }
});

test("GitHub rejection identifies the configured secret name without exposing its value", async (t) => {
  for (const legacy of [false, true]) {
    const env = configuration();
    if (legacy) {
      env.EVENTS_ACTIONS_TOKEN = env.GITHUB_TOKEN;
      delete env.GITHUB_TOKEN;
    }
    const f = await application(t, { env }),
      host = await f.host("Alpha");
    await assert.rejects(
      startAnyListSync(
        f.store,
        env,
        host.household.id,
        async () => new Response(null, { status: 401 }),
      ),
      (error) => {
        assert.ok(
          error.message.includes(
            legacy ? "EVENTS_ACTIONS_TOKEN" : "GITHUB_TOKEN",
          ),
        );
        assert.ok(!error.message.includes("synthetic-actions-token"));
        return true;
      },
    );
  }
});

test("category mailing formats split city/state without losing street, suite or PO Box", () => {
  for (const [lines, street, city, state, zip] of [
    [
      "221 W Example Loop Bldg A, Sample City CA 90210",
      "221 W Example Loop Bldg A",
      "Sample City",
      "CA",
      "90210",
    ],
    [
      "PO Box 12, Sample City CA 90210",
      "PO Box 12",
      "Sample City",
      "CA",
      "90210",
    ],
    [
      "12 Example Rd, STE B2, PMB 185, Sample City KY 42104",
      "12 Example Rd, STE B2, PMB 185",
      "Sample City",
      "KY",
      "42104",
    ],
  ])
    assert.deepEqual(addressParts({ lines }), { street, city, state, zip });
});

test("two-way AnyList plan combines remote additions with Gather conflicts, leases writes, verifies and acknowledges baselines", async (t) => {
  const env = configuration(),
    f = await application(t, env),
    host = await f.host("Alpha"),
    other = await f.host("Beta");
  const remote = [
    {
      id: "group:category",
      label: "Example home",
      lines: "PO Box 12",
      people: [
        { id: "adult", first: "Casey", last: "Example", phone: "+15005550123" },
      ],
    },
  ];
  let job = await start(f, env, host);
  assert.equal((await deliver(f, env, job, remote)).status, 200);
  const address = f.store.list("address", host.household.id)[0];
  f.store.put(
    "address",
    address.id,
    host.household.id,
    { ...address, lines: "PO Box 25", notes: "PRIVATE HOST NOTE" },
    address.version,
  );
  const newer = structuredClone(remote);
  newer[0].lines = "PO Box 20";
  newer[0].people.push({ id: "new-adult", first: "Jordan", last: "Example" });
  job = await startAnyListSync(
    f.store,
    env,
    host.household.id,
    async () => new Response(null, { status: 204 }),
    "both",
  );
  const plan = await deliver(f, env, job, newer, {
    prepare: true,
    groupId: "group",
  });
  assert.equal(plan.status, 200);
  assert.equal(plan.body.state, "prepared");
  assert.equal(plan.body.addresses[0].lines, "PO Box 25");
  assert.equal(plan.body.addresses[0].people.length, 2);
  assert.doesNotMatch(
    JSON.stringify(plan.body),
    /PRIVATE|inviteCode|identity|recovery|username/,
  );
  const claimed = await deliver(f, env, job, undefined, { phase: "claim" });
  assert.equal(claimed.body.state, "writing");
  const guest = f.store.list("guest", host.household.id)[0];
  assert.throws(
    () =>
      f.store.put(
        "guest",
        guest.id,
        host.household.id,
        { ...guest, first: "Concurrent edit" },
        guest.version,
      ),
    /contact sync is finishing/,
  );
  const otherGuest = await f.guest(other);
  assert.ok(otherGuest.id);
  const verified = plan.body.addresses.map((a) => ({
    ...a,
    people: a.people.flatMap((p) => [
      {
        id: p.id,
        first: p.first,
        last: p.last,
        suffix: p.suffix,
        phone: p.phone,
      },
      ...p.children.map((c) => ({
        id: c.id,
        first: c.first,
        last: "Example",
        suffix: c.suffix,
        parentId: p.id,
      })),
    ]),
  }));
  const bad = structuredClone(verified);
  bad[0].lines = "Wrong";
  assert.equal((await deliver(f, env, job, bad, { phase: "ack" })).status, 409);
  assert.equal(
    (await deliver(f, env, job, verified, { phase: "ack" })).body.state,
    "complete",
  );
  assert.equal(
    f.store.get("address", address.id, host.household.id).notes,
    "PRIVATE HOST NOTE",
  );
  const updatedGuest = f.store.get("guest", guest.id, host.household.id);
  f.store.put(
    "guest",
    guest.id,
    host.household.id,
    { ...updatedGuest, first: "Editable again" },
    updatedGuest.version,
  );
  assert.equal(
    (await deliver(f, env, job, verified, { phase: "claim" })).status,
    409,
  );
  const next = await start(f, env, host);
  verified[0].label = "Remote only title";
  assert.equal((await deliver(f, env, next, verified)).status, 200);
  assert.equal(
    f.store.get("address", address.id, host.household.id).label,
    "Remote only title",
  );
  assert.equal(
    f.store.get("address", address.id, host.household.id).lines,
    "PO Box 25",
  );
});

test("AnyList outbound refuses a changed Gather revision and only its active job may release a lease", async (t) => {
  const env = configuration(),
    f = await application(t, env),
    host = await f.host("Alpha");
  const remote = [
    {
      id: "group:category",
      label: "Example home",
      lines: "PO Box 12",
      people: [{ id: "adult", first: "Casey", last: "Example" }],
    },
  ];
  const job = await startAnyListSync(
    f.store,
    env,
    host.household.id,
    async () => new Response(null, { status: 204 }),
    "push",
  );
  assert.equal(
    (await deliver(f, env, job, remote, { prepare: true, groupId: "group" }))
      .body.state,
    "prepared",
  );
  const guest = f.store.list("guest", host.household.id)[0];
  f.store.put(
    "guest",
    guest.id,
    host.household.id,
    { ...guest, first: "Edited during preparation" },
    guest.version,
  );
  const claim = await deliver(f, env, job, undefined, { phase: "claim" });
  assert.equal(claim.body.state, "conflict");
  assert.equal(claim.body.addresses, undefined);
  const next = await startAnyListSync(
    f.store,
    env,
    host.household.id,
    async () => new Response(null, { status: 204 }),
    "both",
  );
  await deliver(f, env, next, remote, { prepare: true, groupId: "group" });
  await deliver(f, env, next, undefined, { phase: "claim" });
  assert.equal(
    (await deliver(f, env, job, undefined, { phase: "fail" })).status,
    409,
  );
  assert.equal(
    (await deliver(f, env, next, undefined, { phase: "fail" })).body.state,
    "failed",
  );
  assert.equal(syncStatus(f.store, host.household.id).state, "failed");
});

test("outbound no-address contacts keep credentials and reserved source IDs prevent duplicates after uncertain writes", async (t) => {
  const env = configuration(),
    f = await application(t, env),
    host = await f.host("Alpha"),
    adult = await f.guest(host, { first: "Casey", last: "Example" });
  const initialCode = adult.inviteCode,
    job = await startAnyListSync(
      f.store,
      env,
      host.household.id,
      async () => new Response(null, { status: 204 }),
      "both",
    );
  const plan = (
    await deliver(f, env, job, [], { prepare: true, groupId: "group" })
  ).body;
  assert.equal(plan.addresses.length, 1);
  assert.equal(plan.addresses[0].people[0].id.length > 0, true);
  assert.equal(
    (await deliver(f, env, job, undefined, { phase: "claim" })).body.state,
    "writing",
  );
  const observed = plan.addresses.map((a) => ({
    ...a,
    people: a.people.map((p) => ({
      id: p.id,
      first: p.first,
      last: p.last,
      suffix: p.suffix,
      phone: p.phone,
    })),
  }));
  // A transport interruption after the provider applied the batch leaves the
  // reservations in place. The next pull must recover those same records.
  await deliver(f, env, job, undefined, { phase: "fail" });
  const next = await start(f, env, host);
  assert.equal((await deliver(f, env, next, observed)).body.state, "complete");
  assert.equal(f.store.list("guest", host.household.id).length, 1);
  assert.equal(f.store.list("address", host.household.id).length, 0);
  const current = (await f.request("/api/host", { cookie: host.cookie })).body
    .guests[0];
  assert.equal(current.inviteCode, initialCode);
  assert.equal(current.id, adult.id);
  // Adding a real address in AnyList is an explicit move of the mapped contact,
  // preserving identity and assigning the new address-group credential.
  observed[0].lines = "PO Box 99";
  const move = await start(f, env, host);
  assert.equal((await deliver(f, env, move, observed)).body.state, "complete");
  const moved = (await f.request("/api/host", { cookie: host.cookie })).body
    .guests[0];
  assert.equal(moved.id, adult.id);
  assert.notEqual(moved.inviteCode, initialCode);
  assert.equal(f.store.list("address", host.household.id).length, 1);
});

test("AnyList imports use the shared registered-contact association without granting invitations or exporting private account data", async (t) => {
  const env = configuration(),
    f = await application(t, env),
    host = await f.host("Alpha"),
    other = await f.host("ContactSource");
  const adult = await f.guest(other, { phone: "+15005550123" });
  const login = await f.guestLogin(other, adult);
  const own = (await f.request("/api/personal", { cookie: login.cookie })).body;
  assert.equal(
    (
      await f.request("/api/personal/account", {
        method: "PUT",
        cookie: login.cookie,
        version: own.account.version,
        data: { username: "anylist.private", recoveryPhone: "+15005550199" },
      })
    ).status,
    200,
  );
  const job = await start(f, env, host),
    incoming = source();
  incoming[0].people[0].phone = "+15005550123";
  assert.equal((await deliver(f, env, job, incoming)).status, 200);
  const imported = f.store
    .list("guest", host.household.id)
    .find((g) => !g.parent);
  const identity = (household) =>
    f.store.one(
      "SELECT identity FROM guest_identity_links WHERE household=? AND guest=?",
      household.id,
      household.id === host.household.id ? imported.id : adult.id,
    ).identity;
  assert.equal(identity(host.household), identity(other.household));
  assert.equal(f.store.list("event", host.household.id).length, 0);
  const projection = (await f.request("/api/host", { cookie: host.cookie }))
    .body;
  assert.doesNotMatch(
    JSON.stringify(projection.guests),
    /anylist.private|15005550199/,
  );
});

test("recipe jobs import only into the configured host's saved dishes and update by source ID", async (t) => {
  const env = configuration(),
    f = await application(t, env);
  const host = await f.host("Alpha"),
    other = await f.host("Beta");
  const startRecipes = () =>
    startAnyListSync(
      f.store,
      env,
      host.household.id,
      async (_url, init) => {
        assert.equal(JSON.parse(init.body).inputs.sync_mode, "recipes");
        return new Response(null, { status: 204 });
      },
      "recipes",
    );
  const sync = async (name, ingredients) => {
    const job = await startRecipes();
    const result = await deliver(f, env, job, [], {
      recipes: [{ id: "tart", name, ingredients }],
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.state, "complete");
  };
  await sync("Lemon tart", ["lemon zest", "unsalted butter"]);
  const [initial] = f.store.list("menu-saved", host.household.id);
  assert.deepEqual(initial.ingredients, ["lemon zest", "unsalted butter"]);
  await sync("Orange tart", ["orange zest"]);
  const [updated] = f.store.list("menu-saved", host.household.id);
  assert.equal(updated.id, initial.id);
  assert.deepEqual(updated.ingredients, ["orange zest"]);
  assert.equal(f.store.list("menu-saved", other.household.id).length, 0);
  assert.equal(f.store.list("guest", host.household.id).length, 0);
});
