import {
  adminSessionRestricted,
  revokeUserSessions,
} from "./device-sessions.js";
import { fail, checkPassword, text, id } from "./model.js";
export function platformAdministrator(store, session) {
  if (!session || adminSessionRestricted(store, session)) return false;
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
      "SELECT household FROM household_deletions WHERE household=?",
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
    const host = store.one(
      "SELECT id,email,household FROM users WHERE id=? AND role='host'",
      target,
    );
    if (
      !host ||
      input.confirmEmail !== host.email ||
      store.one(
        "SELECT household FROM household_deletions WHERE household=?",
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
      "SELECT household FROM household_deletions WHERE household=?",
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
function localDay(timeZone) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format();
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
          ? { successor: record.email, contact: record.contact }
          : { canAccept: record.date <= localDay(record.timeZone) }),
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
    const previous = store.get(inheritanceKind, actor.id, platform);
    if (
      (previous?.version || 0) !== input.version ||
      (previous?.revision || "") !== (input.revision || "")
    )
      fail(409, "The handoff changed. Reload first.");
    if (input.cancel === true) {
      if (!previous) fail(404, "Handoff unavailable.");
      store.remove(inheritanceKind, actor.id, platform, previous.version);
      return { ok: true };
    }
    const successor = account(store, text(input.successor, 100, true));
    if (
      !activeHost(store, successor) ||
      successor.id === actor.id ||
      successor.email !== input.confirmEmail ||
      authority(store, successor)
    )
      fail(
        400,
        "Choose a registered host who is not already an administrator and confirm their email.",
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
      record.successor !== recipient.id ||
      record.household !== session.household ||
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
    if (record.date > localDay(record.timeZone))
      fail(409, "The handoff date has not arrived.");
    const existing = store.get("platform-access", recipient.id, platform);
    if (authority(store, verified))
      fail(409, "This account already has administrator access.");
    store.put(
      "platform-access",
      recipient.id,
      platform,
      {
        email: verified.email,
        grantedAt: Date.now(),
        verifiedAt: Date.now(),
      },
      existing?.version,
    );
    store.remove(inheritanceKind, source, platform, record.version);
    if (outgoing.role === "admin") retireLegacyAccount(store, source);
    else {
      const permission = store.get("platform-access", source, platform);
      store.remove("platform-access", source, platform, permission.version);
    }
    return { ok: true };
  });
}
