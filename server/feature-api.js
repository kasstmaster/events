import { householdDeletionStarted } from "./store-access.js";
import { assertInheritanceTarget } from "./platform-access.js";
import { hostFamilyMembers } from "./host-family.js";
import { hostOnlyMode } from "./host-model.js";
import { recipientHouseholdID } from "./public-invitations.js";
import {
  displayCardMedia,
  mediaPath,
  sendDisplayMedia,
} from "./display-media.js";
import { accessFor } from "./guest-access.js";
import { fail, text, id, normalizeName } from "./model.js";
import {
  uiConfig,
  hostUI,
  effectiveUI,
  cardInput,
  safeEvent,
} from "./features.js";
import { resolveUI, layouts } from "../public/ui-system.js";
import { deletionSummary, requestDeletion } from "./account-deletion.js";
function invitationTargets(input) {
  if (
    !input ||
    !Array.isArray(input.guestIds) ||
    !input.guestIds.length ||
    input.guestIds.length > 10000 ||
    new Set(input.guestIds).size !== input.guestIds.length
  )
    fail(400, "Choose one or more contacts.");
}
function changeEventInvitations(
  store,
  household,
  event,
  guestIds,
  expected,
  uninvite,
  validateInvited,
  plusOnes = [],
) {
  if (event.version !== expected)
    fail(
      409,
      "Event changed. Review the event list before changing invitations.",
    );
  const available = new Set(
    store
      .list("guest", household)
      .filter((g) => !g.deceased)
      .map((g) => g.id),
  );
  const family = hostFamilyMembers(store, household);
  const familyIds = new Set(family.map(({ id }) => id));
  if (guestIds.some((key) => !available.has(key) && !familyIds.has(key)))
    fail(400, "Choose contacts in your household.");
  const selected = new Set(guestIds);
  const selectedFamily = guestIds.filter((key) => familyIds.has(key));
  const oldFamily = event.familyInvited || [];
  let familyInvited = oldFamily;
  if (selectedFamily.length) {
    const changedFamily = new Set(oldFamily);
    if (!event.familyInvited) {
      const response = store.get(
        "response",
        `${event.id}:host-family`,
        household,
      );
      for (const person of family)
        if (response?.attendance[person.id]) changedFamily.add(person.id);
    }
    for (const key of selectedFamily) {
      if (uninvite) changedFamily.delete(key);
      else changedFamily.add(key);
    }
    familyInvited = [...changedFamily];
    const response = store.get(
      "response",
      `${event.id}:host-family`,
      household,
    );
    if (uninvite && response) {
      const attendance = Object.fromEntries(
        Object.entries(response.attendance).filter(([key]) =>
          changedFamily.has(key),
        ),
      );
      const attending = Object.values(attendance).includes("yes");
      store.put("response-history", id(), household, {
        event: event.id,
        response,
        removed: Object.keys(response.attendance).filter(
          (key) => !changedFamily.has(key),
        ),
        reason: "uninvited",
        archivedAt: new Date().toISOString(),
      });
      store.put(
        "response",
        response.id,
        household,
        {
          ...response,
          attendance,
          ...(response.choices
            ? {
                choices: Object.fromEntries(
                  Object.entries(response.choices).filter(([key]) =>
                    Object.hasOwn(attendance, key),
                  ),
                ),
              }
            : {}),
          claims: attending ? response.claims : {},
          customItems: attending ? response.customItems : [],
        },
        response.version,
      );
    }
  }
  const invited = uninvite
    ? event.invited.filter((key) => !selected.has(key))
    : [
        ...new Set([
          ...event.invited,
          ...guestIds.filter((key) => available.has(key)),
        ]),
      ];
  validateInvited(invited, store, household, event, {
    allowRecordedRemovals: uninvite,
  });
  const retained = new Set(invited);
  const previousPlusOnes = event.plusOnes || [];
  if (
    plusOnes.some((key) => {
      const guest = store.get("guest", key, household);
      return (
        !selected.has(key) ||
        !available.has(key) ||
        guest?.parent ||
        guest?.plusOne
      );
    })
  )
    fail(400, "Choose plus ones for selected adult guests.");
  const nextPlusOnes = [...new Set([...previousPlusOnes, ...plusOnes])].filter(
    (key) => retained.has(key),
  );
  const plusOnesAdded = nextPlusOnes.filter(
    (key) => !previousPlusOnes.includes(key),
  ).length;
  const removed = new Set(event.invited.filter((key) => !retained.has(key)));
  if (removed.size) {
    const responders = new Set(
      store
        .eventRSVPAdults({ ...event, invited }, household)
        .map(({ id }) => id),
    );
    for (const response of store
      .list("response", household)
      .filter((r) => r.event === event.id && !r.hostFamily)) {
      const responderRemoved =
        !responders.has(response.guest) &&
        (removed.has(response.guest) ||
          Object.keys(response.attendance).some((key) => removed.has(key)));
      const affected =
        responderRemoved ||
        Object.keys(response.attendance).some((key) => removed.has(key));
      if (!affected) continue;
      store.put("response-history", id(), household, {
        event: event.id,
        guest: response.guest,
        response,
        removed: [...removed],
        reason: "uninvited",
        archivedAt: new Date().toISOString(),
      });
      if (responderRemoved)
        store.put(
          "response",
          response.id,
          household,
          {
            event: event.id,
            guest: response.guest,
            attendance: {},
            claims: {},
            customItems: [],
            uninvited: true,
            updated: new Date().toISOString(),
          },
          response.version,
        );
      else {
        const attendance = Object.fromEntries(
          Object.entries(response.attendance).filter(
            ([key]) => !removed.has(key),
          ),
        );
        const attending = Object.values(attendance).includes("yes");
        store.put(
          "response",
          response.id,
          household,
          {
            ...response,
            attendance,
            ...(response.choices
              ? {
                  choices: Object.fromEntries(
                    Object.entries(response.choices).filter(([key]) =>
                      Object.hasOwn(attendance, key),
                    ),
                  ),
                }
              : {}),
            claims: attending ? response.claims : {},
            customItems: attending ? response.customItems : [],
          },
          response.version,
        );
      }
    }
  }
  const familyChanged = uninvite
    ? family.filter(
        ({ id }) =>
          !familyInvited.includes(id) &&
          (event.familyInvited ? oldFamily.includes(id) : selected.has(id)),
      ).length
    : familyInvited.filter((key) => !oldFamily.includes(key)).length;
  const changed =
    Math.abs(invited.length - event.invited.length) + familyChanged;
  const saved =
    changed ||
    selectedFamily.length ||
    nextPlusOnes.length !== previousPlusOnes.length
      ? store.put(
          "event",
          event.id,
          household,
          {
            ...event,
            invited,
            ...(removed.size && event.inviterAssignments
              ? {
                  inviterAssignments: Object.fromEntries(
                    Object.entries(event.inviterAssignments).filter(([key]) =>
                      retained.has(key),
                    ),
                  ),
                }
              : {}),
            ...(nextPlusOnes.length || event.plusOnes
              ? { plusOnes: nextPlusOnes }
              : {}),
            ...(selectedFamily.length ? { familyInvited } : {}),
          },
          expected,
        )
      : event;
  return {
    id: saved.id,
    version: saved.version,
    [uninvite ? "removed" : "added"]: changed,
    ...(plusOnesAdded ? { plusOnesAdded } : {}),
  };
}
export async function featureAPI({
  path,
  url,
  method,
  req,
  res,
  store,
  session,
  requireRole,
  body,
  version,
  json,
  validateEvent,
  validateInvited,
  env,
}) {
  const owned = (kind, key, household = session.household) => {
    const record = store.get(kind, key, household);
    if (!record) fail(404, "Record not found.");
    return record;
  };
  if (path === "/api/host/saved-menu") {
    requireRole("host");
    if (method !== "POST") fail(405, "Method not allowed.");
    const input = await body(req);
    const household = session.household;
    const [dish] = validateEvent(
      {
        title: "Saved dish",
        invited: [],
        menu: [{ ...input, id: undefined, quantity: 1 }],
      },
      store,
      household,
    ).menu;
    const saved = store.transaction(() => {
      const existing = store
        .list("menu-saved", household)
        .find((item) => normalizeName(item.name) === normalizeName(dish.name));
      if (existing) fail(409, "A dish with this name is already saved.");
      const { id: key, ...data } = dish;
      return store.put("menu-saved", key, household, { ...data, manual: true });
    });
    json(res, saved, 201);
    return true;
  }
  const eventTemplate = path.match(
    /^\/api\/host\/event-templates(?:\/([a-zA-Z0-9-]+))?$/,
  );
  if (eventTemplate) {
    requireRole("host");
    const household = session.household;
    const key = eventTemplate[1];
    if (method === "GET" && key) {
      json(res, owned("event-template", key));
      return true;
    }
    if (method === "POST" && !key) {
      const input = await body(req);
      const name = text(input.name, 160, true);
      const saved = store.transaction(() => {
        const event = owned("event", text(input.event, 80, true));
        if (event.version !== version(req))
          fail(409, "The event changed. Reopen it before saving a template.");
        const templates = store.list("event-template", household);
        if (templates.length >= 50) fail(409, "Use up to 50 event templates.");
        if (
          templates.some(
            (template) => normalizeName(template.name) === normalizeName(name),
          )
        )
          fail(409, "An event template with this name already exists.");
        const fields = [
          "title",
          "description",
          "information",
          "secondaryInformation",
          "secondaryInformationTitle",
          "time",
          "address",
          "icon",
          "design",
          "appearanceMode",
          "ui",
          "template",
          "menu",
          "hideGuestTotals",
          "customItemsEnabled",
          "requireMenuSelectionForCustomItems",
          "saveCustomItems",
          "rsvpConfirmation",
          "uploadURL",
          "viewURL",
          "registries",
          "informationLayout",
        ];
        const details = Object.fromEntries(
          fields
            .filter((field) => Object.hasOwn(event, field))
            .map((field) => [field, event[field]]),
        );
        return store.put("event-template", id(), household, { name, details });
      });
      json(res, { id: saved.id, name: saved.name }, 201);
      return true;
    }
    fail(405, "Method not allowed.");
  }
  const tableTemplate = path.match(
    /^\/api\/host\/table-templates(?:\/([a-zA-Z0-9-]+))?$/,
  );
  if (tableTemplate) {
    requireRole("host");
    const household = session.household,
      key = tableTemplate[1];
    if (method === "GET" && !key) {
      json(res, store.list("table-template", household));
      return true;
    }
    if ((method === "POST" && !key) || (method === "PUT" && key)) {
      const input = await body(req);
      const record = {
        name: text(input.name, 160, true),
        menu: validateEvent(
          { title: "Table template", invited: [], menu: input.menu },
          store,
          household,
        ).menu,
      };
      const saved = store.transaction(() => {
        if (key) owned("table-template", key);
        else if (store.list("table-template", household).length >= 50)
          fail(409, "Use up to 50 table templates.");
        return store.put(
          "table-template",
          key || id(),
          household,
          record,
          key ? version(req) : undefined,
        );
      });
      json(res, saved, key ? 200 : 201);
      return true;
    }
    if (method === "DELETE" && key) {
      store.transaction(() => {
        owned("table-template", key);
        store.remove("table-template", key, household, version(req));
      });
      json(res, { ok: true });
      return true;
    }
    fail(405, "Method not allowed.");
  }
  if (path === "/api/host/events/invitations" && method === "POST") {
    requireRole("host");
    const input = await body(req);
    invitationTargets(input);
    if (
      !["invite", "uninvite"].includes(input.action) ||
      (input.plusOnes !== undefined &&
        (input.action !== "invite" ||
          !Array.isArray(input.plusOnes) ||
          input.plusOnes.length > input.guestIds.length)) ||
      !Array.isArray(input.events) ||
      !input.events.length ||
      input.events.length > 100 ||
      new Set(input.events.map((e) => e?.id)).size !== input.events.length ||
      input.events.some(
        (e) =>
          !e ||
          typeof e.id !== "string" ||
          !Number.isSafeInteger(e.version) ||
          e.version < 1,
      )
    )
      fail(400, "Choose events with their current versions.");
    const results = store.transaction(() =>
      input.events.map((event) =>
        changeEventInvitations(
          store,
          session.household,
          owned("event", event.id),
          input.guestIds,
          event.version,
          input.action === "uninvite",
          validateInvited,
          input.plusOnes,
        ),
      ),
    );
    json(res, {
      events: results,
      added: results.reduce((n, e) => n + (e.added || 0), 0),
      removed: results.reduce((n, e) => n + (e.removed || 0), 0),
      ...(input.plusOnes?.length
        ? {
            plusOnesAdded: results.reduce(
              (n, e) => n + (e.plusOnesAdded || 0),
              0,
            ),
          }
        : {}),
    });
    return true;
  }
  const inviterMatch = path.match(
    /^\/api\/host\/events\/([a-zA-Z0-9-]+)\/invited-by$/,
  );
  if (inviterMatch) {
    requireRole("host");
    if (method !== "PUT") fail(405, "Method not allowed.");
    const input = await body(req);
    invitationTargets(input);
    const household = session.household;
    const saved = store.transaction(() => {
      const event = owned("event", inviterMatch[1]);
      const invited = new Set(store.activeEventInvitees(event, household));
      if (
        input.guestIds.some(
          (key) => !invited.has(key) || !store.get("guest", key, household),
        )
      )
        fail(400, "Select guests invited to this event.");
      if (
        input.inviter !== "" &&
        !hostFamilyMembers(store, household).some(
          ({ id }) => id === input.inviter,
        )
      )
        fail(
          400,
          "Choose a member of My Family or leave the guests unassigned.",
        );
      const assignments = new Map(
        Object.entries(event.inviterAssignments || {}),
      );
      for (const guest of input.guestIds) {
        if (input.inviter) assignments.set(guest, input.inviter);
        else assignments.delete(guest);
      }
      return store.put(
        "event",
        event.id,
        household,
        {
          ...event,
          inviterAssignments: Object.fromEntries(assignments),
        },
        version(req),
      );
    });
    json(res, { id: saved.id, version: saved.version });
    return true;
  }
  const inviteMatch = path.match(
    /^\/api\/host\/events\/([^/]+)\/(invite|uninvite)-guests$/,
  );
  if (inviteMatch && method === "POST") {
    requireRole("host");
    const input = await body(req),
      expected = version(req);
    invitationTargets(input);
    const result = store.transaction(() =>
      changeEventInvitations(
        store,
        session.household,
        owned("event", inviteMatch[1]),
        input.guestIds,
        expected,
        inviteMatch[2] === "uninvite",
        validateInvited,
      ),
    );
    json(res, result);
    return true;
  }
  if (path === "/api/interface" && method === "GET") {
    json(res, {
      ui: effectiveUI(store),
      version: store.get("ui", "defaults", "platform")?.version || 0,
    });
    return true;
  }
  if (path === "/api/admin/households" && method === "GET") {
    requireRole("admin");
    json(
      res,
      store
        .all("SELECT household FROM users WHERE role='host'")
        .filter((h) => !householdDeletionStarted(store, h.household))
        .map((h) => {
          const record = store.household(h.household);
          return {
            id: record.id,
            name: record.name,
            events: store
              .list("event", record.id)
              .map((e) => ({ id: e.id, title: e.title })),
          };
        }),
    );
    return true;
  }
  if (path === "/api/admin/defaults") {
    requireRole("admin");
    const record = store.get("ui", "defaults", "platform");
    if (method === "GET") {
      json(res, {
        ui: resolveUI(record),
        overrides: record || {},
        version: record?.version || 0,
        layouts,
      });
      return true;
    }
    if (method === "PUT") {
      const input = await body(req),
        expected = version(req);
      const saved = store.transaction(() => {
        const current = store.get("ui", "defaults", "platform");
        if ((current?.version || 0) !== expected)
          fail(409, "Defaults changed. Reload before saving.");
        const next = uiConfig(input);
        if (
          JSON.stringify(current?.design || {}) !== JSON.stringify(next.design)
        ) {
          for (const household of store.all(
            "SELECT id,household FROM records WHERE kind='household'",
          )) {
            const existing = store.household(household.id);
            const preserved = effectiveUI(store, existing).design;
            store.put(
              "household",
              existing.id,
              existing.id,
              { ...existing, design: preserved },
              existing.version,
            );
          }
        }
        return store.put("ui", "defaults", "platform", next, current?.version);
      });
      json(res, saved);
      return true;
    }
  }
  if (
    ["/api/admin/preview", "/api/host/preview"].includes(path) &&
    method === "POST"
  ) {
    // Preview reads use POST only to keep selected identifiers out of URLs; nothing is persisted.
    const hostPreview = path === "/api/host/preview";
    requireRole("admin");
    const input = await body(req);
    if (hostPreview && input.household && input.household !== session.household)
      fail(404, "Household not found.");
    const householdId = hostPreview
      ? session.household
      : text(input.household, 100, true);
    const household = owned("household", householdId, householdId);
    const events = store
      .list("event", household.id)
      .filter((e) => !input.event || e.id === input.event)
      .map((e) => ({
        ...safeEvent(e),
        invited: undefined,
        totals: store.guestTotals(e, household.id),
        menu: store.menuView(e, household.id),
        members: [
          { id: "preview", first: "Preview", last: "Guest", suffix: "" },
        ],
        response: { version: 0, attendance: {}, claims: {} },
        ui: effectiveUI(store, household, e),
      }));
    json(res, {
      household: store.publicHousehold(household.slug),
      events,
      guest: { first: "Preview", last: "Guest" },
      defaults: effectiveUI(store).design,
      ui: effectiveUI(store, household),
      preview: true,
    });
    return true;
  }
  const editor = path.match(
    /^\/api\/(admin|host)\/interface\/(household|event)\/([a-zA-Z0-9-]+)$/,
  );
  if (editor) {
    requireRole("host");
    if (editor[1] !== "host")
      fail(403, "Administrators edit page defaults only.");
    const kind = editor[2],
      key = editor[3];
    const household = session.household;
    if (!household) fail(404, "Record not found.");
    const record = owned(kind, key, household);
    if (method === "GET") {
      json(res, {
        record,
        ui: effectiveUI(
          store,
          store.household(household),
          kind === "event" ? record : undefined,
        ),
        inherited:
          kind === "household"
            ? effectiveUI(store)
            : effectiveUI(store, store.household(household)),
        overrides: record.ui || {},
        version: record.version,
      });
      return true;
    }
    if (method === "PUT") {
      const input = await body(req);
      let saved = { ...record, ui: hostUI(input.ui, record.ui) };
      saved.design = input.resetDesign
        ? {}
        : { ...record.design, ...saved.ui.design };
      saved.ui.design = {};
      if (input.content) {
        if (kind === "household")
          saved = {
            ...saved,
            name: text(input.content.name ?? record.name, 100, true),
          };
        else
          saved = {
            ...validateEvent(
              { ...record, ...input.content },
              store,
              household,
              record,
            ),
            ui: saved.ui,
            design: saved.design,
          };
      }
      json(res, store.put(kind, key, household, saved, version(req)));
      return true;
    }
  }
  const deletion = path.match(
    /^\/api\/admin\/hosts\/([a-zA-Z0-9-]+)\/deletion$/,
  );
  if (deletion) {
    requireRole("admin");
    if (method === "GET") {
      const summary = deletionSummary(store, deletion[1]);
      json(res, {
        ...summary,
        householdVersion: store.household(summary.household)?.version,
      });
      return true;
    }
    if (method === "POST") {
      const input = await body(req);
      const target = deletionSummary(store, deletion[1]);
      assertInheritanceTarget(store, session, deletion[1], target.household);
      requireRole("admin");
      json(res, requestDeletion(store, deletion[1], input), 202);
      return true;
    }
  }
  const cardLibrary =
    /^(admin\/templates|host\/(?:cards|private-templates|shared-templates))(?:\/([a-zA-Z0-9-]+))?$/;
  const artwork = path.startsWith(mediaPath + "card-library/")
    ? path
        .slice((mediaPath + "card-library/").length)
        .match(/^(.+)\/(card-artwork|card-image-\d+)\/([A-Za-z0-9_-]{43})$/)
    : null;
  const library = cardLibrary.exec(artwork ? artwork[1] : path.slice(5));
  if (library && (artwork || path.startsWith("/api/"))) {
    const admin = library[1] === "admin/templates";
    const shared = library[1] === "host/shared-templates";
    requireRole(admin ? "admin" : "host");
    const kind =
        admin || shared
          ? "template"
          : library[1] === "host/cards"
            ? "card"
            : "private-template",
      household = admin || shared ? "platform" : session.household,
      key = library[2],
      existing = key
        ? shared
          ? store.get("template", key, "platform") ||
            owned("host-shared-template", key, "platform")
          : owned(kind, key, household)
        : null;
    if (method === "GET" && artwork) {
      sendDisplayMedia(req, res, existing, artwork[2], artwork[3]);
      return true;
    }
    if (method === "GET") {
      const records = key
        ? existing
        : shared
          ? [
              ...store.list("template", "platform"),
              ...store.list("host-shared-template", "platform"),
            ]
          : store.list(kind, household);
      json(
        res,
        !key && url.searchParams.get("view") === "gallery"
          ? records.map((card) => ({
              ...displayCardMedia(
                card,
                "card-library/" + library[1] + "/" + card.id,
              ),
              libraryPath: "/api/" + library[1] + "/" + card.id,
            }))
          : records,
      );
      return true;
    }
    if (shared || artwork) fail(405, "Method not allowed.");
    if ((method === "POST" && !key) || (method === "PUT" && key)) {
      const input = await body(req);
      let record = cardInput({ ...existing, ...input });
      if (kind === "card") {
        const eventId = input.event ?? existing?.event,
          recipientId = input.recipient ?? existing?.recipient,
          event = eventId
            ? owned("event", text(eventId, 100), household)
            : null,
          recipient = recipientId
            ? owned("guest", text(recipientId, 100), household)
            : null;
        const address = recipient?.address
          ? owned("address", recipient.address, household)
          : null;
        record = {
          ...record,
          event: event?.id || "",
          recipient: recipient?.id || "",
          context: {
            household: existing?.context?.household || {
              name: store.household(household).name,
            },
            event:
              existing?.event === (event?.id || "") && existing?.context?.event
                ? existing.context.event
                : event
                  ? Object.fromEntries(
                      [
                        "title",
                        "description",
                        "date",
                        "time",
                        "address",
                        "deadline",
                      ].map((k) => [k, event[k]]),
                    )
                  : {},
            recipient: recipient
              ? {
                  ...(existing?.recipient === recipient.id &&
                  existing?.context?.recipient
                    ? existing.context.recipient
                    : {
                        name: [
                          recipient.first,
                          ...(recipient.parent
                            ? []
                            : [recipient.last, recipient.suffix]),
                        ]
                          .filter(Boolean)
                          .join(" "),
                        first: recipient.first,
                        last: recipient.parent ? "" : recipient.last,
                        address: address?.lines || "",
                      }),
                  householdName:
                    (existing?.recipient === recipient.id &&
                      existing?.context?.recipient?.householdName) ||
                    address?.label ||
                    [recipient.first, recipient.last, recipient.suffix]
                      .filter(Boolean)
                      .join(" "),
                  ...([
                    ...record.elements,
                    ...(record.rsvpCard?.elements || []),
                  ].some((e) => e.field === "recipient.inviteCode")
                    ? {
                        inviteCode: hostOnlyMode(env)
                          ? recipientHouseholdID(
                              store,
                              household,
                              recipient.id,
                              true,
                            ).shortCode || ""
                          : existing?.recipient === recipient.id &&
                              existing?.context?.recipient?.inviteCode
                            ? existing.context.recipient.inviteCode
                            : accessFor(store, recipient, household).code,
                      }
                    : { inviteCode: undefined }),
                }
              : {},
          },
          sourceTemplate: text(input.sourceTemplate ?? "", 100),
        };
      }
      const stored = store.transaction(() => {
        const templateID = key || id();
        const published =
          kind === "private-template" &&
          (input.shared ?? existing?.shared) === true;
        const saved = store.put(
          kind,
          templateID,
          household,
          kind === "private-template"
            ? { ...record, shared: published }
            : record,
          key ? version(req) : undefined,
        );
        if (kind === "private-template") {
          const mirror = store.get(
            "host-shared-template",
            templateID,
            "platform",
          );
          if (published)
            store.put(
              "host-shared-template",
              templateID,
              "platform",
              record,
              mirror?.version,
            );
          else if (mirror)
            store.remove(
              "host-shared-template",
              templateID,
              "platform",
              mirror.version,
            );
        }
        return saved;
      });
      json(res, stored, key ? 200 : 201);
      return true;
    }
    if (method === "DELETE" && key) {
      if (
        admin &&
        store.one(
          "SELECT id FROM records WHERE kind='event' AND json_extract(body,'$.template')=? LIMIT 1",
          key,
        )
      )
        fail(409, "This template is in use.");
      store.transaction(() => {
        store.remove(kind, key, household, version(req));
        if (kind === "private-template") {
          const mirror = store.get("host-shared-template", key, "platform");
          if (mirror)
            store.remove(
              "host-shared-template",
              key,
              "platform",
              mirror.version,
            );
        }
      });
      json(res, { ok: true });
      return true;
    }
  }
  return false;
}
