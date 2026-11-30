import { createHash } from "node:crypto";
import { fail } from "./model.js";
import { cancelReminders } from "./reminders.js";
export function deletionSummary(store, userId) {
  const user = store.one(
    "SELECT id,email,household FROM users WHERE id=? AND role='host'",
    userId,
  );
  if (!user) fail(404, "Host account not found.");
  const household = store.household(user.household);
  return {
    revision: createHash("sha256")
      .update(
        JSON.stringify({
          records: store.all(
            "SELECT kind,id,version FROM records WHERE household=? ORDER BY kind,id",
            user.household,
          ),
          members: store.all(
            "SELECT id,role,disabled,version FROM family_members WHERE household=? ORDER BY id",
            user.household,
          ),
          owner:
            store.one(
              "SELECT owner FROM family_owners WHERE household=?",
              user.household,
            )?.owner || user.id,
        }),
      )
      .digest("hex"),
    userId: user.id,
    email: user.email,
    household: user.household,
    name: household?.name || "",
    domain: household?.subdomain ? household.subdomain + ".ilymmd.com" : "",
    aliases: (household?.domainAliases || []).map(
      (label) => label + ".ilymmd.com",
    ),
    familyMemberCount: store.one(
      "SELECT count(*) AS count FROM family_members WHERE household=?",
      user.household,
    ).count,
    counts: Object.fromEntries(
      [
        "guest",
        "address",
        "event",
        "card",
        "private-template",
        "family-record",
        "family-file",
        "family-item",
        "family-occurrence",
      ].map((kind) => [kind, store.list(kind, user.household).length]),
    ),
    scope:
      "Permanently removes this host, their household, contacts, events, responses, notes, cards, family members, household records, private documents, lists, task history and reminders. Shared guest identities and other hosts’ relationships remain. Only verified exclusively owned routing resources are removed. Shared infrastructure and all other households remain. Retired address reservations and global SMS opt-out suppressions are retained for safety.",
  };
}
export function requestDeletion(store, userId, input) {
  return store.transaction(() => {
    const summary = deletionSummary(store, userId);
    if (
      input.confirmEmail !== summary.email ||
      input.confirmDomain !== summary.domain
    )
      fail(400, "Confirm the exact host email and affected domain.");
    const household = store.household(summary.household);
    if (
      input.householdVersion !== household?.version ||
      input.confirmRevision !== summary.revision
    )
      fail(409, "The household changed. Review the deletion summary again.");
    store.run(
      "INSERT OR IGNORE INTO household_deletions(household,user,email,label,phase) VALUES(?,?,?,?, 'pending')",
      summary.household,
      userId,
      summary.email,
      household?.subdomain || "",
    );
    store.run(
      "DELETE FROM session_origins WHERE token IN (SELECT token FROM sessions WHERE household=?)",
      summary.household,
    );
    store.run("DELETE FROM sessions WHERE household=?", summary.household);
    cancelReminders(store, summary.household);
    store.run(
      "UPDATE household_domains SET retired=1 WHERE household=?",
      summary.household,
    );
    store.run(
      "UPDATE household_routing SET phase='deleting',next_attempt=0 WHERE household=?",
      summary.household,
    );
    return { status: "pending", ...summary };
  });
}
export function finalizeDeletion(store, job) {
  store.transaction(() => {
    store.run(
      "DELETE FROM users WHERE id=? AND household=? AND role='host'",
      job.user,
      job.household,
    );
    store.run("DELETE FROM approvals WHERE email=?", job.email);
    for (const template of store.list("private-template", job.household)) {
      if (!template.shared) continue;
      const mirror = store.get("host-shared-template", template.id, "platform");
      if (mirror)
        store.remove(
          "host-shared-template",
          mirror.id,
          "platform",
          mirror.version,
        );
    }
    store.run("DELETE FROM record_chunks WHERE household=?", job.household);
    store.run("DELETE FROM records WHERE household=?", job.household);
    for (const account of store
      .list("person-account", "platform")
      .filter((a) => a.hostUser === job.user))
      store.put(
        "person-account",
        account.id,
        "platform",
        { ...account, hostUser: undefined, hostHousehold: undefined },
        account.version,
      );

    store.run(
      "DELETE FROM guest_identity_links WHERE household=?",
      job.household,
    );
    store.run(
      "DELETE FROM guest_identity_history WHERE household=?",
      job.household,
    );
    store.run(
      "DELETE FROM guest_access_links WHERE household=?",
      job.household,
    );
    store.run("DELETE FROM family_members WHERE household=?", job.household);
    store.run("DELETE FROM family_owners WHERE household=?", job.household);
    for (const request of store
      .list("guest-link-request", "platform")
      .filter((r) => r.household === job.household))
      store.remove(
        "guest-link-request",
        request.id,
        "platform",
        request.version,
      );
    store.run(
      "DELETE FROM reminder_deliveries WHERE household=?",
      job.household,
    );
    store.run("DELETE FROM household_routing WHERE household=?", job.household);
    // Keep retired name reservations and a minimal deletion receipt. Never release an old public address.
    store.run(
      "UPDATE household_deletions SET phase='complete',email='',error=NULL WHERE household=?",
      job.household,
    );
  });
}
