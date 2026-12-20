import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "jsonc-parser";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const origin = "https://dev.ilymmd.com";
const domain = "dev.ilymmd.com";
const workerName = "events-development";
const gatewayName = "events-development-gateway";

export async function developmentConfigs(env, fetcher = fetch) {
  const {
    DEV_WORKER_ACCOUNT_ID,
    DEV_DNS_ACCOUNT_ID,
    DEV_ZONE_ID,
    DEV_WORKERS_SUBDOMAIN,
  } = env;
  if (
    ![DEV_WORKER_ACCOUNT_ID, DEV_DNS_ACCOUNT_ID, DEV_ZONE_ID].every((id) =>
      /^[a-f0-9]{32}$/.test(id || ""),
    ) ||
    !/^[a-z0-9-]+$/.test(DEV_WORKERS_SUBDOMAIN || "") ||
    !env.DEV_DNS_DEPLOY_TOKEN
  )
    throw new Error(
      "Configure development account IDs, its workers.dev subdomain, and its DNS deployment credential.",
    );
  const productionAccounts = new Set([
    "37d068144865a0b725ee272bc7b2eb71",
    "e8cdf5b38fa02d2d1b7f30f2389888b7",
  ]);
  if (
    productionAccounts.has(DEV_WORKER_ACCOUNT_ID) ||
    productionAccounts.has(DEV_DNS_ACCOUNT_ID)
  )
    throw new Error(
      "Development deployment requires isolated Cloudflare accounts.",
    );
  const response = await fetcher(
    "https://api.cloudflare.com/client/v4/zones/" + DEV_ZONE_ID,
    {
      headers: { Authorization: "Bearer " + env.DEV_DNS_DEPLOY_TOKEN },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!response.ok)
    throw new Error("The development DNS zone is inaccessible.");
  const { success, result: zone } = await response.json();
  if (
    !success ||
    zone?.name !== domain ||
    zone.account?.id !== DEV_DNS_ACCOUNT_ID ||
    zone.status !== "active"
  )
    throw new Error(
      "An active, separately delegated dev.ilymmd.com zone is required.",
    );

  const upstream = `https://${workerName}.${DEV_WORKERS_SUBDOMAIN}.workers.dev`;
  const define = {
    GATHER_DEPLOYMENT_SETTINGS: JSON.stringify({
      gatherOrigin: origin,
      householdDomain: domain,
      workerName,
      gatewayName,
      routingAccount: DEV_DNS_ACCOUNT_ID,
      routingZone: DEV_ZONE_ID,
      releaseBranch: "dev",
      indexable: false,
    }),
  };
  const vars = {
    APP_ORIGIN: origin,
    EVENTS_ORIGIN: upstream,
    HOST_ONLY_MODEL_ENABLED: "true",
    HOST_ONLY_MODEL_ACTIVATION_APPROVED: "true",
    GATHER_DOMAIN_APPROVED: "true",
    HOUSEHOLD_ROUTING_ENABLED: "true",
  };
  const base = async (file) => {
    const { $schema, ...config } = parse(
      await readFile(resolve(root, file), "utf8"),
    );
    return { ...config, main: resolve(root, config.main), define };
  };
  const application = await base("wrangler.jsonc");
  return {
    worker: {
      ...application,
      name: workerName,
      account_id: DEV_WORKER_ACCOUNT_ID,
      routes: [{ pattern: domain, custom_domain: true }],
      vars,
      assets: {
        ...application.assets,
        directory: resolve(root, application.assets.directory),
      },
    },
    gateway: {
      ...(await base("wrangler.gateway.jsonc")),
      name: gatewayName,
      account_id: DEV_DNS_ACCOUNT_ID,
      keep_vars: true,
      routes: [],
      vars,
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const directory = resolve(process.argv[2]);
  const configs = await developmentConfigs(process.env);
  await mkdir(directory, { recursive: true });
  for (const [name, config] of Object.entries(configs))
    await writeFile(
      resolve(directory, name + ".json"),
      JSON.stringify(config, null, 2) + "\n",
    );
}
