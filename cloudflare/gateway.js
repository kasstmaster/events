import { deployment } from "../server/deployment-settings.js";
import { universalRoutingEnabled } from "../server/gather-flags.js";
import { configuredHosts, hostnameLabel } from "../server/household-domains.js";
import {
  displayMediaRequest,
  forwardRequest,
  unavailable,
} from "./gateway-protocol.js";

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      let forwardingEnv = env;
      if (
        !(
          universalRoutingEnabled(env) &&
          url.hostname === new URL(deployment.gatherOrigin).hostname
        ) &&
        !configuredHosts(env.HOUSEHOLD_HOSTS).has(url.hostname) &&
        env.HOUSEHOLD_ROUTING_ENABLED === "true"
      ) {
        if (
          url.protocol !== "https:" ||
          url.port ||
          !hostnameLabel(url.hostname)
        )
          return unavailable();
        // Ask the authoritative database using a signed, fixed-origin status read.
        // No cache: retirement/disable takes effect without a stale routing registry.
        forwardingEnv = { ...env, HOUSEHOLD_HOSTS: url.hostname };
        const statusHeaders = new Headers();
        if (request.headers.has("x-events-routing-probe"))
          statusHeaders.set(
            "x-events-routing-probe",
            request.headers.get("x-events-routing-probe"),
          );
        const statusRequest = await forwardRequest(
          new Request(`https://${url.hostname}/api/routing/status`, {
            headers: statusHeaders,
          }),
          forwardingEnv,
        );
        const status = await fetch(statusRequest, { redirect: "manual" });
        if (!status.ok) return unavailable();
        const result = await status.json();
        if (result.allowed !== true || result.hostname !== url.hostname)
          return unavailable();
      }
      const forwarded = await forwardRequest(request, forwardingEnv);
      if (!forwarded) return unavailable();
      const response = await fetch(forwarded, { redirect: "manual" });
      // Permit only the canonical sign-in return. Never follow redirects or
      // allow an upstream response to replace a household URL.
      const cacheableMedia =
        displayMediaRequest(request) &&
        response.headers.get("Cache-Control") === "private, no-cache" &&
        /^"[A-Za-z0-9_-]{43}"$/.test(response.headers.get("ETag") || "");
      const revalidated =
        cacheableMedia &&
        response.status === 304 &&
        response.headers.get("ETag") === forwarded.headers.get("If-None-Match");
      const canonicalCallback =
        url.origin === deployment.gatherOrigin &&
        url.pathname === "/api/host-auth/google/callback" &&
        response.status === 303 &&
        /^\/signin#host=(?:complete|google-failed)$/.test(
          response.headers.get("Location") || "",
        );
      if (
        response.status >= 300 &&
        response.status < 400 &&
        !revalidated &&
        !canonicalCallback
      )
        return unavailable(502);
      const headers = new Headers(response.headers);
      if (
        !revalidated &&
        !(
          cacheableMedia &&
          response.status === 200 &&
          /^image\/(png|jpeg|webp)$/.test(headers.get("Content-Type") || "")
        )
      )
        headers.set("Cache-Control", "no-store");
      headers.delete("Access-Control-Allow-Origin");
      // Refuse Domain and insecure cookies; canonical sign-in has its own bindings.
      for (const cookie of response.headers.getSetCookie()) {
        if (
          ![
            /^__Host-events_session=/,
            /^__Host-gather_login=/,
            /^__Host-gather_transfer=/,
            /^__Host-gather_child_[a-f0-9]{16}=/,
            ...(url.origin === deployment.gatherOrigin
              ? [/^__Host-gather_host_(?:oauth|signup|recovery)=/]
              : []),
          ].some((pattern) => pattern.test(cookie)) ||
          /;\s*domain=/i.test(cookie) ||
          !/;\s*secure(?:;|$)/i.test(cookie) ||
          !/;\s*path=\/(?:;|$)/i.test(cookie)
        )
          return unavailable(502);
      }
      return new Response(response.body, { status: response.status, headers });
    } catch {
      return unavailable(502);
    }
  },
};
