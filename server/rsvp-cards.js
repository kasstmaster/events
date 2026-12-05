import { hostOnlyMode } from "./host-model.js";
import {
  groupFor,
  publicInvitationsEnabled,
  publicEventReference,
  recipientHouseholdID,
} from "./public-invitations.js";
import { resolveRSVPReference } from "./invitation-routing.js";
export { resolveRSVPReference } from "./invitation-routing.js";
import { Buffer } from "node:buffer";
import { cardInput } from "./features.js";
import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { fail } from "./model.js";
import {
  renderCard,
  cardTextLines,
  cardBounds,
  populateField,
  newCard,
} from "../public/card-system.js";
import {
  universalEnabled,
  GATHER_ORIGIN,
  activeHouseholdLabel,
} from "./passwordless.js";
export function referenceFor(store, household, event, group) {
  const key = event.id + ":" + (group.address || group.id);
  const existing = store.get("rsvp-reference-key", key, household);
  if (existing) {
    const ref = store.get("rsvp-reference", existing.reference, "platform");
    store.put(
      "rsvp-reference",
      ref.id,
      "platform",
      { ...ref, guests: [...new Set([...ref.guests, ...group.guests])] },
      ref.version,
    );
    return existing.reference;
  }
  const reference = randomBytes(32).toString("base64url");
  store.put("rsvp-reference", reference, "platform", {
    household,
    event: event.id,
    guests: group.guests,
  });
  store.put("rsvp-reference-key", key, household, { reference });
  return reference;
}
function personalizedCard(card, context, qr, fields, prefix) {
  const missing = fields.filter(
    (field) =>
      !card.elements.some((element) => {
        if (
          element.field !== field ||
          (element.whenNoRSVP && context.includeRSVPCard) ||
          (field === "qr" && !card.includeQR)
        )
          return false;
        const bounds = cardBounds(element);
        if (
          bounds.left < 0 ||
          bounds.top < 0 ||
          bounds.left + bounds.width > card.width ||
          bounds.top + bounds.height > card.height
        )
          return false;
        if (field === "qr") return true;
        const lines = cardTextLines(
          populateField(element, context),
          element.width,
          element.fontSize,
        );
        return (
          (1 + (lines.length - 1) * 1.3) * element.fontSize <= element.height
        );
      }),
  );
  const svg = renderCard(card, context, qr, prefix + "design-");
  if (!missing.length) return { svg, width: card.width, height: card.height };
  const { width } = card;
  let height = 16;
  const elements = missing.map((field) => {
    if (field === "qr") {
      const element = {
        field,
        x: (width - 150) / 2,
        y: height,
        width: 150,
        height: 150,
      };
      height += 166;
      return element;
    }
    const label = field === "recipient.inviteCode" ? "Household ID: " : "";
    const text = label + populateField({ field }, context);
    const rows = cardTextLines(text, width - 32, 18).length;
    const element = {
      field: "text",
      text,
      x: width / 2,
      y: height,
      width: width - 32,
      height: rows * 24 + 4,
      fontSize: 18,
      font: "Georgia",
      align: "center",
      color: "#172b24",
    };
    height += element.height + 8;
    return element;
  });
  const footer = renderCard(
    {
      name: "RSVP details",
      width,
      height,
      color: "#fffdf9",
      includeQR: true,
      elements,
    },
    {},
    qr,
    prefix + "footer-",
  ).replace("<svg ", `<svg y="${card.height}" `);
  const total = card.height + height;
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${total}" viewBox="0 0 ${width} ${total}">${svg}${footer}</svg>`,
    width,
    height: total,
  };
}

export async function rsvpCardsAPI(ctx) {
  const {
    path,
    method,
    req,
    res,
    store,
    session,
    body,
    json,
    env,
    version,
    requireRole,
    householdHosts,
  } = ctx;
  const match = path.match(
      /^\/api\/host\/events\/([A-Za-z0-9-]+)\/rsvp-cards$/,
    ),
    resolve = path.match(/^\/api\/invitations\/([A-Za-z0-9_-]{43})\/resolve$/);
  if (!match && !resolve) return false;
  const publicMode = publicInvitationsEnabled(env);
  if (!publicMode && !universalEnabled(env)) fail(404, "Page not found.");
  if (resolve && publicMode)
    fail(404, "Use the event link on your invitation.");
  if (resolve && method === "GET") {
    store.limit("rsvp-reference:" + req.socket.remoteAddress, 100, 60000);
    json(res, resolveRSVPReference(store, resolve[1], session, householdHosts));
    return true;
  }
  if (!match || method !== "POST") fail(405, "Method not allowed.");
  requireRole("host");
  const input = await body(req),
    event = store.get("event", match[1], session.household),
    house = store.household(session.household);
  if (
    !event ||
    !house ||
    (!publicMode && !activeHouseholdLabel(store, house, householdHosts))
  )
    fail(404, "An active household address is required.");
  if (event.version !== version(req))
    fail(409, "Event changed. Refresh before preparing cards.");
  if (
    !Array.isArray(input.guestIds) ||
    !input.guestIds.length ||
    input.guestIds.length > 200 ||
    new Set(input.guestIds).size !== input.guestIds.length ||
    input.guestIds.some((id) => !event.invited.includes(id))
  )
    fail(400, "Select invited recipients for this event.");
  const includeRSVPCard = !hostOnlyMode(env) || input.includeRSVPCard !== false;
  const source = input.card
    ? store.get("card", input.card, session.household)
    : input.cardDraft
      ? {
          ...cardInput(input.cardDraft),
          event: event.id,
          context: { household: { name: house.name }, event },
        }
      : null;
  if (input.card && (!source || source.event !== event.id))
    fail(400, "Choose this event's invitation card.");
  const groups = new Map();
  if (
    input.guestIds.some(
      (id) => store.get("guest", id, session.household)?.deceased,
    )
  )
    fail(400, "Recipient unavailable.");
  const selectedGroups = publicMode
    ? new Set(
        input.guestIds.map((id) => groupFor(store, session.household, id).key),
      )
    : null;
  const recipientIDs = publicMode
    ? store
        .activeEventInvitees(event, session.household)
        .filter((id) =>
          selectedGroups.has(groupFor(store, session.household, id).key),
        )
    : input.guestIds;
  if (publicMode && recipientIDs.length > 200)
    fail(400, "Choose a smaller household batch.");
  for (const id of recipientIDs) {
    const guest = store.get("guest", id, session.household);
    if (!guest || guest.deceased) fail(400, "Recipient unavailable.");
    const key = publicMode
      ? groupFor(store, session.household, guest.id).key
      : guest.address || guest.parent || guest.id;
    if (!groups.has(key))
      groups.set(key, {
        id: guest.parent || guest.id,
        address: guest.address,
        guests: [],
        people: [],
      });
    const group = groups.get(key);
    group.guests.push(id);
    group.people.push(guest);
  }
  const { rsvpCard, ...invitation } = source || {};
  const mainBytes = Buffer.byteLength(JSON.stringify(invitation));
  const rsvpBytes = Buffer.byteLength(JSON.stringify(rsvpCard || {}));
  const printedCards = [...groups.values()].reduce(
    (count, group) =>
      count +
      (publicMode && includeRSVPCard ? Math.ceil(group.people.length / 18) : 1),
    0,
  );
  if (
    groups.size * (mainBytes + 10000) +
      printedCards * (includeRSVPCard ? rsvpBytes + 10000 : 0) >
    8_000_000
  )
    fail(413, "Choose a smaller recipient batch for this invitation artwork.");
  const entries = store.transaction(() =>
    [...groups.values()].map((group) => {
      const label =
        group.address &&
        store.get("address", group.address, session.household)?.label;
      const name =
        label ||
        group.people
          .map((p) =>
            [p.first, ...(p.parent ? [] : [p.last, p.suffix])]
              .filter(Boolean)
              .join(" "),
          )
          .join(" & ");
      const ref = publicMode
        ? publicEventReference(store, session.household, event.id)
        : referenceFor(store, session.household, event, group);
      const primary = group.people.find((p) => !p.parent) || group.people[0];
      const shortID = hostOnlyMode(env);
      const credential = publicMode
        ? recipientHouseholdID(store, session.household, primary.id, shortID)
        : null;
      if (credential?.revoked)
        fail(409, "Replace the revoked Household ID before preparing cards.");
      return {
        reference: ref,
        recipientDetails: {
          first: primary.first,
          last: primary.last || "",
          address: group.address
            ? store.get("address", group.address, session.household)?.lines ||
              ""
            : "",
        },
        name,
        householdName:
          label ||
          [primary.first, primary.last, primary.suffix]
            .filter(Boolean)
            .join(" "),
        guestIds: group.guests,
        ...(publicMode
          ? {
              publicInvitation: true,
              householdID: shortID ? credential.shortCode : credential.code,
              invitedNames: group.people.map(
                (p) =>
                  [p.first, ...(p.parent ? [] : [p.last]), p.suffix]
                    .filter(Boolean)
                    .join(" ") + (p.plusOne && p.first !== "+1" ? " · +1" : ""),
              ),
            }
          : {}),
      };
    }),
  );
  const cards = [];
  const printable = entries.flatMap((recipient) => {
    if (!publicMode || !includeRSVPCard)
      return [{ ...recipient, pageIndex: 0, pageCount: 1 }];
    const chunks = Array.from(
      { length: Math.ceil(recipient.invitedNames.length / 18) },
      (_, index) => recipient.invitedNames.slice(index * 18, index * 18 + 18),
    );
    return chunks.map((names, index) => ({
      ...recipient,
      invitedNames: names,
      pageIndex: index,
      pageCount: chunks.length,
    }));
  });
  for (const { recipientDetails, ...recipient } of printable) {
    const url =
      GATHER_ORIGIN +
      (publicMode ? "/event/" : "/invite/") +
      recipient.reference;
    const qr = await QRCode.toDataURL(url, {
      errorCorrectionLevel: "M",
      margin: 4,
      width: 512,
    });
    const rgb = (source?.color || "#fffdf9")
      .slice(1)
      .match(/../g)
      .map((v) => parseInt(v, 16));
    const foreground =
      rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 150
        ? "#172b24"
        : "#fffdf9";
    const namesText = publicMode
      ? recipient.invitedNames.join(" · ") +
        (recipient.pageCount > 1
          ? ` · ${recipient.pageIndex + 1}/${recipient.pageCount}`
          : "")
      : recipient.name;
    const headerHeight = publicMode
      ? Math.max(
          70,
          Math.ceil(cardTextLines(namesText, 550, 16).length * 21 + 8),
        )
      : 70;
    const card = {
      name: "RSVP · " + recipient.name,
      width: 600,
      height: publicMode ? headerHeight + 350 : 420,
      color: source?.color || "#fffdf9",
      includeQR: true,
      elements: [
        {
          field: "recipient.name",
          x: 300,
          y: 20,
          width: 550,
          height: headerHeight,
          fontSize: publicMode ? 16 : 28,
          font:
            source?.elements.find((e) => e.field !== "qr")?.font || "Georgia",
          align: "center",
          color: foreground,
        },
        {
          field: "qr",
          x: 200,
          y: publicMode ? headerHeight + 40 : 95,
          width: 200,
          height: 200,
          qrColor: "#000000",
          qrTransparent: false,
        },
        {
          field: "text",
          text: publicMode
            ? "Household ID: " + recipient.householdID
            : "Scan to RSVP",
          x: 300,
          y: publicMode ? headerHeight + 280 : 330,
          width: 550,
          height: 60,
          fontSize: publicMode ? 16 : 27,
          font:
            source?.elements.find((e) => e.field !== "qr")?.font || "Georgia",
          align: "center",
          color: foreground,
        },
      ],
    };
    const context = {
      household: { name: house.name },
      event,
      recipient: {
        name: namesText,
      },
    };
    const personalized = {
      household: { name: house.name },
      event,
      recipient: {
        ...recipientDetails,
        name: recipient.name,
        householdName: recipient.householdName,
        inviteCode: recipient.householdID || "",
      },
      includeRSVPCard,
    };
    const design = source || newCard(event.title);
    const prefix = `card-${cards.length}-`;
    if (!includeRSVPCard) {
      const main = personalizedCard(
        design,
        personalized,
        qr,
        ["recipient.householdName", "recipient.inviteCode"],
        prefix,
      );
      cards.push({
        ...recipient,
        ...main,
        url,
        invitation: "",
        invitationOnly: true,
      });
      continue;
    }
    const custom =
      publicMode && source?.rsvpCard
        ? personalizedCard(
            source.rsvpCard,
            {
              ...personalized,
              recipient: { ...personalized.recipient, name: namesText },
              includeRSVPCard: false,
            },
            qr,
            ["recipient.name", "recipient.inviteCode", "qr"],
            prefix,
          )
        : {
            width: card.width,
            height: card.height,
            svg: renderCard(card, context, qr, prefix),
          };
    cards.push({
      ...recipient,
      ...custom,
      url,
      invitationWidth: source?.width,
      invitationHeight: source?.height,
      invitation:
        source && (!publicMode || recipient.pageIndex === 0)
          ? renderCard(
              source.rsvpCard && publicMode
                ? source
                : {
                    ...source,
                    elements: source.elements.filter(
                      (element) =>
                        !["recipient.inviteCode", "qr"].includes(element.field),
                    ),
                  },
              publicMode
                ? personalized
                : {
                    ...source.context,
                    recipient: {
                      ...source.context?.recipient,
                      name: recipient.name,
                      inviteCode: "",
                    },
                  },
              source.rsvpCard && publicMode ? qr : "",
              prefix + "invitation-",
            )
          : "",
    });
  }
  json(res, { cards });
  return true;
}
