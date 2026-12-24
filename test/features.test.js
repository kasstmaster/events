import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHmac } from "node:crypto";
import { Store } from "../server/node-store.js";
import { createApp } from "../server/app.js";
import {
  newCard,
  websiteInvitationCard,
  renderCard,
  snapCardElement,
  cardBounds,
} from "../public/card-system.js";
import { effectiveUI, cardInput } from "../server/features.js";
import {
  runReminders,
  verifyTwilio,
  processTwilio,
} from "../server/reminders.js";
import { runAccountCleanup } from "../cloudflare/account-cleanup.js";
const password = "Synthetic-features-password",
  origin = "http://127.0.0.1:3000";
async function fixture(t, env = {}) {
  const store = new Store(),
    server = createApp({ store, origin, env, logger: { error: () => {} } });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((r) => server.close(r));
    store.db.close();
  });
  const request = async (
    path,
    { method = "GET", data, cookie, version } = {},
  ) => {
    const r = await fetch("http://127.0.0.1:" + server.address().port + path, {
      method,
      headers: {
        Origin: origin,
        ...(cookie ? { Cookie: cookie } : {}),
        ...(data ? { "Content-Type": "application/json" } : {}),
        ...(version !== undefined ? { "If-Match": String(version) } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    return {
      status: r.status,
      body: await r.json(),
      cookie: r.headers.get("set-cookie")?.split(";")[0],
    };
  };
  await store.createAdmin("admin@example.test", password);
  const admin = (
    await request("/api/login", {
      method: "POST",
      data: { email: "admin@example.test", password },
    })
  ).cookie;
  const host = async (name) => {
    await request("/api/admin/approvals", {
      method: "POST",
      cookie: admin,
      data: { email: name + "@example.test" },
    });
    const r = await request("/api/register", {
      method: "POST",
      data: { email: name + "@example.test", password, name },
    });
    assert.equal(r.status, 201);
    return {
      cookie: r.cookie,
      ...(await request("/api/host", { cookie: r.cookie })).body,
    };
  };
  const guest = async (h, name = "Casey", extra = {}) => {
    const r = await request("/api/host/guests", {
      method: "POST",
      cookie: h.cookie,
      data: { first: name, last: "Example", ...extra },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body;
  };
  const event = async (h, guests = [], extra = {}) => {
    const r = await request("/api/host/events", {
      method: "POST",
      cookie: h.cookie,
      data: {
        title: "Shared supper",
        description: "Join us",
        date: "2028-06-12",
        deadline: "2028-06-01",
        invited: guests.map((g) => g.id),
        menu: [],
        ...extra,
      },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body;
  };
  const guestLogin = async (h, g) =>
    (
      await request(`/api/public/households/${h.household.slug}/login`, {
        method: "POST",
        data: {
          first: g.first,
          last: g.last,
          suffix: g.suffix,
          inviteCode: g.inviteCode,
        },
      })
    ).cookie;
  return {
    store,
    request,
    admin,
    host,
    guest,
    event,
    guestLogin,
    baseURL: "http://127.0.0.1:" + server.address().port,
  };
}

test("website invitation cards share event styling and reserve a QR only for print", () => {
  const image = "data:image/png;base64,AAAAAAAA";
  const event = {
    id: "synthetic-event",
    title: "Example invitation",
    date: "2099-06-01",
    deadline: "2099-05-10",
    time: "5 p.m.",
    address: "Example Hall",
    icon: image,
    information: [
      { text: "Please arrive early." },
      { columns: [[{ text: "Parking" }], [{ text: "Accessibility" }]] },
    ],
    ui: {
      design: {
        container: "#123456",
        containerImage: image,
        textColor: "#abcdef",
        eventTitleVisibility: "hide",
      },
    },
  };
  const print = websiteInvitationCard(event);
  assert.equal(print.background, image);
  assert.equal(print.color, "#123456");
  assert.equal(print.elements[0].image, image);
  const text = print.elements.filter(({ field }) => field === "text");
  assert.ok(text.every(({ color }) => color === "#abcdef"));
  assert.match(
    text.map(({ text }) => text).join("\n"),
    /When[\s\S]+5 p.m.[\s\S]+Where[\s\S]+Example Hall[\s\S]+RSVP by[\s\S]+Please arrive early.[\s\S]+Parking[\s\S]+Accessibility/,
  );
  assert.ok(text.every(({ text }) => !text.includes(event.title)));
  const qr = print.elements.at(-1);
  assert.equal(qr.field, "qr");
  qr.x = 40;
  assert.equal(cardInput(print).elements.at(-1).x, 40);
  assert.doesNotMatch(
    renderCard({ ...print, includeQR: false }, {}, image),
    /data-qr-modules/,
  );
  const evite = websiteInvitationCard(
    { ...event, ui: { design: {} } },
    { includeQR: false },
  );
  assert.equal(
    evite.elements.find(({ field }) => field === "text").text,
    event.title,
  );
  assert.equal(
    evite.elements.some(({ field }) => field === "qr"),
    false,
  );
});

test("global positions and wording apply to all pages while existing tenant formatting is preserved", async (t) => {
  const f = await fixture(t),
    h = await f.host("Alpha"),
    g = await f.guest(h),
    event = await f.event(h, [g], { design: { titleColor: "#112233" } });
  const defaults = {
    copy: { When: "Gathering date" },
    design: {
      titleColor: "#445566",
      descriptionFont: "Georgia",
      buttonColor: "#773322",
    },
    layouts: { event: ["actions", "information", "personal", "menus"] },
  };
  assert.equal(
    (
      await f.request("/api/admin/defaults", {
        method: "PUT",
        cookie: h.cookie,
        version: 0,
        data: defaults,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await f.request("/api/admin/defaults", {
        method: "PUT",
        cookie: f.admin,
        version: 0,
        data: defaults,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await f.request("/api/admin/defaults", {
        method: "PUT",
        cookie: f.admin,
        version: 0,
        data: defaults,
      })
    ).status,
    409,
  );
  const cookie = await f.guestLogin(h, g),
    view = (await f.request("/api/guest", { cookie })).body;
  assert.equal(view.events[0].ui.design.titleColor, "#112233");
  assert.equal(view.events[0].ui.copy.When, "Gathering date");
  assert.equal(view.events[0].ui.design.descriptionFont, "system-ui");
  assert.deepEqual(view.events[0].ui.layouts.event, defaults.layouts.event);
  for (const path of [
    "/api/host/interface/event/" + event.id,
    "/api/host/events/" + event.id,
  ]) {
    assert.equal(
      (
        await f.request(path, {
          method: "PUT",
          cookie: h.cookie,
          version: event.version,
          data: {
            ...event,
            ui: {
              copy: { When: "Our date" },
              design: { textColor: "#223344" },
            },
          },
        })
      ).status,
      403,
    );
  }
  assert.equal(
    (
      await f.request("/api/host/household", {
        method: "PUT",
        cookie: h.cookie,
        version: 1,
        data: {
          name: "Alpha",
          design: {},
          ui: { layouts: { event: defaults.layouts.event } },
        },
      })
    ).status,
    403,
  );
  for (const method of ["GET", "PUT"]) {
    assert.equal(
      (
        await f.request("/api/admin/interface/event/" + event.id, {
          method,
          cookie: f.admin,
          version: event.version,
          data:
            method === "PUT"
              ? { ui: { design: { titleColor: "#ffffff" } } }
              : undefined,
        })
      ).status,
      403,
    );
  }
  assert.equal(
    (
      await f.request("/api/host/interface/event/" + event.id, {
        method: "PUT",
        cookie: h.cookie,
        version: event.version,
        data: {
          ui: {
            design: {
              textColor: "#223344",
              borderColor: "#abcdef",
              toolbarColor: "#123456",
              eyebrowColor: "#654321",
              notesColor: "#222222",
            },
          },
        },
      })
    ).status,
    200,
  );
  const formatted = effectiveUI(
    f.store,
    f.store.household(h.household.id),
    f.store.get("event", event.id, h.household.id),
  );
  assert.equal(formatted.copy.When, "Gathering date");
  assert.equal(formatted.design.borderColor, "#abcdef");
  assert.equal(formatted.design.textColor, "#223344");
  assert.notEqual(
    effectiveUI(f.store, f.store.household(h.household.id)).design.borderColor,
    "#abcdef",
  );
  const newHost = await f.host("Beta");
  assert.equal(
    effectiveUI(f.store, f.store.household(newHost.household.id)).design
      .descriptionFont,
    "Georgia",
  );
  const prior = f.store.household(h.household.id);
  assert.equal(
    (
      await f.request("/api/admin/defaults", {
        method: "PUT",
        cookie: f.admin,
        version: 1,
        data: {
          ...defaults,
          design: { ...defaults.design, textColor: "#999999" },
          copy: { When: "New shared wording" },
        },
      })
    ).status,
    200,
  );
  assert.equal(
    effectiveUI(f.store, f.store.household(h.household.id)).design.textColor,
    prior.design.textColor,
  );
  assert.equal(
    effectiveUI(
      f.store,
      f.store.household(h.household.id),
      f.store.get("event", event.id, h.household.id),
    ).design.textColor,
    "#223344",
  );
  assert.equal(
    effectiveUI(f.store, f.store.household(h.household.id)).copy.When,
    "New shared wording",
  );
  assert.equal(
    (
      await f.request("/api/admin/defaults", {
        method: "PUT",
        cookie: f.admin,
        version: 2,
        data: { ...defaults, layouts: { event: ["actions", "actions"] } },
      })
    ).status,
    400,
  );
});

test("private notes, consent/phones and external upload links stay in their authorized scopes", async (t) => {
  const f = await fixture(t),
    h = await f.host("Alpha"),
    other = await f.host("Beta");
  const g = await f.guest(h, "Casey", {
    phone: "+1 (555) 123-4567",
    smsConsent: true,
  });
  assert.equal(g.phone, "+15551234567");
  assert.equal(g.smsConsent, true);
  let e = await f.event(h, [g], {
    notes: "Private event plans",
    uploadURL: "https://example.test/upload",
    viewURL: "https://example.test/gallery",
  });
  assert.equal(
    (
      await f.request("/api/host/household", {
        method: "PUT",
        cookie: h.cookie,
        version: h.household.version,
        data: { ...h.household, notes: "Private household plans" },
      })
    ).status,
    200,
  );
  const guestCookie = await f.guestLogin(h, g),
    view = (await f.request("/api/guest", { cookie: guestCookie })).body;
  assert.equal(view.events[0].uploadURL, "https://example.test/upload");
  assert.equal(view.events[0].viewURL, "https://example.test/gallery");
  assert.equal(
    (
      await f.request("/api/host/events/" + e.id, {
        method: "PUT",
        cookie: h.cookie,
        version: e.version,
        data: { ...e, viewURL: "javascript:alert(1)" },
      })
    ).status,
    400,
  );
  assert.doesNotMatch(
    JSON.stringify({ ...view, personal: undefined }),
    /Private event plans|Private household plans|15551234567|smsConsent/,
  );
  assert.equal(
    (await f.request("/api/host", { cookie: other.cookie })).body.events.length,
    0,
  );
  assert.equal(
    (
      await f.request("/api/host/events/" + e.id, {
        method: "PUT",
        cookie: h.cookie,
        version: e.version,
        data: { ...e, uploadURL: "javascript:alert(1)" },
      })
    ).status,
    400,
  );
  e = (
    await f.request("/api/host/events/" + e.id, {
      method: "PUT",
      cookie: h.cookie,
      version: e.version,
      data: { ...e, uploadURL: "" },
    })
  ).body;
  assert.equal(e.uploadURL, "");
  assert.equal(e.viewURL, "https://example.test/gallery");
  const preview = (
    await f.request("/api/admin/preview", {
      method: "POST",
      cookie: f.admin,
      data: { household: h.household.id, event: e.id },
    })
  ).body;
  assert.equal(preview.preview, true);
  assert.doesNotMatch(
    JSON.stringify(preview),
    /Private event plans|Private household plans/,
  );
  assert.equal(f.store.list("response", h.household.id).length, 0);
  assert.equal(
    (
      await f.request("/api/admin/preview", {
        method: "POST",
        cookie: h.cookie,
        data: { household: other.household.id },
      })
    ).status,
    403,
  );
});

test("template galleries separate large artwork and enforce ownership on image requests", async (t) => {
  const f = await fixture(t);
  const a = await f.host("GalleryAlpha");
  const b = await f.host("GalleryBeta");
  const bytes = Buffer.alloc(300_000, 0x80);
  const background = "data:image/png;base64," + bytes.toString("base64");
  for (const [source, path, author, reader] of [
    ["/api/admin/templates", "/api/host/shared-templates", f.admin, b.cookie],
    [
      "/api/host/private-templates",
      "/api/host/private-templates",
      a.cookie,
      a.cookie,
    ],
  ]) {
    const record = await f.request(source, {
      method: "POST",
      cookie: author,
      data: { ...newCard("Artwork"), background },
    });
    assert.equal(record.status, 201);
    const response = await f.request(path + "?view=gallery", {
      cookie: reader,
    });
    assert.equal(response.status, 200);
    const [preview] = response.body;
    assert.match(preview.background, /^\/api\/display-media\/card-library\//);
    assert.ok(JSON.stringify(response.body).length < 10_000);
    const imageURL = f.baseURL + preview.background;
    const artwork = await fetch(imageURL, {
      headers: { Origin: origin, Cookie: reader },
    });
    assert.equal(artwork.status, 200);
    assert.equal(artwork.headers.get("cache-control"), "private, no-cache");
    assert.deepEqual(Buffer.from(await artwork.arrayBuffer()), bytes);
    const revalidated = await fetch(imageURL, {
      headers: {
        Origin: origin,
        Cookie: reader,
        "If-None-Match": artwork.headers.get("etag"),
      },
    });
    assert.equal(revalidated.status, 304);
    const anonymous = await fetch(imageURL, { headers: { Origin: origin } });
    assert.equal(anonymous.status, 401);
    if (author === a.cookie) {
      const foreign = await fetch(imageURL, {
        headers: { Origin: origin, Cookie: b.cookie },
      });
      assert.equal(foreign.status, 404);
    }
    assert.equal(
      (await f.request(preview.libraryPath, { cookie: reader })).body
        .background,
      background,
    );
  }
});
test("hosts can publish a pair without including their event or recipient data", async (t) => {
  const f = await fixture(t);
  const owner = await f.host("Author");
  const viewer = await f.host("Consumer");
  const base = "/api/host/private-templates";
  const art = "data:image/png;base64," + Buffer.alloc(9000).toString("base64");
  const card = newCard("Invitation pair");
  card.elements.push({
    ...card.elements[0],
    id: "art",
    field: "image",
    image: art,
  });
  card.rsvpCard = newCard("Enclosure");
  const saved = await f.request(base, {
    method: "POST",
    cookie: owner.cookie,
    data: {
      ...card,
      shared: true,
      context: { household: { name: "Private" } },
      event: "private-event",
    },
  });
  assert.equal(saved.status, 201);
  const path = "/api/host/shared-templates/" + saved.body.id;
  const full = await f.request(path, { cookie: viewer.cookie });
  assert.equal(full.status, 200);
  assert.equal(full.body.rsvpCard.name, "Enclosure");
  assert.equal(full.body.context, undefined);
  assert.equal(full.body.event, undefined);
  assert.equal(
    (await f.request(base + "/" + saved.body.id, { cookie: viewer.cookie }))
      .status,
    404,
  );
  const gallery = await f.request("/api/host/shared-templates?view=gallery", {
    cookie: viewer.cookie,
  });
  const thumbnail = gallery.body.find(
    (template) => template.id === saved.body.id,
  );
  assert.match(
    thumbnail.elements.at(-1).image,
    /^\/api\/display-media\/card-library\//,
  );
  assert.equal(thumbnail.rsvpCard, undefined);
  assert.equal(thumbnail.hasRSVPCard, true);
  const removed = await f.request(base + "/" + saved.body.id, {
    method: "PUT",
    version: saved.body.version,
    cookie: owner.cookie,
    data: { shared: false },
  });
  assert.equal(removed.status, 200);
  assert.equal(removed.body.rsvpCard.name, "Enclosure");
  assert.equal((await f.request(path, { cookie: viewer.cookie })).status, 404);
  assert.equal(
    (
      await fetch(f.baseURL + thumbnail.elements.at(-1).image, {
        headers: { Origin: origin, Cookie: viewer.cookie },
      })
    ).status,
    404,
  );
});
test("shared card editor data is tenant scoped, dynamic fields are escaped, source updates never overwrite saved cards", async (t) => {
  const f = await fixture(t),
    h = await f.host("Alpha"),
    b = await f.host("Beta"),
    g = await f.guest(h, "Casey"),
    e = await f.event(h, [g]);
  const original = newCard("Invitation");
  original.elements[0].field = "recipient.name";
  original.elements[0].fallback = "Dear friend";
  const template = (
    await f.request("/api/admin/templates", {
      method: "POST",
      cookie: f.admin,
      data: original,
    })
  ).body;
  const saved = (
    await f.request("/api/host/cards", {
      method: "POST",
      cookie: h.cookie,
      data: {
        ...template,
        event: e.id,
        recipient: g.id,
        sourceTemplate: template.id,
      },
    })
  ).body;
  assert.equal(saved.context.recipient.name, "Casey Example");
  assert.equal(saved.elements[0].font, "Georgia");
  assert.equal(
    (await f.request("/api/host/cards/" + saved.id, { cookie: b.cookie }))
      .status,
    404,
  );
  assert.equal(
    (
      await f.request("/api/host/cards", {
        method: "POST",
        cookie: h.cookie,
        data: { ...original, event: "unowned-id" },
      })
    ).status,
    404,
  );
  await f.request("/api/admin/templates/" + template.id, {
    method: "PUT",
    cookie: f.admin,
    version: template.version,
    data: {
      ...original,
      name: "New source",
      elements: [{ ...original.elements[0], color: "#ff0000" }],
    },
  });
  const unchanged = (
    await f.request("/api/host/cards/" + saved.id, { cookie: h.cookie })
  ).body;
  assert.equal(unchanged.name, "Invitation");
  assert.notEqual(unchanged.elements[0].color, "#ff0000");
  const privateTemplate = (
    await f.request("/api/host/private-templates", {
      method: "POST",
      cookie: h.cookie,
      data: original,
    })
  ).body;
  assert.equal(privateTemplate.name, "Invitation");
  assert.equal(
    (await f.request("/api/host/private-templates", { cookie: b.cookie })).body
      .length,
    0,
  );
  const svg = renderCard(
    original,
    { recipient: { name: "<script>alert(1)</script>" } },
    "data:image/svg+xml;base64,PHN2Zy8+",
  );
  assert.match(svg, /&lt;script&gt;/);
  assert.doesNotMatch(svg, /<script>/);
  assert.match(
    renderCard(original, {}, "data:image/svg+xml;base64,PHN2Zy8+"),
    /Dear friend/,
  );
  assert.match(svg, /data:image\/svg\+xml/);
  assert.doesNotMatch(
    renderCard(
      { ...original, includeQR: false },
      {},
      "data:image/svg+xml;base64,PHN2Zy8+",
    ),
    /data:image\/svg\+xml/,
  );
});

test("retired text reminder scheduling rejects new schedules and retains existing event history", async (t) => {
  const f = await fixture(t),
    h = await f.host("Alpha"),
    event = await f.event(h, []);
  const before = f.store.get("event", event.id, h.household.id);
  const response = await f.request(`/api/host/events/${event.id}/reminders`, {
    method: "PUT",
    cookie: h.cookie,
    data: { reminders: [] },
    version: event.version,
  });
  assert.equal(response.status, 410);
  assert.deepEqual(f.store.get("event", event.id, h.household.id), before);
  let calls = 0;
  await runReminders(
    f.store,
    { SMS_ENABLED: "true" },
    {
      fetcher: async () => {
        calls++;
        throw Error("Unexpected message");
      },
    },
  );
  assert.equal(calls, 0);
});
test("stale deletion confirmations cannot disable a household with newly changed data", async (t) => {
  const f = await fixture(t),
    h = await f.host("Alpha"),
    user = f.store.one("SELECT id FROM users WHERE email='alpha@example.test'");
  const path = "/api/admin/hosts/" + user.id + "/deletion",
    summary = (await f.request(path, { cookie: f.admin })).body;
  await f.guest(h);
  assert.equal(
    (
      await f.request(path, {
        method: "POST",
        cookie: f.admin,
        data: {
          confirmEmail: "alpha@example.test",
          confirmDomain: summary.domain,
          householdVersion: h.household.version,
          confirmRevision: summary.revision,
        },
      })
    ).status,
    409,
  );
  assert.equal(
    f.store.one("SELECT household FROM household_deletions"),
    undefined,
  );
  assert.equal(
    (await f.request("/api/host", { cookie: h.cookie })).status,
    200,
  );
});

test("edited copy stays text and never affects protocol values or user content", async () => {
  const { configureCopy, C, H, ui } = await import("../public/ui-runtime.js");
  configureCopy({
    copy: { When: "<img src=x onerror=alert(1)>", POST: "wrong-method" },
  });
  assert.equal(String(C("When")), "<img src=x onerror=alert(1)>");
  assert.match(ui`<p>${C("When")}</p>`, /&lt;img/);
  assert.doesNotMatch(ui`<p>${C("When")}</p>`, /<img/);
  assert.match(H("When"), /&lt;img/);
  assert.equal(String(C(C("When"))), String(C("When")));
  configureCopy({ copy: {} });
});

test("account cleanup pauses and checks every custom-domain inventory page before deleting receipts", async (t) => {
  const f = await fixture(t),
    h = await f.host("Alpha"),
    user = f.store.one("SELECT id FROM users WHERE email='alpha@example.test'");
  const path = `/api/admin/hosts/${user.id}/deletion`,
    summary = (await f.request(path, { cookie: f.admin })).body;
  f.store.routingReceipt("alpha", {
    dns_id: "owned-dns",
    route_id: "owned-route",
  });
  assert.equal(
    (
      await f.request(path, {
        method: "POST",
        cookie: f.admin,
        data: {
          confirmEmail: summary.email,
          confirmDomain: summary.domain,
          householdVersion: summary.householdVersion,
          confirmRevision: summary.revision,
        },
      })
    ).status,
    202,
  );
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, method: init.method });
    const page = new URL(url).searchParams.get("page");
    assert.ok(
      url.includes("/workers/domains"),
      "must discover conflict before looking up or deleting resources",
    );
    return Response.json({
      success: true,
      result: page === "2" ? [{ hostname: "alpha.ilymmd.com" }] : [],
      result_info: { total_pages: 2 },
    });
  };
  await runAccountCleanup(
    f.store,
    { ACCOUNT_CLEANUP_ENABLED: "false" },
    { fetcher, now: () => 1000 },
  );
  assert.equal(calls.length, 0);
  await runAccountCleanup(
    f.store,
    { HOUSEHOLD_DNS_TOKEN: "synthetic" },
    { fetcher, now: () => 1000 },
  );
  assert.equal(calls.length, 2);
  assert.ok(calls.every((c) => c.method === "GET"));
  assert.equal(
    f.store.one("SELECT error FROM household_deletions").error,
    "cleanup_ownership_conflict",
  );
  assert.ok(f.store.household(h.household.id));
});

test("only a valid signed provider webhook can record an opt-out without a browser Origin", async (t) => {
  const token = "synthetic-provider-secret",
    f = await fixture(t, { TWILIO_AUTH_TOKEN: token });
  const path = "/api/messaging/twilio",
    params = new URLSearchParams({ From: "+15551234567", Body: "STOP" });
  const post = (signature) =>
    fetch(f.baseURL + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Twilio-Signature": signature,
      },
      body: params,
    });
  assert.equal((await post("forged")).status, 403);
  assert.equal(f.store.one("SELECT phone FROM sms_optouts"), undefined);
  const signature = createHmac("sha1", token)
    .update(
      origin +
        path +
        [...params.keys()]
          .sort()
          .map((k) => k + params.get(k))
          .join(""),
    )
    .digest("base64");
  const response = await post(signature);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "<Response/>");
  assert.equal(
    f.store.one("SELECT phone FROM sms_optouts").phone,
    "+15551234567",
  );
});

test("legacy scoped wording/layout can round-trip unchanged without blocking private notes", async (t) => {
  const f = await fixture(t),
    h = await f.host("Legacy");
  const current = f.store.household(h.household.id);
  const legacy = f.store.put(
    "household",
    current.id,
    current.id,
    {
      ...current,
      ui: {
        copy: { When: "Old scoped wording" },
        layouts: {
          eventButtons: [
            "edit-event",
            "invitation",
            "delete-event",
            "rsvp",
            "uploads",
          ],
        },
        design: {},
      },
    },
    current.version,
  );
  const result = await f.request("/api/host/household", {
    method: "PUT",
    cookie: h.cookie,
    version: legacy.version,
    data: { ...legacy, notes: "Still private" },
  });
  assert.equal(result.status, 200);
  assert.equal(f.store.household(current.id).notes, "Still private");
  assert.deepEqual(f.store.household(current.id).ui, legacy.ui);
  assert.equal(
    effectiveUI(f.store, f.store.household(current.id)).copy.When,
    undefined,
  );
  assert.equal(
    (
      await f.request("/api/host/household", {
        method: "PUT",
        cookie: h.cookie,
        version: result.body.version,
        data: {
          ...result.body,
          ui: { copy: { When: "Changed scoped wording" } },
        },
      })
    ).status,
    403,
  );
});

test("card snapping aligns item bounds with center and edges for every text alignment", () => {
  for (const align of ["left", "center", "right"]) {
    const offset = align === "center" ? 60 : align === "right" ? 120 : 0;
    const item = {
      field: "text",
      align,
      x: 242 + offset,
      y: 354,
      width: 120,
      height: 100,
    };
    const guides = snapCardElement(item, { width: 600, height: 800 });
    assert.equal(cardBounds(item).left, 240);
    assert.equal(item.y, 350);
    assert.deepEqual(guides, { x: 300, y: 400 });
    item.x = 5 + offset;
    item.y = 695;
    snapCardElement(item, { width: 600, height: 800 });
    assert.equal(cardBounds(item).left, 0);
    assert.equal(item.y, 700);
    item.x = 477 + offset;
    item.y = 4;
    snapCardElement(item, { width: 600, height: 800 });
    assert.equal(cardBounds(item).left, 480);
    assert.equal(item.y, 0);
  }
});

test("QR color and transparency persist through templates/cards without changing the QR destination or legacy defaults", async (t) => {
  const f = await fixture(t),
    host = await f.host("Alpha"),
    other = await f.host("Beta");
  const design = newCard("Colored QR");
  const qr = design.elements.find((e) => e.field === "qr");
  qr.qrColor = "#1a5b7c";
  qr.qrTransparent = true;
  const template = await f.request("/api/admin/templates", {
    method: "POST",
    cookie: f.admin,
    data: design,
  });
  assert.equal(template.status, 201);
  assert.equal(
    template.body.elements.find((e) => e.field === "qr").qrTransparent,
    true,
  );
  const card = await f.request("/api/host/cards", {
    method: "POST",
    cookie: host.cookie,
    data: { ...template.body, sourceTemplate: template.body.id },
  });
  assert.equal(card.status, 201);
  assert.equal(
    card.body.elements.find((e) => e.field === "qr").qrColor,
    "#1a5b7c",
  );
  assert.equal(
    (
      await f.request("/api/host/cards/" + card.body.id, {
        cookie: other.cookie,
      })
    ).status,
    404,
  );
  const source = "data:image/svg+xml;base64,PHN2Zy8+";
  const svg = renderCard(card.body, {}, source);
  assert.match(svg, /data-qr-modules[^>]*fill="#1a5b7c"/);
  assert.ok(svg.includes(source));
  assert.doesNotMatch(svg, /data-qr-background/);
  const legacy = newCard();
  legacy.elements.find((e) => e.field === "qr").color = "#ffffff";
  assert.equal(
    cardInput(legacy).elements.find((e) => e.field === "qr").qrTransparent,
    false,
  );
  assert.equal(
    cardInput(legacy).elements.find((e) => e.field === "qr").qrColor,
    "#000000",
  );
  assert.match(renderCard(legacy, {}, source), /data-qr-background/);
  qr.qrTransparent = "false";
  assert.throws(() => cardInput(design), /formatting/);
});

test("registration defaults to an administrator icon request and accepts an optional validated upload", async (t) => {
  const f = await fixture(t);
  const requested = await f.host("IconRequest");
  assert.equal(requested.household.logoRequested, true);
  assert.equal(requested.household.logo, "");
  const adminHosts = (await f.request("/api/admin", { cookie: f.admin })).body
    .hosts;
  assert.equal(
    adminHosts.find((h) => h.household === requested.household.id)
      .logoRequested,
    true,
  );
  await f.request("/api/admin/approvals", {
    method: "POST",
    cookie: f.admin,
    data: { email: "iconupload@example.test" },
  });
  const register = (extra) =>
    f.request("/api/register", {
      method: "POST",
      data: {
        email: "iconupload@example.test",
        password,
        name: "IconUpload",
        ...extra,
      },
    });
  assert.equal((await register({ logoChoice: "invalid" })).status, 400);
  assert.equal((await register({ logoChoice: "upload" })).status, 400);
  assert.equal(
    (
      await register({
        logoChoice: "upload",
        logo: "https://example.test/icon.png",
      })
    ).status,
    400,
  );
  const logo = "data:image/png;base64,aWNvbg==";
  const upload = await register({ logoChoice: "upload", logo });
  assert.equal(upload.status, 201);
  const household = (await f.request("/api/host", { cookie: upload.cookie }))
    .body.household;
  assert.equal(household.logo, logo);
  assert.equal(household.logoRequested, false);
  assert.equal(f.store.household(requested.household.id).logoRequested, true);
});

test("editing saved card formatting preserves source snapshots and explicit source changes replace only that source", async (t) => {
  const f = await fixture(t),
    h = await f.host("CardSnapshots"),
    g = await f.guest(h, "Casey"),
    e = await f.event(h, [g]);
  const saved = (
    await f.request("/api/host/cards", {
      method: "POST",
      cookie: h.cookie,
      data: { ...newCard("Snapshot"), event: e.id, recipient: g.id },
    })
  ).body;
  await f.request(`/api/host/events/${e.id}`, {
    method: "PUT",
    cookie: h.cookie,
    version: e.version,
    data: { ...e, title: "Changed source" },
  });
  await f.request(`/api/host/guests/${g.id}`, {
    method: "PUT",
    cookie: h.cookie,
    version: g.version,
    data: { ...g, first: "Changed" },
  });
  const edited = await f.request(`/api/host/cards/${saved.id}`, {
    method: "PUT",
    cookie: h.cookie,
    version: saved.version,
    data: {
      ...saved,
      name: "Formatting edit",
      context: { event: { title: "forged" } },
      elements: saved.elements.map((el) => ({ ...el, color: "#123456" })),
    },
  });
  assert.equal(edited.status, 200);
  assert.deepEqual(edited.body.context, saved.context);
  const other = await f.event(h, [g], { title: "Chosen replacement" });
  const repopulated = await f.request(`/api/host/cards/${saved.id}`, {
    method: "PUT",
    cookie: h.cookie,
    version: edited.body.version,
    data: { ...edited.body, event: other.id },
  });
  assert.equal(repopulated.status, 200);
  assert.equal(repopulated.body.context.event.title, "Chosen replacement");
  assert.deepEqual(repopulated.body.context.recipient, saved.context.recipient);
  const cleared = await f.request(`/api/host/cards/${saved.id}`, {
    method: "PUT",
    cookie: h.cookie,
    version: repopulated.body.version,
    data: { ...repopulated.body, event: "", recipient: "" },
  });
  assert.equal(cleared.status, 200);
  assert.deepEqual(cleared.body.context.event, {});
  assert.deepEqual(cleared.body.context.recipient, {});
});
