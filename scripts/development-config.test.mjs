import test from "node:test";
import assert from "node:assert/strict";
import { developmentConfigs } from "./development-config.mjs";

const env = {
  DEV_WORKER_ACCOUNT_ID: "a".repeat(32),
  DEV_WORKERS_SUBDOMAIN: "gather-test",
};

test("development deploy config writes only to an isolated Worker account", async () => {
  const { worker, gateway } = await developmentConfigs(env);
  assert.equal(worker.name, "events-development");
  assert.equal(worker.account_id, env.DEV_WORKER_ACCOUNT_ID);
  assert.deepEqual(worker.routes, []);
  assert.ok(worker.compatibility_flags.includes("nodejs_compat"));
  assert.ok(
    worker.compatibility_flags.includes("global_fetch_strictly_public"),
  );
  assert.ok(worker.compatibility_flags.includes("fetch_redirect_error"));
  assert.ok(!gateway.compatibility_flags.includes("fetch_redirect_error"));
  assert.deepEqual(worker.durable_objects.bindings, [
    { name: "EVENTS_DATABASE", class_name: "EventsDatabase" },
  ]);
  assert.equal(worker.durable_objects.bindings[0].script_name, undefined);
  assert.equal(
    worker.vars.EVENTS_ORIGIN,
    "https://events-development.gather-test.workers.dev",
  );
  assert.equal(worker.vars.HOST_ONLY_MODEL_ENABLED, "true");
  assert.equal(worker.vars.HOUSEHOLD_HOSTS, "");
  assert.equal(gateway.name, "events-development-gateway");
  assert.notEqual(gateway.account_id, worker.account_id);
  assert.equal(gateway.workers_dev, false);
  assert.equal(gateway.routes, undefined);
  assert.deepEqual(gateway.define, worker.define);
  const settings = JSON.parse(worker.define.GATHER_DEPLOYMENT_SETTINGS);
  assert.equal(settings.indexable, false);
  assert.match(worker.main, /cloudflare\/development-edge\.js$/);
  assert.equal(settings.staticHouseholdRouting, true);
  assert.equal(settings.releaseBranch, "dev");
  assert.equal(settings.householdSuffix, "-dev.ilymmd.com");
  assert.equal(settings.routingZone, undefined);
});

test("development config rejects production accounts and invalid upstreams", async () => {
  for (const account of [
    "37d068144865a0b725ee272bc7b2eb71",
    "e8cdf5b38fa02d2d1b7f30f2389888b7",
  ]) {
    await assert.rejects(
      developmentConfigs({ ...env, DEV_WORKER_ACCOUNT_ID: account }),
      /isolated Cloudflare account/,
    );
  }
  await assert.rejects(
    developmentConfigs({ ...env, DEV_WORKERS_SUBDOMAIN: "kassandraraudman" }),
    /isolated development account/,
  );
});
