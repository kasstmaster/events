# Shared pages, cards, reminders and account removal

All households use the same application. Content, formatting and layout are persisted separately; no household has a separate page implementation. The `events` Worker and its existing `EVENTS_DATABASE` / `ASSETS` bindings, `EventsDatabase` class and `events-platform-v1` object remain unchanged.

## Pages and inheritance

The administrator opens **Edit global defaults** to view synthetic host/guest/family example pages rendered through the real page components, including event artwork, When/Where, deadline, registries, uploads, role-specific actions and navigation. Choose Phone, Tablet or Desktop for an exact independent viewport. Select an example, then double-click interface text and type directly; changes update the draft everywhere that wording is used. Enter finishes, Escape cancels that inline edit, and Save commits defaults. Double-click a container to open formatting/position controls. Wording is editable only for interface text; example household names/event content stand for private host data and cannot be changed by the administrator. Drag a selected item inside its structured page group, or use Move up/down on touch/keyboard. RSVP and registry links remain one group. There is no administrator editor for an individual household or event.

Only the administrator controls interface wording and structure, and shared wording/positions apply to all households. Legacy scoped wording/layout records are retained but no longer applied. Hosts cannot change these through either interface APIs or ordinary household/event writes. Host-owned names, descriptions and event content remain editable by their owners.

**Edit household** and **Edit event** use the same complete formatting controls. Shared roles cover titles, above-title text, body/description text, attendance/needed information, buttons, toolbars, private notes, borders, inputs, links and destructive actions. Changing a role changes every element in that role within that scope. Event formatting never changes household/login or sibling events. Household formatting changes preserve each existing event’s resolved design in that same transaction; new events start from the current household design. Copying formatting is the explicit way to apply another page’s design. **Copy formatting from** explicitly copies the selected household/event's resolved formatting, including background artwork, into the current draft. **Reset to default colors** requires confirmation and resets colors only; fonts, sizes, artwork and content stay intact. Saving applies the draft; cancelling preserves the saved record.

Defaults provide initial formatting for new households. Before a changed administrator formatting default is saved, the same transaction preserves each existing household's resolved formatting as its household baseline. Event overrides remain unchanged, so existing hosts' formatting is not restyled by an administrator default change. Wording/position-only changes do not rewrite households. A concurrent household editor receives the existing version-conflict response after such a formatting checkpoint. This preserves content, notes, domains, responses and record metadata.

The combined **Address book** manages reusable adults/children and their optional shared addresses without merging or deleting underlying records. **Delete event** is at the bottom of **Edit event**, and requires confirmation before the existing versioned delete operation.

The centralized copy catalog is generated with `npm run copy:catalog` from shared UI and server validation messages. `public/ui-runtime.js` renders edited copy as escaped text. Never translate protocol values, record IDs, URLs, field names or user content. When adding interface text, use the shared copy helpers and regenerate the catalog. Dynamic dates, names, counts and provider status codes remain data, not editable wording.

Use `escapeMarkup` for dynamic text rendered into HTML or SVG. The shared
`formError` markup supplies the existing live alert target for form errors.
The rich-text editor restores the saved selection the same way for formatting
menus and buttons. The family profile uses one address and member renderer
with the existing role-dependent controls.

Form fields, checkboxes, and dialog markup live in `public/ui-runtime.js`.
The browser build uses that dialog markup for Information pop-ups before the
application loads. Native confirmation dialogs keep their existing paired
actions, and all dialogs share the open, close, and scroll handling.
Address Book, Family Workspace, and Event Pages use the same native list
reorder binding; Event Pages also supports touch and keyboard ordering.
Card templates and RSVP cards share rasterization, print frame lifecycle, and
file downloads while retaining their respective print layouts.

Layout is validated structured ordering, not arbitrary HTML/CSS: host home, guest home, event sections, login form, administration sections, navigation, home actions and event actions. Drag lists also have Move up/down buttons for keyboard and touch. RSVP and registries move together; registries stay directly below RSVP. Unsupported or duplicate keys are rejected server-side.

**Preview guest experience** selects a household and event or its login page. It uses an in-memory preview person, never creates a guest or RSVP, and disables mutation actions. The preview API returns safe public branding/event data, without private notes, contacts or reminders. Actual guests still see only their own invitations and party.

## One card editor and renderer

Administrator Tools → Variable References lists the current card elements and
data fields. The editor palette, server validation, and reference use the same
field IDs and labels from `public/card-system.js`. Existing field IDs are stored
in cards and templates. Missing event or recipient data uses the saved text
fallback; images and QR codes use the card’s image or link settings.
Credential locations are listed separately without exposing credentials.

**Cards & templates** supports invitations, thank-you and holiday cards. Administrators manage shared templates; hosts manage private templates and saved cards. All use `public/card-system.js` for SVG preview/export and PNG rasterization. Existing artwork-only templates remain usable. Selecting a source creates a snapshot; source changes never overwrite a saved customized card. The editor is a full-screen page: variables are listed in the side panel, can be dragged onto the preview or added with a button, and each preview selection exposes its own font/color/size/alignment/position controls. Drag items near the center or edges to snap, or use numeric/keyboard positioning. Drag the selected corner to resize its box. Phone tools open as a side drawer, not controls below the preview. Guides/handles appear only in editing and never in exports. Address invite code is an optional recipient variable; leaving it out omits the credential.

Upload raster background artwork, add supported dynamic fields, set fallback text, drag position or use numeric position/size controls, and choose font/color/alignment. Supported fields use safe selected household/event/recipient information, never notes. Text wraps and clips inside its field bounds. Adjust long text in preview before exporting. Desktop or a large tablet is recommended for detailed positioning; phone controls and previews remain available.

QR is optional and uses the existing household share destination, including opaque fallback while routing is pending. It retains the QR library's white quiet zone and black modules. No token or authentication behavior changes. Preview, SVG, PNG and print all use the same rendered card. Raster output depends on installed fonts; inspect the preview on the exporting device.

**Download SVG/PNG** saves locally. **Share / text** deliberately opens supported native sharing with a PNG, or explains downloading/attaching it. **Email composer** opens the user's mail application; attach the download there. Neither action means delivered. **Print quantity** generates that many card copies, one card per page (1–50); the browser/printer still controls paper, scaling, copies and duplex settings. No email service or automated registration email is introduced.

## Contacts, notes and uploads

Phone numbers extend existing guest/address records. A successful explicit RSVP by the signed-in adult records phone-scoped messaging enrollment; hosts do not select a consent checkbox. An international E.164 number on file is required (for example `+12025550123`); children and other skipped adults are never enrolled by that submission. Address records and guest/address relationships remain intact. One confirmation per adult/event includes STOP instructions, subject to the disabled-by-default provider and existing opt-outs. Disabled submissions do not become a future backlog.

Household notes and event notes are host-private. They are absent from public/guest/preview APIs and card field inputs. Upload links accept only HTTP(S) external destinations and are navigation only; the server does not fetch them. Hosts configure Dropbox File Requests, Google Drive, OneDrive or another service's upload permissions themselves. An empty link removes the guest button.

## SMS setup and limitations

No messaging provider existed. The shared server now has a Twilio REST adapter, signature-verified webhooks and durable scheduling; it is **off unless explicitly enabled by the operator**. No paid service, sender, billing or live message is provisioned by this release. All tests mock transport.

Before enabling real delivery, the owner must separately arrange/approve Twilio billing, a suitable SMS-capable sender, any required regional sender registration, and recipient consent. Then install encrypted runtime secrets `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` privately in the existing events Worker; set `TWILIO_FROM` to the approved sender. Do not commit credentials or paste them into chat. Configure `SMS_WEBHOOK_URL=https://events.kassandraraudman.workers.dev/api/messaging/twilio` and the Twilio sender's incoming-message webhook to that same exact HTTPS POST URL; configure delivery status callbacks. The app verifies `X-Twilio-Signature` against the exact canonical URL. Verify the provider's webhook configuration and opt-out behavior before setting `SMS_ENABLED=true`. Keep this flag absent/false until setup and real sending are separately approved. Current established five-minute cron recovers alarms; configured reminders run without an open browser or a Mac server.

Hosts schedule RSVP reminders for unanswered invitations or upcoming reminders for adults attending. They select an IANA timezone and local wall time; UTC is stored. Nonexistent/ambiguous daylight-saving times are rejected rather than guessed. Preview shows currently eligible recipients and message without dispatch. Eligibility, consent, opt-out, event existence and RSVP are checked again before sending. Guests sharing a phone receive at most one attempt for that event/reminder. An existing attempt is not repeated after schedule edits; create a new reminder deliberately for another message.

Signed STOP/STOPALL/UNSUBSCRIBE/CANCEL/END/QUIT messages create a global phone suppression retained across account removal; the application does not automatically lift it. Every outgoing body includes STOP instructions. Removing an invitation, withdrawing consent, disabling a reminder, deleting its event or deleting the account prevents future attempts. A message already accepted by the provider cannot be recalled.

Statuses distinguish accepted, sent, delivered, failed, undelivered, cancelled and unknown. REST acceptance is not delivery. Only signed provider receipts establish sent/delivered status. Timeouts, server errors and interrupted dispatches remain unknown and are never automatically retried, avoiding duplicate sends at the cost of possible nondelivery. The provider can charge for accepted messages and multi-segment text. The application does not guarantee delivery or purchase messaging services. The local Node adapter has no daemon scheduler; production scheduling uses the existing Cloudflare Durable Object alarm/cron.

## Administrator account deletion

**Delete account** first presents the exact email, affected domain, counts and irreversible data scope. Submission requires exact email/domain confirmation plus current household version and a content revision fingerprint. Only an authenticated administrator may request it. Tests use synthetic accounts only.

The transaction revokes sessions, disables tenant access, cancels reminders and retires the claimed name permanently. A durable cleanup job checks saved provisioning receipts. It deletes only exact dedicated DNS/route IDs whose hostname, AAAA target, proxy flag, ownership comment and gateway script match. It never deletes the base domain, wildcard/shared routing, unknown/manual resources or another household's resources. Custom-domain conflicts and incomplete inventories fail closed. Missing credentials/permissions leave a visible pending cleanup error and retry; they do not silently report success. An unclaimed household can be removed without domain API calls.

After cleanup verifies absence, this tenant's account, approval, household, contacts, events, responses, notes, cards, templates and reminder records are removed. Retired names, global SMS opt-outs and a minimal completion receipt remain for safety. No old address is released. Deletion is irreversible after confirmation; a code rollback cannot restore data.

## Release and rollback

Run the required Node, mobile/desktop and actual local Cloudflare runtime suites, formatting, both Worker dry runs and production dependency audit. CI is validation-only. Before publishing/deploying, verify production/preview build controls and selected account; preserve established disabled automatic/preview builds. Deployment authorization does not create credentials or override managed network policy.

Deploy the reviewed commit to the existing `events` Worker with `npx wrangler deploy --name events --config wrangler.jsonc` through the existing authenticated process. This feature adds no gateway code change and no DNS wildcard. Preserve `keep_vars`, both bindings, existing secrets, runtime flags, routes and five-minute cron. New SQLite tables are additive and initialized by the same existing object; no import, reset, namespace replacement or household backfill is performed. SMS stays disabled; no new provider secrets are required merely to deploy nonmessaging features.

Before release, record current application/gateway versions and a consistent recovery checkpoint. After release, verify setup closed, canonical/custom-host sign-in, opaque links/QR, guest RSVP, existing event content, editor inheritance and unchanged unrelated website responses. Do not delete a live account or send a real text as a smoke test. Local tests and a deployment build alone do not establish live correctness.

For rollback, first set `SMS_ENABLED=false`, `ACCOUNT_CLEANUP_ENABLED=false` and `HOUSEHOLD_ROUTING_ENABLED=false` in the events Worker as needed to pause background writes. Account-cleanup pause also prevents scheduling a hot retry loop. Keep the active gateway and authoritative retired/deleting claims fail-closed. Preserve the new additive tables and receipts. Do not roll back to code that ignores pending deletion/retired-claim access protections; review queued deletions and choose a compatible checkpoint or forward fix. Restore only the reviewed previous events version after that check, never a database reset or the gatherings resources. Do not re-enable automation until its queues/configuration are verified. SMS configuration/billing remains a separate provider task.

## QR styling in the shared card editor

Select a QR item to set QR color and Transparent QR background. These options use the same renderer for preview, SVG, PNG and print, and persist in shared templates, household-private templates and saved card snapshots. QR color is separate from legacy text color so previously ignored QR text formatting cannot unexpectedly recolor old designs; legacy defaults stay black on white. Transparency removes only the QR backing, allowing existing card artwork/color through. The original household QR payload, quiet-zone geometry and destination remain unchanged.

Add text above QR inserts a normal text element centered above the selected QR. Edit its wording, font, size, color, alignment and position through the existing field controls; it can be moved independently. No independent appearance category or separate editor is introduced. Administrator templates show a clearly labeled, static example QR for example.invalid, never a tenant's real link. When a host uses a template, the existing household-link QR is rendered instead. No imported contacts, guest data or credentials are embedded in template examples.

Regression coverage checks server validation, legacy defaults, template/card persistence and tenant isolation, plus actual browser rasterization of colored modules with opaque and transparent backing. Shared-template browser checks exercise the example QR and saved style/caption; host tests retain SVG/PNG/print checks.
