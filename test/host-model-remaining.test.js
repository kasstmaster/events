import { ingredientAllergens } from "../client/allergen-matching.js";
import test from "node:test";
import assert from "node:assert/strict";
import { application, password } from "./helpers/application.js";
import {
  addressBookCheckpoint,
  isolateAddressBook,
} from "../server/recipient-isolation.js";
import { ensureHostRoster } from "../server/host-roster.js";
import { publicEventReference } from "../server/public-invitations.js";
const mode = {
  HOST_ONLY_MODEL_ENABLED: "true",
  HOST_ONLY_MODEL_ACTIVATION_APPROVED: "true",
};
async function fixture(t, options = {}) {
  const sent = [],
    f = await application(t, mode, {
      hostVerificationSender: async (m) => sent.push(m),
      householdHosts: new Set(["alpha.ilymmd.com", "beta.ilymmd.com"]),
      ...options,
    }),
    a = await f.host("Alpha"),
    b = await f.host("Beta");
  for (const h of [a, b]) {
    isolateAddressBook(
      f.store,
      h.household.id,
      addressBookCheckpoint(f.store, h.household.id).fingerprint,
      "synthetic-admin",
    );
    ensureHostRoster(f.store, h.household.id);
  }
  return { ...f, a, b, sent };
}
test("event roles grant pages only to invited people in the verified household", async (t) => {
  const f = await fixture(t);
  const adult = await f.guest(f.a);
  const child = await f.guest(f.a, { first: "Riley", parent: adult.id });
  const other = await f.guest(f.a, { first: "Jordan" });
  const uninvited = await f.guest(f.a, { first: "Avery" });
  const foreign = await f.guest(f.b, { first: "Sam" });
  const event = await f.event(f.a, [adult, child, other]);
  const base = `/api/host/events/${event.id}`;
  const reference = publicEventReference(f.store, f.a.household.id, event.id);
  const link = `/api/public/events/${reference}`;
  const change = (data) =>
    f.request(base + "/roles", { method: "POST", cookie: f.a.cookie, data });
  assert.equal(
    (await f.request(base + "/roles", { cookie: f.b.cookie })).status,
    404,
  );
  assert.equal(
    (await change({ version: 0, name: "Attendant", members: [foreign.id] }))
      .status,
    400,
  );
  const hostMember = f.store.hostFamilyEvent(event, f.a.household.id)
    .members[0];
  const foreignMember = f.store.hostFamilyEvent(event, f.b.household.id)
    .members[0];
  assert.ok(hostMember && foreignMember);
  assert.equal(
    (
      await change({
        version: 0,
        name: "Foreign family",
        members: [foreignMember.id],
      })
    ).status,
    400,
  );
  const result = await change({
    version: 0,
    name: "Attendant",
    members: [child.id, uninvited.id, hostMember.id],
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.roles[0].members, [
    child.id,
    uninvited.id,
    hostMember.id,
  ]);
  const afterAssignment = f.store.get("event", event.id, f.a.household.id);
  assert.deepEqual(afterAssignment.invited, event.invited);
  assert.deepEqual(afterAssignment.familyInvited, event.familyInvited);
  const [role] = result.body.roles;
  const page = (
    await f.request(base + "/pages", {
      method: "POST",
      cookie: f.a.cookie,
      data: {
        title: "Attendant timeline",
        audience: "roles",
        roles: [role.id],
        content: [{ text: "Rehearsal details" }],
      },
    })
  ).body.page;
  const unlock = (person) =>
    f.request(link + "/access", {
      method: "POST",
      data: { householdID: person.inviteCode },
    });
  const view = (raw, member, pageID) =>
    f.request(link + "/pages" + (pageID ? "/" + pageID : ""), {
      method: "POST",
      data: { householdGrant: raw, member },
    });
  const opened = await unlock(adult);
  assert.equal(opened.status, 200);
  assert.deepEqual(
    opened.body.event.pageMembers.map((member) => member.id),
    [child.id],
  );
  const token = opened.body.grant;
  assert.equal((await unlock(uninvited)).status, 404);
  assert.deepEqual(
    (await view(token, child.id)).body.pages.map((entry) => entry.id),
    [page.id],
  );
  assert.equal((await view(token, child.id, page.id)).status, 200);
  assert.equal((await view(token, other.id, page.id)).status, 404);
  assert.equal((await view(token, hostMember.id, page.id)).status, 404);
  assert.equal(
    (await view((await unlock(other)).body.grant, child.id, page.id)).status,
    404,
  );
  assert.equal((await f.request(link)).body.events[0].pageMembers, undefined);
  const renamed = await change({
    id: role.id,
    version: result.body.version,
    name: "Wedding party",
    members: [child.id],
  });
  assert.equal(renamed.body.roles[0].name, "Wedding party");
  assert.equal((await view(token, child.id, page.id)).status, 200);
  assert.equal(
    (await change({ id: role.id, version: result.body.version, remove: true }))
      .status,
    409,
  );
  assert.equal(
    (await change({ id: role.id, version: renamed.body.version, remove: true }))
      .status,
    200,
  );
  assert.deepEqual((await view(token)).body.members, []);
  assert.equal((await view(token, child.id, page.id)).status, 404);
  const roleAgain = await change({
    version: renamed.body.version + 1,
    name: "Wedding party",
    members: [child.id],
  });
  assert.notEqual(roleAgain.body.roles[0].id, role.id);
  assert.equal((await view(token, child.id, page.id)).status, 404);
  await f.request(link + "/access", {
    method: "DELETE",
    data: { grant: token },
  });
  assert.equal((await view(token)).status, 404);
});
test("private wedding/member pages require independent grants, follow current roles and revoke immediately", async (t) => {
  const f = await fixture(t),
    adult = await f.guest(f.a),
    child = await f.guest(f.a, { first: "Riley", parent: adult.id }),
    other = await f.guest(f.a, { first: "Jordan" }),
    event = await f.event(f.a, [adult, child, other], {
      address: "19 Private Lane, Santa Rosa, CA 95401",
    }),
    base = `/api/host/events/${event.id}`,
    reference = publicEventReference(f.store, f.a.household.id, event.id),
    publicBase = `/api/public/events/${reference}`;
  const create = async (title, audience, extra = {}) =>
    await f.request(base + "/pages", {
      method: "POST",
      cookie: f.a.cookie,
      data: {
        title,
        audience,
        content: [{ text: title + " secret content" }],
        ...extra,
      },
    });
  const buttons = [{ label: "Directions", url: "https://example.com/venue" }];
  assert.equal(
    (
      await create("Invalid page link", "public", {
        buttons: [{ label: "Invalid", url: "javascript:alert(1)" }],
      })
    ).status,
    400,
  );
  const ordinary = await create("Public details", "public", { buttons }),
    individual = await create("Private Riley instructions", "members", {
      members: [child.id],
      buttons: [
        { label: "Private agenda", url: "https://example.com/private" },
      ],
    }),
    role = await create("Private attendant timeline", "roles", {
      roles: ["Attendant"],
    });
  assert.equal(individual.status, 200);
  assert.equal(role.status, 200);
  const previewURL = base + "/role-preview?role=Attendant";
  const preview = await f.request(previewURL, { cookie: f.a.cookie });
  assert.equal(preview.status, 200);
  assert.deepEqual(
    preview.body.pages.map((page) => page.id),
    [ordinary.body.page.id, role.body.page.id],
  );
  assert.equal(
    (await f.request(previewURL, { cookie: f.b.cookie })).status,
    404,
  );

  const initial = await f.request(publicBase);
  assert.deepEqual(
    initial.body.events[0].extraPages.map((p) => p.id),
    [],
  );
  assert.equal(
    JSON.stringify(initial.body).includes(individual.body.page.title),
    false,
  );
  assert.equal(initial.body.events[0].address, "Santa Rosa, CA");
  assert.equal(initial.body.events[0].householdID, undefined);
  assert.doesNotMatch(
    JSON.stringify((await f.request("/event/" + reference)).body),
    /19 Private Lane|Public details/,
  );
  const access = await f.request(publicBase + "/access", {
    method: "POST",
    data: { householdID: adult.inviteCode },
  });
  assert.equal(access.status, 200);
  assert.equal(
    access.body.event.address,
    "19 Private Lane, Santa Rosa, CA 95401",
  );
  assert.deepEqual(
    access.body.event.extraPages.map((p) => p.id),
    [ordinary.body.page.id],
  );
  const householdGrant = access.body.grant;
  assert.equal(access.body.event.householdID, adult.inviteCode);
  const dashboard = await f.request(base + "/dashboard", {
    cookie: f.a.cookie,
  });
  assert.equal(
    dashboard.body.guests.find((guest) => guest.id === adult.id).inviteCode,
    adult.inviteCode,
  );

  assert.equal(
    (
      await f.request(publicBase + "/pages/" + ordinary.body.page.id, {
        method: "POST",
        data: {},
      })
    ).status,
    404,
  );
  const publicPage = await f.request(
    publicBase + "/pages/" + ordinary.body.page.id,
    {
      method: "POST",
      data: { householdGrant },
    },
  );
  assert.equal(publicPage.status, 200);
  assert.deepEqual(publicPage.body.page.buttons, buttons);

  assert.equal(
    (
      await f.request(publicBase + "/pages/" + individual.body.page.id, {
        method: "POST",
        data: { grant: access.body.grant },
      })
    ).status,
    404,
  );
  const grant = (
    await f.request(base + "/page-grants", {
      method: "POST",
      cookie: f.a.cookie,
      data: { guest: child.id },
    })
  ).body.url.split("#private=")[1];
  assert.equal(
    (
      await f.request(publicBase + "/pages", {
        method: "POST",
        data: { grant },
      })
    ).status,
    404,
  );
  const pages = await f.request(publicBase + "/pages", {
    method: "POST",
    data: { grant, householdGrant },
  });
  assert.deepEqual(
    pages.body.pages.map((p) => p.id),
    [ordinary.body.page.id, individual.body.page.id],
  );
  assert.ok(pages.body.pages.every((page) => page.buttons === undefined));
  const privatePage = await f.request(
    publicBase + "/pages/" + individual.body.page.id,
    {
      method: "POST",
      data: { grant, householdGrant },
    },
  );
  assert.equal(privatePage.status, 200);
  assert.deepEqual(privatePage.body.page.buttons, individual.body.page.buttons);
  const assignment = await f.request(base + "/page-roles", {
    method: "POST",
    cookie: f.a.cookie,
    data: { guest: child.id, version: 0, roles: ["Attendant"] },
  });
  assert.equal(assignment.status, 200);
  assert.equal(
    (
      await f.request(publicBase + "/pages/" + role.body.page.id, {
        method: "POST",
        data: { grant, householdGrant },
      })
    ).status,
    200,
  );
  const singlePage = await f.request(base + "/pages/" + ordinary.body.page.id, {
    cookie: f.a.cookie,
  });
  assert.equal(singlePage.status, 200);
  assert.deepEqual(singlePage.body.page, ordinary.body.page);
  assert.equal(
    (
      await f.request(base + "/pages/" + ordinary.body.page.id, {
        cookie: f.b.cookie,
      })
    ).status,
    404,
  );
  assert.equal(
    (await f.request(base + "/pages", { cookie: f.b.cookie })).status,
    404,
  );
  const foreign = (
    await f.request(base + "/page-grants", {
      method: "POST",
      cookie: f.a.cookie,
      data: { guest: other.id },
    })
  ).body.url.split("#private=")[1];
  assert.equal(
    (
      await f.request(publicBase + "/pages/" + individual.body.page.id, {
        method: "POST",
        data: { grant: foreign, householdGrant },
      })
    ).status,
    404,
  );
  await f.request(base + "/page-roles", {
    method: "POST",
    cookie: f.a.cookie,
    data: { guest: child.id, version: assignment.body.version, roles: [] },
  });
  assert.equal(
    (
      await f.request(publicBase + "/pages/" + role.body.page.id, {
        method: "POST",
        data: { grant, householdGrant },
      })
    ).status,
    404,
  );
  const metadata = (
    await f.request(base + "/pages", { cookie: f.a.cookie })
  ).body.grants.find((g) => g.guest === child.id);
  assert.equal(
    (
      await f.request(base + "/page-grants", {
        method: "POST",
        cookie: f.a.cookie,
        data: { revoke: metadata.id, version: metadata.version, confirm: true },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await f.request(publicBase + "/pages", {
        method: "POST",
        data: { grant, householdGrant },
      })
    ).status,
    404,
  );
  const updated = await f.request(base + "/pages/" + ordinary.body.page.id, {
    method: "PUT",
    cookie: f.a.cookie,
    version: ordinary.body.page.version,
    data: { title: "Updated public details", content: [{ text: "Updated" }] },
  });
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.body.page.buttons, buttons);
  assert.equal(
    (
      await f.request(base + "/pages/" + ordinary.body.page.id, {
        method: "PUT",
        cookie: f.a.cookie,
        version: ordinary.body.page.version,
        data: { title: "Stale" },
      })
    ).status,
    409,
  );
  assert.equal(f.store.list("event-page-history", f.a.household.id).length, 1);
  const order = [role.body.page, individual.body.page, updated.body.page].map(
    ({ id, version }) => ({ id, version }),
  );
  const reorder = (pages, cookie = f.a.cookie) =>
    f.request(base + "/pages", { method: "PUT", cookie, data: { pages } });
  assert.equal((await reorder(order, f.b.cookie)).status, 404);
  assert.equal((await reorder([order[0], order[0], order[2]])).status, 409);
  const reordered = await reorder(order);
  assert.equal(reordered.status, 200);
  assert.deepEqual(
    reordered.body.pages.map((page) => page.id),
    order.map((page) => page.id),
  );
  assert.deepEqual(reordered.body.pages[2].buttons, buttons);
  assert.equal((await reorder(order)).status, 409);
  assert.equal(
    JSON.stringify(
      f.store.list("private-page-grant", f.a.household.id),
    ).includes(grant),
    false,
  );
});
test("recipient ID rotation revokes prior access and children batch changes are tenant-scoped and atomic", async (t) => {
  const f = await fixture(t),
    adult = await f.guest(f.a, {
      addressDraft: { label: "Synthetic family", lines: "PO Box 12" },
    }),
    other = await f.guest(f.b),
    event = await f.event(f.a, [adult]),
    reference = publicEventReference(f.store, f.a.household.id, event.id),
    base = `/api/public/events/${reference}`;
  const access = await f.request(base + "/access", {
    method: "POST",
    data: { householdID: adult.inviteCode },
  });
  const inspect = await f.request("/api/host/recipient-access", {
    method: "POST",
    cookie: f.a.cookie,
    data: { guest: adult.id },
  });
  const rotated = await f.request("/api/host/recipient-access", {
    method: "POST",
    cookie: f.a.cookie,
    data: {
      guest: adult.id,
      version: inspect.body.version,
      operation: "rotate",
      confirm: true,
    },
  });
  assert.equal(rotated.status, 200);
  assert.notEqual(rotated.body.householdID, adult.inviteCode);
  assert.equal(
    (
      await f.request(base + "/access", {
        method: "POST",
        data: { householdID: adult.inviteCode },
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await f.request(base + "/rsvp", {
        method: "PUT",
        data: {
          grant: access.body.grant,
          version: 0,
          attendance: { [adult.id]: "yes" },
          claims: {},
        },
      })
    ).status,
    404,
  );
  const saved = await f.request("/api/host/contact-children", {
    method: "POST",
    cookie: f.a.cookie,
    data: {
      address: adult.address,
      children: [
        { first: "Riley", suffix: "Jr", sex: "female" },
        { first: "Sam" },
      ],
    },
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.children.length, 2);
  assert.ok(
    saved.body.children.every(
      (p) => p.last === "" && p.phone === "" && p.parent === adult.id,
    ),
  );
  const child = saved.body.children[0];
  assert.equal(child.sex, "female");
  const contacts = (await f.request("/api/host", { cookie: f.a.cookie })).body
    .guests;
  assert.equal(contacts.find(({ id }) => id === child.id).sex, "female");
  assert.equal(f.store.get("guest", child.id, f.a.household.id).sex, undefined);
  const failed = await f.request("/api/host/contact-children", {
    method: "POST",
    cookie: f.a.cookie,
    data: {
      address: adult.address,
      children: [
        { id: child.id, version: child.version, first: "Changed" },
        { id: other.id, version: other.version, first: "Foreign" },
      ],
    },
  });
  assert.equal(failed.status, 404);
  assert.equal(f.store.get("guest", child.id, f.a.household.id).first, "Riley");
});
test("new host membership needs explicit adult invitation and verified email, never child/name matching", async (t) => {
  const f = await fixture(t),
    roster = ensureHostRoster(f.store, f.a.household.id),
    owner = roster.members[0];
  const profile = await f.request("/api/personal/family", {
    method: "PUT",
    cookie: f.a.cookie,
    version: roster.version,
    data: {
      ...roster,
      members: [
        ...roster.members,
        { first: "Approved adult", sex: "female", last: "", parent: "" },
        { first: "Child", sex: "male", parent: owner.id },
      ],
    },
  });
  assert.equal(profile.status, 200);
  const adult = profile.body.profile.members.find(
      (m) => m.first === "Approved adult",
    ),
    child = profile.body.profile.members.find((m) => m.first === "Child");
  assert.equal(
    (
      await f.request("/api/admin/host-signup-invitations", {
        method: "POST",
        cookie: f.admin,
        data: {
          password,
          email: "child@example.test",
          household: f.a.household.id,
          approvedAdult: true,
          memberName: "Child",
          rosterMember: child.id,
        },
      })
    ).status,
    400,
  );
  const issued = await f.request("/api/admin/host-signup-invitations", {
    method: "POST",
    cookie: f.admin,
    data: {
      password,
      email: "adult@example.test",
      household: f.a.household.id,
      approvedAdult: true,
      memberName: "Approved adult",
      rosterMember: adult.id,
    },
  });
  assert.equal(issued.status, 201);
  const invite = new URL(issued.body.url).hash.slice(8),
    start = await f.request("/api/host-signup/email", {
      method: "POST",
      data: {
        invite,
        email: "adult@example.test",
        password,
        name: "Ignored household rename",
      },
    });
  assert.equal(start.status, 200);
  assert.equal(
    f.store.one("SELECT id FROM users WHERE email=?", "adult@example.test"),
    undefined,
  );
  const verification = new URL(f.sent.at(-1).url).hash.slice(8),
    finish = await f.request("/api/host-signup/complete", {
      method: "POST",
      cookie: start.cookie,
      data: { verification },
    });
  assert.equal(finish.status, 201);
  const account = f.store.one(
    "SELECT * FROM users WHERE email=?",
    "adult@example.test",
  );
  assert.equal(account.household, f.a.household.id);
  assert.equal(f.store.household(account.household).name, "Alpha");
  assert.equal(
    (await f.request("/api/host", { cookie: finish.cookie })).status,
    200,
  );
  assert.equal(
    (await f.request("/api/admin", { cookie: finish.cookie })).status,
    403,
  );
  assert.equal(
    ensureHostRoster(f.store, f.a.household.id).members.filter(
      (m) => m.id === adult.id,
    ).length,
    1,
  );
});
test("host recovery is email-and-browser verified, single use and immediately revokes existing devices", async (t) => {
  const f = await fixture(t),
    start = await f.request("/api/host-auth/recovery/start", {
      method: "POST",
      data: { email: "alpha@example.test" },
    });
  assert.equal(start.status, 200);
  const token = new URL(f.sent.at(-1).url).hash.slice(7),
    nextPassword = "New-synthetic-recovered-passphrase";
  assert.equal(
    (
      await f.request("/api/host-auth/recovery/complete", {
        method: "POST",
        data: { token, password: nextPassword },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await f.request("/api/host-auth/recovery/complete", {
        method: "POST",
        cookie: start.cookie,
        data: { token, password: nextPassword },
      })
    ).status,
    200,
  );
  assert.equal(
    (await f.request("/api/host", { cookie: f.a.cookie })).status,
    401,
  );
  assert.equal(
    (
      await f.request("/api/host-auth/recovery/complete", {
        method: "POST",
        cookie: start.cookie,
        data: { token, password: nextPassword },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await f.request("/api/host-auth/login", {
        method: "POST",
        data: { email: "alpha@example.test", password: nextPassword },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await f.request("/api/host-auth/recovery/start", {
        method: "POST",
        data: { email: "unknown@example.test" },
      })
    ).body.message,
    start.body.message,
  );
});

test("native host handoff is browser/origin bound, own-household only, persistent and revocable", async (t) => {
  const { createApp } = await import("../server/app.js"),
    { once } = await import("node:events");
  const source = "https://gather.ilymmd.com",
    f = await fixture(t, { origin: source });
  const servers = [];
  async function target(label) {
    const origin = `https://${label}.ilymmd.com`,
      server = createApp({
        store: f.store,
        origin,
        env: mode,
        householdHostname: `${label}.ilymmd.com`,
        householdHosts: new Set(["alpha.ilymmd.com", "beta.ilymmd.com"]),
      });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    servers.push(server);
    return async (path, data, cookie) => {
      const response = await fetch(
        `http://127.0.0.1:${server.address().port}${path}`,
        {
          method: data ? "POST" : "GET",
          headers: {
            Origin: origin,
            ...(data ? { "Content-Type": "application/json" } : {}),
            ...(cookie ? { Cookie: cookie } : {}),
          },
          body: data ? JSON.stringify(data) : undefined,
        },
      );
      return {
        status: response.status,
        body: await response.json(),
        cookie: response.headers.get("set-cookie")?.split(";")[0],
      };
    };
  }
  try {
    const alpha = await target("alpha"),
      beta = await target("beta");
    assert.equal(
      (
        await alpha("/api/host-auth/handoff/prepare", {
          source: "https://evil.example",
        })
      ).status,
      400,
    );
    const prepared = await alpha("/api/host-auth/handoff/prepare", {
        source,
        next: "account",
      }),
      request = new URL(prepared.body.url).hash.slice(
        "#host-transfer-request=".length,
      );
    const authorized = await f.request("/api/host-auth/handoff/authorize", {
      method: "POST",
      cookie: f.a.cookie,
      data: { request },
    });
    assert.equal(authorized.status, 200);
    const values = new URLSearchParams(
        new URL(authorized.body.url).hash.slice(1),
      ),
      [reference, token] = values.get("host-transfer").split(".");
    assert.equal(
      (
        await alpha("/api/host-auth/handoff/redeem", {
          request: reference,
          token,
        })
      ).status,
      401,
    );
    const redeemed = await alpha(
      "/api/host-auth/handoff/redeem",
      { request: reference, token },
      prepared.cookie,
    );
    assert.equal(redeemed.status, 200);
    assert.equal(redeemed.body.next, "account");
    assert.equal(
      (await alpha("/api/session", null, redeemed.cookie)).body.role,
      "host",
    );
    assert.equal(
      (
        await alpha(
          "/api/host-auth/handoff/redeem",
          { request: reference, token },
          prepared.cookie,
        )
      ).status,
      401,
    );
    const foreign = await beta("/api/host-auth/handoff/prepare", { source }),
      foreignRequest = new URL(foreign.body.url).hash.slice(
        "#host-transfer-request=".length,
      );
    assert.equal(
      (
        await f.request("/api/host-auth/handoff/authorize", {
          method: "POST",
          cookie: f.a.cookie,
          data: { request: foreignRequest },
        })
      ).status,
      403,
    );
    await f.request("/api/logout", {
      method: "POST",
      cookie: f.a.cookie,
      data: {},
    });
    assert.equal(
      (await alpha("/api/session", null, redeemed.cookie)).body.role,
      null,
    );
  } finally {
    await Promise.all(
      servers.map((server) => new Promise((resolve) => server.close(resolve))),
    );
  }
});

test("wedding import rejects incomplete sources, is owner-reviewed/idempotent, preserves RSVPs and strips source accounts", async (t) => {
  const f = await fixture(t),
    guest = await f.guest(f.a),
    event = await f.event(f.a, [guest]);
  const payload = { password, household: f.a.household.id, event: event.id };
  assert.equal(
    (
      await f.request("/api/admin/wedding-import", {
        method: "POST",
        cookie: f.admin,
        data: { ...payload, source: { events: { wedding: {} } } },
      })
    ).status,
    400,
  );
  const source = {
    schema: 1,
    repository: "kasstmaster/themeyersgatherings",
    sourceCommit: "a".repeat(40),
    authoritative: true,
    event: {
      title: "Synthetic wedding export",
      date: "2027-04-17",
      time: "Two O'Clock",
    },
    pages: [
      {
        sourceID: "details",
        title: "Wedding details",
        content: [{ text: "Synthetic public details" }],
        audience: "public",
      },
    ],
    members: [
      {
        sourceID: "attendant",
        name: "Synthetic attendant",
        roles: ["Attendant"],
        responsibilities: [{ text: "Synthetic private responsibility" }],
        pages: [
          {
            sourceID: "own-page",
            title: "Individual page",
            content: [{ text: "Synthetic private content" }],
          },
        ],
        privateURL: "DO-NOT-IMPORT",
        phone: "DO-NOT-IMPORT",
      },
    ],
    accounts: [{ token: "DO-NOT-IMPORT" }],
    rsvps: [{ answer: "DO-NOT-IMPORT" }],
  };
  const memberMapping = { attendant: guest.id };
  const preview = await f.request("/api/admin/wedding-import", {
    method: "POST",
    cookie: f.admin,
    data: { ...payload, source, memberMapping },
  });
  assert.equal(preview.status, 200);
  assert.equal(preview.body.pages.length, 3);
  const data = {
    ...payload,
    source,
    memberMapping,
    operation: "apply",
    reviewFingerprint: preview.body.reviewFingerprint,
    confirm: "IMPORT REVIEWED WEDDING CONTENT",
    confirmAuthoritativeSource: true,
  };
  assert.equal(
    (
      await f.request("/api/admin/wedding-import", {
        method: "POST",
        cookie: f.a.cookie,
        data,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await f.request("/api/admin/wedding-import", {
        method: "POST",
        cookie: f.admin,
        data,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await f.request("/api/admin/wedding-import", {
        method: "POST",
        cookie: f.admin,
        data,
      })
    ).body.alreadyApplied,
    true,
  );
  assert.equal(f.store.list("guest", f.a.household.id).length, 1);
  assert.equal(f.store.list("response", f.a.household.id).length, 0);
  assert.deepEqual(
    f.store.get("event", event.id, f.a.household.id).invited,
    event.invited,
  );
  assert.equal(
    f.store.get("event", event.id, f.a.household.id).time,
    "Two O'Clock",
  );
  assert.equal(f.store.list("event-page", f.a.household.id).length, 3);
  assert.equal(
    JSON.stringify(
      f.store.list("wedding-import-source", f.a.household.id),
    ).includes("DO-NOT-IMPORT"),
    false,
  );
  const page = f.store.list("event-page", f.a.household.id)[0];
  f.store.put(
    "event-page",
    page.id,
    f.a.household.id,
    { ...page, title: "Local edited page" },
    page.version,
  );
  assert.equal(
    (
      await f.request("/api/admin/wedding-import", {
        method: "POST",
        cookie: f.admin,
        data: {
          ...payload,
          source: { ...source, sourceCommit: "b".repeat(40) },
          memberMapping,
        },
      })
    ).status,
    409,
  );
});
test("large household cards include every invited name and +1 without clipping and keep one ordinary invitation", async (t) => {
  const f = await fixture(t),
    adult = await f.guest(f.a, {
      addressDraft: { label: "Synthetic large household", lines: "PO Box 12" },
    }),
    guests = [adult];
  for (let index = 0; index < 39; index++)
    guests.push(
      await f.guest(f.a, {
        first: "Synthetic child " + index,
        parent: adult.id,
        address: adult.address,
        suffix: "Jr",
      }),
    );
  guests.push(
    await f.guest(f.a, {
      first: "",
      last: "",
      plusOne: true,
      address: adult.address,
    }),
  );
  const event = await f.event(f.a, guests),
    { newCard } = await import("../public/card-system.js"),
    cardDraft = newCard("Synthetic invitation");
  const result = await f.request(`/api/host/events/${event.id}/rsvp-cards`, {
    method: "POST",
    cookie: f.a.cookie,
    version: event.version,
    data: { guestIds: [adult.id], cardDraft },
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.cards.length, 3);
  assert.equal(result.body.cards.filter((c) => c.invitation).length, 1);
  assert.equal(result.body.cards.flatMap((c) => c.invitedNames).length, 41);
  assert.ok(
    result.body.cards
      .flatMap((c) => c.invitedNames)
      .some((name) => name.includes("+1")),
  );
  assert.ok(
    result.body.cards.every(
      (c) =>
        c.height >= 420 &&
        c.householdID === adult.inviteCode &&
        c.url.includes("/event/"),
    ),
  );
});
test("native administrator elevation expires independently of remembered host sessions", async (t) => {
  const f = await fixture(t);
  assert.equal(
    (
      await f.request(`/api/admin/platform-access/${f.a.user}`, {
        method: "POST",
        cookie: f.admin,
        data: { password, confirmEmail: "alpha@example.test" },
      })
    ).status,
    200,
  );
  assert.equal(
    (await f.request("/api/admin", { cookie: f.a.cookie })).status,
    403,
  );
  assert.equal(
    (
      await f.request("/api/host-auth/admin/step-up", {
        method: "POST",
        cookie: f.a.cookie,
        data: { password: "wrong" },
      })
    ).status,
    403,
  );
  const elevated = await f.request("/api/host-auth/admin/step-up", {
    method: "POST",
    cookie: f.a.cookie,
    data: { password },
  });
  assert.equal(elevated.status, 200);
  assert.equal(
    (await f.request("/api/admin", { cookie: elevated.cookie })).status,
    200,
  );
  const { createHash } = await import("node:crypto"),
    key = createHash("sha256")
      .update(elevated.cookie.split("=")[1])
      .digest("hex"),
    proof = f.store.get("passwordless-session", key, "platform");
  f.store.put(
    "passwordless-session",
    key,
    "platform",
    { ...proof, adminUntil: Date.now() - 1 },
    proof.version,
  );
  assert.equal(
    (await f.request("/api/admin", { cookie: elevated.cookie })).status,
    403,
  );
  assert.equal(
    (await f.request("/api/host", { cookie: elevated.cookie })).status,
    200,
  );
});

test("host directory requires administrator authorization and recovery requires password confirmation", async (t) => {
  const f = await fixture(t);
  assert.equal(
    (
      await f.request("/api/admin/host-management", {
        method: "POST",
        cookie: f.a.cookie,
        data: { password },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await f.request("/api/admin/host-management", {
        method: "POST",
        cookie: f.admin,
        data: { password: "incorrect", operation: "recover" },
      })
    ).status,
    403,
  );
  const directory = await f.request("/api/admin/host-management", {
    method: "POST",
    cookie: f.admin,
    data: {},
  });
  assert.equal(directory.status, 200);
  const selected = directory.body.hosts.find(
    (h) => h.user === f.a.user || h.id === f.a.user,
  );
  assert.ok(selected);
  assert.equal(JSON.stringify(directory.body).includes("password"), false);
  const recovered = await f.request("/api/admin/host-management", {
    method: "POST",
    cookie: f.admin,
    data: {
      password,
      operation: "recover",
      user: f.a.user,
      confirmEmail: selected.email,
      accountVersion: selected.accountVersion,
      newPassword: password + "-replacement",
      confirmPassword: password + "-replacement",
    },
  });
  assert.equal(recovered.status, 200);
  assert.equal(
    (await f.request("/api/host", { cookie: f.a.cookie })).status,
    401,
  );
  assert.equal(
    (await f.request("/api/host", { cookie: f.b.cookie })).status,
    200,
  );
});

test("account mail has fixed transport, bounded ownership-only links and no event notification path", async () => {
  const { hostMailSender } = await import("../server/host-mail.js");
  assert.equal(hostMailSender({}, "https://gather.ilymmd.com"), undefined);
  const sent = [],
    send = hostMailSender(
      {
        ...mode,
        HOST_EMAIL_ENABLED: "true",
        HOST_EMAIL_API_KEY: "synthetic-not-a-provider-key",
        HOST_EMAIL_FROM: "accounts@example.test",
      },
      "https://gather.ilymmd.com",
      async (url, options) => {
        sent.push({ url, options });
        return new Response("{}", { status: 200 });
      },
    );
  await send({
    email: "synthetic@example.test",
    url: "https://gather.ilymmd.com/host-signup#verify=synthetic",
  });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, "https://api.resend.com/emails");
  assert.equal(sent[0].options.redirect, "error");
  await assert.rejects(
    send({
      email: "synthetic@example.test",
      url: "https://untrusted.test/host-signup#verify=synthetic",
    }),
  );
  await assert.rejects(
    send({
      email: "synthetic@example.test",
      url: "https://gather.ilymmd.com/event/example",
      purpose: "invitation",
    }),
  );
  assert.equal(sent.length, 1);
});

test("deceased contacts are private and their existing event history is retained", async (t) => {
  const f = await fixture(t);
  const adult = await f.guest(f.a, { first: "Private Contact" });
  const other = await f.guest(f.a, { first: "Current Contact" });
  const event = await f.event(f.a, [adult, other]);
  const household = f.a.household.id;
  const link =
    "/api/public/events/" + publicEventReference(f.store, household, event.id);
  const access = () =>
    f.request(link + "/access", {
      method: "POST",
      data: { householdID: adult.inviteCode },
    });
  const invite = (guest, version) =>
    f.request("/api/host/events/invitations", {
      method: "POST",
      cookie: f.a.cookie,
      data: {
        action: "invite",
        events: [{ id: event.id, version }],
        guestIds: [guest.id],
      },
    });
  const opened = await access();
  assert.equal(opened.status, 200);
  const key = event.id + ":" + adult.id;
  f.store.put("response", key, household, {
    event: event.id,
    guest: adult.id,
    attendance: { [adult.id]: "yes" },
    claims: {},
    customItems: [],
  });
  const update = (deceased, version, cookie = f.a.cookie) =>
    f.request("/api/host/guests/" + adult.id, {
      method: "PUT",
      cookie,
      version,
      data: { first: adult.first, last: adult.last, deceased },
    });
  assert.equal((await update(true, adult.version, f.b.cookie)).status, 404);
  const marked = await update(true, adult.version);
  assert.equal(marked.status, 200);
  const workspace = await f.request("/api/host/workspace", {
    cookie: f.a.cookie,
  });
  assert.equal(
    workspace.body.guests.some((guest) => guest.id === adult.id),
    false,
  );
  assert.equal(
    workspace.body.deceasedContacts.find((guest) => guest.id === adult.id)
      .deceased,
    true,
  );
  const dashboard = await f.request(
    "/api/host/events/" + event.id + "/dashboard",
    { cookie: f.a.cookie },
  );
  assert.deepEqual(dashboard.body.event.invited, [other.id]);
  assert.equal(dashboard.body.totals.attending, 0);
  assert.equal(dashboard.body.responses.length, 0);
  assert.equal((await access()).status, 404);
  assert.equal(
    (
      await f.request(link + "/pages", {
        method: "POST",
        data: { householdGrant: opened.body.grant },
      })
    ).status,
    404,
  );
  assert.equal((await invite(adult, event.version)).status, 400);
  assert.equal(
    f.store.get("response", key, household).attendance[adult.id],
    "yes",
  );
  assert.equal((await update(false, marked.body.version)).status, 200);
  assert.equal((await access()).status, 200);
  assert.equal(f.store.totals(event, household).attending, 1);
});

test("verified households can update only their own contacts without seeing host-only flags", async (t) => {
  const f = await fixture(t);
  const adult = await f.guest(f.a, {
    first: "Pat",
    phone: "+14155550124",
    notes: "Host only",
    foodPreferences: { allergens: ["citrus"], disliked: ["Soup"] },
  });
  const child = await f.guest(f.a, {
    first: "Robin",
    parent: adult.id,
    deceased: true,
  });
  const other = await f.guest(f.a, { first: "Unrelated" });
  const event = await f.event(f.a, [adult, other]);
  const household = f.a.household.id;
  const path =
    "/api/public/events/" + publicEventReference(f.store, household, event.id);
  const unlock = () =>
    f.request(path + "/access", {
      method: "POST",
      data: { householdID: adult.inviteCode },
    });
  const opened = await unlock();
  assert.equal(opened.status, 200);
  const grant = opened.body.grant;
  const family = (method, data) =>
    f.request(path + "/family", { method, data });
  assert.equal((await family("POST", { grant: "x" })).status, 404);
  const view = await family("POST", { grant });
  assert.equal(view.status, 200);
  assert.deepEqual(
    view.body.family.members.map((member) => member.id),
    [adult.id, child.id],
  );
  for (const member of view.body.family.members) {
    assert.equal(Object.hasOwn(member, "deceased"), false);
    assert.equal(Object.hasOwn(member, "notes"), false);
    assert.equal(Object.hasOwn(member, "foodPreferences"), false);
  }
  assert.deepEqual(opened.body.family, view.body.family);
  assert.equal(opened.body.event.family, undefined);
  assert.equal(view.body.family.members[0].phone, "+14155550124");
  assert.deepEqual(view.body.family.members[0].allergens, ["citrus"]);
  const { revision } = view.body.family;
  const changes = {
    grant,
    revision,
    address: "9 Example Road",
    members: [
      {
        id: adult.id,
        first: "Patrick",
        last: adult.last,
        phone: "+14155550123",
        allergens: ["dairy"],
        allergicDishes: ["Berry Pie"],
      },
      { id: child.id, first: "Robyn", last: "Ignored", deceased: false },
      { first: "Taylor", child: true },
      { first: "Alex", last: "Example" },
    ],
  };
  assert.equal(
    (
      await family("PUT", {
        ...changes,
        members: [...changes.members, { id: other.id, first: "Wrong" }],
      })
    ).status,
    400,
  );
  assert.equal(f.store.get("guest", adult.id, household).first, "Pat");
  const saved = await family("PUT", changes);
  assert.equal(saved.status, 200, saved.body.error);
  assert.deepEqual(
    saved.body.event.members.map((member) => member.id),
    [adult.id],
  );
  const patron = f.store.get("guest", adult.id, household);
  assert.equal(patron.first, "Patrick");
  assert.equal(patron.phone, "+14155550123");
  assert.deepEqual(patron.foodPreferences, {
    allergens: ["dairy"],
    allergic: ["Berry Pie"],
    disliked: ["Soup"],
    fine: [],
  });
  assert.equal(saved.body.family.address, "9 Example Road");
  assert.deepEqual(saved.body.event.foodAllergies, {
    ingredients: ["dairy"],
    dishes: ["Berry Pie"],
  });
  assert.equal(
    f.store.get("address", patron.address, household).lines,
    "9 Example Road",
  );
  assert.equal(f.store.get("guest", child.id, household).deceased, true);
  assert.equal(f.store.get("guest", child.id, household).last, "");
  assert.equal((await family("PUT", changes)).status, 409);
  assert.equal((await unlock()).status, 200);
  const refreshed = await family("POST", { grant });
  assert.deepEqual(
    refreshed.body.family.members.map((member) => member.first),
    ["Patrick", "Robyn", "Taylor", "Alex"],
  );
  assert.deepEqual(f.store.get("event", event.id, household).invited, [
    adult.id,
    other.id,
  ]);
});

test("ingredient families recognize citrus and dairy without matching obvious unrelated ingredients", () => {
  const allergens = ["citrus", "dairy", "peanut"];
  assert.deepEqual(
    ingredientAllergens(
      [
        "zest of lemons",
        "orange juice",
        "unsalted butter",
        "cheddar cheese",
        "peanuts",
      ],
      allergens,
    ),
    allergens,
  );
  assert.deepEqual(ingredientAllergens(["whole milk"], allergens), ["dairy"]);
  assert.deepEqual(ingredientAllergens(["beaten egg"], ["eggs"]), ["eggs"]);
  assert.deepEqual(
    ingredientAllergens(
      ["orange bell pepper", "oat milk", "cream of tartar", "butter beans"],
      allergens,
    ),
    [],
  );
});

test("verified RSVP receives only anonymous allergy labels for current invitees", async (t) => {
  const f = await fixture(t);
  const adult = await f.guest(f.a);
  const sensitive = await f.guest(f.a, {
    first: "Unseen Guest",
    foodPreferences: {
      allergens: ["citrus", "Dairy"],
      allergic: ["Berry pie"],
      disliked: ["Olives"],
    },
  });
  const deceased = await f.guest(f.a, {
    deceased: true,
    foodPreferences: { allergens: ["shellfish"] },
  });
  const event = await f.event(f.a, [adult, sensitive]);
  // Keep an old invitation to a contact the host has since marked deceased.
  f.store.put(
    "event",
    event.id,
    f.a.household.id,
    { ...event, invited: [...event.invited, deceased.id] },
    event.version,
  );
  const ref = publicEventReference(f.store, f.a.household.id, event.id);
  const path = "/api/public/events/" + ref;
  assert.equal((await f.request(path)).body.events[0].foodAllergies, undefined);
  const access = await f.request(path + "/access", {
    method: "POST",
    data: { householdID: adult.inviteCode },
  });
  assert.equal(access.status, 200);
  assert.deepEqual(access.body.event.foodAllergies, {
    ingredients: ["citrus", "Dairy"],
    dishes: ["Berry pie"],
  });
  assert.doesNotMatch(
    JSON.stringify(access.body.event),
    /Unseen Guest|Olives|shellfish/,
  );
});

test("events can require a claimed menu item before guests add custom dishes", async (t) => {
  const f = await fixture(t);
  const guest = await f.guest(f.a);
  const event = await f.event(f.a, [guest], {
    customItemsEnabled: true,
    requireMenuSelectionForCustomItems: true,
    menu: [{ id: "salad", name: "Salad", quantity: 2, kind: "potluck" }],
  });
  const household = f.a.household.id;
  const route =
    "/api/public/events/" + publicEventReference(f.store, household, event.id);
  const access = await f.request(route + "/access", {
    method: "POST",
    data: { householdID: guest.inviteCode },
  });
  assert.equal(access.body.event.requireMenuSelectionForCustomItems, true);
  const send = (version, claims, name) =>
    f.request(route + "/rsvp", {
      method: "PUT",
      data: {
        grant: access.body.grant,
        version,
        attendance: { [guest.id]: "yes" },
        claims,
        customItems: [{ name, quantity: 1 }],
      },
    });
  assert.equal((await send(0, { salad: 0 }, "Pie")).status, 400);
  assert.equal(f.store.eventResponses(event, household).length, 0);
  const saved = await send(0, { salad: 1 }, "Pie");
  assert.equal(saved.status, 200);
  const version = saved.body.event.response.version;
  assert.equal((await send(version, { salad: 0 }, "Cake")).status, 400);
  assert.equal((await send(version, { salad: 0 }, "Pie")).status, 200);
});

test("saved event templates are household snapshots without dates, invitations, responses or private notes", async (t) => {
  const f = await fixture(t);
  const guest = await f.guest(f.a);
  const event = await f.event(f.a, [guest], {
    title: "Holiday dinner",
    date: "2027-12-25",
    deadline: "2027-12-20",
    notes: "Private host note",
    description: "Dinner at home",
    menu: [
      {
        id: "pie",
        name: "Pie",
        quantity: 2,
        kind: "potluck",
        ingredients: ["butter"],
      },
    ],
  });
  const path = "/api/host/event-templates";
  const saved = await f.request(path, {
    method: "POST",
    cookie: f.a.cookie,
    version: event.version,
    data: { event: event.id, name: "Holidays" },
  });
  assert.equal(saved.status, 201);
  const templatePath = path + "/" + saved.body.id;
  assert.equal(
    (await f.request(templatePath, { cookie: f.b.cookie })).status,
    404,
  );
  const {
    body: { details },
  } = await f.request(templatePath, { cookie: f.a.cookie });
  for (const field of [
    "id",
    "date",
    "deadline",
    "invited",
    "response",
    "notes",
  ])
    assert.equal(Object.hasOwn(details, field), false);
  assert.equal(details.description, "Dinner at home");
  assert.deepEqual(details.menu[0].ingredients, ["butter"]);
  const recreated = await f.request("/api/host/events", {
    method: "POST",
    cookie: f.a.cookie,
    data: { ...details, invited: [], date: "2028-12-25" },
  });
  assert.equal(recreated.status, 201);
  assert.notEqual(recreated.body.id, event.id);
  assert.deepEqual(recreated.body.invited, []);
});
