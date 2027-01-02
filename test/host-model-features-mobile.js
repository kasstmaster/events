// Synthetic isolated data only; network denied outside loopback.
import assert from "node:assert/strict";
import {
  selectAppearanceCategory,
  clickNavigation,
} from "./helpers/navigation.js";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { cardFields, newCard } from "../public/card-system.js";
import { icon } from "../public/icons.js";
import { Store } from "../server/node-store.js";
import { createApp } from "../server/app.js";
import {
  isolateAddressBook,
  addressBookCheckpoint,
} from "../server/recipient-isolation.js";
import { persistentHostSession } from "../server/host-signup.js";
import { hostFamilyMembers } from "../server/host-family.js";
import { ensureHostRoster } from "../server/host-roster.js";
import {
  publicEventReference,
  recipientHouseholdID,
} from "../server/public-invitations.js";
async function assertSettingsButtonStyle(section, popupID, action) {
  const styles = await section
    .locator(
      `button[popovertarget="${popupID}"], button[data-action="${popupID}"], button[data-action="${action}"]`,
    )
    .evaluateAll((buttons) =>
      buttons.map((button) => {
        const style = getComputedStyle(button);
        return [
          style.backgroundColor,
          style.border,
          style.borderRadius,
          style.color,
          style.font,
          style.padding,
          style.textAlign,
        ];
      }),
    );
  assert.equal(styles.length, 2);
  assert.deepEqual(styles[0], styles[1]);
}

const origin = "http://127.0.0.1:3246",
  password = "Synthetic-native-feature-password",
  store = new Store();
await store.createAdmin("admin@example.test", password);
store.run(
  "INSERT INTO approvals VALUES(?,?)",
  "host@example.test",
  "synthetic",
);
const host = await store.register({
  email: "host@example.test",
  password,
  name: "Synthetic Household",
});
isolateAddressBook(
  store,
  host.household,
  addressBookCheckpoint(store, host.household).fingerprint,
  "synthetic",
);
ensureHostRoster(store, host.household);
const household = store.household(host.household);
store.put(
  "household",
  host.household,
  host.household,
  {
    ...household,
    appearanceMode: "custom",
    design: { ...household.design, background: "#224455" },
    logo:
      "data:image/png;base64," +
      readFileSync(
        new URL("../public/gather-192.png", import.meta.url),
      ).toString("base64"),
  },
  household.version,
);
const guestAddress = store.put("address", "evite-household", host.household, {
  label: "Casey Example household",
  lines: "12 Example Lane",
  phone: "(555) 010-0100",
});
const guest = store.put("guest", "test-recipient", host.household, {
  first: "Casey",
  last: "Example",
  phone: "",
  suffix: "",
  address: guestAddress.id,
  foodPreferences: { allergens: ["citrus", "dairy"] },
});
const event = store.put("event", "test-event", host.household, {
  title: "Synthetic event",
  icon: store.household(host.household).logo,
  description: "Unchanged shared renderer",
  date: "2027-02-01",
  time: "Two o'clock",
  deadline: "",
  address: "19 Private Lane, Santa Rosa, CA 95401",
  invited: [guest.id],
  menu: [{ id: "tea", name: "Iced tea", quantity: 2, kind: "drink" }],
  customItemsEnabled: true,
  requireMenuSelectionForCustomItems: true,
  registries: [
    { id: "gifts", title: "Registry", url: "https://example.test/gifts" },
    {
      id: "books",
      title: "Book registry",
      url: "https://example.test/books",
      confirmation: [{ text: "A note about books" }],
    },
  ],
  uploadURL: "https://example.test/uploads",
  information: [{ text: "Additional event information" }],
  containerLayout: "single", // A saved legacy layout still renders separate sections.
  appearanceMode: "custom",
  design: { background: "#554422" },
});
store.put("event", "archived-event", host.household, {
  ...event,
  title: "Archived gathering",
  menu: [
    {
      id: "past-drink",
      name: "Lime punch",
      kind: "drink",
      quantity: 5,
      ingredients: ["lime juice"],
    },
  ],
  date: "2000-01-01",
  invited: [],
});
const reference = publicEventReference(store, host.household, event.id);
const server = createApp({
  store,
  origin,
  env: {
    HOST_ONLY_MODEL_ENABLED: "true",
    HOST_ONLY_MODEL_ACTIVATION_APPROVED: "true",
  },
});
server.listen(3246, "127.0.0.1");
await once(server, "listening");
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH ||
    (existsSync("/usr/bin/chromium")
      ? "/usr/bin/chromium"
      : chromium.executablePath()),
  args: ["--no-sandbox"],
});
const background = (page) =>
  page
    .locator("html")
    .evaluate((el) => getComputedStyle(el).getPropertyValue("--bg").trim());
try {
  for (const width of [390, 768, 1366]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
    });
    await context.route("**/*", (r) =>
      new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
    );
    const page = await context.newPage(),
      errors = [];
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.goto(origin);
    await page.locator('form[data-form="host-login"]').waitFor();
    await page.locator('[name="email"]').fill("host@example.test");
    await page.locator('[name="password"]').fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.locator('[data-home-card="contacts"]').waitFor();
    assert.equal(await background(page), "#224455");
    assert.equal(
      await page
        .locator('[data-home-card="contacts"] [data-address-book-description]')
        .textContent(),
      "Select contacts to invite or uninvite them from your events.",
    );
    if (width === 390) {
      await page.locator('[data-home-card="contacts"] button').click();
      await page.locator(".address-book-panel").waitFor();
      assert.equal(await background(page), "#151719");
      assert.equal(
        await page
          .locator(".address-book-panel [data-address-book-description]")
          .textContent(),
        "Select contacts to invite or uninvite them from your events.",
      );
      await page.locator('.toolbar [data-action="home"]').click();
      const requests = [];
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (url.pathname === "/api/host/qr")
          requests.push(url.searchParams.get("event"));
      });
      store.put(
        "private-template",
        "starter-template",
        host.household,
        newCard("Starter template"),
      );
      await page.locator('[data-home-card="cards"] button').click();
      await page
        .locator(
          '[data-action="use-card-template"][data-id="starter-template"]',
        )
        .click();
      await page
        .locator("#card-preview-canvas image")
        .waitFor({ state: "attached" });
      assert.equal(
        await page.locator("#card-preview-canvas image").getAttribute("href"),
        "/card-qr-example.svg",
      );
      const download = page.waitForEvent("download");
      await page.locator('[data-action="download-card"]').click();
      const exported = readFileSync(await (await download).path(), "utf8");
      assert.doesNotMatch(exported, /card-qr-example|data-qr-modules/);
      await page
        .locator("#top-navigation")
        .getByRole("button", { name: "Back", exact: true })
        .click();
      await page.getByRole("button", { name: "Create", exact: true }).click();
      const canvasQR = page.locator("#card-canvas image");
      await canvasQR.waitFor({ state: "attached" });
      assert.equal(await canvasQR.getAttribute("href"), "/card-qr-example.svg");
      assert.deepEqual(requests, []);
      await page
        .locator('[data-action="card-tool-category"][data-id="Card"]')
        .click();
      await page
        .locator('[data-action="card-tool-action"][data-id="Event"]')
        .click();
      const eventQR = page.waitForResponse((response) =>
        response.url().includes("/api/host/qr?event=" + event.id),
      );
      await page
        .getByLabel("Populate from event", { exact: true })
        .selectOption(event.id);
      assert.equal((await eventQR).status(), 200);
      assert.ok(requests.every((id) => id === event.id));
      const cardTool = (category, action) =>
        page
          .locator(
            `[data-action="card-tool-${category ? "category" : "action"}"][data-id="${action}"]`,
          )
          .click();
      await cardTool(true, "Card");
      await cardTool(false, "Design");
      assert.ok(
        await page
          .getByRole("complementary", { name: "Card editing options" })
          .getByRole("button", { name: "Design", exact: true })
          .isVisible(),
      );
      await page
        .getByRole("button", { name: "Add RSVP card", exact: true })
        .click();
      await cardTool(true, "Variables");
      await cardTool(false, "Add");
      assert.equal(
        await page.getByText("Edit Your Card", { exact: true }).count(),
        0,
      );
      assert.ok(
        await page.locator(".card-variable-list").evaluate((list) => {
          const panel = list.closest("aside").getBoundingClientRect();
          const preview = document
            .querySelector(".card-preview-panel")
            .getBoundingClientRect();
          const toolbar = document.querySelector(".card-editing-toolbar");
          const back = document
            .querySelector('.top-shell [data-action="page-back"]')
            .getBoundingClientRect();
          const row = toolbar.getBoundingClientRect();
          return (
            panel.right <= preview.left &&
            row.top < back.bottom &&
            row.bottom > back.top &&
            getComputedStyle(toolbar).flexWrap === "nowrap"
          );
        }),
      );
      assert.ok(
        await page.locator(".card-variable-list").evaluate((list) => {
          const [first, second] = list.children;
          const widths = [...list.children].map(
            (button) => button.getBoundingClientRect().width,
          );
          list.style.width = "1px";
          const wrapsWithoutShrinking =
            second.offsetTop > first.offsetTop &&
            [...list.children].every(
              (button, index) =>
                Math.abs(button.getBoundingClientRect().width - widths[index]) <
                1,
            );
          list.style.removeProperty("width");
          return wrapsWithoutShrinking;
        }),
      );
      const zoomIn = page.getByRole("button", { name: "Zoom in" });
      const zoomReset = page.getByRole("button", { name: "Reset zoom" });
      for (let step = 0; step < 4; step++) await zoomIn.click();
      assert.equal(await zoomReset.textContent(), "200%");
      assert.ok(
        await page.locator(".card-preview-area").evaluate((area) => {
          area.scrollLeft = 24;
          return area.scrollLeft > 0;
        }),
      );
      await page.getByRole("button", { name: "Zoom out" }).click();
      assert.equal(await zoomReset.textContent(), "175%");
      await zoomReset.click();
      assert.equal(await zoomReset.textContent(), "100%");

      await page.getByRole("button", { name: "Image", exact: true }).click();
      await page
        .getByRole("complementary", { name: "Card editing options" })
        .getByLabel("Positioned image")
        .setInputFiles({
          name: "fixture.png",
          mimeType: "image/png",
          buffer: Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZlZsAAAAASUVORK5CYII=",
            "base64",
          ),
        });
      await page
        .locator("#card-canvas image[data-card-element]")
        .waitFor({ state: "attached" });
      await cardTool(true, "Card");
      await cardTool(false, "Design");
      await page
        .getByRole("button", { name: "Edit main invitation", exact: true })
        .click();
      await cardTool(false, "Save Template");
      await page
        .getByLabel("Share template with other hosts", { exact: true })
        .check();
      await page.locator('.editor-actions [data-action="card-save"]').click();
      await page
        .locator('[data-action="edit-private-template"][data-id]')
        .filter({ hasText: "Untitled card" })
        .waitFor();
      const pair = store
        .list("private-template", host.household)
        .find((card) => card.name === "Untitled card");
      assert.equal(pair.shared, true);
      assert.ok(
        pair.rsvpCard.elements.some(
          (element) =>
            element.field === "image" &&
            element.image.startsWith("data:image/png"),
        ),
      );

      await page
        .locator(`[data-action="use-card-template"][data-id="${pair.id}"]`)
        .click();
      await page.locator('[data-action="card-preview-edit"]').click();
      await cardTool(true, "Card");
      await cardTool(false, "Event");
      await page
        .getByLabel("Populate from event", { exact: true })
        .selectOption(event.id);
      await page.locator('.editor-actions [data-action="card-save"]').click();
      await page.locator('[data-action="rsvp-card-open"]').click();
      await page.getByLabel("Include a separate RSVP card").uncheck();
      await page
        .getByRole("button", { name: "Generate invitations", exact: true })
        .click();
      const invitation = page.locator(".rsvp-enclosure-preview").first();
      await invitation.waitFor();
      const actual = recipientHouseholdID(
        store,
        host.household,
        guest.id,
        true,
      );
      assert.match(
        await invitation.textContent(),
        new RegExp(actual.shortCode),
      );
      assert.match(await invitation.textContent(), new RegExp(guest.first));
      assert.equal(
        await page.locator('[data-action="rsvp-cards-print-only"]').count(),
        0,
      );
      await page.goto(origin);
    }
    const archive = page.locator(".archived-events");
    await archive.locator("summary").waitFor();
    const titleStyle = (el) => {
      const style = getComputedStyle(el);
      return [
        style.fontFamily,
        style.fontSize,
        style.fontStyle,
        style.fontWeight,
        style.color,
        style.letterSpacing,
        style.textTransform,
      ];
    };
    assert.deepEqual(
      await archive.locator("summary").evaluate(titleStyle),
      await page.locator(".hero .eyebrow").evaluate(titleStyle),
    );
    assert.equal(
      await archive.evaluate((el) => el.classList.contains("panel")),
      false,
    );
    await archive.locator("summary").click();
    await archive
      .locator("article.card")
      .getByRole("heading", { name: "Archived gathering" })
      .waitFor();
    await archive.locator("summary").click();

    if (width !== 768) {
      await page.setViewportSize({ width, height: 600 });
      const settings = page.locator("#page-settings");
      await settings.scrollIntoViewIfNeeded();
      assert.equal(
        await page.locator('.toolbar [data-action="settings"]').count(),
        0,
      );
      assert.ok(
        await settings.evaluate((section) =>
          Boolean(
            document
              .querySelector(".home-invitations")
              .compareDocumentPosition(section) &
            Node.DOCUMENT_POSITION_FOLLOWING,
          ),
        ),
      );
      const details = settings.locator(".settings-details");
      const labels = [
        "Household Details",
        "Saved Dishes",
        "Workspace Notification Settings",
        "Change Password",
      ];
      assert.deepEqual(
        await page
          .locator("#main .browse-open")
          .allTextContents()
          .then((items) => items.filter((item) => labels.includes(item))),
        labels,
      );
      await assertSettingsButtonStyle(
        settings,
        "page-design-options",
        "host-account",
      );
      await settings
        .getByRole("button", { name: "Design", exact: true })
        .click();
      const homeDesign = page.getByRole("group", { name: "Design options" });
      assert.deepEqual(await homeDesign.getByRole("button").allTextContents(), [
        "Light Mode",
        "Dark Mode",
        "Custom Mode",
        "Copy Formatting",
      ]);
      await settings
        .getByRole("button", { name: "Design", exact: true })
        .click();
      assert.equal(
        await settings
          .getByRole("button", { name: "Family Members", exact: true })
          .count(),
        0,
      );
      await assertSettingsButtonStyle(
        settings,
        "settings-sign-out",
        "host-account",
      );
      await settings
        .locator('button[popovertarget="settings-sign-out"]')
        .click();
      const signOut = settings.getByRole("menu", { name: "Sign Out menu" });
      assert.deepEqual(await signOut.getByRole("menuitem").allTextContents(), [
        "Sign Out",
        "Sign Out of Other Devices",
      ]);
      await signOut.getByRole("menuitem").first().press("Escape");
      for (const label of labels.filter(
        (item) => item !== "Household Details",
      )) {
        await page.getByRole("button", { name: label, exact: true }).click();
        await details
          .getByRole("heading", { name: label, exact: true })
          .waitFor();
        assert.equal(
          await details.evaluate((node) => node === document.activeElement),
          true,
        );
        assert.equal(
          await details
            .getByRole("heading", { name: label, exact: true })
            .getAttribute("class"),
          await page
            .locator(".home-invitations > .eyebrow")
            .getAttribute("class"),
        );
        assert.ok(await page.evaluate(() => scrollY > 0), label);
        assert.equal(await page.locator("dialog[open]").count(), 0);
        assert.ok(
          await details.evaluate(
            (section) =>
              section.previousElementSibling.matches(
                "[data-settings-buttons]",
              ) && !section.closest("[data-settings-buttons]"),
          ),
        );
        if (label === "Workspace Notification Settings") {
          const start = String(width === 390 ? 9 : 10);
          assert.ok(
            await details.evaluate(
              (section) => section.querySelector(".eyebrow + .panel") !== null,
            ),
          );
          await details.locator("[name=quietStart]").fill(start);
          const actions = details.locator(".editor-actions");
          assert.equal(
            await actions.getByRole("button", { name: "Cancel" }).count(),
            1,
          );
          assert.ok(
            await actions.evaluate((controls) => {
              const rect = controls.getBoundingClientRect();
              return (
                getComputedStyle(controls).position === "fixed" &&
                Math.abs(rect.right - innerWidth + 12) < 2
              );
            }),
          );
          await details
            .getByRole("button", { name: "Save", exact: true })
            .click();
          await page
            .getByText("Saved to your household.", { exact: true })
            .waitFor();
          await details.waitFor({ state: "hidden" });
          await settings
            .getByRole("button", { name: label, exact: true })
            .click();
          assert.equal(
            await details.locator("[name=quietStart]").inputValue(),
            start,
          );
        }
        if (label === "Change Password")
          assert.match(
            await page
              .getByRole("button", { name: label, exact: true })
              .first()
              .locator("xpath=../preceding-sibling::span")
              .innerHTML(),
            /M5 10h14v11/,
          );
      }
      await settings
        .getByRole("button", { name: "Household Details", exact: true })
        .click();
      const household = page.locator(
        '.address-book-panel form[data-edit-scope="details"]',
      );
      await household
        .getByLabel("Family logo / icon", { exact: true })
        .waitFor();
      await household.getByLabel("Street / PO Box").first().waitFor();
      assert.equal(
        await page.locator('form[data-form="household"]').count(),
        0,
      );
      assert.equal(
        await household
          .getByLabel("Family household name", { exact: true })
          .count(),
        0,
      );
      const logo = household.getByRole("img", { name: "Current family logo" });
      assert.match(
        await logo.getAttribute("src"),
        /^\/api\/display-media\/host\//,
      );
      await logo.evaluate((img) => img.decode());
      assert.equal(await logo.evaluate((img) => img.naturalWidth), 192);
      const householdEdit = page
        .locator("[data-address-family]")
        .getByRole("button", { name: "Edit household", exact: true });
      if (width === 1366) {
        await household.locator("[name=removeLogo]").check();
        await household
          .getByRole("button", { name: "Save", exact: true })
          .click();
        await household.waitFor({ state: "detached" });
        await householdEdit.click();
        await household
          .getByText("No family logo has been saved.", { exact: true })
          .waitFor();
        await household.locator("[name=familyLogo]").setInputFiles({
          name: "household-logo.png",
          mimeType: "image/png",
          buffer: readFileSync(
            new URL("../public/gather-192.png", import.meta.url),
          ),
        });
        await household
          .getByRole("button", { name: "Save", exact: true })
          .click();
        await household.waitFor({ state: "detached" });
        await householdEdit.click();
        await logo.waitFor();
      }
      await household
        .getByRole("button", { name: "Cancel", exact: true })
        .click();
      await household.waitFor({ state: "detached" });
      const familyCard = page.locator("[data-address-family]");
      assert.equal(await familyCard.locator(".address-guest-id").count(), 0);
      assert.ok(
        await familyCard.evaluate(
          (node) => node.parentElement.firstElementChild === node,
        ),
      );
      const familyContact = familyCard.locator(
        "xpath=following-sibling::li[1]",
      );
      const selectFamilyMember = familyContact.getByRole("checkbox");
      await selectFamilyMember.check();
      assert.equal(await selectFamilyMember.isChecked(), true);
      assert.equal(
        await page.locator(".contacts-invite-status").textContent(),
        "1 contacts selected",
      );
      assert.equal(
        await page.locator('[data-action="contacts-invite"]').count(),
        1,
      );
      const selectFamily = familyCard.getByRole("checkbox");
      await selectFamily.check();
      assert.equal(await selectFamily.isChecked(), true);
      await selectFamily.uncheck();
      assert.equal(await selectFamilyMember.isChecked(), false);
      await familyContact.locator(".browse-disclosure > summary").click();
      await familyContact
        .getByRole("button", { name: "Edit contact", exact: true })
        .click();
      const familyMembers = page.locator(".address-book-panel");
      const inlineFamily = familyMembers.locator(
        'form[data-form="personal-family"]',
      );
      await inlineFamily.waitFor();
      const sharedAddress = inlineFamily.getByRole("combobox", {
        name: "Shared address (optional)",
      });
      await sharedAddress.waitFor();
      if (width === 390) {
        assert.equal(
          await inlineFamily
            .getByRole("button", { name: "Connect family members" })
            .count(),
          0,
        );

        const photoButton = inlineFamily.getByRole("button", {
          name: "Profile photo",
        });
        await photoButton.click();
        const photo = page.locator('form[data-form="family-member-photo"]');
        await photo
          .locator('[name="photo"]')
          .setInputFiles(
            new URL("../public/gather-192.png", import.meta.url).pathname,
          );
        await photo.getByRole("button", { name: "Save", exact: true }).click();
        await photo.waitFor({ state: "detached" });
        await photoButton.click();
        await photo.locator("img").waitFor();
        await photo
          .getByRole("button", { name: "Cancel", exact: true })
          .click();
        await photo.waitFor({ state: "detached" });

        await sharedAddress.fill("Family Annex");
        await inlineFamily
          .getByRole("button", { name: "Create new address" })
          .click();
        await inlineFamily.getByLabel("Street / PO Box").fill("17 Family Lane");
        await inlineFamily
          .getByRole("button", { name: "Save", exact: true })
          .click();
        await inlineFamily.waitFor({ state: "detached" });
        const address = store
          .list("address", host.household)
          .find((record) => record.label === "Family Annex");
        assert.equal(address.street, "17 Family Lane");
        assert.ok(
          store
            .get(
              "host-family-roster",
              "family:" + host.household,
              host.household,
            )
            .members.some((member) => member.sharedAddress === address.id),
        );
        await familyContact.locator(".browse-disclosure > summary").click();
        await familyContact
          .getByRole("button", { name: "Edit contact", exact: true })
          .click();
        await sharedAddress.waitFor();
        assert.equal(await sharedAddress.inputValue(), "Family Annex");
      }

      await inlineFamily
        .getByRole("button", { name: "Cancel", exact: true })
        .click();
      await inlineFamily.waitFor({ state: "detached" });
      await familyCard
        .getByRole("button", { name: "Edit household", exact: true })
        .click();
      await inlineFamily.getByLabel("Family logo / icon").waitFor();
      await inlineFamily
        .getByLabel("Street / PO Box")
        .first()
        .fill("15 Family Lane");
      await inlineFamily
        .getByLabel("Move-in date", { exact: true })
        .fill("2020-05-01");
      await inlineFamily
        .getByRole("button", { name: "Save", exact: true })
        .click();
      await inlineFamily.waitFor({ state: "detached" }).catch(async (error) => {
        throw new Error(
          (await inlineFamily.locator(".form-error").textContent()) ||
            error.message,
        );
      });
      await familyCard.getByText("15 Family Lane", { exact: true }).waitFor();
      assert.equal(
        store
          .get("family-address-history", host.household, host.household)
          .addresses.at(-1).movedIn,
        "2020-05-01",
      );
      await familyMembers
        .getByRole("button", { name: "Add adult", exact: true })
        .click();
      await inlineFamily.waitFor();
      await inlineFamily
        .getByRole("button", { name: "Cancel", exact: true })
        .click();
      if (width === 390) {
        const family = familyMembers;
        await family
          .getByRole("button", { name: "Add child", exact: true })
          .click();
        const childForm = family.locator('form[data-form="personal-family"]');
        await childForm.getByLabel("First name", { exact: true }).fill("Jamie");
        await childForm
          .getByLabel("Sex", { exact: true })
          .selectOption("female");
        assert.equal(
          await childForm
            .getByLabel("Family relationship", { exact: true })
            .count(),
          0,
        );
        assert.equal(
          await childForm.getByLabel("Last name", { exact: true }).isVisible(),
          false,
        );
        await childForm.getByText("Food preferences", { exact: true }).click();
        await childForm
          .getByLabel("Allergens (e.g. citrus or dairy)")
          .fill("citrus");
        await childForm.getByLabel("Dish from your menus").fill("Lime punch");
        await childForm
          .getByLabel("Dish preference", { exact: true })
          .selectOption("disliked");
        await childForm
          .getByRole("button", { name: "Add dish preference" })
          .click();
        await childForm
          .getByRole("button", { name: "Save", exact: true })
          .click();
        const childName = family
          .locator(".browse-disclosure > summary")
          .filter({ hasText: /^Jamie · Synthetic Household$/ });
        await childName.waitFor();
        const adultName = familyContact.locator(".browse-disclosure > summary");
        const guestName = family
          .locator(".browse-disclosure > summary")
          .filter({ hasText: /^Casey Example$/ });
        for (const size of [390, 768, 1366]) {
          await page.setViewportSize({ width: size, height: 1000 });
          const childBox = await childName.boundingBox();
          for (const contact of [adultName, guestName]) {
            const box = await contact.boundingBox();
            assert.equal(childBox.x, box.x);
            assert.equal(childBox.width, box.width);
          }
        }
        await page.setViewportSize({ width, height: 1000 });
        const savedChild = store
          .get("host-family-roster", "family:" + host.household, host.household)
          .members.find((member) => member.first === "Jamie");
        assert.deepEqual(savedChild.foodPreferences, {
          allergens: ["citrus"],
          allergic: [],
          disliked: ["Lime punch"],
          fine: [],
        });
        await page.locator('.toolbar [data-action="home"]').click();
        await settings
          .getByRole("button", { name: "Saved Dishes", exact: true })
          .click();
        const savedDish = details.locator('form[data-form="saved-dish"]');
        await savedDish.getByLabel("Dish name").fill("Berry bowl");
        await savedDish.getByLabel("Ingredients and allergens").fill("berries");
        await savedDish.getByRole("button", { name: "Save dish" }).click();
        await details.waitFor({ state: "hidden" });
        assert.ok(
          store
            .list("menu-saved", host.household)
            .some((dish) => dish.name === "Berry bowl"),
        );
      }
      if (width === 1366)
        await page.locator('.toolbar [data-action="home"]').click();
      await page.setViewportSize({ width, height: 1000 });
    }
    await page.locator('[data-action="open-event"]').first().click();
    await page
      .getByRole("heading", { name: event.title, exact: true })
      .waitFor();
    assert.equal(await background(page), "#554422");
    if (width === 390) {
      await page.locator('.toolbar [data-action="share-details"]').click();
      await page
        .getByRole("button", { name: "Select invitees", exact: true })
        .click();
      const invitedContact = page
        .locator("[data-contact-already-invited]")
        .filter({
          has: page.getByLabel("Select Casey Example", { exact: true }),
        });
      await invitedContact.waitFor();
      await page.getByLabel("Select Casey Example", { exact: true }).check();
      const inviter = store
        .get("host-family-roster", "family:" + host.household, host.household)
        .members.find(({ first }) => first === "Jamie");
      await page
        .getByRole("button", { name: "Invited By", exact: true })
        .click();
      const assign = page.getByRole("dialog", { name: "Invited By" });
      await assign.getByLabel("My Family").selectOption(inviter.rsvpID);
      await assign.getByRole("button", { name: "Save", exact: true }).click();
      await page.getByText("Invited By saved.", { exact: true }).waitFor();
      assert.equal(
        store.get("event", event.id, host.household).inviterAssignments[
          guest.id
        ],
        inviter.rsvpID,
      );
      await page.getByLabel("Select Casey Example", { exact: true }).check();

      await page
        .locator(".contacts-selection-actions")
        .getByRole("button", { name: "Invite", exact: true })
        .click();
      const picker = page.getByRole("dialog", { name: "Select an Event" });
      await picker.waitFor();
      assert.equal(
        await picker
          .getByLabel("Event " + event.title, { exact: true })
          .isChecked(),
        true,
      );
      await picker.getByRole("button", { name: "Cancel", exact: true }).click();
      await page.locator('.toolbar [data-action="home"]').click();
      await page
        .locator(
          `[data-action="event-action-dashboard"][data-id="${event.id}"]`,
        )
        .click();
      const breakdown = page
        .locator("#main .host-rsvp-list")
        .locator(".rsvp-totals > div");
      await breakdown.first().waitFor();
      const householdID = page.locator(
        ".rsvp-households .rsvp-household-heading .rsvp-household-id code",
      );
      await householdID.waitFor();
      assert.match(await householdID.innerText(), /^\d{4}$/);
      assert.equal(
        await page
          .locator("[data-rsvp-person-card] .rsvp-household-id")
          .count(),
        0,
      );
      assert.equal(await breakdown.count(), 4);
      for (const [index, label] of [
        "Invited",
        "Attending",
        "Not Attending",
        "No Responses",
      ].entries()) {
        const group = breakdown.nth(index);
        const adults = index === 0 || index === 3 ? 1 : 0;
        assert.match(
          await group.innerText(),
          new RegExp(
            `^${adults} Adults & 0 Children Total\\s+Jamie – ${adults} Adults & 0 Children\\s+${label}$`,
          ),
        );
      }
      await page
        .locator("#top-navigation")
        .getByRole("button", { name: "Back", exact: true })
        .click();
      await page.locator('[data-action="open-event"]').first().click();
      await page
        .getByRole("heading", { name: event.title, exact: true })
        .waitFor();
    }
    await page
      .locator("#page-settings [data-settings-buttons]")
      .getByRole("heading", { name: "Settings", exact: true })
      .waitFor();
    await page.locator("#page-settings").scrollIntoViewIfNeeded();
    assert.equal(await background(page), "#554422");
    if (width === 390) {
      await page.setViewportSize({ width: 320, height: 1000 });
      await page.waitForFunction(() =>
        [...document.querySelectorAll(".event-summary .totals span")].every(
          (label) =>
            getComputedStyle(label).whiteSpace === "nowrap" &&
            label.scrollWidth <= label.parentElement.clientWidth + 1,
        ),
      );
      assert.equal(
        await page.locator(".event-summary .totals span").count(),
        4,
      );
      await page.setViewportSize({ width, height: 1000 });
    }
    assert.equal(await page.locator(".top-shell .brand").count(), 0);
    await page
      .getByText("Guests will see their RSVP information here.", {
        exact: true,
      })
      .waitFor();
    if (width === 390) {
      const readDimensions = (main) => {
        const outer = getComputedStyle(main, "::before");
        const info = main.querySelector(
          '[data-event-section="additional-information"]',
        );
        return [
          main.clientWidth,
          outer.left,
          outer.right,
          outer.height,
          info.getBoundingClientRect().width,
        ];
      };
      const dimensions = async () => {
        await page
          .locator("#app:not([data-gather-initial]) #page-settings")
          .waitFor();
        await page
          .getByText("Guests will see their RSVP information here.", {
            exact: true,
          })
          .waitFor();
        await page.evaluate(() => document.fonts.ready.then(() => {}));
        return page.locator("#main").evaluate(readDimensions);
      };
      await page.reload();
      await page.locator("#page-settings").waitFor();
      const direct = await dimensions();
      await page.locator('.toolbar [data-action="home"]').click();
      await page.locator('[data-action="open-event"]').first().click();
      await page.locator("#page-settings").waitFor();
      assert.deepEqual(await dimensions(), direct);
    }

    const eventSettings = page.locator("#page-settings");
    if (width === 390) {
      await eventSettings
        .getByRole("button", { name: "Save as Event Template", exact: true })
        .click();
      const templateEditor = page.getByRole("dialog", {
        name: "Save as Event Template",
      });
      await templateEditor.getByLabel("Template name").fill("Annual gathering");
      await templateEditor
        .getByRole("button", { name: "Save template" })
        .click();
      await templateEditor.waitFor({ state: "detached" });
      await page.locator('.toolbar [data-action="home"]').click();
      await page.locator('[data-action="new-event"]:visible').first().click();
      const newEvent = page.locator('#editor form[data-form="event"]');
      await newEvent
        .getByLabel("Event template", { exact: true })
        .selectOption({ label: "Annual gathering" });
      await newEvent
        .getByRole("button", { name: "Use Event Template" })
        .click();
      await page.waitForFunction(
        (title) =>
          document.querySelector('#editor [name="title"]')?.value === title,
        event.title,
      );
      assert.equal(
        await newEvent.getByLabel("Date", { exact: true }).inputValue(),
        "",
      );
      await newEvent
        .getByRole("button", { name: "Cancel", exact: true })
        .click();
      await page.locator('[data-action="open-event"]').first().click();
      await eventSettings.waitFor();
    }

    for (const title of [
      "Event Details",
      "Food & Drinks",
      "Registries",
      "Photo & Video Sharing",
    ]) {
      await eventSettings
        .getByRole("button", { name: title, exact: true })
        .click();
      const section = eventSettings.locator(".settings-details");
      await section
        .getByRole("heading", { name: title, exact: true })
        .waitFor();
      assert.ok(
        await section.evaluate(
          (element) =>
            element.previousElementSibling.matches("[data-settings-buttons]") &&
            element.firstElementChild.matches(".event-container-title") &&
            element.querySelector(".panel"),
        ),
      );
      if (width === 390 && title === "Food & Drinks") {
        const dishHistory = section.getByLabel("Dish from your menus");
        await dishHistory.selectOption("Berry bowl");
        await dishHistory.selectOption("Lime punch");
        await section.getByRole("button", { name: "Add dish to menu" }).click();
        const dish = section.locator(".menu-row").last();
        assert.equal(
          await dish.getByLabel("Item name").inputValue(),
          "Lime punch",
        );
        assert.equal(
          await dish.getByLabel("Ingredients and allergens").inputValue(),
          "lime juice",
        );
        assert.equal(
          await dish.locator('[name="menuKind"]').inputValue(),
          "drink",
        );
        assert.equal(await dish.getByLabel("Needed").inputValue(), "1");
        assert.notEqual(await dish.getAttribute("data-menu-id"), "past-drink");
        assert.match(
          await dish.locator("[data-dish-preferences]").textContent(),
          /Your family: 1\/2 allergic/,
        );
        assert.match(
          await dish.locator("[data-dish-preferences]").textContent(),
          /Ingredient allergy alert: citrus/,
        );
        await dish.getByRole("button", { name: "Remove", exact: true }).click();
      }
      const groups =
        title === "Event Details"
          ? [
              "Event title and description",
              "Information",
              "Second information container",
              "Date and location",
              "RSVP settings",
              "Event artwork and invitation",
            ]
          : title === "Food & Drinks"
            ? ["Potluck & drinks", "Table templates"]
            : [];
      for (const group of groups) {
        assert.ok(
          await section
            .getByRole("heading", { name: group, exact: true })
            .evaluate(
              (heading) =>
                heading.matches(".event-container-title") &&
                heading.nextElementSibling.matches(".panel"),
            ),
        );
      }
    }
    assert.equal(
      await eventSettings.evaluate(
        (section) => section.previousElementSibling?.dataset.eventSection,
      ),
      "additional-information",
    );
    assert.equal(
      await page
        .locator('#main[data-layout="event"] .event-meta')
        .evaluate((element) => getComputedStyle(element).textAlign),
      "center",
    );
    const informationPanel = page.locator(
      '#main > .panel[data-event-section="additional-information"]',
    );
    const innerBackground = await informationPanel.evaluate(
      (panel) => getComputedStyle(panel).backgroundColor,
    );
    assert.ok(
      await informationPanel.evaluate(
        (panel) =>
          panel.getBoundingClientRect().bottom <
          panel.nextElementSibling.getBoundingClientRect().top,
      ),
    );
    await assertSettingsButtonStyle(
      eventSettings,
      "page-design-options",
      "delete-event",
    );
    await assertSettingsButtonStyle(
      eventSettings,
      "settings-sign-out",
      "delete-event",
    );
    if (width === 390) {
      assert.equal(
        await eventSettings
          .locator(
            '[data-action="family-preferences"],[data-action="host-account"],[data-action="family-members"],[data-action="passwordless-admin-open"]',
          )
          .count(),
        0,
      );
      assert.equal(
        await eventSettings
          .locator('.settings-signout [data-action="delete-event"]')
          .count(),
        1,
      );
      await eventSettings
        .getByRole("button", { name: "Delete", exact: true })
        .waitFor();
      await eventSettings
        .locator('button[data-action="page-design-options"]')
        .click();
      const design = page.getByRole("group", { name: "Design options" });
      const designBack = page
        .locator("#appearance-toolbar")
        .getByRole("button", { name: "Back", exact: true });
      const designBounds = await design.boundingBox();
      const backBounds = await designBack.boundingBox();
      assert.ok(
        Math.abs(
          designBounds.y +
            designBounds.height / 2 -
            backBounds.y -
            backBounds.height / 2,
        ) < 3,
      );

      assert.deepEqual(await design.getByRole("button").allTextContents(), [
        "Default Mode",
        "Custom Mode",
        "Layout",
        "Copy Formatting",
      ]);
      await design
        .getByRole("button", { name: "Custom Mode", exact: true })
        .click();
      const categories = page.getByLabel("Appearance categories", {
        exact: true,
      });
      const actions = page.getByLabel("Appearance actions", { exact: true });
      assert.equal(await design.count(), 0);
      await designBack.waitFor();

      await categories
        .getByRole("button", { name: "Background", exact: true })
        .waitFor();
      assert.deepEqual(
        (await categories.getByRole("button").allTextContents()).slice(0, 2),
        ["Background", "Containers"],
      );
      for (const toolbar of [categories, actions]) {
        assert.ok(
          await toolbar.evaluate((element) => {
            const buttons = [...element.children].filter((child) =>
              child.matches("button"),
            );
            const centers = buttons.map((child) => {
              const bounds = child.getBoundingClientRect();
              return bounds.top + bounds.height / 2;
            });
            return (
              Math.max(...centers) - Math.min(...centers) < 2 &&
              element.scrollWidth <= element.clientWidth + 1
            );
          }),
        );
      }
      assert.equal(
        await page
          .locator("#appearance-toolbar .editor-actions")
          .getByRole("button", { name: "Save", exact: true })
          .evaluate((button) => getComputedStyle(button).backgroundColor),
        "rgb(22, 101, 52)",
      );
      assert.equal(
        await page
          .locator("#appearance-toolbar .editor-actions")
          .getByRole("button", { name: "Cancel", exact: true })
          .evaluate((button) => getComputedStyle(button).backgroundColor),
        "rgb(153, 27, 27)",
      );

      const informationTitle = page.getByRole("heading", {
        name: "Information",
        exact: true,
      });
      assert.equal(
        await informationTitle.evaluate(
          (heading) => getComputedStyle(heading).textTransform,
        ),
        "uppercase",
      );
      const sectionFont = await informationTitle.evaluate(
        (heading) => getComputedStyle(heading).fontFamily,
      );
      await selectAppearanceCategory(page, "Titles");
      await actions.getByRole("button", { name: "Font", exact: true }).click();
      await page
        .getByLabel("Titles font", { exact: true })
        .selectOption("Arial");
      assert.equal(
        await informationTitle.evaluate(
          (heading) => getComputedStyle(heading).fontFamily,
        ),
        sectionFont,
      );
      assert.equal(
        await page
          .locator(".event-hero h1")
          .evaluate((heading) => getComputedStyle(heading).fontFamily),
        "Arial",
      );
      await categories
        .getByRole("button", { name: "Containers", exact: true })
        .click();
      assert.equal(
        await actions.getByRole("button", { name: "Outer container" }).count(),
        0,
      );
      await selectAppearanceCategory(page, "Text");
      await actions.getByRole("button", { name: "Size", exact: true }).click();
      await page.getByLabel("Text size", { exact: true }).fill("32");
      await actions
        .getByRole("button", { name: "Shadow", exact: true })
        .click();
      await page.getByLabel("Shadow size (px)", { exact: true }).fill("2");
      await actions
        .getByRole("button", { name: "Outline", exact: true })
        .click();
      await page.getByLabel("Outline size (px)", { exact: true }).fill("1");
      await categories
        .getByRole("button", { name: "Event image", exact: true })
        .click();
      await actions.getByRole("button", { name: "Size", exact: true }).click();
      await page
        .getByLabel("Event image size (px)", { exact: true })
        .fill("110");
      const image = page.locator(".event-hero .event-icon");
      assert.equal((await image.boundingBox()).width, 110);
      await selectAppearanceCategory(page, "Titles");
      await actions.getByRole("button", { name: "Color", exact: true }).click();
      await page
        .getByLabel("Section title color", { exact: true })
        .fill("#aa4466");
      await actions
        .getByRole("button", { name: "Visibility", exact: true })
        .click();
      const visibility = page.getByLabel("Event title visibility", {
        exact: true,
      });
      const pageTitle = page.locator(".event-hero h1");
      await visibility.selectOption("hide");
      await pageTitle.waitFor({ state: "hidden" });
      await visibility.selectOption("show");
      await pageTitle.waitFor({ state: "visible" });

      await page.getByRole("button", { name: "Save", exact: true }).click();
      await page.getByText("Appearance saved.", { exact: true }).waitFor();
      const saved = store.get("event", event.id, host.household).design;
      assert.equal(saved.eventImageSize, 110);
      assert.equal((await image.boundingBox()).width, 110);
      assert.equal(
        Object.keys(saved).some((key) => key.startsWith("outerContainer")),
        false,
      );
      assert.equal(saved.textSize, 32);
      assert.equal(saved.sectionTitleColor, "#aa4466");
      assert.equal(saved.textShadowSize, 2);
      assert.equal(saved.textOutlineSize, 1);
      assert.equal(
        await informationPanel.evaluate(
          (panel) => getComputedStyle(panel).backgroundColor,
        ),
        innerBackground,
      );
      assert.equal(
        await page
          .locator(".event-hero")
          .first()
          .evaluate((element) =>
            Math.round(element.getBoundingClientRect().width),
          ),
        width,
      );
    }
    const hostActions = page.locator(".toolbar .event-toolbar-row");
    await hostActions.locator('[data-icon="rsvp"]').waitFor();
    await hostActions.locator('[data-icon="gift"]').first().waitFor();
    const buttons = await hostActions
      .locator(":scope > .nav-control")
      .evaluateAll((controls) =>
        controls.map((control) => {
          const { x, y, width } = control.getBoundingClientRect();
          return { action: control.dataset.action, center: x + width / 2, y };
        }),
      );
    assert.equal(buttons.at(-1).action, "print");
    assert.ok(buttons.some(({ action }) => action === "share-details"));
    assert.ok(
      Math.abs(
        buttons.find(({ action }) => action === "home").center - width / 2,
      ) < 1,
    );
    const spacing = buttons[1].center - buttons[0].center;
    assert.ok(
      buttons.every(
        (button, index) =>
          index === 0 ||
          Math.abs(button.center - buttons[index - 1].center - spacing) < 1,
      ),
    );
    assert.ok(buttons.every(({ y }) => Math.abs(y - buttons[0].y) < 1));
    const excessHeight = await hostActions.evaluate((row) => {
      const controls = [...row.querySelectorAll(":scope > .nav-control")];
      const needed = controls.map((control) => {
        const style = getComputedStyle(control);
        const contentHeight = [...control.children].reduce(
          (sum, child) => sum + child.getBoundingClientRect().height,
          0,
        );
        return Math.max(
          parseFloat(style.minHeight),
          contentHeight +
            parseFloat(style.rowGap) +
            parseFloat(style.paddingTop) +
            parseFloat(style.paddingBottom),
        );
      });
      return row.clientHeight - Math.max(...needed);
    });
    assert.ok(
      excessHeight <= 1,
      "The toolbar row fits its controls without extra space",
    );
    const labelStyles = await hostActions
      .locator(":scope > .nav-control > span")
      .evaluateAll((labels) =>
        labels.map((label) => {
          const { fontSize, fontFamily, fontWeight, fontStyle, color } =
            getComputedStyle(label);
          return [fontSize, fontFamily, fontWeight, fontStyle, color];
        }),
      );
    assert.ok(
      labelStyles.every(
        (style) => style.join("|") === labelStyles[0].join("|"),
      ),
      "All event toolbar labels share the same formatting",
    );

    await page
      .locator('.event-toolbar-row > [data-action="print"]')
      .waitFor({ state: "attached" });
    if (width === 390) {
      // Exercise a number saved after this page loaded the Address Book.
      const address = store.get("address", guestAddress.id, host.household);
      store.put(
        "address",
        address.id,
        host.household,
        { ...address, phone: "(555) 010-0101" },
        address.version,
      );
      await page.locator('[data-action="share-details"]').click();
      const evite = page.getByRole("dialog", { name: "Invite", exact: true });
      assert.equal(await evite.locator(".qr, .share-link").count(), 0);
      const previewLink = evite.getByRole("link", {
        name: "Preview Event",
        exact: true,
      });
      await previewLink.waitFor();
      const eviteURL = await previewLink.getAttribute("href");
      const inviteActions = evite.locator(".invite-dialog-actions");
      const actionWidths = await inviteActions
        .locator("button, a")
        .evaluateAll((controls) =>
          controls.map((control) => control.getBoundingClientRect().width),
        );
      assert.ok(
        actionWidths.every((value) => Math.abs(value - actionWidths[0]) < 1),
      );
      await evite
        .getByRole("button", { name: "Send Evite", exact: true })
        .click();
      const drafts = page.getByRole("dialog", {
        name: "Send Evite",
        exact: true,
      });
      const sms = await drafts
        .getByRole("link", { name: "Open text" })
        .getAttribute("href");
      const { shortCode: eviteID } = recipientHouseholdID(
        store,
        host.household,
        guest.id,
        true,
      );
      await drafts.getByText("Household phone · (555) 010-0101").waitFor();
      assert.match(sms, /^sms:5550100101\?body=/);
      const message = decodeURIComponent(sms.split("body=")[1]);
      assert.match(message, /^Hi Casey Example,[\s\S]*Synthetic event/);
      assert.ok(message.includes(`RSVP: ${eviteURL}`));
      assert.ok(message.includes(`Household ID: ${eviteID}`));
      await page.evaluate(() => {
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: async (text) => {
              window.copiedEvite = text;
            },
          },
        });
      });
      await drafts
        .getByRole("button", { name: "Copy text", exact: true })
        .click();
      await page.getByText("Evite text copied.", { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => window.copiedEvite), message);

      assert.equal(await drafts.getByRole("img").count(), 0);
      assert.equal(
        await drafts
          .getByRole("button", { name: "Share Evite with image" })
          .count(),
        0,
      );
      await drafts.getByRole("button", { name: "Cancel", exact: true }).click();
      await drafts.waitFor({ state: "hidden" });
      const parent = store.put(
        "guest",
        "child-only-evite-contact",
        host.household,
        {
          first: "Morgan",
          last: "Sample",
          suffix: "III",
          phone: "+15550100199",
        },
      );
      const children = ["Avery", "Taylor"].map((first) =>
        store.put("guest", `evite-child-${first}`, host.household, {
          first,
          parent: parent.id,
        }),
      );
      const childOnly = store.put("event", "child-only-evite", host.household, {
        ...event,
        title: "Child-only gathering",
        invited: children.map(({ id }) => id),
      });
      const childEvite = await context.newPage();
      await childEvite.goto(origin + "/?event=" + childOnly.id);
      await childEvite.locator('[data-action="share-details"]').click();
      await childEvite
        .getByRole("button", { name: "Send Evite", exact: true })
        .click();
      await childEvite.getByText("RSVP contact for Avery and Taylor").waitFor();
      const childSMS = await childEvite
        .getByRole("link", { name: "Open text" })
        .getAttribute("href");
      assert.match(
        decodeURIComponent(childSMS),
        /^sms:\+15550100199\?body=Hello Sample family,\nAvery and Taylor are invited to Child-only gathering!/,
      );
      await childEvite.close();
      // Restore the individual contact used by the RSVP and child-edit scenarios.
      const contact = store.get("guest", guest.id, host.household);
      store.put(
        "guest",
        guest.id,
        host.household,
        {
          ...contact,
          address: "",
          phone: "+15550100100",
        },
        contact.version,
      );

      await eventSettings
        .getByRole("button", { name: "Event Details", exact: true })
        .click();
      await eventSettings
        .getByLabel("Hide invited and attending totals from guests")
        .check();
      await eventSettings
        .getByRole("button", { name: "Save event", exact: true })
        .click();
      await page.getByText("Event saved.", { exact: true }).waitFor();
      await eventSettings
        .locator(".inline-event-details")
        .waitFor({ state: "hidden" });
      assert.equal(
        store.get("event", event.id, host.household).hideGuestTotals,
        true,
      );
      assert.equal(
        await page.locator(".event-summary .totals span").count(),
        4,
      );
    }
    for (const [selector, symbol] of [
      ['[data-action="event-settings-section"][data-id="food"]', "martini"],
      ['[data-action="event-settings-section"][data-id="registries"]', "gift"],
      ['[data-action="event-settings-section"][data-id="photos"]', "camera"],
      ['[data-action="delete-event"]', "trash"],
      ['[data-action="event-pages-manage"]', "pages"],
    ]) {
      assert.equal(
        await page
          .locator(selector)
          .locator("xpath=../preceding-sibling::span")
          .locator("path")
          .getAttribute("d"),
        icon(symbol).match(/<path d="([^"]+)"/)[1],
      );
    }
    await page
      .locator('[data-action="event-settings-section"][data-id="photos"]')
      .click();
    assert.equal(
      await page
        .locator('.inline-event-details [data-action="invite-guests"]')
        .count(),
      0,
    );
    assert.equal(await page.locator('[data-action="delete-event"]').count(), 1);
    assert.equal(
      await page
        .locator('[data-event-actions] [data-action="event-pages-manage"]')
        .count(),
      0,
    );
    assert.equal(
      await eventSettings
        .getByRole("button", { name: "Manage Roles", exact: true })
        .count(),
      0,
    );
    await eventSettings
      .getByRole("button", { name: "Manage Event Pages", exact: true })
      .click();
    if (width === 390) {
      await page.getByText("No event pages yet.", { exact: true }).waitFor();
      await page.getByText("No roles yet.", { exact: true }).waitFor();
    }
    const create = page.locator(".toolbar .toolbar-create summary");
    async function chooseCreate(label) {
      await create.click();
      assert.equal(
        await page.locator(".toolbar [role=menuitem] small:visible").count(),
        2,
      );
      const popup = page.locator(".toolbar [role=menu]");
      assert.equal(
        await popup
          .getByText(
            "Create a role and assign it to guests. Great for wedding parties.",
            { exact: true },
          )
          .count(),
        1,
      );
      assert.ok(
        await popup.evaluate((menu) => {
          const bounds = menu.getBoundingClientRect();
          return (
            getComputedStyle(menu).overflowY === "visible" &&
            bounds.top >= 0 &&
            bounds.bottom <= innerHeight &&
            menu.scrollHeight <= menu.clientHeight + 1
          );
        }),
      );
      await page.getByRole("menuitem", { name: label, exact: true }).click();
    }
    await chooseCreate("Create Event Page");
    const form = page.locator('form[data-form="event-page"]');
    await form.waitFor();
    const members = form.locator('[data-page-audience="members"]');
    const allowedRoles = form.locator('[data-page-audience="roles"]');
    assert.equal(await members.isVisible(), false);
    assert.equal(await allowedRoles.isVisible(), false);
    await form.locator('[name="audience"]').selectOption("roles");
    assert.equal(await allowedRoles.isVisible(), true);
    assert.equal(await members.isVisible(), false);
    await form.locator('[name="audience"]').selectOption("public");
    assert.equal(await background(page), "#151719");
    await form.locator('[name="title"]').fill("Public details " + width);
    const note = form.locator("[data-information-input]");
    await note.fill("  First  line");
    await note.press("End");
    await note.press("Enter");
    await note.press("Enter");
    await page.keyboard.insertText("Second   line");
    await note.press("ControlOrMeta+a");
    const textToolbar = page.locator(
      "#appearance-toolbar .information-top-toolbar",
    );
    await textToolbar
      .getByRole("button", { name: "Style", exact: true })
      .click();
    const backBounds = await page
      .locator(".top-shell")
      .getByRole("button", { name: "Back", exact: true })
      .boundingBox();
    const styleBounds = await textToolbar
      .getByRole("button", { name: "Style", exact: true })
      .boundingBox();
    assert.ok(
      Math.abs(
        backBounds.y +
          backBounds.height / 2 -
          styleBounds.y -
          styleBounds.height / 2,
      ) < 3,
    );
    await textToolbar
      .getByRole("button", { name: "Bold", exact: true })
      .click();
    assert.ok(await note.locator("b, strong").count());
    await form.getByRole("button", { name: "Add button", exact: true }).click();
    await form
      .getByLabel("Button label", { exact: true })
      .fill("Open directions");
    await form
      .getByLabel("Button link", { exact: true })
      .fill("https://example.com/directions");
    assert.equal(await textToolbar.count(), 0);
    await note.focus();
    await form.getByRole("button", { name: "Add button", exact: true }).click();
    await form
      .getByRole("button", { name: "Remove button", exact: true })
      .last()
      .click();
    await form.getByRole("button", { name: "Save page", exact: true }).click();
    await chooseCreate("Create Event Page");
    await form.locator('[name="title"]').fill("Private instructions " + width);
    await form.locator('[name="audience"]').selectOption("members");
    assert.equal(await members.isVisible(), true);
    assert.equal(await allowedRoles.isVisible(), false);
    await form.locator(`[name="members"][value="${guest.id}"]`).check();
    await form
      .locator("[data-information-input]")
      .fill("Individual instructions " + width);
    await form.getByRole("button", { name: "Save page", exact: true }).click();
    const currentPage = page.locator(".browse-row").filter({
      has: page.getByRole("button", {
        name: "Private instructions " + width,
        exact: true,
      }),
    });
    const removalPath = await currentPage
      .getByRole("button", { name: "Remove page", exact: true })
      .locator("svg path")
      .getAttribute("d");
    await chooseCreate("Create Event Role");
    await page.getByLabel("Role name").fill("Bride & Groom " + width);
    await page.getByLabel("Find a contact").fill(guest.first);
    await page
      .locator(`[data-action="event-role-assign"][data-id="${guest.id}"]`)
      .click();
    const removeAssignment = page.getByRole("button", {
      name: "Remove assignment",
      exact: true,
    });
    assert.equal(await removeAssignment.getAttribute("data-icon"), "trash");
    assert.equal(
      await removeAssignment.locator("svg path").getAttribute("d"),
      removalPath,
    );
    const roleFamily = hostFamilyMembers(store, host.household);
    for (const person of roleFamily) {
      await page.getByLabel("Find a contact").fill(person.first);
      const match = page.locator(
        `[data-action="event-role-assign"][data-id="${person.id}"]`,
      );
      await match.waitFor();
      assert.match(await match.locator("..").innerText(), /My Family/);
      await match.click();
    }
    const moveMember = (id, direction) =>
      page.locator(
        `[data-action="event-role-member-${direction}"][data-id="${id}"]`,
      );
    assert.ok(await moveMember(guest.id, "up").isDisabled());
    await moveMember(guest.id, "down").click();
    await page.getByRole("button", { name: "Save role", exact: true }).click();
    await page
      .getByRole("button", { name: "Bride & Groom " + width, exact: true })
      .waitFor();
    const savedRole = store
      .get("event-roles", event.id, host.household)
      .roles.find(({ name }) => name === "Bride & Groom " + width);
    assert.deepEqual(savedRole.members, [
      roleFamily[0].id,
      guest.id,
      ...roleFamily.slice(1).map(({ id }) => id),
    ]);
    await chooseCreate("Create Event Page");
    await form.locator('[name="title"]').fill("Role details " + width);
    await form.locator('[name="audience"]').selectOption("roles");
    await allowedRoles
      .getByLabel("Bride & Groom " + width, { exact: true })
      .check();
    await form.getByRole("button", { name: "Save page", exact: true }).click();
    const rows = page.locator("[data-page-sort]");
    const rolePage = rows.filter({
      has: page.getByRole("button", {
        name: "Role details " + width,
        exact: true,
      }),
    });
    await rolePage
      .getByText("Bride & Groom " + width, { exact: true })
      .waitFor();
    await currentPage
      .getByText("Selected individual members", { exact: true })
      .waitFor();
    const pageIcon = await rolePage
      .locator(".browse-row-icon path")
      .getAttribute("d");
    assert.ok(pageIcon.includes("M7 3h10"));
    if (width === 1366) {
      const icon = rolePage.locator(".browse-row-icon");
      await icon.dragTo(rows.first().locator(".browse-row-icon"));
    } else await rolePage.getByRole("button", { name: "Move page up" }).click();
    const reorderedIndex = width === 1366 ? 0 : (await rows.count()) - 2;
    await rows
      .nth(reorderedIndex)
      .getByRole("button", { name: "Role details " + width, exact: true })
      .waitFor();
    if (width === 390 || width === 1366) {
      await page.getByRole("button", { name: "Back", exact: true }).click();
      const roleButton = page.getByRole("button", { name: "View as Role" });
      const activeSettingsEditor = page.locator(
        '.settings-details [data-action="settings-editor-cancel"]',
      );
      if (await activeSettingsEditor.isVisible()) {
        assert.equal(await roleButton.isVisible(), false);
        await activeSettingsEditor.click();
      }
      await page.setViewportSize({ width, height: 480 });
      await roleButton.waitFor();
      const toolbar = page.locator(".top-shell");
      const before = await roleButton.boundingBox();
      assert.ok(Math.abs(width - (before.x + before.width) - 12) <= 1);
      assert.ok(
        Math.abs(before.y - (await toolbar.boundingBox()).height - 8) <= 1,
      );
      await page.evaluate(() => window.scrollBy(0, 200));
      await page.waitForFunction(() => window.scrollY > 0);
      assert.deepEqual(await roleButton.boundingBox(), before);
      await roleButton.click();
      const chooser = page.getByRole("dialog", { name: "View as Role" });
      await chooser
        .getByLabel("Event role")
        .selectOption({ label: "Bride & Groom " + width });
      await chooser.getByRole("button", { name: "View", exact: true }).click();
      const preview = page.locator(".event-role-preview-control");
      await preview.getByText("Viewing as Bride & Groom " + width).waitFor();
      await preview.locator("span").evaluate((label) => {
        label.style.maxWidth = "74px";
      });
      const cancel = await preview
        .getByRole("button", { name: "Cancel" })
        .boundingBox();
      assert.ok(
        Math.abs(cancel.y - (await toolbar.boundingBox()).height - 8) <= 1,
      );
      assert.equal(cancel.x + cancel.width, before.x + before.width);
      assert.equal(
        await page
          .getByRole("button", { name: "Private instructions " + width })
          .count(),
        0,
      );
      await page
        .getByRole("button", { name: "Public details " + width })
        .click();
      await page
        .getByRole("heading", { name: "Public details " + width })
        .waitFor();
      await preview.getByRole("button", { name: "Cancel" }).click();
      await preview.getByRole("button", { name: "View as Role" }).waitFor();
      await preview.getByRole("button", { name: "View as Role" }).click();
      await chooser.getByLabel("Event role").selectOption({ label: "Guests" });
      await chooser.getByRole("button", { name: "View", exact: true }).click();
      await preview.getByText("Viewing as Guests").waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: /Private instructions/ })
          .count(),
        0,
      );
      await preview.getByRole("button", { name: "Cancel" }).click();
      await page.setViewportSize({ width, height: 1000 });
    }
    const visitor = await browser.newContext({
      viewport: { width, height: 1000 },
    });
    await visitor.route("**/*", (r) =>
      new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
    );
    const q = await visitor.newPage();
    q.setDefaultTimeout(12000);
    q.on("pageerror", (e) => errors.push(e.message));
    await q.goto(origin + "/event/" + reference);
    const print = q.locator(".event-toolbar-row > [data-action=print]");
    await print.waitFor();
    const initialPrint = await print.boundingBox();
    assert.ok(initialPrint.x + initialPrint.width > width - 25);

    await q
      .locator(".top-shell .event-household-name")
      .getByText("Synthetic Household", { exact: true })
      .waitFor();
    await q
      .locator(".event-hero")
      .getByText("Santa Rosa, CA", { exact: true })
      .waitFor();
    const guestTools = q.locator(".toolbar .event-toolbar-row");
    const rsvpTool = guestTools.getByRole("button", { name: /^(Edit )?RSVP$/ });
    assert.equal(await rsvpTool.getAttribute("data-icon"), "rsvp");
    assert.equal(await rsvpTool.locator("svg").count(), 1);
    const registryTool = guestTools.getByRole("button", {
      name: "Registry",
      exact: true,
    });
    assert.equal(
      await guestTools.locator(':scope > [data-icon="gift"]').count(),
      1,
    );
    assert.equal(await registryTool.getAttribute("data-icon"), "gift");
    assert.equal(await registryTool.locator("svg").count(), 1);
    for (const control of [rsvpTool, registryTool]) {
      const bounds = await control.boundingBox();
      assert.ok(Math.abs(bounds.y - initialPrint.y) < 1);
    }
    await registryTool.click();
    const giftList = q.getByRole("dialog", {
      name: "Gift registries",
      exact: true,
    });
    assert.equal(
      await giftList
        .getByRole("link", { name: "Registry", exact: true })
        .getAttribute("href"),
      "https://example.test/gifts",
    );
    await giftList
      .getByRole("button", { name: "Book registry", exact: true })
      .click();
    const books = q.getByRole("dialog", { name: "Book registry", exact: true });
    assert.equal(
      await books.getByRole("link", { name: "OK" }).getAttribute("href"),
      "https://example.test/books",
    );
    await books.getByRole("button", { name: "Cancel" }).click();
    await books.waitFor({ state: "hidden" });
    await giftList.getByRole("button", { name: "Close", exact: true }).click();
    assert.equal(await q.locator(".event-summary").count(), 0);
    const publicEvent = await q.request.get(
      origin + "/api/public/events/" + reference,
    );
    assert.equal(publicEvent.status(), 200);
    assert.equal((await publicEvent.json()).events[0].totals, undefined);
    assert.equal(await q.getByText(/19 Private Lane/).count(), 0);
    assert.equal(
      await q
        .getByRole("button", { name: "Public details " + width, exact: true })
        .count(),
      0,
    );
    assert.equal(
      await q.getByRole("heading", { name: "Will you join us?" }).count(),
      0,
    );
    const { shortCode } = recipientHouseholdID(
      store,
      host.household,
      guest.id,
      true,
    );
    await q.getByRole("button", { name: "RSVP", exact: true }).click();
    const entry = q.locator('form[data-form="recipient-access"]');
    const input = entry.getByLabel("Household ID");
    assert.equal(await input.getAttribute("inputmode"), "numeric");
    assert.equal(await background(q), "#554422");
    await input.fill(shortCode);
    await entry.getByRole("button", { name: "Continue", exact: true }).click();
    const review = q.locator('[aria-labelledby="recipient-review-title"]');
    await review.getByRole("heading", { name: "Is this correct?" }).waitFor();
    if (width === 390) {
      await review.getByRole("button", { name: "Edit", exact: true }).click();
      const family = q.locator('form[data-form="recipient-family"]');
      await family
        .locator("[data-recipient-family-member]")
        .first()
        .getByLabel("Phone number", { exact: true })
        .fill("+15550100100");
      await family
        .getByRole("button", { name: "Add family member", exact: true })
        .click();
      const newMember = family.locator("[data-recipient-family-member]").last();
      await newMember.getByLabel("Adult or child").selectOption("child");
      await newMember.getByLabel("First name").fill("Jamie Guest");
      await family
        .locator("[data-recipient-family-member]")
        .first()
        .getByLabel("Allergens", { exact: true })
        .fill("citrus\ndairy\npeanuts");
      await newMember.getByLabel("Allergens", { exact: true }).fill("soy");
      await family
        .getByRole("button", { name: "Save family information", exact: true })
        .click();
      await family.waitFor({ state: "detached" }).catch(async (error) => {
        throw new Error(
          (await family.locator(".form-error").textContent()) || error.message,
        );
      });
      assert.ok(
        store
          .list("guest", host.household)
          .some(
            (row) => row.first === "Jamie Guest" && row.parent === guest.id,
          ),
      );
    }
    const step = q.locator("#recipient-rsvp");
    const party = step.getByRole("group", { name: "Casey Example" });
    const accept = party.getByRole("checkbox", {
      name: "Accepts with pleasure",
    });
    const decline = party.getByRole("checkbox", {
      name: "Declines with regret",
    });
    const toMenu = async (checkAllergies = false) => {
      await review.getByRole("button", { name: "It Looks Good" }).click();
      await step.getByRole("heading", { name: "People to RSVP" }).waitFor();
      await step.getByRole("button", { name: "Continue", exact: true }).click();
      await step.getByRole("heading", { name: "Allergy notice" }).waitFor();
      if (checkAllergies) {
        const notice = step.getByRole("note");
        assert.match(await notice.textContent(), /citrus, dairy, peanuts/);
        assert.doesNotMatch(await notice.textContent(), /Casey|Example/);
      }
      await step.getByRole("button", { name: "Continue", exact: true }).click();
      await step.getByRole("heading", { name: "Menu", exact: true }).waitFor();
    };
    await toMenu(width === 390);
    if (width === 390) {
      const custom = step.getByLabel("Custom items · one per line");
      const claim = step.getByLabel("Quantity for Iced tea");
      assert.equal(await custom.isEditable(), false);
      await claim.fill("1");
      assert.equal(await custom.isEditable(), true);
      await claim.fill("0");
      assert.equal(await custom.isEditable(), false);
    }
    await q.getByRole("button", { name: "Back", exact: true }).click();
    await q.getByRole("button", { name: "Back", exact: true }).click();
    await decline.check();
    await accept.check();
    assert.equal(await decline.isChecked(), false);
    await step.getByRole("button", { name: "Continue", exact: true }).click();
    await step.getByRole("button", { name: "Continue", exact: true }).click();
    await step.getByRole("button", { name: "Save RSVP", exact: true }).click();
    await q.getByRole("heading", { name: event.title, exact: true }).waitFor();
    await q
      .locator(".event-hero")
      .getByText("19 Private Lane, Santa Rosa, CA 95401", { exact: true })
      .waitFor();
    await q
      .locator(".event-toolbar-row")
      .getByRole("button", { name: /^(Edit )?RSVP$/ })
      .waitFor();
    assert.equal(await q.locator(".event-summary").count(), 0);
    await q
      .getByRole("button", { name: "Public details " + width, exact: true })
      .click();
    const inline = q.locator('[data-event-section="additional-information"]');
    await inline
      .getByRole("heading", { name: "Public details " + width, exact: true })
      .waitFor();
    assert.equal(await q.locator(".event-hero h1").textContent(), event.title);
    assert.equal(
      await inline.locator(".event-additional-content").textContent(),
      "  First  line\n\nSecond   line",
    );
    assert.equal(
      await q
        .getByRole("link", { name: "Open directions" })
        .getAttribute("href"),
      "https://example.com/directions",
    );
    assert.ok(await inline.locator(".event-additional-content strong").count());
    await q
      .locator("#top-navigation")
      .getByRole("button", { name: "Back", exact: true })
      .click();
    await inline
      .getByRole("heading", { name: "Information", exact: true })
      .waitFor();
    await q.getByText("Your Plans", { exact: true }).waitFor();
    assert.equal(
      await q
        .locator('[data-event-section="personal"] .rsvp-household-id code')
        .textContent(),
      shortCode,
    );

    await q.getByRole("button", { name: "Edit RSVP", exact: true }).click();
    await input.fill(shortCode);
    await entry.getByRole("button", { name: "Continue", exact: true }).click();
    await review.getByRole("heading", { name: "Is this correct?" }).waitFor();
    await toMenu();
    await step.getByRole("button", { name: "Save RSVP", exact: true }).click();
    await q.getByText("Your Plans", { exact: true }).waitFor();
    await q
      .locator(`[data-action="event-member-pages"][data-id="${guest.id}"]`)
      .click();
    await q
      .getByRole("button", {
        name: "Private instructions " + width,
        exact: true,
      })
      .click();
    await q
      .getByText("Individual instructions " + width, { exact: true })
      .waitFor();
    assert.equal(await background(q), "#554422");
    assert.equal(
      (await visitor.cookies()).some((c) => c.name.includes("session")),
      false,
    );
    if (width === 390) {
      const signOut = q.getByRole("button", { name: "Sign Out", exact: true });
      const [revoked] = await Promise.all([
        q.waitForResponse(
          (response) =>
            new URL(response.url()).pathname ===
              `/api/public/events/${reference}/access` &&
            response.request().method() === "DELETE",
        ),
        signOut.click(),
      ]);
      assert.ok(revoked.ok());
      await signOut.waitFor({ state: "detached" });
      assert.equal(
        await q.locator('[data-action="event-member-pages"]').count(),
        0,
      );
      assert.equal(
        await q
          .getByText("Individual instructions " + width, { exact: true })
          .count(),
        0,
      );
      await q.goBack();
      assert.equal(
        await q
          .getByText("Individual instructions " + width, { exact: true })
          .count(),
        0,
      );
    }
    await q.reload();
    await q.getByRole("heading", { name: event.title, exact: true }).waitFor();
    assert.equal(
      await q.locator('[data-action="event-member-pages"]').count(),
      0,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    assert.deepEqual(errors, []);
    await page.goto(origin);
    await page
      .locator('[data-home-card="contacts"] [data-action="addresses"]')
      .first()
      .click();
    await page
      .locator(".browse-row")
      .filter({
        has: page.locator(
          '[data-action="edit-guest"][data-id="' + guest.id + '"]',
        ),
      })
      .locator(".browse-disclosure > summary")
      .click();
    await page
      .locator('[data-action="edit-guest"][data-id="' + guest.id + '"]')
      .first()
      .click();
    await page
      .locator('form[data-form="guest"]')
      .getByLabel("Sex", { exact: true })
      .waitFor();
    await page.locator('[data-action="recipient-children"]').click();
    await page
      .locator('[name="childFirst"]')
      .first()
      .fill("Riley " + width);
    await page.locator('[name="childSuffix"]').first().fill("Jr.");
    await page.locator('[name="childSex"]').first().selectOption("female");
    assert.equal(
      await page
        .locator('form[data-form="contact-children"] [name="last"]')
        .count(),
      0,
    );
    await page
      .getByRole("button", { name: "Save children", exact: true })
      .click();
    await page
      .getByText("Riley " + width + " Jr.", { exact: true })
      .first()
      .waitFor();
    if (width === 390) {
      const empty = store.put("event", "empty-menu-event", host.household, {
        ...event,
        title: "No menu gathering",
        hideGuestTotals: false,
        menu: [],
        customItemsEnabled: false,
      });
      const emptyReference = publicEventReference(
        store,
        host.household,
        empty.id,
      );
      await q.goto(origin + "/event/" + emptyReference);
      await q.getByRole("button", { name: "RSVP", exact: true }).click();
      await input.fill(shortCode);
      await entry
        .getByRole("button", { name: "Continue", exact: true })
        .click();
      await review.getByRole("button", { name: "It Looks Good" }).click();
      await accept.check();
      await step.getByRole("button", { name: "Continue", exact: true }).click();
      await step.getByRole("heading", { name: "Allergy notice" }).waitFor();
      assert.equal(
        await step
          .getByRole("button", { name: "Continue", exact: true })
          .count(),
        0,
      );
      await step
        .getByRole("button", { name: "Save RSVP", exact: true })
        .click();
      await q
        .getByRole("heading", { name: "No menu gathering", exact: true })
        .waitFor();
      const summary = q.locator(".top-shell .event-summary");
      await summary.getByText("Attending", { exact: true }).waitFor();
      const columns = await summary
        .locator(".totals > *")
        .evaluateAll((nodes) =>
          nodes.map((node) => {
            const { x, y, width, height } = node.getBoundingClientRect();
            return { center: x + width / 2, middle: y + height / 2, width };
          }),
        );
      assert.equal(columns.length, 3);
      for (const column of columns) {
        assert.ok(Math.abs(column.middle - columns[1].middle) < 1);
        assert.ok(Math.abs(column.width - columns[1].width) < 1);
      }
      assert.ok(Math.abs(columns[1].center - width / 2) < 1);
      assert.equal(
        await q.locator(".toolbar [data-event-total=invited]").count(),
        0,
      );
      const currentPrint = await print.boundingBox();
      assert.ok(currentPrint.x + currentPrint.width > width - 25);

      assert.equal(
        store.get("response", empty.id + ":" + guest.id, host.household)
          .attendance[guest.id],
        "yes",
      );
    }
    await visitor.close();
    await context.close();
    console.log(
      `Native full-page editor, role management and Household ID pages passed: ${width}px`,
    );
  }
  const adminContext = await browser.newContext({
    viewport: { width: 390, height: 1000 },
  });
  await adminContext.route("**/*", (r) =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
  );
  const adminPage = await adminContext.newPage();
  adminPage.setDefaultTimeout(12000);
  await adminPage.goto(origin);
  await adminPage.locator('[name="email"]').fill("admin@example.test");
  await adminPage.locator('[name="password"]').fill(password);
  await adminPage.getByRole("button", { name: "Sign in", exact: true }).click();
  await clickNavigation(adminPage, "Address Book");
  await adminPage
    .locator(".address-book-panel")
    .getByRole("button", { name: "Connect family members", exact: true })
    .click();
  const linkForm = adminPage.locator(
    '#editor form[data-form="family-relationship"]',
  );
  const pickPerson = async (name, household) => {
    const control = linkForm.getByLabel(name, { exact: true });
    const suffix = " · " + household;
    await control.waitFor();
    const option = (await control.locator("option").allTextContents()).find(
      (text) => text.endsWith(suffix),
    );
    assert.ok(option, `Expected an adult from ${household}`);
    await control.selectOption({ label: option });
  };
  await linkForm
    .getByLabel("Search for first person", { exact: true })
    .fill("my household");
  assert.ok(
    (
      await linkForm
        .getByLabel("First person", { exact: true })
        .locator("option")
        .allTextContents()
    ).every(
      (name) => name === "Choose a person" || name.endsWith(" · My Household"),
    ),
  );
  await linkForm
    .locator('[data-family-search-results="first"]')
    .getByRole("button", {
      name: / · My Household$/,
    })
    .first()
    .click();
  assert.notEqual(
    await linkForm.getByLabel("First person", { exact: true }).inputValue(),
    "",
  );
  await pickPerson("Second person", "Synthetic Household");
  await linkForm
    .getByLabel("Relationship to second person", { exact: true })
    .selectOption("Spouse");
  await linkForm
    .getByLabel("Second person’s relationship to first · optional")
    .selectOption("Spouse");
  await linkForm
    .getByRole("button", { name: "Save relationship", exact: true })
    .click();
  await adminPage.locator("#editor").waitFor({ state: "hidden" });
  await clickNavigation(adminPage, "Home");
  await clickNavigation(adminPage, "Hosts");
  const addHost = adminPage.getByRole("button", { name: "Add a new host" });
  await addHost.waitFor();
  await adminPage
    .getByRole("button", { name: "Family History", exact: true })
    .click();
  const history = adminPage.locator("#main");
  await history
    .getByRole("button", { name: "Synthetic Household", exact: true })
    .waitFor();
  assert.equal(
    await history
      .getByRole("button", { name: "Connect family members", exact: true })
      .count(),
    0,
  );
  await history
    .getByRole("button", { name: "My Household", exact: true })
    .click();
  const member = history.locator("details[data-family-history-member]").first();
  await member.locator("summary").click();
  await member.getByText(/Spouse of/).waitFor();
  const tree = member.locator("details[data-family-tree-root]");
  await tree.locator("summary").first().click();
  await tree
    .getByRole("heading", { name: "Spouse or partner", exact: true })
    .waitFor();
  const original = await tree.locator(".pedigree-focus").textContent();
  const partner = tree.locator(".pedigree-partners .pedigree-card").first();
  const partnerName = await partner.textContent();
  await partner.click();
  assert.equal(
    await tree.locator(".pedigree-focus").textContent(),
    partnerName,
  );
  const childCard = tree
    .locator(".pedigree-children .pedigree-card")
    .filter({ hasText: "Jamie" });
  await childCard.waitFor();
  const centerBox = await tree.locator(".pedigree-focus").boundingBox();
  const childBox = await childCard.boundingBox();
  assert.ok(childBox.y > centerBox.y + centerBox.height);
  const graph = await tree.locator(".pedigree-scroll").boundingBox();
  const partnerBox = await tree
    .locator(".pedigree-partners .pedigree-card")
    .first()
    .boundingBox();
  assert.ok(partnerBox.x + partnerBox.width <= graph.x + graph.width);

  await tree
    .locator(".pedigree-scroll")
    .screenshot({ path: "test-results/family-tree-390.png" });
  await tree
    .getByRole("button", { name: "Previous person", exact: true })
    .click();
  assert.equal(await tree.locator(".pedigree-focus").textContent(), original);
  const historyBack = adminPage
    .locator("#top-navigation")
    .getByRole("button", { name: "Back", exact: true });
  await historyBack.click();
  await history
    .getByRole("button", { name: "My Household", exact: true })
    .waitFor();
  await historyBack.click();
  const inviteForm = adminPage.locator('form[data-form="host-admin-invite"]');
  await addHost.waitFor();
  assert.equal(await inviteForm.count(), 0);
  await addHost.click();
  assert.equal(await addHost.count(), 0);
  assert.equal(await inviteForm.locator('input[type="password"]').count(), 0);
  await inviteForm
    .getByLabel("Invited email address")
    .fill("newhost@example.test");
  await inviteForm
    .getByRole("button", { name: "Create registration link" })
    .click();
  const link = adminPage.getByLabel("Registration link", { exact: true });
  await link.waitFor();
  assert.match(await link.inputValue(), /\/host-signup#invite=/);
  await adminPage
    .getByRole("button", { name: "Close registration form" })
    .click();
  await addHost.waitFor();
  await adminPage
    .locator('[data-action="host-admin-edit"]')
    .filter({ hasText: / · host@example\.test$/ })
    .click();
  await adminPage.locator('form[data-form="host-admin-identity"]').waitFor();
  assert.equal(await adminPage.locator("dialog[open]").count(), 0);
  assert.equal(
    await adminPage.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await adminPage
    .getByRole("button", {
      name: "Schedule succession",
      exact: true,
    })
    .click();
  const handoff = adminPage.locator(
    'form[data-form="administrator-inheritance"]',
  );
  await handoff.getByLabel("Registered successor").selectOption(host.user);
  await handoff.getByLabel("Confirm successor email").fill("host@example.test");
  await handoff.getByLabel("Predecessor expiration date").fill("2099-12-01");
  await handoff.getByLabel("Current password").fill(password);
  await handoff.locator('[name="confirmRetirement"]').check();
  await handoff
    .getByRole("button", {
      name: "Schedule succession",
      exact: true,
    })
    .click();
  await adminPage.getByText(/host@example\.test · 2099-12-01/).waitFor();
  await adminPage
    .getByRole("button", { name: "Cancel succession", exact: true })
    .click();
  await handoff.getByLabel("Current password").fill(password);
  await handoff
    .getByRole("button", { name: "Cancel succession", exact: true })
    .click();
  await adminPage
    .getByRole("button", {
      name: "Schedule succession",
      exact: true,
    })
    .waitFor();
  await adminPage
    .locator(".browse-row")
    .filter({ hasText: / · host@example\.test/ })
    .getByRole("button", { name: "Make administrator", exact: true })
    .click();
  const makeAdmin = adminPage.locator(
    'form[data-form="grant-platform-access"]',
  );
  await makeAdmin.getByLabel("Confirm host email").fill("host@example.test");
  await makeAdmin.getByLabel("Your administrator password").fill(password);
  await makeAdmin.getByRole("button", { name: "Save", exact: true }).click();
  await adminPage
    .locator(".browse-row")
    .filter({ hasText: / · host@example\.test/ })
    .getByText("Administrator tools enabled", { exact: true })
    .waitFor();
  await adminContext.close();

  const promoted = await browser.newPage({
    viewport: { width: 390, height: 600 },
  });
  await promoted.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const restricted = persistentHostSession(store, host, origin);
  await promoted
    .context()
    .addCookies([
      { name: "events_session", value: restricted.token, url: origin },
    ]);
  await promoted.goto(origin);
  await promoted.locator("#page-settings").scrollIntoViewIfNeeded();
  await promoted
    .locator("[data-settings-buttons]")
    .getByRole("button", { name: "Family History", exact: true })
    .waitFor();
  const adminTools = promoted.getByRole("button", {
    name: "Administrator Tools",
    exact: true,
  });
  await adminTools.click();
  const verifyAdmin = promoted.locator('form[data-form="host-admin-stepup"]');
  const adminPassword = verifyAdmin.getByLabel(
    "Current system administrator password",
  );
  await adminPassword.fill("incorrect-password");
  await adminPassword.press("Enter");
  await verifyAdmin
    .getByRole("alert")
    .filter({ hasText: "Confirm your current system administrator password." })
    .waitFor();
  await adminPassword.fill(password);
  await adminPassword.press("Enter");
  await promoted
    .locator(".settings-details")
    .getByRole("button", { name: "Hosts", exact: true })
    .waitFor();
  await promoted
    .locator(".settings-details")
    .getByRole("button", { name: "Family History", exact: true })
    .waitFor();
  const variableReferences = promoted
    .locator(".settings-details details")
    .filter({
      has: promoted.getByText("Variable References", { exact: true }),
    });
  await variableReferences.locator("summary").click();
  assert.deepEqual(
    (await variableReferences.locator("dd code").allTextContents()).sort(),
    [...cardFields].sort(),
  );
  await variableReferences.locator("summary").click();
  const credentials = promoted.locator(".settings-details details").filter({
    has: promoted.getByText("Token and credential locations", { exact: true }),
  });
  await credentials.locator("summary").click();
  await credentials
    .getByText("GitHub token for AnyList sync", { exact: true })
    .waitFor();
  assert.doesNotMatch(
    await credentials.textContent(),
    /GITHUB_TOKEN|ANYLIST_IMPORT_SECRET/,
  );
  assert.equal(await promoted.locator("dialog[open]").count(), 0);
  assert.ok(await promoted.evaluate(() => scrollY > 0));
  await promoted
    .getByRole("button", { name: "Family Biography", exact: true })
    .click();
  const biographyForm = promoted.locator('form[data-form="host-biography"]');
  await biographyForm
    .getByRole("textbox", { name: "Family biography", exact: true })
    .fill("Our family story");
  await biographyForm
    .getByLabel("Earlier addresses and move-in dates")
    .fill("2004-05-01 | 123 Main Street");
  await biographyForm
    .getByRole("button", { name: "Save biography", exact: true })
    .click();
  await promoted
    .getByText("Family biography saved.", { exact: true })
    .waitFor();
  const biography = store.get("family-biography", host.household, "platform");
  assert.equal(biography.content[0].text, "Our family story");
  assert.deepEqual(biography.priorAddresses, [
    { movedIn: "2004-05-01", address: "123 Main Street" },
  ]);
  await promoted.close();
  console.log(
    "Password-confirmed host administration uses full-page existing controls on mobile",
  );
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
  store.db.close();
}
