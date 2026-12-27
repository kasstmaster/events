import { deployment } from "./deployment-settings.js";
import { householdHostname, householdLabelLimit } from "./household-domains.js";
import { randomToken } from "./tokens.js";
import { householdDeletionStarted } from "./store-access.js";
import { sha256Hex } from "./digests.js";
import { eventFoodAllergies } from "./food-preferences.js";
import {
  DEVICE_COOKIE_SECONDS,
  DEVICE_SESSION_EXPIRY,
  rotatedSessionHash,
} from "./device-sessions.js";
import { centralMemberForActor } from "./central-membership.js";
import { hostFamilyMembers } from "./host-family.js";
import {
  roleDefaults,
  resolveUI,
  categoryDesign,
  retiredAppearanceKeys,
  appearanceKeys,
  appearancePreset,
} from "../public/ui-system.js";
import { Buffer } from "node:buffer";
import {
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { normalizeLabel, suggestLabel } from "./household-domains.js";
const scrypt = promisify(scryptCallback);
export const id = () => randomUUID();
export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const fail = (status, message) => {
  throw new Problem(status, message);
};
export const text = (
  value,
  max = 200,
  required = false,
  preserveSpace = false,
) => {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    fail(400, "Please check the supplied fields.");
  return preserveSpace ? value : value.trim();
};
export const email = (value) => {
  const result = text(value, 254, true).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result))
    fail(400, "Enter a valid email address.");
  return result;
};
export const normalizeName = (value) =>
  value
    .normalize("NFKC")
    .trim()
    .toLocaleLowerCase("en-US")
    .replace(/\s+/g, " ");
export async function hashPassword(password) {
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 256
  )
    fail(400, "Use a password between 12 and 256 characters.");
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${(await scrypt(password, salt, 64)).toString("hex")}`;
}
const dummyHash = `${"0".repeat(32)}:${"0".repeat(128)}`;
export async function checkPassword(password, stored = dummyHash) {
  const [salt, expected] = stored.split(":");
  const actual = await scrypt(
    typeof password === "string" && password.length <= 256 ? password : "",
    salt,
    64,
  );
  return timingSafeEqual(actual, Buffer.from(expected, "hex"));
}
export const defaults = Object.freeze(roleDefaults);
export function image(value) {
  const source = text(value ?? "", 2_800_000);
  if (
    source &&
    !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(source)
  )
    fail(400, "Upload a PNG, JPEG or WebP image (up to 2 MB).");
  if (source && Buffer.from(source.split(",")[1], "base64").length > 2_000_000)
    fail(400, "Image must be 2 MB or smaller.");
  return source;
}
export function design(value = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    fail(400, "Invalid appearance.");
  const result = {};
  for (const [key, val] of Object.entries(value)) {
    if (retiredAppearanceKeys.includes(key)) continue;
    if (!(key in defaults)) fail(400, "Unknown appearance setting.");
    if (key === "containerImage") result[key] = image(val);
    else if (
      key.endsWith("Color") ||
      key.endsWith("Background") ||
      key.endsWith("Surface") ||
      ["background", "container", "buttonText"].includes(key)
    ) {
      if (
        !(key === "sectionTitleColor" && val === "") &&
        !/^#[0-9a-f]{6}$/i.test(val)
      )
        fail(400, "Choose a valid color.");
      result[key] = val;
    } else if (key.endsWith("Font")) {
      if (
        ![
          "Georgia",
          "system-ui",
          "Arial",
          "Verdana",
          "Times New Roman",
        ].includes(val)
      )
        fail(400, "Choose a supported font.");
      result[key] = val;
    } else if (
      [
        "titleStyle",
        "descriptionStyle",
        "textStyle",
        "toolbarLabelStyle",
        "buttonLabelStyle",
      ].includes(key)
    ) {
      if (!["normal", "bold", "italic", "boldItalic"].includes(val))
        fail(400, "Choose a supported text style.");
      result[key] = val;
    } else if (key === "eventTitleVisibility") {
      if (!["show", "hide"].includes(val))
        fail(400, "Choose whether to show the event title.");
      result[key] = val;
    } else if (key === "borderStyle" || key.endsWith("BorderStyle")) {
      if (!["solid", "dashed", "dotted", "none"].includes(val))
        fail(400, "Choose a supported border style.");
      result[key] = val;
    } else {
      const [min, max] =
        key === "borderWidth" ||
        key.endsWith("BorderWidth") ||
        /(?:Shadow|Outline)Size$/.test(key)
          ? [0, 6]
          : key === "containerImageOpacity" ||
              [
                "toolbarOpacity",
                "buttonOpacity",
                "innerContainerOpacity",
              ].includes(key)
            ? [0, 100]
            : key === "opacity"
              ? [0, 100]
              : key === "titleSize"
                ? [22, 64]
                : key === "eventImageSize"
                  ? [40, 740]
                  : [
                        "textSize",
                        "toolbarSize",
                        "notesSize",
                        "buttonSize",
                        "statusSize",
                        "eyebrowSize",
                      ].includes(key)
                    ? [10, 64]
                    : [14, 28];
      if (!Number.isInteger(val) || val < min || val > max)
        fail(400, "Appearance value is out of range.");
      result[key] = val;
    }
  }
  return categoryDesign(result);
}
export class Store {
  constructor(database) {
    this.db = database;
    this.transactionDepth = 0;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','host')), household TEXT);
      CREATE TABLE IF NOT EXISTS household_deletions(household TEXT PRIMARY KEY,user TEXT NOT NULL,email TEXT NOT NULL,label TEXT NOT NULL,phase TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,next_attempt INTEGER NOT NULL DEFAULT 0,error TEXT);
      CREATE TABLE IF NOT EXISTS reminder_deliveries(id TEXT PRIMARY KEY,household TEXT NOT NULL,event TEXT NOT NULL,reminder TEXT NOT NULL,guest TEXT NOT NULL,phone TEXT NOT NULL,status TEXT NOT NULL,provider_id TEXT,error TEXT,updated INTEGER NOT NULL);
      CREATE UNIQUE INDEX IF NOT EXISTS reminder_guest_once ON reminder_deliveries(event,reminder,guest);
      CREATE TABLE IF NOT EXISTS guest_identity_links(household TEXT NOT NULL,guest TEXT NOT NULL,identity TEXT NOT NULL,linked INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(household,guest));
      CREATE INDEX IF NOT EXISTS identity_guests ON guest_identity_links(identity);
      CREATE TABLE IF NOT EXISTS guest_identity_history(household TEXT NOT NULL,guest TEXT NOT NULL,position INTEGER NOT NULL,identity TEXT NOT NULL,linked INTEGER NOT NULL,PRIMARY KEY(household,guest,position));
      CREATE TABLE IF NOT EXISTS guest_access_links(household TEXT NOT NULL,guest TEXT NOT NULL,address TEXT NOT NULL,credential TEXT NOT NULL,legacy_hash TEXT,PRIMARY KEY(household,guest));
      CREATE INDEX IF NOT EXISTS guest_access_credential ON guest_access_links(credential);
      CREATE TABLE IF NOT EXISTS guest_identity_sessions(token TEXT PRIMARY KEY,identity TEXT NOT NULL,entry_household TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS family_members(id TEXT PRIMARY KEY,household TEXT NOT NULL,login TEXT NOT NULL COLLATE NOCASE,name TEXT NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL,disabled INTEGER NOT NULL DEFAULT 0,version INTEGER NOT NULL DEFAULT 1,UNIQUE(household,login));
      CREATE TABLE IF NOT EXISTS family_owners(household TEXT PRIMARY KEY,owner TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sms_optouts(phone TEXT PRIMARY KEY,created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS setup_state(id INTEGER PRIMARY KEY CHECK(id=1), completed INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS approvals(email TEXT PRIMARY KEY, created TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS records(kind TEXT NOT NULL, id TEXT NOT NULL, household TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, body TEXT NOT NULL, PRIMARY KEY(kind,id));
      CREATE INDEX IF NOT EXISTS tenant_records ON records(household,kind);
      CREATE UNIQUE INDEX IF NOT EXISTS guest_address_code ON records(json_extract(body,'$.code')) WHERE kind='guest-access-code';
      CREATE UNIQUE INDEX IF NOT EXISTS guest_code_hash ON records(json_extract(body,'$.codeHash')) WHERE kind='guest-identity';
      CREATE UNIQUE INDEX IF NOT EXISTS household_slugs ON records(json_extract(body,'$.slug')) WHERE kind='household';
      CREATE UNIQUE INDEX IF NOT EXISTS private_account_username ON records(json_extract(body,'$.usernameHash')) WHERE kind='person-account' AND json_extract(body,'$.usernameHash') IS NOT NULL;
      CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user TEXT, household TEXT, guest TEXT, role TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS session_origins(token TEXT PRIMARY KEY, origin TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS gateway_nonces(nonce TEXT PRIMARY KEY, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS household_domains(label TEXT PRIMARY KEY COLLATE NOCASE, household TEXT NOT NULL, retired INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS household_routing(label TEXT PRIMARY KEY COLLATE NOCASE, household TEXT NOT NULL, id TEXT NOT NULL, probe TEXT NOT NULL, phase TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, next_attempt INTEGER NOT NULL DEFAULT 0, dns_id TEXT, route_id TEXT, error TEXT, verified_at INTEGER);
      CREATE TABLE IF NOT EXISTS limits(key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS record_chunks(kind TEXT NOT NULL, id TEXT NOT NULL, household TEXT NOT NULL, chunk INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(kind,id,household,chunk));`);
  }
  all(sql, ...args) {
    return this.db.prepare(sql).all(...args);
  }
  one(sql, ...args) {
    return this.db.prepare(sql).get(...args);
  }
  run(sql, ...args) {
    return this.db.prepare(sql).run(...args);
  }
  transaction(callback) {
    if (this.transactionDepth) return callback();
    this.transactionDepth++;
    try {
      if (this.db.transaction) return this.db.transaction(callback);
      this.db.exec("BEGIN IMMEDIATE");
      try {
        const result = callback();
        this.db.exec("COMMIT");
        return result;
      } catch (error) {
        this.db.exec("ROLLBACK");
        throw error;
      }
    } finally {
      this.transactionDepth--;
    }
  }
  unpack(row) {
    if (!row) return null;
    let body = JSON.parse(row.body);
    if (body.$chunked)
      body = JSON.parse(
        this.all(
          "SELECT body FROM record_chunks WHERE kind=? AND id=? AND household=? ORDER BY chunk",
          row.kind,
          row.id,
          row.household,
        )
          .map((chunk) => chunk.body)
          .join(""),
      );
    return { ...body, id: row.id, version: row.version };
  }
  get(kind, recordId, household) {
    return this.unpack(
      this.one(
        "SELECT * FROM records WHERE kind=? AND id=? AND household=?",
        kind,
        recordId,
        household,
      ),
    );
  }
  list(kind, household) {
    return this.all(
      "SELECT * FROM records WHERE kind=? AND household=? ORDER BY rowid",
      kind,
      household,
    ).map((row) => this.unpack(row));
  }
  contactSyncWriteGuard(kind, household) {
    if (
      ["guest", "address"].includes(kind) &&
      this.list("anylist-job", household).some(
        (job) => job.state === "writing" && job.expires > Date.now(),
      )
    )
      fail(
        409,
        "A contact sync is finishing. Your draft is retained; try saving again shortly.",
      );
  }
  put(kind, recordId, household, body, version) {
    return this.transaction(() => {
      this.contactSyncWriteGuard(kind, household);
      const serialized = JSON.stringify(body),
        chunked = serialized.length > 250000;
      const stored = chunked
        ? JSON.stringify({
            $chunked: true,
            ...(kind === "household" ? { slug: body.slug } : {}),
            ...(kind === "event" ? { template: body.template } : {}),
            ...(kind === "family-record"
              ? { type: body.type, cancelled: body.cancelled || false }
              : {}),
            ...(kind === "family-file"
              ? {
                  size: body.size,
                  record: body.record,
                  name: body.name,
                  mime: body.mime,
                }
              : {}),
          })
        : serialized;
      if (version === undefined)
        this.run(
          "INSERT INTO records(kind,id,household,body) VALUES(?,?,?,?)",
          kind,
          recordId,
          household,
          stored,
        );
      else if (
        !this.run(
          "UPDATE records SET body=?,version=version+1 WHERE kind=? AND id=? AND household=? AND version=?",
          stored,
          kind,
          recordId,
          household,
          version,
        ).changes
      )
        fail(
          409,
          "This changed on another device. Reload the latest version before saving.",
        );
      this.run(
        "DELETE FROM record_chunks WHERE kind=? AND id=? AND household=?",
        kind,
        recordId,
        household,
      );
      if (chunked) {
        let offset = 0,
          index = 0;
        while (offset < serialized.length) {
          let end = Math.min(offset + 250000, serialized.length);
          const last = serialized.charCodeAt(end - 1);
          if (end < serialized.length && last >= 0xd800 && last <= 0xdbff)
            end--;
          this.run(
            "INSERT INTO record_chunks VALUES(?,?,?,?,?)",
            kind,
            recordId,
            household,
            index++,
            serialized.slice(offset, end),
          );
          offset = end;
        }
      }
      return this.get(kind, recordId, household);
    });
  }
  remove(kind, recordId, household, version) {
    return this.transaction(() => {
      this.contactSyncWriteGuard(kind, household);
      if (
        !this.run(
          "DELETE FROM records WHERE kind=? AND id=? AND household=? AND version=?",
          kind,
          recordId,
          household,
          version,
        ).changes
      )
        fail(409, "This changed on another device. Reload before removing.");
      this.run(
        "DELETE FROM record_chunks WHERE kind=? AND id=? AND household=?",
        kind,
        recordId,
        household,
      );
    });
  }
  household(household) {
    return this.get("household", household, household);
  }
  availableNameLabel(base) {
    if (!normalizeLabel(base)) return null;
    for (let number = 1; number <= 10000; number++) {
      const suffix = number === 1 ? "" : String(number);
      const label =
        base.slice(0, householdLabelLimit - suffix.length).replace(/-+$/, "") +
        suffix;
      if (this.domainAvailable(label)) return label;
    }
    fail(409, "Household address capacity has been reached.");
  }
  domainAvailable(value, household = null) {
    const label = normalizeLabel(value);
    if (!label) return false;
    // Preserve historical labels while reserving new development edge names.
    const claim = this.one(
      "SELECT * FROM household_domains WHERE label=?",
      label,
    );
    return claim
      ? claim.household === household && !claim.retired
      : !!deployment.staticHouseholdRouting || !label.endsWith("-dev");
  }
  routingClaim(label, household) {
    const claim = this.one(
      "SELECT * FROM household_domains WHERE label=? AND household=? AND retired=0",
      label,
      household,
    );
    const record = this.household(household);
    return (
      !!claim &&
      (record?.subdomain === label || record?.domainAliases?.includes(label))
    );
  }
  routingJob(label) {
    return this.one("SELECT * FROM household_routing WHERE label=?", label);
  }
  nextRoutingJob(now) {
    return this.one(
      "SELECT * FROM household_routing WHERE phase NOT IN ('active','deleting') AND next_attempt<=? ORDER BY next_attempt,label LIMIT 1",
      now,
    );
  }
  routingDue() {
    return this.one(
      "SELECT min(next_attempt) AS due FROM household_routing WHERE phase NOT IN ('active','deleting')",
    )?.due;
  }
  routingReceipt(label, receipt) {
    this.run(
      "UPDATE household_routing SET dns_id=COALESCE(?,dns_id), route_id=COALESCE(?,route_id) WHERE label=?",
      receipt.dns_id || null,
      receipt.route_id || null,
      label,
    );
  }
  routingPhase(label, phase) {
    this.run(
      "UPDATE household_routing SET phase=? WHERE label=?",
      phase,
      label,
    );
  }
  retryRouting(label, code, now) {
    const attempts = (this.routingJob(label)?.attempts || 0) + 1;
    this.run(
      "UPDATE household_routing SET phase='pending', attempts=?, next_attempt=?, error=? WHERE label=?",
      attempts,
      now + Math.min(3600000, 30000 * 2 ** Math.min(attempts - 1, 7)),
      code,
      label,
    );
  }
  activateRouting(label, household, now) {
    this.transaction(() => {
      if (!this.routingClaim(label, household))
        fail(409, "Household address unavailable.");
      this.run(
        "UPDATE household_routing SET phase='active', verified_at=?, error=NULL WHERE label=? AND household=?",
        now,
        label,
        household,
      );
    });
  }
  activeRoutingHosts() {
    return this.all(
      "SELECT label,household FROM household_routing WHERE phase='active'",
    )
      .filter((j) => this.routingClaim(j.label, j.household))
      .map((j) => householdHostname(j.label));
  }
  routingAllowed(label, probe) {
    const job = this.routingJob(label);
    if (!job || !this.routingClaim(label, job.household)) return false;
    return (
      job.phase === "active" ||
      (job.phase === "verifying" &&
        typeof probe === "string" &&
        /^[a-f0-9]{64}$/.test(probe) &&
        probe.length === job.probe.length &&
        timingSafeEqual(Buffer.from(probe), Buffer.from(job.probe)))
    );
  }
  consumeGatewayNonce(nonce) {
    this.transaction(() => {
      this.run("DELETE FROM gateway_nonces WHERE expires<?", Date.now());
      if (this.one("SELECT nonce FROM gateway_nonces WHERE nonce=?", nonce))
        fail(403, "Request already used.");
      this.run(
        "INSERT INTO gateway_nonces VALUES(?,?)",
        nonce,
        Date.now() + 120_000,
      );
    });
  }
  claimDomain(value, household, previous = "") {
    const label = normalizeLabel(value);
    if (!label)
      fail(
        400,
        "Use an available 3–63 character address: letters, numbers and internal hyphens only.",
      );
    if (!this.domainAvailable(label, household))
      fail(409, "That household address is unavailable.");
    // Called only inside the same transaction as registration or version-checked editing.
    this.run(
      "INSERT OR IGNORE INTO household_domains(label,household) VALUES(?,?)",
      label,
      household,
    );
    if (previous && previous !== label)
      this.run(
        "UPDATE household_domains SET retired=1 WHERE label=? AND household=?",
        previous,
        household,
      );
    return label;
  }
  renameHousehold(household, input, version) {
    return this.transaction(() => {
      const existing = this.household(household);
      if (!existing) fail(404, "Household not found.");
      if (householdDeletionStarted(this, household))
        fail(409, "This household is disabled and cannot be renamed.");
      if (existing.version !== version)
        fail(409, "Household changed. Refresh first.");
      const name = text(input.name, 100, true);
      const label = input.subdomain
        ? normalizeLabel(input.subdomain)
        : existing.subdomain;
      if (input.subdomain && !label)
        fail(400, "Choose a valid household web address.");
      const aliases = new Set(existing.domainAliases || []);
      if (label !== existing.subdomain) {
        this.claimDomain(label, household);
        if (existing.subdomain) aliases.add(existing.subdomain);
        aliases.delete(label);
        if (!this.routingJob(label))
          this.run(
            "INSERT INTO household_routing(label,household,id,probe) VALUES(?,?,?,?)",
            label,
            household,
            id(),
            randomBytes(32).toString("hex"),
          );
      }
      return this.put(
        "household",
        household,
        household,
        { ...existing, name, subdomain: label, domainAliases: [...aliases] },
        version,
      );
    });
  }
  updateHousehold(household, input, version, { administrator = false } = {}) {
    return this.transaction(() => {
      const existing = this.household(household);
      if (!existing) fail(404, "Household not found.");
      if (
        !administrator &&
        input.name !== undefined &&
        input.name !== existing.name
      )
        fail(403, "Only the administrator can change household names.");
      if (
        input.subdomain !== undefined &&
        input.subdomain !== existing.subdomain
      )
        fail(403, "Household web addresses cannot be changed.");
      const timezone = text(input.timezone ?? existing.timezone ?? "UTC", 100);
      try {
        new Intl.DateTimeFormat("en", { timeZone: timezone });
      } catch {
        fail(400, "Choose a valid household IANA timezone.");
      }
      const nextMode = input.appearanceMode ?? existing.appearanceMode;
      if (
        nextMode !== undefined &&
        !["light", "dark", "custom"].includes(nextMode)
      )
        fail(400, "Choose a supported appearance mode.");
      if (
        input.applyAppearanceMode !== undefined &&
        input.applyAppearanceMode !== true
      )
        fail(400, "Invalid appearance mode update.");
      const applyMode = input.applyAppearanceMode === true;
      if (applyMode && input.appearanceMode === undefined)
        fail(400, "Choose an appearance mode.");
      const nextDesign = design(input.design ?? existing.design);
      const before = resolveUI(
        this.get("ui", "defaults", "platform"),
        { design: existing.ui?.design },
        { design: existing.design },
      ).design;
      const after = resolveUI(
        this.get("ui", "defaults", "platform"),
        { design: existing.ui?.design },
        { design: nextDesign },
      ).design;
      if (applyMode || JSON.stringify(before) !== JSON.stringify(after)) {
        const platform = resolveUI(
          this.get("ui", "defaults", "platform"),
        ).design;
        const legacyDefaults = [
          before,
          platform,
          resolveUI({ design: appearancePreset("dark", platform) }).design,
        ];
        for (const event of this.list("event", household)) {
          const preserved = resolveUI(
            { design: before },
            { design: event.ui?.design },
            { design: event.design },
          ).design;
          const inherits =
            event.appearanceMode === "inherit" ||
            (event.appearanceMode !== "custom" &&
              legacyDefaults.some((d) =>
                appearanceKeys.every((key) => d[key] === preserved[key]),
              ));
          const nextEvent =
            applyMode && inherits
              ? {
                  ...event,
                  design: {},
                  ui: { ...(event.ui || {}), design: {} },
                  appearanceMode: "inherit",
                }
              : {
                  ...event,
                  design: preserved,
                  ...(applyMode ? { appearanceMode: "custom" } : {}),
                };
          if (JSON.stringify(nextEvent) !== JSON.stringify(event))
            this.put("event", event.id, household, nextEvent, event.version);
        }
      }
      const subdomain = existing.subdomain;
      return this.put(
        "household",
        household,
        household,
        {
          name: text(input.name ?? existing.name, 100, true),
          slug: existing.slug,
          logo: image(input.logo ?? existing.logo ?? ""),
          logoRequested:
            (input.logo ?? existing.logo)
              ? false
              : existing.logoRequested === true,
          timezone,
          design: nextDesign,
          ...(nextMode ? { appearanceMode: nextMode } : {}),
          notes: text(input.notes ?? existing.notes ?? "", 20000),
          ui: input.ui ?? existing.ui ?? {},
          ...(subdomain ? { subdomain } : {}),
          ...(existing.domainAliases
            ? { domainAliases: existing.domainAliases }
            : {}),
        },
        version,
      );
    });
  }
  hostnameHousehold(label) {
    const claim = this.one(
      "SELECT * FROM household_domains WHERE label=? AND retired=0",
      label,
    );
    const household = claim && this.household(claim.household);
    if (
      !household ||
      (household.subdomain !== label &&
        !household.domainAliases?.includes(label))
    )
      fail(404, "This household address is unavailable.");
    return this.publicHousehold(household.slug);
  }
  publicHousehold(slug) {
    const row = this.one(
      "SELECT * FROM records WHERE kind='household' AND json_extract(body,'$.slug')=?",
      slug,
    );
    if (!row) fail(404, "Household not found.");
    const record = this.unpack(row);
    if (householdDeletionStarted(this, record.id))
      fail(404, "Household not found.");
    return {
      id: record.id,
      slug: record.slug,
      name: record.name,
      design: record.design,
      appearanceMode: record.appearanceMode || "",
      logo: record.logo || "",
      ui: record.ui || {},
    };
  }
  session(raw, origin, allowLegacy = true) {
    if (!raw) return null;
    const tokenHash = sha256Hex(raw);
    const direct = this.one(
      "SELECT token FROM sessions WHERE token=? AND expires>?",
      tokenHash,
      Date.now(),
    );
    const session = this.one(
      "SELECT * FROM sessions WHERE token=? AND expires>?",
      direct ? tokenHash : rotatedSessionHash(this, raw, origin) || tokenHash,
      Date.now(),
    );
    if (!session) return null;
    if (session.household && householdDeletionStarted(this, session.household))
      return null;
    if (origin) {
      const scope = this.one(
        "SELECT origin FROM session_origins WHERE token=?",
        session.token,
      );
      if (scope ? scope.origin !== origin : !allowLegacy) return null;
    }
    if (session.guest) {
      const guest = this.get("guest", session.guest, session.household);
      if (
        !guest ||
        guest.deceased ||
        guest.parent ||
        !this.one(
          "SELECT identity FROM guest_identity_sessions WHERE token=?",
          session.token,
        )
      )
        return null;
    }
    if (
      session.role === "host" &&
      !centralMemberForActor(this, session) &&
      this.one("SELECT disabled FROM family_members WHERE id=?", session.user)
        ?.disabled
    )
      return null;
    if (session.role === "family") {
      const member = this.one(
        "SELECT disabled FROM family_members WHERE id=? AND household=?",
        session.user,
        session.household,
      );
      if ((!member || member.disabled) && !centralMemberForActor(this, session))
        return null;
    }
    return session;
  }
  newSession(
    {
      user = null,
      household = null,
      guest = null,
      role,
      identity = null,
      entryHousehold = household,
      passwordless = false,
    },
    origin,
  ) {
    const token = randomToken();
    const seconds = passwordless
      ? DEVICE_COOKIE_SECONDS
      : role === "guest"
        ? 7 * 86400
        : 8 * 3600;
    this.run("DELETE FROM sessions WHERE expires<?", Date.now());
    this.run(
      "DELETE FROM guest_identity_sessions WHERE token NOT IN (SELECT token FROM sessions)",
    );
    this.run(
      "DELETE FROM session_origins WHERE token NOT IN (SELECT token FROM sessions)",
    );
    this.run(
      "INSERT INTO sessions VALUES(?,?,?,?,?,?)",
      sha256Hex(token),
      user,
      household,
      guest,
      role,
      passwordless ? DEVICE_SESSION_EXPIRY : Date.now() + seconds * 1000,
    );
    if (origin)
      this.run(
        "INSERT INTO session_origins VALUES(?,?)",
        sha256Hex(token),
        origin,
      );
    if (identity)
      this.run(
        "INSERT INTO guest_identity_sessions VALUES(?,?,?)",
        sha256Hex(token),
        identity,
        entryHousehold,
      );
    return { token, seconds, ...(passwordless ? { persistent: true } : {}) };
  }
  limit(key, max = 15, window = 15 * 60_000) {
    this.run("DELETE FROM limits WHERE expires<?", Date.now());
    this.run(
      "INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1",
      key,
      Date.now() + window,
    );
    if (this.one("SELECT count FROM limits WHERE key=?", key).count > max)
      fail(429, "Too many attempts. Please try again later.");
  }
  adminSetupComplete() {
    return Boolean(
      this.one("SELECT id FROM users WHERE role='admin' LIMIT 1") ||
      this.one("SELECT id FROM setup_state WHERE id=1 AND completed=1"),
    );
  }
  seedAdministrator(user, address, household) {
    this.put("platform-access", user, "platform", {
      email: address,
      grantedAt: Date.now(),
    });
    this.put("host-membership", user, household, {
      enabled: true,
      adult: true,
      approvedBy: user,
    });
    this.put("address-book-policy", "local:" + household, household, {
      mode: "host-owned",
      actor: user,
      at: Date.now(),
      newHousehold: true,
    });
    this.run(
      "INSERT INTO setup_state VALUES(1,1) ON CONFLICT(id) DO UPDATE SET completed=1",
    );
    return { user, household, role: "host" };
  }
  createHostHousehold(name, { label, logo = "", logoRequested = false } = {}) {
    const household = id();
    const subdomain = label && this.claimDomain(label, household);
    this.put("household", household, household, {
      name,
      logo,
      logoRequested,
      slug: randomBytes(18).toString("base64url"),
      design: {},
      ...(subdomain ? { subdomain } : {}),
    });
    if (subdomain)
      this.run(
        "INSERT INTO household_routing(label,household,id,probe) VALUES(?,?,?,?)",
        subdomain,
        household,
        id(),
        randomBytes(32).toString("hex"),
      );
    return household;
  }
  async setupAdmin(address, password, householdName) {
    if (this.adminSetupComplete())
      fail(410, "Administrator setup is already complete.");
    const normalized = email(address);
    const name = text(householdName ?? "My Household", 100, true);
    const hash = await hashPassword(password);
    return this.transaction(() => {
      if (this.adminSetupComplete())
        fail(410, "Administrator setup is already complete.");
      if (this.one("SELECT id FROM users WHERE email=?", normalized))
        fail(409, "These administrator details are unavailable.");
      const label = householdName
        ? this.availableNameLabel(suggestLabel(name))
        : "";
      if (householdName && !label)
        fail(400, "Choose an available household name.");
      const household = this.createHostHousehold(name, { label });
      const user = id();
      this.run(
        "INSERT INTO users VALUES(?,?,?,?,?)",
        user,
        normalized,
        hash,
        "host",
        household,
      );
      return this.seedAdministrator(user, normalized, household);
    });
  }
  createAdmin(address, password, householdName) {
    return this.setupAdmin(address, password, householdName);
  }
  migrateLegacyAdministrators() {
    if (!this.one("SELECT id FROM users WHERE role='admin' LIMIT 1")) return;
    this.transaction(() => {
      for (const legacy of this.all(
        "SELECT id,email,household FROM users WHERE role='admin'",
      )) {
        const household =
          legacy.household && this.household(legacy.household)
            ? legacy.household
            : this.createHostHousehold("My Household");
        this.run(
          "UPDATE users SET role='host', household=? WHERE id=?",
          household,
          legacy.id,
        );
        this.seedAdministrator(legacy.id, legacy.email, household);
        // Keep ordinary signed-in sessions and their original origin and expiry.
        // A legacy passwordless proof cannot authorize a new host session.
        const oldProofSessions = this.all(
          "SELECT token FROM sessions WHERE user=? AND role='admin' AND EXISTS (SELECT 1 FROM records WHERE kind='passwordless-session' AND id=sessions.token)",
          legacy.id,
        );
        for (const { token } of oldProofSessions)
          this.run("DELETE FROM sessions WHERE token=?", token);
        this.run(
          "UPDATE sessions SET role='host', household=? WHERE user=? AND role='admin'",
          household,
          legacy.id,
        );
        const succession = this.get(
          "administrator-inheritance",
          legacy.id,
          "platform",
        );
        if (succession && !succession.expired) {
          this.run(
            "DELETE FROM household_deletions WHERE household=? AND user=? AND phase='scheduled'",
            "legacy-admin:" + legacy.id,
            legacy.id,
          );
          this.put(
            "administrator-inheritance",
            legacy.id,
            "platform",
            {
              ...succession,
              predecessorHousehold: household,
              preservePredecessorHousehold: true,
            },
            succession.version,
          );
        }
      }
    });
  }
  async register(input, initialize = null, authorize = null) {
    const address = email(input.email),
      name = text(input.name, 100, true),
      password = await hashPassword(input.password);
    return this.transaction(() => {
      authorize?.(address);
      if (
        !this.one("SELECT email FROM approvals WHERE email=?", address) ||
        this.one("SELECT id FROM users WHERE email=?", address)
      )
        fail(
          403,
          "Registration is unavailable for these details. Contact the administrator.",
        );
      const base = suggestLabel(name);
      const label = this.availableNameLabel(base);
      if (!label) fail(400, "Choose an available household name.");
      if (
        input.subdomain !== undefined &&
        normalizeLabel(input.subdomain) !== base &&
        normalizeLabel(input.subdomain) !== label
      )
        fail(400, "The address must match the household name.");
      const logoChoice = input.logoChoice ?? "request";
      if (!["request", "upload"].includes(logoChoice))
        fail(400, "Choose an icon option.");
      const logo = logoChoice === "upload" ? image(input.logo) : "";
      if (logoChoice === "upload" && !logo)
        fail(400, "Upload a family icon or ask Kassandra to create one.");
      const household = this.createHostHousehold(name, {
        label,
        logo,
        logoRequested: logoChoice === "request",
      });
      const user = id();
      this.run(
        "INSERT INTO users VALUES(?,?,?,?,?)",
        user,
        address,
        password,
        "host",
        household,
      );
      const account = { user, household, role: "host" };
      initialize?.(account);
      this.run("DELETE FROM approvals WHERE email=?", address);
      return account;
    });
  }
  activeEventInvitees(event, household) {
    const inactive = new Set(
      this.list("guest", household)
        .filter((guest) => guest.deceased)
        .map((guest) => guest.id),
    );
    return event.invited.filter((key) => !inactive.has(key));
  }
  eventAttendanceIds(event, household) {
    const invited = new Set(this.activeEventInvitees(event, household));
    for (const id of event.plusOnes || [])
      if (invited.has(id)) invited.add("plus-one:" + id);
    return invited;
  }
  eventRSVPAdults(event, household) {
    if (!event) return [];
    const guests = this.list("guest", household);
    const invited = new Set(event.invited);
    const responsible = new Set(
      guests
        .filter(({ id, deceased }) => invited.has(id) && !deceased)
        .map(({ id, parent }) => parent || id),
    );
    return guests.filter(
      ({ id, parent, deceased }) => !parent && !deceased && responsible.has(id),
    );
  }
  canRSVP(event, household, guest) {
    if (!event) return false;
    const contact = this.get("guest", guest, household);
    if (!contact || contact.parent || contact.deceased) return false;
    if (event.invited.includes(guest)) return true;
    const invited = new Set(event.invited);
    return this.list("guest", household).some(
      ({ id, parent, deceased }) =>
        parent === guest && !deceased && invited.has(id),
    );
  }
  eventResponses(event, household) {
    const invited = this.eventAttendanceIds(event, household);
    const responders = new Set(
      this.eventRSVPAdults(event, household).map(({ id }) => id),
    );
    return this.list("response", household)
      .filter(
        (response) =>
          response.event === event.id &&
          !response.uninvited &&
          (response.hostFamily || responders.has(response.guest)),
      )
      .map((response) =>
        response.hostFamily
          ? response
          : {
              ...response,
              ...(response.choices
                ? {
                    choices: Object.fromEntries(
                      Object.entries(response.choices).filter(([key]) =>
                        invited.has(key),
                      ),
                    ),
                  }
                : {}),
              attendance: Object.fromEntries(
                Object.entries(response.attendance).filter(([key]) =>
                  invited.has(key),
                ),
              ),
            },
      );
  }
  invitedHostFamily(event, household) {
    const family = hostFamilyMembers(this, household);
    return event.familyInvited
      ? family.filter(({ id }) => event.familyInvited.includes(id))
      : family;
  }
  totals(event, household) {
    const invited = this.eventAttendanceIds(event, household);
    const answers = this.eventResponses(event, household);
    const attendance = Object.assign({}, ...answers.map((r) => r.attendance));
    const familyResponse = this.get(
      "response",
      `${event.id}:host-family`,
      household,
    );
    const family = this.invitedHostFamily(event, household);
    return {
      invited: invited.size + (event.familyInvited ? family.length : 0),
      attending:
        [...invited].filter((key) => attendance[key] === "yes").length +
        family.filter(
          (member) => familyResponse?.attendance[member.id] === "yes",
        ).length,
      declined:
        [...invited].filter((key) => attendance[key] === "no").length +
        (event.familyInvited
          ? family.filter(({ id }) => familyResponse?.attendance[id] === "no")
              .length
          : 0),
      noResponse:
        [...invited].filter((key) => !attendance[key]).length +
        (event.familyInvited
          ? family.filter(({ id }) => !familyResponse?.attendance[id]).length
          : 0),
    };
  }
  menuView(event, household) {
    const answers = this.eventResponses(event, household);
    return event.menu.map((item) => ({
      ...item,
      claimed: answers.reduce((sum, r) => sum + (r.claims[item.id] || 0), 0),
    }));
  }
  guestTotals(event, household) {
    if (event.hideGuestTotals) return undefined;
    const { attending, invited } = this.totals(event, household);
    return { attending, invited };
  }
  guestEvent(event, session) {
    const guest = this.get("guest", session.guest, session.household);
    if (!guest || guest.deceased) fail(404, "Event not found.");
    const children = this.list("guest", session.household).filter(
      (g) =>
        !g.deceased && g.parent === guest.id && event.invited.includes(g.id),
    );
    const members = event.invited.includes(guest.id)
      ? [guest, ...children]
      : children;
    if (event.plusOnes?.includes(guest.id))
      members.push({
        id: "plus-one:" + guest.id,
        first:
          "Plus one for " + [guest.first, guest.last].filter(Boolean).join(" "),
        plusOneFor: guest.id,
      });
    const response = this.get(
      "response",
      `${event.id}:${guest.id}`,
      session.household,
    );
    const {
      invited,
      notes,
      reminders,
      familyInvited,
      plusOnes,
      inviterAssignments,
      ...safe
    } = event;
    return {
      ...safe,
      totals: this.guestTotals(event, session.household),
      menu: this.menuView(event, session.household),
      foodAllergies: eventFoodAllergies(this, event, session.household),
      members: members.map(
        ({ id, first, last, suffix, parent, plusOne, plusOneFor }) => ({
          ...(plusOne ? { plusOne: true } : {}),
          ...(plusOneFor ? { plusOneFor } : {}),
          id,
          first,
          last,
          suffix,
          parent,
        }),
      ),
      response: response
        ? {
            ...response,
            ...(response.choices
              ? {
                  choices: Object.fromEntries(
                    members
                      .filter(({ id }) => Object.hasOwn(response.choices, id))
                      .map(({ id }) => [id, response.choices[id]]),
                  ),
                }
              : {}),
            attendance: Object.fromEntries(
              members
                .filter((member) =>
                  Object.hasOwn(response.attendance, member.id),
                )
                .map((member) => [member.id, response.attendance[member.id]]),
            ),
          }
        : { version: 0, attendance: {}, claims: {} },
    };
  }
  hostFamilyEvent(event, household) {
    const {
      invited,
      notes,
      reminders,
      familyInvited,
      plusOnes,
      inviterAssignments,
      ...safe
    } = event;
    return {
      ...safe,
      hostFamily: true,
      members: this.invitedHostFamily(event, household),
      totals: this.totals(event, household),
      menu: this.menuView(event, household),
      response: this.get("response", `${event.id}:host-family`, household) || {
        version: 0,
        attendance: {},
        claims: {},
      },
    };
  }
  saveResponse(
    event,
    session,
    input,
    { partial = false, allowClosed = false, hostFamily = false } = {},
  ) {
    return this.transaction(() => {
      const current = this.get("event", event.id, session.household);
      if (
        !current ||
        (!hostFamily &&
          !this.canRSVP(current, session.household, session.guest))
      )
        fail(404, "Event not found.");
      const key = `${event.id}:${hostFamily ? "host-family" : session.guest}`,
        previous = this.get("response", key, session.household);
      if ((previous?.version || 0) !== input.version)
        fail(409, "Your RSVP changed on another device. Reload before saving.");
      if (
        !allowClosed &&
        current.deadline &&
        current.deadline < new Date().toISOString().slice(0, 10)
      )
        fail(409, "The RSVP deadline has passed. Responses are closed.");
      const members = hostFamily
          ? this.invitedHostFamily(current, session.household)
          : this.guestEvent(current, session).members,
        allowed = new Set(members.map((m) => m.id));
      if (
        !input.attendance ||
        typeof input.attendance !== "object" ||
        Array.isArray(input.attendance) ||
        Object.keys(input.attendance).some((key) => !allowed.has(key))
      )
        fail(400, "Invalid RSVP members.");
      const attendance = {};
      for (const member of members) {
        const choice =
          partial &&
          (input.attendance[member.id] === undefined ||
            input.attendance[member.id] === "")
            ? previous?.attendance[member.id]
            : input.attendance[member.id];
        if (partial && choice === undefined) continue;
        if (!["yes", "no"].includes(choice))
          fail(400, "Choose attendance for each invited person.");
        attendance[member.id] = choice;
      }
      for (const member of members)
        if (member.plusOneFor && attendance[member.plusOneFor] === "no")
          attendance[member.id] = "no";
      if (
        !input.claims ||
        typeof input.claims !== "object" ||
        Array.isArray(input.claims)
      )
        fail(400, "Invalid menu selections.");
      const submittedChoices = input.choices;
      const choiceItems = new Set(
        current.menu
          .filter(({ kind }) => kind === "choice")
          .map(({ id }) => id),
      );
      if (
        submittedChoices !== undefined &&
        (!submittedChoices ||
          typeof submittedChoices !== "object" ||
          Array.isArray(submittedChoices) ||
          Object.entries(submittedChoices).some(
            ([member, item]) =>
              !allowed.has(member) || (item !== "" && !choiceItems.has(item)),
          ))
      )
        fail(400, "Invalid menu choice.");
      const choices = {};
      for (const member of members) {
        const item =
          submittedChoices?.[member.id] ?? previous?.choices?.[member.id];
        if (attendance[member.id] === "yes" && choiceItems.has(item))
          choices[member.id] = item;
      }
      const claims = {},
        menu = this.menuView(current, session.household),
        attending = Object.values(attendance).includes("yes");
      for (const [itemId, quantity] of Object.entries(input.claims)) {
        if (
          !Number.isInteger(quantity) ||
          quantity < 0 ||
          quantity > 10000 ||
          !current.menu.some((m) => m.id === itemId && m.kind !== "choice")
        )
          fail(400, "Invalid menu quantity.");
      }
      for (const item of menu) {
        const desired = attending ? input.claims[item.id] || 0 : 0,
          old = previous?.claims[item.id] || 0;
        if (desired > old && item.claimed - old + desired > item.quantity)
          fail(
            409,
            "An item was just claimed. Refresh and choose an available quantity.",
          );
        if (desired) claims[item.id] = desired;
      }
      let customItems = input.customItems ?? previous?.customItems ?? [];
      if (!Array.isArray(customItems) || customItems.length > 20)
        fail(400, "Use up to 20 custom menu items.");
      if (!current.customItemsEnabled) {
        const previousItems = previous?.customItems || [];
        if (
          customItems.length &&
          JSON.stringify(customItems) !== JSON.stringify(previousItems)
        )
          fail(400, "Custom menu items are not enabled.");
        customItems = previousItems;
      }
      const custom = attending
        ? customItems.map((item) => {
            const name = text(item.name, 160, true),
              quantity = Number(item.quantity ?? 1);
            if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000)
              fail(400, "Choose a valid custom item quantity.");
            return { name, quantity };
          })
        : [];
      if (
        current.customItemsEnabled &&
        current.requireMenuSelectionForCustomItems &&
        !hostFamily &&
        !allowClosed &&
        !Object.keys(claims).length &&
        custom.some(
          (item) =>
            !(previous?.customItems || []).some(
              (saved) =>
                saved.name === item.name && saved.quantity === item.quantity,
            ),
        )
      )
        fail(400, "Select at least one menu item to add a custom item.");
      if (current.saveCustomItems)
        for (const item of custom) {
          const normalized = normalizeName(item.name);
          if (
            !this.list("menu-saved", session.household).some(
              (saved) => normalizeName(saved.name) === normalized,
            )
          )
            this.put("menu-saved", id(), session.household, {
              name: item.name,
              quantity: 1,
              kind: "potluck",
            });
        }
      this.put(
        "response",
        key,
        session.household,
        {
          event: event.id,
          guest: hostFamily ? "host-family" : session.guest,
          ...(hostFamily ? { hostFamily: true } : {}),
          attendance: hostFamily
            ? attendance
            : {
                ...Object.fromEntries(
                  Object.entries(previous?.attendance || {}).filter(
                    ([key]) =>
                      !allowed.has(key) &&
                      this.get("guest", key, session.household)?.deceased,
                  ),
                ),
                ...attendance,
              },
          claims,
          ...(Object.keys(choices).length || previous?.choices
            ? { choices }
            : {}),
          customItems: custom,
          updated: new Date().toISOString(),
        },
        previous?.version,
      );
      return hostFamily
        ? this.hostFamilyEvent(current, session.household)
        : this.guestEvent(current, session);
    });
  }
}
