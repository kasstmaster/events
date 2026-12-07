import { deletionSummary, requestDeletion } from "./account-deletion.js";
import { familyHistoryArchive } from "./family-history.js";
import {
  adminSessionRestricted,
  revokeUserSessions,
} from "./device-sessions.js";
import { fail, checkPassword, text, id } from "./model.js";
export function platformAdministrator(store, session) {
  if (!session || adminSessionRestricted(store, session)) return false;
  if (!["admin", "host", "family"].includes(session.role)) return false;
  const inheritance = store.get(inheritanceKind, session.user, platform);
  if (inheritance?.expired || inheritanceExpired(store, inheritance))
    return false;
  if (session.role === "admin") return true;
  if (!["host", "family"].includes(session.role)) return false;
  const user = store.one(
    "SELECT id,email,household FROM users WHERE id=? AND role='host'",
    session.user,
  );
  const permission = user && store.get("platform-access", user.id, "platform");
  return !!(
    permission &&
    permission.email === user.email &&
    user.household === session.household &&
    !store.one(
      "SELECT household FROM household_deletions WHERE household=? AND phase!='scheduled'",
      user.household,
    )
  );
}
export function verifyPlatformLogin(store, user) {
  const permission = store.get("platform-access", user.id, "platform");
  if (permission && permission.email === user.email)
    store.put(
      "platform-access",
      user.id,
      "platform",
      { ...permission, verifiedAt: Date.now() },
      permission.version,
    );
}
export async function grantPlatformAccess(store, session, target, input) {
  store.limit("platform-grant-confirm:" + session.user, 10);
  const actor = store.one(
    "SELECT password FROM users WHERE id=?",
    session.user,
  );
  if (
    !platformAdministrator(store, session) ||
    !(await checkPassword(input.password, actor?.password))
  )
    fail(403, "Confirm your current administrator password.");
  return store.transaction(() => {
    assertInheritanceDelegation(store, session);
    if (!platformAdministrator(store, session))
      fail(403, "Administrator authorization changed.");
    const host = store.one(
      "SELECT id,email,household FROM users WHERE id=? AND role='host'",
      target,
    );
    if (
      !host ||
      input.confirmEmail !== host.email ||
      store.get(inheritanceKind, host.id, platform)?.expired ||
      store.one(
        "SELECT household FROM household_deletions WHERE household=? AND phase!='scheduled'",
        host.household,
      )
    )
      fail(400, "Confirm the registered host email.");
    const current = store.get("platform-access", host.id, "platform");
    if (!current)
      store.put("platform-access", host.id, "platform", {
        email: host.email,
        grantedAt: Date.now(),
        verifiedAt: null,
      });
    return { ok: true, signInAgain: true };
  });
}
export async function retireLegacyAdministrator(store, session, input) {
  store.limit("platform-retire-confirm:" + session.user, 10);
  const permission = store.get("platform-access", session.user, "platform"),
    actor = store.one("SELECT password FROM users WHERE id=?", session.user);
  if (
    !platformAdministrator(store, session) ||
    session.role === "admin" ||
    !permission?.verifiedAt ||
    !(await checkPassword(input.password, actor?.password))
  )
    fail(
      403,
      "Sign in to the promoted host account and confirm its password first.",
    );
  return store.transaction(() => {
    const user = store.one(
      "SELECT id,email FROM users WHERE role='admin' AND email=?",
      text(input.confirmEmail, 254, true),
    );
    if (!user || user.id === session.user)
      fail(400, "Confirm the old administrator email.");
    assertInheritanceTarget(store, session, user.id);
    retireLegacyAccount(store, user.id);
    return { ok: true };
  });
}

function retireLegacyAccount(store, user) {
  store.run(
    "INSERT INTO setup_state VALUES(1,1) ON CONFLICT(id) DO UPDATE SET completed=1",
  );
  store.run(
    "DELETE FROM session_origins WHERE token IN (SELECT token FROM sessions WHERE user=?)",
    user,
  );
  revokeUserSessions(store, user);
  store.run("DELETE FROM users WHERE id=? AND role='admin'", user);
}

const inheritanceKind = "administrator-inheritance";
const platform = "platform";

function account(store, key) {
  return store.one(
    "SELECT id,email,household,role,password FROM users WHERE id=?",
    key,
  );
}
function activeHost(store, user) {
  return (
    user?.role === "host" &&
    store.get("host-membership", user.id, user.household)?.enabled !== false &&
    !store.one("SELECT disabled FROM family_members WHERE id=?", user.id)
      ?.disabled &&
    !store.one(
      "SELECT household FROM household_deletions WHERE household=? AND phase!='scheduled'",
      user.household,
    )
  );
}
function authority(store, user) {
  return (
    (user?.role === "admin" || activeHost(store, user)) &&
    platformAdministrator(store, {
      user: user.id,
      household: user.household,
      role: user.role,
    })
  );
}
function successorStillActive(store, record) {
  if (!record?.accepted) return false;
  const successor = account(store, record.successor);
  const grant = store.get("platform-access", record.successor, platform);
  return (
    activeHost(store, successor) &&
    successor.email === record.email &&
    successor.household === record.household &&
    grant?.inheritance === record.revision
  );
}
function inheritanceExpired(store, record) {
  if (
    !record?.accepted ||
    record.date >= localDay(record.timeZone) ||
    !successorStillActive(store, record)
  )
    return false;
  const predecessor = account(store, record.id);
  if (!predecessor || predecessor.household !== record.predecessorHousehold)
    return false;
  const owner =
    predecessor.household &&
    store.one(
      "SELECT owner FROM family_owners WHERE household=?",
      predecessor.household,
    )?.owner;
  return !owner || owner === predecessor.id;
}
function overlappingHandoffs(store, user) {
  return store
    .list(inheritanceKind, platform)
    .filter(
      (record) =>
        record.successor === user &&
        record.accepted &&
        !record.expired &&
        record.date >= localDay(record.timeZone) &&
        successorStillActive(store, record),
    );
}
function assertInheritanceDelegation(store, session) {
  if (overlappingHandoffs(store, session.user).length)
    fail(
      403,
      "Administrator delegation opens after the predecessor’s expiration date.",
    );
}
export function assertInheritanceTarget(store, session, user, household) {
  for (const record of store.list(inheritanceKind, platform)) {
    if (
      record.id === session.user ||
      record.expired ||
      !successorStillActive(store, record)
    )
      continue;
    const source = account(store, record.id);
    if (
      source &&
      (source.id === user || (household && source.household === household))
    )
      fail(
        403,
        "The predecessor’s account is protected until their expiration date.",
      );
  }
}
function dateFormatter(timeZone) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}
function localDay(timeZone) {
  return dateFormatter(timeZone).format();
}
function retirementDue(date, timeZone) {
  const day = Date.parse(date + "T00:00:00Z");
  const formatter = dateFormatter(timeZone);
  let before = day - 86400000;
  let after = day + 172800000;
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2);
    if (formatter.format(middle) > date) after = middle;
    else before = middle;
  }
  return Math.max(after, Date.now());
}
function retirementQueueKey(record) {
  return record.predecessorHousehold || "legacy-admin:" + record.id;
}
function removeScheduledRetirement(store, record) {
  store.run(
    "DELETE FROM household_deletions WHERE household=? AND user=? AND phase='scheduled'",
    retirementQueueKey(record),
    record.id,
  );
}
export function administratorInheritance(store, session) {
  if (!["host", "admin"].includes(session.role)) return [];
  const current = account(store, session.user);
  if (!current) return [];
  const records =
    session.role === "host" && activeHost(store, current)
      ? store.list(inheritanceKind, platform)
      : [store.get(inheritanceKind, session.user, platform)].filter(Boolean);
  return records.flatMap((record) => {
    if (record.expired) return [];
    const outgoing =
      record.id === session.user && platformAdministrator(store, session);
    const incoming =
      record.successor === current.id &&
      record.email === current.email &&
      record.household === current.household &&
      activeHost(store, current) &&
      authority(store, account(store, record.id));
    if (!outgoing && !incoming) return [];
    return [
      {
        id: record.id,
        date: record.date,
        timeZone: record.timeZone,
        version: record.version,
        revision: record.revision,
        ...(outgoing
          ? {
              successor: record.email,
              contact: record.contact,
              accepted: !!record.accepted,
            }
          : { canAccept: !record.accepted }),
      },
    ];
  });
}
async function confirmedAccount(store, session, password) {
  store.limit("administrator-inheritance:" + session.user, 10);
  const user = account(store, session.user);
  if (!user || !(await checkPassword(password, user.password)))
    fail(403, "Confirm your current password.");
  return user;
}
export async function scheduleAdministratorInheritance(store, session, input) {
  const actor = await confirmedAccount(store, session, input.password);
  return store.transaction(() => {
    if (
      account(store, actor.id)?.password !== actor.password ||
      !authority(store, actor) ||
      !platformAdministrator(store, session)
    )
      fail(403, "Administrator password confirmation is required.");
    assertInheritanceDelegation(store, session);
    const previous = store.get(inheritanceKind, actor.id, platform);
    if (
      (previous?.version || 0) !== input.version ||
      (previous?.revision || "") !== (input.revision || "")
    )
      fail(409, "The handoff changed. Reload first.");
    if (input.cancel === true) {
      if (!previous) fail(404, "Handoff unavailable.");
      if (previous.accepted) {
        const grant = store.get(
          "platform-access",
          previous.successor,
          platform,
        );
        if (grant?.inheritance === previous.revision)
          store.remove("platform-access", grant.id, platform, grant.version);
      }
      removeScheduledRetirement(store, previous);
      store.remove(inheritanceKind, actor.id, platform, previous.version);
      return { ok: true };
    }
    if (previous?.accepted)
      fail(409, "Revoke the current successor before choosing someone else.");
    const successor = account(store, text(input.successor, 100, true));
    if (
      !activeHost(store, successor) ||
      successor.id === actor.id ||
      successor.household === actor.household ||
      successor.email !== input.confirmEmail ||
      authority(store, successor)
    )
      fail(
        400,
        "Choose a registered host who is not already an administrator and confirm their email.",
      );
    const owner =
      actor.household &&
      store.one(
        "SELECT owner FROM family_owners WHERE household=?",
        actor.household,
      )?.owner;
    if (actor.household && input.confirmRetirement !== true)
      fail(400, "Confirm retirement of the predecessor’s household.");
    if (owner && owner !== actor.id)
      fail(
        403,
        "Only the household owner can schedule retirement of this household.",
      );
    const contact = text(input.contact || "", 100);
    if (contact && !store.get("address", contact, actor.household))
      fail(400, "Choose a household from your Address Book.");
    const date = text(input.date, 10, true);
    const parsed = new Date(date + "T00:00:00Z");
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(+parsed) ||
      parsed.toISOString().slice(0, 10) !== date
    )
      fail(400, "Choose a valid handoff date.");
    const timeZone = text(input.timeZone, 80, true);
    let today;
    try {
      today = localDay(timeZone);
    } catch {
      fail(400, "Choose a valid handoff time zone.");
    }
    if (date < today) fail(400, "Choose today or a future handoff date.");
    store.put(
      inheritanceKind,
      actor.id,
      platform,
      {
        revision: id(),
        successor: successor.id,
        predecessorHousehold: actor.household,
        email: successor.email,
        household: successor.household,
        contact,
        date,
        timeZone,
      },
      previous?.version,
    );
    return { ok: true };
  });
}
export async function acceptAdministratorInheritance(store, session, input) {
  if (session.role !== "host")
    fail(403, "Sign in to the nominated host account.");
  const recipient = await confirmedAccount(store, session, input.password);
  return store.transaction(() => {
    const source = text(input.source, 100, true);
    const record = store.get(inheritanceKind, source, platform);
    const outgoing = account(store, source);
    const verified = account(store, recipient.id);
    if (
      !record ||
      record.accepted ||
      record.successor !== recipient.id ||
      record.household !== session.household ||
      outgoing?.household !== record.predecessorHousehold ||
      outgoing?.household === record.household ||
      (record.contact &&
        (!outgoing ||
          !store.get("address", record.contact, outgoing.household))) ||
      !verified ||
      record.email !== verified.email ||
      verified.password !== recipient.password ||
      !activeHost(store, verified) ||
      !authority(store, outgoing)
    )
      fail(404, "Handoff unavailable.");
    if (record.version !== input.version || record.revision !== input.revision)
      fail(409, "The handoff changed. Reload first.");
    const existing = store.get("platform-access", recipient.id, platform);
    if (authority(store, verified))
      fail(409, "This account already has administrator access.");
    if (store.get(inheritanceKind, recipient.id, platform)?.expired)
      fail(409, "This administrator account has already expired.");
    store.put(
      "platform-access",
      recipient.id,
      platform,
      {
        email: verified.email,
        inheritance: record.revision,
        grantedAt: Date.now(),
        verifiedAt: Date.now(),
      },
      existing?.version,
    );
    store.put(
      inheritanceKind,
      source,
      platform,
      { ...record, accepted: Date.now() },
      record.version,
    );
    store.run(
      "INSERT INTO household_deletions(household,user,email,label,phase,next_attempt) VALUES(?,?,?,?,'scheduled',?)",
      retirementQueueKey(record),
      source,
      "",
      "",
      retirementDue(record.date, record.timeZone),
    );

    return { ok: true };
  });
}

export function settleAdministratorInheritance(store) {
  for (const record of store.list(inheritanceKind, platform)) {
    if (record.expired || !inheritanceExpired(store, record)) continue;
    store.transaction(() => {
      const current = store.get(inheritanceKind, record.id, platform);
      if (!current || current.expired || !inheritanceExpired(store, current))
        return;
      const predecessor = account(store, current.id);
      if (!predecessor || predecessor.household === current.household) return;
      if (predecessor.role === "host") {
        const owner = store.one(
          "SELECT owner FROM family_owners WHERE household=?",
          predecessor.household,
        )?.owner;
        if (owner && owner !== predecessor.id) return;
        const archive = store.get(
          "family-biography-archive",
          current.id,
          platform,
        );
        store.put(
          "family-biography-archive",
          current.id,
          platform,
          familyHistoryArchive(
            store,
            predecessor.household,
            localDay(current.timeZone),
          ),
          archive?.version,
        );
        const summary = deletionSummary(store, current.id);
        requestDeletion(store, current.id, {
          confirmEmail: summary.email,
          confirmDomain: summary.domain,
          confirmRevision: summary.revision,
          householdVersion: store.household(predecessor.household)?.version,
        });
      } else {
        removeScheduledRetirement(store, current);
        retireLegacyAccount(store, current.id);
        for (const audit of store
          .list("account-admin-audit", platform)
          .filter(
            (entry) =>
              entry.actor === current.id ||
              entry.subject === "user:" + current.id,
          ))
          store.remove(
            "account-admin-audit",
            audit.id,
            platform,
            audit.version,
          );
      }
      store.put(
        inheritanceKind,
        current.id,
        platform,
        {
          successor: current.successor,
          expired: Date.now(),
        },
        current.version,
      );
    });
  }
}

export function inheritedFamilyHistory(store, successor) {
  const predecessors = new Set([successor]);
  const handoffs = store
    .list(inheritanceKind, platform)
    .filter((record) => record.expired);
  for (const next of predecessors)
    for (const record of handoffs)
      if (record.successor === next) predecessors.add(record.id);
  predecessors.delete(successor);
  return [...predecessors].flatMap((predecessor) => {
    const biography = store.get(
      "family-biography-archive",
      predecessor,
      platform,
    );
    if (!biography) return [];
    const { name, content, addresses, members, events } = biography;
    return [{ name, content, addresses, members, events }];
  });
}
