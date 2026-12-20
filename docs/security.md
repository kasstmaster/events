## Host-owned replacement security boundary

The consolidated ticket supersedes the legacy central guest/Firebase design below
when both replacement flags are enabled. See [host-owned invitations](host-owned-invitations.md)
for activation/cutover safeguards and provider prerequisites. Host authentication
requires Google identity verification or independently verified email plus an
administrator-issued one-use invitation. Adult manager approval is explicit.
Persistent device credentials rotate and remain immediately revocable; system-admin
elevation is separately password protected and short-lived. OAuth email equality
never silently links an existing password account.

Independent host books retain historical central rows but cannot use them for
matching/propagation/authority. Public event data is allowlisted; RSVP uses strong
host/event/recipient capabilities and the existing transactional engine. Individual
private pages require separate hashed, revocable grants and current authorization.
Old guest/Firebase/messaging routes cannot be alternative authentication paths in
replacement mode. Production flags, schemas, migrations and data remain unchanged.
Tests use only synthetic data and mocked providers; actual provider/native-device
acceptance and authoritative wedding export remain external prerequisites.

Home's no-store startup response includes the host snapshot only after the same
session, Firebase account-status, role, and household checks used by the host
API. Firebase account status is checked once for that request, and subsequent
protected reads and mutations still validate independently. Public invitation
reads use only the allowlisted event projection. Private-page hydration requires
the individual grant after public content renders.

Firebase ID-token decoding, signature verification and provider account lookup
share `server/firebase-token.js`. Each caller maintains its own signing-key
cache and applies its existing project, sign-in provider, claim, account,
and activation rules before granting any Gather access.

The shared household-deletion check treats scheduled deletions and deletions
in progress differently. Session cleanup reuses the same removal of session,
origin, and guest identity links; callers still own proof removal, transaction
boundaries, and authorization. Record digest helpers preserve existing encodings
and inputs, including AnyList contact revisions.

# Security boundaries and release prerequisites

This is a new application in `kasstmaster/events`. It does not read, migrate, write to or deploy the existing Meyers Gatherings site or its private data repository. The reference informed adult-level RSVPs, child association, declined attendance, menu claims and deadline behavior; its codebase was not copied.

## Trust boundaries

- Administrators approve host email addresses and manage shared templates and platform page defaults only. They cannot edit individual households or events. Only administrators can edit interface wording/layout; hosts can edit their own content and scoped formatting. Read-only guest previews exclude private contacts, notes and responses; the deletion summary returns scoped counts and confirmation identifiers, not guest databases. Browser administrator setup requires an owner-configured `ADMIN_SETUP_TOKEN` secret, never a default password or public first-user ownership claim. The optional bootstrap CLI remains available to operators.
- Hosts own one household each, with reusable guests, addresses and independent events. Record access includes both the record ID and the authenticated household. A record ID from another tenant produces no usable private data.
- Guests receive only events inviting their adult ID, the invited children associated with that adult, their address group’s permitted attendance answers and their own claims, aggregate attendance counts and menu availability. Other names, household addresses and RSVP details are excluded.
- Public household links return only household ID/slug, display name and login design. Treat those branding settings as public. A stable QR is a navigation link, not an authentication credential.
- Images are administrator/host-provided raster data URLs. They are not uploaded to a third party. Event page and pop-up formatting uses bounded text runs with validated fonts, sizes, and alignments. The renderer escapes user text. Registry URLs are external navigation only; the server never fetches them. Registry links open with `noopener noreferrer`.
- Cookies, password hashes and sessions never appear in client API payloads or application logs. Request failures log only an error type/code, not request bodies. SQLite files and their containing directory must remain private.

Guest authentication requires matching adult names and a four-digit address code, shared by guests explicitly assigned to one household-scoped address record. A shared code proves address-group access, not individual identity; residents who know another resident’s name can act for that person. Maintain IP/name attempt limits and generic recognition errors. Identical first/last/suffix names within one group fail closed unless they are explicitly linked to the same identity. Children never sign in independently. Codes have 10,000 possible values, are assigned without replacement and retained after retirement; exhaustion stops new groups rather than reusing credentials. No-address guests receive separate fallback codes. Address text edits preserve the code; moving a guest changes its credential and revokes existing identity sessions. Legacy individual aliases survive only until that guest moves, and are never copied to linked entries in another household.

Guest event payloads may include explicitly invited adults/children sharing the authenticated entry’s address and their attendance answers, with separate response versions. They exclude other-address guests, their responses, contacts, phone numbers and notes. Address-wide RSVP commits are atomic; blank/omitted people remain unchanged, including claims/custom items, and stale affected responses reject the whole mutation. Event invitations and designated-adult rules still apply. Cross-host linking remains explicit and guest-approved; a host sees only its own address code. Undo restores identity membership without changing address credentials. Removed hosts do not invalidate other hosts’ guest identities or current address codes.

## Synchronization and consistency

SQLite transactions protect centralized state: Node uses WAL, while Cloudflare uses SQLite-backed Durable Object storage and synchronous native transactions. Large records use transactional ordered chunks; indexed lookup metadata stays in the main row. Host mutations use optimistic versions. Guest capacity is calculated from current committed responses inside an immediate transaction, with per-adult RSVP versions. Data persists without live browser sessions and reads are never backed by local storage. Polling has a 10-second latency and pauses during editing; offline writes are not queued or replayed.

The server uses UTC calendar dates for deadline enforcement. Every guest RSVP mutation after the deadline is disallowed, including attendance changes and claim reductions. Existing over-capacity claims are intentionally retained if the host lowers a menu target.

## Before any approved Internet deployment

1. Follow [Cloudflare deployment](cloudflare.md) for the selected Worker/SQLite-backed Durable Object setup, or for a separately approved Node server choose a domain, server and private durable database volume; set the exact HTTPS `APP_ORIGIN`, `NODE_ENV=production` and listener settings. Terminate TLS at a trusted edge and keep the database, bootstrap environment and filesystem backups private. The server sets Secure cookies and HSTS for HTTPS origins.
2. Use a supported Node.js 24 release and `npm ci` from the committed lockfile. Run both automated suites. No source rewrite or frontend secret injection is needed.
3. Provide a real administrator password securely; clear bootstrap variables after use. No email provider, verification service or automated mail workflow exists.
4. Configure access and rate limits at the trusted edge. The generic Node adapter uses the TCP peer address and intentionally ignores forwarded IP headers. The Cloudflare adapter uses the platform-provided `CF-Connecting-IP` and overwrites its private forwarding header at the edge. All clients behind one reverse proxy currently share its application-level IP limit (30 attempts per operation per 15 minutes); email/name-specific limits are separate (10). Do not blindly trust arbitrary `X-Forwarded-For`. Multi-replica or high-volume operation needs a reviewed trusted-proxy/rate-limit strategy.
5. Establish consistent SQLite backups and a tested restoration process. Use one writable server/database instance; do not give replicas independent database copies. Stored images make backups larger; consider an authorized tenant-scoped object store for larger installations.
6. Privately distribute mandatory guest codes before rollout. Existing name-only guest sessions are invalidated; no invitation, response or link is deleted. Household members have password-confirmed ownership transfer, recovery and immediate session revocation on password/disable/remove changes. Platform-assisted current-owner recovery requires administrator password and exact registered host-email confirmation. MFA and a comprehensive audit trail are not implemented.

These are documented deployment prerequisites, not an authorization to deploy. A saved configuration, build or local validation does not prove deployment. Deployment requires working access to the specifically selected Cloudflare account; do not touch the gatherings site. The `/setup` page is publicly reachable, but administrator creation requires a constant-time checked, owner-configured token of at least 32 characters and the exact application Origin. Attempts are persistently rate-limited. The password is scrypt-hashed server-side; no setup credentials are logged, returned, put in URLs or stored in browser storage. A transactional recheck and persistent completion marker enforce single-use setup, including across runtime restarts and concurrent submissions. Existing administrators close setup immediately. Delete the setup token after successful login. The legacy scrypt-hash bootstrap remains compatible and never overwrites an existing administrator.

## Household hostname boundaries

See [household subdomain security and rollout](household-subdomains.md). A validated hostname selects household data only after the events edge verifies a short-lived HMAC from the exact allowlisted gateway. The client cannot authenticate by setting a forwarding or household header. The gateway has one exact upstream and rejects redirects; mutation nonces prevent replay. Custom-host sessions are origin-bound and use host-only `__Host-events_session` Secure/HttpOnly/SameSite=Strict cookies. CSRF checks retain the browser's actual Origin and reject sibling household origins. Admin setup and registration remain canonical-only. Guest invitation checks and host tenant scoping remain server enforced. Reserved/retired names cannot be taken over; addresses are derived from the registration household name and cannot be changed by hosts, including through API calls. Display-name edits preserve their original claim; legacy retired labels remain unavailable. No DNS API access is exposed to hosts, no live synthetic fixtures are created, and no data is migrated.

Registration availability is a rate-limited advisory read, not a reservation or authentication check. The server recomputes the normalized whole-name label in the approval/household/user/claim transaction. Failed claims leave approval untouched. The browser preview cannot override the server-selected label. Empty, short, reserved, retired or conflicting names are rejected; no numeric alternative is generated. The approved runtime setup grants only the events backend a narrowly scoped domain-account token; no frontend/host/API response contains it. A durable transactional outbox in the same database drives exact-host provisioning with POST-only conflict checks, private anonymous GET probes, bounded retries and activation after verified DNS/TLS/gateway traversal. A pending probe cannot invoke private/session/mutation APIs. The uncached signed gateway status lookup and app both check the authoritative claim. See the rollout guide for required permissions and fail-closed rollback. The owner-approved runtime credential and automatic service are deployed. A failed live verification remains pending; source publication or a successful build alone does not authorize activation.

The provisioning verifier stores only fixed verification stage/failure codes (and numeric HTTP status), not transport exception text, URLs, request/response headers, body content, credentials or private probes. Both Worker configurations must retain `global_fetch_strictly_public` for the public Worker routing architecture. A configuration regression must not be hidden by separately hardcoded test-runtime flags; local network mocks still do not establish live cross-account success.

Signed private status/context verification reads may emit fixed `events-routing-check` stage/outcome codes and numeric HTTP status for temporary real-time diagnosis. The reporter rejects unknown/free-form values, and never logs hostname, household, probe, headers, cookies, bodies or exception values. Tracing must not enable access or change pending/active state.

## Editing, messaging and deletion boundaries

See [shared feature security and operations](shared-editors.md). Edited interface wording is escaped text; layouts use a server-validated key schema. Template fields are allowlisted and escaped, and saved cards snapshot designs rather than tracking source updates. Notes and reminder configuration are never serialized by public or guest endpoints.

SMS provider credentials stay server-side and delivery is disabled by default. Signed provider webhooks are the only browser-Origin exception and must pass Twilio signature verification on the exact canonical URL. Global opt-out suppressions and unique delivery claims prevent repeat attempts; uncertain outcomes remain unknown. Tenant deletion immediately revokes access, retains retired labels and only cleans exact resources verified against ownership receipts. Pending cleanup must not be bypassed by rollback. No provider setup, live messages or real account deletions occur in automated validation.

## Family authorization and imported content

Household owners/administrators are not platform administrators. Regular members cannot manage accounts or child permissions. Kids see only specifically permitted records within specifically permitted folders, plus their assigned chores. Every feed, direct request, search, download and notification uses the same server predicate. Revocation takes effect on the next request/poll; previously downloaded bytes cannot be recalled. Role/ownership/password changes revoke sessions. Shared host contacts and notes never enter public/family-member/guest responses.

Private files are authenticated attachments from chunked SQLite records, with per-file and household limits and content-type/signature validation; no public object storage is used. Unsupported legacy recipe records remain stored but are excluded from authorized reads, search and edits; their importer and endpoints have been removed. In-app notifications are scoped, deduplicated and permission checked at delivery/read; no external channel is enabled.

The address-code card variable is optional. Only a host-owned recipient and an explicitly present `recipient.inviteCode` element permit the server to snapshot that code into a private card context. Shared templates contain the variable definition only; public/guest data and ordinary card contexts do not contain the code. Preview selection outlines, resize handles and snap guides never enter exported SVG/PNG/print content.

Default-page examples are built synchronously from browser-only synthetic state using the live renderer/layout functions and restored before callbacks run. A scriptless, form-disabled sandbox frame isolates the example; parent-controlled edits affect only the draft defaults. Interface text is editable as plain text and escaped on rendering. Host-owned sample values cannot become wording overrides. Card editing is a full-page shared editor with polling paused until it closes.

Page appearance is normalized per inheritance layer into five shared categories; legacy aliases cannot bypass category mapping. Appearance saves remain tenant-scoped/versioned and omit resolved administrator-only wording/layout configuration. Global appearance changes retain existing household/event resolved styles transactionally. Inline guest drafts are browser-only until validated atomic Save, pause polling and retain all existing address/identity/child/version checks. Address grouping uses IDs rather than titles and grants no access. Administrator management screens are dedicated/inline; destructive confirmation and read-only preview protections remain. The administrator password endpoint requires the current password, hashes the new password and revokes all existing administrator sessions. See [toolbar editing](fixed-toolbars-inline-editing.md).

Bulk invitations from Contacts are additive and host-only, with exact-origin protection, session-derived ownership and required event versions. The event-edit and bulk endpoints share invitation/child validation. The invitation union is transactional; no existing RSVP, claim, contact credential, event content or unrelated field is rewritten, and rejected/stale/mixed-tenant selections do not partially commit. This changes event access only and does not send messages. Browser selections remain transient until the user chooses an event.

After a Household ID is verified, event member pages use the same expiring
event-scoped RSVP capability. Each page read verifies that the chosen person
is currently invited and in that household, and that current role or individual
access rules allow the page. The scope is the household, so an invited member
can see another invited member's pages within it. Assigning a role does not
invite a contact or expose their pages before they are invited. Existing private
member links remain independently revocable.

## Optional contacts import and RSVP confirmations

See [Meyer AnyList](meyer-anylist.md). Enable the integration by a private operator-selected existing verified host email, optionally also its exact household ID. The browser cannot select the target. All other roles/households are denied server-side. The canonical-origin callback uses a separate constant-time checked secret and a bounded expiring job; no ordinary host session can import. Imports transact against a contact/address revision and preserve source mappings, distinct people, invitations, responses, private fields, local moves and STOP state. Dispatch uses Cloudflare-native manual redirect handling and rejects redirects without forwarding the credential. The reader only reads AnyList, never touches Gatherings/state repositories, emits no personal provider diagnostics and caches no credentials. Never expose imported data as a workflow artifact or browser-wide defaults example. The Worker accepts Gatherings-style `GITHUB_TOKEN` (preferred) or legacy `EVENTS_ACTIONS_TOKEN`, but dispatch remains restricted to the Events workflow on main. Optional workflow repository/branch settings fail closed for other destinations. Token-format failures and HTTP dispatch outcomes produce fixed actionable messages without provider bodies or exception text. Saved credentials are not automatically shared between Workers or repositories. Live activation requires Events-specific secure settings; source publication alone does not connect an account.

The contact form no longer asks a host to assert SMS consent. Only a successful explicit attendance answer for the signed-in adult records phone-scoped RSVP enrollment and a single event confirmation; another resident's or child's answer cannot enroll that person. Enrollment is a separate private record so it does not invalidate an unsaved host contact editor. Enforce STOP globally, current phone/adult/invitation/response and nondeleted household immediately before the one-shot send. Expire queued confirmations after 24 hours. Provider-disabled submissions remain disabled permanently; uncertain attempts are never retried. Notifications use the same existing private delivery table and shared transport as reminders, with fixed errors and no raw provider response logging. Enabling provider credentials/SMS remains a separate operator action; this change sends no live messages and introduces no new cron or binding.

Host and guest event bodies share one renderer without host instructions or private notes. The host RSVP control offers its own family and authorized invited guests; host-only response endpoints remain scoped to the current household. Double-click editing binds only to host-owned values; shared wording/layout remain platform-admin-only. Table templates are scoped to the authenticated host household, validate with the shared event-menu schema, require versions for updates/deletions and snapshot only menu fields. Applying them appends fresh item IDs to a browser draft; saving templates cannot update existing events or claims. Guest/family/admin sessions cannot use template endpoints. Existing RSVP/claim checks remain authoritative when an event draft is eventually saved.

## Host accounts with platform administrator tools

A separate `platform-access` record grants platform administration to an existing registered host user ID/email. It never changes `users.role`, ownership, passwords, household design or content. Sessions advertise a boolean capability and server-side administrator checks consult the current record. Host/family management authorization stays separate; changing a display name, hostname, client role or household settings cannot grant platform access. Disabled/deleting or removed host accounts cannot use the capability. Only a current platform administrator can grant it, after confirming their own password and the exact registered target email. The UI adds Approvals, Hosts, Defaults and Templates in that host's Home top toolbar, retaining normal host bottom navigation and event appearance. Global defaults still affect platform defaults only; private household editing is not added to administrator management.

Retiring an old administrator requires a password-confirmed promoted host and a fresh successful host sign-in after promotion. The server deletes only the exact confirmed legacy `role=admin` login, revokes its sessions and writes the permanent setup-completed marker in the same transaction. A legacy administrator cannot delete itself through this route; the remaining host account and all household data are retained. Do not retire the live old account until the promoted host's real administrator access has been verified. Synthetic tests verify the handoff; a source change or test account is not a live permission change.

Host guest previews are scoped to the authenticated household. Identifiers cannot select another household; preview responses strip private notes, invitations, phones, access codes and real guest/response data and perform no writes. Platform administrators retain explicit administrator preview across households. Three-dot menu previews never submit RSVPs. Guest event choices use the shared renderer with upcoming dates ascending, undated events after upcoming ones and most recent past dates before older past dates; the server remains authoritative for invitation visibility.

The home-card/options-menu follow-up removes all dedicated notes entry/display surfaces without deleting legacy private notes or weakening payload privacy. Event/contact requests omit removed note fields so existing server fallback preserves them; family record drafts retain unexposed note/history values. Shared navigation adds no access: only hosts receive Contacts/Family Home cards and edit/share options; other roles keep their authorized menu actions. Account recovery, administrator tools, preview restrictions and confirmation dialogs remain unchanged.

Host bulk invitation/uninviting is host-only, session/tenant scoped and exact-origin protected. Single-event routes and the multi-event `POST /api/host/events/invitations` share validation. Every selected event requires its current version; the outer transaction covers all event changes, response archival and claim releases. Invalid ownership, targets, child/adult relationships or versions roll back the whole batch. Explicit confirmed Uninvite may remove people with any prior RSVP answer; ordinary event-editor saves retain their existing recorded-response protections. Before removing or trimming active responses, keep private event-scoped copies in `response-history`. Clear a removed adult's active party response and claims while retaining a hidden, versioned `uninvited` marker; for a removed child, trim only that child's attendance and increment the retained adult response version. Invalidate stale RSVP writes through current invitation/party/version checks. Reinviting does not resurrect old responses. Active dashboards, counts and menu availability use only currently invited guest response parties plus the existing separate host-family response. Accounts, contact credentials, sharing relationships, central information, unrelated responses/events and disabled SMS are unchanged. No notification is dispatched by invitation changes.

## Host-entered RSVPs and address notes

Authenticated hosts may read/write RSVP projections only for explicitly invited contacts in their own household via `/api/host/events/:eventId/rsvp/:guestId`. Child selections resolve to their designated invited adult. These writes reuse atomic address-party response versions, skip preservation, attendance/claims validation and capacity checks. Only this server-authorized path may bypass the guest deadline. Manual host answers never establish guest messaging consent or queue SMS confirmations. Guest endpoints cannot opt into these privileges through request flags; guest experience preview stays read-only.

Saved address notes are private to the owning host and returned only with scoped host contacts and RSVP dashboards. Versioned address writes retain notes on omitted fields, and AnyList updates preserve them. Never include notes in public, guest, preview, family or card projections. Container images accept only bounded uploaded raster data through the existing image validator; no external image URLs or SVG uploads are allowed.

Guest experience preview requires current platform-administrator authorization on both `/api/admin/preview` and the household-scoped `/api/host/preview` compatibility endpoint. Promoted hosts retain their normal household restriction on the latter endpoint; ordinary hosts receive 403. Preview remains read-only with no real or synthetic persisted guest responses.

Event layout choices are bounded enums on an owned event, saved through the existing host-only, version-required event endpoint. Unknown preset values are rejected; another host, guest or legacy administrator cannot write them. Missing fields retain existing choices on ordinary saves. The public guest projection may expose these non-private presentation flags, while content/response permissions and private-note exclusions remain unchanged. Layout previews are client-only; synthetic administrator examples perform no mutations. No namespace, object identity, provider, secret or runtime configuration change is required.

Host registration records an icon request by default, or validates an explicitly selected raster upload using the existing image limits. Requests remain household data and are listed only in the authenticated administrator host inventory; no email, message or public request workflow is added. Existing accounts are not backfilled. Uploading a logo through versioned household Details clears that household's request without changing other households.

Optional event Information is an owned, versioned event field with at most 500 entries per section, 2,000 across sections, and 10,000 text characters. Event pages and pop-ups use the same structured renderer. It validates two- or three-column groups, raster data URLs, 10–100% image widths, and left/center/right positioning. Inline content permits up to 12 images at 300 KB each and up to 1.2 MB total per document, including nested pop-up content. Accept text, boolean bold/italic/underline marks, allowlisted fonts, sizes and alignment, and bounded HTTP/HTTPS/mailto links; reject arbitrary properties, unsafe schemes, credentials and control characters in links. Escape all text and attribute values when rendering. The browser pastes plain text and serializes only allowed marks; the server independently validates every save. Public/guest projections include only this intentionally guest-visible content; private notes and other-household data stay excluded. Clearing Information or hiding an empty menu does not delete responses or other event content. No messages are sent by adding an email link.

The additive personal-account implementation is covered in [shared accounts and reconciliation](shared-accounts-preview.md). Private usernames/recovery phones stay in account-only endpoints. Synthetic regressions cover versioned profiles, once-only bootstrap, registered-method authentication, reciprocal blocking, host linkage/removal and one-use recovery. SMS stays disabled. Explicit two-way AnyList jobs export only scoped contact/address fields after revision/fresh-inventory checks; short write leases and verified acknowledgements prevent blind retries. Notes, credentials, invitations and responses are excluded. Alias cleanup proves all exact owned receipts before deleting any resource. No live account deletion or provider acceptance is claimed.

Information pop-up explanations support validated formatting and are limited to 3,000 characters per explanation and 50,000 across runs. RSVP and registry confirmation messages use the same formatting and 3,000-character limit. Escape trigger attributes, selected-word labels and dialog content; never store or render arbitrary explanation HTML. A text run can contain either a link or a pop-up trigger. Text and images inside the pop-up can link using the same HTTP/HTTPS/mailto validation. Click/keyboard activation reads existing invitation content and must not submit an RSVP or other guest write. Guest home styling/full-name presentation and per-inviter card formatting do not change authentication, linking or invitation permissions. Family Username is a label change; its existing account rules and protocol fields remain unchanged.

Saved card formatting edits retain independently stored event/recipient snapshots; only an explicitly changed source selection refreshes that source. The server ignores caller-supplied snapshot content, retains ownership/version checks and only includes the address code when its variable is present. Card artwork reads are tied to a draft, Save awaits them, and controls are inert during save. Native Share cancellation is not an error or delivery confirmation. Exported SVG must be valid XML, including QR marker attributes. Personal recovery verification codes are one-use: completed challenges clear the code hash and cannot verify again. Recovery provider tests inject a mock transport; no release enables SMS.

## Central account administration

See [Account permissions](account-permissions.md). Cross-household central account changes and private-URL disclosure/reset require a system administrator's current password and server-side authorization. Host contact writes cannot change central credentials or verified contacts. Registered adults control their own central information. Verified-phone changes and URL resets revoke existing guest sessions/challenges without changing identity/history, and audit records contain no secrets. Private-link activation uses a single-use SMS proof; missing key/provider/contact configuration fails closed and SMS remains disabled in this task.

## Host-family RSVPs

`server/host-family.js` projects only the owning host's existing enabled family
accounts and central family profile (verified source household). It exposes no
password, login, phone, address, identity credential or device information. The
same owner is deduplicated by the explicit host-person identity link; unrelated
people are never merged by name. No guest/contact/account rows are fabricated.
Family participant IDs have separate prefixes from real guest IDs.

Only a current host session can GET/PUT its owned event's `family-rsvp` endpoint;
ordinary family accounts, guests and other hosts cannot use it. The shared
`saveResponse` transaction validates the current roster, response version,
attendance values and menu capacity, and requires an accompanying adult for
attending children. Host entry retains the existing manual-host deadline
privilege; guest edits still close at the original UTC deadline. Missing/blank
answers preserve previous answers. Family responses do not enroll or dispatch SMS.

Responses remain in the existing event-scoped response store, tagged as
host-family. Only current family attendees count as attending; invited,
declined and unanswered counts continue to use real guest invitations only.
Inactive/removed family members no longer count, while saved response history is
retained. Event invitation validation excludes only tagged host-family responses;
actual guest response/removal and claimed-item protection are unchanged.
Guest payloads expose only aggregate attending and invited counts, never the
host-family roster or its responses. Host dashboards retain adult/child totals,
private notes and separate family participation. No schema migration or live
record rewrite is required.

The full-page form pauses background adoption while editing. Successful saves
return to the correct event; validation/conflict failures retain the draft.
Administrator example/preview submissions remain read-only. Tests use isolated
synthetic accounts, browser sessions and databases; no production RSVP or SMS
operation is part of validation.

Hidden uninvited response markers are excluded from all active RSVP/dashboard/menu
projections. They retain monotonically increasing response versions across
uninvite/reinvite, so pre-removal forms cannot overwrite later answers. They
contain no attendance, claims or custom items; full prior data stays only in the
private response history. Reinviting exposes a blank response with the current
version, not the old answer or a saved-RSVP indicator.

### Optional family workspace access

Family profile entries are roster data, not sign-in accounts. Hosts explicitly
provision workspace access for a saved profile member using the current profile
version. The server validates household ownership, prevents duplicate mappings
and creating a second sign-in for a centrally registered person, and requires
child access for children. Provisioning cannot rename the central person or add a
duplicate RSVP identity. Existing assigned accounts remain distinct unless an
explicit link was established; never merge by matching a display name. Archiving
a linked roster person disables their workspace account and revokes sessions
transactionally, retaining all identities, records and RSVP history. Family
administrators do not gain central account editing permissions.

### Staged passwordless authentication

See [passwordless Gather](passwordless-gather.md). Independently verified central
phone records qualify; editable local contacts and public name/phone submissions
never prove ownership or create accounts. Authentication tokens are random,
hashed-only, browser/origin-bound, expiring and consumed transactionally. The
existing alarm drains a token-free outbox, and raw tokens exist only in memory
for one-shot provider delivery. Authentication SMS uses its own approval gate and
must not enable optional messaging. STOP always suppresses new messages.

Origin-bound handoffs require proof cookies in both browser contexts, a live
source session, current verified contact and a single-use transfer. No browser
storage, Domain cookies, arbitrary redirect or QR possession grants a session.
SMS sessions cannot exercise system-administrator authority until a separate
password step-up; existing fresh-password controls remain mandatory. Production
activation and per-account legacy retirement require separate approvals.

Central host authority requires an independently reviewed adult household
membership, never matching contact details. Guardian-mediated child sign-in also
requires a child-specific enrolled requesting browser; Allow Sign-In is off by
default. Off switches, reviewed adulthood and adult release revoke former session
and workspace authority. Sensitive membership review and device enrollment
issuance require current system-administrator authentication, versions and
restricted non-secret audits. See the rollout guide for safe release/ownership
and guardian reassignment boundaries.

## Ticket 01 — Persistent sign-in: remember users

After successful Twilio SMS link redemption, hosts, guests and approved family
members receive an independent, persistent device session. There is no inactivity
timeout: closing the browser/PWA, restarting the device or returning months later
does not normally require another SMS. Valid sessions bypass SMS authentication.
Existing, still-valid SMS sessions upgrade on their next use; expired credentials
are never revived. Legacy password authentication is unchanged.

Credentials remain host-only Secure, HttpOnly, SameSite=Strict cookies, with a
400-day browser lifetime refreshed during use. Server records have no ordinary
expiry. Active credentials rotate after one day; a bounded 60-second encrypted
receipt handles concurrent requests without storing the replacement in plaintext.
Strong administrator elevation remains separately limited to eight hours and
requires password confirmation, never another SMS solely because elevation expired.
No authentication credential is placed in localStorage or the service-worker cache.

Sign out revokes the current device, including its authorized cross-origin
handoff sessions. Settings also provides other-device and all-device revocation.
Administrator revocation, account recovery and security changes invalidate affected
sessions immediately. Current identity, verified contact, household membership,
child approval and per-request permissions remain authoritative; remembered access
never freezes authorization. Expiry of a child's enrollment proof prevents a new
sign-in but does not expire an already approved session; withdrawal of approval
still revokes access immediately.

Persistence is subject to browser/OS restrictions, cookie clearing and storage
removal. Separate browser/PWA storage profiles can require separate authentication.
Do not promise permanence beyond those platform controls. Local regression coverage
uses real Chromium profile restarts and simulated elapsed months; native iOS/Android
PWA persistence and live Twilio delivery still require separately authorized testing.

SMS configuration/activation remains disabled and no provider is purchased or
activated. Preserve the existing sign-in fields and Ticket 01 SMS design; optional
passkeys require a separate decision. This feature does not authorize deployment.

## Firebase Ticket 01 supersedes custom SMS login

See [Firebase ownership, persistence and account recovery](firebase-auth.md). Google
signatures, exact project/phone claims, recent authentication, provider account state,
server replay/browser binding and authoritative central identity are all required.
The SDK's own persistence is never server authorization. Firebase activation remains
disabled. Outbound event/account messaging is retired; historical records remain.
Recovery requires restricted fresh-password administrator review plus fresh verified
replacement-phone ownership, with affected sessions/mappings revoked and non-secret
audits. No names/Household IDs/QR grant access. Existing strong administrator and
controlled legacy access are retained until approved migration/device acceptance.

Central Firebase routing restricts SDK configuration and verification endpoints to
Gather's fixed authentication origin. Navigation contexts expire, bind to an
HttpOnly central-browser cookie and are consumed once; they do not grant account
access. Recheck current claims, invitations and permissions before the existing
single-use handoff. Explicit cross-origin owner enrollment additionally confirms
current owner password and live source-session authority. Retain current device
identity/revocation and origin-bound cookies. Failed PWA handoff cannot auto-loop
or trigger another SMS; native-device behavior still needs acceptance testing.

## Local real-Firebase testing

The opt-in isolated harness uses only newly created temporary SQLite/profile paths
and fulfills all Gather traffic from loopback. It cannot select production storage
or contact Cloudflare. Provider phone sends require an approved number and a one-use
SDK-generated official fictional-mode token; normal live captcha tokens are blocked.
The genuine captcha check is separate and has no send capability. Public configuration
must stay in an owner-only file outside Git; codes are browser-only. Cleanup never
removes Firebase users or unrelated files. See [scope, limits and manual operation](isolated-firebase-test.md).

## Startup display media

Display URLs identify an existing record, a permitted image field and the SHA-256
digest of its source. A digest selects bytes but grants no access. Host images
still require a currently authorized host session for the household. Public event
images use the same active invitation, household and event checks as the public
event page. Revalidation runs these checks before returning an empty response.
The gateway preserves private browser revalidation only for display images and
signs their conditional header. Offline storage continues to exclude media.
Existing image records stay authoritative. This workflow needs no asset backfill,
additional storage binding or paid image processing.

For host-only public RSVP, a four-digit Household ID is a recipient-household
credential scoped to the inviting host and the event’s current invitations.
The per-IP and event-wide attempt limits apply before short-code lookup. Retired
codes are reserved against reassignment. Rotation and revocation invalidate the
recipient’s existing RSVP grant and any member pages unlocked with it.

A host-published invitation template shares only the two designs and their
artwork in the signed-in host library. It never copies the author’s event,
recipient, RSVP or account records. Recipients’ names and current Household IDs
are resolved only in the authenticated host’s generation request. Unpublishing
revokes library and artwork access while preserving the owner’s template and
independent copies already saved by other hosts.

Deceased status is editable only by the host. Marked contacts are excluded from event views, invitation selection, and RSVP access while existing records are retained. The Household ID family editor limits edits to the verified recipient household, includes its deceased members without exposing the marker, and returns the household’s address, member contact details and allergy lists only to that verified household. The editor can update allergies while preserving other host-recorded preferences and private notes. It never changes invitations or private page grants. Food preferences and manually entered allergens are private to the host’s Address Book and family roster. Event menu counts are calculated in the host editor from invited contacts and active family members using normalized dish names and ingredient matches, including recognized ingredient families. The RSVP menu returns a deduplicated list of allergy labels only after event access is verified. It excludes names, contact IDs, and mappings from allergens to people. Unrecorded preferences remain unknown. The optional second Information container uses the same validated guest-visible content format as the first.

Event role previews require the host session that owns the event. Their metadata includes public pages and pages for the selected role. Previewing does not issue a guest grant or modify an RSVP, role, or invitation.
