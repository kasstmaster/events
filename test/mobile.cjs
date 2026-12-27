// Synthetic data only. Starts its own memory database; never contacts a live integration.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { existsSync, mkdirSync } = require("node:fs");
(async () => {
  const { Store } = await import("../server/node-store.js"),
    { createApp } = await import("../server/app.js");
  const store = new Store(),
    origin = "http://127.0.0.1:3147",
    password = "Mobile-synthetic-password";
  await store.createAdmin("admin@example.test", password);
  const server = createApp({ store, origin });
  server.listen(3147, "127.0.0.1");
  await once(server, "listening");
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync("/usr/bin/chromium")
        ? "/usr/bin/chromium"
        : chromium.executablePath()),
    args: ["--no-sandbox"],
  });
  const errors = [],
    external = [];
  async function device(width = 390, height = 844) {
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: width < 600,
      hasTouch: width < 600,
    });
    await context.route("**/*", (route) => {
      if (
        !route
          .request()
          .url()
          .startsWith(origin + "/")
      ) {
        external.push(route.request().url());
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(10000);
    return { context, page };
  }
  async function click(page, label) {
    const { clickNavigation } = await import("./helpers/navigation.js");
    await clickNavigation(page, label);
  }
  async function register(page, email, name) {
    await page.goto(origin);
    await click(page, "Create your account");
    assert.equal(
      await page
        .getByRole("radio", {
          name: "Ask Kassandra to create an icon for me",
          exact: true,
        })
        .isChecked(),
      true,
    );
    await page
      .getByRole("radio", { name: "Upload my own icon", exact: true })
      .check();
    assert.equal(
      await page
        .getByLabel("Upload family logo / icon", { exact: true })
        .isVisible(),
      true,
    );
    await page
      .getByRole("radio", {
        name: "Ask Kassandra to create an icon for me",
        exact: true,
      })
      .check();
    assert.equal(
      await page
        .getByLabel("Upload family logo / icon", { exact: true })
        .isVisible(),
      false,
    );
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Family household name").fill(name);
    await click(page, "Create account");
    await page.getByRole("heading", { name, exact: true }).waitFor();
  }
  async function login(page, email) {
    await page.goto(origin);
    await page
      .getByLabel("Name, email or username", { exact: true })
      .fill(email);
    await page
      .getByLabel("Password or Household ID", { exact: true })
      .fill(password);
    await click(page, "Sign in");
  }
  const dialog = (page) =>
    page.locator("#editor[open], form[data-form=guest], form[data-form=rsvp]");
  const { setAppearance, saveAppearance } =
    await import("./helpers/appearance.js");
  const noOverflow = async (page) =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "page must fit mobile viewport",
    );
  try {
    const admin = await device();
    await login(admin.page, "admin@example.test");
    await click(admin.page, "Hosts");
    await admin.page
      .getByRole("heading", { name: "Approved emails", exact: true })
      .waitFor();
    for (const email of ["alpha@example.test", "beta@example.test"]) {
      await admin.page.getByLabel("Email address").fill(email);
      await click(admin.page, "Approve host");
      await admin.page.getByText(email, { exact: true }).waitFor();
    }
    const alpha = await device(),
      beta = await device(768, 1024);
    await register(alpha.page, "alpha@example.test", "The Alpha Family");
    await register(beta.page, "beta@example.test", "The Beta Family");
    await click(alpha.page, "Contacts");
    await click(alpha.page, "＋ Add adult or child");
    await alpha.page.getByLabel("First name", { exact: true }).fill("Casey");
    await alpha.page.getByLabel("Last name", { exact: true }).fill("Example");
    await alpha.page.getByText("Food preferences", { exact: true }).click();
    await alpha.page
      .getByLabel("Allergens (e.g. citrus or dairy)")
      .fill("Citrus");

    await dialog(alpha.page)
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await dialog(alpha.page).waitFor({ state: "hidden" });
    await click(alpha.page, "Contacts");
    await click(alpha.page, "＋ Add adult or child");
    await alpha.page.getByLabel("First name", { exact: true }).fill("Robin");
    await alpha.page.getByLabel("Last name", { exact: true }).fill("Example");
    await alpha.page
      .getByLabel("Adult or child")
      .selectOption({ label: "Casey Example" });
    await alpha.page.getByText("Food preferences", { exact: true }).click();
    await alpha.page.getByLabel("Dish from your menus").fill("Lemonade");
    await alpha.page
      .getByLabel("Dish preference", { exact: true })
      .selectOption("fine");
    await alpha.page
      .getByRole("button", { name: "Add dish preference" })
      .click();
    await alpha.page
      .getByText("Lemonade · Confirmed OK", { exact: false })
      .waitFor();
    await dialog(alpha.page)
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await dialog(alpha.page).waitFor({ state: "hidden" });
    await click(alpha.page, "Edit House");
    await setAppearance(
      alpha.page,
      "Background",
      "Color",
      "Background color",
      "#e6edf7",
    );
    await setAppearance(
      alpha.page,
      "Titles",
      "Color",
      "Titles color",
      "#314c78",
    );
    await saveAppearance(alpha.page);
    await click(alpha.page, "Create event");
    await alpha.page.getByLabel("Event title").fill("Summer around the table");
    await alpha.page
      .getByLabel("Description", { exact: true })
      .fill("A picnic for our people.");
    await alpha.page.getByLabel("Date", { exact: true }).fill("2028-06-12");
    await alpha.page
      .getByLabel("Time · numbers or words")
      .fill("Two O’Clock in the Afternoon");
    await alpha.page.getByLabel("RSVP deadline").fill("2028-06-01");
    await alpha.page.getByLabel("Event address").fill("The garden");
    const { selectEventGuest } = await import("./helpers/navigation.js");
    await selectEventGuest(alpha.page, "Casey Example");
    await selectEventGuest(alpha.page, "Robin");
    await click(alpha.page, "＋ Add item");
    await alpha.page.getByLabel("Item name").fill("Lemonade");
    await alpha.page
      .getByText("0/2 allergic · 0/2 dislike · 1/2 confirmed OK · 1/2 unknown")
      .waitFor();
    await alpha.page.getByLabel("Ingredients and allergens").fill("citrus");
    await alpha.page
      .getByText("1/2 allergic · 0/2 dislike · 1/2 confirmed OK · 0/2 unknown")
      .waitFor();
    await alpha.page
      .getByText("Edit second information container", { exact: true })
      .click();
    await alpha.page
      .getByLabel("Second information title (optional)")
      .fill("Arrival notes");
    await alpha.page
      .getByRole("textbox", { name: "Second information text (optional)" })
      .fill("Use the garden gate.");

    await alpha.page
      .getByLabel("Contribution type", { exact: true })
      .selectOption("drink");
    await alpha.page.getByLabel("Needed", { exact: true }).fill("3");
    await click(alpha.page, "＋ Add registry");
    await alpha.page.getByLabel("Registry title").fill("Amazon Registry");
    await alpha.page
      .getByLabel("Registry URL")
      .fill("https://example.test/amazon");
    await click(alpha.page, "＋ Add registry");
    await alpha.page
      .getByLabel("Registry title")
      .nth(1)
      .fill("Wedding Registry");
    await alpha.page
      .getByLabel("Registry URL")
      .nth(1)
      .fill("https://example.test/wedding");
    const message = alpha.page
      .getByRole("textbox", {
        name: "Registry confirmation message (optional)",
      })
      .nth(1);
    await message.fill("Please read before opening the registry.");
    await message.press("Control+a");
    const formatting = alpha.page.locator(".information-top-toolbar");
    await formatting
      .getByRole("button", { name: "Style", exact: true })
      .click();
    await formatting.getByRole("button", { name: "Bold", exact: true }).click();
    await formatting
      .getByRole("button", { name: "Italic", exact: true })
      .click();
    await formatting
      .getByRole("button", { name: "Underline", exact: true })
      .click();
    await formatting
      .getByRole("combobox", { name: "Text font" })
      .selectOption("Georgia");
    const textSize = formatting.getByRole("combobox", { name: "Text size" });
    assert.deepEqual(await textSize.locator("option").allTextContents(), [
      "Text size",
      ...Array.from({ length: 39 }, (_, index) => 10 + index + " px"),
    ]);
    await textSize.selectOption("11");
    await formatting
      .getByRole("button", { name: "Align", exact: true })
      .click();
    await formatting
      .getByRole("button", { name: "Center", exact: true })
      .click();
    const edited = message.getByText(
      "Please read before opening the registry.",
      { exact: true },
    );
    await edited.waitFor();
    const styles = (node) => {
      const style = getComputedStyle(node);
      return [
        style.fontWeight,
        style.fontStyle,
        style.fontFamily,
        style.fontSize,
        style.textAlign,
        !!node.closest("u"),
      ];
    };
    assert.deepEqual(await edited.evaluate(styles), [
      "700",
      "italic",
      "Georgia",
      "11px",
      "center",
      true,
    ]);
    await alpha.page
      .getByRole("button", { name: "Move registry up", exact: true })
      .nth(1)
      .hover();
    await alpha.page.mouse.down();
    assert.equal(await formatting.count(), 1);
    await alpha.page.mouse.up();
    await formatting.waitFor({ state: "detached" });
    await alpha.page.waitForFunction(
      () =>
        document.querySelector("#registry-rows [name=registryTitle]")?.value ===
        "Wedding Registry",
    );
    await dialog(alpha.page)
      .getByRole("button", { name: "Create event", exact: true })
      .click();
    await dialog(alpha.page).waitFor({ state: "hidden" });
    await alpha.page
      .getByRole("heading", { name: "Summer around the table", exact: true })
      .waitFor();
    await noOverflow(alpha.page);
    await click(alpha.page, "Edit Event");
    await setAppearance(
      alpha.page,
      "Background",
      "Color",
      "Background color",
      "#fff1eb",
    );
    await setAppearance(
      alpha.page,
      "Titles",
      "Color",
      "Titles color",
      "#8f3829",
    );
    await setAppearance(
      alpha.page,
      "Buttons",
      "Color",
      "Buttons color",
      "#8f3829",
    );
    await saveAppearance(alpha.page);
    await click(alpha.page, "Household link and QR");
    const invite = alpha.page.getByRole("dialog", { name: "Invite" });
    const link = await invite
      .getByRole("link", { name: "Open guest page" })
      .getAttribute("href");
    assert.ok(link.startsWith(origin + "/h/"));
    assert.equal(await invite.locator(".share-link, .qr").count(), 0);
    await invite.getByRole("link", { name: "Download QR" }).waitFor();
    await click(alpha.page, "✕");
    const guest = await device(),
      secondDevice = await device(1440, 1000);
    await guest.page.goto(link);
    await guest.page
      .getByRole("heading", { name: "INVITED YOU TO A NEW EVENT", exact: true })
      .waitFor();
    assert.equal(
      await guest.page.evaluate(
        () => getComputedStyle(document.body).backgroundColor,
      ),
      "rgb(230, 237, 247)",
    );
    await guest.page
      .getByLabel("Name, email or username", { exact: true })
      .fill("Casey Example");
    await guest.page
      .getByLabel("Password or Household ID", { exact: true })
      .fill(
        store.get(
          "guest-access-code",
          store.one(
            "SELECT credential FROM guest_access_links WHERE guest IN (SELECT id FROM records WHERE kind='guest' AND json_extract(body,'$.first')='Casey') LIMIT 1",
          ).credential,
          "platform",
        ).code,
      );
    await click(guest.page, "Sign in");
    await (
      await import("./helpers/guest-account.js")
    ).completeGuestSetup(guest.page, "mobile.casey");
    await guest.page
      .getByRole("heading", { name: "Summer around the table", exact: true })
      .waitFor();
    await click(guest.page, "View Event");
    await guest.page.locator(".event-hero").waitFor();
    assert.equal(
      await guest.page.evaluate(
        () => getComputedStyle(document.body).backgroundColor,
      ),
      "rgb(255, 241, 235)",
    );
    assert.deepEqual(
      await guest.page
        .locator('.event-toolbar-row > [data-icon="gift"]')
        .allTextContents(),
      ["Registry"],
    );
    assert.deepEqual(
      await guest.page
        .locator(
          '.event-toolbar-row > :is([data-icon="rsvp"], [data-icon="gift"])',
        )
        .evaluateAll((controls) =>
          controls.map((control) => control.dataset.icon),
        ),
      ["rsvp", "gift"],
      "registry controls follow RSVP in the guest bottom toolbar",
    );
    mkdirSync("test-results", { recursive: true });
    await guest.page.screenshot({
      path: "test-results/guest-mobile.png",
      fullPage: true,
    });
    await guest.page.getByRole("heading", { name: "Arrival notes" }).waitFor();
    await guest.page
      .getByText("Use the garden gate.", { exact: true })
      .waitFor();
    assert.equal(
      await guest.page.getByText("Food preferences", { exact: true }).count(),
      0,
    );
    await guest.page.locator('.event-toolbar-row > [data-icon="gift"]').click();
    const registryList = guest.page.getByRole("dialog", {
      name: "Gift registries",
    });
    const registry = registryList.getByRole("button", {
      name: "Registry",
      exact: true,
    });
    const registryDialog = guest.page.getByRole("dialog", {
      name: "Registry",
      exact: true,
    });
    assert.equal(
      await registryList
        .getByRole("link", { name: "Amazon Registry", exact: true })
        .getAttribute("href"),
      "https://example.test/amazon",
    );
    await registry.click();
    await registryDialog.waitFor();
    assert.deepEqual(
      await registryDialog
        .locator(".dialog-foot")
        .locator("button, a")
        .allTextContents(),
      ["Print", "Cancel", "OK"],
    );

    assert.deepEqual(await registryDialog.locator("strong").evaluate(styles), [
      "700",
      "italic",
      "Georgia",
      "11px",
      "center",
      true,
    ]);
    await registryDialog
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    await registryDialog.waitFor({ state: "hidden" });
    assert.equal(guest.context.pages().length, 1);
    await guest.context.route("https://example.test/wedding", (route) =>
      route.fulfill({ body: "Synthetic registry" }),
    );
    const [registryTab] = await Promise.all([
      guest.page.waitForEvent("popup"),
      (async () => {
        await registry.click();
        await registryDialog
          .getByRole("link", { name: "OK", exact: true })
          .click();
      })(),
    ]);
    await registryTab.waitForLoadState();
    assert.equal(registryTab.url(), "https://example.test/wedding");
    await registryTab.close();
    await registryList
      .getByRole("button", { name: "Close", exact: true })
      .click();
    const registryTool = guest.page.locator(
      '.event-toolbar-row > [data-icon="gift"]',
    );
    assert.equal(
      await registryTool.evaluate((el) => getComputedStyle(el).color),
      await guest.page
        .locator('.toolbar [data-icon="rsvp"]')
        .evaluate((el) => getComputedStyle(el).color),
    );
    assert.ok((await registryTool.boundingBox()).height >= 44);
    await noOverflow(guest.page);
    await click(guest.page, "RSVP");
    await guest.page
      .getByLabel("Casey Example", { exact: true })
      .selectOption("yes");
    await guest.page
      .getByLabel("Robin · child", { exact: true })
      .selectOption("yes");
    await guest.page.getByLabel("Quantity for Lemonade").fill("2");
    await dialog(guest.page)
      .getByRole("button", { name: "RSVP", exact: true })
      .click();
    await dialog(guest.page).waitFor({ state: "hidden" });
    await guest.page.getByText("Lemonade × 2", { exact: true }).waitFor();
    await secondDevice.page.goto(link);
    await secondDevice.page
      .getByLabel("Name, email or username", { exact: true })
      .fill("mobile.casey");
    await secondDevice.page
      .getByLabel("Password or Household ID", { exact: true })
      .fill(
        store.get(
          "guest-access-code",
          store.one(
            "SELECT credential FROM guest_access_links WHERE guest IN (SELECT id FROM records WHERE kind='guest' AND json_extract(body,'$.first')='Casey') LIMIT 1",
          ).credential,
          "platform",
        ).code,
      );
    await click(secondDevice.page, "Sign in");

    await click(secondDevice.page, "View Event");
    await secondDevice.page
      .getByText("Lemonade × 2", { exact: true })
      .waitFor();
    await click(alpha.page, "RSVPs");
    await alpha.page
      .locator("#main .host-rsvp-list")
      .locator(".rsvp-totals > div")
      .filter({ has: alpha.page.getByText("Attending", { exact: true }) })
      .getByText("1 Adults & 1 Children", { exact: true })
      .waitFor();
    await alpha.page
      .locator("#main .host-rsvp-list")
      .getByText("2 / 3 · 1 remaining", { exact: true })
      .waitFor();
    await click(alpha.page, "Back");
    await click(alpha.page, "View Event");
    await click(alpha.page, "Settings");
    await alpha.page
      .getByLabel("Registry title")
      .first()
      .fill("Our wedding wishes");
    await alpha.page
      .getByRole("button", { name: "Move registry down", exact: true })
      .first()
      .click();
    await alpha.page
      .locator("#top-navigation")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await alpha.page.getByText("Event saved.", { exact: true }).waitFor();
    await alpha.page
      .locator(".inline-event-details")
      .waitFor({ state: "hidden" });
    // A full-account background refresh now runs at a lower cadence to avoid
    // repeated requests. A manual reload must still show saved changes promptly.
    await secondDevice.page.reload();
    await click(secondDevice.page, "View Event");
    await secondDevice.page
      .locator('.event-toolbar-row > [data-icon="gift"]')
      .click();
    const updatedRegistries = secondDevice.page.getByRole("dialog", {
      name: "Gift registries",
    });
    await updatedRegistries
      .getByRole("link", { name: "Amazon Registry", exact: true })
      .waitFor();
    await updatedRegistries
      .getByRole("button", { name: "Our wedding wishes", exact: true })
      .waitFor();
    await click(alpha.page, "Settings");
    await alpha.page
      .getByRole("button", { name: "Remove registry", exact: true })
      .first()
      .click();
    await alpha.page
      .getByRole("button", { name: "Remove registry", exact: true })
      .first()
      .click();
    await alpha.page
      .locator("#top-navigation")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await alpha.page.getByText("Event saved.", { exact: true }).waitFor();
    await alpha.page
      .locator(".inline-event-details")
      .waitFor({ state: "hidden" });
    await guest.page.reload();
    await guest.page
      .getByRole("heading", { name: "Casey Example", exact: true })
      .waitFor();
    await click(guest.page, "View Event");
    await guest.page
      .locator(".event-hero")
      .waitFor({ timeout: 1000 })
      .catch(async (e) => {
        console.log(
          "DEBUG",
          await guest.page.locator("#notice").textContent(),
          errors,
        );
        throw e;
      });
    assert.equal(
      await guest.page
        .locator('.event-toolbar-row > [data-icon="gift"]')
        .count(),
      0,
    );
    await guest.page.getByText("Lemonade × 2", { exact: true }).waitFor();
    assert.equal(await beta.page.locator(".card").count(), 0);
    assert.equal(
      await beta.page
        .getByRole("heading", { name: "The Beta Family", exact: true })
        .count(),
      1,
    );
    await noOverflow(beta.page);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    console.log(
      "PASS: mobile host approval/registration, guest+child setup, event+menu+registry editing, household/event appearance isolation, guest RSVP, host totals, automatic multi-device registry sync, tablet/desktop layouts, and no external requests.",
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
    store.db.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
