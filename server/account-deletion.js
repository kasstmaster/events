import { householdHostname } from "./household-domains.js";
import { familyOwner } from "./store-access.js";
import { createHash } from "node:crypto";
import { fail } from "./model.js";
import { revokeUserSessions } from "./device-sessions.js";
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
          owner: familyOwner(store, user.household) || user.id,
        }),
      )
      .digest("hex"),
    userId: user.id,
    email: user.email,
    household: user.household,
    name: household?.name || "",
    domain: household?.subdomain ? householdHostname(household.subdomain) : "",
    aliases: (household?.domainAliases || []).map((label) =>
      householdHostname(label),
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
      "INSERT INTO household_deletions(household,user,email,label,phase) VALUES(?,?,?,?, 'pending') ON CONFLICT(household) DO UPDATE SET user=excluded.user,email=excluded.email,label=excluded.label,phase='pending',next_attempt=0 WHERE household_deletions.phase='scheduled'",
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
    const retirement = store.get(
      "administrator-inheritance",
      job.user,
      "platform",
    )?.expired;
    if (retirement) {
      const users = new Set(
        store
          .all("SELECT id,email FROM users WHERE household=?", job.household)
          .map(({ id, email }) => {
            revokeUserSessions(store, id);
            store.run("DELETE FROM approvals WHERE email=?", email);
            for (const kind of ["platform-access", "host-auth-account"]) {
              const record = store.get(kind, id, "platform");
              if (record) store.remove(kind, id, "platform", record.version);
            }
            return id;
          }),
      );
      for (const kind of [
        "host-google-account",
        "host-firebase-account",
        "host-recovery",
        "account-recovery",
        "account-admin-audit",
      ])
        for (const record of store.list(kind, "platform"))
          if (
            users.has(record.user) ||
            users.has(record.actor) ||
            users.has(record.subject?.replace(/^user:/, ""))
          )
            store.remove(kind, record.id, "platform", record.version);
      const profiles = new Set(
        [...users]
          .map((user) => {
            const identity = store.get(
              "host-person",
              user,
              job.household,
            )?.identity;
            return (
              identity &&
              store.get("personal-member", identity, "platform")?.profile
            );
          })
          .filter(Boolean),
      );
      for (const key of profiles) {
        const profile = store.get("personal-household", key, "platform");
        if (profile?.sourceHousehold !== job.household) continue;
        for (const { identity } of profile.members || []) {
          const member =
            identity && store.get("personal-member", identity, "platform");
          if (member?.profile === profile.id)
            store.remove(
              "personal-member",
              member.id,
              "platform",
              member.version,
            );
        }
        store.remove(
          "personal-household",
          profile.id,
          "platform",
          profile.version,
        );
      }
      for (const reference of store
        .list("public-event", "platform")
        .filter((record) => record.household === job.household))
        store.remove(
          "public-event",
          reference.id,
          "platform",
          reference.version,
        );
      const biography = store.get(
        "family-biography",
        job.household,
        "platform",
      );
      if (biography)
        store.remove(
          "family-biography",
          biography.id,
          "platform",
          biography.version,
        );
      for (const account of store
        .list("person-account", "platform")
        .filter((record) => users.has(record.hostUser)))
        store.put(
          "person-account",
          account.id,
          "platform",
          { ...account, hostUser: undefined, hostHousehold: undefined },
          account.version,
        );
      store.run(
        "DELETE FROM users WHERE household=? AND role='host'",
        job.household,
      );
    }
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
