import { contactSex, saveContactSex } from "./family-relationships.js";
import { deployment } from "./deployment-settings.js";
import {
  householdHostname as hostnameForLabel,
  householdSuffix,
} from "./household-domains.js";
import {
  householdDeletionStarted,
  familyOwner,
  passwordRecord,
  userByEmail,
} from "./store-access.js";
import { sha256Hex } from "./digests.js";
import { foodPreferences, foodTerms } from "./food-preferences.js";
import {
  displayMedia,
  mediaPath,
  sendDisplayMedia,
  visibleDesignMedia,
} from "./display-media.js";
import { initialDocument } from "./initial-home.js";
import { earlyInteractionScript } from "./early-interaction-script.js";
import { validFirebaseHostSession } from "./firebase-host-admin.js";
import { hostFirebaseEnabled, hostFirebaseConfig } from "./firebase-host.js";
import { weddingImportAPI } from "./wedding-import.js";
import {
  familyHistory,
  familyMemberPhoto,
  familyRelationshipDirectory,
  familyMoveDate,
} from "./family-history.js";
import { eventPagesAPI, eventPages, pageMetadata } from "./event-pages.js";
import { recipientManagementAPI } from "./recipient-management-api.js";
import { hostManagementAPI } from "./host-management-api.js";
import { hostRosterProjection, saveHostRoster } from "./host-roster.js";
import { hostOnlyMode, retiredGuestRoute } from "./host-model.js";
import { hostAuthAPI, hostAuthConfiguration } from "./host-auth-api.js";
import { hostMailSender } from "./host-mail.js";
import { hostTransitionAPI } from "./host-transition-api.js";
import { isolatedAddressBook } from "./recipient-isolation.js";
import {
  hostSignupAPI,
  hostSignupEnabled,
  persistentHostSession,
  passwordHostSession,
} from "./host-signup.js";
import { firebaseRoutingAPI } from "./firebase-routing.js";
import {
  firebaseAPI,
  firebaseEnabled,
  firebaseConfig,
} from "./firebase-auth.js";
import { accountRecoveryAPI } from "./account-recovery.js";
import {
  revokeUserSessions,
  refreshDeviceSession,
  revokeCurrentDevice,
  adminSessionRestricted,
} from "./device-sessions.js";
import {
  centralMembershipAPI,
  centralMemberForActor,
} from "./central-membership.js";
import { accountHome, handoffAPI } from "./auth-handoff.js";
import {
  publicInvitationsAPI,
  publicDisplayMedia,
  readPublicEvent,
  readLegacyInvitation,
  publicEventReference,
} from "./public-invitations.js";
import { rsvpCardsAPI } from "./rsvp-cards.js";
import { gatherAppAPI } from "./gather-app.js";
import {
  passwordlessAPI,
  passwordlessConfiguration,
  validPasswordlessSession,
  passwordlessEnabled,
  universalEnabled,
} from "./passwordless.js";
import { hostFamilyMembers } from "./host-family.js";
import { guestAuthAPI } from "./guest-auth.js";
import {
  accountManagementAPI,
  rejectCentralContactEdits,
} from "./account-management.js";
import { accessCandidates } from "./guest-access.js";
import {
  personalAPI,
  accountProjection,
  privateIdentity,
  authenticateUsername,
  registeredMethod,
  autoAssociateContact,
  initializeHostPersonal,
  renamePersonalHousehold,
  savePersonalProfile,
} from "./personal-accounts.js";
import {
  informationInput,
  popupContentInput,
} from "../public/event-information.js";
import {
  platformAdministrator,
  verifyPlatformLogin,
  grantPlatformAccess,
  administratorInheritance,
  scheduleAdministratorInheritance,
  acceptAdministratorInheritance,
  assertInheritanceTarget,
  settleAdministratorInheritance,
} from "./platform-access.js";
import {
  integrationCapabilities,
  integrationHousehold,
  sameSecret,
  startAnyListSync,
  importAnyList,
  syncStatus,
} from "./household-integrations.js";
import { addressInput, saveAddressDraft } from "./addresses.js";
import { addressEvent, saveAddressResponse } from "./address-rsvp.js";
import {
  identityAPI,
  identityFor,
  guestContact,
  authenticateGuest,
  invitationView,
  invitationsForIdentity,
  compareName,
  requestGuestLink,
  linkIndependentGuest,
  claimPermanentCode,
  guestBrandHousehold,
} from "./guest-identities.js";
import { familyAPI, familyWorkspace } from "./family-api.js";
import { familyMember, manager } from "./family-permissions.js";
import { featureAPI } from "./feature-api.js";
import {
  hostUI,
  effectiveUI,
  safeEvent,
  webURL,
  addressBookPhone,
} from "./features.js";
import { cancelReminders, verifyTwilio, processTwilio } from "./reminders.js";
import { suggestLabel } from "./household-domains.js";
import { Buffer } from "node:buffer";
import { createHash, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import { householdLink, hostnameLabel } from "./household-domains.js";
import {
  Problem,
  fail,
  text,
  email,
  checkPassword,
  hashPassword,
  id,
  image,
  design,
  defaults,
} from "./model.js";
const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/guest", ["index.html", "text/html; charset=utf-8"]],
  ["/signin", ["index.html", "text/html; charset=utf-8"]],
  ...[192, 512].map((size) => [
    "/gather-" + size + ".png",
    ["gather-" + size + ".png", "image/png"],
  ]),
  [
    "/account-controls.js",
    ["account-controls.js", "text/javascript; charset=utf-8"],
  ],
  [
    "/household-address.js",
    ["household-address.js", "text/javascript; charset=utf-8"],
  ],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  [
    "/card-qr-example.svg",
    ["card-qr-example.svg", "image/svg+xml; charset=utf-8"],
  ],
  ...[
    "editor-tools.js",
    "ui-system.js",
    "ui-runtime.js",
    "ui-copy.js",
    "icons.js",
    "card-system.js",
    "reminder-time.js",
    "family-ui.js",
    "default-examples.js",
    "address-picker.js",
    "address-system.js",
    "browse-ui.js",
    "appearance-editor.js",
    "host-auth-ui.js",
    "host-admin-ui.js",
    "recipient-management-ui.js",
    "event-pages-ui.js",
    "wedding-import-ui.js",
    "event-information.js",
    "first-paint.js",
    "early-interactions.js",
    "page-theme.js",
    "personal-ui.js",
    "passwordless-ui.js",
    "auth-bootstrap.js",
    "gather-sw.js",
    "rsvp-cards-ui.js",
  ].map((file) => ["/" + file, [file, "text/javascript; charset=utf-8"]]),
]);
const startupRevision = (snapshot) =>
  createHash("sha256").update(JSON.stringify(snapshot)).digest("base64url");
const date = (value) => {
  const result = text(value ?? "", 10);
  if (
    result &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(result) ||
      Number.isNaN(Date.parse(result + "T12:00:00Z")) ||
      new Date(result + "T12:00:00Z").toISOString().slice(0, 10) !== result)
  )
    fail(400, "Choose a valid date.");
  return result;
};
const version = (req) => {
  const raw = req.headers["if-match"];
  if (!/^\d+$/.test(raw || "")) fail(428, "A record version is required.");
  return Number(raw);
};
async function body(req) {
  if (!(req.headers["content-type"] || "").startsWith("application/json"))
    fail(415, "Send JSON data.");
  let size = 0,
    parts = [];
  for await (const part of req) {
    size += part.length;
    if (size > 8_000_000) fail(413, "This upload is too large.");
    parts.push(part);
  }
  try {
    const result = JSON.parse(Buffer.concat(parts).toString());
    if (!result || typeof result !== "object" || Array.isArray(result))
      fail(400, "Invalid request.");
    return result;
  } catch (error) {
    if (error instanceof Problem) throw error;
    fail(400, "Invalid JSON.");
  }
}
function guestInput(input, store, household, existing) {
  rejectCentralContactEdits(input);
  if (
    input.position !== undefined &&
    (!Number.isFinite(Number(input.position)) ||
      Math.abs(Number(input.position)) > 1e15)
  )
    fail(400, "Invalid contact position.");
  const parent = text(input.parent ?? "", 100),
    address = text(input.address ?? "", 100);
  if (parent) {
    const adult = store.get("guest", parent, household);
    if (!adult || adult.parent || parent === existing?.id)
      fail(400, "Choose an adult in your household.");
  }
  if (
    existing &&
    parent !== (existing.parent || "") &&
    store.list("guest", household).some((g) => g.parent === existing.id)
  )
    fail(400, "Move this adult’s children first.");
  if (
    existing &&
    parent !== (existing.parent || "") &&
    store.list("event", household).some((e) => e.invited.includes(existing.id))
  )
    fail(
      409,
      "Remove this guest from event invitations before changing their adult association.",
    );
  if (address && !store.get("address", address, household))
    fail(400, "Choose an address in your household.");
  const local = isolatedAddressBook(store, household);
  const plusOne =
    input.plusOne === undefined
      ? existing?.plusOne === true
      : input.plusOne === true;
  const nextPhone =
      local && parent
        ? ""
        : addressBookPhone(input.phone ?? existing?.phone ?? ""),
    phoneChanged = existing && nextPhone !== existing.phone;
  return {
    position: Number.isFinite(Number(input.position))
      ? Number(input.position)
      : (existing?.position ?? Date.now()),
    ...(plusOne
      ? { plusOne: true }
      : existing?.plusOne !== undefined
        ? { plusOne: false }
        : {}),
    first: text(
      plusOne &&
        (input.first === undefined ||
          (typeof input.first === "string" && !input.first.trim()))
        ? "+1"
        : input.first,
      80,
      true,
    ),
    notes: text(input.notes ?? existing?.notes ?? "", 20000),
    ...(input.deceased !== undefined || existing?.deceased
      ? {
          deceased:
            input.deceased === undefined
              ? existing.deceased
              : input.deceased === true,
        }
      : {}),
    ...(input.foodPreferences !== undefined
      ? { foodPreferences: foodPreferences(input.foodPreferences) }
      : existing?.foodPreferences
        ? { foodPreferences: existing.foodPreferences }
        : {}),
    phone: nextPhone,
    smsConsent:
      !phoneChanged &&
      (input.smsConsent === true ||
        (input.smsConsent === undefined && existing?.smsConsent === true)),
    consentRecorded:
      input.smsConsent === true
        ? new Date().toISOString()
        : existing?.consentRecorded || null,
    last:
      local && parent
        ? ""
        : text(
            input.last ?? (parent ? existing?.last || "" : ""),
            80,
            !parent && !plusOne,
          ),
    suffix: text(input.suffix ?? "", 30),
    parent,
    address,
  };
}
function eventInvitations(
  invited,
  store,
  household,
  existing,
  { allowRecordedRemovals = false } = {},
) {
  if (
    !Array.isArray(invited) ||
    invited.length > 10000 ||
    new Set(invited).size !== invited.length
  )
    fail(400, "Choose invited guests.");
  const guests = store.list("guest", household),
    available = new Map(guests.map((g) => [g.id, g]));
  for (const key of invited) {
    const guest = available.get(key);
    const retained = existing?.invited.includes(key);
    if (
      !guest ||
      (guest.deceased && !retained) ||
      (guest.parent &&
        (!available.has(guest.parent) ||
          (available.get(guest.parent)?.deceased && !retained)))
    )
      fail(
        400,
        "Choose available guests and an active parent for each invited child.",
      );
  }
  if (existing && !allowRecordedRemovals) {
    for (const response of store
      .list("response", household)
      .filter((r) => r.event === existing.id && !r.hostFamily))
      if (
        Object.keys(response.attendance).some((key) => !invited.includes(key))
      )
        fail(409, "Guests with an RSVP must remain invited.");
  }
  return invited;
}
function eventInput(input, store, household, existing) {
  const invited = Array.isArray(input.invited)
    ? [
        ...input.invited,
        ...(existing?.invited.filter(
          (key) =>
            !input.invited.includes(key) &&
            store.get("guest", key, household)?.deceased,
        ) || []),
      ]
    : input.invited;
  eventInvitations(invited, store, household, existing);
  if (!Array.isArray(input.menu) || input.menu.length > 500)
    fail(400, "Invalid menu.");
  const menu = input.menu.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item))
      fail(400, "Invalid menu item.");
    if (
      !["potluck", "drink", "choice"].includes(item.kind) ||
      (item.kind !== "choice" &&
        (!Number.isInteger(item.quantity) ||
          item.quantity < 1 ||
          item.quantity > 10000))
    )
      fail(400, "Menu quantities must be between 1 and 10,000.");
    const key = item.id || id();
    if (
      typeof key !== "string" ||
      !/^[a-zA-Z0-9-]{1,80}$/.test(key) ||
      Object.hasOwn(Object.prototype, key)
    )
      fail(400, "Invalid item.");
    const ingredients =
      item.ingredients ??
      existing?.menu.find((entry) => entry.id === key)?.ingredients;
    return {
      id: key,
      name: text(item.name, 160, true),
      quantity: item.kind === "choice" ? 1 : item.quantity,
      kind: item.kind,
      ...(ingredients !== undefined
        ? { ingredients: foodTerms(ingredients) }
        : {}),
    };
  });
  if (new Set(menu.map((m) => m.id)).size !== menu.length)
    fail(400, "Menu items must have unique identifiers.");
  if (existing) {
    for (const response of store
      .list("response", household)
      .filter((r) => r.event === existing.id)) {
      if (
        Object.keys(response.claims).some(
          (key) => !menu.some((m) => m.id === key && m.kind !== "choice"),
        ) ||
        Object.values(response.choices || {}).some(
          (key) => !menu.some((m) => m.id === key && m.kind === "choice"),
        )
      )
        fail(
          409,
          "Items with RSVP selections cannot be removed or switched between contributions and choices.",
        );
    }
  }
  const registries = input.registries ?? [];
  const previousRegistries = new Map(
    existing?.registries?.map((r) => [r.id, r]),
  );
  if (!Array.isArray(registries) || registries.length > 50)
    fail(400, "Use up to 50 registries per event.");
  const savedRegistries = registries.map((registry) => {
    if (!registry || typeof registry !== "object" || Array.isArray(registry))
      fail(400, "Invalid registry.");
    const title = text(registry.title, 100, true),
      raw = text(registry.url, 2048, true);
    let link;
    try {
      link = new URL(raw);
    } catch {
      fail(400, "Enter a complete registry URL.");
    }
    if (
      !["https:", "http:"].includes(link.protocol) ||
      link.username ||
      link.password
    )
      fail(
        400,
        "Registry links must use HTTP or HTTPS without embedded credentials.",
      );
    const key = text(registry.id || id(), 100, true);
    if (!/^[a-zA-Z0-9-]{1,100}$/.test(key))
      fail(400, "Invalid registry identifier.");
    const confirmation = eventConfirmation(
      registry.confirmation === undefined
        ? (previousRegistries.get(key)?.confirmation ?? "")
        : registry.confirmation,
    );
    return {
      id: key,
      title,
      url: link.href,
      ...(confirmation ? { confirmation } : {}),
    };
  });
  if (new Set(savedRegistries.map((r) => r.id)).size !== savedRegistries.length)
    fail(400, "Registry identifiers must be unique.");
  const template = text(input.template ?? "", 100);
  if (
    template &&
    template !== existing?.template &&
    !store.get("template", template, "platform") &&
    !store.get("host-shared-template", template, "platform") &&
    !store.get("private-template", template, household)
  )
    fail(400, "Choose an available template.");
  const nextDesign = design(input.design);
  let appearanceMode = input.appearanceMode ?? existing?.appearanceMode;
  if (
    input.appearanceMode === undefined &&
    input.design !== undefined &&
    JSON.stringify(input.design) !== JSON.stringify(existing?.design || {}) &&
    Object.keys(input.design || {}).length
  )
    appearanceMode = "custom";
  if (appearanceMode === undefined && !existing) appearanceMode = "inherit";
  if (
    appearanceMode !== undefined &&
    !["inherit", "custom"].includes(appearanceMode)
  )
    fail(400, "Choose a supported event appearance mode.");
  const informationLayout =
    input.informationLayout ?? existing?.informationLayout ?? "default";
  if (!["default", "invitation"].includes(informationLayout))
    fail(400, "Choose a supported event layout.");
  let information, secondaryInformation;
  try {
    information = informationInput(
      input.information ?? existing?.information ?? [],
    );
    secondaryInformation = informationInput(
      input.secondaryInformation ?? existing?.secondaryInformation ?? [],
    );
  } catch (problem) {
    fail(400, problem.message);
  }
  return {
    information,
    ...(secondaryInformation.length ||
    input.secondaryInformation !== undefined ||
    existing?.secondaryInformation
      ? { secondaryInformation }
      : {}),
    ...(input.secondaryInformationTitle !== undefined ||
    existing?.secondaryInformationTitle !== undefined
      ? {
          secondaryInformationTitle: text(
            input.secondaryInformationTitle ??
              existing?.secondaryInformationTitle ??
              "",
            160,
          ),
        }
      : {}),
    informationLayout,
    title: text(input.title, 160, true, true),
    description: text(input.description ?? "", 5000, false, true),
    date: date(input.date),
    time: text(input.time ?? "", 100, false, true),
    address: text(input.address ?? "", 500, false, true),
    deadline: date(input.deadline),
    icon: image(input.icon),
    design: input.appearanceMode === "inherit" ? {} : nextDesign,
    ...(appearanceMode ? { appearanceMode } : {}),
    invited,
    ...(existing?.inviterAssignments
      ? {
          inviterAssignments: Object.fromEntries(
            Object.entries(existing.inviterAssignments).filter(([key]) =>
              invited.includes(key),
            ),
          ),
        }
      : {}),
    ...(existing?.plusOnes
      ? { plusOnes: existing.plusOnes.filter((id) => invited.includes(id)) }
      : {}),
    ...(existing?.familyInvited
      ? { familyInvited: existing.familyInvited }
      : {}),
    menu,
    template,
    hideGuestTotals:
      (input.hideGuestTotals ?? existing?.hideGuestTotals) === true,
    customItemsEnabled: input.customItemsEnabled === true,
    requireMenuSelectionForCustomItems:
      input.customItemsEnabled === true &&
      (input.requireMenuSelectionForCustomItems ??
        existing?.requireMenuSelectionForCustomItems) === true,
    saveCustomItems:
      input.customItemsEnabled === true && input.saveCustomItems === true,
    notes: text(input.notes ?? existing?.notes ?? "", 20000),
    uploadURL: webURL(input.uploadURL ?? existing?.uploadURL ?? ""),
    viewURL: webURL(input.viewURL ?? existing?.viewURL ?? ""),
    ui:
      input.appearanceMode === "inherit"
        ? {
            ...(input.ui === undefined
              ? existing?.ui || {}
              : hostUI(input.ui, existing?.ui)),
            design: {},
          }
        : input.ui === undefined
          ? existing?.ui || {}
          : hostUI(input.ui, existing?.ui),
    reminders:
      input.reminders !== undefined &&
      JSON.stringify(input.reminders) !==
        JSON.stringify(existing?.reminders || [])
        ? fail(410, "Reminder scheduling is no longer available.")
        : existing?.reminders || [],
    rsvpConfirmation: eventConfirmation(
      input.rsvpConfirmation === undefined
        ? (existing?.rsvpConfirmation ?? "")
        : input.rsvpConfirmation,
    ),
    registries: savedRegistries,
  };
}
function eventConfirmation(value) {
  try {
    return popupContentInput(value);
  } catch (problem) {
    fail(400, problem.message);
  }
}

const initializedAdministratorStores = new WeakSet();

export function createHandler({
  store,
  readAsset,
  origin = "http://127.0.0.1:3000",
  secureCookies = new URL(origin).protocol === "https:",
  logger = console,
  setupSecret = "",
  setupEmail = "",
  requireAdmin = false,
  env = {},
  householdHostname = "",
  householdHosts = new Set(),
  canonicalOrigin = origin,
  firebaseFetcher,
  hostVerificationSender,
  hostGoogleFetcher,
} = {}) {
  const replacement = hostOnlyMode(env);
  if (store && !initializedAdministratorStores.has(store)) {
    store.migrateLegacyAdministrators();
    initializedAdministratorStores.add(store);
  }
  const firebaseSettings = replacement
    ? hostFirebaseConfig(env)
    : firebaseConfig(env);
  hostVerificationSender ||= hostMailSender(env, origin);
  if (new URL(origin).origin !== origin)
    throw new Error(
      "APP_ORIGIN must be a canonical origin without a path or trailing slash.",
    );
  const cookie = (res, session) =>
    res.setHeader(
      "Set-Cookie",
      `${householdHostname || origin === deployment.gatherOrigin ? "__Host-events_session" : "events_session"}=${session?.token || ""}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${session?.seconds || 0}${secureCookies ? "; Secure" : ""}${session?.persistent ? "; Expires=" + new Date(Date.now() + session.seconds * 1000).toUTCString() : !session ? "; Expires=Thu, 01 Jan 1970 00:00:00 GMT" : ""}`,
    );
  const json = (res, data, status = 200) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
    });
    res.end(JSON.stringify(data));
  };
  const earlyScriptHash = createHash("sha256")
    .update(earlyInteractionScript)
    .digest("base64");
  return async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!deployment.indexable)
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
    if (secureCookies)
      res.setHeader("Strict-Transport-Security", "max-age=31536000");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader(
      "Content-Security-Policy",
      ((replacement && hostFirebaseEnabled(env)) ||
        (!replacement && firebaseEnabled(env))) &&
        origin === deployment.gatherOrigin
        ? "default-src 'self'; script-src 'self' 'sha256-" +
            earlyScriptHash +
            "' https://www.gstatic.com https://www.google.com https://www.recaptcha.net https://apis.google.com; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.google.com https://www.recaptcha.net; frame-src https://www.google.com https://www.recaptcha.net https://" +
            firebaseSettings.authDomain +
            "; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://www.gstatic.com; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'"
        : "default-src 'self'; script-src 'self' 'sha256-" +
            earlyScriptHash +
            "'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
    );
    try {
      const url = new URL(req.url, origin),
        path = url.pathname,
        method = req.method;
      // This context comes only from a verified runtime adapter, never a client header.
      const selected = householdHostname
        ? store.hostnameHousehold(hostnameLabel(householdHostname))
        : null;
      if (
        replacement &&
        (retiredGuestRoute(path) ||
          (path.startsWith("/api/central/") && path !== "/api/central/family"))
      )
        fail(
          410,
          "Guest sign-in is retired. Open the event link shared by your host.",
        );
      const platform = () => store.get("ui", "defaults", "platform");
      const platformDisplay = () => displayMedia(platform(), "platform") ?? {};
      const householdDisplay = (house) =>
        displayMedia(house, "host/" + house.id + "/household");
      if (publicDisplayMedia({ path, method, store, env, selected, req, res }))
        return;
      const displayAsset = path.startsWith(mediaPath)
        ? path.slice(mediaPath.length).split("/")
        : null;
      if (displayAsset && ["platform", "entry"].includes(displayAsset[0])) {
        const [scope, slot, hash] = displayAsset;
        if (
          method !== "GET" ||
          displayAsset.length !== 3 ||
          !["container", "ui-container", "logo"].includes(slot) ||
          (scope === "platform" && slot !== "container") ||
          (scope === "entry" && !selected)
        )
          fail(404, "Image not found.");
        const record =
          scope === "platform" ? platform() : store.household(selected.id);
        if (!visibleDesignMedia(record, slot)) fail(404, "Image not found.");
        sendDisplayMedia(req, res, record, slot, hash);
        return;
      }
      const authConfiguration = () => ({
        householdSuffix,
        ...(replacement
          ? {
              enabled: false,
              universal: false,
              firebase: null,
              hostOnly: true,
              hostAuth: hostAuthConfiguration(
                env,
                origin,
                hostVerificationSender,
              ),
            }
          : passwordlessConfiguration(env, origin)),
      });
      if (
        replacement &&
        path === "/api/passwordless/config" &&
        method === "GET"
      ) {
        json(res, authConfiguration());
        return;
      }
      if (replacement && path === "/api/host-auth/config" && method === "GET") {
        await hostAuthAPI({
          path,
          method,
          req,
          res,
          store,
          env,
          json,
          origin,
          hostVerificationSender,
          firebaseFetcher,
        });
        return;
      }
      const presentHousehold = (household) => ({
        ...household,
        shareUrl: householdLink(household, canonicalOrigin, householdHosts),
        platformUrl: canonicalOrigin + "/",
        subdomainStatus: !household.subdomain
          ? "unclaimed"
          : householdHosts.has(hostnameForLabel(household.subdomain))
            ? "active"
            : "pending",
      });
      const startup = path === "/api/startup" && method === "GET";
      const invitation =
        startup && replacement && url.searchParams.get("invitation");
      const setupStatus = () => {
        const required = !selected && !store.adminSetupComplete();
        return {
          required,
          enabled:
            required &&
            typeof setupSecret === "string" &&
            setupSecret.length >= 32 &&
            setupSecret.length <= 256,
        };
      };
      const publicHousehold = (platformUI, compact = false) => {
        if (!selected) return null;
        const entry = store.household(selected.id);
        const house = compact ? displayMedia(entry, "entry") : entry;
        return {
          ...(compact ? displayMedia(selected, "entry") : selected),
          defaults: platformUI.design,
          ui: effectiveUI(
            store,
            house,
            undefined,
            compact ? platformDisplay() : undefined,
          ),
        };
      };
      if (selected && (path === "/setup" || path === "/api/setup")) {
        if (method === "GET" && path === "/api/setup") {
          json(res, { required: false, enabled: false });
          return;
        }
        fail(404, "This household address is unavailable.");
      }
      const pageSlug = path.match(/^\/h\/([A-Za-z0-9_-]+)$/)?.[1];
      if (selected && pageSlug && pageSlug !== selected.slug)
        fail(404, "This household address is unavailable.");
      if (
        method === "GET" &&
        !path.startsWith("/api/") &&
        !(
          replacement &&
          path === "/" &&
          (!requireAdmin || store.adminSetupComplete())
        )
      ) {
        const entry =
          (/^\/(?:(?:invite|event)\/[A-Za-z0-9_-]{43}|[a-z0-9][a-z0-9-]{1,61}[a-z0-9])$/.test(
            path,
          )
            ? files.get("/")
            : null) ||
          files.get(path) ||
          (path === "/setup" ? files.get("/") : null) ||
          (/^\/h\/[A-Za-z0-9_-]+$/.test(path) ? files.get("/") : null);
        if (!entry) fail(404, "Page not found.");
        const asset = await readAsset(entry[0]);
        let content = asset;
        if (entry[0] === "index.html") {
          content = asset.toString();
          if (path !== "/")
            content = content.replace(
              /\s*<link\s[^>]*\bdata-gather-home\b[^>]*>/,
              "",
            );
          const publicLink = path.match(
            /^\/(event|invite)\/([A-Za-z0-9_-]{43})$/,
          );
          let initial;
          if (publicLink && (replacement || publicLink[1] === "event")) {
            const [, kind, reference] = publicLink;
            try {
              initial =
                kind === "event"
                  ? readPublicEvent(
                      store,
                      env,
                      reference,
                      selected,
                      req.socket.remoteAddress,
                    )
                  : readLegacyInvitation(
                      store,
                      env,
                      reference,
                      selected,
                      req.socket.remoteAddress,
                    );
            } catch (error) {
              // Preserve the application's existing unavailable-link and retry UI.
              if (!(error instanceof Problem) || error.status !== 404)
                throw error;
            }
          }
          if (initial) {
            const data = initial.event || initial;
            content = initialDocument(content, initial, {
              kind: "visitor",
              session: { role: "visitor" },
              data,
              event: data.events[0],
              reference: (initial.path || path).split("/").at(-1),
            });
          } else if (path === "/signin") {
            // Transfer hops need only the credential-capture module.
            content = content
              .replace(/\s*<link rel="modulepreload"[^>]*>/g, "")
              .replace('<script type="module" src="/app.js"></script>', "")
              .replace(
                'src="/auth-bootstrap.js"',
                'src="/auth-bootstrap.js" data-gather-transfer',
              );
          }
        }
        // The document can contain personalized invitations and must never be
        // cached. Version-neutral public files are identical across accounts;
        // a brief browser cache avoids re-downloading the entire application on
        // every refresh. Revalidation after expiry keeps deployments observable.
        if (entry[0] !== "index.html") {
          const etag = `"${sha256Hex(content)}"`;
          res.setHeader("Cache-Control", "public, max-age=60, must-revalidate");
          res.setHeader("ETag", etag);
          if (
            req.headers["if-none-match"]
              ?.split(",")
              .some((value) => value.trim() === etag)
          ) {
            res.writeHead(304);
            res.end();
            return;
          }
        }
        res.writeHead(200, { "Content-Type": entry[1] });
        res.end(content);
        return;
      }
      if (!["GET", "POST", "PUT", "DELETE"].includes(method))
        fail(405, "Method not allowed.");
      if (path === "/api/messaging/twilio" && method === "POST") {
        let size = 0,
          parts = [];
        for await (const part of req) {
          size += part.length;
          if (size > 64000) fail(413, "Webhook too large.");
          parts.push(part);
        }
        const params = new URLSearchParams(Buffer.concat(parts).toString());
        if (
          !verifyTwilio(
            origin + req.url,
            params,
            req.headers["x-twilio-signature"],
            env.TWILIO_AUTH_TOKEN,
          )
        )
          fail(403, "Invalid webhook signature.");
        processTwilio(store, params);
        res.writeHead(200, { "Content-Type": "text/xml" });
        res.end("<Response/>");
        return;
      }
      if (method !== "GET" && req.headers.origin !== origin)
        fail(403, "Please use the application’s own page to submit changes.");
      if (
        path.startsWith("/api/public/events/") &&
        (await eventPagesAPI({
          path,
          method,
          req,
          res,
          store,
          env,
          body,
          json,
          selected,
          origin,
        }))
      )
        return;
      // Public invitation capabilities deliberately ignore any host/legacy guest cookie.
      if (
        (path.startsWith("/api/public/events/") ||
          path.startsWith("/api/public/invitations/")) &&
        (await publicInvitationsAPI({
          path,
          method,
          req,
          res,
          store,
          env,
          selected,
          body,
          json,
          validateGuest: guestInput,
        }))
      )
        return;
      if (path === "/api/integrations/anylist/import" && method === "POST") {
        if (
          householdHostname ||
          !sameSecret(
            req.headers["x-events-import-secret"],
            env.ANYLIST_IMPORT_SECRET,
          )
        )
          fail(403, "This integration is unavailable.");
        json(res, importAnyList(store, env, await body(req), guestInput));
        return;
      }
      if (invitation) {
        if (!/^[A-Za-z0-9_-]{43}$/.test(invitation))
          fail(404, "Event unavailable.");
        await publicInvitationsAPI({
          path: "/api/public/invitations/" + invitation,
          method,
          req,
          res,
          store,
          env,
          selected,
          body,
          json,
          includeEvent: true,
        });
        return;
      }
      const setup = startup || path === "/api/setup" ? setupStatus() : null;
      if (startup && setup.required) {
        json(res, { setup });
        return;
      }
      if (path === "/api/setup") {
        const { required, enabled } = setup;
        if (method === "GET") {
          json(res, setup);
          return;
        }
        if (method === "POST") {
          if (!required) fail(410, "Administrator setup is already complete.");
          if (!enabled)
            fail(
              503,
              "Administrator setup is not enabled. The owner must configure ADMIN_SETUP_TOKEN.",
            );
          store.limit("setup-ip:" + req.socket.remoteAddress, 5);
          store.limit("setup-global", 20);
          const input = await body(req),
            token = text(input.token, 256, true);
          const digest = (value) => createHash("sha256").update(value).digest();
          if (!timingSafeEqual(digest(token), digest(setupSecret)))
            fail(403, "Unable to authorize administrator setup.");
          if (setupEmail && email(input.email) !== email(setupEmail))
            fail(403, "Unable to authorize administrator setup.");
          if (input.password !== input.confirmPassword)
            fail(400, "The passwords must match.");
          const account = await store.setupAdmin(
            input.email,
            input.password,
            input.householdName,
          );
          cookie(
            res,
            replacement
              ? passwordHostSession(
                  store,
                  account,
                  origin,
                  hostFirebaseEnabled(env),
                )
              : store.newSession(account, origin),
          );
          json(res, { ok: true }, 201);
          return;
        }
        fail(405, "Method not allowed.");
      }
      if (requireAdmin && !store.adminSetupComplete())
        fail(503, "Administrator setup is pending. Open /setup to continue.");
      const raw = req.headers.cookie
        ?.split(";")
        .map((p) => p.trim())
        .find((p) =>
          p.startsWith(
            `${selected || origin === deployment.gatherOrigin ? "__Host-events_session" : "events_session"}=`,
          ),
        )
        ?.split("=")[1];
      const authStarted = performance.now();
      let homeAsset;
      let session = store.session(raw, origin, !selected);
      if (replacement && session) {
        const proof = store.get(
          "passwordless-session",
          session.token,
          "platform",
        );
        if (
          session.role === "guest" ||
          (session.role === "host" &&
            (!store.one(
              "SELECT id FROM users WHERE id=? AND household=? AND role='host'",
              session.user,
              session.household,
            ) ||
              store.get("host-membership", session.user, session.household)
                ?.enabled === false ||
              (proof && proof.provider !== "host-account"))) ||
          (session.role === "family" &&
            !store.one(
              "SELECT id FROM family_members WHERE id=? AND household=? AND disabled=0",
              session.user,
              session.household,
            ))
        )
          session = null;
      }
      // Revalidate Firebase authority on every existing host session before
      // servicing private data, session renewal, or cross-origin handoff.
      // Firebase disable/delete/revoke overrides the long-lived Gather cookie.
      if (hostFirebaseEnabled(env) && session?.role === "host") {
        const proof = store.get(
          "passwordless-session",
          session.token,
          "platform",
        );
        const fallback =
          proof?.adminFallback === true &&
          store.get("platform-access", session.user, "platform")?.email ===
            store.one("SELECT email FROM users WHERE id=?", session.user)
              ?.email;
        if (!fallback) {
          // Read the public template while Firebase checks the session. Keep
          // authorization ahead of private rendering and handle any asset error
          // after the account check has completed.
          if (replacement && method === "GET" && path === "/") {
            homeAsset = Promise.resolve().then(() => readAsset("index.html"));
            homeAsset.catch(() => {});
          }
          const active = await validFirebaseHostSession(store, session, env, {
            fetcher: firebaseFetcher || fetch,
          });
          if (!active) {
            revokeUserSessions(store, session.user);
            session = null;
            cookie(res, null);
          }
        }
      }
      if (
        session?.role === "family" &&
        passwordlessEnabled(env) &&
        store.one(
          "SELECT role FROM family_members WHERE id=? AND household=?",
          session.user,
          session.household,
        )?.role === "kid" &&
        centralMemberForActor(store, session)?.role !== "kid"
      )
        session = null;
      if (session && !validPasswordlessSession(store, session)) {
        if (replacement) {
          session = null;
          cookie(res, null);
        } else fail(401, "Please sign in again.");
      }
      if (
        selected &&
        session &&
        (session.role === "admin" ||
          (session.role === "guest"
            ? store.one(
                "SELECT entry_household FROM guest_identity_sessions WHERE token=?",
                session.token,
              )?.entry_household !== selected.id
            : session.household !== selected.id))
      )
        fail(403, "This account is not available at this household address.");
      // An interrupted app launch or background read may never deliver its
      // replacement cookie. Keep remembered host credentials on passive reads.
      const passiveHostRead =
        replacement &&
        session?.role === "host" &&
        method === "GET" &&
        path !== "/api/session";
      const renewed = refreshDeviceSession(store, session, raw, origin, {
        rotate: !passiveHostRead,
      });
      if (renewed) {
        session = renewed.session;
        cookie(res, renewed.auth);
      }
      const newSession = (account) => {
        if (
          !account.passwordless &&
          passwordlessEnabled(env) &&
          account.role === "family" &&
          store.one("SELECT role FROM family_members WHERE id=?", account.user)
            ?.role === "kid" &&
          centralMemberForActor(store, account)?.role !== "kid"
        )
          fail(403, "A guardian must enable this child’s sign-in first.");
        const key = account.user
          ? "user:" + account.user
          : account.identity
            ? "person:" + account.identity
            : "";
        if (
          !account.passwordless &&
          passwordlessEnabled(env) &&
          env.PASSWORDLESS_RETIRE_LEGACY_APPROVED === "true" &&
          key &&
          store.get("passwordless-activation", key, "platform") &&
          !platformAdministrator(store, account)
        )
          fail(
            403,
            "Use a temporary sign-in link or administrator-assisted recovery.",
          );
        if (
          hostSignupEnabled(env) &&
          account.role === "host" &&
          !account.passwordless &&
          !platformAdministrator(store, account) &&
          store.one(
            "SELECT id FROM users WHERE id=? AND role='host'",
            account.user,
          )
        )
          return persistentHostSession(store, account, origin);
        return store.newSession(account, origin);
      };
      const requireRole = (role) => {
        if (!session) fail(401, "Please sign in.");
        if (replacement && role === "host") {
          if (
            session.role !== "host" ||
            !store.one(
              "SELECT id FROM users WHERE id=? AND household=? AND role='host'",
              session.user,
              session.household,
            )
          )
            fail(403, "An explicitly approved adult host account is required.");
          if (!isolatedAddressBook(store, session.household))
            fail(
              503,
              "An administrator must prepare this household's Address Book transition.",
            );
        }
        if (role === "host" && ["host", "family"].includes(session.role)) {
          if (!manager(familyMember(store, session)))
            fail(403, "Household content requires an owner or administrator.");
          return;
        }
        if (role === "admin") {
          if (!platformAdministrator(store, session))
            fail(403, "Administrator password confirmation is required.");
          return;
        }
        if (session.role !== role)
          fail(403, "This action is not available to your account.");
      };
      if (displayAsset && displayAsset[0] !== "card-library") {
        requireRole("host");
        const [scope, household, source, ...rest] = displayAsset;
        const [recordId, slot, hash] =
          source === "event" ? rest : [null, ...rest];
        if (
          method !== "GET" ||
          scope !== "host" ||
          household !== session.household ||
          !["household", "event"].includes(source) ||
          rest.length !== (source === "event" ? 3 : 2)
        )
          fail(404, "Image not found.");
        const record =
          source === "event"
            ? store.get("event", recordId, household)
            : store.household(household);
        sendDisplayMedia(req, res, record, slot, hash);
        return;
      }
      const owned = (kind, key) => {
        const item = store.get(kind, key, session.household);
        if (!item) fail(404, "Record not found.");
        return item;
      };
      const authLimit = (scope, input) => {
        // Trust the TCP peer, not attacker-controlled forwarding headers. Configure a trusted edge before Internet use.
        store.limit(`ip:${scope}:${req.socket.remoteAddress}`, 30);
        store.limit(`account:${scope}:${sha256Hex(input)}`, 10);
      };
      const templates = (compact, household) => {
        const owned = household
          ? store.list("private-template", household)
          : [];
        const keys = new Set(owned.map((record) => record.id));
        const summary = ({ id, name }) => ({ id, name });
        return [
          ...store
            .list("template", "platform")
            .map((record) => (compact ? summary(record) : record)),
          ...store
            .list("host-shared-template", "platform")
            .filter((record) => !keys.has(record.id))
            .map(summary),
          ...owned.map((record) => ({
            ...summary(record),
            privateTemplate: true,
          })),
        ];
      };
      const withContactSex = (contact) =>
        session.role === "host"
          ? {
              ...contact,
              sex: contactSex(store, session.household, contact.id),
            }
          : contact;
      const hostWorkspace = (household, compact = false) => ({
        personal:
          session.role === "host"
            ? replacement
              ? hostRosterProjection(store, session)
              : accountProjection(store, session)
            : null,
        guests: store
          .list("guest", household)
          .filter((g) => !g.deceased)
          .map((g) =>
            withContactSex(
              guestContact(store, g, household, undefined, replacement),
            ),
          ),
        ...(session.role === "host"
          ? {
              deceasedContacts: store
                .list("guest", household)
                .filter((guest) => guest.deceased)
                .map(withContactSex),
            }
          : {}),
        hostFamily: hostFamilyMembers(store, household),
        savedMenu: store.list("menu-saved", household),
        tableTemplates: store.list("table-template", household),
        eventTemplates: store
          .list("event-template", household)
          .map(({ id, name }) => ({ id, name })),
        addresses: store.list("address", household),
        templates: templates(compact, household),
      });
      const hostSnapshot = ({ workspace = true, compact = false } = {}) => {
        requireRole("host");
        const household = session.household;
        const rawHouse = store.household(household);
        const house = compact ? householdDisplay(rawHouse) : rawHouse;
        const defaults = compact ? platformDisplay() : platform();
        return {
          household: presentHousehold(house),
          receivedEvents:
            session.role === "host" &&
            !replacement &&
            !isolatedAddressBook(store, household)
              ? invitationsForIdentity(
                  store,
                  privateIdentity(store, session),
                ).events.filter((e) => e.invitingHousehold?.slug !== house.slug)
              : [],
          integrations: integrationCapabilities(store, env, household),
          events: store.list("event", household).map((record) => {
            const family = store.hostFamilyEvent(record, household);
            const e = compact
              ? displayMedia(
                  record,
                  "host/" + household + "/event/" + record.id,
                )
              : record;
            return {
              ...(compact ? safeEvent(e) : e),
              ...(replacement
                ? {
                    extraPages: eventPages(store, e, household).map(
                      pageMetadata,
                    ),
                  }
                : {}),
              invited: store.activeEventInvitees(record, household),
              members: family.members,
              response: family.response,
              menu: family.menu,
              totals: family.totals,
              ui: effectiveUI(store, house, e, defaults ?? {}),
            };
          }),
          ...(workspace ? hostWorkspace(household, compact) : {}),
          defaults: effectiveUI(store, undefined, undefined, defaults ?? {})
            .design,
          ui: effectiveUI(store, house, undefined, defaults ?? {}),
        };
      };
      const adminSnapshot = (compact = false) => ({
        approvals: store.all("SELECT email,created FROM approvals"),
        ...(!compact ? { templates: store.list("template", "platform") } : {}),
        deletions: store.all(
          "SELECT household,email,label,phase,error FROM household_deletions WHERE phase!='scheduled'",
        ),
        hosts: store
          .all("SELECT id,email,household FROM users WHERE role='host'")
          .map((host) => ({
            ...host,
            householdName: store.household(host.household)?.name,
            subdomain: store.household(host.household)?.subdomain,
            householdVersion: store.household(host.household)?.version,
            logoRequested:
              store.household(host.household)?.logoRequested === true,
            platformAdmin: platformAdministrator(store, {
              user: host.id,
              household: host.household,
              role: "host",
            }),
          })),
      });
      const sessionSnapshot = (compact = false) =>
        session
          ? {
              adminStepUpAvailable:
                adminSessionRestricted(store, session) &&
                platformAdministrator(store, {
                  ...session,
                  token: undefined,
                }),
              passwordless: !!store.get(
                "passwordless-session",
                session.token,
                "platform",
              ),
              role:
                !replacement && ["host", "family"].includes(session.role)
                  ? manager(familyMember(store, session))
                    ? "host"
                    : "family"
                  : session.role,
              platformAdmin: platformAdministrator(store, session),
              administratorInheritance: administratorInheritance(
                store,
                session,
              ),
              householdRole: ["host", "family"].includes(session.role)
                ? familyMember(store, session).role
                : null,
              household: session.household
                ? session.role === "guest"
                  ? store.publicHousehold(
                      guestBrandHousehold(store, session).slug,
                    )
                  : ["host", "family"].includes(session.role) &&
                      !manager(familyMember(store, session))
                    ? store.publicHousehold(
                        store.household(session.household).slug,
                      )
                    : compact
                      ? {
                          id: session.household,
                          slug: store.household(session.household).slug,
                        }
                      : presentHousehold(store.household(session.household))
                : null,
            }
          : { role: null };
      // HTML-first Home reuses the same authorized startup snapshot the app
      // normally fetches. A single request validates the session and returns
      // both readable content and its hydration data, without a second Firebase
      // validation or /api/startup call after the browser downloads JavaScript.
      if (replacement && method === "GET" && path === "/") {
        const snapshotStarted = performance.now();
        const current = sessionSnapshot(true);
        const ui = effectiveUI(store, undefined, undefined, platformDisplay());
        const snapshot = {
          setup: setupStatus(),
          config: authConfiguration(),
          session: current,
          ui,
          household: publicHousehold(ui, true),
          ...(current.role === "host"
            ? { host: hostSnapshot({ workspace: false, compact: true }) }
            : {}),
        };
        if (current.role === "host")
          snapshot.revision = startupRevision(snapshot);
        if (current.role === "family")
          snapshot.family = familyWorkspace(
            store,
            familyMember(store, session),
          );
        const data = snapshot.host || snapshot.family;
        // A signed-in event link selects only from the authenticated household
        // projection. The URL parameter by itself never grants admission.
        const event = snapshot.host?.events.find(
          (entry) => entry.id === url.searchParams.get("event"),
        );
        if (event) snapshot.hostEvent = event.id;
        const template = await (homeAsset || readAsset("index.html"));
        const content = initialDocument(
          template.toString(),
          snapshot,
          data
            ? {
                kind: event ? "host-event" : current.role,
                data,
                session: current,
                event,
              }
            : {},
        );
        res.setHeader(
          "Server-Timing",
          `auth;dur=${(snapshotStarted - authStarted).toFixed(1)}, snapshot;dur=${(performance.now() - snapshotStarted).toFixed(1)}`,
        );
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(content);
        return;
      }
      if (startup) {
        const snapshotStarted = performance.now();
        const compact = replacement && url.searchParams.get("view") === "home";
        const current = sessionSnapshot(compact);
        const home =
          replacement &&
          current.role === "host" &&
          current.passwordless &&
          url.searchParams.get("home") === "1"
            ? accountHome(store, session, householdHosts, origin)
            : null;
        if (home && home !== origin) {
          json(res, { setup, config: authConfiguration(), home });
          return;
        }
        const ui = effectiveUI(
          store,
          undefined,
          undefined,
          compact ? platformDisplay() : undefined,
        );
        const payload = {
          setup,
          config: authConfiguration(),
          session: current,
          ui,
          household: publicHousehold(ui, compact),
          ...(current.role === "host" && !url.searchParams.has("sessionOnly")
            ? {
                host: hostSnapshot({
                  compact,
                  workspace:
                    !replacement ||
                    url.searchParams.get("view") !== "home" ||
                    url.searchParams.get("workspace") === "1",
                }),
              }
            : {}),
        };
        if (compact && current.role === "host") {
          payload.revision = startupRevision(payload);
        }
        res.setHeader(
          "Server-Timing",
          `auth;dur=${(snapshotStarted - authStarted).toFixed(1)}, snapshot;dur=${(performance.now() - snapshotStarted).toFixed(1)}`,
        );
        json(
          res,
          payload.revision && url.searchParams.get("seen") === payload.revision
            ? { unchanged: true, revision: payload.revision }
            : payload,
        );
        return;
      }
      if (
        replacement &&
        ["/api/sign-in", "/api/login"].includes(path) &&
        method === "POST"
      ) {
        if (path === "/api/sign-in")
          fail(410, "Use host email/password or Google sign-in.");
        await hostAuthAPI({
          path: "/api/host-auth/login",
          method,
          req,
          res,
          store,
          env,
          session,
          body,
          json,
          origin,
          selected,
          cookie,
          newSession,
        });
        return;
      }
      if (
        replacement &&
        path.startsWith("/api/personal") &&
        session?.role !== "host"
      )
        fail(403, "Host account settings are private.");
      if (
        replacement &&
        path.startsWith("/api/app/") &&
        path !== "/api/app/icon" &&
        session?.role !== "host"
      )
        fail(404, "Page not found.");
      if (
        await hostAuthAPI({
          path,
          method,
          req,
          res,
          store,
          env,
          session,
          body,
          json,
          origin,
          selected,
          cookie,
          newSession,
          hostVerificationSender,
          hostGoogleFetcher,
          firebaseFetcher,
        })
      )
        return;
      if (
        await weddingImportAPI({
          path,
          method,
          req,
          res,
          store,
          env,
          session,
          body,
          json,
          validateEvent: eventInput,
        })
      )
        return;
      if (
        await hostManagementAPI({
          path,
          method,
          req,
          res,
          store,
          env,
          session,
          body,
          json,
        })
      )
        return;
      if (
        await hostTransitionAPI({
          path,
          method,
          req,
          res,
          store,
          env,
          session,
          body,
          json,
        })
      )
        return;
      if (replacement && path === "/api/central/family") {
        requireRole("host");
        if (method !== "GET") fail(410, "Guest sign-in enrollment is retired.");
        json(res, { people: [] });
        return;
      }
      if (replacement && path === "/api/personal") {
        requireRole("host");
        if (method !== "GET") fail(405, "Method not allowed.");
        json(res, hostRosterProjection(store, session));
        return;
      }
      if (replacement && path === "/api/personal/family") {
        requireRole("host");
        if (method !== "PUT") fail(405, "Method not allowed.");
        json(
          res,
          saveHostRoster(store, session, await body(req), version(req)),
        );
        return;
      }
      const familyLogin = path.match(
        /^\/api\/public\/households\/([A-Za-z0-9_-]+)\/members\/login$/,
      );
      if (familyLogin && method === "POST") {
        const household = store.publicHousehold(familyLogin[1]);
        if (selected && selected.id !== household.id)
          fail(404, "Household unavailable.");
        const input = await body(req),
          login = text(input.login, 100, true).toLowerCase();
        authLimit("family-login", household.id + ":" + login);
        const member = store.one(
          "SELECT * FROM family_members WHERE household=? AND login=?",
          household.id,
          login,
        );
        const primary = member && passwordRecord(store, member.id);
        const valid = await checkPassword(
          input.password,
          primary?.password || member?.password,
        );
        if (!valid || !member || member.disabled)
          fail(401, "Unable to sign in with these details.");
        cookie(
          res,
          newSession({
            user: member.id,
            household: household.id,
            role: "family",
          }),
        );
        json(res, { ok: true });
        return;
      }
      if (
        await gatherAppAPI({
          session,
          path,
          method,
          req,
          res,
          store,
          env,
          origin,
          selected,
          json,
          readAsset,
        })
      )
        return;
      if (
        await eventPagesAPI({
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
        })
      )
        return;
      if (
        await recipientManagementAPI({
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
          validateGuest: guestInput,
        })
      )
        return;
      if (
        await publicInvitationsAPI({
          path,
          method,
          req,
          res,
          store,
          env,
          session,
          selected,
          requireRole,
          body,
          json,
        })
      )
        return;
      if (
        await hostSignupAPI({
          path,
          method,
          req,
          res,
          store,
          env,
          session,
          selected,
          body,
          json,
          origin,
          cookie,
          hostVerificationSender,
        })
      )
        return;
      if (
        await rsvpCardsAPI({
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
        })
      )
        return;
      if (
        await centralMembershipAPI({
          householdHosts,
          path,
          method,
          req,
          res,
          store,
          session,
          body,
          json,
          version,
          env,
          origin,
        })
      )
        return;
      if (
        await handoffAPI({
          canonicalOrigin,
          path,
          method,
          req,
          res,
          store,
          session,
          body,
          json,
          env,
          origin,
          householdHosts,
          selected,
          newSession,
          cookie,
        })
      )
        return;
      if (
        path === "/api/username-recovery" ||
        /^\/api\/host\/events\/[^/]+\/(reminders|evites)$/.test(path) ||
        /^\/api\/public\/evite-media\//.test(path) ||
        /^\/api\/host\/guests\/[^/]+\/sign-in-link$/.test(path) ||
        /^\/api\/personal\/phone\/(start|verify)$/.test(path)
      )
        fail(
          410,
          "Outbound messaging is no longer available. Use manual invitations or Recover Account.",
        );
      if (
        await firebaseRoutingAPI({
          path,
          method,
          req,
          res,
          store,
          session,
          body,
          json,
          env,
          origin,
          selected,
          householdHosts,
          canonicalOrigin,
        })
      )
        return;
      if (
        await firebaseAPI({
          path,
          method,
          req,
          res,
          store,
          session,
          body,
          json,
          env,
          origin,
          selected,
          householdHosts,
          cookie,
          newSession,
          firebaseFetcher,
        })
      )
        return;
      if (
        await accountRecoveryAPI({
          path,
          method,
          req,
          res,
          store,
          session,
          body,
          json,
        })
      )
        return;
      if (
        await passwordlessAPI({
          raw,
          path,
          method,
          req,
          res,
          store,
          session,
          body,
          json,
          env,
          origin,
          selected,
          householdHosts,
          cookie,
          newSession,
          effectiveUI,
        })
      )
        return;
      if (
        await guestAuthAPI({
          path,
          method,
          req,
          res,
          store,
          session,
          body,
          version,
          json,
          env,
          requireRole,
          cookie,
          newSession,
          canonicalOrigin,
          selected,
        })
      )
        return;
      if (
        await accountManagementAPI({
          path,
          method,
          req,
          res,
          store,
          session,
          body,
          version,
          json,
          env,
          canonicalOrigin,
        })
      )
        return;
      if (
        await personalAPI({
          path,
          method,
          req,
          res,
          store,
          session,
          body,
          version,
          json,
          env,
        })
      )
        return;
      if (path === "/api/sign-in" && method === "POST") {
        const input = await body(req),
          account = text(input.account, 200, true),
          secret = text(input.secret, 256, true, true);
        authLimit("sign-in", account.toLowerCase());
        if (account.includes("@")) {
          const user = store.one(
            "SELECT * FROM users WHERE email=?",
            account.toLowerCase(),
          );
          if (
            !(await checkPassword(secret, user?.password)) ||
            !user ||
            store.one(
              "SELECT disabled FROM family_members WHERE id=?",
              user?.id || "",
            )?.disabled ||
            (selected && user.role !== "host") ||
            (user.household && householdDeletionStarted(store, user.household))
          )
            fail(401, "Unable to sign in with these details.");
          if (selected && user.household !== selected.id) {
            const identity = privateIdentity(store, {
                ...user,
                user: user.id,
                role: "host",
              }),
              relation = invitationsForIdentity(store, identity).relations[0];
            if (!relation) fail(401, "Unable to sign in with these details.");
            cookie(
              res,
              newSession({
                household: relation.household,
                guest: relation.guest,
                role: "guest",
                identity,
                entryHousehold: selected.id,
              }),
            );
          } else {
            verifyPlatformLogin(store, user);
            cookie(
              res,
              newSession({
                user: user.id,
                household: user.household,
                role: user.role,
              }),
            );
          }
        } else {
          if (selected && !/^\d{4}$/.test(secret)) {
            const member = store.one(
              "SELECT * FROM family_members WHERE household=? AND login=?",
              selected.id,
              account.toLowerCase(),
            );
            const primary = member && passwordRecord(store, member.id);
            if (
              !member ||
              member.disabled ||
              !(await checkPassword(
                secret,
                primary?.password || member.password,
              ))
            )
              fail(401, "Unable to sign in with these details.");
            cookie(
              res,
              newSession({
                user: member.id,
                household: selected.id,
                role: "family",
              }),
            );
            json(res, { ok: true });
            return;
          }
          let proof = authenticateUsername(store, account, secret);
          if (!proof) {
            const candidates = accessCandidates(store, secret).filter(
              (r) =>
                !r.record.parent &&
                compareName([r.record.first, r.record.last].join(" ")) ===
                  compareName(account),
            );
            const ids = new Set(
              candidates.map(
                (r) => identityFor(store, r.record, r.household).id,
              ),
            );
            const needsSuffix = ids.size > 1;
            if (needsSuffix && !input.suffix && input.suffixProvided !== true) {
              json(res, { suffixRequired: true });
              return;
            }
            const qualified = needsSuffix
              ? candidates.filter(
                  (r) =>
                    compareName(r.record.suffix) ===
                    compareName(input.suffix || ""),
                )
              : candidates;
            const unique = new Set(
              qualified.map(
                (r) => identityFor(store, r.record, r.household).id,
              ),
            );
            if (unique.size === 1) {
              const relation = qualified[0],
                identity = identityFor(
                  store,
                  relation.record,
                  relation.household,
                ),
                method = registeredMethod(store, identity.id);
              if (method)
                fail(
                  401,
                  method === "private"
                    ? "Use your private sign-in link and verify your phone."
                    : method === "email"
                      ? "Use your registered email and password."
                      : "Use your registered username and Household ID.",
                );
              proof = { identity, relation };
            }
            if (!proof && ids.size > 1 && !input.suffix) {
              json(res, { suffixRequired: true });
              return;
            }
          }
          if (!proof) fail(401, "Unable to sign in with these details.");
          cookie(
            res,
            newSession({
              household: proof.relation.household,
              guest: proof.relation.guest,
              role: "guest",
              identity: proof.identity.id,
              entryHousehold: selected?.id || proof.relation.household,
            }),
          );
        }
        json(res, { ok: true });
        return;
      }
      if (
        await identityAPI({
          path,
          method,
          req,
          res,
          store,
          session,
          body,
          version,
          json,
          requireRole,
        })
      )
        return;
      if (
        await familyAPI({
          path,
          method,
          req,
          res,
          store,
          session,
          body,
          version,
          json,
          env,
        })
      )
        return;
      const recover = path.match(/^\/api\/admin\/hosts\/([\w-]+)\/recover$/);
      if (recover && method === "POST") {
        requireRole("admin");
        const input = await body(req),
          admin = passwordRecord(store, session.user),
          host = store.one(
            "SELECT id,email,household FROM users WHERE id=? AND role='host'",
            recover[1],
          );
        if (
          !host ||
          input.confirmEmail !== host.email ||
          !(await checkPassword(input.adminPassword, admin?.password))
        )
          fail(403, "Unable to confirm account recovery.");
        if (input.password !== input.confirmPassword)
          fail(400, "The passwords must match.");
        const password = await hashPassword(input.password),
          owner = familyOwner(store, host.household) || host.id;
        store.transaction(() => {
          assertInheritanceTarget(store, session, owner, host.household);
          if (!platformAdministrator(store, session))
            fail(403, "Administrator authorization changed.");
          store.run("UPDATE users SET password=? WHERE id=?", password, owner);
          store.run(
            "UPDATE family_members SET password=?,version=version+1 WHERE id=?",
            password,
            owner,
          );
          revokeUserSessions(store, owner);
        });
        json(res, { ok: true });
        return;
      }
      if (
        await featureAPI({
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
          validateEvent: eventInput,
          validateInvited: eventInvitations,
          env,
        })
      )
        return;
      if (path === "/api/session" && method === "GET") {
        json(res, sessionSnapshot());
        return;
      }
      if (path === "/api/register" && method === "POST") {
        if (hostSignupEnabled(env))
          fail(
            403,
            "Use your administrator-issued signup invitation and verify email ownership.",
          );
        if (selected) fail(403, "Create host accounts on the main platform.");
        const input = await body(req);
        authLimit("register", String(input.email).toLowerCase());
        const account = await store.register(input, (account) =>
          initializeHostPersonal(store, account, input),
        );
        cookie(res, store.newSession(account, origin));
        json(res, { ok: true }, 201);
        return;
      }
      if (path === "/api/login" && method === "POST") {
        const input = await body(req),
          address = email(input.email);
        authLimit("login", address);
        const user = userByEmail(store, address);
        const valid = await checkPassword(input.password, user?.password);
        if (
          !valid ||
          !user ||
          store.one(
            "SELECT disabled FROM family_members WHERE id=?",
            user?.id || "",
          )?.disabled ||
          (user.household && householdDeletionStarted(store, user.household))
        )
          fail(401, "Unable to sign in with these details.");
        if (
          selected &&
          (user.role !== "host" || user.household !== selected.id)
        )
          fail(401, "Unable to sign in with these details.");
        verifyPlatformLogin(store, user);
        cookie(
          res,
          newSession({
            user: user.id,
            household: user.household,
            role: user.role,
          }),
        );
        json(res, { ok: true });
        return;
      }
      if (path === "/api/logout" && method === "POST") {
        revokeCurrentDevice(store, session);
        cookie(res, null);
        json(res, { ok: true });
        return;
      }
      if (path === "/api/public/context" && method === "GET") {
        json(res, {
          household: selected ? publicHousehold(effectiveUI(store)) : null,
        });
        return;
      }

      if (path === "/api/subdomains" && method === "GET") {
        store.limit(`availability:${req.socket.remoteAddress}`, 120);
        const fromName = url.searchParams.has("householdName");
        const base = fromName
          ? suggestLabel(
              (url.searchParams.get("householdName") || "").slice(0, 100),
            )
          : url.searchParams.get("name");
        const name = fromName ? store.availableNameLabel(base) || base : base;
        json(res, {
          available: store.domainAvailable(
            name,
            fromName
              ? null
              : session?.role === "host"
                ? session.household
                : null,
          ),
          ...(fromName
            ? {
                suggested: name,
                hostname: name ? hostnameForLabel(name) : "",
                status: "pending",
              }
            : {}),
        });
        return;
      }
      const publicMatch = path.match(
        /^\/api\/public\/households\/([A-Za-z0-9_-]+)(\/(?:login|recognize|claim-code))?$/,
      );
      if (publicMatch) {
        const household = store.publicHousehold(publicMatch[1]);
        if (selected && selected.id !== household.id)
          fail(404, "This household address is unavailable.");
        if (method === "GET" && !publicMatch[2]) {
          json(res, {
            ...household,
            defaults: effectiveUI(store).design,
            ui: effectiveUI(store, store.household(household.id)),
          });
          return;
        }
        if (method === "POST" && publicMatch[2]) {
          const input = await body(req);
          authLimit(
            "guest",
            household.id + ":" + String(input.first) + ":" + String(input.last),
          );
          if (publicMatch[2] === "/claim-code") {
            claimPermanentCode(store, input, household.id);
            json(res, { ok: true });
            return;
          }
          const result = authenticateGuest(store, input);
          if (publicMatch[2] === "/recognize") {
            json(res, { suffixRequired: !!result?.suffixRequired });
            return;
          }
          if (!result?.relation)
            fail(
              401,
              "Unable to sign in with these details. Check your invite code with your host.",
            );
          cookie(
            res,
            newSession({
              household: result.relation.household,
              guest: result.relation.guest,
              role: "guest",
              identity: result.identity.id,
              entryHousehold: household.id,
            }),
          );
          json(res, { ok: true });
          return;
        }
      }

      if (path === "/api/host/administrator-inheritance" && method === "POST") {
        requireRole("host");
        json(
          res,
          await acceptAdministratorInheritance(store, session, await body(req)),
        );
        return;
      }
      if (path.startsWith("/api/admin")) {
        if (session && platformAdministrator(store, session))
          settleAdministratorInheritance(store);
        requireRole("admin");
        if (
          path === "/api/admin/family-relationships" &&
          ["GET", "POST"].includes(method)
        ) {
          json(
            res,
            familyRelationshipDirectory(
              store,
              method === "POST" ? await body(req) : null,
              undefined,
              session.household,
            ),
          );
          return;
        }
        if (
          path === "/api/admin/family-biography-archive" &&
          method === "GET"
        ) {
          json(res, familyHistory(store, session.household, true));
          return;
        }
        if (
          path === "/api/admin/administrator-inheritance" &&
          method === "POST"
        ) {
          json(
            res,
            await scheduleAdministratorInheritance(
              store,
              session,
              await body(req),
            ),
          );
          return;
        }
        const promote = path.match(
          /^\/api\/admin\/platform-access\/([a-zA-Z0-9-]+)$/,
        );
        if (promote && method === "POST") {
          json(
            res,
            await grantPlatformAccess(
              store,
              session,
              promote[1],
              await body(req),
            ),
          );
          return;
        }
        const rename = path.match(
          /^\/api\/admin\/households\/([a-zA-Z0-9-]+)\/identity$/,
        );
        if (rename && method === "PUT") {
          const input = await body(req);
          store.limit("household-rename:" + session.user, 10);
          const actor = passwordRecord(store, session.user);
          if (!(await checkPassword(input.password, actor?.password)))
            fail(403, "Confirm your current password.");
          json(
            res,
            presentHousehold(
              store.transaction(() => {
                assertInheritanceTarget(store, session, null, rename[1]);
                const record = store.renameHousehold(
                  rename[1],
                  input,
                  version(req),
                );
                renamePersonalHousehold(store, rename[1], record.name);
                return record;
              }),
            ),
          );
          return;
        }
        if (path === "/api/admin" && method === "GET") {
          json(
            res,
            adminSnapshot(
              replacement && url.searchParams.get("view") === "home",
            ),
          );
          return;
        }
        if (path === "/api/admin/approvals" && method === "POST") {
          const input = await body(req),
            address = email(input.email);
          if (store.one("SELECT id FROM users WHERE email=?", address))
            fail(409, "That account already exists.");
          store.run(
            "INSERT OR IGNORE INTO approvals VALUES(?,?)",
            address,
            new Date().toISOString(),
          );
          json(res, { ok: true }, 201);
          return;
        }
        if (path === "/api/admin/approvals" && method === "DELETE") {
          store.run(
            "DELETE FROM approvals WHERE email=?",
            email((await body(req)).email),
          );
          json(res, { ok: true });
          return;
        }
      }
      if (path === "/api/templates" && method === "GET") {
        if (!session) fail(401, "Please sign in.");
        json(res, store.list("template", "platform"));
        return;
      }
      if (path === "/api/host/workspace" && method === "GET") {
        requireRole("host");
        json(res, hostWorkspace(session.household, replacement));
        return;
      }
      if (path === "/api/host" && method === "GET") {
        json(
          res,
          hostSnapshot({
            compact: replacement && url.searchParams.get("view") === "home",
          }),
        );
        return;
      }
      if (path.startsWith("/api/host")) {
        requireRole("host");
        const household = session.household;
        if (
          path === "/api/host/family-member-photo" &&
          ["GET", "PUT"].includes(method)
        ) {
          if (session.role !== "host") fail(403, "Host access is required.");
          json(
            res,
            familyMemberPhoto(
              store,
              url.searchParams.get("member"),
              platformAdministrator(store, session) ? null : session.household,
              method === "PUT" ? await body(req) : null,
              method === "PUT" ? version(req) : undefined,
            ),
          );
          return;
        }
        if (
          path === "/api/host/family-relationships" &&
          ["GET", "POST"].includes(method)
        ) {
          if (session.role !== "host") fail(403, "Host access is required.");
          json(
            res,
            familyRelationshipDirectory(
              store,
              method === "POST" ? await body(req) : null,
              session.household,
            ),
          );
          return;
        }
        if (path === "/api/host/family-biography-archive" && method === "GET") {
          if (session.role !== "host") fail(403, "Host access is required.");
          json(res, familyHistory(store, session.household));
          return;
        }
        if (
          path === "/api/host/family-biography" &&
          ["GET", "PUT"].includes(method)
        ) {
          if (method === "GET") {
            json(
              res,
              store.get("family-biography", household, "platform") || {
                version: 0,
                content: [],
              },
            );
          } else {
            const input = await body(req);
            let content;
            try {
              content = informationInput(input.content);
            } catch {
              fail(400, "Check the family biography content.");
            }
            const priorAddresses = text(input.priorAddresses ?? "", 20000)
              .split("\n")
              .filter((line) => line.trim())
              .map((line) => {
                const divider = line.indexOf("|");
                return {
                  movedIn:
                    divider < 0
                      ? ""
                      : familyMoveDate(line.slice(0, divider).trim()),
                  address: text(
                    divider < 0 ? line : line.slice(divider + 1),
                    500,
                    true,
                  ),
                };
              });
            if (priorAddresses.length > 200)
              fail(400, "Enter at most 200 prior addresses.");
            json(
              res,
              store.transaction(() => {
                const current = store.get(
                  "family-biography",
                  household,
                  "platform",
                );
                if ((current?.version || 0) !== version(req))
                  fail(409, "Family biography changed. Reload before saving.");
                return store.put(
                  "family-biography",
                  household,
                  "platform",
                  {
                    name: store.household(household)?.name || "",
                    content,
                    priorAddresses,
                  },
                  current?.version,
                );
              }),
            );
          }
          return;
        }
        if (
          path === "/api/host/integrations/anylist" &&
          ["GET", "POST"].includes(method)
        ) {
          if (integrationHousehold(store, env) !== household)
            fail(403, "This integration is unavailable.");
          json(
            res,
            method === "POST"
              ? await startAnyListSync(
                  store,
                  env,
                  household,
                  fetch,
                  req.headers["content-type"]
                    ? (await body(req)).mode || "pull"
                    : "pull",
                )
              : syncStatus(store, household),
            method === "POST" ? 202 : 200,
          );
          return;
        }
        if (path === "/api/host/household" && method === "PUT") {
          const input = await body(req);
          json(
            res,
            presentHousehold(
              store.transaction(() => {
                const saved = store.updateHousehold(
                  household,
                  {
                    ...input,
                    ui:
                      input.ui === undefined
                        ? store.household(household)?.ui || {}
                        : hostUI(input.ui, store.household(household)?.ui),
                  },
                  version(req),
                );
                if (input.personal && replacement)
                  saveHostRoster(
                    store,
                    session,
                    input.personal,
                    input.personalVersion,
                  );
                else if (input.personal)
                  savePersonalProfile(
                    store,
                    session,
                    input.personal,
                    input.personalVersion,
                  );
                return saved;
              }),
            ),
          );
          return;
        }
        if (path === "/api/host/qr" && method === "GET") {
          let link = householdLink(
            store.household(household),
            canonicalOrigin,
            householdHosts,
          );
          if (replacement) {
            const event = owned("event", url.searchParams.get("event"));
            link = new URL(
              "/event/" + publicEventReference(store, household, event.id),
              link,
            ).href;
          }

          res.writeHead(200, {
            "Content-Type": "image/svg+xml",
            "Content-Disposition": 'inline; filename="household-qr.svg"',
          });
          res.end(
            await QRCode.toString(link, {
              type: "svg",
              margin: 4,
              errorCorrectionLevel: "M",
            }),
          );
          return;
        }
        const ownFamilyRSVP = path.match(
          /^\/api\/host\/events\/([a-zA-Z0-9-]+)\/family-rsvp$/,
        );
        if (ownFamilyRSVP && ["GET", "PUT"].includes(method)) {
          const event = owned("event", ownFamilyRSVP[1]);
          json(
            res,
            method === "GET"
              ? store.hostFamilyEvent(event, household)
              : store.saveResponse(
                  event,
                  { household, guest: "host-family" },
                  await body(req),
                  { hostFamily: true, partial: true, allowClosed: true },
                ),
          );
          return;
        }
        const manualRSVP = path.match(
          /^\/api\/host\/events\/([a-zA-Z0-9-]+)\/rsvp\/([a-zA-Z0-9-]+)$/,
        );
        if (manualRSVP && ["GET", "PUT"].includes(method)) {
          const event = owned("event", manualRSVP[1]),
            person = owned("guest", manualRSVP[2]);
          if (person.deceased || !event.invited.includes(person.id))
            fail(404, "Invitation not found.");
          const adult = person.parent ? owned("guest", person.parent) : person;
          if (!store.canRSVP(event, household, adult.id))
            fail(404, "Invitation not found.");
          const subject = { household, guest: adult.id };
          json(
            res,
            method === "GET"
              ? addressEvent(store, event, subject)
              : saveAddressResponse(
                  store,
                  event,
                  subject,
                  await body(req),
                  env,
                  { allowClosed: true, notify: false },
                ),
          );
          return;
        }
        const match = path.match(
          /^\/api\/host\/(guests|addresses|events)(?:\/([a-zA-Z0-9-]+))?(\/dashboard)?$/,
        );
        if (match) {
          const kind = {
              guests: "guest",
              addresses: "address",
              events: "event",
            }[match[1]],
            key = match[2],
            existing = key ? owned(kind, key) : null;
          if (kind === "guest" && existing?.deceased && session.role !== "host")
            fail(404, "Record not found.");
          if (method === "GET" && kind === "event" && match[3]) {
            const guests = store
              .list("guest", household)
              .filter((g) => !g.deceased && existing.invited.includes(g.id));
            const addresses = new Set(
              guests.map((g) => g.address).filter(Boolean),
            );
            json(res, {
              event: {
                ...existing,
                invited: store.activeEventInvitees(existing, household),
              },
              totals: store.totals(existing, household),
              guests: replacement
                ? guests.map((guest) =>
                    guestContact(store, guest, household, undefined, true),
                  )
                : guests,
              hostFamily: store.invitedHostFamily(existing, household),
              inviters: existing.inviterAssignments
                ? hostFamilyMembers(store, household)
                : [],
              familyNotes:
                store.get(
                  "host-family-roster",
                  "family:" + household,
                  household,
                )?.notes || "",
              addresses: store
                .list("address", household)
                .filter((a) => addresses.has(a.id)),
              responders: store
                .eventRSVPAdults(existing, household)
                .map(({ id, first, last, suffix }) => ({
                  id,
                  first,
                  last,
                  suffix,
                })),
              responses: store.eventResponses(existing, household),
              menu: store.menuView(existing, household),
            });
            return;
          }
          if (
            (method === "POST" && !key) ||
            (method === "PUT" && key && !match[3])
          ) {
            const input = await body(req),
              record =
                kind === "guest"
                  ? null
                  : kind === "address"
                    ? addressInput(input, existing || {})
                    : eventInput(input, store, household, existing);
            const saved = store.transaction(() => {
              let nextRecord = record;
              if (kind === "guest") {
                if (
                  (input.deceased !== undefined || existing?.deceased) &&
                  session.role !== "host"
                )
                  fail(403, "Only the host can edit this status.");
                let address = input.address;
                if (input.addressDraft)
                  address = saveAddressDraft(
                    store,
                    household,
                    input.addressDraft,
                  );
                nextRecord = guestInput(
                  { ...input, address },
                  store,
                  household,
                  existing,
                );
              }
              const saved = store.put(
                kind,
                key || id(),
                household,
                nextRecord,
                key ? version(req) : undefined,
              );
              if (kind === "guest") {
                if (input.sex !== undefined) {
                  if (session.role !== "host")
                    fail(403, "Only the host can edit this field.");
                  saveContactSex(store, household, saved.id, input.sex);
                }
                if (saved.deceased) {
                  store.run(
                    "DELETE FROM sessions WHERE household=? AND guest=?",
                    household,
                    saved.id,
                  );
                  for (const grant of store.list(
                    "invitation-rsvp-grant",
                    household,
                  ))
                    if (grant.guest === saved.id)
                      store.remove(
                        "invitation-rsvp-grant",
                        grant.id,
                        household,
                        grant.version,
                      );
                  return saved;
                }
                if (!isolatedAddressBook(store, household))
                  identityFor(store, saved, household);
                if (input.matchTicket) {
                  if (isolatedAddressBook(store, household)) {
                    if (session.role !== "host" || existing)
                      fail(403, "Confirm a match while adding a new contact.");
                    linkIndependentGuest(
                      store,
                      household,
                      saved,
                      input.matchTicket,
                    );
                  } else
                    requestGuestLink(
                      store,
                      household,
                      saved,
                      input.matchTicket,
                    );
                }
                const contact = guestContact(
                  store,
                  saved,
                  household,
                  existing,
                  replacement,
                );
                autoAssociateContact(store, saved, household);
                return guestContact(
                  store,
                  saved,
                  household,
                  existing,
                  replacement,
                );
              }
              return saved;
            });
            json(
              res,
              kind === "guest" ? withContactSex(saved) : saved,
              key ? 200 : 201,
            );
            return;
          }
          if (method === "DELETE" && key && !match[3]) {
            store.transaction(() => {
              if (kind === "guest") {
                if (
                  store
                    .list("guest", household)
                    .some((g) => g.parent === key) ||
                  store
                    .list("event", household)
                    .some((e) => e.invited.includes(key))
                )
                  fail(
                    409,
                    "Remove this guest’s children and event invitations first.",
                  );
                store.run(
                  "DELETE FROM sessions WHERE household=? AND guest=?",
                  household,
                  key,
                );
              }
              if (
                kind === "address" &&
                store.list("guest", household).some((g) => g.address === key)
              )
                fail(409, "Unassign this address from guests first.");
              store.remove(kind, key, household, version(req));
              if (kind === "guest") saveContactSex(store, household, key, "");
              if (kind === "guest")
                store.run(
                  "DELETE FROM guest_access_links WHERE household=? AND guest=?",
                  household,
                  key,
                );
              if (kind === "guest")
                store.run(
                  "DELETE FROM guest_identity_history WHERE household=? AND guest=?",
                  household,
                  key,
                );
              if (kind === "guest")
                store.run(
                  "DELETE FROM guest_identity_links WHERE household=? AND guest=?",
                  household,
                  key,
                );
              if (kind === "event") cancelReminders(store, household, key);
              if (kind === "event")
                for (const r of store
                  .list("response", household)
                  .filter((r) => r.event === key))
                  store.remove("response", r.id, household, r.version);
            });
            json(res, { ok: true });
            return;
          }
        }
      }
      if (path.startsWith("/api/guest")) {
        requireRole("guest");
        if (path === "/api/guest" && method === "GET") {
          const view = invitationView(store, session),
            central = accountProjection(store, session),
            guest = session.guest
              ? store.get("guest", session.guest, session.household)
              : { id: central.self, ...central.person, suffix: "" },
            universal =
              !!store.get("passwordless-session", session.token, "platform") &&
              universalEnabled(env),
            entry =
              universal || !session.household
                ? null
                : guestBrandHousehold(store, session).id;
          json(res, {
            household: entry
              ? store.publicHousehold(store.household(entry).slug)
              : {
                  id: "universal",
                  name: "Gather",
                  slug: "gather",
                  logo: "",
                  design: {},
                },
            guest: {
              id: guest.id,
              first: guest.first,
              last: guest.last,
              suffix: guest.suffix,
            },
            events: view.events,
            personal: central,
            defaults: effectiveUI(store).design,
            ui: entry
              ? effectiveUI(store, store.household(entry))
              : effectiveUI(store),
          });
          return;
        }
        const match = path.match(
          /^\/api\/guest\/events\/([a-zA-Z0-9-]+)\/rsvp$/,
        );
        if (match && method === "PUT") {
          const input = await body(req),
            view = invitationView(store, session),
            relation = view.relations.find(
              (link) =>
                (!input.guestEntry || link.guest === input.guestEntry) &&
                store.canRSVP(
                  store.get("event", match[1], link.household),
                  link.household,
                  link.guest,
                ),
            );
          if (!relation) fail(404, "Event not found.");
          const event = store.get("event", match[1], relation.household);
          json(
            res,
            saveAddressResponse(
              store,
              event,
              { household: relation.household, guest: relation.guest },
              input,
              env,
            ),
          );
          return;
        }
      }
      fail(404, "Page not found.");
    } catch (error) {
      if (!(error instanceof Problem))
        logger.error("Request failed:", error.code || error.name); // Never log submitted names, passwords or bodies.
      if (
        !res.headersSent &&
        householdHostname &&
        req.method === "GET" &&
        !req.url.startsWith("/api/")
      ) {
        res.writeHead(error.status || 500, {
          "Content-Type": "text/html; charset=utf-8",
        });
        res.end(
          "<!doctype html><html lang=en><meta name=viewport content='width=device-width, initial-scale=1'><title>Household unavailable</title><h1>This household address is unavailable.</h1><p>Please check the link with your host.</p></html>",
        );
      } else if (!res.headersSent)
        json(
          res,
          {
            error:
              error instanceof Problem
                ? error.message
                : "Something went wrong. Please try again.",
          },
          error.status || 500,
        );
      else res.end();
    }
  };
}
