import { deployment } from "./deployment-settings.js";
import { excludedAddressCategory } from "../integrations/anylist/convert.js";
import { householdDeletionStarted } from "./store-access.js";
import { accessFor } from "./guest-access.js";
import { autoAssociateContact } from "./personal-accounts.js";
import {
  outboundPlan,
  outboundPhase,
  contactRevision,
  sourceLinkId,
} from "./anylist-outbound.js";
import { mergeAnyListFields } from "./anylist-merge.js";
import { createHash, timingSafeEqual } from "node:crypto";
import { fail, id, text, normalizeName } from "./model.js";
import { foodTerms } from "./food-preferences.js";
import { addressInput } from "./addresses.js";
import { identityFor, guestContact } from "./guest-identities.js";

export function integrationHousehold(store, env) {
  if (!env.MEYER_HOST_EMAIL) return null;
  const host = store.one(
    "SELECT id,household FROM users WHERE role='host' AND email=?",
    String(env.MEYER_HOST_EMAIL).trim().toLowerCase(),
  );
  if (env.MEYER_HOUSEHOLD_ID && host?.household !== env.MEYER_HOUSEHOLD_ID)
    return null;
  if (!host || householdDeletionStarted(store, host.household)) return null;
  return host.household;
}
export function integrationCapabilities(store, env, household) {
  if (integrationHousehold(store, env) !== household) return {};
  return {
    anylist: true,
    anylistStatus: syncStatus(store, household),
    anylistConfigured: !!(
      (env.GITHUB_TOKEN || env.EVENTS_ACTIONS_TOKEN) &&
      env.ANYLIST_IMPORT_SECRET?.length >= 32
    ),
  };
}
export function sameSecret(value, expected) {
  if (
    typeof value !== "string" ||
    typeof expected !== "string" ||
    expected.length < 32
  )
    return false;
  const a = createHash("sha256").update(value).digest(),
    b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
export function syncStatus(store, household) {
  const job = store
    .list("anylist-job", household)
    .sort((a, b) => b.started - a.started)[0];
  if (!job) return { state: "idle" };
  return {
    id: job.id,
    state:
      ["running", "prepared", "writing"].includes(job.state) &&
      Date.now() > job.expires
        ? "expired"
        : ["prepared", "writing"].includes(job.state)
          ? "running"
          : job.state,
    added: job.added || 0,
    updated: job.updated || 0,
    skipped: job.skipped || 0,
    pushed: job.pushed || 0,
    ...(job.direction === "recipes" ? { mode: "recipes" } : {}),
  };
}
export async function startAnyListSync(
  store,
  env,
  household,
  fetcher = fetch,
  mode = "pull",
) {
  if (!["pull", "push", "both", "recipes"].includes(mode))
    fail(400, "Invalid sync mode.");
  if (integrationHousehold(store, env) !== household)
    fail(403, "This integration is unavailable.");
  if (!integrationCapabilities(store, env, household).anylistConfigured)
    fail(503, "AnyList is not configured for this household yet.");
  // Match Gatherings' operator setting names, but never dispatch its workflow.
  if (
    (env.GITHUB_WORKFLOW_REPOSITORY &&
      env.GITHUB_WORKFLOW_REPOSITORY !== "kasstmaster/events") ||
    (env.GITHUB_WORKFLOW_BRANCH &&
      env.GITHUB_WORKFLOW_BRANCH !== deployment.releaseBranch)
  )
    fail(
      503,
      `Set GITHUB_WORKFLOW_REPOSITORY to kasstmaster/events and GITHUB_WORKFLOW_BRANCH to ${deployment.releaseBranch} on the events Worker.`,
    );
  const tokenSetting = env.GITHUB_TOKEN
    ? "GITHUB_TOKEN"
    : "EVENTS_ACTIONS_TOKEN";
  const token = String(env[tokenSetting]).trim();
  if (!token || /\s|[\x22\x27]/.test(token))
    fail(
      503,
      `Save only the GitHub token value in the events Worker ${tokenSetting} secret, without Bearer, quotes or commands.`,
    );
  store.limit("anylist-sync:" + household, 6);
  const job = store.transaction(() => {
    if (syncStatus(store, household).state === "running")
      fail(409, "A contact sync is already running.");
    return store.put("anylist-job", id(), household, {
      state: "running",
      direction: mode,
      started: Math.max(
        Date.now(),
        ...store.list("anylist-job", household).map((job) => job.started + 1),
      ),
      expires: Date.now() + 15 * 60 * 1000,
      revision: contactRevision(store, household),
    });
  });
  let dispatchStatus = 0;
  try {
    const response = await fetcher(
      "https://api.github.com/repos/kasstmaster/events/actions/workflows/sync-meyer-anylist.yml/dispatches",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "events-contact-sync",
        },
        body: JSON.stringify({
          ref: deployment.releaseBranch,
          inputs: {
            sync_id: job.id,
            ...(mode === "recipes" ? { sync_mode: mode } : {}),
          },
        }),
        signal: AbortSignal.timeout(20000),
        // Cloudflare supports manual/follow only. Reject every redirect below.
        redirect: "manual",
      },
    );
    dispatchStatus = response.status;
    if (!response.ok) throw Error();
  } catch {
    store.put(
      "anylist-job",
      job.id,
      household,
      { ...job, state: "failed", dispatchStatus },
      job.version,
    );
    fail(
      503,
      dispatchStatus === 401
        ? `GitHub rejected contact sync (HTTP 401). Check the GitHub token saved in the events Worker ${tokenSetting} secret; it may be incorrect, expired or revoked.`
        : dispatchStatus === 403 || dispatchStatus === 404
          ? `GitHub denied contact sync. Give the events Worker ${tokenSetting} access to kasstmaster/events with Actions read/write; confirm the sync workflow is enabled.`
          : dispatchStatus === 422
            ? "GitHub could not dispatch contact sync. Confirm sync-meyer-anylist.yml is on Events main and accepts sync_id."
            : "Contact sync could not start. GitHub is unavailable or the request was blocked. Check sync status before trying again.",
    );
  }
  return syncStatus(store, household);
}
const personKey = (g) =>
  [g.first, g.last, g.suffix || ""].map(normalizeName).join("|");
function importMenuRecipes(store, household, job, input) {
  if (!Array.isArray(input.recipes) || input.recipes.length > 2000)
    fail(400, "Invalid AnyList menu import.");
  const sourceIds = new Set();
  let added = 0;
  let updated = 0;
  for (const recipe of input.recipes) {
    const source = text(recipe?.id, 200, true);
    if (sourceIds.has(source) || !Array.isArray(recipe.ingredients))
      fail(400, "Invalid AnyList menu import.");
    sourceIds.add(source);
    const key = sourceLinkId("menu-recipe", source);
    const previous = store.get("menu-saved", key, household);
    const dish = {
      name: text(recipe.name, 160, true),
      ingredients: foodTerms(recipe.ingredients),
      kind: "potluck",
      quantity: 1,
      manual: true,
      anyListRecipe: true,
    };
    if (
      previous &&
      Object.keys(dish).every(
        (field) =>
          JSON.stringify(previous[field]) === JSON.stringify(dish[field]),
      )
    )
      continue;
    store.put("menu-saved", key, household, dish, previous?.version);
    if (previous) updated++;
    else added++;
  }
  store.put(
    "anylist-job",
    job.id,
    household,
    { ...job, state: "complete", added, updated },
    job.version,
  );
  return syncStatus(store, household);
}

export function importAnyList(store, env, input, validateGuest) {
  const household = integrationHousehold(store, env);
  if (!household) fail(403, "This integration is unavailable.");
  if (input.phase) return outboundPhase(store, household, input);
  return store.transaction(() => {
    const job = store.get(
      "anylist-job",
      text(input.syncId, 100, true),
      household,
    );
    if (!job || job.expires < Date.now())
      fail(409, "Contact sync has expired.");
    if (job.state === "complete") return syncStatus(store, household);
    if (job.state !== "running") fail(409, "Start a new contact sync.");
    if (
      input.failed === true ||
      (job.direction !== "recipes" &&
        job.revision !== contactRevision(store, household))
    ) {
      store.put(
        "anylist-job",
        job.id,
        household,
        { ...job, state: input.failed ? "failed" : "conflict" },
        job.version,
      );
      return syncStatus(store, household);
    }
    if (job.direction === "recipes")
      return importMenuRecipes(store, household, job, input);
    if (!Array.isArray(input.addresses) || input.addresses.length > 2000)
      fail(400, "Invalid contact import.");
    if (
      input.addresses.reduce(
        (n, a) => n + (Array.isArray(a?.people) ? a.people.length : 0),
        0,
      ) > 10000
    )
      fail(400, "Contact import is too large.");
    const sourceIds = new Set();
    let added = 0,
      updated = 0,
      skipped = 0;
    for (const source of input.addresses) {
      const sourceId = text(source.id, 200, true);
      if (
        sourceIds.has(sourceId) ||
        !Array.isArray(source.people) ||
        source.people.length > 200
      )
        fail(400, "Invalid contact import.");
      sourceIds.add(sourceId);
      if (
        excludedAddressCategory(
          [source.label, source.lines].filter(Boolean).join(" - "),
        )
      )
        continue;
      const mapId = sourceLinkId("address", sourceId),
        mapping = store.get("anylist-link", mapId, household);
      let address = mapping && store.get("address", mapping.target, household);
      const incoming = addressInput({
        label: source.label,
        lines: source.lines || "",
      });
      if (!mapping) {
        const candidates = store
          .list("address", household)
          .filter(
            (a) =>
              normalizeName(a.label) === normalizeName(incoming.label) &&
              normalizeName(a.lines) === normalizeName(incoming.lines),
          );
        if (candidates.length > 1) {
          skipped += source.people.length;
          continue;
        }
        address = candidates[0];
        if (
          address &&
          store
            .list("anylist-link", household)
            .some((link) => link.target === address.id)
        ) {
          skipped += source.people.length;
          continue;
        }
      }
      const noAddress = mapping?.noAddress && !incoming.lines;
      const materializeAddress = mapping?.noAddress && !!incoming.lines;
      if (noAddress) address = { id: "", ...incoming };
      if (mapping && !address && !materializeAddress) {
        skipped += source.people.length;
        continue;
      }
      const reconciledAddress = mergeAnyListFields(
        materializeAddress ? mapping.baseline?.local || incoming : address,
        incoming,
        mapping?.baseline,
        ["label", "lines"],
      );
      const addressFields = addressInput(reconciledAddress.merged);
      if (!address)
        address = store.put("address", id(), household, addressFields);
      else if (
        mapping &&
        !noAddress &&
        ["label", "lines", "street", "city", "state", "zip"].some(
          (key) => address[key] !== addressFields[key],
        )
      ) {
        address = store.put(
          "address",
          address.id,
          household,
          {
            ...address,
            ...addressFields,
            notes: address.notes || "",
            phone: address.phone || "",
          },
          address.version,
        );
        updated++;
      }
      store.put(
        "anylist-link",
        mapId,
        household,
        {
          type: "address",
          source: sourceId,
          target: address.id,
          ...(noAddress ? { noAddress: true, guest: mapping.guest } : {}),
          baseline: reconciledAddress.baseline,
        },
        mapping?.version,
      );
      const people = new Map(),
        seen = new Set();
      // Adults precede children so the designated-adult invariant stays explicit.
      for (const person of [...source.people].sort(
        (a, b) => Number(!!a.parentId) - Number(!!b.parentId),
      )) {
        const external = text(person.id, 500, true);
        if (seen.has(external)) fail(400, "Duplicate imported contact.");
        seen.add(external);
        const parent = person.parentId ? people.get(person.parentId) : "";
        if (person.parentId && !parent) {
          skipped++;
          continue;
        }
        const linkId = sourceLinkId("person", external),
          link = store.get("anylist-link", linkId, household);
        let guest = link && store.get("guest", link.target, household);
        const fields = {
          first: text(person.first, 80, true),
          last: person.parentId
            ? guest?.last || ""
            : text(person.last || "", 80, true),
          phone: person.parentId
            ? ""
            : person.phoneUnsupported
              ? guest?.phone || ""
              : text(person.phone || "", 30),
          suffix: text(person.suffix || "", 30),
          address: address.id,
          parent,
        };
        if (!link) {
          const matches = store
            .list("guest", household)
            .filter(
              (g) =>
                g.address === address.id &&
                (g.parent || "") === parent &&
                personKey(g) === personKey(fields),
            );
          if (matches.length > 1) {
            skipped++;
            continue;
          }
          guest = matches[0];
          if (
            guest &&
            store
              .list("anylist-link", household)
              .some((link) => link.target === guest.id)
          ) {
            skipped++;
            continue;
          }
        }
        if (
          link &&
          (!guest ||
            (guest.address !== address.id &&
              !(materializeAddress && !guest.address)) ||
            (guest.parent || "") !== parent)
        ) {
          skipped++;
          continue;
        }
        const reconciled = mergeAnyListFields(guest, fields, link?.baseline, [
          "first",
          "last",
          "suffix",
          "phone",
        ]);
        Object.assign(fields, reconciled.merged);
        if (!guest) {
          guest = store.put(
            "guest",
            id(),
            household,
            validateGuest(fields, store, household),
          );
          identityFor(store, guest, household);
          guestContact(store, guest, household);
          added++;
        } else if (
          link &&
          (personKey(guest) !== personKey(fields) ||
            (guest.phone || "") !== fields.phone ||
            guest.address !== address.id)
        ) {
          guest = store.put(
            "guest",
            guest.id,
            household,
            validateGuest({ ...guest, ...fields }, store, household, guest),
            guest.version,
          );
          if (materializeAddress) accessFor(store, guest, household);
          updated++;
        }
        autoAssociateContact(store, guest, household);
        store.put(
          "anylist-link",
          linkId,
          household,
          {
            type: "person",
            source: external,
            target: guest.id,
            baseline: reconciled.baseline,
          },
          link?.version,
        );
        people.set(external, guest.id);
      }
    }
    if (input.prepare === true && ["both", "push"].includes(job.direction)) {
      const groupId = text(input.groupId, 100, true);
      if (!/^[a-zA-Z0-9-]+$/.test(groupId))
        fail(400, "Invalid AnyList category group.");
      const protectedRecords = input.protectedRecords || {};
      for (const key of ["addresses", "people"]) {
        if (
          protectedRecords[key] !== undefined &&
          (!Array.isArray(protectedRecords[key]) ||
            protectedRecords[key].length > 20000 ||
            protectedRecords[key].some(
              (value) =>
                typeof value !== "string" || !value || value.length > 200,
            ))
        )
          fail(400, "Invalid protected AnyList records.");
      }
      const outbound = outboundPlan(
        store,
        household,
        input.addresses,
        groupId,
        protectedRecords,
      );
      store.put(
        "anylist-job",
        job.id,
        household,
        {
          ...job,
          state: "prepared",
          added,
          updated,
          skipped,
          revision: contactRevision(store, household),
          outbound,
        },
        job.version,
      );
      return { state: "prepared", addresses: outbound.addresses };
    }
    store.put(
      "anylist-job",
      job.id,
      household,
      { ...job, state: "complete", added, updated, skipped },
      job.version,
    );
    return syncStatus(store, household);
  });
}
