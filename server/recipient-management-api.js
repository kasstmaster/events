import { saveContactSex } from "./family-relationships.js";
import { sha256Hex } from "./digests.js";
import { hostOnlyMode } from "./host-model.js";
import { randomBytes } from "node:crypto";
import { fail, id } from "./model.js";
import {
  publicInvitationsEnabled,
  recipientHouseholdID,
  reserveShortHouseholdID,
  groupFor,
} from "./public-invitations.js";
import { isolatedAddressBook } from "./recipient-isolation.js";
import { auditAccount } from "./account-management.js";
export async function recipientManagementAPI(ctx) {
  const {
    path,
    method,
    req,
    res,
    store,
    env,
    session,
    requireRole,
    body,
    json,
    validateGuest,
  } = ctx;
  if (
    !["/api/host/recipient-access", "/api/host/contact-children"].includes(path)
  )
    return false;
  if (!publicInvitationsEnabled(env)) fail(404, "Page not found.");
  requireRole("host");
  if (!isolatedAddressBook(store, session.household))
    fail(409, "Prepare the independent Address Book first.");
  if (method !== "POST") fail(405, "Method not allowed.");
  const input = await body(req),
    household = session.household;
  if (path === "/api/host/recipient-access") {
    const short = hostOnlyMode(env);
    const current = recipientHouseholdID(store, household, input.guest, short);
    if (!input.operation || input.operation === "inspect") {
      json(res, {
        householdID: short ? current.shortCode || "" : current.code,
        version: current.version,
        revoked: !!current.revoked,
      });
      return true;
    }
    if (
      !["revoke", "rotate"].includes(input.operation) ||
      input.confirm !== true
    )
      fail(400, "Confirm the recipient access change.");
    const result = store.transaction(() => {
      const row = store.get("invitation-household", current.id, household);
      if (row.version !== input.version)
        fail(409, "Recipient access changed. Review the current ID.");
      const old = store.get(
        "invitation-household-index",
        sha256Hex(row.code.replaceAll("-", "")),
        household,
      );
      if (old)
        store.remove(
          "invitation-household-index",
          old.id,
          household,
          old.version,
        );
      const code =
        input.operation === "rotate"
          ? randomBytes(16)
              .toString("hex")
              .toUpperCase()
              .match(/.{4}/g)
              .join("-")
          : row.code;
      const next = store.put(
        "invitation-household",
        row.id,
        household,
        {
          ...row,
          code,
          ...(short && input.operation === "rotate"
            ? { shortCode: reserveShortHouseholdID(store, household, row.id) }
            : {}),
          generation: row.generation + 1,
          revoked: input.operation === "revoke",
        },
        row.version,
      );
      if (!next.revoked)
        store.put(
          "invitation-household-index",
          sha256Hex(code.replaceAll("-", "")),
          household,
          { group: row.id },
        );
      auditAccount(
        store,
        session.user,
        input.guest,
        "recipient-access-" + input.operation,
        ["household-id"],
      );
      return {
        householdID: short ? next.shortCode || "" : next.code,
        version: next.version,
        revoked: !!next.revoked,
      };
    });
    json(res, result);
    return true;
  }
  const address = input.address || "",
    adult = store
      .list("guest", household)
      .find(
        (person) =>
          !person.parent &&
          (address ? person.address === address : person.id === input.adult),
      );
  if (!adult || (address && !store.get("address", address, household)))
    fail(400, "Choose a shared address with an adult contact.");
  if (
    !Array.isArray(input.children) ||
    !input.children.length ||
    input.children.length > 100
  )
    fail(400, "Add between one and 100 children.");
  const result = store.transaction(() => {
    const used = new Set();
    return input.children.map((value) => {
      if (value.id && used.has(value.id)) fail(400, "Duplicate child.");
      if (value.id) used.add(value.id);
      const existing = value.id && store.get("guest", value.id, household);
      if (
        value.id &&
        (!existing?.parent ||
          groupFor(store, household, existing.parent).key !==
            groupFor(store, household, adult.id).key)
      )
        fail(404, "Child unavailable.");
      if (!existing && adult.deceased)
        fail(400, "Choose a current adult for new children.");
      const parent = existing?.parent || adult.id;
      const next = validateGuest(
        {
          ...(existing || {}),
          first: value.first,
          last: "",
          phone: "",
          suffix: value.suffix || "",
          foodPreferences: value.foodPreferences ?? existing?.foodPreferences,
          deceased: value.deceased ?? existing?.deceased,
          parent,
          address,
          plusOne: existing?.plusOne === true,
        },
        store,
        household,
        existing,
      );
      const saved = store.put(
        "guest",
        existing?.id || id(),
        household,
        next,
        existing ? value.version : undefined,
      );
      if (session.role !== "host") {
        if (value.sex !== undefined)
          fail(403, "Only the host can edit this field.");
        return saved;
      }
      return {
        ...saved,
        sex: saveContactSex(store, household, saved.id, value.sex),
      };
    });
  });
  json(res, { children: result });
  return true;
}
