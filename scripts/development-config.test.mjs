import test from "node:test";
import assert from "node:assert/strict";
import { developmentConfigs } from "./development-config.mjs";

const env = {
  DEV_WORKER_ACCOUNT_ID: "a".repeat(32),
  DEV_DNS_ACCOUNT_ID: "b".repeat(32),
  DEV_ZONE_ID: "c".repeat(32),
  DEV_WORKERS_SUBDOMAIN: "gather-test",
  DEV_DNS_DEPLOY_TOKEN: "synthetic-development-credential",
};
const zone = {
  name: "dev.ilymmd.com",
  status: "active",
  account: { id: env.DEV_DNS_ACCOUNT_ID },
};

test("development deployment builds separate worker and gateway with only development targets", async () => {
  const { worker, gateway } = await developmentConfigs(
    env,
    async (url, init) => {
      assert.equal(
        url,
        "https://api.cloudflare.com/client/v4/zones/" + env.DEV_ZONE_ID,
      );
      assert.equal(init.redirect, "error");
      return Response.json({ success: true, result: zone });
    },
  );
  assert.equal(worker.name, "events-development");
  assert.equal(worker.account_id, env.DEV_WORKER_ACCOUNT_ID);
  assert.deepEqual(worker.routes, [
    { pattern: "dev.ilymmd.com", custom_domain: true },
  ]);
  assert.deepEqual(worker.durable_objects.bindings, [
    { name: "EVENTS_DATABASE", class_name: "EventsDatabase" },
  ]);
  assert.equal(
    worker.vars.EVENTS_ORIGIN,
    "https://events-development.gather-test.workers.dev",
  );
  assert.equal(worker.vars.HOST_ONLY_MODEL_ENABLED, "true");
  assert.equal(gateway.name, "events-development-gateway");
  assert.equal(gateway.account_id, env.DEV_DNS_ACCOUNT_ID);
  assert.deepEqual(gateway.routes, []);
  assert.deepEqual(gateway.define, worker.define);
  const settings = JSON.parse(worker.define.GATHER_DEPLOYMENT_SETTINGS);
  assert.equal(settings.indexable, false);
  assert.equal(settings.releaseBranch, "dev");
  assert.equal(settings.householdDomain, "dev.ilymmd.com");
  assert.equal(settings.routingZone, env.DEV_ZONE_ID);
  assert.ok(
    !JSON.stringify({ worker, gateway }).includes(env.DEV_DNS_DEPLOY_TOKEN),
  );
});

test("development deployment refuses inaccessible, mismatched, and production zones", async () => {
  await assert.rejects(
    () =>
      developmentConfigs(
        { ...env, DEV_WORKER_ACCOUNT_ID: "37d068144865a0b725ee272bc7b2eb71" },
        async () => {
          throw Error("must not call Cloudflare");
        },
      ),
    /isolated Cloudflare accounts/,
  );
  await assert.rejects(
    () =>
      developmentConfigs(env, async () => new Response(null, { status: 403 })),
    /inaccessible/,
  );
  for (const result of [
    { ...zone, name: "ilymmd.com" },
    { ...zone, account: { id: env.DEV_WORKER_ACCOUNT_ID } },
    { ...zone, status: "pending" },
  ]) {
    await assert.rejects(
      () =>
        developmentConfigs(env, async () =>
          Response.json({ success: true, result }),
        ),
      /separately delegated/,
    );
  }
});
