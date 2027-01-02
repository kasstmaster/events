import { familyHistoryUI } from "./family-history-ui.js";
import { cardFields, cardFieldLabels } from "/card-system.js";
import { ingredientAllergens } from "./allergen-matching.js";
import {
  bindEventConfirmations,
  requestRecipientAccess,
} from "/early-interactions.js";
import {
  button,
  eventActions,
  eventContainerTitle,
  eventHasPassed,
  eventHouseholdID,
  eventPage,
  eventTopbar,
  homeEventCollections,
  homeSectionTitle,
  homeTopbar,
  hostHomeContent,
  hostHomeWorkspaceCards,
  mainContent,
  memberName,
  pageHeader,
  pageToolbar,
  pageToolbarExtras,
  recipientAccessContent,
  recipientAccessTopbar,
  recipientRSVPOpen,
} from "/first-paint.js";
import { designProperties, settingsPageDesign } from "/page-theme.js";
import { startupRoute, takeStartupRequest } from "/auth-bootstrap.js";
import { weddingImportUI } from "/wedding-import-ui.js";
import { eventPagesUI } from "/event-pages-ui.js";
import { recipientManagementUI } from "/recipient-management-ui.js";
import { hostAdminUI } from "/host-admin-ui.js";
import { hostAuthUI } from "/host-auth-ui.js";
import { rsvpCardsUI } from "/rsvp-cards-ui.js";
import { passwordlessUI } from "/passwordless-ui.js";
import { accountControls, recoveryUI } from "/account-controls.js";
import { personalTools } from "/personal-ui.js";
import {
  addressLines,
  addressParts,
  householdGroups,
  formatContactPhone,
} from "/address-system.js";
import {
  dateLabel,
  renderInformation,
  informationSizes,
  popupRuns,
  readInformation,
  bindInformationEditor,
} from "/event-information.js";
import {
  bindBrowseMenus,
  browseInformationPage,
  browsePage,
  bindListReorder,
  addressBookDescription,
  tool,
  toolContents,
  menu,
  topbar,
  editorActions,
  temporaryActions,
  editorToolbar,
  contactIdentityFields,
  sexField,
  row,
  searchBox,
  ordered,
} from "/browse-ui.js";
import { addressPicker } from "/address-picker.js";
import { exampleState, annotateExample } from "/default-examples.js";
import {
  familyHomeContent,
  familyHomeTopbar,
  familyTools,
} from "/family-ui.js";
import {
  ui,
  M,
  C,
  H,
  configureCopy,
  escapeMarkup as escape,
  formError,
  readDataURL,
  field,
  area,
  select,
  dialogHeading,
  dialogBody,
  checkbox,
  choiceInput,
  radio,
} from "/ui-runtime.js";
import {
  resolveUI,
  order,
  categoryDesign,
  appearanceKeys,
  independentAppearanceKeys,
  appearancePreset,
  fontOptions,
} from "/ui-system.js";
import { icon } from "/icons.js";
import { suggestLabel } from "/household-address.js";
bindBrowseMenus();
bindEventConfirmations();
bindInformationEditor(document, {
  readImage: fileData,
  changedToolbar: () => requestAnimationFrame(measureChrome),
  showPopup: (title, text) =>
    modal(
      title,
      `<div class="information-popup-content">${renderInformation(popupRuns(text))}</div>`,
    ),
});
const $ = (selector) => document.querySelector(selector);
const contactByID = (id) =>
  state.data?.guests?.find((guest) => guest.id === id) ||
  state.data?.deceasedContacts?.find((guest) => guest.id === id);
function fullName(person) {
  const parent = person.parent && contactByID(person.parent);
  const address = parent ? parent.address : person.address;
  const householdName =
    person.householdName ||
    (person.hostFamily
      ? state.data?.household?.name
      : address &&
        state.data?.addresses?.find((record) => record.id === address)?.label);
  return memberName(person, state.hostOnly, householdName);
}
const state = {
  session: null,
  setup: null,
  data: null,
  event: null,
  view: "home",
  publicHousehold: null,
  templates: [],
  lastSync: null,
};
let contactSearch = "",
  contactSearchOpen = false,
  contactPreferences = null,
  contactInviteMode = false,
  contactUninvite = false,
  contactInviteEventsOpen = false,
  contactInviteOriginEvent = "",
  contactInviteSaving = false,
  contactInviteError = "";
const contactInviteSelection = new Set();
const contactEventSelection = new Set();
function resetContactInvites() {
  contactInviteMode = false;
  contactUninvite = false;
  contactInviteEventsOpen = false;
  contactInviteOriginEvent = "";
  contactInviteSaving = false;
  contactInviteError = "";
  contactInviteSelection.clear();
  contactEventSelection.clear();
}
let noticeTimer;
const notify = (message) => {
  $("#notice").textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($("#notice").textContent = ""), 6000);
};
// The display URLs are read-only. When an existing form resubmits an
// image, convert it back to the exact original bytes for the existing validators.
async function originalImages(data) {
  const reads = new Map();
  async function restore(value, key) {
    if (
      typeof value === "string" &&
      [
        "logo",
        "icon",
        "backgroundImage",
        "containerImage",
        "outerContainerImage",
      ].includes(key) &&
      /^\/api\/display-media\/[A-Za-z0-9_/-]+$/.test(value)
    ) {
      if (!reads.has(value))
        reads.set(
          value,
          (async () => {
            const response = await fetch(value, { credentials: "same-origin" });
            if (!response.ok)
              throw new Error("The original image is unavailable.");
            return readDataURL(await response.blob());
          })(),
        );
      return reads.get(value);
    }
    if (Array.isArray(value))
      return Promise.all(value.map((item) => restore(item)));
    if (value && typeof value === "object")
      return Object.fromEntries(
        await Promise.all(
          Object.entries(value).map(async ([name, item]) => [
            name,
            await restore(item, name),
          ]),
        ),
      );
    return value;
  }
  return restore(data);
}
async function api(path, { method = "GET", data, version } = {}) {
  let body = data ? JSON.stringify(data) : undefined;
  if (body?.includes('"/api/display-media/'))
    body = JSON.stringify(await originalImages(data));
  const pending =
    method === "GET" &&
    (takeStartupRequest(path) || window.gatherEarly?.takeRead(path));
  const response =
    (pending && (await pending)) ||
    (await fetch(path, {
      method,
      credentials: "same-origin",
      headers: {
        ...(data ? { "Content-Type": "application/json" } : {}),
        ...(version !== undefined ? { "If-Match": String(version) } : {}),
      },
      body,
    }));
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(String(C(result.error || "Unable to save.")));
    error.status = response.status;
    throw error;
  }
  return result;
}
function applyDesign(settings = {}, target = document.documentElement) {
  const defaults = {
    ...state.data?.defaults,
    ...state.publicHousehold?.defaults,
  };
  for (const [key, value] of Object.entries(
    designProperties(settings, defaults),
  ))
    target.style.setProperty(key, value);
  fitEventSummary();
}
let loadGeneration = 0,
  pendingActions = 0,
  pointerInteraction = false;
document.addEventListener(
  "pointerdown",
  () => {
    pointerInteraction = true;
  },
  true,
);
const finishPointer = () =>
  setTimeout(() => {
    pointerInteraction = false;
  }, 0);
document.addEventListener("pointerup", finishPointer, true);
document.addEventListener("pointercancel", finishPointer, true);
document.addEventListener(
  "keydown",
  (event) => {
    if (
      ["Enter", " "].includes(event.key) &&
      event.target.closest("button,summary,a")
    )
      pointerInteraction = true;
  },
  true,
);
document.addEventListener("keyup", finishPointer, true);
window.addEventListener("blur", () => {
  pointerInteraction = false;
});
const isEditing = () =>
  [
    "account-management",
    "account-recovery",
    "private-guest-sign-in",
    "own-account",
  ].includes(state.view) ||
  state.view === "rsvp-page" ||
  [
    "recipient-family",
    "recipient-family-review",
    ...recipientRSVPSteps,
  ].includes(state.view) ||
  state.view === "event-pages-manage" ||
  !!state.familyMemberEditing ||
  !!state.eventLayoutDraft ||
  !!state.eventInviteDraft ||
  !!state.eventRolePreview ||
  (inlineHostSettings() && state.settingsSection === "notifications") ||
  !!document.querySelector('form[data-form="saved-dish"][data-dirty="true"]') ||
  pointerInteraction ||
  pendingActions > 0 ||
  state.view === "card-editor" ||
  appearance.active() ||
  contactInviteMode ||
  !!document.querySelector(
    "form[data-form=rsvp][data-dirty=true],form[data-form=guest],form[data-form^=personal-][data-dirty=true],form[data-form=username-recovery][data-dirty=true],:is(.inline-household-details,.inline-event-details)[data-dirty=true]",
  ) ||
  !!document.querySelector("dialog[open]") ||
  !!document.querySelector(".browse-menu[open]") ||
  document.activeElement?.matches("input,select,textarea");
function adoptInitialPage(kind) {
  const app = $("#app");
  if (app.dataset.gatherInitial !== kind || state.view !== "home") return false;
  delete app.dataset.gatherInitial;
  const event = state.data.events?.find((entry) => entry.id === state.event);
  state.activeUI = event?.ui || state.data.ui || state.platformUI;
  configureCopy(state.activeUI);
  mountEmbeddedHostSettings();
  rememberPage();
  measureChrome();
  return true;
}

let earlyClaimed = false;
function finishEarlyInteractions() {
  const early = window.gatherEarly;
  if (!early || earlyClaimed) return;
  earlyClaimed = true;
  let { intent, recipient, submission } = early.claim();
  if (
    intent &&
    !intent.isConnected &&
    ["event-extra-page", "event-member-pages"].includes(intent.dataset.action)
  ) {
    const { action, id } = intent.dataset;
    intent =
      document.querySelector(
        `#main [data-event-actions] [data-action="${action}"][data-id="${CSS.escape(id)}"]`,
      ) || intent;
  }
  if (recipient && state.session?.role === "visitor") {
    state.view = "recipient-access";
    rememberPage();
    measureChrome();
    if (submission) {
      void submission.result
        .then((result) => {
          if (submission.form.isConnected) adoptRecipientAccess(result);
        })
        .catch((error) => {
          if (submission.form.isConnected)
            submission.form.querySelector(".form-error").textContent =
              error.message;
        })
        .finally(() => {
          submission.reset();
          if (
            ["Checking your Household ID…", "Opening your RSVP…"].includes(
              $("#notice").textContent,
            )
          )
            $("#notice").textContent = "";
        });
    }
  }
  if (intent?.isConnected && state.session?.role) {
    const status = $("#notice").textContent;
    void runAction(intent).finally(() => {
      early.clearReads();
      if ($("#notice").textContent === status) $("#notice").textContent = "";
    });
  } else {
    early.clearReads();
    if (intent) notify(C("Please try that control again."));
  }
}

function renderRefresh(preserveScroll) {
  // Replacing/reordering the page can temporarily shrink it and clamp scrolling.
  // Capture at adoption time, after requests, so in-flight scrolling is retained.
  delete $("#app").dataset.gatherInitial;
  const position = preserveScroll ? { left: scrollX, top: scrollY } : null;
  render();
  if (position) window.scrollTo({ ...position, behavior: "instant" });
}
// Workspace data is scoped to the validated Home snapshot that requested it.
let workspaceRead;
async function ensureWorkspace() {
  const snapshot = state.data;
  if (
    !state.hostOnly ||
    state.session?.role !== "host" ||
    Object.hasOwn(snapshot, "guests")
  )
    return true;
  if (workspaceRead?.snapshot !== snapshot) {
    const request = { snapshot, result: api("/api/host/workspace") };
    workspaceRead = request;
    request.result
      .finally(() => {
        if (workspaceRead === request) workspaceRead = null;
      })
      .catch(() => {});
  }
  const workspace = await workspaceRead.result;
  if (state.data !== snapshot) return false;
  Object.assign(snapshot, workspace);
  state.templates = workspace.templates;
  return true;
}

let startupRevision;
let foregroundLoads = 0;
async function load({ background = false, routeHome = false } = {}) {
  if (background && isEditing()) return;
  const generation = ++loadGeneration;
  const current = () =>
    generation === loadGeneration && !(background && isEditing());
  try {
    if (!background) foregroundLoads++;
    const route = startupRoute(location.pathname, {
      home: routeHome,
      sessionOnly: !!state.preview,
      workspace:
        state.hostOnly &&
        state.session?.role === "host" &&
        (state.view !== "home" ||
          state.settingsOpen ||
          state.settingsSection === "saved-dishes" ||
          (state.data?.integrations?.anylistStatus?.mode === "recipes" &&
            state.data.integrations.anylistStatus.state === "running") ||
          (!background && Object.hasOwn(state.data || {}, "guests"))),
    });
    let { publicReference } = route;
    const startup = () =>
      api(
        background && startupRevision && state.session?.role === "host"
          ? route.url + "&seen=" + encodeURIComponent(startupRevision)
          : route.url,
      );
    let boot = publicReference ? null : await startup();
    if (!current() || boot?.unchanged) return;
    if (boot?.event) {
      publicReference = boot.path.match(/^\/event\/([A-Za-z0-9_-]{43})$/)?.[1];
      if (!publicReference) throw new Error("This invitation is unavailable.");
      history.replaceState(null, "", boot.path);
    }
    if (publicReference) {
      const data =
        boot?.event || (await api(`/api/public/events/${publicReference}`));
      if (!current()) return;
      state.visitor =
        state.visitor?.reference === publicReference
          ? state.visitor
          : { reference: publicReference };
      const alreadyVisible = state.session?.role === "visitor";
      state.visitor.publicEvent = data.events[0];
      if (data.hostOnly) {
        state.hostOnly = true;
        hostAuth.metadata({ role: "visitor" }, data.household);
      }
      const show = (changed = false) => {
        if (
          !changed &&
          background &&
          JSON.stringify(data) === JSON.stringify(state.data)
        )
          return;
        Object.assign(state, {
          data,
          platformUI: data.ui,
          session: { role: "visitor" },
          publicHousehold: null,
          event: data.events[0].id,
        });
        if (!adoptInitialPage("visitor")) renderRefresh(background);
        finishEarlyInteractions();
      };
      const initialPageButtons = JSON.stringify([
        data.events[0].extraPages,
        data.events[0].pageMembers,
      ]);
      if (!alreadyVisible) show();
      if (data.hostOnly && state.visitor.grant) {
        const grant = state.visitor.grant;
        try {
          const result = await api(
            `/api/public/events/${publicReference}/rsvp`,
            {
              method: "POST",
              data: { grant },
            },
          );
          if (!current() || state.visitor.grant !== grant) return;
          data.events = [result.event];
        } catch (error) {
          if (!current() || state.visitor.grant !== grant) return;
          if (error.status !== 404) throw error;
          state.visitor.grant = "";
          delete state.visitor.rsvpDraft;
          delete state.visitor.family;
          state.view = "home";
        }
      }
      const adoptPrivatePages = await extraPages.hydrate(data, state.visitor);
      if (!current()) return;
      const previousView = state.view;
      const memberPagesChanged = adoptPrivatePages?.();
      if (alreadyVisible)
        show(memberPagesChanged || state.view !== previousView);
      else if (
        JSON.stringify([
          data.events[0].extraPages,
          data.events[0].pageMembers,
        ]) !== initialPageButtons &&
        state.view === "home" &&
        !isEditing()
      ) {
        const actions = $("#main [data-event-actions]");
        if (actions)
          actions.outerHTML = eventActions(data.events[0], {
            role: "visitor",
            hostOnly: data.hostOnly,
            layouts: data.events[0].ui.layouts,
          });
      }
      return;
    }
    state.setup = boot.setup;
    if (boot.setup.required) {
      Object.assign(state, {
        hostOnly: false,
        session: { role: null },
        data: null,
        publicHousehold: null,
      });
      render();
      return;
    }
    const passwordlessConfig = boot.config;
    state.hostOnly = passwordlessConfig.hostOnly === true;
    state.householdSuffix = passwordlessConfig.householdSuffix || ".ilymmd.com";
    if (state.hostOnly) {
      if (boot.home && hostAuth.navigateHome(boot.home)) return;
      if (!background) {
        const route = await hostAuth.route(boot.session);
        if (route === "redirect") return;
        if (route === "redeemed") boot = await startup();
      }
      await hostAuth.initialize(passwordlessConfig.hostAuth);
    } else {
      const route = await passwordless.initialize(passwordlessConfig);
      if (route === "redirect") return;
      if (route === "redeemed") boot = await startup();
    }
    if (!current()) return;
    const { session, ui: platformUI } = boot;
    state.platformUI = platformUI;
    if (session.role !== "admin" && !session.platformAdmin) {
      state.adminMode = false;
      if (state.view.startsWith("admin-") && state.view !== "host-admin-stepup")
        state.view = "home";
    }
    if (state.hostOnly && !session.role) {
      state.view = "home";
      state.settingsOpen = false;
      state.adminMode = false;
      state.event = null;
    }
    if (
      state.hostOnly &&
      [
        "private-guest-sign-in",
        "account-recovery",
        "account-management",
        "own-account",
        "personal-account",
        "personal-contacts",
        "username-recovery",
        "firebase-enrollment",
      ].includes(state.view)
    )
      state.view = "home";
    if (state.preview) {
      const data = await api(state.preview.endpoint || "/api/admin/preview", {
        method: "POST",
        data: state.preview,
      });
      Object.assign(state, {
        data,
        publicHousehold:
          state.preview.mode === "login"
            ? { ...data.household, defaults: data.defaults, ui: data.ui }
            : null,
        session: { role: state.preview.mode === "login" ? null : "guest" },
        lastSync: new Date(),
      });
      state.templates = [];
      renderRefresh(background);
      return;
    }
    let data = null,
      templates = [],
      publicHousehold = boot.household;
    if (
      !session.role &&
      passwordlessConfig.universal &&
      passwordless.entry() &&
      !["signin", "guest", "setup"].includes(passwordless.entry())
    )
      publicHousehold = (
        await api(
          "/api/passwordless/entry?label=" +
            encodeURIComponent(passwordless.entry()),
        )
      ).household;
    if (!session.role && passwordlessConfig.universal) {
      const ref = location.pathname.match(
        /^\/invite\/([A-Za-z0-9_-]{43})$/,
      )?.[1];
      if (ref) {
        const context = await api("/api/invitations/" + ref + "/resolve");
        if (context.entry)
          publicHousehold = (
            await api(
              "/api/passwordless/entry?label=" +
                encodeURIComponent(context.entry),
            )
          ).household;
      }
    }
    const legacyHouseholdPath =
      !session.role && location.pathname.match(/^\/h\/([A-Za-z0-9_-]+)$/);
    if (legacyHouseholdPath)
      publicHousehold = await api(
        `/api/public/households/${legacyHouseholdPath[1]}`,
      );
    if (
      !background &&
      !state.hostOnly &&
      (await passwordless.routeSignIn(session, publicHousehold))
    )
      return;
    if (session.role) {
      const [accountData, adminData] = await Promise.all([
        boot.host || boot.family || api(`/api/${session.role}`),
        session.role === "host" &&
        session.platformAdmin &&
        (state.adminMode ||
          ["admin-approvals", "admin-hosts"].includes(state.view))
          ? api(state.hostOnly ? "/api/admin?view=home" : "/api/admin")
          : null,
      ]);
      data = accountData;
      if (adminData) {
        const admin = adminData;
        Object.assign(data, {
          approvals: admin.approvals,
          hosts: admin.hosts,
          deletions: admin.deletions,
        });
      }
      if (session.role === "host") templates = data.templates || [];
    }
    // Home refreshes request only essential host data. Carry workspace records
    // forward within the same validated session instead of discarding them and
    // forcing a second request or full-page redraw after a prior Address Book visit.
    if (
      background &&
      state.hostOnly &&
      session.role === "host" &&
      state.session?.role === session.role &&
      state.session?.user === session.user &&
      state.session?.household?.id === session.household?.id &&
      state.data &&
      Object.hasOwn(state.data, "guests") &&
      data &&
      !Object.hasOwn(data, "guests")
    ) {
      for (const key of [
        "personal",
        "guests",
        "deceasedContacts",
        "hostFamily",
        "savedMenu",
        "tableTemplates",
        "eventTemplates",
        "addresses",
        "templates",
      ])
        if (Object.hasOwn(state.data, key)) data[key] = state.data[key];
      templates = state.templates;
    }
    if (
      data &&
      !settingsAppearanceEvent() &&
      (state.settingsSection === "household" ||
        (state.settingsOpen && !state.hostOnly)) &&
      canManageHouseholdMembers(session) &&
      state.session?.user === session.user &&
      state.session?.household?.id === session.household?.id &&
      state.data?.personal
    )
      data.personal ??= state.data.personal;
    const familyData =
      session.role === "family"
        ? data
        : session.role === "host" &&
            state.view === "family" &&
            (!state.settingsOpen || state.settingsSection === "notifications")
          ? await api("/api/family")
          : null;
    // An editor may have opened while a background request was in flight.
    // Never adopt newer versions behind an older unsaved form.
    if (generation !== loadGeneration || (background && isEditing())) return;
    const preserveScroll = background && state.session?.role === session.role;
    const originalHomeData = state.data;
    const originalHomeSession = state.session;
    const originalHomeTemplates = state.templates;
    const originalHomeFamily = state.familyData;
    const originalHomeHousehold = state.publicHousehold;
    const previousSync = state.data?.integrations?.anylistStatus;
    const nextSync = data?.integrations?.anylistStatus;
    const syncCompleted =
      previousSync?.state === "running" &&
      nextSync?.state === "complete" &&
      previousSync.id === nextSync.id;
    const unchanged =
      background &&
      JSON.stringify([
        state.session,
        state.data,
        state.templates,
        state.publicHousehold,
        state.familyData,
      ]) ===
        JSON.stringify([
          session,
          data,
          templates,
          publicHousehold,
          familyData || state.familyData,
        ]);
    if (
      (background && state.hostOnly && !familyData) ||
      state.session?.role !== session.role ||
      state.session?.user !== session.user ||
      state.session?.household?.id !== session.household?.id
    )
      state.familyData = null;
    if (familyData) state.familyData = familyData;
    if (
      state.hostOnly &&
      session.role === "host" &&
      new URLSearchParams(location.search).get("account") === "1"
    ) {
      state.hostAccount = await api("/api/host-auth/account");
      state.view = "host-account";
      history.replaceState(null, "", location.pathname);
    }
    if (state.hostOnly)
      hostAuth.metadata(session, data?.household || publicHousehold);
    startupRevision = boot.revision;
    Object.assign(state, {
      session,
      data,
      templates,
      publicHousehold,
      entryHousehold: boot.household,
      lastSync: new Date(),
    });
    const hostEvent =
      state.hostOnly &&
      session.role === "host" &&
      state.view === "home" &&
      boot.hostEvent;
    if (hostEvent) state.event = hostEvent;
    if (!background && state.passwordless?.universal)
      await passwordless.resolveInvitation();
    // A background update that changes only the event list need not remount
    // toolbars, Quick Actions, or the rest of Home. Keep active scrolling and
    // expansion controls intact, and fall back to a full render otherwise.
    const sameHomeFrame =
      background &&
      state.view === "home" &&
      !state.event &&
      !state.settingsOpen &&
      !state.adminMode &&
      originalHomeData &&
      originalHomeSession?.role === session.role &&
      JSON.stringify(originalHomeSession) === JSON.stringify(session) &&
      [...new Set([...Object.keys(originalHomeData), ...Object.keys(data)])]
        .filter((key) => !["events", "receivedEvents"].includes(key))
        .every(
          (key) =>
            JSON.stringify(originalHomeData[key]) === JSON.stringify(data[key]),
        ) &&
      JSON.stringify(originalHomeTemplates) === JSON.stringify(templates) &&
      JSON.stringify(originalHomeFamily) === JSON.stringify(state.familyData) &&
      JSON.stringify(originalHomeHousehold) === JSON.stringify(publicHousehold);
    if (
      !unchanged &&
      !(sameHomeFrame && patchHomeCollections()) &&
      !(
        state.hostOnly &&
        ["host", "family", "admin"].includes(session.role) &&
        adoptInitialPage(hostEvent ? "host-event" : session.role)
      )
    )
      renderRefresh(preserveScroll);
    else $("#sync-status")?.replaceChildren();
    if (syncCompleted && nextSync.mode === "recipes")
      notify(C("AnyList recipes synced."));
    else if (syncCompleted && state.view === "contacts")
      notify(C("Contacts synced."));
  } catch (error) {
    if (generation !== loadGeneration) return;
    if (background) {
      $("#sync-status")?.replaceChildren(
        document.createTextNode(
          "Connection paused · your last saved information is shown",
        ),
      );
    } else
      $("#app").innerHTML =
        ui`<main id="main"><div class="panel"><h1>${error.status === 404 ? C("This household address is unavailable.") : C("Couldn’t open this page")}</h1><p>${escape(error.message)}</p>${button("reload", H("Try again"))}</div></main>`;
  } finally {
    if (!background) foregroundLoads--;
  }
}

function setupPage() {
  const setup = state.setup;
  if (!setup?.required)
    return ui`<section class="auth panel"><h1>Setup is complete</h1><p>This site already has an administrator. Setup cannot replace the account.</p>${button("host-login", H("Host Login"), "", "")}</section>`;
  if (!setup.enabled)
    return ui`<section class="auth panel"><h1>Administrator setup</h1><p>The site owner must first add an encrypted <strong>ADMIN_SETUP_TOKEN</strong> secret to the <strong>events</strong> Worker in Cloudflare, then refresh this page.</p><p>Use a unique random token of 32–256 characters from a password manager. No installation or local server is needed.</p>${button("reload", H("Check again"), "", "")}</section>`;
  return ui`<section class="auth"><p class="eyebrow">One-time owner setup</p><h1>Make Gather yours.</h1><div class="panel"><p>Enter the setup token you saved in Cloudflare, then choose your administrator login. This page locks after setup.</p><form data-form="setup">${field(H("Setup token"), "token", "", "password", 'required minlength="32" maxlength="256" autocomplete="off"')}${field(H("Administrator email"), "email", "", "email", 'required maxlength="254" autocomplete="username"')}${field(H("Household name"), "householdName", "", "text", 'required maxlength="100" autocomplete="organization"')}${field(H("Choose administrator password"), "password", "", "password", 'required minlength="12" maxlength="256" autocomplete="new-password"')}${field(H("Confirm password"), "confirmPassword", "", "password", 'required minlength="12" maxlength="256" autocomplete="new-password"')}${formError}<button>Create administrator</button></form></div><p class="small muted">Use HTTPS. Do not put the setup token in the URL or send it through chat.</p></section>`;
}
function subdomainField() {
  return (
    M(
      '<p class="small">Your household address: <output id="household-address" aria-label="Household web address"></output></p>',
    ) +
    M(
      '<p class="small muted">Generated automatically from your household name. Routing activates automatically after verification; your invitation link works while pending.</p>',
    ) +
    M('<p id="subdomain-status" class="small" role="status"></p>')
  );
}

let addressTimer;
async function checkAddress(form) {
  const name = form.elements.name.value;
  const status = form.querySelector("#subdomain-status");
  status.textContent = "Checking address…";
  try {
    const result = await api(
      "/api/subdomains?householdName=" + encodeURIComponent(name),
    );
    if (!form.isConnected || form.elements.name.value !== name) return;
    form.querySelector("#household-address").textContent = result.suggested
      ? result.hostname
      : "";
    status.textContent = result.available
      ? `${result.hostname} is available. Registration will claim it; routing activation is pending.`
      : C(
          "That household address is unavailable or invalid. Enter a different household name.",
        );
  } catch {
    if (form.isConnected && form.elements.name.value === name)
      status.textContent =
        "Preview unavailable. Registration will recheck before claiming.";
  }
}

const householdShareUrl = () =>
  (state.hostOnly && state.shareURL) ||
  state.data.household.shareUrl ||
  location.origin + "/h/" + state.data.household.slug;
function authPage(designTarget) {
  if (state.hostOnly) return hostAuth.page();
  if (state.view === "username-recovery") return personal.page();
  if (
    state.setup?.required ||
    (location.pathname === "/setup" && state.view !== "login")
  )
    return setupPage();
  const household = state.publicHousehold;
  if (household) applyDesign(household.design, designTarget);
  if (
    state.passwordless?.enabled &&
    !state.passwordlessLegacy &&
    state.view !== "register"
  )
    return passwordless.page();
  if (state.view === "family-login" && household)
    return ui`<section class="auth"><div class="panel"><h1>${escape(household.name)}</h1><h2>Family member sign-in</h2><form data-form="family-login">${field(H("Username"), "login", "", "text", 'required autocomplete="username"')}${field(H("Password"), "password", "", "password", 'required autocomplete="current-password"')}${formError}<button>Sign in</button></form></div></section>`;
  if (state.view !== "register" && state.view !== "family-login")
    return ui`<section class="auth"><p class="eyebrow">${household ? escape(household.name) : C("Welcome to Gather")}</p>${household ? ui`<h1>INVITED YOU TO A NEW EVENT</h1>` : ui`<h1>Sign in</h1>`}<form data-form="unified-login">${field(H("Name, email or username"), "account", "", "text", 'required autocomplete="username" maxlength="200"')}${field(H("Password or Household ID"), "secret", "", "password", 'required autocomplete="current-password" maxlength="200"')}<div id="unified-suffix" hidden>${field(H("Suffix"), "suffix", "", "text", 'maxlength="30"')}</div>${formError}<button>${C("Sign in")}</button></form><div class="row">${button("username-recovery", H("Forgot username?"))}${button("register", H("Create your account"))}${household ? button("family-login", H("Family member sign-in")) : ""}</div></section>`;
  const register = state.view === "register";
  return ui`${household ? topbar({ back: "page-back" }) : ""}<section class="auth"><p class="eyebrow">A place for your people</p><h1>${register ? C("Make yourself at home.") : C("Good things begin together.")}</h1><div class="panel"><h2>${register ? C("Create your host account") : C("Host Login")}</h2><p class="muted">${register ? C("Registration is available only for administrator-approved email addresses. No emails will be sent.") : C("Plan a little. Gather a lot.")}</p><form data-form="${register ? "register" : "login"}">${field(H("Email address"), "email", "", "email", 'required autocomplete="username" maxlength="254"')}${field(H("Password"), "password", "", "password", `required minlength="12" maxlength="256" autocomplete="${register ? "new-password" : "current-password"}"`)}${register ? field(H("Family household name"), "name", "", "text", 'required maxlength="100" placeholder="Household name"') + subdomainField() + ui`<fieldset><legend>Already have a guest account? · optional</legend>${field(H("Existing private username"), "existingUsername", "", "text", 'autocomplete="off"')}${field(H("Existing Household ID"), "existingHouseholdId", "", "password", 'inputmode="numeric" maxlength="4" autocomplete="off"')}</fieldset>` + familyLogoChoice() : ""}${formError}<button>${register ? C("Create account") : C("Sign in")}</button></form></div><p class="small">${register ? C("Already registered?") : C("Approved to host?")} ${button(register ? "host-login" : "register", register ? C("Sign in") : C("Create your account"), "", "quiet")}</p></section>`;
}
function topActions(event) {
  if (state.settingsOpen && state.session?.role === "host")
    return topbar({
      title: C("Settings"),
      extra: editorActions("Save", "settings-editor-cancel", "save-settings"),
    });
  if (["card-editor", "card-preview"].includes(state.view))
    return tools.cardTopbar();
  const role = state.session?.role;
  if (role === "host" && state.adminMode) return topbar({ back: "page-back" });
  if (event)
    return eventTopbar(
      state.session,
      ["event-extra-page", "event-member-home"].includes(state.view),
    );
  return "";
}
function settingsPage() {
  return ui`<section class="panel"><h1>Settings</h1>${button("logout", H("Sign Out"))}</section>`;
}
function patchHomeCollections() {
  const main = $("#main");
  if (!main || !main.querySelector(":scope > .hero")) return false;
  const role = state.session?.role;
  if (!state.data?.events || !["host", "guest"].includes(role)) return false;
  const { home, received } = homeEventCollections(
    role,
    state.data.household,
    state.data.events,
    state.data.receivedEvents || [],
  );
  const previous = main.querySelector(
    ":scope > .home-invitations:not(.received-invitations), :scope > .panel.empty",
  );
  if (!previous) return false;
  const archivedOpen = previous.querySelector("details")?.open === true;
  const replacement = document.createRange().createContextualFragment(home);
  const updated = replacement.firstElementChild;
  if (previous.dataset.layoutItem)
    updated.dataset.layoutItem = previous.dataset.layoutItem;
  previous.replaceWith(updated);
  if (archivedOpen) {
    const archived = updated.querySelector("details");
    if (archived) archived.open = true;
  }
  const oldReceived = main.querySelector(":scope > .received-invitations");
  if (received) {
    const replacementReceived = document
      .createRange()
      .createContextualFragment(received).firstElementChild;
    if (oldReceived) oldReceived.replaceWith(replacementReceived);
    else
      (main.querySelector(":scope > #page-settings") || updated).after(
        replacementReceived,
      );
  } else oldReceived?.remove();
  for (const card of main.querySelectorAll(".home-invitations article.card")) {
    const key = card.querySelector('[data-action="open-event"]')?.dataset.id;
    const invitation = [
      ...state.data.events,
      ...(state.data.receivedEvents || []),
    ].find((event) => (event.invitationKey || event.id) === key);
    if (invitation)
      applyDesign(
        invitation.invitingHousehold?.ui?.design ||
          state.data.ui?.design ||
          state.data.household.design,
        card,
      );
  }
  return true;
}

const pageTrail = [];
const browserPages = new Map();
const browserSession = crypto.randomUUID();
let browserPage = 0,
  nextBrowserPage = 0;
let currentPage = null,
  pageIdentity = "",
  returningToPage = false;
function rememberPage() {
  const identity = JSON.stringify([
    state.session?.role,
    state.session?.user,
    state.session?.household?.id || state.session?.household?.slug,
    state.publicHousehold?.slug,
  ]);
  if (identity !== pageIdentity) {
    pageTrail.length = 0;
    browserPages.clear();
    browserPage = 0;
    currentPage = null;
    state.settingsReturn = null;
    state.eventLayoutDraft = null;
    state.eventInviteDraft = null;
    state.cardRecords = [];
    state.cardTemplates = [];
    state.cardsPageMarkup = "";
    state.settingsEvent = null;
    state.settingsOpen = false;
    resetContactInvites();
    state.rsvpMarkup = "";
    state.manualRSVP = null;
    state.hostRSVPList = null;
    state.familyHistory = null;
    state.editingResponse = null;
    pageIdentity = identity;
  }
  if (state.preview || state.example || state.view === "management") return;
  const page = {
    view: state.view,
    recipientGrant: state.visitor?.grant,
    event: state.event,
    actionEvent: state.actionEvent?.id,
    settingsOpen: !!state.settingsOpen,
    settingsSection: inlineHostSettings() ? state.settingsSection || "" : "",
    adminMode: !!state.adminMode,
    family: family.navigation(),
    familyHistory: state.view === "family-history" ? state.familyHistory : null,
    hostRSVPList: state.view === "host-rsvp-list" ? state.hostRSVPList : null,
    rolePreview: state.eventRolePreview ? { ...state.eventRolePreview } : null,
    extraPage: ["event-extra-page", "event-member-home"].includes(state.view)
      ? extraPages.navigation()
      : null,
    scroll: scrollY,
  };
  const route = (p) =>
    JSON.stringify([
      p.view,
      p.event,
      p.settingsOpen,
      p.settingsSection,
      p.adminMode,
      p.rolePreview?.role?.id,
      p.extraPage?.active?.id,
      p.extraPage?.member?.id,
      p.rolePreview?.page?.id,
      p.view === "family" ? [p.family.selected, p.family.section] : null,
      p.familyHistory?.group,
      p.familyHistory?.selected,
      p.familyHistory?.person,
      p.familyHistory?.tree,
      p.hostRSVPList?.data.event.id,
      p.view === "cards-page" ? p.actionEvent : null,
    ]);
  const eventURL =
    state.hostOnly && state.session.role === "host" && location.pathname === "/"
      ? new URL(location.href)
      : undefined;
  if (eventURL) {
    if (
      ["home", "event-extra-page"].includes(page.view) &&
      page.event &&
      !page.settingsOpen &&
      !page.adminMode
    )
      eventURL.searchParams.set("event", page.event);
    else eventURL.searchParams.delete("event");
  }
  const changed = currentPage && route(currentPage) !== route(page);
  const previousBrowserPage = browserPage;
  if (changed && !returningToPage) {
    currentPage.scroll = scrollY;
    pageTrail.push(currentPage);
    if (pageTrail.length > 50) pageTrail.shift();
    const previous = browserPages.get(browserPage);
    if (previous) previous.page.scroll = scrollY;
    browserPage = ++nextBrowserPage;
    const { gatherPopup, ...entry } = history.state || {};
    const next = { ...entry, gather: browserSession, page: browserPage };
    if (gatherPopup) history.replaceState(next, "", eventURL);
    else history.pushState(next, "", eventURL);
  } else if (!browserPage) {
    browserPage = ++nextBrowserPage;
    history.replaceState(
      { ...history.state, gather: browserSession, page: browserPage },
      "",
      eventURL,
    );
  } else if (eventURL && eventURL.href !== location.href)
    history.replaceState(history.state, "", eventURL);
  browserPages.set(browserPage, {
    previous:
      changed && !returningToPage
        ? previousBrowserPage
        : browserPages.get(browserPage)?.previous,
    page,
    trail: [...pageTrail],
    settingsReturn: state.settingsReturn,
    rsvpMarkup: state.rsvpMarkup,
    editingResponse: state.editingResponse,
    manualRSVP: state.manualRSVP,
  });
  currentPage = page;
}
async function returnFromSettings() {
  const target = state.settingsReturn;
  if (!target) {
    state.settingsOpen = false;
    return previousPage();
  }
  if (
    target.view === "family" &&
    !(await family.restoreNavigation(target.family))
  )
    throw new Error("The previous page is no longer available.");
  if (
    target.view === "home" &&
    target.event &&
    !state.data.events?.some((e) => (e.invitationKey || e.id) === target.event)
  )
    throw new Error("The previous page is no longer available.");
  pageTrail.splice(0, pageTrail.length, ...target.trail);
  currentPage = target.page;
  Object.assign(state, {
    view: target.view,
    event: target.event,
    adminMode: target.adminMode,
    settingsOpen: false,
    settingsSection: target.page?.settingsSection || "",
    settingsReturn: null,
    actionEvent:
      state.data.events?.find((e) => e.id === target.actionEvent) || null,
  });
  returningToPage = true;
  try {
    render();
  } finally {
    returningToPage = false;
  }
  requestAnimationFrame(() => window.scrollTo(0, target.scroll || 0));
}
async function previousPage() {
  const previous = pageTrail.at(-1);
  if (!previous) {
    notify(C("No previous page in this session."));
    return;
  }
  const entry = browserPages.get(browserPage)?.previous;
  if (entry && browserPages.has(entry)) {
    history.back();
    return;
  }
  pageTrail.pop();
  if (!(await restorePage(previous))) pageTrail.push(previous);
}
function recipientPageAvailable(page) {
  return (
    state.session?.role !== "visitor" ||
    ![
      "rsvp-page",
      "event-member-home",
      "event-extra-page",
      "recipient-family",
      "recipient-family-review",
      ...recipientRSVPSteps,
    ].includes(page.view) ||
    (!page.recipientGrant && page.view === "event-extra-page") ||
    (!!page.recipientGrant && page.recipientGrant === state.visitor?.grant)
  );
}
async function restorePage(previous) {
  if (!recipientPageAvailable(previous)) return false;
  if (
    previous.view === "family" &&
    !(await family.restoreNavigation(previous.family))
  ) {
    notify(C("The previous page is no longer available."));
    return false;
  }
  if (
    previous.event &&
    ![
      ...(state.data?.events || []),
      ...(state.data?.receivedEvents || []),
    ].some((e) => (e.invitationKey || e.id) === previous.event)
  ) {
    notify(C("The previous page is no longer available."));
    return false;
  }
  resetContactInvites();
  state.actionEvent =
    state.data?.events?.find((event) => event.id === previous.actionEvent) ||
    null;
  extraPages.restoreNavigation(previous.extraPage);
  Object.assign(state, {
    view: previous.view,
    familyHistory: previous.familyHistory,
    hostRSVPList: previous.hostRSVPList,
    event: previous.event,
    settingsOpen: previous.settingsOpen,
    settingsSection: previous.settingsSection,
    adminMode: previous.adminMode,
    eventRolePreview: previous.rolePreview || null,
  });
  returningToPage = true;
  try {
    render();
  } finally {
    returningToPage = false;
  }
  requestAnimationFrame(() => window.scrollTo(0, previous.scroll || 0));
  return true;
}
window.addEventListener("popstate", async ({ state: entry }) => {
  if (
    entry?.gather !== browserSession ||
    entry.gatherPopup ||
    entry.page === browserPage
  )
    return;
  const target = browserPages.get(entry.page);
  if (!target || !recipientPageAvailable(target.page)) return;
  browserPage = entry.page;
  pageTrail.splice(0, pageTrail.length, ...target.trail);
  Object.assign(state, {
    settingsReturn: target.settingsReturn,
    rsvpMarkup: target.rsvpMarkup,
    editingResponse: target.editingResponse,
    manualRSVP: target.manualRSVP,
  });
  try {
    await restorePage(target.page);
  } catch (error) {
    notify(error.message);
  }
});

function applySettingsPalette(target) {
  const household = state.data?.household || state.publicHousehold;
  const settingsUI = resolveUI(state.platformUI, {
    design: settingsPageDesign(household),
  });
  applyDesign(settingsUI.design, target);
  state.activeUI = settingsUI;
}

function render(target = $("#app"), example = false) {
  if (
    !example &&
    currentPage?.view === "contacts" &&
    state.view !== "contacts"
  ) {
    state.familyMemberEditing = null;
    state.familyMemberDraft = null;
  }
  if (
    !example &&
    ["recipient-family", "recipient-family-review"].includes(state.view) &&
    !state.visitor?.family
  )
    state.view = "home";
  if (
    !example &&
    recipientRSVPSteps.includes(state.view) &&
    !state.visitor?.rsvpDraft
  )
    state.view = "home";
  if (
    !example &&
    !returningToPage &&
    state.data?.household &&
    hasEmbeddedHostSettings()
  ) {
    const scope = `${state.data.household.id}:${visibleAppearanceEvent()?.id || "home"}`;
    if (embeddedSettingsScope !== scope) state.settingsSection = "";
  }
  if (!example) rememberPage();
  const designTarget = example ? target : document.documentElement;
  const existingEditor = !example && document.querySelector("#editor");
  if (existingEditor && target.contains(existingEditor))
    document.body.append(existingEditor);
  const existingGuest =
    !example && document.querySelector("form[data-form=guest]");
  const keepGuest =
    state.editingGuest &&
    existingGuest &&
    existingGuest.dataset.guest === (state.editingGuest?.id || "new");
  if (keepGuest) existingGuest.remove();
  const activeEvent = [
    ...(state.data?.events || []),
    ...(state.data?.receivedEvents || []),
  ].find((e) => (e.invitationKey || e.id) === state.event);
  if (
    !example &&
    state.eventRolePreview &&
    (state.eventRolePreview.event !== activeEvent?.id ||
      state.session?.role !== "host" ||
      state.view !== "home")
  )
    state.eventRolePreview = null;
  const rolePreview = !example && state.eventRolePreview;
  let active =
    activeEvent?.ui ||
    state.data?.ui ||
    resolveUI(state.platformUI, state.publicHousehold?.ui, {
      design: state.publicHousehold?.design,
    });
  if (state.session?.role === "guest" && !activeEvent && !state.preview) {
    active = resolveUI(state.platformUI, {
      design: appearancePreset("dark", state.platformUI?.design),
    });
    state.activeUI = active;
  }
  if (
    state.session?.role === "guest" &&
    state.data?.personal?.account.needsUsername &&
    !state.session?.passwordless &&
    !state.preview &&
    !example
  ) {
    state.view = "personal-account";
    state.event = null;
  }
  configureCopy(active);
  applyDesign(active.design, designTarget);
  const role = rolePreview ? "visitor" : state.session?.role;
  if (state.view === "admin-home" && role === "host") {
    state.view = "home";
    state.adminMode = false;
  }
  let content = "",
    event = null,
    standardHome = false,
    standardEvent = false,
    standardFamily = false;
  if (state.hostOnly && location.pathname === "/guest")
    content = ui`<section class="auth"><h1>Open your event invitation</h1><p>Guest sign-in has been retired. Use the event link shared by your host. No guest account is required.</p></section>`;
  else if (state.hostOnly && hostAuth.authEntry()) content = hostAuth.page();
  else if (
    state.hostOnly &&
    state.view === "host-admin-stepup" &&
    role === "host"
  )
    content = hostAuth.stepUpPage();
  else if (
    state.hostOnly &&
    state.view === "admin-wedding-import" &&
    (role === "admin" || state.session?.platformAdmin)
  )
    content = weddingImport.page();
  else if (state.hostOnly && state.view === "share-event" && role === "host")
    content = browseInformationPage(
      C("Evite"),
      ui`<ul class="browse-rows">${state.data.events
        .filter((e) => !eventHasPassed(e))
        .map((e) =>
          row({
            title: escape(e.title),
            action: "share-event-select",
            id: e.id,
            symbol: "share",
          }),
        )
        .join("")}</ul>`,
    );
  else if (state.view === "event-pages-manage" && role) {
    event = selectedEvent();
    content = extraPages.page();
  } else if (
    state.hostOnly &&
    ["recipient-security", "recipient-children"].includes(state.view) &&
    role === "host"
  )
    content = recipients.page();
  else if (state.hostOnly && state.view === "host-account" && role === "host")
    content = hostAuth.accountPage();
  else if (
    state.hostOnly &&
    ["admin-approvals", "admin-hosts"].includes(state.view) &&
    (role === "admin" || state.session?.platformAdmin)
  )
    content = hostAdmin.page();
  else if (state.view === "account-recovery") content = recoveryQueue.page();
  else if (
    ["account-management", "private-guest-sign-in", "own-account"].includes(
      state.view,
    )
  )
    content = accounts.page();
  else if (
    state.view.startsWith("personal-") ||
    state.view === "username-recovery"
  )
    content = personal.page();
  else if (state.view === "firebase-enrollment") content = passwordless.page();
  else if (state.view === "passwordless-security")
    content = passwordless.securityPage();
  else if (role === "visitor" && state.view === "recipient-access")
    content = recipientAccessTopbar() + recipientAccessContent(state.hostOnly);
  else if (role === "visitor" && state.view === "recipient-family-review")
    content = recipientFamilyReview();
  else if (role === "visitor" && state.view === "recipient-family")
    content = recipientFamilyPage();
  else if (role === "visitor" && recipientRSVPSteps.includes(state.view))
    content = recipientRSVPPage();
  else if (role && state.view === "rsvp-page")
    content = ui`${topbar({ title: C("RSVP"), back: "rsvp-cancel" })}<section class="panel"><h1>${C(state.manualRSVP?.hostFamily ? "RSVP for your family" : state.manualRSVP ? "Record guest RSVP" : "Will you join us?")}</h1><form data-form="rsvp">${state.rsvpMarkup}${formError}${editorActions("RSVP", "rsvp-cancel")}</form>${extraPages.memberButtons(selectedEvent()?.pageMembers || [])}</section>`;
  else if (
    role === "host" &&
    state.view === "family-history" &&
    state.familyHistory
  )
    content = familyHistory.page();
  else if (
    role === "host" &&
    state.view === "host-rsvp-list" &&
    state.hostRSVPList
  )
    content = hostRSVPPage();
  else if (state.view === "rsvp-cards") content = rsvpCards.page();
  else if (state.view === "cards-page") content = tools.cardsPage();
  else if (state.view === "card-preview") content = tools.cardPreviewPage();
  else if (state.view === "card-editor" && ["host", "admin"].includes(role))
    content = tools.cardEditorPage();
  else if (role && state.view === "management") content = "";
  else if (role && state.view === "settings") content = settingsPage();
  else if (role === "host" && state.view === "contacts")
    content = contactsPage();
  else if (!role) content = authPage(designTarget);
  else if (role === "family" || state.view === "family") {
    const navigation = family.navigation();
    standardFamily =
      role === "family" &&
      state.hostOnly &&
      !example &&
      !navigation.selected &&
      !navigation.section &&
      !navigation.showSearch &&
      !navigation.search;
    content = standardFamily
      ? familyHomeContent(state.familyData || state.data, button)
      : example
        ? family.renderExample(state.exampleRecord)
        : family.render() +
          (role === "family" ? button("my-account", H("My account")) : "");
  } else if (
    role === "host" &&
    state.session.platformAdmin &&
    ["admin-approvals", "admin-hosts"].includes(state.view)
  ) {
    content =
      ui`${topbar({ title: C("Hosts"), back: "page-back" })}<section class="panel"><h2>Approved emails</h2><form data-form="approval">${field(H("Email address"), "email", "", "email", "required")}${formError}<button>Approve host</button></form><ul class="guest-list">${state.data.approvals.map((a) => ui`<li class="row between"><span>${escape(a.email)}</span>${button("revoke", H("Remove"), `data-email="${escape(a.email)}"`, "quiet")}</li>`).join("") || M('<li class="muted">No pending approvals.</li>')}</ul></section><section class="panel"><h2>Registered hosts</h2>${button("account-management", H("Registered accounts"))}${button("account-recovery", H("Account Recovery"))}<ul>${state.data.hosts.map((h) => ui`<li>${escape(h.email)} ${button("admin-household-identity", H("Household name / domain"), `data-id="${h.id}"`)} ${h.logoRequested ? ui`<span class="small">Family icon requested</span>` : ""} ${button("recover-owner", H("Recover owner sign-in"), `data-id="${h.id}"`)}${h.platformAdmin ? ui`<span>Administrator tools enabled</span>` : button("grant-platform-access", H("Make administrator"), `data-id="${h.id}"`)}${button("delete-host", H("Delete account"), `data-id="${h.id}"`, "danger")}</li>`).join("") || M("<li>No hosts yet.</li>")}</ul><p class="small muted">Host guest records and RSVPs are not included here.</p></section>` +
      hostAdmin.transitionPage() +
      tools.cleanupPanel();
  } else {
    event = [...state.data.events, ...(state.data.receivedEvents || [])].find(
      (e) => (e.invitationKey || e.id) === state.event,
    );
    state.activeUI =
      event?.ui ||
      state.data.ui ||
      resolveUI(
        state.platformUI,
        { design: state.data.household.design },
        { design: event?.design },
      );
    if (role === "guest" && !event) {
      state.activeUI = resolveUI(state.platformUI, {
        design: appearancePreset("dark", state.platformUI?.design),
      });
    }
    if (state.activeUI !== active)
      applyDesign(state.activeUI.design, designTarget);
    if (event) {
      standardEvent = true;
      if (state.eventLayoutDraft?.event === event.id)
        event = {
          ...event,
          informationLayout: state.eventLayoutDraft.informationLayout,
        };
      if (rolePreview)
        event = {
          ...event,
          extraPages: rolePreview.pages,
          recipientVerified: false,
          pageMembers: [],
          response: undefined,
          totals: event.hideGuestTotals ? undefined : event.totals,
        };
      content = eventPage(event, {
        role,
        hostOnly: state.hostOnly,
        rolePreviewName: rolePreview ? rolePreview.role.name : undefined,
        layouts: state.activeUI.layouts,
        eventInformationOverride: rolePreview
          ? extraPages.rolePreviewInformation()
          : extraPages.information(),
        includePrintSummary: !example,
      });
    } else {
      state.event = null;
      standardHome = role === "host" && state.view === "home";
      content = standardHome
        ? hostHomeContent(state.data, state.hostOnly)
        : ui`<section class="hero"><p class="eyebrow">${role === "host" ? C("Your gathering place") : C("Welcome")}</p><h1>${escape(role === "guest" ? state.data.personal?.person.name || fullName(state.data.guest) : state.data.household.name)}</h1>${role === "guest" ? M('<p class="muted">Your invitations, all in one place.</p>') : ""}</section>${role === "guest" ? personal.homeActions() : ""}${homeEventCollections(role, state.data.household, state.data.events).home}`;
    }
  }
  const handoffs = state.session?.administratorInheritance || [];
  if (state.session?.platformAdmin && state.view === "admin-hosts") {
    const scheduled = handoffs.find((handoff) => handoff.successor);
    content += ui`<section class="panel"><h2>${C("Administrator inheritance")}</h2>${scheduled ? ui`<p>${C(scheduled.accepted ? "Successor accepted" : "Nominated successor")} · ${escape(scheduled.successor)} · ${escape(scheduled.date)} (${escape(scheduled.timeZone)})</p>${button("administrator-inheritance-cancel", H(scheduled.accepted ? "Revoke successor access" : "Cancel succession"))}` : ""}${scheduled?.accepted ? "" : button("administrator-inheritance-schedule", H(scheduled ? "Choose another successor" : "Schedule succession"))}${button("family-history-open", H("Family History"))}</section>`;
  }
  if (standardHome) {
    const incoming = handoffs.filter((handoff) => !handoff.successor);
    if (incoming.length)
      content += ui`<section class="panel"><h2>${C("Administrator inheritance")}</h2>${incoming.some((handoff) => handoff.canAccept) ? ui`<p>${C("Accept only when your predecessor can no longer manage Gather because of illness or death.")}</p>` : ""}${incoming.map((handoff) => ui`<p>${C("Predecessor’s expiration date")} ${escape(handoff.date)} (${escape(handoff.timeZone)})</p>${handoff.canAccept ? button("administrator-inheritance-accept", H("Accept as successor"), `data-id="${escape(handoff.id)}"`) : ui`<p>${C("You are the successor.")}</p>`}`).join("")}</section>`;
  }
  const compactPage =
    !example &&
    !state.preview &&
    !standardHome &&
    !standardFamily &&
    !standardEvent &&
    state.view !== "home" &&
    !["event-extra-page", "event-member-home"].includes(state.view) &&
    !(state.view === "rsvp-page" && role !== "host") &&
    !(
      role === "visitor" &&
      [
        "recipient-access",
        "recipient-family",
        "recipient-family-review",
        ...recipientRSVPSteps,
      ].includes(state.view)
    );
  designTarget.toggleAttribute("data-compact-page", compactPage);
  const pageLayout = standardHome ? "hostHome" : standardEvent ? "event" : "";
  // Use the same event chrome and container geometry after in-document navigation.
  if (standardEvent)
    target.dataset.pageChrome = role === "visitor" ? "visitor" : "host-event";
  else target.removeAttribute("data-page-chrome");
  const guestNeedsUsername =
    role === "guest" &&
    state.data?.personal?.account.needsUsername &&
    !state.session.passwordless;
  target.innerHTML =
    pageHeader({
      event,
      role,
      householdName: state.publicHousehold?.name || state.data?.household?.name,
      showBrand:
        (!compactPage || !role) &&
        !event &&
        !state.view.startsWith("event-") &&
        ![
          "recipient-access",
          "recipient-family",
          "recipient-family-review",
          ...recipientRSVPSteps,
          "rsvp-page",
        ].includes(state.view),
      navigation: standardHome
        ? homeTopbar(state.session.platformAdmin)
        : standardFamily
          ? familyHomeTopbar(
              (state.familyData || state.data).member,
              (state.familyData || state.data).preferences,
            )
          : rolePreview
            ? eventTopbar({ role: "visitor" }, !!state.eventRolePreview?.page)
            : topActions(event),
    }) +
    mainContent(content, role && state.view !== "card-editor", pageLayout) +
    (role || state.preview
      ? pageToolbar(
          event,
          {
            role,
            preview: state.preview,
            guestNeedsUsername,
            recipientGrant: state.visitor?.grant,
            home: standardHome,
            eventPage: standardEvent,
            hostOnly: state.hostOnly,
            embeddedSettings: hasEmbeddedHostSettings(),
          },
          standardEvent,
        )
      : "");
  if (!example && !rolePreview && target === $("#app"))
    mountEmbeddedHostSettings();
  for (const checkbox of target.querySelectorAll(
    "[data-contact-household][data-partial], [data-contact-family][data-partial]",
  ))
    checkbox.indeterminate = true;
  if (keepGuest)
    target
      .querySelector(
        `[data-contact-editor="${state.editingGuest?.id || "new"}"]`,
      )
      ?.append(existingGuest);
  if (!example && state.view === "contacts") familyAddresses.mount();
  const embeddedTop = target.querySelector("#main .app-topbar");
  if (embeddedTop)
    target.querySelector("#top-navigation").replaceChildren(embeddedTop);
  if (
    embeddedTop &&
    !target.querySelector("#main .editor-actions") &&
    state.settingsOpen &&
    role === "host" &&
    state.view !== "personal-family" &&
    (!inlineHostSettings() ||
      ![
        "notifications",
        "password",
        "members",
        "administrator",
        "saved-dishes",
      ].includes(state.settingsSection))
  )
    embeddedTop
      .querySelector(".browse-top-actions")
      ?.insertAdjacentHTML(
        "beforeend",
        editorActions("Save", "settings-editor-cancel", "save-settings"),
      );
  if (role && !state.preview) {
    const footer = target.querySelector(":scope > .toolbar");
    if (footer) {
      const topActions = target.querySelector(
        "#top-navigation .browse-top-actions",
      );
      const placeTop = (control) => {
        const trigger = control.matches(".browse-menu")
          ? control.querySelector("summary")
          : control;
        trigger.classList.add("nav-control", "labeled-tool");
        topActions.append(control);
      };
      for (const search of target.querySelectorAll(
        '#top-navigation .nav-control[data-icon="search"]',
      ))
        placeTop(search);
      const create =
        footer.querySelector('[data-icon="plus"]') ||
        target.querySelector(
          '#top-navigation .toolbar-create, #top-navigation .nav-control[data-icon="plus"]',
        );
      if (create && !footer.contains(create)) footer.append(create);
      for (const action of target.querySelectorAll(
        '#top-navigation [data-action^="card-"],#top-navigation [data-action="download-card"],#top-navigation [data-action="download-png"],#top-navigation [data-action="print-card"],#top-navigation [data-action="share-card"],#top-navigation [data-action="email-card"]',
      ))
        action.classList.add("labeled-tool");
      const sortItems = standardFamily
        ? []
        : [
            ...target.querySelectorAll(
              '#top-navigation [data-action^="family-sort-"]',
            ),
          ];
      if (sortItems.length) {
        topActions.insertAdjacentHTML(
          "beforeend",
          menu(
            "Sort",
            "sort",
            sortItems.map((el) => ({
              action: el.dataset.action,
              label: el.textContent,
              checked: el.getAttribute("aria-checked") === "true",
            })),
          ),
        );
        const sortingMenu = topActions.lastElementChild;
        sortingMenu.classList.add("toolbar-create");
        const summary = sortingMenu.querySelector("summary");
        summary.classList.add("nav-control");
        summary.innerHTML = toolContents("Sort", "sort");
        placeTop(sortingMenu);
        sortItems.forEach((el) => el.remove());
      }
      const tasks = target.querySelector(
        '#top-navigation [data-action="family-mine"]',
      );
      if (tasks && !standardFamily) {
        topActions.insertAdjacentHTML(
          "beforeend",
          tool("family-mine", "My Tasks", "", "task"),
        );
        placeTop(topActions.lastElementChild);
        tasks.remove();
      }
      const sync = target.querySelector(
        '[data-action="contacts-anylist-sync"]',
      );
      if (sync) {
        sync.setAttribute("aria-label", sync.textContent.trim());
        sync.innerHTML = toolContents(
          state.data.integrations?.anylistStatus?.state === "running"
            ? "Syncing…"
            : "Sync",
          "sync",
        );
        placeTop(sync);
      }
      for (const details of target.querySelectorAll(
        "#top-navigation .browse-menu",
      ))
        if (!details.querySelector('[role="menu"]')?.children.length)
          details.remove();
      if (!standardEvent)
        for (const { action, label, icon } of pageToolbarExtras(
          role,
          state.visitor?.grant,
          guestNeedsUsername,
          hasEmbeddedHostSettings(),
        ))
          footer.insertAdjacentHTML("beforeend", tool(action, label, "", icon));
      const home = footer.querySelector(':scope > [data-action="home"]');
      if (home) {
        const controls = () =>
          [...footer.children].filter((item) =>
            item.matches(".nav-control, .browse-menu"),
          );
        const center = Math.floor((controls().length - 1) / 2);
        home.remove();
        create?.remove();
        const anchor =
          controls()[Math.max(0, center - Number(!!create))] ?? null;
        if (create) footer.insertBefore(create, anchor);
        footer.insertBefore(home, anchor);
      }
    }
  }
  if (
    role &&
    !inlineHostSettings() &&
    (state.passwordless?.enabled || state.session?.passwordless) &&
    (state.settingsOpen || state.view === "settings")
  ) {
    const list = target.querySelector("#main .browse-rows");
    if (
      list &&
      role === "host" &&
      (state.passwordless?.firebaseEnabled || state.passwordless?.firebase)
    )
      list.insertAdjacentHTML(
        "beforeend",
        row({
          title: C("Set up phone sign-in"),
          symbol: "settings",
          action: "firebase-enroll",
        }),
      );
    if (list)
      list.insertAdjacentHTML(
        "beforeend",
        row({
          title: C("Sign out other devices"),
          symbol: "logout",
          action: "passwordless-revoke",
        }),
      );
    if (list)
      list.insertAdjacentHTML(
        "beforeend",
        row({
          title: C("Sign out all devices"),
          symbol: "logout",
          action: "passwordless-revoke-all",
        }),
      );
    if (!list)
      target
        .querySelector("#main .panel")
        ?.insertAdjacentHTML(
          "beforeend",
          button("passwordless-revoke", H("Sign out other devices")) +
            button("passwordless-revoke-all", H("Sign out all devices")),
        );
    if (list && state.session.adminStepUpAvailable)
      list.insertAdjacentHTML(
        "beforeend",
        row({
          title: C("Administrator tools"),
          symbol: "settings",
          action: "passwordless-admin-open",
        }),
      );
  }
  if (state.settingsOpen && role === "host") {
    const details = target.querySelector(".settings-details"),
      logout = target
        .querySelector('#main [data-action="logout"]')
        ?.closest(".browse-row");
    if (!inlineHostSettings() && details && logout) {
      const list = document.createElement("ul");
      list.className = "browse-rows settings-signout";
      list.append(logout);
      details.after(list);
    }
    target
      .querySelectorAll(
        '.inline-event-details > button:not([type="button"]),.inline-household-details button:not([type="button"])',
      )
      .forEach((button) => button.remove());
    target
      .querySelector('#top-navigation [data-action="save-settings"]')
      ?.classList.add("labeled-tool");
  }
  if (!event && role)
    for (const card of target.querySelectorAll("article.card")) {
      const key = card.querySelector('[data-action="open-event"]')?.dataset.id;
      const invitation = [
        ...(state.data.events || []),
        ...(state.data.receivedEvents || []),
      ].find((e) => (e.invitationKey || e.id) === key);
      if (invitation)
        applyDesign(
          invitation.invitingHousehold?.ui?.design ||
            state.data.ui?.design ||
            state.data.household.design,
          card,
        );
    }
  const eventContext =
    event ||
    (state.settingsOpen
      ? settingsAppearanceEvent()
      : [
            "recipient-access",
            "rsvp-page",
            "rsvp-cards",
            "cards-page",
            "card-preview",
            "card-editor",
          ].includes(state.view)
        ? state.actionEvent || activeEvent
        : state.eventInviteDraft?.record);
  if (compactPage) applySettingsPalette(designTarget);
  else if (state.hostOnly && eventContext?.ui) {
    applyDesign(eventContext.ui.design, designTarget);
    state.activeUI = eventContext.ui;
  } else if (
    state.settingsOpen ||
    state.view === "settings" ||
    state.view === "personal-family" ||
    state.view === "personal-account" ||
    (state.hostOnly &&
      !standardHome &&
      !standardFamily &&
      !standardEvent &&
      !(state.view === "home" && role === "admin") &&
      !(
        state.view === "home" &&
        !role &&
        location.pathname === "/" &&
        !hostAuth.authEntry()
      ))
  )
    applySettingsPalette(designTarget);
  applyPersonalLayouts(target, active);
  if (state.eventLayoutDraft) {
    target.querySelector(".top-shell")?.classList.add("appearance-active");
    target
      .querySelector("#appearance-toolbar")
      ?.insertAdjacentHTML("beforeend", eventLayoutEditor());
  }
  if (!example) {
    if (state.view === "management" && existingEditor)
      target.querySelector("#main").append(existingEditor);
    measureChrome();
    if (appearance.active()) appearance.chrome();
  }
  if (!example)
    document.body.classList.toggle(
      "card-editor-active",
      state.view === "card-editor",
    );
  if (state.view === "card-preview") {
    tools.mountCardPreview();
    return;
  }
  if (state.view === "card-editor") {
    tools.mountCardEditor();
    return;
  }
  if (
    !standardHome &&
    !standardEvent &&
    role !== "family" &&
    ![
      "family",
      "contacts",
      "management",
      "cards-page",
      "card-preview",
      "rsvp-page",
      "settings",
      "admin-hosts",
      "admin-approvals",
    ].includes(state.view)
  )
    applyLayoutDOM(event, role, target);
}
function modal(title, content, form = "", save = C("Save"), popup = false) {
  const dialog = $("#editor");
  const inline =
    !popup &&
    (((state.session?.role === "admin" || state.adminMode) &&
      form !== "delete-host") ||
      state.settingsOpen);
  if (inline) state.managementKind = state.nextManagementKind || form;
  state.nextManagementKind = null;
  if (inline && state.view !== "management") {
    state.managementReturn = state.view;
    state.view = "management";
    render();
  }
  if (inline)
    dialog.classList.remove("gather-popup", "event-popup-page-scroll");
  dialog.classList.toggle("inline-management", !!inline);
  dialog.classList.toggle("centered-popup", popup);
  dialog.setAttribute("role", inline ? "region" : "dialog");
  dialog.innerHTML = ui`${dialogHeading(escape(title), H("Close editor"))}${form ? ui`<form data-form="${form}">` : ""}${dialogBody(content + formError)}${form && form !== "ui-settings" ? ui`${editorActions(save)}` : ""}${form ? "</form>" : ""}`;
  if (inline) {
    $("#main").append(dialog);
    if (!dialog.open) dialog.show();
  } else if (!dialog.open) dialog.showModal();
  measureChrome();
}
const closeModal = () => {
  const dialog = $("#editor"),
    inline = dialog.classList.contains("inline-management");
  dialog.close();
  document.body.append(dialog);
  dialog.replaceChildren();
  dialog.classList.remove(
    "inline-management",
    "centered-popup",
    "gather-popup",
  );
  state.actionEvent = null;
  if (inline) {
    state.view = state.managementReturn || "home";
    if (state.session?.role === "host" && state.view === "home")
      state.adminMode = false;
    state.managementReturn = null;
    render();
  }
  measureChrome();
};
const selectedEvent = () =>
  (state.settingsOpen && settingsAppearanceEvent()) ||
  state.actionEvent ||
  (state.view === "host-rsvp-list" && state.hostRSVPList?.data.event) ||
  [...(state.data.events || []), ...(state.data.receivedEvents || [])].find(
    (e) => (e.invitationKey || e.id) === state.event,
  );
function familyLogoChoice() {
  return ui`<fieldset><legend>Family logo / icon</legend>${radio(C("Ask Kassandra to create an icon for me"), "logoChoice", { value: "request", checked: true })}${radio(C("Upload my own icon"), "logoChoice", { value: "upload" })}<div data-logo-upload hidden>${field(H("Upload family logo / icon"), "registrationLogo", "", "file", 'accept="image/png,image/jpeg,image/webp"')}</div></fieldset>`;
}
function householdDetailsFields(inline = false, iconOnly = false) {
  const household = state.data.household;
  const label = (text) =>
    inline ? ui`<span class="sr-only">${C(text)}</span>` : H(text);
  const timezone = state.hostOnly
    ? ""
    : field(
        H("Household IANA timezone"),
        "householdTimezone",
        household.timezone || "UTC",
      );
  const icon = ui`${field(label("Family logo / icon"), "familyLogo", "", "file", 'accept="image/png,image/jpeg,image/webp"')}<p>You can ask Kassandra to create a family logo for you. This appears when guests choose an event; event artwork is separate.</p>${household.logo ? ui`<div class="family-logo-options"><img class="family-logo-preview" src="${escape(household.logo)}" width="100" height="100" alt="Current family logo">${checkbox(C("Remove family logo"), "removeLogo")}</div>` : ui`<p class="small muted">No family logo has been saved.</p>`}`;
  return iconOnly
    ? icon
    : inline
      ? ui`<section>${homeSectionTitle("Family household name", "settings-household-name-title", 3)}<div class="panel" data-household-name>${escape(household.name)}</div></section>${timezone ? ui`<div class="panel">${timezone}</div>` : ""}<section>${homeSectionTitle("Family logo / icon", "settings-household-icon-title", 3)}<div class="panel" data-household-icon>${icon}${formError}</div></section>`
      : ui`${icon}${timezone}`;
}
function householdDetails() {
  modal(C("Details"), householdDetailsFields(), "household");
}
function hasEmbeddedHostSettings() {
  return (
    state.hostOnly &&
    state.session?.role === "host" &&
    ["home", "event-extra-page"].includes(state.view) &&
    !state.preview &&
    !state.example &&
    !state.adminMode &&
    (!state.event || !!visibleAppearanceEvent())
  );
}
let embeddedSettingsScope;
function embeddedHostSettings(event) {
  if (!hasEmbeddedHostSettings()) return "";
  const scope = `${state.data.household.id}:${event?.id || "home"}`;
  if (embeddedSettingsScope !== scope) {
    embeddedSettingsScope = scope;
    if (!returningToPage) state.settingsSection = "";
    state.copyAppearanceOpen = false;
    state.familyMemberEditing = null;
    state.familyMemberDraft = null;
  }
  const heading = event
    ? eventContainerTitle("Settings", 'id="page-settings-title"')
    : homeSectionTitle("Settings", "page-settings-title");
  return ui`<section class="no-print" id="page-settings" aria-labelledby="page-settings-title" tabindex="-1">${event ? "" : heading}<div class="panel" data-settings-buttons>${event ? heading : ""}${family.hostSettingsMarkup()}</div>${settingsAppearanceContent()}${inlineHouseholdDetails()}</section>`;
}
function mountEmbeddedHostSettings() {
  const main = document.querySelector("#main");
  if (
    !main ||
    !hasEmbeddedHostSettings() ||
    main.querySelector("#page-settings")
  )
    return;
  const event = visibleAppearanceEvent();
  const content = embeddedHostSettings(event);
  const preceding = event
    ? main.querySelector('[data-event-section="secondary-information"]') ||
      main.querySelector('[data-event-section="additional-information"]')
    : main.querySelector(
        ":scope > .home-invitations:not(.received-invitations), :scope > .panel.empty",
      );
  const following =
    event &&
    main.querySelector(
      '[data-event-section="menus"], [data-event-section="personal"]',
    );
  if (preceding) preceding.insertAdjacentHTML("afterend", content);
  else if (following) following.insertAdjacentHTML("beforebegin", content);
  else main.insertAdjacentHTML("beforeend", content);
}
function scrollToSettings() {
  mountEmbeddedHostSettings();
  const section = document.querySelector("#page-settings");
  section?.focus({ preventScroll: true });
  section?.scrollIntoView({ block: "start" });
}
function inlineHostSettings() {
  return (
    state.hostOnly &&
    state.session?.role === "host" &&
    (state.settingsOpen || hasEmbeddedHostSettings())
  );
}
function canManageHouseholdMembers(session = state.session) {
  return (
    session?.role === "host" &&
    ["owner", "administrator"].includes(session.householdRole)
  );
}
async function loadHouseholdFamily() {
  const navigation = loadGeneration;
  const [profile, membership] = await Promise.all([
    api("/api/personal"),
    api("/api/central/family"),
  ]);
  if (navigation !== loadGeneration) return false;
  state.data.personal = profile;
  state.centralFamily = membership;
  state.familyMemberEditing = null;
  state.familyMemberDraft = null;
  return true;
}
async function openAddressBookFamily(key) {
  if (
    !canManageHouseholdMembers() ||
    !(await ensureWorkspace()) ||
    !(await loadHouseholdFamily())
  )
    return;
  state.settingsOpen = false;
  state.settingsSection = "";
  state.view = "contacts";
  state.event = null;
  state.actionEvent = null;
  state.editingGuest = null;
  state.familyMemberEditing = state.data.personal.profile.members.some(
    (member) => member.id === key && !member.archived,
  )
    ? key
    : "details";
  render();
  const editor = $(".inline-contact form");
  editor?.scrollIntoView({ block: "nearest" });
  editor
    ?.querySelector("input:not([type=hidden])")
    ?.focus({ preventScroll: true });
}
function selectSettingsSection(section) {
  if (state.settingsSection === "household" && section !== "household") {
    state.familyMemberEditing = null;
    state.familyMemberDraft = null;
  }
  state.settingsSection = section;
  render();
  const content = document.querySelector("#main .settings-details");
  content?.focus({ preventScroll: true });
  content?.scrollIntoView({ block: "start" });
}
function hostSettingsContent() {
  const section = state.settingsSection;
  if (section === "notifications")
    return {
      title: "Workspace Notification Settings",
      content: ui`<div class="panel">${family.notificationSettings()}</div>`,
    };
  if (section === "saved-dishes")
    return {
      title: "Saved Dishes",
      content: ui`<div class="panel">${state.data.integrations?.anylist ? ui`${button("contacts-anylist-recipes", H("Sync AnyList recipes"), state.data.integrations.anylistStatus?.state === "running" ? "disabled" : "")}<p class="small" role="status">${anyListStatusMessage(state.data.integrations.anylistStatus)}</p>` : ""}<form data-form="saved-dish">${field(H("Dish name"), "name", "", "text", 'required maxlength="160"')}${select(
        H("Menu"),
        "kind",
        [
          ["potluck", C("Potluck")],
          ["drink", C("Drinks")],
        ],
        "potluck",
      )}${field(H("Ingredients and allergens"), "ingredients", "", "text", 'maxlength="5000" placeholder="e.g. citrus, dairy"')}${formError}${editorActions("Save dish", "settings-editor-cancel")}</form></div>`,
    };
  if (section === "password")
    return { title: "Change Password", content: hostAuth.accountPage(true) };
  if (section === "administrator") {
    if (state.session.platformAdmin)
      return {
        title: "Administrator Tools",
        content: ui`<div class="panel"><ul class="browse-rows">${row({ title: C("Hosts"), action: "admin-hosts", symbol: "contacts" })}${row({ title: C("Family History"), action: "family-history-open", symbol: "pages" })}${row({ title: C("Templates"), action: "admin-templates", symbol: "list" })}${row({ title: C("Defaults"), action: "global-defaults", symbol: "edit" })}</ul></div>${variableReferences()}`,
      };
    if (state.session.adminStepUpAvailable)
      return {
        title: "Administrator Tools",
        content: hostAuth.stepUpPage(true),
      };
  }
  return null;
}
function variableReferences() {
  const groups = [
    ["Card elements", (field) => !field.includes(".")],
    ["Host household", (field) => field.startsWith("household.")],
    ["Event", (field) => field.startsWith("event.")],
    ["Recipient", (field) => field.startsWith("recipient.")],
  ];
  const locations = [
    [
      "GitHub token for AnyList sync",
      "GitHub personal access token settings. Store the replacement in the events Worker under Settings → Variables and Secrets.",
    ],
    [
      "AnyList account credentials",
      "AnyList account settings and Events repository → Settings → Secrets and variables → Actions.",
    ],
    [
      "AnyList callback signing secret",
      "The events Worker’s Variables and Secrets and the Events repository’s Actions secrets. Both copies must match.",
    ],
    [
      "Cloudflare deployment token",
      "Cloudflare API Tokens and the Events repository’s Actions secrets.",
    ],
    [
      "Household domain provisioning token",
      "Cloudflare API Tokens in the domain owner’s account and the events Worker’s Variables and Secrets.",
    ],
    [
      "Household gateway signing secret",
      "Variables and Secrets on both the events Worker and the household gateway Worker. Both copies must match.",
    ],
    [
      "Google sign-in client secret",
      "Google Cloud Console → Google Auth Platform → Clients, and the events Worker’s Variables and Secrets, when configured.",
    ],
    [
      "Firebase web API key",
      "Firebase Console → Project settings → General → Your apps, and the events Worker’s configuration, when configured.",
    ],
    [
      "Host verification email API key",
      "The email provider’s API key settings and the events Worker’s Variables and Secrets, when configured.",
    ],
    [
      "Firebase Admin signing key",
      "The Firebase service account and the events Worker’s Variables and Secrets, when configured for host account administration.",
    ],
    [
      "Legacy private guest link encryption key",
      "The events Worker’s Variables and Secrets, when the legacy private guest link flow is configured.",
    ],
    [
      "Legacy Twilio authentication token",
      "Twilio Console → Account Info and the events Worker’s Variables and Secrets, when configured for legacy authentication.",
    ],
    [
      "Temporary administrator setup token",
      "The events Worker’s Variables and Secrets during initial setup.",
    ],
    [
      "GitHub Actions temporary token",
      "GitHub creates this for each workflow run. Review its permissions in the workflow configuration.",
    ],
  ];
  const fields = ui`<details class="panel"><summary>${C("Variable References")}</summary><p>${C("Add fields from the card editor palette. Event and recipient fields use the selected event and recipient, with the field’s fallback when that information is unavailable.")}</p><p>${C("The Invitee Household ID uses the recipient’s invitation code when available. A QR code uses the link for the card’s context. Custom text and images are supplied in the editor.")}</p>${groups
    .map(
      ([title, includes]) =>
        ui`<h3>${C(title)}</h3><dl>${cardFields
          .filter(includes)
          .map(
            (field) =>
              ui`<dt>${C(cardFieldLabels[field])}</dt><dd><code>${escape(field)}</code></dd>`,
          )
          .join("")}</dl>`,
    )
    .join("")}</details>`;
  return ui`${fields}<details class="panel"><summary>${C("Token and credential locations")}</summary><dl>${locations.map(([name, location]) => ui`<dt><strong>${C(name)}</strong></dt><dd>${C(location)}</dd>`).join("")}</dl></details>`;
}
function inlineHouseholdDetails() {
  if (
    state.session.role !== "host" ||
    (state.hostOnly && !state.settingsSection)
  )
    return "";
  const selected = inlineHostSettings() && hostSettingsContent();
  if (selected)
    return ui`<section class="settings-details" aria-labelledby="settings-section-title" tabindex="-1">${homeSectionTitle(selected.title, "settings-section-title")}${selected.content}</section>`;
  const event = settingsAppearanceEvent();
  if (!hasEmbeddedHostSettings() && state.settingsEvent && !event) return "";
  if (event) {
    state.editingEvent = event;
    return ui`<section class="settings-details" aria-labelledby="settings-section-title" tabindex="-1">${eventContainerTitle(eventSettingsSections.find(([id]) => id === state.settingsSection)?.[1] || "Event Details", 'id="settings-section-title"')}<form class="inline-event-details" data-form="event" data-version="${event.version}" data-event="${event.id}">${eventDetailsFields(event, true, state.settingsSection, true)}${formError}${state.settingsOpen ? "" : editorActions("Save event", "settings-editor-cancel")}</form></section>`;
  }
  if (state.hostOnly) return "";
  const members =
    !state.hostOnly && canManageHouseholdMembers() && state.data.personal
      ? ui`<section id="settings-family-members" aria-labelledby="settings-family-members-title">${homeSectionTitle("Family Members", "settings-family-members-title", 3)}${personal.familyPage(true)}</section>`
      : "";
  return ui`<section class="settings-details" aria-labelledby="settings-section-title" tabindex="-1">${homeSectionTitle(inlineHostSettings() ? "Household Details" : "Details", "settings-section-title")}<form class="inline-household-details" data-form="household" data-version="${state.data.household.version}">${householdDetailsFields(true)}</form>${members}</section>`;
}
let guestMatchTimer,
  guestMatchSequence = 0;
const guestMatchInput = (form) => ({
  first: form.elements.first.value,
  last: form.elements.last.value,
  suffix: form.elements.suffix.value,
  address: form.elements.address.value,
  addressLines: form.elements.addressLines?.value,
  existingId: state.editingGuest?.id,
  ...(state.hostOnly
    ? {
        phone: form.elements.phone.value,
        parent: form.elements.parent.value,
        addressDraft: guestAddresses.value(form),
      }
    : {}),
});
async function findGuestMatches(form, force = false) {
  if (state.hostOnly && state.editingGuest?.id) return true;
  clearTimeout(guestMatchTimer);
  const input = guestMatchInput(form),
    fingerprint = JSON.stringify(input),
    box = form.querySelector("#guest-matches");
  if (!force && form.dataset.matchFingerprint === fingerprint)
    return form.dataset.matchReviewed === "true";
  const sequence = ++guestMatchSequence;
  form.dataset.matchReviewed = "false";
  form.dataset.matchTicket = "";
  const matches = await api(
    state.hostOnly ? "/api/host/contact-matches" : "/api/host/guest-matches",
    {
      method: "POST",
      data: input,
    },
  );
  if (
    !form.isConnected ||
    sequence !== guestMatchSequence ||
    JSON.stringify(guestMatchInput(form)) !== fingerprint
  )
    return false;
  form.dataset.matchFingerprint = fingerprint;
  form.dataset.matchReviewed = matches.length ? "false" : "true";
  if (state.hostOnly) {
    box.innerHTML = matches.length
      ? ui`<p>${C("Another host has a contact with matching details. Is this the same person?")}</p><p>${matches[0].matches.map((field) => C({ last: "Last name", phone: "Phone number", address: "Address" }[field])).join(" · ")}</p>${button("guest-use-existing", H("Yes, link contact"), `data-id="${matches[0].ticket}"`)}${button("guest-create-separate", H("Keep separate"))}`
      : "";
    return !matches.length;
  }
  box.innerHTML = ui`${matches.map((m) => ui`<p>Is this the same ${escape(m.name)} in ${escape(m.household)}’s guest book?</p>${button("guest-use-existing", H("Use Existing Guest"), `data-id="${m.ticket}"`)}`).join("") || ""}${matches.length ? button("guest-create-separate", H("Create Separate Guest")) : ""}`;
  return !matches.length;
}
function queueGuestMatches(form, delay = 600) {
  if (state.hostOnly) {
    clearTimeout(guestMatchTimer);
    form.dataset.matchReviewed = "false";
    form.dataset.matchFingerprint = "";
    form.dataset.matchTicket = "";
    if (!state.editingGuest?.id)
      form.querySelector("#guest-matches")?.replaceChildren();
    return;
  }
  clearTimeout(guestMatchTimer);
  form.dataset.matchReviewed = "false";
  form.dataset.matchFingerprint = "";
  form.dataset.matchTicket = "";
  if (!form.elements.first.value.trim() || !form.elements.last.value.trim())
    return;
  guestMatchTimer = setTimeout(
    () =>
      findGuestMatches(form).catch((error) => {
        if (form.isConnected)
          form.querySelector("#guest-matches").innerHTML =
            ui`<p>${escape(error.message)}</p>${button("guest-create-separate", H("Create Separate Guest"))}`;
      }),
    delay,
  );
}
function guestEditor(guest = {}) {
  if (state.hostOnly && guest.parent) {
    recipients
      .action("recipient-children", { dataset: { id: guest.id } })
      .catch((error) => notify(error.message));
    return;
  }
  state.editingGuest = guest;
  const markup = ui`${contactIdentityFields(field, guest, { requireLast: !(state.hostOnly && guest.plusOne) })}${state.session.role === "host" ? sexField(select, "sex", guest.sex) : ""}${select(H("Adult or child"), "parent", [["", C("Adult")], ...state.data.guests.filter((g) => !g.parent && g.id !== guest.id).map((g) => [g.id, (state.hostOnly ? "Shared address · " : "") + fullName(g)])], guest.parent || "")}${guestAddresses.markup(guest)}${state.hostOnly ? ui`${checkbox(C("+1 guest"), "plusOne", { checked: guest.plusOne })}` : ""}`;
  render();
  const host = document.querySelector(
    `[data-contact-editor="${guest.id || "new"}"]`,
  );
  host.innerHTML = ui`<form data-form="guest" data-guest="${guest.id || "new"}"><h3>${guest.id ? C("Edit guest") : C("Add guest")}</h3>${markup}${state.session.role === "host" ? ui`${checkbox(C("Deceased"), "deceased", { checked: guest.deceased })}` : ""}${foodPreferenceFields(guest.foodPreferences)}<div class="inline-identity">${state.hostOnly ? ui`<div id="guest-matches">${guest.matchedContact ? ui`<p>${C("Linked contact")}</p>` : ""}</div>` : ""}</div>${formError}${editorActions("Save", "guest-cancel")}</form>`;
  if (!state.hostOnly)
    document
      .querySelector(".inline-identity")
      .insertAdjacentHTML(
        "beforeend",
        ui`<h3>Shared guest identity</h3><p>Household ID belongs to the shared address and appears beside its title in Contacts.</p>${button("guest-find-matches", H("Check for a shared guest"))}<div id="guest-matches"></div>${guest.linked ? button("guest-unlink", H("Correct a mistaken shared link"), `data-id="${guest.id}"`) : ""}`,
      );
  if (state.hostOnly && guest.id)
    host.insertAdjacentHTML(
      "beforeend",
      ui`<div class="row">${button("recipient-children", H("Add / edit children"), `data-id="${escape(guest.id)}"`)}${guest.deceased ? "" : button("recipient-security", H("Household ID"), `data-id="${escape(guest.id)}"`)}</div>`,
    );
  guestAddresses.mount();
  measureChrome();
  host.querySelector("input")?.focus();
  queueGuestMatches(document.querySelector("form[data-form=guest]"), 0);
}
function contactSelectionTargets() {
  const active = new Set([
    ...state.data.guests.map(({ id }) => id),
    ...addressBookFamilyMembers().map(({ id }) => id),
  ]);
  return new Set([...contactInviteSelection].filter((id) => active.has(id)));
}
function restoreEventInviteDraft(apply) {
  const draft = state.eventInviteDraft;
  if (!draft) return;
  if (apply) {
    const selected = contactSelectionTargets();
    draft.form.querySelector("[data-invitation-values]").innerHTML = [
      ...selected,
    ]
      .map((id) => ui`<input type="hidden" name="invited" value="${id}">`)
      .join("");
    draft.form.dataset.dirty = "true";
    updateDishPreferences(draft.form);
  }
  state.eventInviteDraft = null;
  resetContactInvites();
  Object.assign(state, draft.context);
  state.editingEvent = draft.record;
  render();
  if (draft.form.classList.contains("inline-event-details"))
    document.querySelector(".inline-event-details").replaceWith(draft.form);
  else {
    modal(
      C(draft.record?.id ? "Edit event" : "A new reason to gather"),
      "",
      "event",
      C(draft.record?.id ? "Save event" : "Create event"),
    );
    document.querySelector("#editor form").replaceWith(draft.form);
  }
  measureChrome();
}
function adoptInvitationSnapshot(snapshot, household) {
  if (state.session?.role !== "host" || state.data?.household?.id !== household)
    return false;
  state.data = snapshot;
  const available = new Set(
    [...snapshot.guests, ...addressBookFamilyMembers()].map(
      (contact) => contact.id,
    ),
  );
  for (const id of contactInviteSelection)
    if (!available.has(id)) contactInviteSelection.delete(id);
  for (const id of contactEventSelection)
    if (!snapshot.events.some((event) => event.id === id))
      contactEventSelection.delete(id);
  contactInviteMode = contactInviteSelection.size > 0;
  if (!contactSelectionTargets().size) {
    contactInviteEventsOpen = false;
    contactEventSelection.clear();
  }
  return true;
}
function contactsInviteTools() {
  if (state.eventInviteDraft)
    return ui`<section class="contacts-invite-tools">${temporaryActions(
      [
        { label: "Cancel", command: "cancel", action: "event-invite-cancel" },
        {
          label: "Use selected guests",
          command: "save",
          action: "event-invite-apply",
        },
      ],
      { className: "contacts-selection-actions" },
    )}<p>${contactInviteSelection.size} ${C("contacts selected")}</p></section>`;
  const selectedCount = contactSelectionTargets().size;
  return ui`<section class="contacts-invite-tools" aria-busy="${contactInviteSaving}" aria-label="${H("Guest invitations")}">${contactsSyncTools()}${
    selectedCount
      ? temporaryActions(
          [
            { label: "Invite", command: "save", action: "contacts-invite" },
            {
              label: "Uninvite",
              command: "cancel",
              action: "contacts-uninvite",
            },
            ...(contactInviteOriginEvent
              ? [
                  {
                    label: "Invited By",
                    command: "save",
                    action: "contacts-invited-by",
                  },
                ]
              : []),
          ],
          {
            className: "contacts-selection-actions",
            disabled: contactInviteSaving,
          },
        )
      : ""
  }${state.data.integrations?.anylist ? ui`<p class="small" role="status" aria-live="polite" id="contacts-sync-status">${anyListStatusMessage(state.data.integrations.anylistStatus)}</p>` : ""}<p class="contacts-invite-status" role="status">${selectedCount} ${C("contacts selected")}</p>${contactInviteEventsOpen ? ui`<p>${contactUninvite ? C("Uninviting removes selected people from this event’s RSVP lists and releases their menu claims. Other events and contacts stay unchanged.") : C("Existing invitations and responses stay saved. No messages are sent.")}</p>` : ""}${contactInviteError ? ui`<p role="alert">${escape(contactInviteError)}</p>` : ""}</section>`;
}
function anyListStatusMessage(status) {
  return (
    {
      running: C(
        status?.mode === "recipes" ? "Syncing recipes…" : "Syncing contacts…",
      ),
      conflict: C(
        "Contacts changed while syncing. No import was applied. Start a new sync when editing is finished.",
      ),
      expired: C("Sync expired. Check configuration and start a new sync."),
      failed: C(
        "Sync failed. Check the Events AnyList configuration before trying again.",
      ),
    }[status?.state] || ""
  );
}
function contactsSyncTools() {
  if (!state.data.integrations?.anylist) return "";
  const status = state.data.integrations.anylistStatus;
  const running = status?.state === "running";
  return ui`<section class="contacts-sync"><button type="button" data-action="contacts-anylist-sync" ${running || contactInviteMode ? "disabled" : ""} aria-busy="${running}">${running ? C("Syncing…") : C("Sync AnyList")}</button></section>`;
}
function notePencil(a) {
  return a ? tool("address-notes", "Edit private notes", a.id, "edit") : "";
}
function householdNotes(a) {
  return a
    ? ui`<div class="household-private-notes"><small>${escape(a.notes || "")}</small></div>`
    : "";
}
function contactEventPicker() {
  return button(
    "contacts-select-event",
    H("Select an Event"),
    "",
    "contacts-event-picker",
  );
}
function openContactEventPicker() {
  const selected = contactSelectionTargets();
  const adults = state.data.guests.filter(
    (guest) => selected.has(guest.id) && !guest.parent && !guest.plusOne,
  );
  modal(
    C("Select an Event"),
    ui`<div class="contact-event-options">${state.data.events.map((event) => ui`${checkbox(escape(event.title), null, { checked: contactEventSelection.has(event.id), extra: `data-contact-event="${escape(event.id)}" aria-label="${H("Event")} ${escape(event.title)}"` })}`).join("") || ui`<p>${C("Create an event from Home first.")}</p>`}</div>${!contactUninvite && adults.length ? ui`<fieldset><legend>${C("Allow a plus one")}</legend>${adults.map((guest) => ui`${checkbox(escape(fullName(guest)), null, { value: guest.id, extra: "data-invite-plus-one" })}`).join("")}</fieldset>` : ""}<p role="alert">${escape(contactInviteError)}</p><div class="row">${button("contacts-invite-apply", H("Confirm"), !contactEventSelection.size ? "disabled" : "")}${button("contacts-invite-cancel", H("Cancel"))}</div>`,
    "",
    C("Save"),
    true,
  );
}
function addressBookContacts() {
  const contacts = [
    ...state.data.guests,
    ...(!state.eventInviteDraft ? state.data.deceasedContacts || [] : []),
  ];
  const byID = new Map(contacts.map((contact) => [contact.id, contact]));
  return contacts.map((contact) => {
    const parent = byID.get(contact.parent);
    return parent ? { ...contact, address: parent.address } : contact;
  });
}
function addressBookHouseholdHeader({
  title,
  code,
  lines,
  controls = "",
  extra = "",
  attributes = "",
  members = [],
  selection,
}) {
  const targets = selection && contactSelectionTargets();
  const selected = targets
    ? members.filter(({ id }) => targets.has(id)).length
    : 0;
  return ui`<li class="browse-category" ${attributes}><div class="address-title-row"><div class="address-title-content">${title}${code ? ui`<span class="address-guest-id">${C("Household ID")} · <code>${escape(code)}</code></span>` : ""}</div>${controls}</div>${lines ? ui`<small class="contact-mailing-address">${escape(lines)}</small>` : ""}${extra}${
    selection && members.length
      ? ui`<label class="check contact-household-select">${C("Select all in household")}${choiceInput(
          "checkbox",
          null,
          {
            checked: selected === members.length,
            extra: [
              selection,
              selected && selected < members.length ? "data-partial" : "",
              contactInviteSaving ? "disabled" : "",
            ]
              .filter(Boolean)
              .join(" "),
          },
        )}</label>`
      : ""
  }</li>`;
}
function addressBookPerson(
  person,
  action,
  selected,
  actions = [],
  invited = false,
) {
  return row({
    title: escape(fullName(person)),
    meta: escape(
      person.deceased ? C("Deceased") : formatContactPhone(person.phone),
    ),
    symbol: person.parent ? "child" : "contacts",
    id: person.id,
    attributes: `data-contact-kind="${person.parent ? "child" : "adult"}" ${invited ? "data-contact-already-invited" : ""}`,
    controls: person.deceased ? "" : contactSelectionCheckbox(person, selected),
    disclosure:
      tool(action, "Edit contact", person.id, "edit") +
      (actions.length ? menu("Contact actions", "more", actions) : ""),
  });
}
function addressBookFamilyMembers() {
  if (!state.hostOnly || !canManageHouseholdMembers() || state.eventInviteDraft)
    return [];
  return (state.data.personal?.profile?.members || []).filter(
    (member) => !member.archived,
  );
}
function contactSelectionCheckbox(person, selected) {
  return ui`${checkbox("", null, { checked: selected, extra: `data-contact-invite="${person.id}" aria-label="${H("Select")} ${escape(fullName(person))}"  ${contactInviteSaving ? "disabled" : ""}` })}`;
}
function addressBookFamily(invitationEvent) {
  if (!state.hostOnly || !canManageHouseholdMembers() || state.eventInviteDraft)
    return "";
  const profile = state.data.personal?.profile;
  const lines = addressLines(addressParts(profile?.physical));
  const search = contactSearch.trim().toLowerCase();
  const householdMatches = (String(C("My Family")) + " " + lines)
    .toLowerCase()
    .includes(search);
  const roster = addressBookFamilyMembers();
  const familyInvited = new Set(invitationEvent?.familyInvited || []);
  const members = roster
    .map((member) => ({ ...member, hostFamily: true }))
    .filter(
      (member) =>
        householdMatches ||
        (fullName(member) + " " + (member.phone || ""))
          .toLowerCase()
          .includes(search),
    );
  if (!householdMatches && !members.length) return "";
  return (
    addressBookHouseholdHeader({
      title: ui`<span data-address-title>${C("My Family")}</span>`,
      lines,
      controls: tool(
        "address-book-family",
        "Edit household",
        "",
        "edit",
        "",
        " address-book-family-edit",
      ),
      attributes: 'data-address-group="family" data-address-family',
      members: roster,
      selection: "data-contact-family",
      extra: householdNotes(profile),
    }) +
    (state.familyMemberEditing === "details"
      ? ui`<li class="inline-contact">${personal.familyPage(true, true, householdDetailsFields(false, true) + area(H("Private household notes"), "familyNotes", profile?.notes || "", 'maxlength="20000"'))}</li>`
      : "") +
    members
      .map(
        (member) =>
          addressBookPerson(
            member,
            "address-book-family",
            contactInviteSelection.has(member.id),
            member.parent
              ? []
              : [
                  {
                    action: "personal-edit-children",
                    label: "Add / edit children",
                    id: member.id,
                  },
                ],
            familyInvited.has(member.id) || familyInvited.has(member.rsvpID),
          ) +
          (state.familyMemberEditing === member.id
            ? ui`<li class="inline-contact">${personal.familyPage(true, true)}</li>`
            : ""),
      )
      .join("") +
    (state.familyMemberDraft
      ? ui`<li class="inline-contact">${personal.familyPage(true, true)}</li>`
      : "") +
    ui`<li class="row">${button("personal-add-adult", H("Add adult"))}${button("personal-add-child", H("Add child"))}</li>`
  );
}
function contactsPage() {
  const contacts = addressBookContacts();
  const guests = contacts.filter((g) =>
    [
      fullName(g),
      g.phone,
      ...[state.data.addresses.find((a) => a.id === g.address)].flatMap((a) => [
        a?.label,
        a?.lines,
      ]),
    ]
      .join(" ")
      .toLowerCase()
      .includes(contactSearch.toLowerCase()),
  );
  const selectedContacts = contactSelectionTargets();
  const invitationID =
    contactInviteOriginEvent || state.eventInviteDraft?.record?.id;
  const invitationEvent =
    invitationID &&
    state.data.events.find((event) => event.id === invitationID);
  const alreadyInvited = new Set(invitationEvent?.invited || []);
  const grouped = householdGroups(guests, state.data.addresses);
  const households = new Map(
    householdGroups(contacts, state.data.addresses).map((group) => [
      group.key,
      group.people,
    ]),
  );
  return browsePage(
    topbar({
      title: C("Address Book"),
      titleControl: contactInviteEventsOpen ? contactEventPicker() : "",
      back: "page-back",
      search: "contacts-search",
      plus: contactInviteEventsOpen
        ? []
        : [{ action: "add-guest", label: "Add Guest" }],
    }),
    ui`${addressBookDescription(true, state.hostOnly)}${contactsInviteTools()}${!contactInviteMode && state.session.role === "host" ? ui`<div class="browse-list-intro">${button("family-relationship-manage", H("Connect family members"))}</div>` : ""}${!state.hostOnly && !contactInviteMode && state.session.role === "host" ? button("personal-contacts", H("Linked households")) : ""}<ul class="browse-rows" ${contactInviteSaving ? "inert" : ""}>${addressBookFamily(invitationEvent)}${state.editingGuest && !state.editingGuest.id ? ui`<li class="browse-row"><strong>${C("New guest")}</strong></li><li class="inline-contact" data-contact-editor="new"></li>` : ""}${
      grouped
        .map(({ key, people: rows, address, label }) => {
          const members = households
            .get(key)
            .filter((guest) => !guest.deceased);
          const householdID = members.find(
            (guest) => guest.inviteCode,
          )?.inviteCode;
          const header = addressBookHouseholdHeader({
            title: ui`<span data-address-title>${escape(key ? label : C("No shared address"))}</span>`,
            code: key ? householdID : "",
            lines: key ? address?.lines : "",
            controls: notePencil(address),
            attributes: `data-address-group="${escape(key)}"`,
            extra: key ? householdNotes(address) : "",
            members,
            selection: key ? `data-contact-household="${escape(key)}"` : "",
          });
          return (
            header +
            rows
              .map(
                (g) =>
                  addressBookPerson(
                    g,
                    "edit-guest",
                    selectedContacts.has(g.id),
                    [
                      ...(g.deceased
                        ? []
                        : [
                            {
                              action: "contact-invite",
                              label: "Invite",
                              id: g.id,
                            },
                            {
                              action: "contact-uninvite",
                              label: "Uninvite",
                              id: g.id,
                            },
                          ]),
                      { action: "delete-guest", label: "Remove", id: g.id },
                    ],
                    !g.deceased && alreadyInvited.has(g.id),
                  ) +
                  (state.editingGuest?.id === g.id
                    ? ui`<li class="inline-contact" data-contact-editor="${g.id}"></li>`
                    : ""),
              )
              .join("")
          );
        })
        .join("") ||
      ui`<li class="browse-empty">${C("No matching contacts. Use the plus menu to add someone.")}</li>`
    }</ul>`,
    {
      contentClass: "address-book-panel",
      before: contactSearchOpen
        ? searchBox("contacts", contactSearch, escape, "Search Address Book")
        : "",
    },
  );
}
function toggleContactInvite(key, checked = !contactInviteSelection.has(key)) {
  if (contactInviteSaving) return;
  const checkboxFocus = document.activeElement?.matches(
    "[data-contact-invite]",
  );
  const guest =
    state.data.guests.find((g) => g.id === key) ||
    addressBookFamilyMembers().find((member) => member.id === key);
  if (!guest) return;
  updateContactSelection([guest], checked);
  const selector = checkboxFocus
    ? `[data-contact-invite="${CSS.escape(key)}"]`
    : `[data-action="contacts-toggle-invite"][data-id="${CSS.escape(key)}"]`;
  document.querySelector(selector)?.focus({ preventScroll: true });
}
function updateContactSelection(guests, checked) {
  for (const guest of guests) {
    if (guest.deceased) continue;
    const key = guest.id;
    if (checked) {
      contactInviteSelection.add(key);
    } else {
      contactInviteSelection.delete(key);
    }
  }
  contactInviteError = "";
  contactInviteMode = contactInviteSelection.size > 0;
  if (!contactSelectionTargets().size) contactInviteEventsOpen = false;
  render();
}
function guestList() {
  state.view = "contacts";
  state.event = null;
  state.actionEvent = null;
  render();
}
function addresses() {
  guestList();
}
async function moveContact(key, direction, target) {
  const g = state.data.guests.find((g) => g.id === key);
  if (!g) return;
  if (target) {
    const destination = state.data.guests.find((row) => row.id === target);
    if (
      !destination ||
      (destination.address || "") !== (g.address || "") ||
      !!destination.parent !== !!g.parent
    )
      return;
  }
  const rows = ordered(
      state.data.guests.filter(
        (candidate) =>
          candidate.id !== key &&
          !!candidate.parent === !!g.parent &&
          (candidate.address || "") === (g.address || ""),
      ),
      "manual",
    ),
    all = ordered([...rows, g], "manual"),
    index = target
      ? rows.findIndex((g) => g.id === target)
      : all.findIndex((g) => g.id === key) + (direction > 0 ? 1 : -1),
    at = Math.max(0, Math.min(rows.length, index)),
    before = rows[at - 1]?.position,
    after = rows[at]?.position;
  const position =
    before === undefined
      ? (after ?? Date.now()) - 1024
      : after === undefined
        ? before + 1024
        : (before + after) / 2;
  await api("/api/host/guests/" + g.id, {
    method: "PUT",
    version: g.version,
    data: { ...g, position },
  });
  await load();
}
const dishStatuses = {
  allergic: "Allergic",
  disliked: "Dislikes it",
  fine: "Confirmed OK",
};
const foodList = (value, separator = /[,\n]/) =>
  String(value || "")
    .split(separator)
    .map((term) => term.trim())
    .filter(Boolean);
function dishesFromMenus() {
  const dishes = new Map();
  for (const dish of [
    ...(state.data.savedMenu || []),
    ...(state.data.events || []).flatMap((event) => event.menu || []),
    ...(state.data.tableTemplates || []).flatMap(
      (template) => template.menu || [],
    ),
  ]) {
    const key = dish.anyListRecipe ? "recipe:" + dish.id : dish.name;
    if (!dishes.has(key)) dishes.set(key, dish);
  }
  return [...dishes].sort(([, a], [, b]) => a.name.localeCompare(b.name));
}
function dishPreferenceItem(dish, status) {
  return ui`<li data-dish-name="${escape(dish)}" data-dish-status="${status}">${escape(dish)} · ${C(dishStatuses[status])} ${button("remove-food-dish", H("Remove"), `data-remove-food-dish aria-label="${H("Remove dish preference")}: ${escape(dish)}"`, "quiet")}</li>`;
}
function foodPreferenceFields(preferences = {}) {
  const id = "food-dishes-" + crypto.randomUUID();
  const names = [...new Set(dishesFromMenus().map(([, dish]) => dish.name))];
  const items = Object.keys(dishStatuses)
    .flatMap((status) =>
      (preferences[status] || []).map((dish) =>
        dishPreferenceItem(dish, status),
      ),
    )
    .join("");
  return ui`<details data-food-preferences><summary>Food preferences</summary><label>Dish from your menus<input list="${id}" data-food-dish maxlength="160"></label><datalist id="${id}">${names.map((name) => `<option value="${escape(name)}"></option>`).join("")}</datalist><label>Dish preference<select data-food-status aria-label="${H("Dish preference")}">${Object.entries(
    dishStatuses,
  )
    .map(
      ([status, label]) => ui`<option value="${status}">${C(label)}</option>`,
    )
    .join(
      "",
    )}</select></label><button type="button" data-add-food-dish>Add dish preference</button><ul data-food-dish-list aria-label="${H("Dish preferences")}" ${items ? "" : "hidden"}>${items}</ul>${area(H("Allergens (e.g. citrus or dairy)"), "food-allergens", (preferences.allergens || []).join("\n"), 'maxlength="5000" placeholder="One allergen per line"')}</details>`;
}
document.addEventListener("click", (event) => {
  const action = event.target.closest(
    "[data-add-food-dish], [data-remove-food-dish]",
  );
  if (!action) return;
  const panel = action.closest("[data-food-preferences]");
  const input = panel.querySelector("[data-food-dish]");
  const list = panel.querySelector("[data-food-dish-list]");
  if (action.hasAttribute("data-remove-food-dish")) {
    action.closest("li").remove();
  } else {
    const dish = input.value.trim();
    if (dish) {
      for (const item of list.querySelectorAll("li")) {
        if (foodKey(item.dataset.dishName) === foodKey(dish)) item.remove();
      }
      const status = panel.querySelector("[data-food-status]").value;
      list.insertAdjacentHTML("beforeend", dishPreferenceItem(dish, status));
      input.value = "";
    }
  }
  list.hidden = !list.children.length;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.focus();
});
function readFoodPreferences(container) {
  const preferences = {
    allergens: foodList(
      container.querySelector('[name="food-allergens"]').value,
      "\n",
    ),
    allergic: [],
    disliked: [],
    fine: [],
  };
  for (const item of container.querySelectorAll("[data-food-dish-list] > li")) {
    preferences[item.dataset.dishStatus].push(item.dataset.dishName);
  }
  return preferences;
}
const foodKey = (value) =>
  value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
function dishPreferenceSummary(name, ingredients, people) {
  const dish = foodKey(name);
  const flagged = new Set();
  const count = { allergic: 0, disliked: 0, fine: 0 };
  for (const person of people) {
    const preferences = person?.foodPreferences;
    if (!preferences) continue;
    const matches = ingredientAllergens(
      [name, ...ingredients],
      preferences.allergens || [],
    );
    for (const match of matches) flagged.add(match);
    if (
      preferences.allergic?.some((name) => foodKey(name) === dish) ||
      matches.length
    )
      count.allergic++;
    else if (preferences.disliked?.some((name) => foodKey(name) === dish))
      count.disliked++;
    else if (preferences.fine?.some((name) => foodKey(name) === dish))
      count.fine++;
  }
  const total = people.length;
  const unknown = total - count.allergic - count.disliked - count.fine;
  return `${count.allergic}/${total} ${C("allergic")} · ${count.disliked}/${total} ${C("dislike")} · ${count.fine}/${total} ${C("confirmed OK")} · ${unknown}/${total} ${C("unknown")}${flagged.size ? " · " + C("Ingredient allergy alert") + ": " + [...flagged].join(", ") : ""}`;
}
function dishPreferences(name, ingredients, invited) {
  if (!name.trim()) return "";
  const guests = new Map(
    (state.data.guests || []).map((guest) => [guest.id, guest]),
  );
  const invitees = [...new Set(invited)].map((id) => guests.get(id));
  const familyMembers = state.hostOnly
    ? (state.data.personal?.profile?.members || []).filter(
        (member) => !member.archived,
      )
    : [];
  const guestSummary = invitees.length
    ? dishPreferenceSummary(name, ingredients, invitees)
    : C("Invite guests to see food preferences.");
  return familyMembers.length
    ? `${C("Invited guests")}: ${guestSummary} | ${C("Your family")}: ${dishPreferenceSummary(name, ingredients, familyMembers)}`
    : guestSummary;
}
function updateDishPreferences(form, row) {
  const invited = new FormData(form).getAll("invited");
  for (const item of row ? [row] : form.querySelectorAll(".menu-row")) {
    item.querySelector("[data-dish-preferences]").textContent = dishPreferences(
      item.querySelector('[name="menuName"]').value,
      foodList(item.querySelector('[name="menuIngredients"]').value),
      invited,
    );
  }
}
document.addEventListener("input", (event) => {
  if (!event.target.matches('[name="menuName"], [name="menuIngredients"]'))
    return;
  updateDishPreferences(event.target.form, event.target.closest(".menu-row"));
});

function menuRow(item = {}) {
  return ui`<div class="menu-row" data-menu-id="${item.id || crypto.randomUUID()}">${field(H("Item name"), "menuName", item.name || "", "text", 'required maxlength="160"')}<div class="row">${select(
    H("Menu"),
    "menuPurpose",
    [
      ["bring", C("Something to bring")],
      ["choice", C("Your choice")],
    ],
    item.kind === "choice" ? "choice" : "bring",
  )}<span class="menu-contribution">${select(
    H("Contribution type"),
    "menuKind",
    [
      ["potluck", C("Food")],
      ["drink", C("Drinks")],
    ],
    item.kind === "drink" ? "drink" : "potluck",
  )}</span><span class="menu-contribution">${field(H("Needed"), "menuQuantity", item.quantity || 1, "number", `required min="1" max="10000" ${item.kind === "choice" ? "disabled" : ""}`)}</span>${button("remove-menu", H("Remove"), "", "quiet")}</div>${field(H("Ingredients and allergens"), "menuIngredients", (item.ingredients || []).join(", "), "text", 'maxlength="5000" placeholder="e.g. citrus, dairy"')}<p class="small" data-dish-preferences>${escape(dishPreferences(item.name || "", item.ingredients || [], state.editingEvent?.invited || []))}</p></div>`;
}
function readMenuRows(form) {
  return [...form.querySelectorAll(".menu-row")].map((row) => {
    const choice = row.querySelector("[name=menuPurpose]").value === "choice";
    return {
      id: row.dataset.menuId,
      name: row.querySelector("[name=menuName]").value,
      ingredients: foodList(row.querySelector("[name=menuIngredients]").value),
      kind: choice ? "choice" : row.querySelector("[name=menuKind]").value,
      quantity: choice
        ? 1
        : Number(row.querySelector("[name=menuQuantity]").value),
    };
  });
}
function registryRow(registry = {}) {
  return ui`<div class="registry-row" data-registry-id="${registry.id || crypto.randomUUID()}">${field(H("Registry title"), "registryTitle", registry.title || "", "text", 'required maxlength="100" placeholder="Wedding Registry"')}${field(H("Registry URL"), "registryUrl", registry.url || "", "url", 'required maxlength="2048" placeholder="https://…"')}${informationEditor(popupRuns(registry.confirmation), "Registry confirmation message (optional)", true)}<div class="row">${button("registry-up", H("↑ Move up"), 'aria-label="Move registry up"', "quiet")}${button("registry-down", H("↓ Move down"), 'aria-label="Move registry down"', "quiet")}${button("remove-registry", H("Remove registry"), "", "quiet")}</div></div>`;
}
function informationEditor(
  value = [],
  label = "Information text",
  popup = false,
  secondary = false,
) {
  const groups = [
    [
      "style",
      "Style",
      [
        ["bold", "Bold"],
        ["italic", "Italic"],
        ["underline", "Underline"],
      ],
    ],
    [
      "align",
      "Align",
      [
        ["justifyLeft", "Left"],
        ["justifyCenter", "Center"],
        ["justifyRight", "Right"],
        ["justifyFull", "Justify"],
      ],
    ],
    [
      "insert",
      "Insert",
      [
        ["link", "Add link", "Link"],
        ["unlink", "Remove link", "Unlink"],
        ["image", "Add image", "Image", "layout"],
        ["2", "Add two columns", "2 cols", "layout"],
        ["3", "Add three columns", "3 cols", "layout"],
        ["remove-columns", "Remove columns", "No cols", "layout"],
        ...(!popup ? [["popup", "Pop-up text", "Pop-up"]] : []),
      ],
    ],
  ];
  return ui`<fieldset data-information-editor><legend>${C(popup || secondary ? label : "Information · optional")}</legend><template data-information-toolbar><div class="appearance-actions information-primary" role="toolbar" aria-label="${H(popup ? "Pop-up formatting" : secondary ? "Second information formatting" : "Information formatting")}">${groups.map(([key, title]) => ui`<button type="button" data-information-group="${key}" aria-expanded="false">${C(title)}</button>`).join("")}<select data-information-format="fontName" aria-label="${H("Text font")}"><option value="">Text font</option>${fontOptions.map((font) => `<option>${escape(font)}</option>`).join("")}</select><select data-information-format="fontSize" aria-label="${H("Text size")}"><option value="">Text size</option>${informationSizes.map((size) => `<option value="${size}">${size} px</option>`).join("")}</select><div data-information-image-controls hidden><input data-image-width type="number" min="10" max="100" step="1" aria-label="${H("Image width (%)")}" title="${H("Image width (%)")}"><select data-image-position aria-label="${H("Image position")}"><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select><input data-image-alt maxlength="200" aria-label="${H("Image description")}" placeholder="${H("Description")}"><input data-image-link maxlength="2048" aria-label="${H("Image link")}" placeholder="${H("Link")}"><button type="button" data-information-layout-action="move-image" aria-label="${H("Move image to cursor")}" title="${H("Move image to cursor")}">${C("Move")}</button><button type="button" data-information-layout-action="remove-image" aria-label="${H("Remove image")}" title="${H("Remove image")}">${C("Remove")}</button></div></div>${groups.map(([key, title, options]) => ui`<div class="appearance-actions information-options" role="group" aria-label="${H(title)}" data-information-options="${key}" hidden>${options.map(([action, option, compact, kind]) => ui`<button type="button" ${kind === "layout" ? "data-information-layout-action" : "data-information-action"}="${action}" aria-label="${H(option)}" title="${H(option)}">${C(compact || option)}</button>`).join("")}</div>`).join("")}</template><input type="file" data-information-image-file accept="image/png,image/jpeg,image/webp" hidden><div data-information-links hidden><label>${C("Link URL or email")}<input type="text" maxlength="2048" aria-label="${H("Link URL or email")}"></label><div class="row"><button type="button" data-information-action="apply-link">${C("Apply link")}</button><button type="button" data-information-action="cancel-link">${C("Cancel link")}</button></div></div>${!popup ? ui`<div data-information-popups hidden>${informationEditor([], "Pop-up text", true)}<div class="row"><button type="button" data-information-action="apply-popup">${C("Apply pop-up")}</button><button type="button" data-information-action="remove-popup">${C("Remove pop-up")}</button><button type="button" data-information-action="cancel-popup">${C("Cancel pop-up")}</button></div></div>` : ""}<div class="information-input" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${H(label)}" data-rich-text-input ${popup ? "data-confirmation-input" : secondary ? "data-secondary-information-input" : "data-information-input"} data-host-content>${renderInformation(value, true)}</div><p class="information-error" role="alert" data-information-error></p></fieldset>`;
}
const eventSettingsSections = [
  ["details", "Event Details", "list"],
  ["food", "Food & Drinks", "martini"],
  ["registries", "Registries", "gift"],
  ["photos", "Photo & Video Sharing", "camera"],
];
function eventSettingsPanel(title, content) {
  return ui`<section>${eventContainerTitle(title, 'role="heading" aria-level="3"')}<div class="panel">${content}</div></section>`;
}
function eventDetailsFields(e, existing = true, section = "", grouped = false) {
  const hidden = (key) => (section && section !== key ? "hidden" : "");
  const overview = ui`${field(H("Event title"), "title", e.title, "text", 'required maxlength="160" placeholder="Sunday around the table"')}${area(H("Description"), "description", e.description, 'maxlength="5000"')}`;
  const information = ui`${informationEditor(e.information)}`;
  const secondaryInformation = ui`<details><summary>Edit second information container</summary>${field(H("Second information title (optional)"), "secondaryInformationTitle", e.secondaryInformationTitle || "", "text", 'maxlength="160"')}${informationEditor(e.secondaryInformation, "Second information text (optional)", false, true)}</details>`;
  const deadline = field(H("RSVP deadline"), "deadline", e.deadline, "date");
  const dateAndLocation = ui`<div class="form-grid">${field(H("Date"), "date", e.date, "date")}${field(H("Time · numbers or words"), "time", e.time, "text", 'maxlength="100" placeholder="Two O’Clock in the Afternoon"')}${grouped ? "" : deadline}</div>${area(H("Event address"), "eventAddress", e.address, 'maxlength="500"')}`;
  const rsvp = ui`<div data-rsvp-confirmation>${informationEditor(popupRuns(e.rsvpConfirmation), "RSVP confirmation message (optional)", true)}</div>${checkbox(C("Hide invited and attending totals from guests"), "hideGuestTotals", { checked: e.hideGuestTotals })}`;
  const photos = ui`${field(H("Photo / video upload link (optional)"), "uploadURL", e.uploadURL || "", "url", 'maxlength="2048" placeholder="https://…"')}<p class="small muted">Use Dropbox File Requests, Google Drive, OneDrive, or another sharing service. Configure upload permissions at that destination. Clear the link to remove the guest upload button.</p>${field(H("Photo / video viewing link (optional)"), "viewURL", e.viewURL || "", "url", 'maxlength="2048" placeholder="https://…"')}`;
  const artwork = ui`${field(H("Event artwork / image"), "iconUpload", "", "file", 'accept="image/png,image/jpeg,image/webp"')}${checkbox(C("Remove current image"), "removeIcon")}${select(H("Invitation template"), "template", [["", C("Simple invitation")], ...state.templates.map((t) => [t.id, t.name])], e.template || "")}`;
  const registries = ui`<p class="small muted">Guest buttons appear directly below RSVP, in this order.</p><div id="registry-rows">${(e.registries || []).map(registryRow).join("")}</div>${button("add-registry", H("＋ Add registry"))}`;
  const menuOptions = ui`${checkbox(C("Allow guests to enter custom menu items"), "customItemsEnabled", { checked: e.customItemsEnabled })}${checkbox(C("Require a menu item before guests can add custom items"), "requireMenuSelectionForCustomItems", { checked: e.requireMenuSelectionForCustomItems })}${checkbox(C("Save custom items to future menus"), "saveCustomItems", { checked: e.saveCustomItems })}<div class="row">${select(H("Copy menu from"), "copyMenu", [["", C("Choose a past event")], ...state.data.events.filter((p) => p.id !== e.id).map((p) => [p.id, p.title])], "")}${button("copy-menu", H("Copy items"))}</div>`;
  const templates = ui`${select(H("Table template"), "tableTemplate", [["", C("New table template")], ...(state.data.tableTemplates || []).map((t) => [t.id, t.name])], "")}${field(H("Table template name"), "tableTemplateName", "", "text", 'maxlength="160"')}<div class="row">${button("table-template-apply", H("Apply Table Template"))}${button("table-template-save", H("Review Table Template"))}${button("table-template-delete", H("Delete Table Template"))}</div><p class="small">Applying a template adds items to this draft. Save the event to keep them. Existing menu items and guest claims stay unchanged.</p>`;
  const pastDishes = dishesFromMenus();
  const addPastDish = pastDishes.length
    ? ui`<div class="row">${select(H("Dish from your menus"), "pastDish", [["", C("Choose a dish")], ...pastDishes.map(([key, dish]) => [key, dish.anyListRecipe ? dish.name + " · AnyList" : dish.name])], "")}${button("add-past-dish", H("Add dish to menu"))}</div>`
    : "";
  const menuItems = ui`<p class="small muted">Guest counts use the current invite list. Family counts cover your current family roster. Ingredient alerts use recorded allergies and known ingredient families. Unknown means no preference is recorded for this dish.</p><div id="menu-rows">${e.menu.map(menuRow).join("")}</div>${button("add-menu", H("＋ Add item"))}${addPastDish}`;
  return ui`${
    grouped
      ? ui`<div class="event-settings-panels" ${hidden("details")}>${eventSettingsPanel("Event title and description", overview)}${eventSettingsPanel("Information", information)}${eventSettingsPanel("Second information container", secondaryInformation)}${eventSettingsPanel("Date and location", dateAndLocation)}${eventSettingsPanel("RSVP settings", ui`${deadline}${rsvp}`)}${eventSettingsPanel("Event artwork and invitation", artwork)}</div><div ${hidden("photos")}><div class="panel">${photos}</div></div><div ${hidden("registries")}><div class="panel">${registries}</div></div><div class="event-settings-panels" ${hidden("food")}>${eventSettingsPanel("Potluck & drinks", ui`${menuOptions}${menuItems}`)}${eventSettingsPanel("Table templates", templates)}</div>`
      : ui`<div ${hidden("details")}>${overview}${information}${secondaryInformation}${dateAndLocation}${rsvp}</div><div ${hidden("photos")}>${photos}</div><div ${hidden("details")}>${artwork}</div><fieldset ${hidden("registries")}><legend>Gift registries · optional</legend>${registries}</fieldset><fieldset ${hidden("food")}><legend>Potluck & drinks</legend>${menuOptions}<fieldset><legend>Table templates</legend>${templates}</fieldset>${menuItems}</fieldset>`
  }<fieldset ${state.hostOnly ? "hidden" : ""}><legend>Guests</legend><div data-invitation-values>${e.invited.map((id) => ui`<input type="hidden" name="invited" value="${id}">`).join("")}</div>${state.hostOnly ? "" : button("invite-guests", H("Invite guests"))}</fieldset>${existing && !state.hostOnly ? ui`<hr>${button("delete-event", H("Delete"), "", "danger")}` : ""}`;
}
function eventEditor(existing, focus = "", template = null) {
  state.editingEvent = existing ||
    template || {
      design: {},
      invited: [],
      menu: (state.data.savedMenu || [])
        .filter((item) => !item.manual)
        .map((item) => ({ ...item, id: crypto.randomUUID() })),
      registries: [],
    };
  const e = state.editingEvent;
  modal(
    existing ? C("Edit event") : C("A new reason to gather"),
    ui`${!existing && state.data.eventTemplates?.length ? ui`<div class="row">${select(H("Event template"), "eventTemplateSource", [["", C("Choose an event template")], ...state.data.eventTemplates.map(({ id, name }) => [id, name])], "")}${button("event-template-apply", H("Use Event Template"))}</div>` : ""}${eventDetailsFields(e, !!existing)}`,
    "event",
    existing ? C("Save event") : C("Create event"),
  );
  if (template) $("#editor form").dataset.eventTemplateApplied = "";
  const input =
    focus === "table"
      ? document.querySelector("#menu-rows")?.closest("fieldset")
      : focus === "information"
        ? document.querySelector("[data-information-input]")
        : document.querySelector(`form[data-form=event] [name="${focus}"]`);
  if (input) {
    input.scrollIntoView({ block: "center" });
    input.focus({ preventScroll: true });
  }
}
function recipientFamilyReview() {
  const { address, members } = state.visitor.family;
  return ui`${topbar({ title: C("Is this correct?"), back: "page-back" })}<section class="panel" aria-labelledby="recipient-review-title"><h1 id="recipient-review-title" tabindex="-1">${C("Is this correct?")}</h1><dl><dt>${C("Household address")}</dt><dd class="contact-mailing-address">${address ? escape(address) : C("None on file")}</dd></dl><ul class="browse-rows">${members.map((person) => ui`<li class="browse-row"><div class="grow"><strong>${escape(memberName({ ...person, parent: person.child }, true))}</strong>${!person.child ? ui`<p>${C("Phone number")} · ${person.phone ? escape(person.phone) : C("None on file")}</p>` : ""}<p>${C("Allergies")} · ${person.allergens.length || person.allergicDishes.length ? escape([...new Set([...person.allergens, ...person.allergicDishes])].join(", ")) : C("None on file")}</p></div></li>`).join("")}</ul><div class="row">${button("recipient-family-edit", H("Edit"))}${button("recipient-family-continue", H(state.visitor.rsvpAfterReview ? "It Looks Good" : "Continue to event"))}</div></section>`;
}
function recipientFamilyMember(person = {}) {
  return ui`<fieldset data-recipient-family-member="${escape(person.id || "")}"><legend>${C(person.id ? (person.child ? "Child" : "Adult") : "New family member")}</legend>${
    person.id
      ? ""
      : select(
          H("Adult or child"),
          "memberType",
          [
            ["adult", C("Adult")],
            ["child", C("Child")],
          ],
          "adult",
        )
  }${field(H("First name"), "memberFirst", person.first || "", "text", 'required maxlength="80"')}<div data-recipient-adult-fields ${person.child ? "hidden" : ""}>${field(H("Last name"), "memberLast", person.last || "", "text", 'maxlength="80"')}${field(H("Phone number"), "memberPhone", person.phone || "", "tel", 'maxlength="50" autocomplete="tel"')}</div>${field(H("Suffix (optional)"), "memberSuffix", person.suffix || "", "text", 'maxlength="30"')}${area(H("Allergens"), "memberAllergens", (person.allergens || []).join("\n"), 'placeholder="One allergen per line" maxlength="5000"')}${area(H("Dishes they are allergic to"), "memberAllergicDishes", (person.allergicDishes || []).join("\n"), 'placeholder="One dish per line" maxlength="5000"')}</fieldset>`;
}
function recipientFamilyPage() {
  const family = state.visitor.family;
  return ui`${topbar({ title: C("Update family information"), back: "recipient-family-cancel" })}<section class="panel"><h1>${C("Update family information")}</h1><p>${C("Changes go to the host’s Address Book. Enter one allergen or dish per line.")}</p><form data-form="recipient-family"><div data-recipient-family-members>${family.members.map(recipientFamilyMember).join("")}</div>${button("recipient-family-add", H("Add family member"))}${area(H("Household address"), "familyAddress", family.address || "", 'maxlength="500" autocomplete="street-address"')}${formError}${editorActions("Save family information", "recipient-family-cancel")}</form></section>`;
}
function rsvpAllergyNotice(event) {
  const allergies = event.foodAllergies || { ingredients: [], dishes: [] };
  const listed = [...new Set([...allergies.ingredients, ...allergies.dishes])];
  return listed.length
    ? ui`<p class="panel" role="note"><strong>${C("Food allergies reported for this event")}</strong><br>${escape(listed.join(", "))}<br>${C("Check ingredient labels and preparation for cross-contact.")}</p>`
    : "";
}
function rsvpMenuFields(event, manual = false, draft) {
  const allergies = event.foodAllergies || { ingredients: [], dishes: [] };
  const requireMenu = !manual && event.requireMenuSelectionForCustomItems;
  const customLocked =
    requireMenu &&
    !Object.values(draft?.claims || event.response.claims || {}).some(
      (quantity) => quantity > 0,
    );
  const contributions = event.menu.filter(({ kind }) => kind !== "choice");
  const choices = event.menu.filter(({ kind }) => kind === "choice");
  const alertsFor = (item) => [
    ...new Set([
      ...ingredientAllergens(
        [item.name, ...(item.ingredients || [])],
        allergies.ingredients,
      ),
      ...allergies.dishes.filter(
        (dish) => foodKey(dish) === foodKey(item.name),
      ),
    ]),
  ];
  const priorChoices = event.partyChoices || event.response.choices || {};
  const attendance = event.partyAttendance || event.response.attendance;
  const members = draft
    ? event.members.filter(
        ({ id }) => (draft.attendance[id] || attendance[id]) === "yes",
      )
    : event.members;
  return ui`${
    contributions.length || !choices.length
      ? ui`<fieldset><legend>${C("Something to bring")}</legend>${
          contributions
            .map((item) => {
              const mine = event.response.claims[item.id] || 0;
              const alerts = alertsFor(item);
              return ui`<div class="menu-item"><label class="grow">${escape(item.name)}<small>${item.kind === "drink" ? C("Drinks") : C("Potluck")} · ${Math.max(0, item.quantity - item.claimed)} remaining</small>${alerts.length ? ui`<small><strong>${C("Allergy alert")}:</strong> ${escape(alerts.join(", "))}</small>` : ""}</label>${field(M('<span class="sr-only">Quantity for ') + escape(item.name) + "</span>", "claim:" + item.id, draft?.claims[item.id] ?? mine, "number", `min="0" max="${Math.max(mine, item.quantity - item.claimed + mine)}" required`)}</div>`;
            })
            .join("") || M("<p>No menu items yet.</p>")
        }</fieldset>`
      : ""
  }${
    choices.length && members.length
      ? ui`<fieldset><legend>${C("Your choice")}</legend>${members
          .map((member) =>
            select(
              ui`${C("Choice for")} ${escape(fullName(member))}`,
              "choice:" + member.id,
              [
                ["", C("No choice selected")],
                ...choices.map((item) => {
                  const alerts = alertsFor(item);
                  return [
                    item.id,
                    item.name +
                      (alerts.length
                        ? ` · ${C("Allergy alert")}: ${alerts.join(", ")}`
                        : ""),
                  ];
                }),
              ],
              draft?.choices?.[member.id] ?? priorChoices[member.id] ?? "",
            ),
          )
          .join("")}</fieldset>`
      : ""
  }${event.customItemsEnabled ? ui`${requireMenu ? ui`<p class="small" data-custom-menu-hint ${customLocked ? "" : "hidden"}>${C("Select at least one menu item to add a custom item.")}</p>` : ""}${area(H("Custom items · one per line"), "customItems", draft?.customItems ?? (event.response.customItems || []).map((i) => i.name).join("\n"), `maxlength="5000" ${requireMenu ? "data-require-menu-selection" : ""} ${customLocked ? "readonly" : ""}`)}` : ""}`;
}
function rsvpFields(event, manual = false) {
  return ui`<p>${escape(event.title)}</p>${eventHouseholdID(event.householdID)}${event.deadline && !manual ? ui`<p class="muted small">RSVP by ${escape(dateLabel(event.deadline))}. Responses close after this date.</p>` : ""}<fieldset><legend>${event.hostFamily ? C("Your family") : C("Your invited party")}</legend>${event.members
    .map((m) =>
      select(
        escape(fullName(m)) + (m.parent ? C(" · child") : ""),
        "attendance:" + m.id,
        [
          ["", C("Skip · keep existing response")],
          ["yes", C("Attending")],
          ["no", C("Not attending")],
        ],
        (event.partyAttendance || event.response.attendance)[m.id] || "",
        "",
      ),
    )
    .join(
      "",
    )}</fieldset>${rsvpAllergyNotice(event)}${rsvpMenuFields(event, manual)}`;
}
const recipientRSVPSteps = [
  "recipient-rsvp-people",
  "recipient-rsvp-allergies",
  "recipient-rsvp-menu",
];
function showRecipientRSVPStep(step) {
  state.view = recipientRSVPSteps[step];
  render();
  $("#recipient-rsvp-title")?.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function recipientRSVPPage() {
  const event = selectedEvent();
  const draft = state.visitor.rsvpDraft;
  const step = recipientRSVPSteps.indexOf(state.view);
  const title = ["People to RSVP", "Allergy notice", "Menu"][step];
  const finalStep = event.menu.length ? 2 : 1;
  const allergyNotice =
    rsvpAllergyNotice(event) ||
    ui`<p>${C("No food allergies have been reported for this event.")}</p>`;
  const content =
    step === 0
      ? ui`<fieldset><legend>${C("Your invited party")}</legend><p class="small">${C("Leave both boxes unchecked to keep the existing response.")}</p>${event.members
          .map((member) => {
            const name = fullName(member);
            const response = draft.attendance[member.id];
            return ui`<div class="panel" role="group" aria-label="${escape(name)}"><strong>${escape(name)}</strong><div class="row">${[
              [
                "yes",
                member.plusOneFor
                  ? "Bringing a plus one"
                  : "Accepts with pleasure",
              ],
              [
                "no",
                member.plusOneFor
                  ? "Not bringing a plus one"
                  : "Declines with regret",
              ],
            ]
              .map(
                ([choice, label]) =>
                  ui`${checkbox(C(label), null, { value: choice, checked: response === choice, extra: `data-rsvp-choice="${escape(member.id)}"` })}`,
              )
              .join("")}</div></div>`;
          })
          .join("")}</fieldset>`
      : step === 1
        ? finalStep === 1
          ? ui`<form data-form="rsvp">${allergyNotice}<input type="hidden" name="customItems" value="${escape(draft.customItems)}">${formError}${editorActions("Save RSVP", "recipient-rsvp-cancel")}</form>`
          : allergyNotice
        : ui`<form data-form="rsvp">${rsvpMenuFields(event, false, draft)}${formError}${editorActions("Save RSVP", "recipient-rsvp-cancel")}</form>`;
  return ui`${topbar({ title: C(title), back: "recipient-rsvp-back" })}<section class="panel" id="recipient-rsvp"><h1 id="recipient-rsvp-title" tabindex="-1">${C(title)}</h1>${eventHouseholdID(event.householdID)}${content}${step < finalStep ? ui`<div class="row">${button("recipient-rsvp-next", H("Continue"))}${button("recipient-rsvp-cancel", H("Cancel"))}</div>` : ""}</section>`;
}
function rsvp(event = selectedEvent(), manual = false) {
  state.manualRSVP = manual ? event : null;
  if (
    !manual &&
    event.deadline &&
    event.deadline < new Date().toISOString().slice(0, 10)
  ) {
    notify(C("The RSVP deadline has passed. Responses are closed."));
    return;
  }
  state.editingResponse = structuredClone(event.response);
  state.rsvpMarkup = rsvpFields(event, manual);
  const source = selectedEvent() || event;
  state.event = source.invitationKey || source.id;
  closeModal();
  state.view = "rsvp-page";
  render();
  window.scrollTo(0, 0);
}
function rsvpPersonCard(person, attendance, selections = "", family = false) {
  const status =
    attendance === "yes"
      ? "Attending"
      : attendance === "no"
        ? "Not attending"
        : family
          ? "Not recorded"
          : "No response";
  return row({
    title: escape(fullName(person)),
    symbol: person.parent ? "child" : "contacts",
    action: family ? "host-family-rsvp" : "manual-rsvp",
    id: person.plusOneFor || person.id,
    attributes: "data-rsvp-person-card",
    titleAside: ui`<small class="rsvp-person-status">${C(status)}</small>`,
    meta: selections,
  });
}
function rsvpTotals(guests, attendance, attendingFamily, groups) {
  const count = (people, status) => {
    const matched = people.filter(
      ({ id }) => status === null || (attendance[id] || "") === status,
    );
    const children = matched.filter(({ parent }) => !!parent).length;
    return ui`${matched.length - children} ${C("Adults")} &amp; ${children} ${C("Children")}`;
  };
  return ui`<div class="rsvp-totals">${[
    [null, "Invited"],
    ["yes", "Attending"],
    ["no", "Not Attending"],
    ["", "No Responses"],
  ]
    .map(
      ([status, label]) =>
        ui`<div><strong>${count(status === "yes" ? [...guests, ...attendingFamily] : guests, status)}${groups.length ? ui` ${C("Total")}` : ""}</strong>${groups.length ? ui`<ul class="rsvp-inviter-counts">${groups.map(([member, people]) => ui`<li>${member ? escape(member.first) : C("Unassigned")} – ${count(people, status)}</li>`).join("")}</ul>` : ""}<span>${C(label)}</span></div>`,
    )
    .join("")}</div>`;
}
async function dashboard() {
  const event = selectedEvent();
  if (!event) return;
  const session = state.session;
  const refreshing = state.view === "host-rsvp-list";
  const fromHome = refreshing
    ? state.hostRSVPList.fromHome
    : !!state.actionEvent;
  const data = await api(`/api/host/events/${event.id}/dashboard`);
  if (state.session !== session || selectedEvent()?.id !== event.id) return;
  state.hostRSVPList = { data, fromHome };
  state.view = "host-rsvp-list";
  state.actionEvent = null;
  state.settingsOpen = false;
  render();
  if (!refreshing) window.scrollTo(0, 0);
}

function hostRSVPPage() {
  const { data: d, fromHome } = state.hostRSVPList;
  const attendance = Object.assign({}, ...d.responses.map((r) => r.attendance));
  const plusOnes = new Set(d.event.plusOnes || []);
  const withPlusOnes = (people) =>
    people.flatMap((person) =>
      plusOnes.has(person.id)
        ? [
            person,
            {
              id: "plus-one:" + person.id,
              first: "Plus one for " + fullName(person),
              plusOneFor: person.id,
            },
          ]
        : [person],
    );
  const guests = withPlusOnes(d.guests);
  const inviters = new Map(
    (d.inviters || []).map((member) => [member.id, member]),
  );
  const grouped = new Map();
  for (const guest of guests) {
    const inviter =
      inviters.get(
        d.event.inviterAssignments?.[guest.plusOneFor || guest.id],
      ) || null;
    const people = grouped.get(inviter) || [];
    people.push(guest);
    grouped.set(inviter, people);
  }
  const inviterGroups = [...grouped].some(([member]) => member)
    ? [...inviters.values(), null]
        .filter((member) => grouped.has(member))
        .map((member) => [member, grouped.get(member)])
    : [];
  const family = d.hostFamily || [];
  const choices = Object.assign(
    {},
    ...d.responses.map((response) => response.choices),
  );
  const menuNames = new Map(d.menu.map(({ id, name }) => [id, name]));
  const responders = new Map(
    (d.responders || []).map((person) => [person.id, person]),
  );
  const responseName = (response) =>
    response.hostFamily
      ? C("Your family")
      : fullName(
          responders.get(response.guest) ||
            d.guests.find(({ id }) => id === response.guest),
        );
  const contributions = new Map(
    d.responses.map((response) => [
      response.guest,
      [
        ...Object.entries(response.claims)
          .filter(([key]) => menuNames.has(key))
          .map(([key, quantity]) => [menuNames.get(key), quantity]),
        ...(response.customItems || []).map(({ name, quantity }) => [
          name,
          quantity,
        ]),
      ],
    ]),
  );
  const contributionRows = d.responses.flatMap((response) =>
    contributions
      .get(response.guest)
      .map(
        ([name, quantity]) =>
          ui`<li>${escape(responseName(response))}: ${escape(name)} × ${quantity}</li>`,
      ),
  );
  const selectionsFor = (person) => {
    const choice = menuNames.get(choices[person.id]);
    const bringing = contributions.get(person.id) || [];
    return ui`${choice ? ui`<small>${C("Your choice")} · ${escape(choice)}</small>` : ""}${bringing.length ? ui`<small>${C("Something to bring")} · ${bringing.map(([name, quantity]) => ui`${escape(name)} × ${quantity}`).join(", ")}</small>` : ""}`;
  };
  const choiceRows = [...guests, ...family]
    .filter(({ id }) => menuNames.has(choices[id]))
    .map(
      (person) =>
        ui`<li>${escape(fullName(person))}: ${escape(menuNames.get(choices[person.id]))}</li>`,
    );
  const overall = d.event.familyInvited
    ? rsvpTotals([...guests, ...family], attendance, [], inviterGroups)
    : rsvpTotals(guests, attendance, family, inviterGroups);
  const peopleList = (people, isFamily = false) =>
    ui`<ul class="browse-rows rsvp-person-cards">${people
      .map((person) =>
        rsvpPersonCard(
          person,
          attendance[person.id],
          selectionsFor(person),
          isFamily,
        ),
      )
      .join("")}</ul>`;
  const familyList = family.length
    ? ui`<section class="rsvp-household host-family"><h3 class="browse-category">${C("YOUR FAMILY")}</h3>${householdNotes(d.familyNotes ? { notes: d.familyNotes } : null)}${peopleList(family, true)}</section>`
    : "";
  return browseInformationPage(
    C(fromHome ? "RSVP dashboard" : "Choose an invited guest"),
    ui`<div class="host-rsvp-list">${fromHome ? ui`<div class="browse-list-intro"><p>${escape(d.event.title)}</p>${overall}</div>` : ""}${familyList}<div class="rsvp-households">${
      householdGroups(d.guests, d.addresses)
        .flatMap((group) =>
          group.address
            ? [group]
            : [
                ...Map.groupBy(
                  group.people,
                  (person) => person.inviteCode || "",
                ).values(),
              ].map((people) => ({ ...group, people })),
        )
        .map(
          (group) =>
            ui`<section class="rsvp-household"><div class="browse-category rsvp-household-heading"><h3>${escape(group.label)}</h3>${eventHouseholdID(group.people.find((person) => person.inviteCode)?.inviteCode)}${group.address ? tool("address-notes", "Edit private notes", group.address.id, "edit", "", " rsvp-notes-button") : ""}</div>${group.address ? householdNotes(group.address) : ""}${peopleList(withPlusOnes(group.people))}</section>`,
        )
        .join("") || ui`<p>${C("No invited guests.")}</p>`
    }</div>${
      d.menu.some(({ kind }) => kind !== "choice") || contributionRows.length
        ? ui`<h3 class="browse-category">${C("Something to bring")}</h3>${d.menu
            .filter(({ kind }) => kind !== "choice")
            .map(
              (item) =>
                ui`<div class="menu-item"><strong>${escape(item.name)}</strong><span>${item.claimed} / ${item.quantity} · ${Math.max(0, item.quantity - item.claimed)} remaining</span></div>`,
            )
            .join(
              "",
            )}<ul>${contributionRows.join("") || M("<li>No items claimed yet.</li>")}</ul>`
        : ""
    }${d.menu.some(({ kind }) => kind === "choice") ? ui`<h3 class="browse-category">${C("Your choice")}</h3><ul>${choiceRows.join("") || ui`<li>${C("No choices selected yet.")}</li>`}</ul>` : ""}
    ${button("refresh-dashboard", H("Refresh totals"))}</div>`,
  );
}
async function copyText(text, container = document.body) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  if (!container.isConnected) return false;
  const input = document.createElement("textarea");
  input.value = text;
  input.readOnly = true;
  input.style.position = "fixed";
  input.style.opacity = "0";
  const focus = document.activeElement;
  container.append(input);
  input.select();
  try {
    return document.execCommand("copy");
  } finally {
    input.remove();
    focus?.focus({ preventScroll: true });
  }
}
async function copyHouseholdLink() {
  if (
    await copyText(
      householdShareUrl(),
      document.querySelector("#editor[open]") || document.body,
    )
  )
    notify(C("Link copied."));
  else {
    await share();
    notify(C("Select the household link to copy it."));
  }
}
async function share(event = selectedEvent()) {
  if (state.hostOnly) {
    if (!event) {
      state.view = "share-event";
      render();
      return;
    }
    const prepared = await api(
      `/api/host/events/${event.id}/public-invitation`,
      { method: "POST", data: { version: event.version } },
    );
    const link = new URL(
      prepared.path,
      state.data.household.shareUrl || location.origin,
    ).href;
    state.shareURL = link;
    state.eviteRecipients = {
      event: event.id,
      guests: prepared.recipients,
    };
    const qr = "/api/host/qr?event=" + encodeURIComponent(event.id);
    modal(
      C("Invite"),
      ui`<p>${escape(event.title)}</p><div class="invite-dialog-actions">${button("invite-guests", H("Select invitees"))}<div class="evite-primary">${button("send-evite", H("Send Evite"), `data-id="${escape(event.id)}"`)}</div>${button("copy-link", H("Copy link"))}<a class="button secondary" href="${escape(qr)}" download="event-qr.svg">Download QR</a><a class="button secondary" href="${escape(link)}" target="_blank" rel="noopener">Preview Event</a></div><p class="small muted">Guests open this event without signing in. Share each recipient household's ID on its QR enclosure for RSVP.</p>`,
    );
    return;
  }
  const link = householdShareUrl();
  if (event && !event.invitingHousehold) {
    state.shareURL = link;
    modal(
      C("Invite"),
      ui`<p>${escape(event.title)}</p><div class="invite-dialog-actions">${button("invite-guests", H("Select invitees"))}${button("copy-link", H("Copy link"))}${button("native-share", H("Share link"))}<a class="button secondary" href="/api/host/qr" download="household-qr.svg">Download QR</a><a class="button secondary" href="${escape(link)}" target="_blank" rel="noopener">Open guest page</a></div>`,
    );
    return;
  }
  modal(
    C("One link for every gathering"),
    ui`<p>${escape(state.data.household.name)}</p><img class="qr" src="/api/host/qr" alt="Household sign-in QR code"><p class="share-link">${escape(link)}</p><div class="row">${button("copy-link", H("Copy link"))}${button("native-share", H("Share link"))}<a class="button secondary" href="/api/host/qr" download="household-qr.svg">Download QR</a><a class="button secondary" href="${escape(link)}" target="_blank" rel="noopener">Open guest page</a></div><p class="small muted">Your link stays the same when you add events or change your design. A new web address is used after activation. Existing /h/ links always keep working. Guests sign in with their names and address invite code.</p>`,
  );
}
function openEvite(event) {
  const guests = state.eviteRecipients.guests;
  const link = state.shareURL;
  const details = [event.date && dateLabel(event.date), event.time]
    .filter(Boolean)
    .join(" · ");
  const childNames = new Intl.ListFormat("en", {
    style: "long",
    type: "conjunction",
  });
  const separator =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
      ? "&"
      : "?";
  const messageFor = (guest, children) => {
    const childOnly = !guest.invited && children.length > 0;
    const greeting = childOnly
      ? guest.last
        ? `Hello ${guest.last} family,`
        : "Hello,"
      : `Hi ${fullName(guest)},`;
    const invitation = childOnly
      ? `${childNames.format(children)} ${children.length === 1 ? "is" : "are"} invited to ${event.title}!`
      : `You're invited to ${event.title}!`;
    return [
      greeting,
      invitation,
      details,
      `RSVP: ${link}`,
      "Household ID: " + guest.householdID,
    ]
      .filter(Boolean)
      .join("\n");
  };
  modal(
    C("Send Evite"),
    ui`
    <p class="evite-message">${escape(event.title)}</p>
    <p>${C("Open a text draft or copy the message for a guest. Each message contains that guest’s Household ID, so check the recipient before sending.")}</p>
    <ul class="browse-rows">${
      guests
        .map((guest) => {
          const contactPhone = guest.phone?.trim();
          const householdPhone = guest.householdPhone?.trim();
          const savedPhone = contactPhone || householdPhone || "";
          const dialNumber = savedPhone.replace(/[\s().-]/g, "");
          const textable = /^(?:\+[1-9]\d{7,14}|\d{7,15})$/.test(dialNumber);
          const { householdID } = guest;
          const children = (guest.children || []).map((child) =>
            memberName({ ...child, parent: true }, true),
          );
          const message = householdID ? messageFor(guest, children) : "";
          const draft =
            textable && message
              ? `sms:${dialNumber}${separator}body=${encodeURIComponent(message)}`
              : "";
          return ui`<li class="browse-row"><div class="grow"><strong>${escape(fullName(guest))}</strong>${!guest.invited && children.length ? ui`<p>${C("RSVP contact for")} ${escape(childNames.format(children))}</p>` : ""}${savedPhone ? ui`<p>${contactPhone ? "" : ui`${C("Household phone")} · `}${escape(formatContactPhone(savedPhone))}</p>` : ui`<p>${C("No phone number saved")}</p>`}${savedPhone && !textable ? ui`<p>${C("Check this phone number in the Address Book.")}</p>` : ""}</div>${message ? ui`<div class="row" data-evite-text="${escape(message)}">${draft ? ui`<a class="button" href="${escape(draft)}">${C("Open text")}</a>` : ""}${button("copy-evite-text", H("Copy text"))}</div>` : ui`<p>${C("Household ID unavailable.")}</p>`}</li>`;
        })
        .join("") || ui`<li>${C("No invitation recipients.")}</li>`
    }</ul>
    <div class="row">${button("close", H("Cancel"))}</div>
  `,
  );
}

async function fileData(input) {
  const file = input?.files?.[0];
  if (!file) return null;
  if (file.size > 2_000_000)
    throw new Error("Choose an image smaller than 2 MB.");
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw new Error("Choose a PNG, JPEG or WebP image.");
  return readImageData(file);
}
function readImageData(file) {
  return readDataURL(file, () => new Error("Could not read that image."));
}
async function saved(message) {
  const editor = $("#editor"),
    contents = editor.firstElementChild,
    wasOpen = editor.open;
  await load();
  // An unrelated inline save must not close an editor opened while it refreshed.
  if (wasOpen && editor.firstElementChild === contents) closeModal();
  notify(message);
}
async function savedSettings(form, message) {
  if (form.isConnected && form.closest(".settings-details")) {
    state.settingsSection = "";
    if (state.settingsOpen) await returnFromSettings();
  }
  await saved(message);
}
async function submit(form) {
  const data = new FormData(form),
    value = Object.fromEntries(data),
    kind = form.dataset.form;
  if (state.preview || state.eventRolePreview) {
    notify(C("Read-only preview: no guest data will be changed."));
    return;
  }
  if (state.hostOnly && (await weddingImport.submit(form))) return;
  if (await extraPages.submit(form)) return;
  if (state.hostOnly && (await recipients.submit(form))) return;
  if (state.hostOnly && (await hostAuth.submit(form))) return;
  if (
    (state.hostOnly || kind === "host-admin-transition") &&
    (await hostAdmin.submit(form))
  )
    return;
  if (kind === "event-invited-by") {
    if (
      state.session.role !== "host" ||
      value.event !== contactInviteOriginEvent
    )
      return;
    if (!value.inviter)
      throw Error(C("Choose a family member or select Unassigned."));
    await api(
      `/api/host/events/${encodeURIComponent(value.event)}/invited-by`,
      {
        method: "PUT",
        version: Number(value.version),
        data: {
          inviter: value.inviter === "unassigned" ? "" : value.inviter,
          guestIds: [...contactSelectionTargets()],
        },
      },
    );
    contactInviteSelection.clear();
    contactInviteMode = false;
    await saved(C("Invited By saved."));
    return;
  }
  if (kind === "saved-dish") {
    const dish = await api("/api/host/saved-menu", {
      method: "POST",
      data: {
        name: value.name,
        kind: value.kind,
        ingredients: foodList(value.ingredients),
      },
    });
    state.data.savedMenu = [...(state.data.savedMenu || []), dish];
    await savedSettings(form, "Dish saved.");
    return;
  }
  if (kind === "rsvp-cards") return rsvpCards.submit(form);
  if (kind === "passwordless-step-up") return passwordless.stepUp(form);
  if (kind === "recovery-list" || kind === "recovery-action")
    return recoveryQueue.submit(form);
  if (kind === "passwordless-login") return passwordless.submit(form);
  if (kind === "guest-code-claim") {
    await api(
      `/api/public/households/${state.publicHousehold.slug}/claim-code`,
      { method: "POST", data: value },
    );
    closeModal();
    notify(
      C(
        "Your invitations are linked. Sign in using your current address code.",
      ),
    );
    return;
  }
  if (kind === "family-login") {
    await api(
      `/api/public/households/${state.publicHousehold.slug}/members/login`,
      { method: "POST", data: value },
    );
    state.view = "family";
    await load();
    return;
  }
  if (kind === "recover-owner") {
    await api("/api/admin/hosts/" + state.recoveryHost + "/recover", {
      method: "POST",
      data: value,
    });
    await saved("Owner password reset. Share the new password privately.");
    return;
  }
  if (await familyHistory.submit(form)) return;
  if (await family.submit(form, kind)) return;
  if (await personal.submit(form, kind)) return;
  if (kind === "unified-login") {
    value.suffixProvided = !form.querySelector("#unified-suffix").hidden;
    const result = await api("/api/sign-in", { method: "POST", data: value });
    if (result.suffixRequired) {
      form.querySelector("#unified-suffix").hidden = false;
      return;
    }
    state.view = "home";
    await load();
    if (
      state.session.role === "guest" &&
      state.data.personal?.account.needsUsername
    ) {
      state.view = "personal-account";
      render();
    }
    return;
  }
  if (await tools.submit(form, kind)) return;
  if (kind === "setup") {
    await api("/api/setup", { method: "POST", data: value });
    form.reset();
    state.view = "home";
    await load();
    notify(C("Your administrator account is ready."));
    return;
  }
  if (kind === "login" || kind === "register") {
    if (kind === "register") {
      delete value.subdomain;
      value.logo =
        value.logoChoice === "upload"
          ? await fileData(form.elements.registrationLogo)
          : "";
    }
    await api("/api/" + kind, { method: "POST", data: value });
    state.view = "home";
    await load();
    return;
  }
  if (kind === "guest-login") {
    await api(`/api/public/households/${state.publicHousehold.slug}/login`, {
      method: "POST",
      data: value,
    });
    await load();
    return;
  }
  if (kind === "approval") {
    await api("/api/admin/approvals", { method: "POST", data: value });
    await load();
    notify(C("Email approved. No email was sent."));
    return;
  }
  if (kind === "admin-household-identity") {
    const host = state.renamingHost;
    await api(`/api/admin/households/${host.household}/identity`, {
      method: "PUT",
      version: host.householdVersion,
      data: value,
    });
    await saved(
      C(
        "Household identity saved. New domains remain pending until verified; existing links remain valid.",
      ),
    );
    return;
  }
  if (kind === "host-biography") {
    await api("/api/host/family-biography", {
      method: "PUT",
      version: Number(form.elements.biographyVersion.value),
      data: {
        priorAddresses: value.priorAddresses,
        content: readInformation(
          form.querySelector("[data-secondary-information-input]"),
        ),
      },
    });
    await saved(C("Family biography saved."));
    return;
  }
  if (kind === "administrator-inheritance") {
    const operation = state.inheritanceOperation;
    if (!operation) return;
    const accepting = operation.action === "administrator-inheritance-accept";
    await api(
      `/api/${accepting ? "host" : "admin"}/administrator-inheritance`,
      {
        method: "POST",
        data: {
          ...value,
          version: operation.handoff?.version || 0,
          revision: operation.handoff?.revision || "",
          ...(accepting ? { source: operation.handoff.id } : {}),
          ...(data.has("confirmRetirement") ? { confirmRetirement: true } : {}),
          ...(operation.action === "administrator-inheritance-cancel"
            ? { cancel: true }
            : {}),
        },
      },
    );
    state.inheritanceOperation = null;
    await saved(
      C(
        accepting
          ? "You accepted as successor. Open Administrator Tools from Home."
          : operation.action === "administrator-inheritance-cancel"
            ? operation.handoff?.accepted
              ? "Successor access revoked."
              : "Scheduled handoff cancelled."
            : "Succession scheduled.",
      ),
    );
    return;
  }
  if (kind === "grant-platform-access") {
    await api("/api/admin/platform-access/" + state.promotingHost.id, {
      method: "POST",
      data: value,
    });
    if (state.hostOnly) await hostAdmin.open();
    await saved(
      C(
        "Administrator tools enabled. Sign in to that host account again to use them.",
      ),
    );
    return;
  }
  if (kind === "household") {
    const logo = data.has("removeLogo")
      ? ""
      : await fileData(form.elements.familyLogo);
    await api("/api/host/household", {
      method: "PUT",
      version: Number(form.dataset.version ?? state.data.household.version),
      data: {
        ...(logo == null ? {} : { logo }),
        timezone: value.householdTimezone,
        design: state.data.household.design,
      },
    });
    await savedSettings(form, "Details saved.");
    return;
  }
  if (kind === "guest") {
    const addressDraft = guestAddresses.value(form);
    if (
      !state.editingGuest?.deceased &&
      !data.has("deceased") &&
      !(await findGuestMatches(form))
    )
      throw new Error(
        state.hostOnly
          ? "Choose whether to link the matching contact, then save."
          : "Choose Use Existing Guest or Create Separate Guest before saving. Existing shared links are corrected with the separate confirmation action.",
      );
    const record = kind === "guest" ? state.editingGuest : state.editingAddress,
      collection = kind === "guest" ? "guests" : "addresses";
    await api("/api/host/" + collection + (record.id ? "/" + record.id : ""), {
      method: record.id ? "PUT" : "POST",
      version: record.id ? record.version : undefined,
      data:
        kind === "guest"
          ? {
              ...value,
              sex:
                form.elements.sex && (record.sex || "") !== value.sex
                  ? value.sex
                  : undefined,
              addressDraft,
              foodPreferences: readFoodPreferences(form),
              ...(form.elements.deceased
                ? { deceased: data.has("deceased") }
                : {}),
              ...(state.hostOnly ? { plusOne: data.has("plusOne") } : {}),
              matchTicket: form.dataset.matchTicket || undefined,
            }
          : value,
    });
    state.editingGuest = null;
    await saved(C("Guest saved."));
    return;
  }
  if (kind === "save-event-template") {
    const template = await api("/api/host/event-templates", {
      method: "POST",
      version: Number(form.elements.templateEventVersion.value),
      data: { name: value.templateName, event: value.templateEvent },
    });
    state.data.eventTemplates = [
      ...(state.data.eventTemplates || []),
      template,
    ];
    closeModal();
    notify(C("Event template saved."));
    return;
  }
  if (kind === "event") {
    const e = form.classList.contains("inline-event-details")
        ? state.data.events.find((e) => e.id === form.dataset.event)
        : state.editingEvent,
      menu = readMenuRows(form);
    const icon = await fileData(form.elements.iconUpload);
    const result = await api("/api/host/events" + (e.id ? "/" + e.id : ""), {
      method: e.id ? "PUT" : "POST",
      version: e.id ? Number(form.dataset.version ?? e.version) : undefined,
      data: {
        title: value.title,
        description: value.description,
        information: readInformation(
          form.querySelector("[data-information-input]"),
        ),
        secondaryInformationTitle: value.secondaryInformationTitle,
        secondaryInformation: readInformation(
          form.querySelector("[data-secondary-information-input]"),
        ),
        date: value.date,
        time: value.time,
        address: value.eventAddress,
        deadline: value.deadline,
        icon: data.has("removeIcon") ? "" : icon || e.icon || "",
        template: value.template,
        hideGuestTotals: data.has("hideGuestTotals"),
        customItemsEnabled: data.has("customItemsEnabled"),
        requireMenuSelectionForCustomItems: data.has(
          "requireMenuSelectionForCustomItems",
        ),
        saveCustomItems: data.has("saveCustomItems"),
        rsvpConfirmation: readInformation(
          form.querySelector(
            "[data-rsvp-confirmation] [data-confirmation-input]",
          ),
          true,
        ),
        uploadURL: value.uploadURL,
        viewURL: value.viewURL,
        registries: [...form.querySelectorAll(".registry-row")].map((row) => ({
          id: row.dataset.registryId,
          title: row.querySelector("[name=registryTitle]").value,
          url: row.querySelector("[name=registryUrl]").value,
          confirmation: readInformation(
            row.querySelector("[data-confirmation-input]"),
            true,
          ),
        })),
        design: e.design || {},
        ...(!e.id && Object.hasOwn(form.dataset, "eventTemplateApplied")
          ? {
              appearanceMode: e.appearanceMode,
              ui: e.ui,
              informationLayout: e.informationLayout,
            }
          : {}),
        invited: data.getAll("invited"),
        menu,
      },
    });
    if (!form.classList.contains("inline-event-details"))
      state.event = result.id;
    await savedSettings(form, "Event saved.");
    return;
  }
  if (kind === "address-notes") {
    const a = state.editingAddressNotes;
    await api(`/api/host/addresses/${a.id}`, {
      method: "PUT",
      version: a.version,
      data: { notes: value.notes },
    });
    if (state.view === "host-rsvp-list") await dashboard();
    await saved("Household notes saved.");
    return;
  }
  if (kind === "recipient-family") {
    const { reference, grant, family } = state.visitor;
    const members = [
      ...form.querySelectorAll("[data-recipient-family-member]"),
    ].map((row) => ({
      id: row.dataset.recipientFamilyMember || undefined,
      first: row.querySelector('[name="memberFirst"]').value,
      last: row.querySelector('[name="memberLast"]').value,
      suffix: row.querySelector('[name="memberSuffix"]').value,
      phone: row.querySelector('[name="memberPhone"]').value,
      child: row.querySelector('[name="memberType"]')?.value === "child",
      allergens: foodList(
        row.querySelector('[name="memberAllergens"]').value,
        "\n",
      ),
      allergicDishes: foodList(
        row.querySelector('[name="memberAllergicDishes"]').value,
        "\n",
      ),
    }));
    const result = await api(`/api/public/events/${reference}/family`, {
      method: "PUT",
      data: {
        grant,
        revision: family.revision,
        members,
        address: value.familyAddress,
      },
    });
    if (state.visitor?.grant !== grant || state.view !== "recipient-family")
      return;
    state.data.events = [result.event];
    state.visitor.family = result.family;
    showRecipientFamilyReview();
    notify(C("Family information saved."));
    return;
  }
  if (kind === "recipient-access") {
    const reference = state.visitor.reference;
    const result = await requestRecipientAccess(reference, value.householdID);
    if (form.isConnected && state.visitor?.reference === reference)
      adoptRecipientAccess(result);
    return;
  }
  if (kind === "rsvp") {
    const e = state.manualRSVP || selectedEvent(),
      returnEvent = state.event,
      attendance = { ...state.visitor?.rsvpDraft?.attendance },
      claims = {},
      choices = {};
    for (const [key, val] of data) {
      if (key.startsWith("attendance:")) attendance[key.slice(11)] = val;
      if (key.startsWith("claim:")) claims[key.slice(6)] = Number(val);
      if (key.startsWith("choice:")) choices[key.slice(7)] = val;
    }
    const inline = state.session.role === "visitor" && state.hostOnly;
    const grant = state.visitor?.grant;
    const result = await api(
      state.session.role === "visitor"
        ? `/api/public/events/${state.visitor.reference}/rsvp`
        : state.manualRSVP
          ? e.hostFamily
            ? `/api/host/events/${e.id}/family-rsvp`
            : `/api/host/events/${e.id}/rsvp/${state.manualRSVPGuest}`
          : `/api/${state.session.role === "host" ? "personal" : "guest"}/events/${e.id}/rsvp`,
      {
        method: "PUT",
        data: {
          ...(state.session.role === "visitor" ? { grant } : {}),
          version: inline ? e.response.version : state.editingResponse.version,
          guestEntry: e.guestEntry,
          partyVersions: e.partyVersions,
          attendance,
          claims,
          choices,
          customItems: value.customItems
            ? value.customItems
                .split("\n")
                .map((name) => name.trim())
                .filter(Boolean)
                .map((name) => ({
                  name,
                  quantity:
                    e.response.customItems?.find((item) => item.name === name)
                      ?.quantity || 1,
                }))
            : [],
        },
      },
    );
    if (inline && state.visitor?.grant !== grant) return;
    state.view = "home";
    state.event = returnEvent;
    state.actionEvent = null;
    state.manualRSVP = null;
    state.rsvpMarkup = "";
    if (pageTrail.at(-1)?.event === state.event) pageTrail.pop();
    if (inline) {
      ++loadGeneration;
      delete state.visitor.rsvpDraft;
      delete state.visitor.family;
      state.data.events = [result.event];
      render();
      notify(C("Your RSVP is saved. Thank you!"));
      return;
    }
    returningToPage = true;
    try {
      await load();
    } finally {
      returningToPage = false;
    }
    notify(C("Your RSVP is saved. Thank you!"));
  }
}
function showRecipientFamilyReview() {
  state.view = "recipient-family-review";
  render();
  $("#recipient-review-title")?.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function adoptRecipientAccess(result) {
  ++loadGeneration;
  state.visitor.grant = result.grant;
  state.data.events = [result.event];
  if (state.hostOnly) {
    delete state.visitor.rsvpDraft;
    state.visitor.rsvpAfterReview =
      state.visitor.rsvpAfterReview !== false &&
      recipientRSVPOpen(result.event);
    if (result.family) {
      state.visitor.family = result.family;
      showRecipientFamilyReview();
      return;
    }
    state.view = "home";
    render();
    window.scrollTo(0, 0);
    return;
  }
  const archived = eventHasPassed(result.event);
  if (
    archived ||
    (result.event.deadline &&
      result.event.deadline < new Date().toISOString().slice(0, 10))
  ) {
    state.view = "home";
    render();
    if (!result.event.pageMembers?.length)
      notify(
        C(
          archived
            ? "No pages are available."
            : "The RSVP deadline has passed. Responses are closed.",
        ),
      );
  } else rsvp(result.event);
}

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  if (!leaveEventLayout(form)) return;
  if (form.dataset.saving === "true") return;
  form.dataset.saving = "true";
  pendingActions++;
  loadGeneration++;
  const error = form.querySelector(".form-error"),
    buttons = [...form.querySelectorAll("button")];
  error.textContent = "";
  buttons.forEach((b) => (b.disabled = true));
  try {
    await submit(form);
  } catch (problem) {
    if (form.dataset.form.startsWith("family-"))
      family.saving("Save failed · " + problem.message);
    error.textContent =
      problem.message +
      (problem.status === 409 && form.dataset.form !== "register"
        ? C(" Close this editor and refresh before trying again.")
        : "");
    if (problem.status === 409 && form.dataset.form === "register")
      void checkAddress(form);
    error.scrollIntoView({ block: "nearest", behavior: "smooth" });
  } finally {
    pendingActions--;
    delete form.dataset.saving;
    buttons.forEach((b) => (b.disabled = false));
  }
});
document.addEventListener("click", (event) => {
  if (
    state.session?.role === "host" &&
    appearance.active() &&
    event.target.closest(
      "[data-event-edit=uploadURL], [data-event-edit=viewURL]",
    )
  )
    event.preventDefault();
});
document.addEventListener("dblclick", async (event) => {
  if (state.preview || state.example || state.session?.role !== "host") return;
  const target = event.target.closest("#main [data-event-edit]");
  if (!target || !selectedEvent() || selectedEvent().invitingHousehold) return;
  event.preventDefault();
  if (appearance.active() && !(await appearance.leave())) return;
  eventEditor(selectedEvent(), target.dataset.eventEdit);
});
document.addEventListener("input", (event) => {
  const form = event.target.closest("form[data-form=guest]");
  if (
    form &&
    ["first", "last", "suffix", "phone", "address", "parent"].includes(
      event.target.name,
    )
  )
    queueGuestMatches(form);
});
let recognitionTimer,
  recognitionRequest = 0;
document.addEventListener("input", (event) => {
  const form = event.target.closest("form[data-form=guest-login]");
  if (!form) return;
  clearTimeout(recognitionTimer);
  const request = ++recognitionRequest;
  const fd = new FormData(form);
  if (!fd.get("inviteCode") || !fd.get("first") || !fd.get("last")) {
    form.querySelector("#guest-suffix").hidden = true;
    return;
  }
  recognitionTimer = setTimeout(async () => {
    try {
      const result = await api(
        `/api/public/households/${state.publicHousehold.slug}/recognize`,
        { method: "POST", data: Object.fromEntries(fd) },
      );
      if (request === recognitionRequest && form.isConnected) {
        form.querySelector("#guest-suffix").hidden = !result.suffixRequired;
        if (!result.suffixRequired) form.elements.suffix.value = "";
      }
    } catch {}
  }, 400);
});
document.addEventListener("input", (event) => {
  void appearance.input(event);
  tools.input(event);
  const form = event.target.closest("form");
  if (form?.dataset.form === "register" && event.target.name === "name") {
    const suffix = state.householdSuffix || ".ilymmd.com";
    const label = suggestLabel(event.target.value, 63 - suffix.indexOf("."));
    form.querySelector("#household-address").textContent = label
      ? label + suffix
      : "";
    form.querySelector("#subdomain-status").textContent = "Checking address…";
    clearTimeout(addressTimer);
    addressTimer = setTimeout(() => void checkAddress(form), 400);
  }
});
document.addEventListener("click", (event) => {
  const target = event.target.closest?.("[data-action]");
  if (!target || event.defaultPrevented || !state.session) return;
  event.preventDefault();
  void runAction(target);
});
async function runAction(target) {
  if (target.dataset.actionPending === "true") return;
  const action = target.dataset.action,
    key = target.dataset.id;
  target.dataset.actionPending = "true";
  target.setAttribute("aria-busy", "true");
  const inlineDraft = target.closest(".inline-event-details");
  if (inlineDraft) inlineDraft.dataset.dirty = "true";
  pendingActions++;
  loadGeneration++;
  const actionMenu = target.closest('[role="menu"]');
  actionMenu?.closest("details")?.removeAttribute("open");
  if (actionMenu?.hasAttribute("popover")) actionMenu.hidePopover?.();
  try {
    if (action === "page-back") {
      const popup = [
        ...document.querySelectorAll("dialog[open]:not(.inline-management)"),
      ].at(-1);
      if (popup) {
        if (popup.id === "editor") closeModal();
        else popup.close();
        return;
      }
    }
    if (
      state.eventRolePreview &&
      (await extraPages.rolePreviewAction(action, target))
    )
      return;
    if (state.eventInviteDraft && action === "page-back") {
      restoreEventInviteDraft(false);
      return;
    }
    if (
      state.eventInviteDraft &&
      [
        "home",
        "settings",
        "family-workspace",
        "addresses",
        "open-event",
        "logout",
        "new-event",
      ].includes(action)
    ) {
      if (!confirm(String(C("Discard unsaved event changes?")))) return;
      state.eventInviteDraft = null;
      resetContactInvites();
    }
    if (
      state.session.role === "guest" &&
      state.data?.personal?.account.needsUsername &&
      !state.session?.passwordless &&
      !state.preview &&
      !["personal-save", "logout"].includes(action)
    ) {
      notify(
        C(
          "Create your private username and add a recovery phone number first.",
        ),
      );
      return;
    }
    if (!personal.leave(action, target)) return;
    if (!tools.leaveCard(action)) return;
    if (action === "settings" && hasEmbeddedHostSettings()) {
      scrollToSettings();
      return;
    }
    if (!leaveEventLayout(target)) return;
    if (
      ![
        "home",
        "open-event",
        "logout",
        "family-workspace",
        "settings",
        "event-settings-section",
        "family-preferences",
        "family-history-open",
        "family-members",
        "host-account",
        "passwordless-admin-open",
        "passwordless-revoke",
        "print",
        "close",
        "event-action-dashboard",
        "event-extra-page",
        "event-role-preview-open",
        "page-design-options",
        "page-design-back",
        "page-custom-mode",
        "page-default-mode",
        "page-light-mode",
        "page-dark-mode",
        "page-copy-mode",
        "share-details",
        "reload",
      ].includes(action) &&
      state.hostOnly &&
      state.session?.role === "host" &&
      !Object.hasOwn(state.data, "guests")
    ) {
      const navigation = loadGeneration;
      if (!(await ensureWorkspace()) || navigation !== loadGeneration) return;
    }
    if (await appearance.action(action, target)) return;

    if (
      appearance.active() &&
      !["print", "visual-up", "visual-down"].includes(action) &&
      !(await appearance.leave())
    )
      return;

    if (action === "page-design-options") {
      openDesignOptions(target);
      return;
    }
    if (action === "page-design-back") {
      closeDesignOptions(true);
      return;
    }
    if (document.querySelector(".design-options-active")) {
      closeDesignOptions(action === "page-back");
      if (action === "page-back") return;
    }

    const detailsForm = document.querySelector(
      ":is(.inline-household-details,.inline-event-details)[data-dirty=true]",
    );
    if (
      detailsForm &&
      action !== "save-settings" &&
      !target.closest(".inline-household-details,.inline-event-details")
    ) {
      if (!confirm(String(C("Discard unsaved details changes?")))) return;
      detailsForm.dataset.dirty = "false";
    }
    if (action === "event-role-preview-open") {
      await extraPages.rolePreviewAction(action, target);
      return;
    }
    if (
      [
        "home",
        "family-workspace",
        "addresses",
        "open-event",
        "admin-home",
        "admin-approvals",
        "admin-hosts",
      ].includes(action)
    )
      state.settingsOpen = false;
    const guestForm = document.querySelector("form[data-form=guest]");
    if (guestForm && !target.closest("form[data-form=guest]")) {
      if (action === "edit-guest" && key === state.editingGuest?.id) {
        guestForm.querySelector("input")?.focus();
        return;
      }
      if (!confirm(String(C("Discard unsaved guest changes?")))) return;
      state.editingGuest = null;
    }
    if (action === "page-back" && guestForm) {
      render();
      return;
    }
    if (
      action === "page-back" &&
      state.view === "contacts" &&
      state.familyMemberEditing
    ) {
      state.familyMemberEditing = null;
      state.familyMemberDraft = null;
      render();
      return;
    }
    if (action === "guest-cancel") {
      state.editingGuest = null;
      render();
      return;
    }
    if (action === "page-back") {
      if (state.preview || state.example) return;
      await previousPage();
      return;
    }
    if (action === "settings") {
      if (document.querySelector("#editor[open]")) closeModal();
      if (!state.settingsOpen || !state.settingsReturn) {
        state.settingsEvent = visibleAppearanceEvent()?.id || null;
        state.copyAppearanceOpen = false;
        state.settingsSection = "";
        state.familyMemberEditing = null;
        state.familyMemberDraft = null;
        state.settingsReturn = structuredClone({
          view: state.view,
          event: state.event,
          adminMode: !!state.adminMode,
          family: family.navigation(),
          trail: pageTrail,
          page: currentPage,
          scroll: scrollY,
          actionEvent: state.actionEvent?.id || null,
        });
      }
      state.adminMode = false;
      resetContactInvites();
      state.settingsOpen = true;
      if (["host", "family"].includes(state.session.role)) {
        if (
          !state.hostOnly &&
          !state.settingsEvent &&
          canManageHouseholdMembers() &&
          !(await loadHouseholdFamily())
        )
          return;
        await family.action("family-settings", target);
      } else {
        state.event = null;
        state.view = "settings";
        render();
      }
      return;
    }
    if (
      [
        "admin-approvals",
        "admin-hosts",
        "global-defaults",
        "admin-templates",
      ].includes(action) &&
      state.session.role === "host"
    ) {
      if (!state.session.platformAdmin) return;
      // Home and event navigation do not need the expensive platform directory.
      // Fetch it only when an administrator actually opens a tool.
      if (!state.data?.hosts) {
        const admin = await api(
          state.hostOnly ? "/api/admin?view=home" : "/api/admin",
        );
        Object.assign(state.data, {
          approvals: admin.approvals,
          hosts: admin.hosts,
          deletions: admin.deletions,
        });
      }
      state.adminMode = true;
    }
    if (
      [
        "home",
        "settings",
        "addresses",
        "family-workspace",
        "household",
        "open-event",
        "edit-event",
      ].includes(action)
    )
      state.adminMode = false;
    if (action === "admin-templates") {
      await tools.action("cards", target);
      return;
    }
    if (
      [
        "administrator-inheritance-schedule",
        "administrator-inheritance-cancel",
        "administrator-inheritance-accept",
      ].includes(action)
    ) {
      const accepting = action === "administrator-inheritance-accept";
      const scheduling = action === "administrator-inheritance-schedule";
      const handoff = state.session.administratorInheritance?.find((item) =>
        accepting ? item.id === key && item.canAccept : item.successor,
      );
      if (!scheduling && !handoff) return;
      state.inheritanceOperation = { action, handoff };
      let fields = "";
      if (scheduling) {
        const hosts = (await api("/api/admin?view=home")).hosts.filter(
          (host) => !host.platformAdmin,
        );
        if (
          state.session.role === "host" &&
          !Object.hasOwn(state.data, "addresses")
        )
          await ensureWorkspace();
        if (state.view !== "admin-hosts") return;
        fields = ui`<p>${C("Your successor can accept immediately. As predecessor, you keep administrator access and can revoke their privileges through your expiration date.")}</p>${select(H("Contact household"), "contact", [["", C("Choose a registered host directly")], ...(state.data.addresses || []).map((address) => [address.id, address.label])], handoff?.contact || "")}${select(H("Registered successor"), "successor", [["", C("Choose a registered host")], ...hosts.map((host) => [host.id, [host.householdName, host.email].filter(Boolean).join(" · ")])], "", "required")}${field(H("Confirm successor email"), "confirmEmail", "", "email", "required")}${field(H("Predecessor expiration date"), "date", handoff?.date || "", "date", "required")}${field(H("Time zone"), "timeZone", handoff?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", "text", "required")}${state.session.role === "host" ? ui`${checkbox(C("I authorize permanent deletion of my household and its history after my expiration date, once my successor accepts. My family biography, address history, family names and relationships, and event titles, dates and locations will be preserved for my successor."), "confirmRetirement", { extra: "required" })}` : ui`<p>${C("Your administrator sign-in will be deleted after your expiration date once your successor accepts.")}</p>`}`;
      } else if (accepting) {
        fields = ui`<p>${C("Accept only when your predecessor can no longer manage Gather because of illness or death.")}</p><p>${C("After accepting, you can name your own successor when you are ready. Your predecessor keeps access and can revoke yours through their expiration date.")}</p>${checkbox(C("I confirm my predecessor can no longer manage Gather because of illness or death."), null, { extra: "required" })}`;
      }
      const title = scheduling
        ? "Schedule succession"
        : accepting
          ? "Accept as successor"
          : handoff?.accepted
            ? "Revoke successor access"
            : "Cancel succession";
      modal(
        C(title),
        fields +
          field(
            H("Current password"),
            "password",
            "",
            "password",
            'required autocomplete="current-password"',
          ),
        "administrator-inheritance",
        C(title),
      );
      return;
    }
    if (await familyHistory.action(action, key)) return;
    if (action === "family-biography-edit") {
      const biography = await api("/api/host/family-biography");
      if (!target.isConnected) return;
      modal(
        C("Family Biography"),
        ui`<input type="hidden" name="biographyVersion" value="${biography.version}">${informationEditor(biography.content, "Family biography", false, true)}${area(H("Earlier addresses and move-in dates"), "priorAddresses", (biography.priorAddresses || []).map(({ address, movedIn }) => (movedIn ? movedIn + " | " + address : address)).join("\n"), 'placeholder="2004-05-01 | 123 Main Street" maxlength="20000"')}<p class="small">${C("Enter one address per line. Add its move-in date before a vertical bar if known.")}</p>`,
        "host-biography",
        C("Save biography"),
      );
      return;
    }
    if (action === "grant-platform-access") {
      const host = (
        state.hostOnly ? hostAdmin.directory() : state.data.hosts
      ).find((h) => h.id === key);
      if (!host) return;
      state.promotingHost = host;
      modal(
        C("Make host administrator"),
        ui`<p>The host keeps their household, events and normal pages. Administrator tools appear in their Home page three-dot menu.</p>${field(H("Confirm host email"), "confirmEmail", "", "email", "required")}${field(H("Your administrator password"), "password", "", "password", "required")}`,
        "grant-platform-access",
      );
      return;
    }
    if (action === "admin-approvals" || action === "admin-hosts") {
      await ensureTools();
      if (state.hostOnly) await hostAdmin.open();
      if (!target.isConnected) return;
      closeModal();
      state.view = "admin-hosts";
      render();
      return;
    }
    if (action === "household-details") {
      if (state.hostOnly) await openAddressBookFamily();
      else householdDetails();
      return;
    }
    if (action === "address-book-family" && state.view === "contacts") {
      await openAddressBookFamily(key);
      return;
    }
    if (action === "settings-editor-cancel") {
      if (state.settingsOpen) await returnFromSettings();
      else selectSettingsSection("");
      return;
    }
    if (action === "event-settings-section" && inlineHostSettings()) {
      if (key === "household") {
        await openAddressBookFamily();
        return;
      }
      if (["food", "saved-dishes"].includes(key) && !(await ensureWorkspace()))
        return;
      selectSettingsSection(key);
      return;
    }
    if (action === "event-details") {
      eventEditor(selectedEvent());
      return;
    }
    if (["event-template", "event-table"].includes(action)) {
      if (state.preview || state.session.role !== "host") return;
      if (action === "event-template") await tools.invitation();
      else eventEditor(selectedEvent(), "table");
      return;
    }
    if (
      guestAddresses.action(action, target) ||
      familyAddresses.action(action, target)
    )
      return;
    if (action.startsWith("event-action-")) {
      state.actionEvent = state.data.events.find((e) => e.id === key);
      if (!state.actionEvent) return;
      const kind = action.slice(13);
      if (kind === "dashboard") await dashboard();
      else if (kind === "invitation") await tools.invitation();
      else await tools.action(kind, target);
      return;
    }
    if (action === "contacts-anylist-sync") {
      if (
        state.session.role !== "host" ||
        !state.data.integrations?.anylist ||
        state.editingGuest ||
        contactInviteMode
      )
        return;
      modal(
        C("AnyList sync"),
        ui`<p>Pull updates from Address Book, or combine changes in both places. Gather keeps priority when both changed the same field. Existing contacts are never deleted by sync.</p><div class="stack">${button("contacts-anylist-pull", H("Pull from AnyList"))}${button("contacts-anylist-push", H("Update AnyList"))}${button("contacts-anylist-both", H("Sync both"))}</div>`,
      );
      return;
    }
    if (
      [
        "contacts-anylist-pull",
        "contacts-anylist-push",
        "contacts-anylist-both",
        "contacts-anylist-recipes",
        "contacts-anylist-status",
      ].includes(action)
    ) {
      if (
        state.preview ||
        state.session.role !== "host" ||
        !state.data.integrations?.anylist
      )
        return;
      if (state.editingGuest || contactInviteMode) {
        notify(C("Finish editing or selecting contacts before syncing."));
        return;
      }
      if (action !== "contacts-anylist-status") closeModal();
      target.disabled = true;
      const syncHousehold = state.data.household.id;
      try {
        const result = await api("/api/host/integrations/anylist", {
          method: action === "contacts-anylist-status" ? "GET" : "POST",
          ...(action === "contacts-anylist-status"
            ? {}
            : { data: { mode: action.split("-").at(-1) } }),
        });
        if (
          state.session?.role !== "host" ||
          state.data?.household?.id !== syncHousehold
        )
          return;
        state.data.integrations.anylistStatus = result;
        if (
          (state.view === "contacts" ||
            (state.settingsSection === "saved-dishes" &&
              !document.querySelector(
                'form[data-form="saved-dish"][data-dirty="true"]',
              ))) &&
          !state.editingGuest &&
          !contactInviteMode
        ) {
          if (result.state === "complete") await load();
          else renderRefresh(true);
        }
        notify(
          result.state === "complete"
            ? C(
                result.mode === "recipes"
                  ? "AnyList recipes synced."
                  : "Contacts synced.",
              )
            : anyListStatusMessage(result),
        );
      } finally {
        target.disabled =
          state.data.integrations?.anylistStatus?.state === "running";
      }
      return;
    }
    if (action === "contact-invite" || action === "contact-uninvite") {
      const originEvent = contactInviteOriginEvent;
      resetContactInvites();
      contactInviteOriginEvent = originEvent;
      contactInviteMode = true;
      contactInviteSelection.add(key);
      contactUninvite = action === "contact-uninvite";
      contactInviteEventsOpen = true;
      if (
        originEvent &&
        state.data.events.some((event) => event.id === originEvent)
      )
        contactEventSelection.add(originEvent);
      render();
      if (contactEventSelection.size) openContactEventPicker();
      return;
    }
    if (
      action.startsWith("contacts-invite") ||
      [
        "contacts-uninvite",
        "contacts-select",
        "contacts-select-event",
        "contacts-toggle-invite",
      ].includes(action)
    ) {
      if (state.preview || state.session.role !== "host") {
        notify(C("This action is available only to the host."));
        return;
      }
      if (contactInviteSaving) return;
      if (action === "contacts-invited-by") {
        const event = state.data.events.find(
          ({ id }) => id === contactInviteOriginEvent,
        );
        const guests = [...contactSelectionTargets()];
        if (
          !event ||
          !guests.length ||
          guests.some((id) => !event.invited.includes(id))
        ) {
          notify(C("Select guests already invited to this event."));
          return;
        }
        const family = state.data.hostFamily || [];
        modal(
          C("Invited By"),
          ui`
          <p>${escape(event.title)} · ${guests.length} ${C("contacts selected")}</p>
          ${select(H("My Family"), "inviter", [["", C("Choose a family member")], ...family.map((member) => [member.id, fullName(member)]), ["unassigned", C("Unassigned")]], "")}
          <input type="hidden" name="event" value="${escape(event.id)}">
          <input type="hidden" name="version" value="${event.version}">
        `,
          "event-invited-by",
        );
        return;
      }
      if (action === "contacts-invite-cancel") {
        closeModal();
        resetContactInvites();
        render();
        return;
      }
      if (action === "contacts-select-event") {
        if (contactInviteEventsOpen) openContactEventPicker();
        return;
      }
      if (action === "contacts-select") {
        resetContactInvites();
        contactInviteMode = true;
        render();
        return;
      }
      if (action === "contacts-toggle-invite") {
        toggleContactInvite(key);
        return;
      }
      if (["contacts-invite", "contacts-uninvite"].includes(action)) {
        if (!contactSelectionTargets().size) return;
        contactUninvite = action === "contacts-uninvite";
        const invitationHousehold = state.data.household.id;
        contactInviteSaving = true;
        render();
        try {
          const refreshed = await api(
            state.hostOnly ? "/api/host?view=home" : "/api/host",
          );
          if (!adoptInvitationSnapshot(refreshed, invitationHousehold)) return;
          if (!contactSelectionTargets().size) return;
          contactInviteEventsOpen = true;
          contactEventSelection.clear();
          if (
            contactInviteOriginEvent &&
            refreshed.events.some(
              (event) => event.id === contactInviteOriginEvent,
            )
          )
            contactEventSelection.add(contactInviteOriginEvent);
        } catch (error) {
          contactInviteError = error.message;
        } finally {
          contactInviteSaving = false;
          render();
          if (contactEventSelection.size && contactInviteEventsOpen)
            openContactEventPicker();
        }
        return;
      }
      if (action === "contacts-invite-apply") {
        const events = state.data.events.filter((event) =>
          contactEventSelection.has(event.id),
        );
        if (!events.length || !contactSelectionTargets().size) return;
        const uninvite = contactUninvite;
        const plusOnes = [
          ...document.querySelectorAll(
            "#editor [data-invite-plus-one]:checked",
          ),
        ].map((input) => input.value);
        const invitationHousehold = state.data.household.id;
        if (
          uninvite &&
          !confirm(
            String(
              C(
                "Uninvite selected people from the selected events? Their RSVP entries and menu claims will be removed. Contacts and other events stay unchanged.",
              ),
            ),
          )
        )
          return;
        closeModal();
        contactInviteSaving = true;
        contactInviteError = "";
        render();
        try {
          const result = await api("/api/host/events/invitations", {
            method: "POST",
            data: {
              action: uninvite ? "uninvite" : "invite",
              ...(!uninvite ? { plusOnes } : {}),
              guestIds: [...contactSelectionTargets()].map(
                (id) =>
                  addressBookFamilyMembers().find((member) => member.id === id)
                    ?.rsvpID || id,
              ),
              events: events.map(({ id, version }) => ({ id, version })),
            },
          });
          if (
            state.session?.role !== "host" ||
            state.data?.household?.id !== invitationHousehold
          )
            return;
          resetContactInvites();
          contactInviteSaving = true;
          render();
          await load();
          notify(
            uninvite
              ? result.removed
                ? C("Guests uninvited. No messages were sent.")
                : C("Selected guests were not invited. No messages were sent.")
              : result.added
                ? C("Guests invited. No messages were sent.")
                : result.plusOnesAdded
                  ? C("Plus ones added. No messages were sent.")
                  : C(
                      "Selected guests are already invited. No messages were sent.",
                    ),
          );
        } catch (error) {
          if (
            state.session?.role !== "host" ||
            state.data?.household?.id !== invitationHousehold
          )
            return;
          contactInviteError = error.message;
          try {
            adoptInvitationSnapshot(
              await api(state.hostOnly ? "/api/host?view=home" : "/api/host"),
              invitationHousehold,
            );
          } catch {}
        } finally {
          contactInviteSaving = false;
          render();
          if (contactInviteError && contactInviteEventsOpen)
            openContactEventPicker();
        }
        return;
      }
    }

    if (action === "contacts-search") {
      contactSearchOpen = !contactSearchOpen;
      if (!contactSearchOpen) contactSearch = "";
      render();
      document.querySelector("[data-browse-search=contacts]")?.focus();
      return;
    }
    if (action === "contacts-sort-alpha" || action === "contacts-sort-manual") {
      const current = await api("/api/family/preferences");
      await api("/api/family/preferences", {
        method: "PUT",
        version: current.version || 0,
        data: {
          ...current,
          contactSort: action.endsWith("alpha") ? "alpha" : "manual",
        },
      });
      contactPreferences = await api("/api/family/preferences");
      render();
      return;
    }
    if (action === "contacts-up" || action === "contacts-down") {
      await moveContact(key, action.endsWith("up") ? -1 : 1);
      return;
    }

    if (
      state.preview &&
      !["exit-preview", "open-event", "home", "print", "close"].includes(action)
    ) {
      notify(C("Read-only preview: no guest data will be changed."));
      return;
    }
    if (action === "guest-code-claim") {
      modal(
        C("Link another invitation"),
        ui`<p>Confirm the address codes for both invitations using your own name. Only this guest-book relationship is linked; private host records stay separate.</p>${field(H("First name"), "first", "", "text", "required")}${field(H("Last name"), "last", "", "text", "required")}${field(H("Suffix, if applicable"), "suffix")}${field(H("New invitation code"), "inviteCode", "", "password", "required")}${field(H("Other invitation’s address code"), "permanentCode", "", "password", "required")}`,
        "guest-code-claim",
      );
      return;
    }
    if (action === "admin-household-identity") {
      const host = state.data.hosts.find((host) => host.id === key);
      state.renamingHost = host;
      modal(
        C("Household name / domain"),
        ui`${field(H("Household name"), "name", host.householdName || "", "text", 'required maxlength="100"')}${field(H("Household domain label"), "subdomain", host.subdomain || "", "text", 'maxlength="63"')}<p>Existing links stay valid. A changed domain activates only after the normal ownership and routing checks.</p>${field(H("Your current password"), "password", "", "password", 'required autocomplete="current-password"')}`,
        "admin-household-identity",
      );
      return;
    }
    if (action === "recover-owner") {
      state.recoveryHost = key;
      const host = state.data.hosts.find((h) => h.id === key);
      modal(
        C("Recover household owner sign-in"),
        ui`<p>This resets the current household owner’s password and revokes their sessions. No email is sent. Share the new password privately.</p><p>${escape(host.email)}</p>${field(H("Confirm registered host email"), "confirmEmail", "", "email", "required")}${field(H("Your platform administrator password"), "adminPassword", "", "password", "required")}${field(H("New owner password"), "password", "", "password", 'required minlength="12"')}${field(H("Confirm new password"), "confirmPassword", "", "password", "required")}`,
        "recover-owner",
      );
      return;
    }
    if (action === "family-login") {
      state.view = "family-login";
      render();
      return;
    }
    if (action === "family-workspace") resetContactInvites();
    if (await family.action(action, target)) return;
    if (action === "guest-link-requests") {
      const requests = await api("/api/guest/link-requests");
      modal(
        C("Confirm shared guest links"),
        ui`<p>Approve only your own guest-book relationships. This lets your invite code show invitations from that household; it does not share private contact records.</p>${requests.map((r) => ui`<p>${escape(r.name)} · ${escape(r.household)}</p>${button("guest-link-approve", H("Approve shared identity"), `data-id="${r.id}"`)}${button("guest-link-reject", H("Not the same person"), `data-id="${r.id}"`)}`).join("") || "<p>No pending shared links.</p>"}`,
      );
      return;
    }
    if (action === "guest-link-approve" || action === "guest-link-reject") {
      await api("/api/guest/link-requests", {
        method: "POST",
        data: { id: key, approve: action === "guest-link-approve" },
      });
      await saved("Guest link reviewed.");
      return;
    }
    if (state.hostOnly && (await weddingImport.action(action, target))) return;
    if (await extraPages.action(action, target)) return;
    if (state.hostOnly && (await recipients.action(action, target))) return;
    if (state.hostOnly && (await hostAdmin.action(action, target))) return;
    if (state.hostOnly && (await hostAuth.action(action, target))) return;
    if (await rsvpCards.action(action, target)) return;
    if (await passwordless.action(action, target)) return;
    if (await personal.action(action, target)) return;
    if (await tools.action(action, target)) return;
    if (action === "close") {
      closeModal();
      return;
    }
    if (action === "reload") {
      await load();
      return;
    }
    if (["host-login", "register", "guest-login"].includes(action)) {
      state.view =
        action === "host-login"
          ? "login"
          : action === "guest-login"
            ? "home"
            : "register";
      render();
      return;
    }
    if (action === "home") {
      resetContactInvites();
      closeModal();
      state.event = null;
      state.settingsOpen = false;
      state.editingGuest = null;
      family.reset({ preserveData: state.hostOnly });
      state.view = "home";
      render();
      return;
    }
    if (action === "recipient-sign-out") {
      const { reference, grant } = state.visitor || {};
      if (!grant) return;
      await api(`/api/public/events/${reference}/access`, {
        method: "DELETE",
        data: { grant },
      });
      ++loadGeneration;
      const { publicEvent } = state.visitor;
      state.visitor = { reference, publicEvent };
      state.data.events = [publicEvent];
      state.editingResponse = null;
      state.rsvpMarkup = "";
      state.view = "home";
      render();
      return;
    }
    if (action === "logout") {
      resetContactInvites();
      state.editingGuest = null;
      state.settingsOpen = false;
      family.reset();
      await api("/api/logout", { method: "POST", data: {} });
      closeModal();
      state.event = null;
      state.view = "home";
      ++loadGeneration;
      Object.assign(state, {
        session: { role: null },
        data: null,
        templates: [],
        publicHousehold: state.entryHousehold,
        familyData: null,
        hostAccount: null,
        adminMode: false,
      });
      if (state.hostOnly)
        hostAuth.metadata(state.session, state.publicHousehold);
      if (!state.hostOnly) {
        if (location.pathname !== "/") {
          await load();
          return;
        }
        if (
          await passwordless.routeSignIn(state.session, state.publicHousehold)
        )
          return;
      }
      render();
      return;
    }
    if (action === "open-event") {
      resetContactInvites();
      state.actionEvent = null;
      state.view = "home";
      state.event = key;
      render();
      window.scrollTo(0, 0);
      return;
    }
    if (action === "event-template-save") {
      const event = selectedEvent();
      if (!event || event.invitingHousehold) return;
      modal(
        C("Save as Event Template"),
        ui`${field(H("Template name"), "templateName", event.title, "text", 'required maxlength="160"')}<input type="hidden" name="templateEvent" value="${escape(event.id)}"><input type="hidden" name="templateEventVersion" value="${escape(event.version)}">`,
        "save-event-template",
        C("Save template"),
      );
      return;
    }
    if (action === "event-template-apply") {
      const form = target.closest('form[data-form="event"]');
      const key = form.elements.eventTemplateSource.value;
      if (!key) {
        form.elements.eventTemplateSource.focus();
        return;
      }
      const { details } = await api(
        "/api/host/event-templates/" + encodeURIComponent(key),
      );
      if (form.isConnected)
        eventEditor(null, "title", {
          ...details,
          invited: [],
          date: "",
          deadline: "",
        });
      return;
    }
    if (action === "new-event") {
      eventEditor();
      return;
    }
    if (action.startsWith("event-layout-")) {
      if (
        state.session.role !== "host" ||
        state.preview ||
        state.eventLayoutSaving
      )
        return;
      const event = settingsAppearanceEvent();
      if ((!state.settingsOpen && !hasEmbeddedHostSettings()) || !event) return;
      if (action === "event-layout-open") {
        if (!state.eventLayoutDraft) {
          const fresh = await api(
            state.hostOnly ? "/api/host?view=home" : "/api/host",
          );
          const current = fresh.events.find((e) => e.id === event.id);
          if (!current) throw new Error(C("The event is no longer available."));
          state.data = { ...state.data, ...fresh };
          state.eventLayoutError = "";
          const fromSettings =
            state.settingsOpen && !hasEmbeddedHostSettings()
              ? state.view
              : null;
          state.eventLayoutDraft = {
            fromSettings,
            event: current.id,
            record: structuredClone(current),
            informationLayout: current.informationLayout || "default",
            dirty: false,
          };
          if (fromSettings) {
            state.view = "home";
            state.event = current.id;
          }
        }
      } else if (action === "event-layout-select" && state.eventLayoutDraft) {
        if (!["default", "invitation"].includes(key)) return;
        state.eventLayoutDraft.informationLayout = key;
        state.eventLayoutDraft.dirty = true;
      } else if (
        action === "event-layout-cancel" ||
        action === "event-layout-back"
      ) {
        if (
          action === "event-layout-back" &&
          state.eventLayoutDraft?.dirty &&
          !confirm(String(C("Discard unsaved layout changes?")))
        )
          return;
        if (state.eventLayoutDraft?.fromSettings)
          state.view = state.eventLayoutDraft.fromSettings;
        state.eventLayoutDraft = null;
      } else if (action === "event-layout-save" && state.eventLayoutDraft) {
        const draft = state.eventLayoutDraft,
          record = draft.record;
        state.eventLayoutSaving = true;
        state.eventLayoutError = "";
        render();
        try {
          await api("/api/host/events/" + record.id, {
            method: "PUT",
            version: record.version,
            data: {
              ...Object.fromEntries(
                Object.entries(record).filter(([key]) => key !== "ui"),
              ),
              informationLayout: draft.informationLayout,
            },
          });
          state.eventLayoutDraft = null;
          if (draft.fromSettings) state.view = draft.fromSettings;
          await load();
          notify(C("Layout saved."));
        } catch (error) {
          state.eventLayoutError = error.message;
        } finally {
          state.eventLayoutSaving = false;
        }
      }
      render();
      return;
    }
    if (["page-copy-mode", "page-copy-apply"].includes(action)) {
      if (
        state.session.role !== "host" ||
        (!state.settingsOpen && !hasEmbeddedHostSettings())
      )
        return;
      const event = settingsAppearanceEvent();
      if (action === "page-copy-mode") {
        state.copyAppearanceOpen = !state.copyAppearanceOpen;
        render();
        document.querySelector('[name="appearanceCopySource"]')?.focus();
        return;
      }
      const sourceID = target
        .closest(".copy-appearance-settings")
        .querySelector('[name="appearanceCopySource"]').value;
      const source = appearanceCopySources(event).find(
        (item) => item.id === sourceID,
      );
      if (!source) return;
      state.copyAppearanceOpen = false;
      if (state.settingsOpen) await returnFromSettings();
      await startAppearance(
        event ? "event" : "household",
        undefined,
        source.design,
      );
      return;
    }
    if (
      [
        "page-light-mode",
        "page-dark-mode",
        "page-custom-mode",
        "page-default-mode",
      ].includes(action)
    ) {
      if (
        state.session.role !== "host" ||
        (!state.settingsOpen && !hasEmbeddedHostSettings())
      )
        return;
      if (appearanceModeSaving) return;
      const event = settingsAppearanceEvent();
      if (!hasEmbeddedHostSettings() && state.settingsEvent && !event)
        throw new Error("The event is no longer available.");
      const scope = event ? "event" : "household";
      if (action === "page-custom-mode") {
        if (state.settingsOpen) await returnFromSettings();
        await startAppearance(scope);
        return;
      }
      appearanceModeSaving = true;
      const controls = document.querySelectorAll(
        "[data-design-settings] button:enabled",
      );
      controls.forEach((button) => (button.disabled = true));
      try {
        if (action === "page-default-mode") {
          if (!event) return;
          await persistPageAppearance("event", event, {}, "inherit");
        } else {
          if (event) return;
          const mode = action === "page-dark-mode" ? "dark" : "light";
          await persistPageAppearance(
            "household",
            state.data.household,
            appearancePreset(mode, state.data.defaults),
            mode,
          );
        }
        await load();
        if (state.settingsOpen) await returnFromSettings();
        else scrollToSettings();
      } finally {
        appearanceModeSaving = false;
        controls.forEach((button) => (button.disabled = false));
      }
      return;
    }
    if (action === "edit-event") {
      await startAppearance("event");
      return;
    }
    if (action === "household") {
      await startAppearance("household");
      return;
    }
    if (action === "guest-find-matches") {
      await findGuestMatches(
        document.querySelector("form[data-form=guest]"),
        true,
      );
      return;
    }
    if (action === "guest-use-existing" || action === "guest-create-separate") {
      const form = document.querySelector("form[data-form=guest]");
      form.dataset.matchTicket = action === "guest-use-existing" ? key : "";
      form.dataset.matchReviewed = "true";
      form.dataset.matchFingerprint = JSON.stringify(guestMatchInput(form));
      notify(
        C(
          action === "guest-use-existing"
            ? state.hostOnly
              ? "Save to link this contact."
              : "Save the guest to request their approval."
            : "This guest will keep a separate identity.",
        ),
      );
      return;
    }
    if (action === "guest-unlink") {
      const g = state.data.guests.find((g) => g.id === key);
      if (
        !confirm(
          "Restore this entry’s previous guest identity? Its address code stays the same. Affected sessions will be revoked. Other hosts keep their records and codes.",
        )
      )
        return;
      await api(`/api/host/guests/${key}/unlink`, {
        method: "POST",
        version: g.version,
        data: { confirm: memberName(g, state.hostOnly, "") },
      });
      await saved(
        "Guest link corrected. This address’s invite code is unchanged.",
      );
      return;
    }
    if (action === "guests") {
      guestList();
      return;
    }
    if (action === "add-guest") {
      guestEditor();
      return;
    }
    if (action === "edit-guest") {
      state.familyMemberEditing = null;
      state.familyMemberDraft = null;
      const contact = contactByID(key);
      if (contact) guestEditor(contact);
      return;
    }
    if (action === "addresses") {
      addresses();
      return;
    }

    if (action === "add-registry") {
      $("#registry-rows").insertAdjacentHTML("beforeend", registryRow());
      return;
    }
    if (action === "remove-registry") {
      target.closest(".registry-row").remove();
      return;
    }
    if (action === "registry-up") {
      const row = target.closest(".registry-row");
      if (row.previousElementSibling) row.previousElementSibling.before(row);
      return;
    }
    if (action === "registry-down") {
      const row = target.closest(".registry-row");
      if (row.nextElementSibling) row.nextElementSibling.after(row);
      return;
    }
    if (action === "add-menu") {
      $("#menu-rows").insertAdjacentHTML("beforeend", menuRow());
      return;
    }
    if (action === "add-past-dish") {
      const form = target.closest("form");
      const picker = form.elements.pastDish;
      const dish = new Map(dishesFromMenus()).get(picker.value);
      if (!dish) {
        picker.focus();
        return;
      }
      const rows = form.querySelector("#menu-rows");
      rows.insertAdjacentHTML(
        "beforeend",
        menuRow({
          name: dish.name,
          kind: dish.kind,
          ingredients: dish.ingredients,
        }),
      );
      updateDishPreferences(form, rows.lastElementChild);
      picker.value = "";
      rows.lastElementChild.querySelector('[name="menuName"]').focus();
      return;
    }
    if (action === "remove-menu") {
      target.closest(".menu-row").remove();
      return;
    }
    if (action.startsWith("table-template-")) {
      if (state.session.role !== "host" || state.preview) return;
      const form = document.querySelector("form[data-form=event]"),
        select = form.elements.tableTemplate;
      const source = (state.data.tableTemplates || []).find(
        (t) => t.id === select.value,
      );
      if (action === "table-template-save") {
        if (!form.elements.tableTemplateName.reportValidity()) return;
        if (!form.elements.tableTemplateName.value.trim()) {
          form.elements.tableTemplateName.focus();
          throw new Error(C("Enter a table template name."));
        }
        if (!form.querySelector("[data-template-save-confirm]")) {
          form.insertAdjacentHTML(
            "beforeend",
            ui`<div data-template-save-confirm>${editorActions("Save Table Template", "table-template-cancel", "table-template-confirm")}</div>`,
          );
          form
            .querySelector('[data-action="table-template-confirm"]')
            .focus({ preventScroll: true });
        }
        return;
      }
      if (action === "table-template-cancel") {
        form.querySelector("[data-template-save-confirm]")?.remove();
        form
          .querySelector('[data-action="table-template-save"]')
          ?.focus({ preventScroll: true });
        return;
      }
      if (action === "table-template-apply") {
        if (!source) throw new Error(C("Choose a table template first."));
        form
          .querySelector("#menu-rows")
          .insertAdjacentHTML(
            "beforeend",
            source.menu
              .map((item) => menuRow({ ...item, id: crypto.randomUUID() }))
              .join(""),
          );
        return;
      }
      if (action === "table-template-delete") {
        if (!source) throw new Error(C("Choose a table template first."));
        if (
          !confirm(
            String(
              C(
                "Delete this table template? Existing events keep their menus.",
              ),
            ),
          )
        )
          return;
        await api("/api/host/table-templates/" + source.id, {
          method: "DELETE",
          version: source.version,
          data: {},
        });
      } else {
        const saved = await api(
          "/api/host/table-templates" + (source ? "/" + source.id : ""),
          {
            method: source ? "PUT" : "POST",
            version: source?.version,
            data: {
              name: form.elements.tableTemplateName.value,
              menu: readMenuRows(form),
            },
          },
        );
        form.dataset.savedTableTemplate = saved.id;
        form.querySelector("[data-template-save-confirm]")?.remove();
      }
      state.data.tableTemplates = await api("/api/host/table-templates");
      select.innerHTML =
        `<option value="">${escape(C("New table template"))}</option>` +
        state.data.tableTemplates
          .map((t) => `<option value="${t.id}">${escape(t.name)}</option>`)
          .join("");
      select.value = form.dataset.savedTableTemplate || "";
      if (!select.value) form.elements.tableTemplateName.value = "";
      notify(
        C(
          action === "table-template-delete"
            ? "Table template deleted."
            : "Table template saved.",
        ),
      );
      return;
    }
    if (action === "copy-menu") {
      const source = state.data.events.find(
        (e) => e.id === $("[name=copyMenu]").value,
      );
      if (!source) throw new Error("Choose a previous event first.");
      $("#menu-rows").insertAdjacentHTML(
        "beforeend",
        source.menu
          .map((item) => menuRow({ ...item, id: crypto.randomUUID() }))
          .join(""),
      );
      return;
    }
    if (action === "address-notes") {
      const a = (
        state.view === "host-rsvp-list"
          ? state.hostRSVPList.data.addresses
          : state.data.addresses
      ).find((a) => a.id === target.dataset.id);
      if (!a) throw new Error("Address not found.");
      state.editingAddressNotes = structuredClone(a);
      modal(
        C("Private household notes"),
        area(
          H("Only you can see these notes"),
          "notes",
          a.notes || "",
          'maxlength="20000"',
        ),
        "address-notes",
        "Save",
      );
      return;
    }
    if (action === "rsvp-cancel") {
      state.rsvpMarkup = "";
      state.manualRSVP = null;
      await previousPage();
      return;
    }
    if (action === "host-family-rsvp") {
      const projection = await api(
        `/api/host/events/${selectedEvent().id}/family-rsvp`,
      );
      const members = projection.members.filter((member) => member.id === key);
      if (members.length) rsvp({ ...projection, members }, true);
      return;
    }
    if (action === "manual-rsvp") {
      state.manualRSVPGuest = target.dataset.id;
      const projection = await api(
        `/api/host/events/${selectedEvent().id}/rsvp/${state.manualRSVPGuest}`,
      );
      rsvp(
        {
          ...projection,
          householdID: state.data.guests?.find((guest) => guest.id === key)
            ?.inviteCode,
        },
        true,
      );
      return;
    }
    if (action === "save-settings") {
      document
        .querySelector(".inline-event-details,.inline-household-details")
        ?.requestSubmit();
      return;
    }
    if (action === "event-invite-apply" || action === "event-invite-cancel") {
      restoreEventInviteDraft(action === "event-invite-apply");
      return;
    }
    if (action === "invite-guests") {
      const form = target.closest('form[data-form="event"]');
      if (form) {
        state.eventInviteDraft = {
          form,
          record: form.classList.contains("inline-event-details")
            ? settingsAppearanceEvent()
            : state.editingEvent,
          context: {
            view: state.view,
            event: state.event,
            settingsOpen: state.settingsOpen,
            settingsEvent: state.settingsEvent,
            settingsReturn: state.settingsReturn,
          },
        };
        contactInviteSelection.clear();
        for (const key of new FormData(form).getAll("invited"))
          contactInviteSelection.add(key);
        form.remove();
        document.querySelector("#editor").close();
        state.settingsOpen = false;
      } else {
        const originEvent = selectedEvent();
        if (target.closest("#editor")) closeModal();
        resetContactInvites();
        if (originEvent && !originEvent.invitingHousehold)
          contactInviteOriginEvent = originEvent.id;
      }
      contactInviteMode = true;
      contactInviteEventsOpen = false;
      guestList();
      return;
    }
    if (action === "recipient-family" && state.session.role === "visitor") {
      const { reference, grant } = state.visitor;
      if (!grant || !selectedEvent()?.recipientVerified) return;
      const { family } = await api(`/api/public/events/${reference}/family`, {
        method: "POST",
        data: { grant },
      });
      if (state.visitor?.grant !== grant || !target.isConnected) return;
      state.visitor.family = family;
      state.visitor.rsvpAfterReview = false;
      showRecipientFamilyReview();
      return;
    }
    if (
      action === "recipient-family-edit" &&
      state.view === "recipient-family-review"
    ) {
      state.view = "recipient-family";
      render();
      window.scrollTo(0, 0);
      return;
    }
    if (
      action === "recipient-family-add" &&
      state.view === "recipient-family"
    ) {
      const rows = document.querySelector("[data-recipient-family-members]");
      rows.insertAdjacentHTML("beforeend", recipientFamilyMember());
      rows.lastElementChild.querySelector('[name="memberFirst"]').focus();
      return;
    }
    if (
      action === "recipient-family-cancel" &&
      state.view === "recipient-family"
    ) {
      showRecipientFamilyReview();
      return;
    }
    if (
      action === "recipient-family-continue" &&
      state.view === "recipient-family-review"
    ) {
      if (state.visitor.rsvpAfterReview) {
        const event = selectedEvent();
        state.visitor.rsvpDraft ??= {
          attendance: {
            ...(event.partyAttendance || event.response.attendance),
          },
          claims: { ...event.response.claims },
          choices: { ...(event.partyChoices || event.response.choices) },
          customItems: (event.response.customItems || [])
            .map((item) => item.name)
            .join("\n"),
        };
        showRecipientRSVPStep(0);
      } else {
        delete state.visitor.family;
        state.view = "home";
        render();
        window.scrollTo(0, 0);
      }
      return;
    }
    if (action === "recipient-rsvp-back" || action === "recipient-rsvp-next") {
      const step = recipientRSVPSteps.indexOf(state.view);
      if (action === "recipient-rsvp-back" && step === 0)
        showRecipientFamilyReview();
      else
        showRecipientRSVPStep(
          step + (action === "recipient-rsvp-next" ? 1 : -1),
        );
      return;
    }
    if (action === "recipient-rsvp-cancel") {
      delete state.visitor.rsvpDraft;
      delete state.visitor.family;
      state.view = "home";
      render();
      window.scrollTo(0, 0);
      return;
    }
    if (action === "recipient-pages-access" || action === "rsvp") {
      if (state.session.role === "visitor") {
        if (state.hostOnly) state.visitor.rsvpAfterReview = action === "rsvp";
        state.view = "recipient-access";
        render();
        window.scrollTo(0, 0);
        return;
      }
      if (
        state.session.role === "host" &&
        !selectedEvent()?.invitingHousehold
      ) {
        await dashboard();
        return;
      }
      rsvp();
      return;
    }
    if (action === "dashboard" || action === "refresh-dashboard") {
      await dashboard();
      return;
    }
    if (state.hostOnly && action === "share-event-select") {
      await share(state.data.events.find((e) => e.id === key));
      return;
    }
    if (action === "share-details") {
      await share();
      return;
    }
    if (action === "send-evite") {
      const event = state.data.events.find(({ id }) => id === key);
      if (
        event &&
        state.shareURL &&
        state.eviteRecipients?.event === event.id &&
        state.session.role === "host" &&
        !state.preview
      )
        openEvite(event);
      return;
    }
    if (action === "copy-evite-text") {
      const row = target.closest("[data-evite-text]");
      const dialog = row?.closest("#editor[open]");
      if (!dialog || state.session.role !== "host" || state.preview) return;
      const text = row.dataset.eviteText;
      if (await copyText(text, dialog)) notify(C("Evite text copied."));
      else if (row.isConnected && dialog.open) {
        const input =
          row.querySelector("textarea") || document.createElement("textarea");
        input.value = text;
        input.readOnly = true;
        input.setAttribute("aria-label", String(C("Evite text")));
        row.append(input);
        input.focus();
        input.select();
        notify(C("Copy the selected Evite text."));
      }
      return;
    }
    if (action === "copy-link") {
      await copyHouseholdLink();
      return;
    }
    if (action === "native-share") {
      if (navigator.share) {
        try {
          await navigator.share({
            title: state.data.household.name,
            url: householdShareUrl(),
          });
        } catch (error) {
          if (error.name !== "AbortError") throw error;
        }
      } else {
        await copyHouseholdLink();
      }
      return;
    }
    if (action === "invitation") {
      await tools.invitation();
      return;
    }
    if (action === "print") {
      window.print();
      return;
    }
    if (action === "revoke") {
      await api("/api/admin/approvals", {
        method: "DELETE",
        data: { email: target.dataset.email },
      });
      await load();
      return;
    }
    if (action.startsWith("delete-")) {
      const kind = action.slice(7),
        record =
          kind === "event"
            ? selectedEvent()
            : kind === "guest"
              ? contactByID(key)
              : state.data.addresses.find((r) => r.id === key);
      if (
        !confirm(
          `Remove this ${kind}${kind === "event" ? C(" and all its RSVPs") : ""}? This cannot be undone.`,
        )
      )
        return;
      await api(
        `/api/host/${kind === "event" ? "events" : kind === "guest" ? "guests" : "addresses"}/${record.id}`,
        { method: "DELETE", version: record.version, data: {} },
      );
      if (kind === "event") {
        state.event = null;
        state.settingsOpen = false;
        state.settingsReturn = null;
        state.settingsEvent = null;
        state.view = "home";
      }
      await saved("Removed.");
    }
  } catch (error) {
    const box =
      target.closest("form")?.querySelector(".form-error") ||
      $("#editor[open] .form-error");
    if (box) {
      box.textContent = error.message;
      box.scrollIntoView({ block: "nearest" });
    } else notify(error.message);
  } finally {
    pendingActions--;
    delete target.dataset.actionPending;
    target.removeAttribute("aria-busy");
  }
}
document.addEventListener("change", (event) => {
  if (
    !event.target.matches(
      'form[data-form="recipient-family"] [name="memberType"]',
    )
  )
    return;
  event.target
    .closest("fieldset")
    .querySelector("[data-recipient-adult-fields]").hidden =
    event.target.value === "child";
});
document.addEventListener("change", (event) => {
  const input = event.target;
  if (!input.matches("[data-rsvp-choice]")) return;
  for (const checkbox of input
    .closest('[role="group"]')
    .querySelectorAll("[data-rsvp-choice]"))
    if (checkbox !== input) checkbox.checked = false;
  state.visitor.rsvpDraft.attendance[input.dataset.rsvpChoice] = input.checked
    ? input.value
    : "";
});
document.addEventListener("input", (event) => {
  const input = event.target;
  const draft = state.visitor?.rsvpDraft;
  if (!draft || !input.closest("#recipient-rsvp form")) return;
  if (input.name.startsWith("claim:"))
    draft.claims[input.name.slice(6)] = input.value;
  else if (input.name.startsWith("choice:"))
    draft.choices[input.name.slice(7)] = input.value;
  else if (input.name === "customItems") draft.customItems = input.value;
});
document.addEventListener("change", (event) => {
  const input = event.target;
  if (input.name === "menuPurpose")
    input.closest(".menu-row").querySelector("[name=menuQuantity]").disabled =
      input.value === "choice";
});
document.addEventListener("input", (event) => {
  if (!event.target.matches('input[name^="claim:"]')) return;
  const form = event.target.form;
  const customItems = form?.querySelector("[data-require-menu-selection]");
  if (!customItems) return;
  const locked = ![...form.querySelectorAll('input[name^="claim:"]')].some(
    (field) => field.validity.valid && Number(field.value) > 0,
  );
  customItems.readOnly = locked;
  form.querySelector("[data-custom-menu-hint]").hidden = !locked;
});
document.addEventListener("input", (event) => {
  const form = event.target.closest(
    '#recipient-rsvp form, form[data-form="saved-dish"]',
  );
  if (form) form.dataset.dirty = "true";
});
function updateContactSearch(event) {
  const input = event.target;
  if (
    !input.matches("[data-browse-search=contacts]") ||
    event.isComposing ||
    contactSearch === input.value
  )
    return;
  const { value, selectionStart, selectionEnd, selectionDirection } = input;
  contactSearch = value;
  render();
  const search = document.querySelector("[data-browse-search=contacts]");
  search?.focus({ preventScroll: true });
  if (search && selectionStart !== null && selectionEnd !== null)
    search.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
}
document.addEventListener("input", updateContactSearch);
document.addEventListener("compositionend", updateContactSearch);
document.addEventListener("change", (event) => {
  if (event.target.matches("[name=tableTemplate]")) {
    const source = (state.data.tableTemplates || []).find(
      (t) => t.id === event.target.value,
    );
    event.target.form.elements.tableTemplateName.value = source?.name || "";
  }
});
document.addEventListener("change", (event) => {
  if (event.target.matches("[data-contact-event]")) {
    if (contactInviteSaving) return;
    const key = event.target.dataset.contactEvent;
    if (event.target.checked) contactEventSelection.add(key);
    else contactEventSelection.delete(key);
    const confirm = document.querySelector(
      '[data-action="contacts-invite-apply"]',
    );
    if (confirm)
      confirm.disabled =
        !contactEventSelection.size || !contactInviteSelection.size;
  }
  if (
    event.target.matches("[data-contact-household]") &&
    !contactInviteSaving
  ) {
    const key = event.target.dataset.contactHousehold;
    updateContactSelection(
      addressBookContacts().filter((guest) => guest.address === key),
      event.target.checked,
    );
    document
      .querySelector(`[data-contact-household="${CSS.escape(key)}"]`)
      ?.focus({ preventScroll: true });
  }
  if (event.target.matches("[data-contact-family]") && !contactInviteSaving) {
    updateContactSelection(addressBookFamilyMembers(), event.target.checked);
    document
      .querySelector("[data-contact-family]")
      ?.focus({ preventScroll: true });
  }
  if (event.target.matches("[data-contact-invite]"))
    toggleContactInvite(
      event.target.dataset.contactInvite,
      event.target.checked,
    );
});
const contactDragID = (node) =>
  node.closest("[data-contact-row]")?.dataset.contactRow;
bindListReorder({
  start: (event) => contactDragID(event.target),
  target: contactDragID,
  move: (id, destination) => moveContact(id, 0, destination),
  onError: notify,
});
const guestAddresses = addressPicker({
  state,
  field,
  area,
  button,
  escape,
  onChange: queueGuestMatches,
});
guestAddresses.bind();
const familyAddresses = addressPicker({
  state,
  field,
  button,
  escape,
  formSelector: 'form[data-form="personal-family"][data-edit-scope="person"]',
  listAddresses: () => {
    const profile = state.data.personal.profile;
    return [
      {
        ...profile.physical,
        id: "physical",
        label: C("Family physical address"),
        readOnly: true,
      },
      {
        ...(profile.mailingSame ? profile.physical : profile.mailing),
        id: "mailing",
        label: C("Family mailing address"),
        readOnly: true,
      },
      ...state.data.addresses,
    ];
  },
  onChange: (form) => {
    form.dataset.dirty = "true";
  },
  clearLabel: "Use family physical address",
});
familyAddresses.bind();
document.addEventListener("change", (event) => {
  const form = event.target.closest('form[data-form="register"]');
  if (form && event.target.name === "logoChoice") {
    const upload = form.elements.logoChoice.value === "upload";
    form.querySelector("[data-logo-upload]").hidden = !upload;
    form.elements.registrationLogo.required = upload;
  }
});
document.addEventListener("input", (event) => {
  const form = event.target.closest(
    ".inline-household-details,.inline-event-details",
  );
  if (form) form.dataset.dirty = "true";
});
document.addEventListener("input", (event) => {
  guestAddresses.input(event);
  familyAddresses.input(event);
});
let chromeObserver, observedTop, observedFooter;
function fitEventSummary() {
  const items = [
    ...document.querySelectorAll(".top-shell .event-summary .totals > div"),
  ];
  if (!items.length) return;
  for (const item of items) item.style.removeProperty("font-size");
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return;
  let ratio = 1;
  const base = parseFloat(getComputedStyle(items[0]).fontSize);
  for (const item of items) {
    const available = item.getBoundingClientRect().width - 1;
    for (const label of item.children) {
      context.font = getComputedStyle(label).font;
      const width = context.measureText(label.textContent.trim()).width;
      if (width) ratio = Math.min(ratio, Math.max(0, available) / width);
    }
  }
  for (const item of items) item.style.fontSize = `${base * ratio}px`;
}
function measureChrome() {
  fitEventSummary();
  document.body.classList.toggle(
    "editing-active",
    appearance.active() ||
      !!document.querySelector(
        "#editor[open] form, form[data-form=guest], form[data-form=rsvp], .card-editor-page, .inline-household-details, .inline-event-details",
      ),
  );
  const top = document.querySelector(".top-shell"),
    footer = document.querySelector(".toolbar");
  const primary = top?.querySelector(".top-primary");
  if (primary && !primary.closest('#app[data-page-chrome="family"]')) {
    const rect = primary.getBoundingClientRect();
    const left = Math.max(
      ...[
        ...primary.querySelectorAll(
          '.brand,[data-action="page-back"],[data-action="family-back"]',
        ),
      ].map((el) => el.getBoundingClientRect().right - rect.left),
      0,
    );
    const right =
      primary.querySelector(".browse-top-actions")?.getBoundingClientRect()
        .width || 0;
    primary.style.setProperty(
      "--heading-inset",
      Math.max(left, right) + 8 + "px",
    );
    const heading = primary.querySelector(".browse-heading"),
      title = heading?.querySelector("h1, .contacts-event-picker");
    primary.classList.toggle(
      "crowded-top",
      !!title && rect.width - (Math.max(left, right) + 8) * 2 < 100,
    );
    if (title) {
      title.style.fontSize = "";
      const style = getComputedStyle(title),
        canvas = document.createElement("canvas"),
        context = canvas.getContext("2d");
      if (context) {
        context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const width = context.measureText(title.textContent).width;
        if (width > heading.clientWidth)
          title.style.fontSize =
            Math.max(
              12,
              (parseFloat(style.fontSize) * heading.clientWidth) / width,
            ) + "px";
      }
      primary.style.setProperty(
        "--crowded-title-height",
        heading.scrollHeight + 8 + "px",
      );
      primary.style.minHeight = Math.max(64, heading.scrollHeight + 16) + "px";
    }
  }
  document.documentElement.style.setProperty(
    "--top-height",
    (top?.getBoundingClientRect().height || 0) + "px",
  );
  document.documentElement.style.setProperty(
    "--bottom-height",
    (footer?.getBoundingClientRect().height || 0) + "px",
  );
  if (!chromeObserver) chromeObserver = new ResizeObserver(measureChrome);
  if (top !== observedTop || footer !== observedFooter) {
    chromeObserver.disconnect();
    if (top) chromeObserver.observe(top);
    if (footer) chromeObserver.observe(footer);
    observedTop = top;
    observedFooter = footer;
  }
}
window.addEventListener("resize", measureChrome);
document.fonts?.ready.then(measureChrome);
// Appearance editing is not needed to render or navigate ordinary pages.
// Preserve the synchronous inactive contract until the editor is requested.
let appearance = {
  active: () => false,
  chrome: () => {},
  action: async () => false,
  input: async () => {},
  leave: async () => true,
};
let appearanceRequest;
async function ensureAppearance() {
  if (!appearanceRequest)
    appearanceRequest = import("/appearance-editor.js")
      .then(({ appearanceEditor }) => {
        appearance = appearanceEditor({
          field,
          select,
          fileData,
          notify,
          apply: applyDesign,
          mount: () => {
            const header = document.querySelector(".top-shell");
            header.classList.add("appearance-active");
            return header.querySelector("#appearance-toolbar");
          },
          measure: measureChrome,
        });
        return appearance;
      })
      .catch((error) => {
        appearanceRequest = null;
        throw error;
      });
  return appearanceRequest;
}
let appearanceModeSaving = false;
function settingsAppearanceEvent() {
  if (hasEmbeddedHostSettings()) return visibleAppearanceEvent();
  return state.settingsEvent
    ? state.data.events?.find((e) => e.id === state.settingsEvent)
    : null;
}
function appearanceSettingsMarkup() {
  return state.session.role === "host"
    ? row({
        title: C("Design"),
        symbol: "palette",
        action: "page-design-options",
        attributes: "data-design-settings",
      })
    : "";
}
function openDesignOptions(target) {
  const header = document.querySelector(".top-shell");
  const mount = header?.querySelector("#appearance-toolbar");
  if (!mount) return;
  if (mount.querySelector(".design-options")) {
    closeDesignOptions();
    return;
  }
  const event = settingsAppearanceEvent();
  const unavailable =
    !hasEmbeddedHostSettings() &&
    !state.example &&
    state.settingsEvent &&
    !event;
  const modes = event
    ? [
        ["page-default-mode", "Default Mode"],
        ["page-custom-mode", "Custom Mode"],
        ["event-layout-open", "Layout"],
      ]
    : [
        ["page-light-mode", "Light Mode"],
        ["page-dark-mode", "Dark Mode"],
        ["page-custom-mode", "Custom Mode"],
      ];
  const sources = appearanceCopySources(event);
  modes.push(["page-copy-mode", "Copy Formatting"]);
  header.classList.add("design-options-active");
  target.setAttribute("aria-expanded", "true");
  mount.innerHTML = ui`${tool("page-design-back", "Back", "", "back", "", " appearance-back")}<div class="design-options" role="group" aria-label="${H("Design options")}">${modes
    .map(([action, label]) =>
      button(
        action,
        H(label),
        unavailable || (action === "page-copy-mode" && !sources.length)
          ? "disabled"
          : "",
      ),
    )
    .join("")}</div>`;
  measureChrome();
  mount
    .querySelector(".design-options button:not(:disabled)")
    ?.focus({ preventScroll: true });
}
document.addEventListener("keydown", (event) => {
  if (
    event.key === "Escape" &&
    event.target.closest(".design-options-active")
  ) {
    event.preventDefault();
    closeDesignOptions(true);
  }
});
function closeDesignOptions(restoreFocus = false) {
  const header = document.querySelector(".top-shell.design-options-active");
  if (!header) return;
  header.querySelector("#appearance-toolbar").replaceChildren();
  header.classList.remove("design-options-active");
  const control = document.querySelector('[data-action="page-design-options"]');
  control?.setAttribute("aria-expanded", "false");
  if (restoreFocus) control?.focus({ preventScroll: true });
  measureChrome();
}
function settingsAppearanceContent() {
  if (state.session.role !== "host") return "";
  const event = settingsAppearanceEvent();
  const sources = state.copyAppearanceOpen ? appearanceCopySources(event) : [];
  return ui`${
    state.copyAppearanceOpen && sources.length
      ? ui`<section class="copy-appearance-settings">${event ? eventContainerTitle("Copy Formatting") : homeSectionTitle("Copy Formatting", "settings-copy-title")}<div class="panel row">${select(
          H("Copy formatting from"),
          "appearanceCopySource",
          sources.map(({ id, label }) => [id, escape(label)]),
          sources[0].id,
        )}${button("page-copy-apply", H("Preview copied formatting"))}</div></section>`
      : ""
  }`;
}
function eventLayoutEditor() {
  const draft = state.eventLayoutDraft;
  const saving = !!state.eventLayoutSaving;
  return ui`<div class="event-layout-editor" aria-busy="${saving}">${tool("event-layout-back", "Back", "", "back", saving ? "disabled" : "", " appearance-back")}${editorToolbar(
    {
      categoryLabel: "Event information layout",
      categoryRole: "radiogroup",
      categories: [
        ["default", "Default"],
        ["invitation", "Invitation style"],
      ]
        .map(
          ([value, label]) =>
            ui`<button type="button" role="radio" aria-checked="${draft.informationLayout === value}" data-action="event-layout-select" data-id="${value}" ${saving ? "disabled" : ""}>${C(label)}</button>`,
        )
        .join(""),
    },
  )}${editorActions("Save Layout", "event-layout-cancel", "event-layout-save", saving)}${state.eventLayoutError ? ui`<p class="appearance-error" role="alert">${escape(state.eventLayoutError)}</p>` : ""}</div>`;
}
function leaveEventLayout(target) {
  if (
    !state.eventLayoutDraft ||
    target.closest(".event-layout-editor") ||
    target.dataset.action === "event-layout-open"
  )
    return true;
  if (
    state.eventLayoutDraft.dirty &&
    !confirm(String(C("Discard unsaved layout changes?")))
  )
    return false;
  state.eventLayoutDraft = null;
  return true;
}
function visibleAppearanceEvent() {
  return !state.adminMode && ["home", "event-extra-page"].includes(state.view)
    ? state.data.events?.find((e) => (e.invitationKey || e.id) === state.event)
    : null;
}
async function persistPageAppearance(scope, record, design, mode = "custom") {
  await api(
    scope === "event" ? "/api/host/events/" + record.id : "/api/host/household",
    {
      method: "PUT",
      version: record.version,
      data: {
        ...Object.fromEntries(
          Object.entries(record).filter(([key]) => key !== "ui"),
        ),
        design: categoryDesign(design),
        appearanceMode:
          scope === "event" ? (mode === "custom" ? "custom" : "inherit") : mode,
        ...(scope === "household" ? { applyAppearanceMode: true } : {}),
      },
    },
  );
}
function appearanceCopySources(event) {
  const household = state.data.household;
  const sources = (state.data.events || [])
    .filter((candidate) => candidate.id !== event?.id)
    .map((candidate) => ({
      id: candidate.id,
      label: candidate.title,
      design:
        candidate.ui?.design ||
        resolveUI(
          state.platformUI,
          { design: household.design },
          { design: candidate.design },
        ).design,
    }));
  if (event)
    sources.unshift({
      id: "household",
      label: String(C("Household")),
      design: state.data.ui.design,
    });
  return sources;
}
async function startAppearance(scope, globalOptions, copiedDesign) {
  if (!["host", "admin"].includes(state.session.role)) return;
  const event = scope === "event" ? selectedEvent() : null;
  if (scope === "event" && !event) return;
  const household = state.data.household;
  const record = event || household;
  const initial =
    globalOptions?.design || event?.ui?.design || state.data.ui.design;
  await ensureAppearance();
  appearance.start({
    design: initial,
    eventDesign: scope === "event",
    copiedDesign,
    preview: globalOptions?.preview,
    cancel: () => {
      document
        .querySelector(".top-shell")
        ?.classList.remove("appearance-active");
      if (globalOptions) globalOptions.cancel();
      else render();
    },
    save: async (design) => {
      if (globalOptions) {
        await globalOptions.save(design);
        return;
      }
      const overrides = { ...(record.design || {}) };
      for (const key of appearanceKeys)
        if (
          independentAppearanceKeys.includes(key) ||
          design[key] !== initial[key] ||
          Object.hasOwn(overrides, key)
        )
          overrides[key] = design[key];
      await persistPageAppearance(scope, record, overrides);
      document
        .querySelector(".top-shell")
        ?.classList.remove("appearance-active");
      await load();
      notify(C("Appearance saved."));
    },
  });
}
const family = familyTools({
  appearanceSettings: appearanceSettingsMarkup,
  appearanceContent: settingsAppearanceContent,
  householdDetails: inlineHouseholdDetails,
  inlineSettings: inlineHostSettings,
  selectSettingsSection,
  isEventSettings: () => !!settingsAppearanceEvent(),
  eventSettings: () =>
    !state.hostOnly
      ? ""
      : settingsAppearanceEvent()
        ? eventSettingsSections
            .map(([id, title, symbol]) =>
              row({
                title: C(title),
                action: "event-settings-section",
                id,
                symbol,
              }),
            )
            .join("") +
          row({
            title: C("Save as Event Template"),
            action: "event-template-save",
            symbol: "save",
          }) +
          (!eventHasPassed(settingsAppearanceEvent())
            ? row({
                title: C("Manage Event Pages"),
                action: "event-pages-manage",
                symbol: "pages",
              })
            : "")
        : state.session.role === "host"
          ? row({
              title: C("Household Details"),
              action: "household-details",
              symbol: "home",
            }) +
            row({
              title: C("Saved Dishes"),
              action: "event-settings-section",
              id: "saved-dishes",
              symbol: "list",
            })
          : "",
  openFamilyProfile: async () => {
    if (!(await loadHouseholdFamily())) return;
    state.view = "personal-family";
    render();
  },
  back: previousPage,
  state,
  api,
  modal,
  button,
  field,
  area,
  select,
  escape,
  notify,
  saved,
  savedSettings,
  render,
  load,
});
family.bind();
const rsvpCards = rsvpCardsUI({
  state,
  api,
  button,
  escape,
  render,
  field,
  fullName,
});
const recoveryQueue = recoveryUI({ state, api, field, button, render });
const extraPages = eventPagesUI({
  fullName,
  state,
  api,
  field,
  button,
  select,
  escape,
  render,
  load,
  fileData,
  informationEditor,
  notify,
  modal,
  closeModal,
});
const recipients = recipientManagementUI({
  foodPreferenceFields,
  readFoodPreferences,
  state,
  api,
  field,
  button,
  select,
  escape,
  render,
  load,
  notify,
});
const familyHistory = familyHistoryUI({
  state,
  api,
  escape,
  modal,
  closeModal,
  render,
  button,
  select,
  notify,
  fileData,
});
const hostAdmin = hostAdminUI({
  photoOption: (person, household) =>
    familyHistory.photoOption(person, household),
  select,
  state,
  api,
  field,
  button,
  escape,
  render,
  notify,
});
const weddingImport = weddingImportUI({
  state,
  api,
  field,
  select,
  button,
  escape,
  render,
  notify,
  directory: () => hostAdmin.directory(),
});
const hostAuth = hostAuthUI({
  state,
  api,
  field,
  button,
  escape,
  render,
  load,
  fileData,
  familyLogoChoice,
  notify,
  inlineSettings: inlineHostSettings,
  selectSettingsSection,
});
const passwordless = passwordlessUI({
  escape,
  state,
  api,
  field,
  button,
  render,
  load,
  notify,
});
const accounts = accountControls({
  state,
  api,
  field,
  button,
  notify,
  render,
  load,
});
const personal = personalTools({
  photoOption: (person, household) =>
    familyHistory.photoOption(person, household),
  signInControls: () => family.signInControls(),
  foodPreferenceFields,
  readFoodPreferences,
  familyAddresses,
  async saveFamilyDetails(form, profile, profileVersion) {
    const household = state.data.household;
    const logo = form.elements.removeLogo?.checked
      ? ""
      : await fileData(form.elements.familyLogo);
    await api("/api/host/household", {
      method: "PUT",
      version: household.version,
      data: {
        personal: profile,
        personalVersion: profileVersion,
        ...(logo == null ? {} : { logo }),
      },
    });
  },
  state,
  api,
  field,
  select,
  button,
  notify,
  render,
  load,
});
personal.bind();
// Card tools are an isolated feature. Do not block first paint by downloading
// their renderer and editor until a card or advanced administrator action needs it.
let loadedTools, toolsRequest;
async function ensureTools() {
  if (!toolsRequest)
    toolsRequest = import("/editor-tools.js")
      .then(({ featureTools }) => {
        loadedTools = featureTools({
          fullName,
          openRSVPCards: (event, card) => rsvpCards.open(event, card),
          state,
          api,
          modal,
          button,
          field,
          area,
          select,
          escape,
          notify,
          saved,
          load,
          fileData,
          selectedEvent,
          renderDefaultExample,
          render,
          previousPage,
          startAppearance,
        });
        loadedTools.bind();
        return loadedTools;
      })
      .catch((error) => {
        toolsRequest = null;
        throw error;
      });
  return toolsRequest;
}
const toolActions = new Set([
  "global-defaults",
  "preview-guest",
  "host-ui",
  "exit-preview",
  "cards",
  "new-card",
  "edit-private-template",
  "edit-card",
  "use-card-template",
  "remove-card",
  "card-tools-toggle",
  "unused-card-tools-toggle",
  "card-editor-back",
  "add-card-variable",
  "add-qr-text",
  "add-card-field",
  "remove-card-field",
  "download-png",
  "rsvp-card-open",
  "download-card",
  "print-card",
  "share-card",
  "email-card",
  "visual-up",
  "visual-down",
  "layout-up",
  "layout-down",
  "delete-host",
  "card-preview-edit",
  "card-website-design",
  "card-design-switch",
  "card-design-remove",
  "card-save",
  "card-zoom-out",
  "card-zoom-reset",
  "card-zoom-in",
  "card-tool-category",
  "card-tool-action",
]);
const toolForms = new Set([
  "ui-settings",
  "choose-scope",
  "admin-preview",
  "card",
  "delete-host",
]);
const tools = {
  leaveCard: (...args) => loadedTools?.leaveCard(...args) ?? true,
  input: (event) => loadedTools?.input(event),
  action: async (action, target) =>
    toolActions.has(action)
      ? (await ensureTools()).action(action, target)
      : false,
  submit: async (form, kind) =>
    toolForms.has(kind) ? (await ensureTools()).submit(form, kind) : false,
  invitation: async () => (await ensureTools()).invitation(),
  cardsPage: () => loadedTools?.cardsPage() || "",
  cardPreviewPage: () => loadedTools?.cardPreviewPage() || "",
  cardEditorPage: () => loadedTools?.cardEditorPage() || "",
  cardTopbar: () => loadedTools?.cardTopbar() || "",
  cleanupPanel: () => loadedTools?.cleanupPanel() || "",
  mountCardPreview: () => loadedTools?.mountCardPreview(),
  mountCardEditor: () => loadedTools?.mountCardEditor(),
};
await load();
finishEarlyInteractions();
let refreshing = false;
async function refreshInBackground() {
  if (
    refreshing ||
    foregroundLoads ||
    !state.session?.role ||
    document.visibilityState !== "visible"
  )
    return;
  refreshing = true;
  try {
    await load({ background: true });
  } finally {
    refreshing = false;
  }
}
// Three-second polling reloaded the entire household, session and admin state
// constantly. Refresh on returning to the tab and use a modest fallback cadence.
setInterval(refreshInBackground, 60000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") refreshInBackground();
});
window.addEventListener("online", refreshInBackground);

function applyPersonalLayouts(target, config) {
  for (const group of target.querySelectorAll('[data-layout^="personal"]')) {
    const items = [...group.children]
      .filter((el) => el.dataset.layoutItem)
      .map((element) => ({ id: element.dataset.layoutItem, element }));
    for (const item of order(
      items,
      config.layouts?.[group.dataset.layout] || [],
    ))
      group.append(item.element);
  }
}
function applyLayoutDOM(event, role, target = $("#app")) {
  const config = event?.ui || state.data?.ui || state.platformUI;
  if (!config) return;
  const main = target.querySelector("#main"),
    move = (container, items, keys, layout) => {
      if (!container) return;
      if (layout) container.dataset.layout = layout;
      for (const item of order(
        items.filter((i) => i.element),
        keys || [],
      )) {
        if (layout && keys?.includes(item.id))
          item.element.dataset.layoutItem = item.id;
        container.append(item.element);
      }
    };
  for (const intro of main.querySelectorAll(".hero,.auth,.auth .panel")) {
    const children = [...intro.children];
    const items = [
      { id: "eyebrow", element: children.find((el) => el.matches(".eyebrow")) },
      { id: "title", element: children.find((el) => el.matches("h1,h2")) },
      {
        id: "description",
        element: children.find(
          (el) => el.matches("p:not(.eyebrow)") && !el.querySelector("button"),
        ),
      },
    ].filter((i) => i.element);
    if (items.some((item) => item.id === "title" || item.id === "eyebrow")) {
      intro.dataset.layout = "introText";
      for (const item of items) item.element.dataset.layoutItem = item.id;
      const anchor = document.createComment("intro order");
      intro.insertBefore(anchor, children[0]);
      for (const item of order(items, config.layouts.introText || []))
        anchor.before(item.element);
      anchor.remove();
    }
  }
  if (event) return;
  if (role === "host" || role === "guest") {
    const hero = main.querySelector(".hero"),
      actions = hero?.querySelector(".row"),
      notes = main.querySelector(".private-notes"),
      events = main.querySelector(".home-invitations,.empty");
    if (actions) {
      hero.after(actions);
      const items = [...actions.children].map((el) => ({
        id: el.dataset.action,
        element: el,
      }));
      move(actions, items, config.layouts.homeButtons, "homeButtons");
    }
    move(
      main,
      [
        { id: "intro", element: hero },
        { id: "actions", element: actions },
        { id: "notes", element: notes },
        { id: "events", element: events },
      ],
      config.layouts[role === "host" ? "hostHome" : "guestHome"],
      role === "host" ? "hostHome" : "guestHome",
    );
    if (role === "host" && hero && !state.adminMode) {
      const workspace = hostHomeWorkspaceCards(state.hostOnly);
      if (events) events.insertAdjacentHTML("beforebegin", workspace);
      else hero.insertAdjacentHTML("afterend", workspace);
    }
  } else if (!role) {
    const panel = main.querySelector(".auth .panel"),
      form = panel?.querySelector("form");
    if (panel && form) {
      panel.dataset.layout = "login";
      form.dataset.layoutItem = "form";
      form.dataset.layoutKey = "form";
      for (const el of [...panel.children])
        if (el !== form) el.dataset.layoutKey = "intro";
      for (const key of config.layouts.login)
        for (const el of [...panel.children].filter(
          (el) => el.dataset.layoutKey === key,
        ))
          panel.append(el);
    }
  }
}

// Render synthetic examples through exactly the same page functions and DOM layout pass.
// Synchronous state substitution is restored before any event/network callback can run.
function renderDefaultExample(view, config) {
  const previous = { ...state };
  const active = state.activeUI || state.data?.ui || state.platformUI;
  const root = document.createElement("div");
  root.id = "app";
  try {
    Object.assign(
      state,
      { adminMode: view === "adminHosts" },
      exampleState(view, config),
    );
    render(root, true);
    annotateExample(root, config);
    return {
      markup: root.innerHTML,
      style: root.getAttribute("style") || "",
      pageChrome: root.dataset.pageChrome || "",
    };
  } finally {
    for (const key of Object.keys(state)) delete state[key];
    Object.assign(state, previous);
    configureCopy(active);
  }
}

document.addEventListener("change", (event) => {
  if (event.target.matches("[data-contact-phone]"))
    event.target.value = formatContactPhone(event.target.value);
});

document.addEventListener("change", (event) => {
  const form = event.target.closest('form[data-form="guest"]');
  if (!form || event.target.name !== "parent") return;
  const child = !!event.target.value,
    container = form.querySelector("[data-guest-surname]");
  container.hidden = child;
  form.elements.last.required = !child;
  form.elements.last.disabled = child;
});

document.addEventListener("change", (event) => {
  if (state.hostOnly && hostAdmin.search(event.target)) render();
});

document.addEventListener("change", (event) => {
  if (state.hostOnly && event.target.name === "plusOne") {
    const form = event.target.form;
    form.elements.first.required = !event.target.checked;
    form.elements.last.required =
      !event.target.checked && !form.elements.parent.value;
  }
});
