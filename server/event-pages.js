import { hostFamilyMembers } from "./host-family.js";
import { randomToken } from "./tokens.js";
import { sha256Hex } from "./digests.js";
import { hostOnlyMode } from "./host-model.js";
import { isolatedAddressBook } from "./recipient-isolation.js";
import { fail, id, text, image } from "./model.js";
import { webURL } from "./features.js";
import { addressEvent } from "./address-rsvp.js";
import { informationInput } from "../public/event-information.js";
import {
  publicInvitationsEnabled,
  resolvePublicEvent,
  publicEventReference,
  authorizedRecipient,
} from "./public-invitations.js";
const hash = sha256Hex,
  unavailable = () => fail(404, "Page unavailable.");
export function eventPages(store, event, household) {
  return store
    .list("event-page", household)
    .filter((p) => p.event === event.id && !p.archived)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}
export const pageMetadata = (page) => ({
  id: page.id,
  title: page.title,
  position: page.position,
});
export function publicEventPages(store, event, household) {
  return eventPages(store, event, household)
    .filter((p) => p.audience === "public")
    .map(pageMetadata);
}
export function eventPerson(store, event, household, key) {
  const guest = store.get("guest", key, household);
  if (guest && !guest.deceased && event.invited.includes(key)) return guest;
  return (
    store
      .get("host-family-roster", "family:" + household, household)
      ?.members.find((m) => m.rsvpID === key && !m.archived) ||
    hostFamilyMembers(store, household).find((m) => m.id === key) ||
    null
  );
}
function roleCatalog(
  store,
  event,
  household,
  pages = eventPages(store, event, household),
) {
  const saved = store.get("event-roles", event.id, household);
  const roles = new Map((saved?.roles || []).map((role) => [role.id, role]));
  const legacy = (key) => {
    if (!roles.has(key)) roles.set(key, { id: key, name: key, members: [] });
    return roles.get(key);
  };
  for (const page of pages) for (const key of page.roles || []) legacy(key);
  const managed = new Set((saved?.roles || []).map((role) => role.id));
  for (const row of store.list("event-person-roles", household))
    if (row.event === event.id)
      for (const key of row.roles)
        if (!managed.has(key)) legacy(key).members.push(row.guest);
  return { saved, roles: [...roles.values()] };
}
function roleAliases(store, household) {
  const linkedGuests = store.all(
    "SELECT guest,identity FROM guest_identity_links WHERE household=? AND linked=1",
    household,
  );
  if (!linkedGuests.length) return {};
  const family = hostFamilyMembers(store, household);
  const profile = store
    .list("personal-household", "platform")
    .find((record) => record.sourceHousehold === household);
  const canonicalByIdentity = new Map();
  for (const person of family) {
    const id = person.id.replace(/^(family|person)-/, "");
    const identity = person.id.startsWith("person-")
      ? profile?.members.find((member) => member.id === id && !member.archived)
          ?.identity
      : store.get("host-person", id, household)?.identity;
    if (identity) canonicalByIdentity.set(identity, person.id);
  }
  return Object.fromEntries(
    linkedGuests
      .filter(({ identity }) => canonicalByIdentity.has(identity))
      .map(({ guest, identity }) => [guest, canonicalByIdentity.get(identity)]),
  );
}
function memberPages(pages, roles, guest, aliases) {
  const canonical = (key) => (Object.hasOwn(aliases, key) ? aliases[key] : key);
  const assigned = new Set(
    roles
      .filter(
        (role) =>
          !role.archived &&
          role.members.some((key) => canonical(key) === canonical(guest)),
      )
      .map((role) => role.id),
  );
  return pages.filter(
    (p) =>
      (p.audience === "members" && p.members.includes(guest)) ||
      (p.audience === "roles" && p.roles.some((role) => assigned.has(role))),
  );
}
export function householdPageMembers(store, event, household, members) {
  const pages = eventPages(store, event, household);
  if (!pages.some((p) => p.audience !== "public")) return [];
  const { roles } = roleCatalog(store, event, household, pages);
  const aliases = roleAliases(store, household);
  return members.filter(
    (member) => memberPages(pages, roles, member.id, aliases).length,
  );
}
function visiblePages(store, event, household, raw, members) {
  const all = eventPages(store, event, household);
  if (!raw) return all.filter((p) => p.audience === "public");
  if (typeof raw !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(raw))
    unavailable();
  const grant = store.get("private-page-grant", hash(raw), household),
    guest = grant && eventPerson(store, event, household, grant.guest);
  if (
    !grant ||
    grant.revoked ||
    grant.event !== event.id ||
    grant.expires <= Date.now() ||
    !guest ||
    (members && !members.some((member) => member.id === grant.guest))
  )
    unavailable();
  const { roles } = roleCatalog(store, event, household, all);
  const allowed = new Set(
    memberPages(all, roles, grant.guest, roleAliases(store, household)),
  );
  return all.filter((page) => page.audience === "public" || allowed.has(page));
}
function strings(values, max = 40) {
  if (!Array.isArray(values) || values.length > max)
    fail(400, "Check page access selections.");
  return [...new Set(values.map((v) => text(v, 100, true)))];
}
export function pageInput(input, event, store, household, previous = {}) {
  const audience = input.audience || previous.audience || "public";
  if (!["public", "roles", "members"].includes(audience))
    fail(400, "Choose page visibility.");
  const roles = strings(input.roles || previous.roles || []),
    members = strings(input.members || previous.members || [], 200);
  if (members.some((key) => !eventPerson(store, event, household, key)))
    fail(400, "Choose invited members of this event.");
  let content;
  try {
    content = informationInput(input.content || previous.content || []);
  } catch {
    fail(400, "Check the page content.");
  }
  const buttons =
    input.buttons === undefined ? previous.buttons || [] : input.buttons;
  if (!Array.isArray(buttons) || buttons.length > 10)
    fail(400, "Use at most 10 page buttons.");
  return {
    event: event.id,
    buttons: buttons.map((button) => {
      if (
        !button ||
        typeof button.label !== "string" ||
        typeof button.url !== "string"
      )
        fail(400, "Enter a label and URL for each page button.");
      return {
        label: text(button.label, 80, true),
        url: webURL(text(button.url, 2048, true)),
      };
    }),
    title: text(input.title ?? previous.title, 160, true),
    content,
    image: image(input.image ?? previous.image ?? ""),
    audience,
    roles,
    members,
    position: previous.position ?? Date.now(),
    archived: false,
  };
}
export async function eventPagesAPI(ctx) {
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
    version,
    selected,
    origin,
  } = ctx;
  const host = path.match(
      /^\/api\/host\/events\/([A-Za-z0-9-]+)\/(pages|roles|role-preview|page-grants|page-roles)(?:\/([A-Za-z0-9-]+))?$/,
    ),
    visitor = path.match(
      /^\/api\/public\/events\/([A-Za-z0-9_-]{43})\/pages(?:\/([A-Za-z0-9-]+))?$/,
    );
  if (!host && !visitor) return false;
  if (!publicInvitationsEnabled(env)) unavailable();
  if (visitor) {
    if (method !== "POST") fail(405, "Method not allowed.");
    store.limit("private-pages:" + req.socket.remoteAddress, 60, 60000);
    const { event, link } = resolvePublicEvent(store, visitor[1], selected);
    if (hostOnlyMode(env) && !isolatedAddressBook(store, link.household))
      unavailable();
    const input = await body(req);
    let pages;
    if (Object.hasOwn(input, "householdGrant")) {
      if (!hostOnlyMode(env)) unavailable();
      const subject = authorizedRecipient(
        store,
        link,
        event,
        input.householdGrant,
      );
      const { members } = addressEvent(store, event, subject);
      if (!input.member && !visitor[2] && !input.grant) {
        json(res, {
          members: householdPageMembers(store, event, link.household, members),
        });
        return true;
      }
      if (!input.member) {
        const ordinary =
          input.grant &&
          visitor[2] &&
          publicEventPages(store, event, link.household).some(
            (page) => page.id === visitor[2],
          );
        pages = visiblePages(
          store,
          event,
          link.household,
          ordinary ? undefined : input.grant,
          members,
        );
      } else {
        if (!members.some((member) => member.id === input.member))
          unavailable();
        const all = eventPages(store, event, link.household);
        const { roles } = roleCatalog(store, event, link.household, all);
        pages = memberPages(
          all,
          roles,
          input.member,
          roleAliases(store, link.household),
        );
      }
    } else {
      if (hostOnlyMode(env)) unavailable();
      pages = visiblePages(store, event, link.household, input.grant);
    }
    if (!visitor[2]) json(res, { pages: pages.map(pageMetadata) });
    else {
      const page = pages.find((p) => p.id === visitor[2]);
      if (!page) unavailable();
      json(res, {
        page: {
          ...pageMetadata(page),
          content: page.content,
          buttons: page.buttons || [],
          image: page.image,
        },
      });
    }
    return true;
  }
  requireRole("host");
  const household = session.household,
    event = store.get("event", host[1], household);
  if (!event) unavailable();
  if (host[2] === "role-preview") {
    if (method !== "GET") fail(405, "Method not allowed.");
    if (host[3]) unavailable();
    const selectedRole = new URL(req.url, origin).searchParams.get("role");
    const pages = eventPages(store, event, household);
    const roles = roleCatalog(store, event, household, pages)
      .roles.filter((role) => !role.archived)
      .map(({ id, name }) => ({ id, name }));
    if (selectedRole === null) {
      json(res, { roles });
      return true;
    }
    const role =
      selectedRole === "guests"
        ? { id: "guests", name: "Guests" }
        : roles.find(({ id }) => id === selectedRole);
    if (!role) unavailable();
    json(res, {
      role,
      pages: pages
        .filter(
          (page) =>
            page.audience === "public" ||
            (page.audience === "roles" && page.roles.includes(role.id)),
        )
        .map(pageMetadata),
    });
    return true;
  }
  if (host[2] === "roles") {
    if (host[3]) unavailable();
    const view = ({ saved, roles }) => ({
      version: saved?.version || 0,
      aliases: roleAliases(store, household),
      roles: roles.filter((role) => !role.archived),
    });
    if (method === "GET") {
      json(res, view(roleCatalog(store, event, household)));
      return true;
    }
    if (method !== "POST") fail(405, "Method not allowed.");
    const input = await body(req);
    const result = store.transaction(() => {
      const { saved, roles } = roleCatalog(store, event, household);
      if ((saved?.version || 0) !== input.version)
        fail(409, "Event roles changed. Refresh first.");
      const previous =
        input.id &&
        roles.find((role) => role.id === input.id && !role.archived);
      if (input.id && !previous) unavailable();
      let next;
      if (input.remove === true) {
        if (!previous) unavailable();
        next = { ...previous, members: [], archived: true };
      } else {
        const name = text(input.name, 100, true);
        if (
          roles.some(
            (role) =>
              role.id !== previous?.id &&
              !role.archived &&
              role.name.toLowerCase() === name.toLowerCase(),
          )
        )
          fail(409, "An event role already has that name.");
        const members = strings(input.members, 10000);
        const eligible = new Set([
          ...store
            .list("guest", household)
            .filter((guest) => !guest.deceased)
            .map(({ id }) => id),
          ...hostFamilyMembers(store, household).map(({ id }) => id),
          ...(previous?.members || []),
        ]);
        if (members.some((key) => !eligible.has(key)))
          fail(400, "Choose Address Book contacts or members of My Family.");
        next = { id: previous?.id || id(), name, members };
      }
      store.put(
        "event-roles",
        event.id,
        household,
        {
          // Keep any other legacy roles attached to their original assignments.
          roles: [
            ...(saved?.roles || []).filter((role) => role.id !== next.id),
            next,
          ],
        },
        saved?.version,
      );
      return view(roleCatalog(store, event, household));
    });
    json(res, result);
    return true;
  }
  if (host[2] === "pages") {
    if (method === "PUT" && !host[3]) {
      const { pages: order } = await body(req);
      if (!Array.isArray(order)) fail(400, "Choose a page order.");
      const pages = store.transaction(() => {
        const current = eventPages(store, event, household);
        const byID = new Map(current.map((page) => [page.id, page]));
        if (
          order.length !== current.length ||
          new Set(order.map((page) => page?.id)).size !== current.length ||
          order.some(
            (page) =>
              !page ||
              !byID.has(page.id) ||
              byID.get(page.id).version !== page.version,
          )
        )
          fail(409, "Event pages changed. Refresh before sorting.");
        return order.map(({ id }, position) => {
          const page = byID.get(id);
          return page.position === position
            ? page
            : store.put(
                "event-page",
                id,
                household,
                { ...page, position },
                page.version,
              );
        });
      });
      json(res, { pages });
      return true;
    }
    if (method === "GET") {
      if (host[3]) {
        const page = store.get("event-page", host[3], household);
        if (!page || page.event !== event.id || page.archived) unavailable();
        json(res, { page });
        return true;
      }
      json(res, {
        pages: eventPages(store, event, household),
        roles: store
          .list("event-person-roles", household)
          .filter((r) => r.event === event.id),
        grants: store
          .list("private-page-grant", household)
          .filter((g) => g.event === event.id)
          .map(({ id, guest, revoked, expires, version }) => ({
            id,
            guest,
            revoked: !!revoked,
            expires,
            version,
          })),
      });
      return true;
    }
    if (!["POST", "PUT", "DELETE"].includes(method))
      fail(405, "Method not allowed.");
    const input = await body(req),
      previous = host[3] && store.get("event-page", host[3], household);
    if (host[3] && (!previous || previous.event !== event.id)) unavailable();
    if (method !== "POST" && !previous) unavailable();
    if (method === "DELETE" && input.confirm !== true)
      fail(400, "Confirm archiving this page.");
    const next =
      method === "DELETE"
        ? { ...previous, archived: true }
        : pageInput(input, event, store, household, previous || {});
    const result = store.transaction(() => {
      if (previous && previous.version !== version(req))
        fail(409, "Page changed. Refresh first.");
      if (previous)
        store.put(
          "event-page-history",
          previous.id + ":" + previous.version,
          household,
          { page: previous, at: Date.now(), actor: session.user },
        );
      return store.put(
        "event-page",
        previous?.id || id(),
        household,
        next,
        previous ? previous.version : undefined,
      );
    });
    json(res, { page: result });
    return true;
  }
  if (method !== "POST") fail(405, "Method not allowed.");
  const input = await body(req);
  if (host[2] === "page-roles") {
    if (!eventPerson(store, event, household, input.guest)) unavailable();
    const key = event.id + ":" + input.guest,
      previous = store.get("event-person-roles", key, household);
    if ((previous?.version || 0) !== input.version)
      fail(409, "Member roles changed. Refresh first.");
    const record = store.put(
      "event-person-roles",
      key,
      household,
      { event: event.id, guest: input.guest, roles: strings(input.roles) },
      previous?.version,
    );
    json(res, record);
    return true;
  }
  if (input.revoke) {
    const grant = store.get("private-page-grant", input.revoke, household);
    if (!grant || grant.event !== event.id) unavailable();
    if (grant.version !== input.version)
      fail(409, "Access changed. Refresh first.");
    if (input.confirm !== true) fail(400, "Confirm revoking private access.");
    store.put(
      "private-page-grant",
      grant.id,
      household,
      { ...grant, revoked: true },
      grant.version,
    );
    json(res, { ok: true });
    return true;
  }
  if (!eventPerson(store, event, household, input.guest)) unavailable();
  const raw = randomToken();
  store.put("private-page-grant", hash(raw), household, {
    event: event.id,
    guest: input.guest,
    expires: Date.now() + 180 * 86400000,
    revoked: false,
  });
  const reference = publicEventReference(store, household, event.id);
  json(res, { url: origin + "/event/" + reference + "#private=" + raw });
  return true;
}
