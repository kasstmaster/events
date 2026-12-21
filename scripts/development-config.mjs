import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "jsonc-parser";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const origin = "https://dev.ilymmd.com";
const workerName = "events-development";
const gatewayName = "events-development-gateway";
const domainAccount = "e8cdf5b38fa02d2d1b7f30f2389888b7";

export async function developmentConfigs(env) {
  const { DEV_WORKER_ACCOUNT_ID, DEV_WORKERS_SUBDOMAIN } = env;
  if (
    !/^[a-f0-9]{32}$/.test(DEV_WORKER_ACCOUNT_ID || "") ||
    !/^[a-z0-9-]+$/.test(DEV_WORKERS_SUBDOMAIN || "") ||
    DEV_WORKERS_SUBDOMAIN === "kassandraraudman"
  )
    throw new Error(
      "Configure the isolated development account ID and its workers.dev subdomain.",
    );
  const application = parse(
    await readFile(resolve(root, "wrangler.jsonc"), "utf8"),
  );
  if ([application.account_id, domainAccount].includes(DEV_WORKER_ACCOUNT_ID))
    throw new Error(
      "Development deployment requires an isolated Cloudflare account.",
    );

  const define = {
    GATHER_DEPLOYMENT_SETTINGS: JSON.stringify({
      gatherOrigin: origin,
      householdSuffix: "-dev.ilymmd.com",
      workerName,
      gatewayName,
      staticHouseholdRouting: true,
      releaseBranch: "dev",
      indexable: false,
    }),
  };
  const vars = {
    APP_ORIGIN: origin,
    EVENTS_ORIGIN: `https://${workerName}.${DEV_WORKERS_SUBDOMAIN}.workers.dev`,
    HOST_ONLY_MODEL_ENABLED: "true",
    HOST_ONLY_MODEL_ACTIVATION_APPROVED: "true",
    GATHER_DOMAIN_APPROVED: "true",
    HOUSEHOLD_ROUTING_ENABLED: "true",
    HOUSEHOLD_HOSTS: "",
  };
  const {
    $schema: gatewaySchema,
    routes: gatewayRoutes,
    ...gateway
  } = parse(await readFile(resolve(root, "wrangler.gateway.jsonc"), "utf8"));
  const { $schema: appSchema, ...worker } = application;
  return {
    worker: {
      ...worker,
      // Firebase's server verification and session checks reject redirects.
      // Opt in on the isolated Worker without changing the production config.
      compatibility_flags: [
        ...new Set([...worker.compatibility_flags, "fetch_redirect_error"]),
      ],
      main: resolve(root, "cloudflare/development-edge.js"),
      define,
      name: workerName,
      account_id: DEV_WORKER_ACCOUNT_ID,
      routes: [],
      vars,
      assets: {
        ...worker.assets,
        directory: resolve(root, worker.assets.directory),
      },
    },
    gateway: {
      ...gateway,
      main: resolve(root, gateway.main),
      define,
      name: gatewayName,
      account_id: domainAccount,
      keep_vars: true,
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
