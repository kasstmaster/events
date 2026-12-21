import { parse } from "jsonc-parser";
import test from "node:test";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { routingDiagnostic } from "../cloudflare/routing-diagnostics.js";

test("runtime verification diagnostics reject private or unrecognized values", () => {
  const output = [];
  const report = (...fields) => output.push(fields);
  routingDiagnostic("context", "shared_response", 404, report);
  assert.deepEqual(output, [
    ["events-routing-check", "context", "shared_response", 404],
  ]);
  for (const value of [
    "private-token-or-household",
    { secret: "private-probe" },
    null,
    404,
  ]) {
    routingDiagnostic(value, "shared_response", 404, report);
    routingDiagnostic("context", value, 404, report);
    routingDiagnostic("context", "shared_response", value, report);
  }
  for (const status of [99, 600, NaN, Infinity, 200.5])
    routingDiagnostic("status", "allowed", status, report);
  assert.equal(output.length, 2); // Only the numeric 404 status above is valid.
  assert.doesNotMatch(JSON.stringify(output), /private|secret|probe/);
});
import { Store } from "../server/node-store.js";
import {
  runProvisioning,
  provisionHousehold,
} from "../cloudflare/household-provisioner.js";
import {
  cloudflareRouting,
  waitForActive,
} from "./helpers/cloudflare-routing.js";
import {
  domainRuntime,
  seedDomains,
  canonical,
  password,
} from "./helpers/domain-runtime.js";

async function fixture() {
  const store = new Store();
  store.run(
    "INSERT INTO approvals VALUES(?,?)",
    "new@example.test",
    "synthetic",
  );
  const account = await store.register({
    email: "new@example.test",
    password,
    name: "Dubois",
  });
  return { store, account, job: store.routingJob("dubois") };
}
const env = {
  HOUSEHOLD_ROUTING_ENABLED: "true",
  HOUSEHOLD_DNS_TOKEN: "synthetic-not-real",
};

test("verification bounds concurrency and drains failed batches before retrying", async () => {
  const { store } = await fixture();
  const api = cloudflareRouting();
  let releaseRoot, rootStarted;
  const started = new Promise((resolve) => {
    rootStarted = resolve;
  });
  const calls = [];
  try {
    const work = runProvisioning(
      store,
      env,
      async (url, init) => {
        if (url.startsWith("https://api.cloudflare.com/"))
          return api.fetcher(url, init);
        calls.push(new URL(url).pathname);
        if (new URL(url).pathname === "/api/routing/probe")
          return new Response("unavailable", { status: 404 });
        rootStarted();
        return new Promise((resolve) => {
          releaseRoot = resolve;
        });
      },
      () => 1000,
    );
    await started;
    await new Promise(setImmediate);
    assert.equal(store.routingJob("dubois").phase, "verifying");
    assert.deepEqual(calls, ["/api/routing/probe", "/"]);
    assert.deepEqual(store.activeRoutingHosts(), []);
    releaseRoot(new Response("/app.js"));
    await work;
    assert.equal(store.routingJob("dubois").phase, "pending");
    assert.equal(
      store.routingJob("dubois").error,
      "verification_probe_http_404",
    );
    assert.equal(
      calls.length,
      2,
      "later batches cannot run after failed proof",
    );
  } finally {
    store.db.close();
  }
});
function network(
  store,
  api,
  { badProof = false, failAssets = false, retire = false } = {},
) {
  return async (input, init) => {
    if (input.startsWith("https://api.cloudflare.com/"))
      return api.fetcher(input, init);
    const url = new URL(input);
    assert.equal(url.hostname, "dubois.ilymmd.com");
    assert.equal(init.redirect, "manual");
    const job = store.routingJob("dubois");
    assert.equal(
      store.activeRoutingHosts().length,
      0,
      "must remain pending during verification",
    );
    assert.equal(init.headers["x-events-routing-probe"], job.probe);
    if (retire)
      store.run("UPDATE household_domains SET retired=1 WHERE label='dubois'");
    if (url.pathname === "/api/routing/probe")
      return Response.json({
        probe: badProof ? "wrong" : job.probe,
        household: job.household,
      });
    if (url.pathname === "/api/public/context")
      return Response.json({ household: { id: job.household } });
    if (failAssets && url.pathname === "/app.js")
      return new Response("missing", { status: 404 });
    return new Response(
      url.pathname === "/"
        ? '<script src="/app.js"></script>'
        : url.pathname === "/app.js"
          ? "/api/host/workspace new-event"
          : url.pathname === "/household-address.js"
            ? "export function suggestLabel"
            : url.pathname.endsWith(".js")
              ? "export"
              : "--background",
    );
  };
}

test("durable provisioning creates exact resources once, verifies, activates and recovers receipts", async () => {
  const { store, job } = await fixture();
  const api = cloudflareRouting();
  try {
    await provisionHousehold(job, { store, env, fetcher: network(store, api) });
    assert.deepEqual(store.activeRoutingHosts(), ["dubois.ilymmd.com"]);
    assert.equal(api.writes.length, 2);
    assert.equal(api.records[0].type, "AAAA");
    assert.equal(api.routes[0].pattern, "dubois.ilymmd.com/*");
    store.routingPhase(job.label, "pending"); // crash/retry after successful API writes
    await provisionHousehold(store.routingJob("dubois"), {
      store,
      env,
      fetcher: network(store, api),
    });
    assert.equal(api.writes.length, 2);
  } finally {
    store.db.close();
  }
});

test("existing DNS, catch-all routes, custom domains and wildcard DNS are never changed", async () => {
  for (const conflict of ["dns", "route", "domain", "wildcard"]) {
    const { store, job } = await fixture();
    const api = cloudflareRouting();
    if (conflict === "dns")
      api.records.push({
        name: "dubois.ilymmd.com",
        type: "A",
        content: "192.0.2.1",
      });
    if (conflict === "route")
      api.routes.push({ pattern: "*.ilymmd.com/*", script: "existing" });
    if (conflict === "domain")
      api.domains.push({ hostname: "dubois.ilymmd.com", service: "existing" });
    if (conflict === "wildcard")
      api.records.push({ name: "*.ilymmd.com", type: "A" });
    try {
      const snapshot = JSON.stringify([api.records, api.routes, api.domains]);
      await runProvisioning(store, env, network(store, api), () => 1000);
      assert.equal(api.writes.length, 0);
      assert.equal(
        JSON.stringify([api.records, api.routes, api.domains]),
        snapshot,
      );
      assert.equal(store.routingJob(job.label).phase, "pending");
      assert.match(store.routingJob(job.label).error, /conflict/);
    } finally {
      store.db.close();
    }
  }
});

test("permission failures, incomplete verification and retirement stay pending with durable bounded retries", async () => {
  for (const scenario of [
    "credentials",
    "permission",
    "proof",
    "assets",
    "retired",
  ]) {
    const { store, job } = await fixture();
    const api = cloudflareRouting();
    if (scenario === "permission") api.fail(403);
    const fetcher = network(store, api, {
      badProof: scenario === "proof",
      failAssets: scenario === "assets",
      retire: scenario === "retired",
    });
    try {
      await runProvisioning(
        store,
        scenario === "credentials"
          ? { HOUSEHOLD_ROUTING_ENABLED: "true" }
          : env,
        fetcher,
        () => 1000,
      );
      const failed = store.routingJob(job.label);
      assert.equal(failed.phase, "pending");
      assert.equal(failed.next_attempt, 31000);
      assert.equal(failed.attempts, 1);
      assert.equal(store.activeRoutingHosts().length, 0);
      assert.doesNotMatch(failed.error, /private|token/);
      const before = api.writes.length;
      await runProvisioning(store, env, fetcher, () => 2000);
      assert.equal(api.writes.length, before);
    } finally {
      store.db.close();
    }
  }
});

test(
  "actual gateway/Worker/DO alarm activates two registered names without allowlist deployment",
  { timeout: 60000 },
  async () => {
    const api = cloudflareRouting();
    const f = await domainRuntime({
      automatic: true,
      cloudflareFetch: api.fetcher,
    });
    try {
      const { hosts } = await seedDomains(f, { simpleNames: true });
      for (const host of hosts) {
        const active = await waitForActive(f, host);
        assert.equal(active.shareUrl, `https://${host.subdomain}.ilymmd.com/`);
        const page = await f.request("/api/public/context", {
          origin: `https://${host.subdomain}.ilymmd.com`,
        });
        assert.equal(page.status, 200);
        assert.equal(page.body.household.id, host.id);
      }
      assert.equal(api.writes.length, 4);
      assert.equal(
        (await f.request("/", { origin: "https://unclaimed.ilymmd.com" }))
          .status,
        404,
      );
      const fake = await f.request("/api/routing/probe", {
        origin: `https://${hosts[0].subdomain}.ilymmd.com`,
        headers: { "x-events-routing-probe": "fake" },
      });
      assert.equal(fake.status, 404);
      assert.equal((await f.request("/api/routing/status")).status, 404);
      const forged = await f.request("/api/session", {
        headers: {
          "x-events-verified-hostname": `${hosts[0].subdomain}.ilymmd.com`,
        },
      });
      assert.equal(forged.body.role, null);
      // Fault injection only into the isolated SQLite fixture: probes may never
      // authorize sessions or mutations before public activation.
      const storage = await f.runtime.unsafeGetDurableObjectStorage(
        "events",
        "EventsDatabase",
        { name: "events-platform-v1" },
      );
      const [job] = await storage.exec(
        "SELECT label,probe FROM household_routing WHERE label=?",
        hosts[0].subdomain,
      );
      await storage.exec(
        "UPDATE household_routing SET phase='verifying' WHERE label=?",
        job.label,
      );
      const origin = `https://${job.label}.ilymmd.com`;
      const headers = { "x-events-routing-probe": job.probe };
      assert.equal((await f.request("/", { origin })).status, 404);
      assert.equal(
        (await f.request("/api/public/context", { origin, headers })).status,
        200,
      );
      assert.equal(
        (await f.request("/api/session", { origin, headers })).status,
        404,
      );
      assert.equal(
        (
          await f.request("/api/login", {
            origin,
            headers,
            method: "POST",
            data: { email: hosts[0].email, password },
          })
        ).status,
        404,
      );
      assert.equal(
        (await f.request("/api/host", { cookie: hosts[0].cookie })).body
          .household.subdomainStatus,
        "pending",
      );
      await storage.exec(
        "UPDATE household_routing SET phase='pending', next_attempt=0 WHERE label=?",
        job.label,
      );
      const namespace = await f.runtime.getDurableObjectNamespace(
        "EVENTS_DATABASE",
        "events",
      );
      await namespace
        .get(namespace.idFromName("events-platform-v1"))
        .wakeRouting();
      await waitForActive(f, hosts[0]);
      assert.equal(api.writes.length, 4);
    } finally {
      await f.runtime.dispose();
    }
  },
);

test("API races and interrupted writes cannot overwrite existing sites or activate without verification", async () => {
  const { store, job } = await fixture();
  const api = cloudflareRouting();
  try {
    const fetcher = async (url, init) => {
      const response = await api.fetcher(url, init);
      if (init.method === "POST" && url.includes("dns_records"))
        api.records.push({
          name: "dubois.ilymmd.com",
          type: "A",
          content: "192.0.2.1",
        });
      return response;
    };
    await runProvisioning(store, env, fetcher, () => 1000);
    assert.equal(api.writes.length, 1);
    assert.equal(api.routes.length, 0);
    assert.equal(api.records[1].content, "192.0.2.1");
    assert.equal(store.routingJob(job.label).error, "dns_conflict");
  } finally {
    store.db.close();
  }
});

test("routing work survives database restart and resumes without duplicate resources", async () => {
  const dir = await mkdtemp(join(tmpdir(), "events-routing-"));
  const api = cloudflareRouting();
  let store = new Store(join(dir, "synthetic.sqlite"));
  try {
    store.run(
      "INSERT INTO approvals VALUES(?,?)",
      "restart@example.test",
      "synthetic",
    );
    await store.register({
      email: "restart@example.test",
      password,
      name: "Dubois",
    });
    await runProvisioning(
      store,
      env,
      network(store, api, { failAssets: true }),
      () => 1000,
    );
    assert.equal(api.writes.length, 2);
    store.db.close();
    store = new Store(join(dir, "synthetic.sqlite"));
    assert.equal(store.routingJob("dubois").phase, "pending");
    await runProvisioning(store, env, network(store, api), () => 32000);
    assert.equal(api.writes.length, 2);
    assert.equal(store.routingJob("dubois").phase, "active");
  } finally {
    store.db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("incomplete paginated inventories and redirects fail closed", async () => {
  for (const redirect of [false, true]) {
    const { store, job } = await fixture();
    let writes = 0;
    try {
      await runProvisioning(
        store,
        env,
        async (url, init) => {
          if (init.method !== "GET") writes++;
          if (redirect)
            return new Response(null, {
              status: 302,
              headers: { Location: "https://untrusted.test" },
            });
          return Response.json({
            success: true,
            result: [],
            result_info: { total_pages: 200 },
          });
        },
        () => 1000,
      );
      assert.equal(writes, 0);
      assert.equal(store.routingJob(job.label).phase, "pending");
      assert.match(
        store.routingJob(job.label).error,
        /inventory_incomplete|cloudflare_unavailable/,
      );
    } finally {
      store.db.close();
    }
  }
});

test("production Worker configs use public fetch semantics for both directions", async () => {
  for (const file of ["wrangler.jsonc", "wrangler.gateway.jsonc"]) {
    const config = parse(await readFile(file, "utf8"));
    assert.ok(
      config.compatibility_flags.includes("global_fetch_strictly_public"),
      `${file}: public verification must reach the routed gateway, not its 100:: placeholder origin`,
    );
    assert.ok(config.compatibility_flags.includes("nodejs_compat"));
  }
});

test("verification failures persist only safe stage/status codes, never private transport details", async () => {
  for (const scenario of [
    "transport",
    "http",
    "cookie",
    "json",
    "null",
    "body",
    "api",
  ]) {
    const { store, job } = await fixture();
    const api = cloudflareRouting();
    const normal = network(store, api);
    try {
      const fetcher = async (url, init) => {
        if (url.startsWith("https://api.cloudflare.com/")) {
          if (scenario === "api")
            throw new Error("synthetic-private-control-plane-detail");
          return normal(url, init);
        }
        if (scenario === "transport")
          throw new Error("synthetic-private-probe-detail");
        if (scenario === "http")
          return new Response("synthetic-private-body", { status: 403 });
        if (scenario === "cookie")
          return new Response("{}", {
            headers: { "set-cookie": "synthetic-private-cookie" },
          });
        if (scenario === "json") return new Response("invalid-json");
        if (scenario === "null") return Response.json(null);
        if (scenario === "body" && url.endsWith("/app.js"))
          return new Response("unexpected");
        return normal(url, init);
      };
      await runProvisioning(store, env, fetcher, () => 1000);
      assert.equal(store.routingJob(job.label).phase, "pending");
      assert.equal(
        store.routingJob(job.label).error,
        {
          transport: "verification_probe_transport_failed",
          http: "verification_probe_http_403",
          cookie: "verification_probe_unexpected_cookie",
          json: "verification_probe_invalid_json",
          null: "verification_probe_mismatch",
          body: "verification_app_mismatch",
          api: "cloudflare_transport_failed",
        }[scenario],
      );
      assert.equal(store.activeRoutingHosts().length, 0);
    } finally {
      store.db.close();
    }
  }
});

test("shared-zone development verifies exact household routes without any Cloudflare API credential", async (t) => {
  const f = await domainRuntime({
    automatic: true,
    development: true,
    cloudflareFetch: () =>
      assert.fail("Development cannot call the Cloudflare API"),
  });
  t.after(() => f.runtime.dispose());
  const { hosts } = await seedDomains(f);
  const origin = "https://thedubois-dev.ilymmd.com";
  await waitForActive(f, hosts[1]);
  const context = await f.request("/api/public/context", { origin });
  assert.equal(context.status, 200);
  assert.equal(context.body.household.id, hosts[1].id);
  assert.match(context.headers.get("x-robots-tag"), /noindex/);
  assert.equal(
    (
      await f.request("/api/public/context", {
        origin: "https://unknown-dev.ilymmd.com",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await f.request("/api/public/context", {
        origin: "https://gather.ilymmd.com",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await f.request("/api/public/context", {
        origin: f.bindings.EVENTS_ORIGIN,
      })
    ).status,
    403,
  );
});

test("development gateway preserves canonical admin sessions and safe OAuth returns", async (t) => {
  const f = await domainRuntime({ development: true, hostOnly: true });
  t.after(() => f.runtime.dispose());
  const config = await f.request("/api/host-auth/config");
  assert.equal(config.status, 200);
  assert.equal(config.body.centralOrigin, "https://dev.ilymmd.com");
  const admin = await f.request("/api/setup", {
    method: "POST",
    data: {
      token: f.bindings.ADMIN_SETUP_TOKEN,
      email: "development@example.test",
      password,
      confirmPassword: password,
    },
  });
  assert.equal(admin.status, 201);
  assert.ok(admin.cookie?.startsWith("__Host-events_session="));
  const startup = await f.request("/api/startup", { cookie: admin.cookie });
  assert.equal(startup.body.session.role, "admin");
  const oauth = await f.request("/api/host-auth/google/start", {
    method: "POST",
    data: { intent: "login" },
  });
  assert.equal(oauth.status, 200);
  assert.ok(oauth.cookie?.startsWith("__Host-gather_host_oauth="));
  assert.equal(
    new URL(oauth.body.url).searchParams.get("redirect_uri"),
    "https://dev.ilymmd.com/api/host-auth/google/callback",
  );
  const callback = await f.dispatch(
    "https://dev.ilymmd.com/api/host-auth/google/callback",
    {
      redirect: "manual",
    },
  );
  assert.equal(callback.status, 303, await callback.text());
  assert.equal(callback.headers.get("location"), "/signin#host=google-failed");
});
