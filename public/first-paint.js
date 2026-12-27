import { icon, removalSymbol } from "./icons.js";
import {
  addressBookHome,
  bottom,
  temporaryActions,
  tool,
  toolLink,
  topbar,
} from "./browse-ui.js";
import {
  dateLabel,
  eventIntroduction,
  eventPrintSummary,
  hasInformation,
  popupRuns,
  renderInformation,
} from "./event-information.js";
import {
  C,
  H,
  M,
  ui,
  escapeMarkup as escape,
  formError,
  dialogBody,
  field,
} from "./ui-runtime.js";
import { order } from "./ui-system.js";

export function button(action, label, extra = "", className = "secondary") {
  const symbol = removalSymbol(action);
  return ui`<button type="button" class="${className}" data-action="${action}" ${symbol ? 'data-action-icon="trash"' : ""} ${extra}>${symbol ? icon(symbol) : ""}${label}</button>`;
}

export const homeSectionTitle = (title, id = "", level = 2) =>
  ui`<p class="eyebrow"${id ? ui` id="${id}" role="heading" aria-level="${level}"` : ""}>${C(title)}</p>`;

export const mainContent = (content, sync = true, layout = "") =>
  ui`<main id="main"${layout ? ` data-layout="${layout}"` : ""}>${content}${sync ? '<p id="sync-status" class="connection" role="status" aria-live="polite"></p>' : ""}</main>`;

const administratorMenuItems = [
  { action: "admin-hosts", label: "Hosts" },
  { action: "global-defaults", label: "Defaults" },
  { action: "admin-templates", label: "Templates" },
];

export function homeTopbar(platformAdmin) {
  return topbar({
    title: "",
    sort: platformAdmin
      ? [
          ...administratorMenuItems,
          { action: "preview-guest", label: "Preview guest experience" },
        ]
      : [],
  });
}

export function eventTopbar(session, back = false) {
  return topbar({
    title: "",
    back,
    sort:
      session.role === "host" && session.platformAdmin
        ? [{ action: "preview-guest", label: "Preview guest experience" }]
        : [],
  });
}

function guestEventToolbar(event, role) {
  return (
    !!event &&
    (["guest", "visitor"].includes(role) || !!event.invitingHousehold)
  );
}
export function pageHeader({
  event,
  role,
  householdName = "",
  navigation = "",
  showBrand = !event,
} = {}) {
  const guest = guestEventToolbar(event, role);
  const name = event?.invitingHousehold?.name || householdName;
  const household = ui`<strong class="event-household-name">${escape(name)}</strong>`;
  const guestHeading =
    guest && event.totals
      ? ui`<div class="event-summary guest-event-heading" role="group" aria-label="${H("Event summary")}"><div class="totals" style="--summary-items:3">${eventTotal(event.totals.attending, "Attending")}${household}${eventTotal(event.totals.invited, "Invited")}</div></div>`
      : household;
  return ui`<header class="top-shell no-print ${event ? "event-toolbar" : ""} ${guest ? "guest-event-toolbar" : ""}"><div class="top-primary">${showBrand ? ui`<a class="brand" href="/" data-action="home">gather<span>＊</span></a>` : ""}${guest ? guestHeading : event ? eventSummary(event, role) : ""}<div id="top-navigation">${navigation}</div></div><div id="appearance-toolbar"></div></header>`;
}

export function pageToolbarExtras(
  role,
  recipientGrant,
  guestHasSignOut,
  embeddedSettings,
) {
  if (role === "host")
    return embeddedSettings
      ? []
      : [{ action: "settings", label: "Settings", icon: "settings" }];
  if (role === "guest")
    return guestHasSignOut
      ? []
      : [{ action: "logout", label: "Sign Out", icon: "logout" }];
  if (role === "visitor")
    return recipientGrant
      ? [{ action: "recipient-sign-out", label: "Sign Out", icon: "logout" }]
      : [];
  return [{ action: "settings", label: "Settings", icon: "settings" }];
}

export function pageToolbar(
  event,
  {
    role,
    preview,
    guestNeedsUsername,
    recipientGrant,
    home,
    create,
    eventPage = !!event,
    hostOnly = false,
    embeddedSettings = hostOnly && role === "host" && (home || eventPage),
  },
  complete = false,
) {
  const guestEvent = guestEventToolbar(event, role);
  const eventControls = eventPage && (guestEvent || role === "host");
  const render = (items) => {
    if (complete && !preview) {
      if (create) items.push({ action: create, label: "Create", icon: "plus" });
      items.push(
        ...pageToolbarExtras(
          role,
          recipientGrant,
          guestNeedsUsername,
          embeddedSettings,
        ),
      );
      if (!eventControls && items[0]?.action === "home") {
        const center = Math.floor((items.length - 1) / 2);
        const homeControl = items.shift();
        const createIndex = items.findIndex((item) => item.icon === "plus");
        const controls = createIndex < 0 ? [] : items.splice(createIndex, 1);
        items.splice(
          Math.max(0, center - controls.length),
          0,
          ...controls,
          homeControl,
        );
      }
    }
    if (eventControls)
      items.push({ action: "print", label: "Print", icon: "print" });
    return bottom(
      eventControls
        ? [...eventToolbarActions(event, role, hostOnly), ...items]
        : items,
      "Main navigation",
      guestEvent ? eventSummary(event, "guest") : "",
      eventControls || guestEvent ? "guest-event-bottom-toolbar" : "",
      eventControls,
    );
  };
  if (preview)
    return render([
      { action: "exit-preview", label: "Exit read-only preview", icon: "back" },
      ...(event && !eventPage
        ? [{ action: "print", label: "Print", icon: "print" }]
        : []),
    ]);
  if (role === "visitor")
    return render(
      eventPage ? [] : [{ action: "print", label: "Print", icon: "print" }],
    );
  if (role === "guest" && guestNeedsUsername)
    return render([{ action: "logout", label: "Sign Out", icon: "settings" }]);
  if (role === "host")
    return render([
      { action: "home", label: "Home", icon: "home" },
      ...(home ? [{ action: "new-event", label: "Create", icon: "plus" }] : []),
      ...(eventPage && !guestEvent
        ? [{ action: "share-details", label: "Invite", icon: "invite" }]
        : event && !eventPage
          ? [{ action: "print", label: "Print", icon: "print" }]
          : []),
    ]);
  return render([
    { action: "home", label: "Home", icon: "home" },
    ...(event && !eventPage
      ? [{ action: "print", label: "Print", icon: "print" }]
      : []),
  ]);
}

function eventTotal(value, label) {
  return ui`<div data-event-total="${label.toLowerCase().replaceAll(" ", "-")}"><strong>${value}</strong><span>${H(label)}</span></div>`;
}

function eventSummary(event, role) {
  const host = role === "host" && !event.invitingHousehold;
  const items = host
    ? [
        [event.totals.attending, "Attending"],
        [event.totals.invited, "Invited"],
        [event.totals.declined || 0, "Not attending"],
        [event.totals.noResponse || 0, "No response"],
      ]
    : [
        ...(event.menu.some((item) => item.kind === "potluck")
          ? [
              [
                event.menu
                  .filter(({ kind }) => kind !== "choice")
                  .reduce(
                    (n, item) =>
                      n + Math.max(0, item.quantity - (item.claimed || 0)),
                    0,
                  ),
                "Items needed",
              ],
              [
                Object.values(event.response?.claims || {}).reduce(
                  (a, b) => a + b,
                  0,
                ),
                "Your items",
              ],
            ]
          : []),
      ];
  if (!items.length) return "";
  return `<div class="event-summary no-print" role="group" tabindex="0" aria-label="${H("Event summary")}"><div class="totals" style="--summary-items:${items.length}">${items.map(([value, label]) => eventTotal(value, label)).join("")}</div></div>`;
}

function orderedInvitations(events) {
  const today = new Date().toISOString().slice(0, 10);
  const rank = (event) => (!event.date ? 1 : event.date >= today ? 0 : 2);
  return [...events].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (rank(a) === 2
        ? String(b.date || "").localeCompare(a.date || "")
        : String(a.date || "").localeCompare(b.date || "")) ||
      a.title.localeCompare(b.title) ||
      a.id.localeCompare(b.id),
  );
}
function eventCard(event, role, household) {
  const logo = event.invitingHousehold
    ? event.invitingHousehold.logo
    : household.logo;
  const heading = ui`<div class="event-choice-heading">${logo ? ui`<img class="family-logo" src="${escape(logo)}" alt="Household icon">` : ""}</div>`;
  const content = ui`${event.invitingHousehold ? ui`<p class="eyebrow">${escape(event.invitingHousehold.name)}</p>` : ""}<p class="muted small">${escape(dateLabel(event.date))}</p><h2>${escape(event.title)}</h2><p class="muted">${escape((event.description || "").slice(0, 120))}</p><div class="row">${event.totals ? ui`<span class="pill">${event.totals.attending} attending</span>` : ""}${event.response?.version && !event.response.uninvited ? M('<span class="pill">RSVP saved</span>') : ""}</div>${button("open-event", H("View Event"), `data-id="${escape(event.invitationKey || event.id)}"`)}`;
  if (role !== "host" || event.invitingHousehold)
    return ui`<article class="card event-choice">${heading}<div class="event-overview">${content}</div></article>`;
  return ui`<article class="card host-event-choice">${heading}<div class="event-overview">${content}</div><div class="event-home-actions" role="group" aria-label="${H("Event actions")}">${[
    ["dashboard", "RSVPs"],
    ["cards", "Invitation Cards"],
  ]
    .map(([action, label]) =>
      button(
        "event-action-" + action,
        H(label),
        `data-id="${escape(event.id)}"`,
      ),
    )
    .join("")}</div></article>`;
}

// Home's event collection can be updated without replacing the surrounding
// toolbar, quick actions, focused controls, or scrollable document.
export function homeEventCollections(
  role,
  household,
  events,
  receivedEvents = [],
) {
  const card = (event) => eventCard(event, role, household);
  const homeEvents =
    role === "host"
      ? events.filter((event) => !eventHasPassed(event))
      : orderedInvitations(events);
  const archivedEvents = role === "host" ? events.filter(eventHasPassed) : [];
  const home =
    homeEvents.length || archivedEvents.length
      ? ui`<section class="home-invitations">${role === "host" ? homeSectionTitle("Your events") : ui`<h2 class="invitations-title">${C("You’re invited to gather")}</h2>`}${homeEvents.length ? ui`<section class="grid home-events ${homeEvents.length > 1 ? "multiple-events" : "single-event"}" aria-label="Events">${homeEvents.map(card).join("")}</section>` : ""}${archivedEvents.length ? ui`<details class="archived-events"><summary class="eyebrow">${C("Archived events")}</summary><section class="grid home-events" aria-label="${H("Archived events")}">${archivedEvents.map(card).join("")}</section></details>` : ""}</section>`
      : ui`<section class="panel empty"><div class="sprig" aria-hidden="true">❧</div><h2>${role === "host" ? C("Your next memory starts here.") : C("Nothing on the calendar yet.")}</h2><p class="muted">${role === "host" ? C("Choose Create event to plan your first gathering.") : C("Your host will add your invitations here.")}</p></section>`;
  const received =
    role === "host" && receivedEvents.length
      ? ui`<section class="home-invitations received-invitations"><h2 class="invitations-title">${C("You’re invited to gather")}</h2><section class="grid home-events multiple-events">${orderedInvitations(receivedEvents).map(card).join("")}</section></section>`
      : "";
  return { home, received };
}

export function eventHasPassed(event) {
  if (!event.date) return false;
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  return event.date < today;
}

export function hostHomeWorkspaceCards(hostOnly) {
  return ui`<div class="home-workspace-cards">${addressBookHome(button, "addresses", true, hostOnly)}<section class="panel" data-home-card="cards" aria-label="${H("Cards & Invites")}"><p>Create invitations, cards and reusable templates.</p>${button("cards", H(hostOnly ? "Cards & Invites" : "Open Cards & Invites"))}</section><section class="panel" data-home-card="family" aria-label="${H("Family Workspace")}"><p>Share lists, tasks, records and chores with your household.</p>${button("family-workspace", H(hostOnly ? "Family Workspace" : "Open Family Workspace"))}</section><section class="panel" data-home-card="history" aria-label="${H("Family History")}"><p>Browse family biographies, addresses and past gatherings.</p>${button("family-history-open", H("Family History"))}</section></div>`;
}

export function hostHomeContent(
  { household, events = [], receivedEvents = [], ui: config },
  hostOnly,
) {
  const layouts = config?.layouts || {};
  const { home, received } = homeEventCollections(
    "host",
    household,
    events,
    receivedEvents,
  );
  const intro = orderedMarkup(
    [
      [
        "eyebrow",
        ui`<p class="eyebrow" data-layout-item="eyebrow">Your gathering place</p>`,
      ],
      ["title", `<h1 data-layout-item="title">${escape(household.name)}</h1>`],
    ],
    layouts.introText,
  );

  return (
    orderedMarkup(
      [
        [
          "intro",
          `<section class="hero" data-layout="introText"${layoutItem("intro", layouts.hostHome)}>${intro}</section>`,
        ],
        [
          "events",
          hostHomeWorkspaceCards(hostOnly) +
            home.replace(
              /^<section/,
              "<section" + layoutItem("events", layouts.hostHome),
            ),
        ],
      ],
      layouts.hostHome,
    ) + received
  );
}

function layoutItem(id, keys = []) {
  return keys.includes(id) ? ` data-layout-item="${id}"` : "";
}

function orderedMarkup(entries, keys = []) {
  return order(
    entries
      .filter(([, markup]) => markup)
      .map(([id, markup]) => ({ id, markup })),
    keys,
  )
    .map(({ markup }) => markup)
    .join("");
}

export function memberName(
  member,
  hostOnly,
  householdName = member.householdName,
) {
  return (
    [
      member.first,
      ...(member.parent
        ? hostOnly
          ? [member.suffix]
          : []
        : [member.last, member.suffix]),
    ]
      .filter(Boolean)
      .join(" ") +
    (member.parent && householdName ? " · " + householdName : "") +
    (member.plusOne && member.first !== "+1" ? " · +1" : "")
  );
}

export const recipientHasRSVP = (event) =>
  Boolean(
    event.response?.version ||
    Object.values(event.partyVersions || {}).some(Boolean),
  );
export const recipientRSVPOpen = (event) =>
  !eventHasPassed(event) &&
  (!event.deadline || event.deadline >= new Date().toISOString().slice(0, 10));

export const eventHouseholdID = (code) =>
  code
    ? ui`<small class="rsvp-household-id">${C("Household ID")} · <code>${escape(code)}</code></small>`
    : "";

const confirmationTrigger =
  'aria-haspopup="dialog" data-open-event-confirmation';

function confirmEventAction(label, message, action, trigger) {
  return ui`${trigger}<dialog class="centered-popup" aria-label="${label}" data-event-confirmation>${dialogBody(`<div class="information-popup-content">${renderInformation(popupRuns(message))}</div>`)}<div class="dialog-foot"><button type="button" class="secondary" data-print-event-confirmation>${C("Print")}</button><form method="dialog"><button class="secondary" autofocus>Cancel</button></form>${action}</div></dialog>`;
}

function registryAction({ title, url, confirmation }, toolbar = true) {
  const label = title === "Wedding Registry" ? "Registry" : title;
  if (!hasInformation(popupRuns(confirmation)))
    return toolbar
      ? toolLink(
          label,
          "gift",
          escape(url),
          'target="_blank" rel="noopener noreferrer"',
        )
      : ui`<a class="button secondary" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${C(label)}</a>`;
  return confirmEventAction(
    H(label),
    confirmation,
    ui`<a class="button" href="${escape(url)}" target="_blank" rel="noopener noreferrer" data-confirm-event-action>${C("OK")}</a>`,
    toolbar
      ? tool("", label, "", "gift", confirmationTrigger)
      : ui`<button type="button" class="secondary" ${confirmationTrigger}>${C(label)}</button>`,
  );
}

function eventRegistryControl(registries) {
  if (registries.length <= 1)
    return registries.length ? registryAction(registries[0]) : "";
  return ui`${tool("", "Registry", "", "gift", confirmationTrigger)}<dialog class="centered-popup" aria-label="${H("Gift registries")}" data-event-confirmation>${dialogBody(ui`<div class="invite-dialog-actions">${registries.map((registry) => registryAction(registry, false)).join("")}</div>`)}<div class="dialog-foot"><form method="dialog"><button class="secondary" autofocus>${C("Close")}</button></form></div></dialog>`;
}

function eventRSVPAction(event, role, hostOnly, toolbar = false) {
  const archived = eventHasPassed(event);
  const publicRSVP = role === "visitor" && hostOnly;
  const label =
    publicRSVP && event.recipientVerified && recipientHasRSVP(event)
      ? "Edit RSVP"
      : "RSVP";
  const rsvpLabel = C(label);
  const rsvpClass = publicRSVP ? "secondary" : "button";
  return (publicRSVP ? recipientRSVPOpen(event) : !archived)
    ? hasInformation(popupRuns(event.rsvpConfirmation))
      ? confirmEventAction(
          rsvpLabel,
          event.rsvpConfirmation,
          button("rsvp", C("OK"), "data-confirm-event-action", ""),
          toolbar
            ? tool("", label, "", "rsvp", confirmationTrigger)
            : ui`<button type="button" class="${rsvpClass}" ${confirmationTrigger}>${rsvpLabel}</button>`,
        )
      : toolbar
        ? tool("rsvp", label, "", "rsvp")
        : button("rsvp", rsvpLabel, "", publicRSVP ? "secondary" : "")
    : publicRSVP && !event.recipientVerified
      ? button("recipient-pages-access", C("View household pages"))
      : "";
}

function eventToolbarActions(event, role, hostOnly) {
  const rsvp = eventRSVPAction(event, role, hostOnly, true);
  const verifiedDoor =
    role === "visitor" && hostOnly && !recipientRSVPOpen(event);
  const registry = eventRegistryControl(event.registries || []);
  return [
    ...(!verifiedDoor && rsvp ? [{ markup: rsvp }] : []),
    ...(registry ? [{ markup: registry }] : []),
  ];
}

export function eventActions(event, { role, hostOnly, layouts }) {
  const publicRSVP = role === "visitor" && hostOnly;
  const actionItems = {
    rsvp:
      publicRSVP && !recipientRSVPOpen(event)
        ? eventRSVPAction(event, role, hostOnly)
        : "",
    "recipient-family":
      publicRSVP && event.recipientVerified
        ? button(
            "recipient-family",
            C("Update family information"),
            "",
            "secondary",
          )
        : "",
    "event-member-pages":
      role === "visitor"
        ? (event.pageMembers || [])
            .map((member) =>
              button(
                "event-member-pages",
                escape(memberName(member, hostOnly)),
                `data-id="${escape(member.id)}"`,
              ),
            )
            .join("")
        : "",
    "event-extra-page": (event.extraPages || [])
      .map((p) =>
        button(
          "event-extra-page",
          escape(p.title),
          `data-id="${escape(p.id)}"`,
        ),
      )
      .join(""),
    uploads: event.uploadURL
      ? ui`<a class="button" data-event-edit="uploadURL" href="${escape(event.uploadURL)}" target="_blank" rel="noopener noreferrer">Upload Photos & Videos</a>`
      : "",
    viewURL: event.viewURL
      ? ui`<a class="button" data-event-edit="viewURL" href="${escape(event.viewURL)}" target="_blank" rel="noopener noreferrer">View Photos & Videos</a>`
      : "",
  };
  const actions = orderedMarkup(
    Object.entries(actionItems).map(([id, markup]) => [
      id,
      markup.replace(/^(<\w+)/, "$1" + layoutItem(id, layouts.eventButtons)),
    ]),
    layouts.eventButtons,
  );
  return `<div class="row no-print" data-event-actions data-event-page-owner="${escape(event.id)}" data-layout="eventButtons"${layoutItem("actions", layouts.event)}>${actions}</div>`;
}

export function eventContainerTitle(title, attributes = "", authored = false) {
  return ui`<h2 class="event-container-title" ${attributes}>${authored ? escape(title) : C(title)}</h2>`;
}

export function eventPage(
  event,
  {
    role,
    hostOnly,
    layouts = event.ui?.layouts || {},
    recipientForm = "",
    includePrintSummary = true,
    eventInformationOverride = "",
    rolePreviewName = "",
  },
) {
  const archived = eventHasPassed(event);
  const own = event.response || { version: 0, attendance: {}, claims: {} };
  const menus =
    !archived && event.menu.length
      ? ui`<section class="panel" data-event-section="menus"><p class="eyebrow">Something to share</p>${eventContainerTitle("At the table")}${event.menu.map((item) => ui`<div class="menu-item" data-event-edit="table" data-menu-item="${escape(item.id)}"><div><strong>${escape(item.name)}</strong><div class="muted small">${C(item.kind === "choice" ? "Your choice" : "Something to bring")}</div></div>${item.kind === "choice" ? "" : ui`<span class="pill">${Math.max(0, item.quantity - (item.claimed || 0))} needed</span>`}</div>`).join("")}</section>`
      : "";
  const modernVisitor = role === "visitor" && hostOnly;
  const answered = modernVisitor ? recipientHasRSVP(event) : own.version;
  const personal =
    recipientForm ||
    (archived || (modernVisitor && (!event.recipientVerified || !answered))
      ? ""
      : ui`<section class="panel" data-event-section="personal">${eventContainerTitle("Your Plans")}${modernVisitor ? eventHouseholdID(event.householdID) : ""}${
          answered && !own.uninvited
            ? ui`<ul>${event.members.map((m) => ui`<li>${escape(memberName(m, hostOnly))}: ${(event.partyAttendance || own.attendance)[m.id] === "yes" ? C("Attending") : (event.partyAttendance || own.attendance)[m.id] === "no" ? C("Not attending") : C("No response")}</li>`).join("")}</ul><h3>You’re bringing</h3>${
                Object.entries(own.claims).length
                  ? ui`<ul>${Object.entries(own.claims)
                      .map(
                        ([key, n]) =>
                          ui`<li>${escape(event.menu.find((m) => m.id === key)?.name || "Item")} × ${n}</li>`,
                      )
                      .join("")}</ul>`
                  : M('<p class="muted">No items selected.</p>')
              }${
                Object.keys(event.partyChoices || own.choices || {}).length
                  ? ui`<h3>${C("Your choice")}</h3><ul>${event.members
                      .filter(
                        ({ id }) => (event.partyChoices || own.choices)?.[id],
                      )
                      .map(
                        (m) =>
                          ui`<li>${escape(memberName(m, hostOnly))}: ${escape(event.menu.find(({ id }) => id === (event.partyChoices || own.choices)[m.id])?.name || "")}</li>`,
                      )
                      .join("")}</ul>`
                  : ""
              }`
            : ui`<p class="muted">${C(role === "host" && !event.invitingHousehold ? "Guests will see their RSVP information here." : "We’d love to know if you can join us.")}</p>`
        }</section>`);
  const primaryInformation = hasInformation(event.information)
    ? ui`<section class="panel" data-event-section="additional-information">${eventContainerTitle("Information")}<div class="event-additional-content" data-event-edit="information" data-host-content>${renderInformation(event.information)}</div></section>`
    : "";
  const secondInformation =
    hasInformation(event.secondaryInformation) ||
    event.secondaryInformationTitle
      ? ui`<section class="panel" data-event-section="secondary-information">${event.secondaryInformationTitle ? eventContainerTitle(event.secondaryInformationTitle, "", true) : ""}<div class="event-additional-content" data-host-content>${renderInformation(event.secondaryInformation)}</div></section>`
      : "";
  const additional =
    eventInformationOverride || primaryInformation + secondInformation;
  const plans = {
    id: "personal",
    markup: personal.replace(
      /^<section/,
      "<section" + layoutItem("personal", layouts.event),
    ),
  };
  const parts = order(
    [
      {
        id: "information",
        markup: eventIntroduction(
          event,
          layouts.eventInformation,
          layoutItem("information", layouts.event),
        ),
      },
      {
        id: "actions",
        markup: eventActions(event, { role, hostOnly, layouts }),
      },
      {
        id: "menus",
        markup: menus.replace(
          /^<section/,
          "<section" + layoutItem("menus", layouts.event),
        ),
      },
      plans,
    ].filter(({ markup }) => markup),
    layouts.event,
  );
  if (additional) {
    const following = parts.findIndex(
      ({ id }) => id === (menus ? "menus" : "personal"),
    );
    parts.splice(following < 0 ? parts.length : following, 0, {
      id: "additional",
      markup: additional,
    });
  }
  if (personal) {
    parts.splice(parts.indexOf(plans), 1);
    parts.splice(parts.findIndex(({ id }) => id === "actions") + 1, 0, plans);
  }
  const previewControl = rolePreviewName
    ? temporaryActions(
        [
          {
            label: "Cancel",
            command: "cancel",
            action: "event-role-preview-cancel",
          },
        ],
        {
          className: "event-role-preview-control",
          status: ui`<span>${C("Viewing as")} ${escape(rolePreviewName)}</span>`,
        },
      )
    : includePrintSummary &&
        role === "host" &&
        hostOnly &&
        !event.invitingHousehold
      ? ui`<div class="event-role-preview-control no-print">${button("event-role-preview-open", C("View as Role"), `data-id="${escape(event.id)}"`)}</div>`
      : "";
  return (
    (includePrintSummary ? eventPrintSummary(event) : "") +
    previewControl +
    parts.map(({ markup }) => markup).join("")
  );
}

export const recipientAccessTopbar = () =>
  topbar({ title: C("RSVP"), back: "rsvp-cancel" });
export function recipientAccessContent(short = false) {
  return ui`<section class="panel"><h1>Household ID</h1><p>${short ? "Enter the four-digit Household ID from your RSVP card." : "You can find your Household ID on your RSVP card."}</p><form data-form="recipient-access">${field(C("Household ID"), "householdID", "", "text", `required maxlength="64" autocomplete="off" ${short ? 'inputmode="numeric"' : ""}`)}${formError}<div class="row"><button>Continue</button>${button("rsvp-cancel", H("Cancel"))}</div></form></section>`;
}
