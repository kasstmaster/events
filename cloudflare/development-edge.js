// The shared-zone deployment authenticates its canonical edge before entering
// the same Worker and SQLite adapter used by the direct production origin.
import worker from "./worker.js";
import { GATHER_ORIGIN } from "../server/gather-flags.js";
import { verifyRequest, unavailable } from "./gateway-protocol.js";

export { EventsDatabase } from "./worker.js";

export default {
  scheduled: worker.scheduled,
  async fetch(request, env) {
    const hostname = request.headers.get("x-events-hostname");
    if (!hostname) return unavailable(403);
    // The existing adapter verifies household requests itself.
    if (hostname !== new URL(GATHER_ORIGIN).hostname)
      return worker.fetch(request, env);
    try {
      if (!(await verifyRequest(request, env))) return unavailable(403);

      const headers = new Headers(request.headers);
      headers.delete("x-events-verified-hostname");
      headers.set("x-events-verified-universal", GATHER_ORIGIN);
      const database = env.EVENTS_DATABASE.get(
        env.EVENTS_DATABASE.idFromName("events-platform-v1"),
      );
      return database.fetch(new Request(request, { headers }));
    } catch {
      return unavailable(403);
    }
  },
};
