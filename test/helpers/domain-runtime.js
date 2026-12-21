// Entire topology is synthetic and isolated. No network calls or real credentials.
import { Miniflare, Log, LogLevel, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parse } from "jsonc-parser";
import { developmentConfigs } from "../../scripts/development-config.mjs";
export const canonical = "https://events.synthetic.workers.dev";
export const alphaOrigin = "https://theraudmans.ilymmd.com";
export const betaOrigin = "https://thedubois.ilymmd.com";
export const password = "Synthetic-domain-password-2026";
export const secret = "synthetic-gateway-key-not-a-real-secret-0123456789";
export async function domainRuntime({
  automatic = false,
  cloudflareFetch,
  development = false,
  hostOnly = false,
} = {}) {
  const dev = development
    ? await developmentConfigs({
        DEV_WORKER_ACCOUNT_ID: "a".repeat(32),
        DEV_WORKERS_SUBDOMAIN: "gather-test",
      })
    : null;
  const upstream = dev?.worker.vars.EVENTS_ORIGIN ?? canonical;
  const central = dev?.worker.vars.APP_ORIGIN ?? canonical;
  const appConfig = parse(await readFile("wrangler.jsonc", "utf8"));
  const gatewayConfig = parse(await readFile("wrangler.gateway.jsonc", "utf8"));
  const bundle = async (entry) =>
    (
      await build({
        entryPoints: [entry],
        bundle: true,
        define: dev?.worker.define,
        write: false,
        format: "esm",
        platform: "browser",
        target: "es2022",
        external: ["cloudflare:workers", "node:*"],
        logLevel: "silent",
      })
    ).outputFiles[0].text;
  const bindings = {
    APP_ORIGIN: canonical,
    EVENTS_ORIGIN: canonical,
    HOUSEHOLD_HOSTS:
      "theraudmans.ilymmd.com,thedubois.ilymmd.com,unknown.ilymmd.com",
    EVENTS_GATEWAY_SECRET: secret,
    ADMIN_SETUP_TOKEN: "synthetic-setup-token-0123456789-abcdefgh",
    ...dev?.worker.vars,
    ...(hostOnly
      ? {
          HOST_GOOGLE_CLIENT_ID: "synthetic.apps.googleusercontent.com",
          HOST_GOOGLE_CLIENT_SECRET: "synthetic-credential",
        }
      : {}),
    ...(development && !hostOnly
      ? {
          HOST_ONLY_MODEL_ENABLED: "false",
          PASSWORDLESS_ENABLED: "true",
          PASSWORDLESS_ACTIVATION_APPROVED: "true",
          GATHER_UNIVERSAL_ENABLED: "true",
        }
      : {}),
  };
  if (automatic) {
    bindings.HOUSEHOLD_ROUTING_ENABLED = "true";
    if (!development)
      bindings.HOUSEHOLD_DNS_TOKEN = "synthetic-management-token";
    bindings.HOUSEHOLD_HOSTS = "";
  }
  const trace = [];
  let app;
  const runtime = new Miniflare(
    convertV4MiniflareOptions({
      log: new Log(LogLevel.ERROR),
      unsafeInspectDurableObjects: true,
      workers: [
        {
          name: "events",
          routes: [new URL(upstream).hostname + "/*"],
          modules: true,
          script: await bundle(dev?.worker.main || appConfig.main),
          compatibilityDate: appConfig.compatibility_date,
          compatibilityFlags: appConfig.compatibility_flags,
          bindings,
          durableObjects: {
            EVENTS_DATABASE: { className: "EventsDatabase", useSQLite: true },
          },
          ...(automatic
            ? {
                outboundService: async (req) => {
                  if (new URL(req.url).hostname === "api.cloudflare.com")
                    return cloudflareFetch(req);
                  if (!new URL(req.url).hostname.endsWith(".ilymmd.com"))
                    throw new Error("Unexpected provisioning destination");
                  const response = await runtime.dispatchFetch(req.url, {
                    method: req.method,
                    headers: req.headers,
                    body: req.body,
                    duplex: "half",
                  });
                  trace.push({
                    path: new URL(req.url).pathname,
                    status: response.status,
                  });
                  return response;
                },
              }
            : {}),
          serviceBindings: {
            ASSETS: async (req) => {
              const file = new URL(req.url).pathname.slice(1);
              if (
                ![
                  "index.html",
                  "style.css",
                  "app.js",
                  "household-address.js",
                  "editor-tools.js",
                  "ui-system.js",
                  "ui-runtime.js",
                  "ui-copy.js",
                  "icons.js",
                  "card-system.js",
                  "reminder-time.js",
                  "family-ui.js",
                  "default-examples.js",
                  "address-picker.js",
                  "address-system.js",
                  "personal-ui.js",
                  "account-controls.js",
                  "auth-bootstrap.js",
                  "host-auth-ui.js",
                  "host-admin-ui.js",
                  "recipient-management-ui.js",
                  "event-pages-ui.js",
                  "wedding-import-ui.js",
                  "passwordless-ui.js",
                  "rsvp-cards-ui.js",
                  "gather-sw.js",
                  "gather-192.png",
                  "gather-512.png",
                  "browse-ui.js",
                  "appearance-editor.js",
                  "event-information.js",
                ].includes(file)
              )
                return new Response("Missing", { status: 404 });
              return new Response(await readFile(resolve("public", file)));
            },
          },
        },
        {
          name: "gateway",
          routes: development
            ? [
                "dev.ilymmd.com/*",
                "thedubois-dev.ilymmd.com/*",
                "theraudmans-dev.ilymmd.com/*",
                "unknown-dev.ilymmd.com/*",
                "gather.ilymmd.com/*",
              ]
            : ["*.ilymmd.com/*"],
          modules: true,
          script: await bundle("cloudflare/gateway.js"),
          compatibilityDate: gatewayConfig.compatibility_date,
          compatibilityFlags: gatewayConfig.compatibility_flags,
          bindings,
          outboundService: async (req) => {
            if (new URL(req.url).origin !== upstream)
              throw new Error("Unexpected outbound request");
            return runtime.dispatchFetch(req.url, {
              method: req.method,
              headers: req.headers,
              body: req.body,
              duplex: "half",
              redirect: "manual",
            });
          },
        },
      ],
    }),
  );
  await runtime.ready;
  app = {
    fetch: (req) =>
      runtime.dispatchFetch(req.url, {
        method: req.method,
        headers: req.headers,
        body: req.body,
        duplex: "half",
      }),
  };
  const gateway = null;
  const dispatch = (url, init = {}) => runtime.dispatchFetch(url, init);
  async function request(
    path,
    {
      origin = central,
      method = "GET",
      data,
      cookie,
      version,
      requestOrigin = origin,
      headers = {},
    } = {},
  ) {
    const response = await dispatch(origin + path, {
      method,
      headers: {
        ...(data ? { "Content-Type": "application/json" } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(version !== undefined ? { "If-Match": String(version) } : {}),
        ...(requestOrigin ? { Origin: requestOrigin } : {}),
        ...headers,
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    return {
      status: response.status,
      headers: response.headers,
      cookie: response.headers.get("set-cookie")?.split(";")[0],
      body: response.headers.get("content-type")?.includes("application/json")
        ? await response.json()
        : await response.text(),
    };
  }
  return { runtime, app, gateway, dispatch, request, bindings, trace };
}
export async function seedDomains(f, { simpleNames = false } = {}) {
  const { request } = f;
  const admin = await request("/api/setup", {
    method: "POST",
    data: {
      token: f.bindings.ADMIN_SETUP_TOKEN,
      email: "admin@example.test",
      password,
      confirmPassword: password,
    },
  });
  if (admin.status !== 201)
    throw new Error(
      `Synthetic setup failed: ${admin.status} ${JSON.stringify(admin.body)}`,
    );
  const hosts = [];
  for (const [i, label, name] of simpleNames
    ? [
        [0, "raudman", "Raudman"],
        [1, "dubois", "Dubois"],
      ]
    : [
        [0, "theraudmans", "theraudmans"],
        [1, "thedubois", "thedubois"],
      ]) {
    const email = `host${i}@example.test`;
    await request("/api/admin/approvals", {
      method: "POST",
      cookie: admin.cookie,
      data: { email },
    });
    const account = await request("/api/register", {
      method: "POST",
      data: { email, password, name, subdomain: label },
    });
    if (account.status !== 201)
      throw new Error(`Synthetic registration failed: ${account.status}`);
    const host = await request("/api/host", { cookie: account.cookie });
    hosts.push({ email, cookie: account.cookie, ...host.body.household });
  }
  return { admin, hosts };
}
