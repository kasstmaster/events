Browser source lives in `client/` plus the shared `public/` UI modules. After
editing it, run `npm run build:browser`; committed public entries are generated and
verified by all test commands. See [lightweight entry and secure transfers](docs/lightweight-entry.md).

> Current consolidated model: [Host-owned invitations and host authentication](docs/host-owned-invitations.md).
> The replacement is implemented behind two absent/default-off flags. Hosts alone
> have accounts; guests use public event links and host-local Household IDs. Legacy
> guest/Firebase sections below describe flag-off recovery, not the replacement.
> No production activation or wedding data import has occurred.

# Gather · shared event hosting

A mobile-first application for independent hosts and households. Every household and event uses the same server, event builder, guest page, RSVP flow, and design controls. Differences are persisted as data in one centralized SQLite database. No emails are sent.

## Run locally

Requires **Node.js 24** for local development and deployment tooling (also pinned in `.nvmrc`). There is no frontend build step. Cloudflare Workers is supported through the same shared application; see [Cloudflare deployment](docs/cloudflare.md).

```sh
npm ci
npm start
```

The default server is `http://127.0.0.1:3000`. The default database is `var/events.sqlite`; the directory is ignored by Git. Keep the application server running for cross-device use. Data is never stored primarily in browser local storage.

For this local Node development workflow, create the initial administrator with `npm run admin` after supplying `ADMIN_EMAIL` and `ADMIN_PASSWORD` through a secure shell environment. There is no default account or password; use at least 12 characters. Do not put passwords in source code, shell command history, or committed configuration. Unset the bootstrap variables afterward. The command creates an administrator account, never sends an email, and refuses duplicate email addresses.

### Everyday workflow

1. The administrator signs in through **Host Login**, approves an email address, and personally shares the site link. Approvals can be removed until consumed by registration.
2. An approved host chooses **Create your account**, sets a password and family household name, and signs in. Approval is consumed atomically; public/unapproved registration is rejected.
3. Hosts use **Address Book** to manage adults, children and optional shared addresses together. Type an address title or street in the guest editor, select/edit an existing match or create a new address inline; address and guest changes save together. Each child has one designated adult. Multiple adults can share one address without sharing a login or RSVP.
   **My Family** is the first household in the Address Book. Edit family members inline and use the household pencil to update the address and icon. Select family members to invite or uninvite them and include them in event totals. **Household Details** in Home Settings opens the same My Family editor in the Address Book. Children are shown by their first name and household name when available. Mark a contact **Deceased** to exclude it from events and keep the marker private. After entering their Household ID, guests review their household details and each member’s allergies, then RSVP for their party, review the allergy notice, and choose what to bring when the event has menu items. Saving returns them to the event. Choose **Edit** to update names, phone numbers, the address, or allergies, or add people to the host’s Address Book. This editor includes deceased family members without the marker. New contacts need a separate invitation to RSVP. In a contact’s or family member’s **Food preferences**, enter one allergen per line, or choose a dish from your menus and mark it as allergic, disliked, or confirmed OK. To update a dish, add it again with its new preference. Use **Remove** beside a dish to clear its preference. Add ingredient and allergen tags to dishes in **Food & Drinks** to see the corresponding counts for invited guests and your family roster. Add a dish in Home Settings under **Saved Dishes** to make it available in the event menu picker and for building table templates. The counts show unknown preferences separately. Using **Invite** from an event preselects that event in the invitation picker. A successful Invite or Uninvite clears the contact selection. In **Food & Drinks**, **Require a menu item before guests can add custom items** makes guests choose an item from the menu before they can add their own. Add recipe ingredients to flag recorded allergies, including citrus fruits and dairy products. Verified guests see anonymous allergy notices when choosing what to bring. If your household has AnyList configured, use **Sync AnyList recipes** in **Saved Dishes** to import recipe names and ingredients.
4. Open **Settings** in the bottom toolbar to choose household Light Mode, Dark Mode or Custom Mode. Custom opens the shared seven-category live toolbar editor with Save/Cancel. **Details** fields below Settings actions edit display name, logo and timezone inline. Where available, Create sits to the left of Home in the bottom toolbar. Home returns directly to the signed-in landing page; Address Book, Cards & Invites and Family Workspace open from Home containers.
5. **Create** in the home top toolbar creates an event. Choose **Save as Event Template** in an event’s Settings to reuse its details, menu, registries, and appearance for a new event with fresh dates and invitations. Event Details inside bottom Settings maintains content, artwork, invitations, registries, potluck and confirmed deletion. Use **View as Role** at the top right below the event toolbar to preview shared pages and pages assigned to a role. The button stays visible as you scroll. **Cancel** returns to the host view. Open the second Information container to add optional content and a heading if desired. Saving closes the open Settings content. Failed saves keep the editor and draft open. Event **Settings** offers **Default Mode** (inherits the full home appearance) and **Custom Mode** (the shared event-only appearance editor).
6. Optional **Gift registries** in the same event editor accept multiple custom titles and HTTP/HTTPS URLs. Add, edit, remove and move them up/down. Guest registry buttons appear directly below RSVP in the saved order and inherit event formatting. Events without registries display no registry section. Add an optional confirmation message to each registry in **Registries** or to the RSVP button in **Event Details → RSVP settings**. OK continues to the registry or RSVP flow, and Cancel returns to the event. Leave a message blank for one-click access. Short pop-ups hold the event page in place. For taller messages, the page scrolls from the top of the pop-up to OK and Cancel, with 16 px of space at each end. Closing it restores your previous scroll position.
7. **Share household link** displays a reusable QR, SVG download, copy/share actions, and the personalized guest login page. The link remains stable through event creation, household renaming, and design changes.
8. Guests enter first/last name and their four-digit address invite code; a suffix appears only for a code-qualified record that needs it. They see only their invitations across explicitly linked hosts, RSVP for invited adults/children at the same address, select available menu quantities, and see their own saved items on the event page. Each adult keeps a separate response; blank choices preserve existing answers. Print lays out the event title, description, date and time, location, and RSVP deadline as simple black text. Additional information and saved items flow onto the same sheet as space allows.
9. Hosts open **RSVPs** for adult/child attendance, declines, no response, complete invited list, and menu requested/claimed/remaining totals and claimants.

Event page content, Information, and pop-up messages share a rich-text editor. Select text to change its font, size, bold, italic, or underline. Every whole-number text size from 10 to 48 px is available, and sizes above 30 px scale down on narrow screens. Use the alignment controls to position a paragraph. Formatting is visible while editing and is saved with the page, event, or pop-up. Use **Add two columns** or **Add three columns** to lay out text and images side by side. Columns stack in narrow views. Place the cursor in the destination before adding an image. Select an image to set its width, left/center/right alignment, description, or link. To move a selected image, place the cursor in the destination and choose **Move image to cursor**. Highlight text and choose **Add link** to link it. Inline PNG, JPEG, and WebP files can be up to 2 MB at upload. Larger inline files are resized to stay within the saved 300 KB per-image limit.

The administrator manages shared invitation, thank-you and holiday templates; hosts use the same editor for private templates and saved cards. Cards snapshot their source design and use one renderer for preview, SVG/PNG download and print. The full-screen editor has a side variable palette and per-item formatting/size controls; drag variables into the preview, resize selections, and snap items to the center/edges. Address invite code is an optional recipient variable, omitted unless added. Select a QR item to set its color or transparent background and add a separate, fully editable text field above it. Shared-template previews use an example QR; cards use the existing household link. Optional QR codes keep existing destinations. Native sharing and email composers never claim delivery. See [shared editors, cards, reminders and deletion](docs/shared-editors.md) for the inheritance model, copy catalog, supported layout controls, private notes, contacts and release instructions.

Text reminders are implemented but **disabled until a separately approved Twilio sender, credentials, webhooks and billing are configured**. No real texts are sent by tests or this default configuration. Administrator account removal requires an explicit scope/email/domain confirmation and receipt-verified cleanup; it is never exercised against live accounts during testing.

### Startup payloads and display images

Host-only Home and public event pages serve large logos, wallpapers and event artwork
as separate image responses. The original artwork stays in the existing record,
with its original format and resolution. Host workspace data stays on demand,
and event template pickers load template names and IDs. Card editors retain their
full templates. An unchanged host startup check returns a small revision response.

### Synchronization and conflict handling

Active pages check authorized server data every 60 seconds and when visibility or connectivity returns. Separate devices see saved changes without sharing browser storage. Polling pauses while an editor or input is active so it cannot erase an unsaved draft. Background refreshes preserve the current page scroll position while adopting updated server content. Close the editor and reload the latest information after a conflict.

Host updates/deletions require the record version (`If-Match`). RSVPs have a version per adult/event. Stale writes return **409**; they never silently overwrite newer data. RSVP capacity validation and reservation run inside one SQLite transaction, so two guests cannot simultaneously claim the last quantity. Attendance is recorded independently for adults and children. A party’s claims are released when nobody in that party is attending. After the RSVP deadline (UTC calendar date), all guest RSVP edits are closed. Existing claims are preserved if a host later reduces a requested quantity.

Guests with recorded responses cannot be silently removed from event invitations; items with claims cannot be removed. Release claims or explicitly delete the event, with confirmation. Deleting an event removes its RSVP records. Guest deletion requires removing associated children and event invitations first; address deletion requires unassigning it from guests.

## Tests

```sh
npm test
npm run format:check
# Use system Chromium, or install Playwright's browser first:
npx playwright install chromium
npm run test:mobile
npm run test:cloudflare
```

Set `CHROMIUM_PATH` to use another Chromium executable. Browser tests use an isolated in-memory database on loopback port 3147 and block all external browser requests. Do not run them against a deployed site. HTTP integration tests use temporary databases and randomly assigned loopback ports. Some managed environments require execution permission for local sockets and browser processes.

The test suite covers two hosts, role/tenant isolation, approvals/passwords, CSRF, suffixes/ambiguous names, shared addresses, individually invited children, RSVP totals, racing quantities, deadlines, record conflicts, persistence after restart, templates/QR, and ordered registries. The browser test exercises approval through RSVP on a phone viewport, checks independent household/event colors, a second host on a tablet, another guest session on desktop, and automatic registry synchronization. CI runs both suites on Ubuntu 24.04, pinned because Playwright 1.58.2 does not support Ubuntu 26.04 selected by `ubuntu-latest`. Keep the runner and Playwright's supported operating systems compatible when updating either. There is no automatic deployment workflow. CI also validates the local Cloudflare Workers/Durable Objects runtime.

## Architecture and runtime configuration

- `server/model.js`: shared SQLite storage, tenant-scoped access, design validation, password/session handling and transactional RSVPs. Large records use transactional chunks compatible with Cloudflare row limits.
- `server/node-store.js`: local Node.js SQLite driver.
- `server/handler.js`: shared HTTP request handling, role authorization, validation, CSRF and QR generation.
- `server/app.js`: local Node HTTP/static-file adapter.
- `cloudflare/worker.js`: Cloudflare Fetch/assets and SQLite-backed Durable Object adapters; one new Worker and database namespace, without touching the gatherings site.
- `public/ui-system.js`, `public/ui-runtime.js`, `public/ui-copy.js`: shared formatting/layout schema and escaped editable copy catalog.
- `public/card-system.js`, `public/editor-tools.js`: one card renderer and shared page/card/reminder editors.
- `server/feature-api.js`, `server/features.js`, `server/reminders.js`, `server/account-deletion.js`: scoped customization, safe field validation, disabled-by-default provider adapter and confirmed deletion.
- `cloudflare/account-cleanup.js`: receipt-based dedicated-resource cleanup.
- `public/app.js`: shared views/forms for administrator, host and guest; one event editor/page, RSVP system and appearance editor.
- `public/style.css`: touch-friendly shared design and fixed toolbar, responsive dialogs, print and safe-area rules.
- `test/`: HTTP integration and multi-session mobile browser checks.

Appearance resolves as **platform defaults → household settings → event overrides**. Household login uses only the first two layers. New events store empty appearance overrides. Changes made with an event’s pencil store only changed/previously overridden values; **Copy formatting from** copies a selected household/event design; **Reset to default colors** requires confirmation. Administrator changes to default formatting preserve existing household/event formatting, while shared wording and position changes apply to every household. Content, images, ordered registries, invitations, menus and styles are JSON records associated with a household; credentials and sessions use separate server-only tables. Private reads and writes are always scoped by the server session, never by an untrusted client-supplied household ID. Public household lookup has an indexed, opaque stable slug.

| Variable                        | Default                 | Purpose                                                                                          |
| ------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------ |
| `PORT`                          | `3000`                  | HTTP listener port                                                                               |
| `HOST`                          | `127.0.0.1`             | Listener address; use `0.0.0.0` behind your chosen trusted HTTPS edge                            |
| `APP_ORIGIN`                    | `http://127.0.0.1:PORT` | Exact public origin, with no path or trailing slash; used for CSRF checks and household QR links |
| `DATABASE_PATH`                 | `var/events.sqlite`     | Central persistent database on a private durable volume                                          |
| `NODE_ENV`                      | unset                   | `production` requires HTTPS `APP_ORIGIN`                                                         |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | none                    | Initial administrator CLI only; never needed by the running server                               |

Cloudflare is the selected deployment target, using a separate `events` Worker and SQLite-backed Durable Object in the owner's chosen account. See [deployment and administrator bootstrap instructions](docs/cloudflare.md). `npm run deploy:cloudflare` requires working Cloudflare authentication; configuration or a dry run alone does not establish a live deployment. No custom domain route or existing gatherings resource is changed. The administrator can complete one-time browser setup at `/setup` using a securely configured `ADMIN_SETUP_TOKEN` secret. No local installation is needed. Passwords are hashed server-side, setup is origin-checked and rate-limited, and a durable completion marker locks it permanently after creating the administrator. Existing administrators are unaffected. See the deployment guide for the dashboard steps.

The original Node server remains available for local development or a separately chosen single-server host. Its database lives at `DATABASE_PATH`; the Cloudflare adapter uses Cloudflare's durable storage instead. The local database is never silently uploaded to Cloudflare. Multiple Node replicas need a shared database service rather than separate database copies. Use SQLite-consistent backups for the local server; cloud storage recovery/exports require an operator procedure as documented in the deployment guide.

## Security and limits

Host passwords are salted with Node’s scrypt; random sessions are stored only as SHA-256 hashes, expire server-side, and use HttpOnly, SameSite=Strict cookies (Secure in HTTPS). Administration and host sessions last eight hours; guest sessions last seven days. Logout revokes the server session. All mutations require the exact configured Origin. Responses are no-store; a CSP limits resources to the application and uploaded raster images. Uploads are limited to 2 MB per image, names and settings are validated, and registry URLs reject executable schemes and embedded credentials. Rendering escapes user content. Private data and credentials must never enter the repository.

**Guest sign-in requires a private invite code.** Hosts privately share each address’s four-digit code from Address Book. People explicitly assigned to one address share its code; moving an entry gives it the destination code and revokes old access. Entries without an address have an individual fallback code. Stable guest identities and existing responses stay intact. Household links and QR destinations remain unchanged and are navigation links only. Legacy name-only guest sessions must sign in again with their code; saved responses, invitations and guest IDs are preserved. Similar names/addresses produce private suggestions, never automatic linking. A host’s Use Existing choice requests a link; the existing guest must approve with their code before invitations become shared. Mistaken links can be reversed with confirmation, restoring the prior identity and revoking affected sessions without changing address codes. See [family workspace and shared identities](docs/family-workspace.md) for rollout, permissions and recovery.

[AGENTS.md](AGENTS.md) is the permanent development rulebook. Only `kasstmaster/events` may be modified; the other repositories are read-only references.

## Household web addresses

Registration derives the household address from the entire entered household name immediately as the host types: `Dubois` → `dubois.ilymmd.com`, `Raudman` → `raudman.ilymmd.com`. The preview is text only; there is no separate domain input. No added “the”, pluralization, words or collision suffixes. The server derives and atomically claims the same label when approved registration succeeds. Invalid, reserved, retired or occupied names fail without consuming approval; choose a different household name. Hosts cannot change their address in registration, settings or API calls. Existing claims are preserved; later display-name edits never rename their domain. Existing accounts without a claim remain on their opaque links; there is no automatic backfill.

Normalization is shared by server and browser: Unicode NFKD, remove combining accents U+0300–U+036F, lowercase, remove straight/curly apostrophes, replace other non-ASCII letter/digit runs with a hyphen, trim hyphens and truncate to 63 characters (trim any trailing hyphen again). Final labels must contain 3–63 ASCII letters/digits/internal hyphens. Reserved site/platform names, `themeyers` and `xn--` labels cannot be claimed. Empty/short/unsupported names require another household name; normalization can collide and does not grant ownership.

A claim remains **pending** until its exact DNS record, gateway route and authoritative routing state are verified. Sharing and new QR codes use stable opaque `/h/...` links while pending. Existing opaque links/QR remain valid. Unknown/retired routed names fail closed. The shared application and database serve every hostname.

Automatic routing is implemented in the existing events Durable Object: registration atomically queues a job; alarms create only conflict-free exact DNS/routes, verify the hostname through the gateway, then mark it active. Failed/partial work stays pending with durable retries and opaque-link sharing. No separate application or household database, wildcard, host-accessible token or per-registration deployment is needed. The approved runtime setup needs a domain-account token scoped to ilymmd.com DNS Edit, Workers Routes Edit, and account Workers Scripts Read, stored only as the events runtime secret `HOUSEHOLD_DNS_TOKEN`, plus `HOUSEHOLD_ROUTING_ENABLED=true` on both Workers. A five-minute recovery cron wakes the same object. The owner-approved routing service and runtime credential are deployed; live activation remains pending until all hostname verification checks pass. Fixed stage/status diagnostics distinguish runtime denial from shared-handler failures without logging request or credential values. See [architecture, permissions, deployment and rollback](docs/household-subdomains.md).

## Private family workspace

Hosts open **Family workspace** alongside event tools. Owners create separate owner/administrator/member/kid sign-ins without requiring email for children. The workspace provides household-created folders, lists/categories with versioned collaboration, private home records/documents, tasks and recurring assigned chores and in-app reminders. There are no sample lists or required categories. Explicit child access is enforced on every record, enclosing folder, file, search/feed and notification; assigned chores never expose linked private records. Only the owner controls ownership and household administrators. The platform administrator still edits visual page defaults rather than individual household pages.

Files use existing private SQLite storage, limited to 2 MB each and 20 MB per household. Notifications are in-app only: no push, email or SMS delivery is configured. Read [permissions, operations and release safeguards](docs/family-workspace.md) before rollout. Tests use isolated synthetic records, including concurrent items, child revocation, imports, private downloads, recurrence, cross-domain code sign-in and mobile/desktop workflows.

See [visual/address/card release operations](docs/visual-address-card-release.md) for the current four-digit address-code rollout, optional invitation variable, full-page editor and recovery safeguards. The shared code is an address-group credential rather than a private individual password; names select the adult, and duplicate name/suffix matches in one group fail closed. Codes are not automatically embedded in links or QR images.

See [shared navigation](docs/shared-navigation.md) for the common workspace/Address Book browsers, fixed role-specific toolbars and release verification.

See [fixed toolbars and inline editing](docs/fixed-toolbars-inline-editing.md) for the five-category migration, inline Address Book, role-specific Settings and administrator management/defaults.

In Address Book, **Invite Guests** enables multi-selection; **Uninvited Guests** filters contacts not invited to any saved event. The sticky green **Select Event** action opens the host's event picker. Choosing an event adds invitations without sending messages or changing existing responses. Child selection includes the designated adult, and Cancel clears the unsaved selection.

Address Book displays the four-digit **Guest ID** beside its address title; everyone explicitly assigned to that address shares it. Individual RSVP identities stay separate. Unmatched address searches show **Not found** with a red border and **Create new address**. The inline form has Street / PO Box, City, State and Zip Code with browser autofill and prefilling from recognizable mailing text. Unfamiliar old addresses are retained. List/contact name buttons use equal padding on all sides. Routine connected/updated/sync banners are hidden; failures and conflicts remain visible.

[Optional Meyer AnyList sync](docs/meyer-anylist.md) adds host-only controls to the operator-selected existing household, using the same shared contacts code. It reads AnyList without changing it and preserves website invitations, responses, notes and address credentials. After starting a sync, progress and completed contacts update automatically while the page is open; unsaved editors remain protected. It uses the same `GITHUB_TOKEN`, `ANYLIST_EMAIL`, `ANYLIST_PASSWORD` and optional `ANYLIST_LIST_NAME` setting names as Gatherings, configured separately for Events. Secure Events-specific callback configuration and workflow publication are required; other accounts have no integration controls or API access. Dropbox remains unchanged.

Hosts no longer select a text-reminder consent checkbox. A submitted explicit adult RSVP records phone-scoped enrollment and one confirmation saying **Reply STOP to opt out**. It uses the existing disabled-by-default provider and honors STOP, unchanged phone/invitation eligibility and at-most-one delivery attempt. Other skipped adults/children are not enrolled by someone else's RSVP. Disabled submissions never send later when a provider is activated. No live messages are sent during validation.

Host and guest event pages share the same event-body layout, including information, RSVP/registries/upload buttons, table and personal plans. The household-name “invites you” line is removed. Hosts have their own toolbars; their RSVP button selects an invited person for a manual RSVP, using the same address-party validation and response versions. Hosts can record answers after the guest deadline without enrolling guest SMS consent or sending a confirmation. Read-only guest experience preview remains separate. In **Edit Event**, **Template** opens the shared invitation/card editor and **Table** opens the event menu editor with reusable private table templates. Save/update templates separately; applying one appends fresh items to the event draft, and deleting a template requires confirmation without changing existing events. Hosts can double-click their content (description, dates/time, address, artwork, upload link and menu items) to open the same focused editor. Legacy event notes are retained in storage but have no visible editor/menu. Shared interface wording and layout remain administrator-only.

An existing host can receive separate platform administrator permission while keeping their normal household/event pages and bottom toolbar. Their Home top toolbar adds Approvals, Hosts, Defaults and Templates. A current administrator grants this from Hosts using their password and the exact target email; the promoted host signs in again and verifies the tools before removing the old administrator through Hosts. Removal requires the promoted host's password and exact old email, revokes the old sessions and keeps setup permanently closed. This is account data on the shared application, with no special household build. Live promotion/removal requires an authenticated session and is not performed by tests.

Administrator three-dot menus include **Preview guest experience**, scoped and read-only. Ordinary hosts cannot invoke preview. Guests' Home uses the same event cards, showing only invited events with nearest upcoming dates first (then undated and recent past events). Editing toolbars are opaque in the selected container color; normal page/container transparency is preserved.

Host Home introduces **Address Book** in a container above **Family Workspace**, with an Open button for each, followed by invitations. Those destinations are no longer in the toolbar. **Share Invitation** and **Settings** are in host bottom navigation; appearance modes and inline Details are inside Settings; host bottom navigation is Home. Guests/family members and legacy administrators also open Settings from their three-dot menu. Existing role restrictions, Home-only promoted-administrator tools and guest invitation ordering stay intact. All dedicated notes fields/sections and maintenance-note text are removed from the interface; saved legacy notes remain stored and are preserved by normal edits.

In Address Book, contact checkboxes are always visible. **Invite** and **Uninvite** in the bottom toolbar show a top-toolbar **Select an Event** button that opens a centered popup with multi-event selection, **Confirm** and **Cancel**. Uninviting requires confirmation and removes selected people's saved RSVP entries from those events, retaining private response history. Selecting an adult includes their children; a child can be selected on their own. Contact records, address codes, content and other events remain unchanged. No messages are sent. Cancel makes no changes.

Private household notes belong to saved contact addresses and appear in tiny text only in the owning host’s Address Book and RSVP dashboard. Edit notes uses a versioned address save; guest/public/preview/card/family payloads exclude them. AnyList category titles supply the household name and mailing address (`Title - Street / PO Box, City ST ZIP`), including structured city/state/ZIP without an extra comma. Sync preserves notes, address Guest IDs, person associations and saved responses.

The shared Containers appearance category includes an uploaded PNG/JPEG/WebP image (up to 2 MB) and independent image opacity from 0–100%. The image is a separate surface layer so text stays opaque; Save/Cancel, inheritance, copy and reset use the same shared editor. Editing toolbars remain solid. RSVP fills its action row, and summary counts fit narrow screens without a horizontal scrollbar.

Event Settings offers Default Mode and Custom Mode. Default Mode follows the current home design, including custom home colors; Custom Mode opens the complete event-only formatting editor. Switching to Default Mode clears appearance overrides without changing event content or responses.

On the host Home page, Settings is below the event list and its archived events.
On an owned event, Settings follows Information. **Manage Event Pages** opens
the pages and roles lists together, with a shared **Create** menu. The toolbar
Settings button scrolls to the Settings section. In **Event Details**, hosts can
hide invited and attending totals from guests while retaining them in host views.
Event page buttons replace the Information panel in place and preserve the rest
of the event. The page editor preserves line breaks, spacing, and inline marks.
Event sections use separate panels inside an outer container. Use **Custom Colors
Mode → Containers → Outer container** to edit its image, color, opacity, and
border. Event content follows the Meyer reference, with a 1,000 px outer container cap,
900 px inner panels, and narrower gutters on phones. **Inner containers**
groups the corresponding controls for the panels.
Use **Copy Formatting** in Settings to choose a source and preview before saving.
**Titles**, **Description**, and **Text** each offer a shadow and an outline.

Back returns to the actual previous page visited in the current signed-in session, including workspace folders, linked records, settings and search context. Home remains the landing-page action. If history is unavailable or access to the previous record was removed, Back reports that instead of sending the user elsewhere.

On signed-in Home, Address Book and Cards & Invites share the first row when space permits; Family Workspace remains below. Cards & Invites shows previews below each template title. Full-size artwork remains available when opening a template. Templates can be edited without an event. Selecting an event includes its QR code on exported cards. Invitation cards use two columns on larger screens and one column on small screens under one shared invitation title. Host event menus retain event details and Settings; invitation/menu editing is available through Home Invitation Cards and event details, while Share Invitation is in bottom navigation.

In **Cards & Invites**, use **Card → Design** to switch between the invitation and
its optional RSVP card. Set a solid color or upload background artwork under
**Background**, and use **Variables → Add** to add text, positioned images,
household details or a QR code. Main controls sit beside the Gather logo. Their
options open in the left panel, and the preview scrolls independently with zoom
controls. A reusable template can stay in your workspace or
be shared with signed-in hosts. During recipient generation, the host chooses
whether to include the RSVP card. When it is omitted, the main invitation always
includes the invitee household name and ID. Position those fields in the editor,
or Gather adds the missing details below the artwork.

On a host event, **Manage Event Pages** lists pages and roles for editing or removal. Use **Create** in the bottom toolbar to add a page or role. Page access settings show only the options for the selected audience. Assign event roles through Address Book search. Invited guests enter their Household ID and choose a name beneath RSVP to see the pages available to that member. Everyone in the invited household can use those buttons.

Address Book and Cards & Invites stay side by side on phones, with small descriptions. Shared address headings show the title, Household ID, mailing address, private-notes pencil and a checkbox for selecting everyone in the household. Contact menus offer Invite and Uninvite. Sync AnyList sits beside the bulk invitation controls. Event cards combine card/invitation tools under Invitation Cards; event Settings offers Default Mode and Custom Mode. Share Invitation is in the host event bottom toolbar. Preview guest experience is restricted to platform administrators on both UI and API.

Formatting separates Containers, Toolbars and Buttons, alongside Background, Titles, Description and Text. Each surface/label role is independent; legacy records preserve their old appearance and new saves retain that separation. Bottom navigation/menu button backgrounds, borders and image layers stay transparent; editing-toolbar controls use Buttons formatting. Copy Formatting appears in Settings. Card and template editors share the same reduced top gap.

All host pages using household formatting offer Light Mode, Dark Mode and Custom Mode inside Settings through the same shared editor/preset system. Default events follow the full home appearance; explicitly custom events retain their own design. Card/template documents and drafts remain independent. Share Invitation and Settings are in host bottom navigation; existing Create and Search controls appear at the top right only on their original pages. Page titles are centered in the top toolbar. Modes form a four-column icon row directly beneath Family Members. Appearance and Details have no separate panel backgrounds or borders; Details fields appear inline below Settings actions. Container background opacity supports 0–100%, with text remaining opaque and image opacity controlled separately. Event details place Potluck & drinks above Who’s invited?

Settings opened from an event replaces household Details with Event Details, using the same versioned editor fields and confirmations. Default/Custom event modes remain scoped to that event. Unchanged background polls retain existing controls, active clicks and saves defer background adoption, and independent initial reads run concurrently to reduce page-change delay.

Address Book sorts household groups by name and retains insertion order among adults and among children, with children below adults. Invite and Uninvite appear in the bottom toolbar; authorized AnyList Sync remains in the top toolbar. Contact sorting/manual movement controls are omitted. Family Workspace puts My Tasks and a dedicated Sort menu in the top toolbar and updates live without a manual Refresh button. Shared button groups use equal horizontal/vertical gaps.

Address Book always shows contact checkboxes. Invite and Uninvite require a selection and then one or more event choices. Cancel clears selection without saving. Required adult/child additions depend on the chosen operation and do not contaminate explicit selection when switching operations.

Create/Sort labels inherit the same toolbar color, font, size and style as other bottom actions. Container images use the page background color as their backing, so image opacity never reveals the separate container fill (including nested surfaces). Choosing a container background color removes the image in that draft; Save/Cancel and inheritance retain their existing scope.

Page three-dot menus remain only when they contain unique actions. Ordinary event pages edit details through bottom Settings and omit the redundant Edit event details menu. Administrator preview and list filtering options remain in their menus when available.

Event Settings places **Layout** beside **Custom Mode**. Choose Default or Invitation style for event information. Invitation style uses a bold uppercase weekday/date, uppercase serif time, italic serif address and a short “Kindly RSVP by” line; the time, address, and RSVP line follow the event’s description font and color. Selecting Times New Roman uses the Meyer font stack and lining numerals. Save Layout persists only the owned event’s choices; Cancel leaves it unchanged. Hosts and guests share the same renderer. Administrator examples include each variant and the layout chooser for shared wording/default editing.

On host event pages, **Evite** opens the event link and QR options. **Send Evite** prepares a short message with the RSVP link and lists invited adults with textable phone numbers. Open each draft and send it in Messages. When the browser supports file sharing, choose **Share Evite with image** beside a guest, then select Messages and that recipient. On other browsers, use **Copy message** if the draft opens empty and **Download invitation image** to attach the card in Messages.

Event Print uses bottom navigation for hosts and guests; the top toolbar keeps the logo and attendance counts. Registration defaults to requesting a family icon from Kassandra, with an explicit optional upload choice. Persist the request on the new household and show its status in administrator Hosts; send no email or messages. Existing household icons and other household records remain unchanged.

Signed-in invitation choosers have one shared title above the cards: “Your events” for owned host events and “You’re invited to gather” for guest invitations, with two columns on larger screens and one column on small screens. Keep the title and grid together through administrator ordering. On phones, host actions stack below each card’s details to fit the single-column layout without horizontal overflow; View Event fills the same width as those actions. Desktop View Event keeps its natural width. Household icons remain on their cards.

Create/Sort triggers reuse the same toolContents renderer and nav-control formatting as other toolbar actions. Menu wrappers have no details border or padding; expanded triggers have no underline.

All bottom navigation uses one shared equal-column layout so actions, spread evenly across the toolbar on phones and desktops.

Home event cards show the inviting household’s uploaded icon. No generic house symbol substitutes for the uploaded household image. Event artwork remains inside the event.

The Home Address Book, Cards & Invites and Family Workspace containers omit visible headings while retaining their descriptions, labeled Open buttons and accessible section names.

Current shared navigation puts Search, Create, Sort, My Tasks and scoped Sync at the far right of the top toolbar on their existing pages. Address Book Invite/Uninvite remain in bottom navigation and require a selection; The Select an Event button above opens a centered multi-event popup with Confirm/Cancel. Preserve labels, icons and roles. Create opens the primary creation form directly, without a selection menu. Family creation exposes the existing types, including Folder, inside the form and preserves drafts when switching types. Address Book and its Home Open button are named Address Book. Home workspace descriptions share one formatting rule. Event cards collapse to one column below 760px and retain normal typography; View Event fills the width when its actions stack. Use uploaded household icons, never generic house substitutes or event artwork.

Settings modes reuse the shared browse-row renderer, with icons outside their text buttons and the same button typography as other Settings actions. No forced bold or special mobile font size applies.

Event Details offers optional Information with selected-text bold, italic, underline and website/email links. Store only bounded validated text runs, never arbitrary HTML. Shared host/guest rendering escapes text and restricts links to HTTP, HTTPS and mailto. Empty or whitespace-only Information hides its section. With no menu items, omit the Something to share section. Information remains immediately above the menu section (or personal plans if no menu exists), including one-container mode and administrator examples. Preserve information when omitted from unrelated versioned event saves. No extra appearance category or arbitrary host layout editing is introduced.

The completed shared-account/card integration is documented in [shared accounts and reconciliation](docs/shared-accounts-preview.md): private guest usernames, one-time family profiles, reciprocal Address Books, recipient-specific card e-vites and explicit two-way AnyList sync. SMS stays disabled; live provider acceptance is separate from synthetic checks.

Event invitation selection opens Address Book in selection mode from Create, Event Settings or the event toolbar’s Invite action. Unsaved event fields and files are retained until selection is applied or cancelled. Address Book and host RSVP views share household ordering: adults first, then children, each in creation order. Child surnames are hidden without removing legacy stored values. RSVP dashboards show one household group across response statuses, separate adult/child totals and right-aligned RSVP actions. Your Plans follows RSVP on event pages. White editable fields use dark text, and saved event/card text preserves deliberate leading spaces. Settings Save is in the top toolbar and Sign Out is last.

In Event Details → Information, highlight words and choose Pop-up text (before Add link) to attach an explanation. Guests can click or keyboard-activate those words to read the explanation in a dialog. Explanations support formatted text and retain line breaks. Each selected phrase can open either an explanation or a link. The explanation itself can contain links, images, and columns. Hosts can edit or remove them without changing RSVPs.

Guest Home uses Dark Mode and displays the guest's full name. Each invitation card retains its inviting household's appearance; opening an event retains that event's appearance and access rules. Household invitation pages show the host name above “INVITED YOU TO A NEW EVENT.” Family sign-in fields and validation messages use “Username.” Notifications and validation messages use readable page text with transparent backgrounds.

Account information ownership, restricted administrator recovery controls, private guest links and the disabled-SMS rollout boundary are documented in [Account permissions](docs/account-permissions.md). Central registered information and verified contacts are separate from hosts' local Address Book entries and private notes.

### Full-page RSVPs and host-family participation

RSVP opens as a dedicated page using the shared form and event appearance.
Successful guest or host submissions return to that event; failed/stale writes
keep the form available. Guest event toolbars show aggregate attending and
invited counts without revealing other families' details. Existing guest
invitations, UTC deadline checks, skipped responses and menu reservations remain
unchanged.

Every hosted event's RSVP chooser/dashboard starts with **Your family**, using
existing enabled family accounts and the host's own central family profile.
Participation is optional. Only attending host-family members contribute to
attendance; they never increase invited, declined or unanswered totals. Their
responses are event-scoped, versioned and use the same transactional RSVP/menu
checks as guest responses. No guest contacts, sign-in credentials or invitations
are created for this purpose. See [RSVP security](docs/security.md#host-family-rsvps).

### Address Book selection and multiple-event invitations

Host Address Books always show contact checkboxes. Invite and Uninvite remain in
the bottom toolbar and are disabled when nothing is selected. Choose an action,
then click the top **Select an Event** button to open a centered popup and check
one or more owned events. **Confirm** and **Cancel** are inside the popup. All chosen events are checked
and changed in one transaction; a stale event or invalid selection changes none.
No messages are sent by these actions.

Explicit Uninvite removes selected people from the selected events' RSVP lists,
regardless of attending, declined or skipped answers. Their active attendance and
party menu claims are removed/released for those events. Historical response
copies remain private; hidden version markers prevent old forms overwriting new
answers after reinviting. Reinviting starts without restoring old answers. Removing
only a child keeps the invited adult's own answers and shared party claims.
Contacts, household relationships, account credentials, and other events remain
unchanged. Ordinary event-editor saves retain their existing RSVP protections;
use the confirmed Uninvite action for these intentional removals.

Hosts and guests use the same Address Book container/description components.
Guests retain their existing shared-contact Remove/Block permissions; host
invitation controls do not grant them event-management access. The home-page
Review shared guest links option is removed; existing matching, approval and
shared-information update APIs remain unchanged.

Event Details supports separate optional photo/video upload and viewing URLs.
When configured, Upload Photos & Videos and View Photos & Videos appear below
RSVP and registries, with the same full-width button formatting. Clearing either
URL hides only that action. Sharing permissions remain controlled by the linked service.

Family Members opens the single Family roster editor, including saved adults and
children without sign-in accounts. Details no longer repeats this roster. A host
may explicitly create an optional sign-in for a saved family member; this links
to their existing roster identity without adding a duplicate RSVP participant or
changing saved attendance. Existing workspace accounts and histories remain
available in Family. Removing a roster member archives their information and
revokes their linked workspace access without deleting RSVP history.

Settings always uses the standard light palette when the household explicitly
uses Light Mode, and the standard dark palette otherwise. Custom household/event
colors and images do not style Settings. This is a display rule only: saved page
formatting and event overrides remain unchanged.

### Staged passwordless Gather and QR RSVP enclosures

The shared passwordless system, universal Gather entry/PWA, household-branded
entry pages and separate QR RSVP cards are implemented behind explicit approval
flags. Existing login methods and production settings remain unchanged by default.
Authentication SMS has a separate gate from optional reminders/e-vites. System
administration requires strong step-up authentication. See
[passwordless rollout and verification](docs/passwordless-gather.md) for the flags,
required domain/gateway/SMS approvals, legacy migration and device limitations.

Family now opens as a read-only list with per-person Edit controls. New adult
membership uses reviewed central identities; child sign-in is off by default and
requires approved verified delivery. Reviewed release/adulthood transitions retain
identity and history. Duplicate approved household names receive permanently
reserved numbered hostnames. These source changes do not activate SMS or DNS.

Ticket 01 SMS-authenticated devices are remembered across ordinary browser/app
restarts without inactivity sign-out. Device credentials remain revocable and
rotate during use; current household permissions are checked on every request.
Browser/OS storage restrictions still apply. See
[Persistent sign-in](docs/passwordless-gather.md#ticket-01--persistent-sign-in-remember-users).
SMS activation and live delivery remain separately gated.

Ticket 01 now stages Firebase phone-code authentication behind separate disabled
activation flags, reusing remembered Gather device sessions. Recover Account submits
a private, password-confirmed system-administrator review; names and Household IDs
are lookup hints only. Outbound SMS invitations, event reminders and RSVP/username
texts are retired; manual invitations, cards, QR and in-app flows remain. Legacy
access stays available during controlled migration. See [Firebase setup and limits](docs/firebase-auth.md).

Firebase verification is centralized at `gather.ilymmd.com`. Household sign-in keeps
its branding and uses a server-validated return context plus the existing secure
session handoff; valid local sessions are reused. New active household subdomains
need no individual Firebase domain entry. Activation remains separately approved.
See [central routing and device limits](docs/firebase-auth.md#shared-central-verification-and-authorized-return-contexts).

The [isolated real-Firebase harness](docs/isolated-firebase-test.md) uses a temporary
Gather database/private Chromium profile, configured fictional numbers and Firebase's
official testing verifier. A separate genuine reCAPTCHA check cannot send messages.
Production flags/data stay unchanged. Run `npm run test:firebase:isolated` for the
fully offline regression; the real-provider runner is manual opt-in and never runs
in CI. It cannot claim verification of the normal real-captcha-to-SMS delivery chain.

The [staged production provenance diagnostic](docs/production-provenance-diagnostic.md)
compares exact historical/current Worker module bytes, complete historical asset
manifests and runtime inventory using read-only operations. It requires separate
owner approval to run. The permanent release guard verifies trusted receipts, code,
assets and protected configuration before recognizing configuration-only versions.
Live verification remains required; source preparation does not deploy anything.
