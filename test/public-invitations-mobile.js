// Synthetic loopback only. No provider, production data, or outbound messages.
import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { Store } from "../server/node-store.js";
import { createApp } from "../server/app.js";
import {
  publicEventReference,
  recipientHouseholdID,
} from "../server/public-invitations.js";
const origin = "http://127.0.0.1:3228",
  store = new Store();
await store.createAdmin(
  "admin@example.test",
  "Synthetic-browser-only-password",
);
store.run(
  "INSERT INTO approvals VALUES(?,?)",
  "host@example.test",
  "synthetic",
);
const host = await store.register({
  email: "host@example.test",
  password: "Synthetic-browser-only-password",
  name: "Synthetic Host",
});
const guest = store.put("guest", "synthetic-adult", host.household, {
  first: "Casey",
  last: "Example",
  suffix: "",
  address: "",
});
const event = store.put("event", "synthetic-event", host.household, {
  title: "Synthetic gathering",
  description: "Approved shared layout",
  date: "2027-01-12",
  time: "14:00",
  address: "Synthetic venue",
  deadline: "2027-01-10",
  informationLayout: "invitation",
  invited: [guest.id],
  menu: [],
  registries: [],
  rsvpConfirmation: [
    {
      text: "Please check your plans before responding.",
      bold: true,
      size: 41,
    },
  ],
  information: [{ text: "Printed parking and arrival information." }],
  secondaryInformation: [{ text: "More details without a heading." }],
  notes: "Never public",
  design: {},
});
const reference = publicEventReference(store, host.household, event.id),
  code = recipientHouseholdID(store, host.household, guest.id).code;
const server = createApp({
  store,
  origin,
  env: { PUBLIC_INVITATIONS_ENABLED: "true" },
});
server.listen(3228, "127.0.0.1");
await once(server, "listening");
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH ||
    (existsSync("/usr/bin/chromium")
      ? "/usr/bin/chromium"
      : chromium.executablePath()),
  args: ["--no-sandbox"],
});
try {
  for (const width of [390, 768, 1366]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      hasTouch: width === 390,
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const slow = width !== 768;
    const bundle = Promise.withResolvers();
    if (slow)
      await page.route("**/app.js", async (route) => {
        await bundle.promise;
        await route.continue();
      });
    let accessRequests = 0;
    const accessStarted = Promise.withResolvers();
    const accessResponse = Promise.withResolvers();
    await page.route("**/access", async (route) => {
      ++accessRequests;
      accessStarted.resolve();
      await accessResponse.promise;
      await route.continue();
    });
    await page.addInitScript(() => {
      window.print = () => {
        window.printed = true;
      };
    });
    await page.goto(`${origin}/event/${reference}`, {
      waitUntil: slow ? "commit" : "load",
    });
    await page
      .getByRole("heading", { name: event.title, exact: true })
      .waitFor();
    assert.equal(await page.locator("form[data-form=login]").count(), 0);
    assert.equal(
      await page.getByText("Never public", { exact: true }).count(),
      0,
    );
    if (width === 768) {
      const summary = page.locator(".event-print-summary");
      await summary.waitFor({ state: "hidden" });
      await page.emulateMedia({ media: "print" });
      await summary.waitFor();
      await page.locator(".event-hero").waitFor({ state: "hidden" });
      assert.deepEqual(await summary.locator("h2").allTextContents(), [
        "When",
        "Where",
        "RSVP By",
      ]);
      assert.match(await summary.innerText(), /January 10, 2027/);
      const information = page.locator(
        '[data-event-section="additional-information"]',
      );
      assert.deepEqual(
        await information.evaluate((element) => {
          const style = getComputedStyle(element);
          return [
            getComputedStyle(element.querySelector("h2")).color,
            style.borderTopWidth,
            style.breakInside,
          ];
        }),
        ["rgb(0, 0, 0)", "0px", "auto"],
      );
      const pdf = await page.pdf({ format: "Letter", printBackground: true });
      assert.equal(
        Buffer.from(pdf)
          .toString("latin1")
          .match(/\/Type \/Page\b/g)?.length,
        1,
      );
      const content = information.locator(".event-additional-content");
      await content.evaluate((element) => {
        element.style.color = "red";
        element.textContent = Array.from(
          { length: 65 },
          (_, index) => "Printed arrival note " + (index + 1),
        ).join("\n");
      });
      assert.equal(
        await content.evaluate((element) => getComputedStyle(element).color),
        "rgb(0, 0, 0)",
      );
      const longPrint = await page.pdf({ format: "Letter" });
      assert.equal(
        Buffer.from(longPrint)
          .toString("latin1")
          .match(/\/Type \/Page\b/g)?.length,
        2,
      );
      await content.evaluate((element) => {
        element.textContent = "Printed parking and arrival information.";
        element.style.removeProperty("color");
      });
      await page.emulateMedia({ media: "screen" });
    }
    const second = page.locator('[data-event-section="secondary-information"]');
    assert.equal(await second.innerText(), "More details without a heading.");
    assert.equal(await second.getByRole("heading").count(), 0);
    assert.equal(
      await second.evaluate(
        (element) => element.previousElementSibling.dataset.eventSection,
      ),
      "additional-information",
    );
    const launch = page.getByRole("button", { name: "RSVP", exact: true });
    const confirmation = page.getByRole("dialog", {
      name: "RSVP",
      exact: true,
    });
    if (width <= 768) {
      await page.evaluate(() => {
        const spacer = document.createElement("div");
        spacer.id = "scroll-fixture";
        spacer.style.height = "1000vh";
        document.querySelector("[data-event-actions]").before(spacer);
        window.scrollTo(0, 1200);
      });
    }
    await launch.click();
    await confirmation
      .locator("strong")
      .getByText("Please check your plans before responding.")
      .waitFor();
    const confirmationTextSize = await confirmation
      .locator("strong")
      .evaluate((element) =>
        Number.parseFloat(getComputedStyle(element).fontSize),
      );
    if (width === 390)
      assert.ok(confirmationTextSize >= 30 && confirmationTextSize < 41);
    else assert.equal(confirmationTextSize, 41);
    assert.equal(await page.locator('[name="householdID"]').count(), 0);
    if (width <= 768) {
      const body = confirmation.locator(".dialog-body");
      const footer = confirmation.locator(".dialog-foot");
      const backgroundScroll = await page.evaluate(() => window.scrollY);
      assert.ok(backgroundScroll > 900);
      const shortBounds = await confirmation.boundingBox();
      assert.ok(
        shortBounds.y >= 0 && shortBounds.y + shortBounds.height <= 900,
      );
      await page.mouse.move(5, 5);
      await page.mouse.wheel(0, 500);
      const short = await body.evaluate((element) => ({
        canScroll: element.scrollHeight > element.clientHeight,
        locked:
          getComputedStyle(document.documentElement).overflowY === "hidden",
      }));
      assert.deepEqual(short, { canScroll: false, locked: true });
      assert.ok((await confirmation.boundingBox()).height < 900 - 32);
      assert.equal(await page.evaluate(() => window.scrollY), backgroundScroll);
      const message = body.locator(".information-popup-content");
      await message.evaluate((element) => {
        element.id = "long-confirmation-fixture";
        for (let line = 0; line < 100; line++)
          element.append(document.createElement("br"), "Additional details");
      });
      await page.locator("dialog.event-popup-page-scroll[open]").waitFor();
      const startingTop = await confirmation.evaluate(
        (element) => element.getBoundingClientRect().top,
      );
      await page.mouse.move(width / 2, 300);
      await page.mouse.wheel(0, 600);
      await page.waitForFunction(() => window.scrollY > 0);
      assert.equal(await body.evaluate((element) => element.scrollTop), 0);
      assert.equal(
        await body.evaluate((element) => getComputedStyle(element).overflowY),
        "visible",
      );
      assert.ok(
        (await confirmation.evaluate(
          (element) => element.getBoundingClientRect().top,
        )) < startingTop,
      );
      assert.ok(Math.abs(startingTop - 16) <= 1);
      await page.mouse.wheel(0, 20000);
      await page.waitForFunction(
        () =>
          window.scrollY ===
          document.documentElement.scrollHeight - window.innerHeight,
      );
      const endGap = await confirmation.evaluate(
        (element) =>
          window.innerHeight - element.getBoundingClientRect().bottom,
      );
      assert.ok(Math.abs(endGap - 16) <= 1, `Bottom gap: ${endGap}px`);
      await page.mouse.wheel(0, -20000);
      await page.waitForFunction(() => window.scrollY === 0);
      assert.equal(
        await footer.evaluate(
          (element) =>
            Math.abs(
              element.getBoundingClientRect().bottom -
                element.closest("dialog").getBoundingClientRect().bottom,
            ) <= 1,
        ),
        true,
      );
      assert.deepEqual(await footer.locator("button, a").allTextContents(), [
        "Print",
        "Cancel",
        "OK",
      ]);
      await page.evaluate(() => {
        const printEvent = window.print;
        window.print = () => {
          window.printedConfirmation = document.querySelector(
            ".event-confirmation-print",
          )?.textContent;
          window.dispatchEvent(new Event("afterprint"));
          window.print = printEvent;
        };
      });
      await confirmation
        .getByRole("button", { name: "Print", exact: true })
        .click();
      assert.equal(
        await page.evaluate(() => window.printedConfirmation),
        await confirmation.locator(".information-popup-content").textContent(),
      );
      assert.equal(await confirmation.isVisible(), true);
      await confirmation
        .getByRole("button", { name: "Cancel", exact: true })
        .click();
      await confirmation.waitFor({ state: "hidden" });
      await page.waitForFunction(
        (initial) => window.scrollY === initial,
        backgroundScroll,
      );
      // Also open the popup with long content already present. Focusing the
      // footer on open must not leave the beginning above the viewport.
      await page
        .locator('dialog[data-event-confirmation][aria-label="RSVP"]')
        .evaluate((dialog) => {
          dialog.addEventListener(
            "beforetoggle",
            () => {
              dialog.dataset.testOpeningScroll = String(window.scrollY);
            },
            { once: true },
          );
        });
      await launch.click();
      await page.locator("dialog.event-popup-page-scroll[open]").waitFor();
      await page.waitForFunction(() => window.scrollY === 0);
      const reopeningScroll = Number(
        await confirmation.getAttribute("data-test-opening-scroll"),
      );
      const reopened = await confirmation.boundingBox();
      assert.ok(Math.abs(reopened.y - 16) <= 1, `Opening top: ${reopened.y}px`);
      await confirmation
        .getByRole("button", { name: "Cancel", exact: true })
        .click();
      await confirmation.waitFor({ state: "hidden" });
      await page.waitForFunction(
        (initial) => window.scrollY === initial,
        reopeningScroll,
      );
      await page.locator("#long-confirmation-fixture").evaluate((element) => {
        element.replaceChildren(element.querySelector("strong"));
        element.removeAttribute("id");
      });
      await page
        .locator("#scroll-fixture")
        .evaluate((element) => element.remove());
      await launch.click();
    }
    await confirmation
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    await confirmation.waitFor({ state: "hidden" });
    assert.equal(
      await launch.evaluate((button) => button === document.activeElement),
      true,
    );
    if (slow) {
      await page.getByRole("button", { name: "Print" }).click();
      assert.equal(await page.evaluate(() => window.printed), true);
      if (width === 390) await launch.tap();
      else await launch.press("Enter");
      await confirmation
        .getByRole("button", { name: "OK", exact: true })
        .click();
      assert.equal(
        await page
          .locator('[name="householdID"]')
          .evaluate((input) => input === document.activeElement),
        true,
      );
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      assert.equal(
        await launch.evaluate((button) => button === document.activeElement),
        true,
      );
    }
    await launch.click();
    await confirmation.getByRole("button", { name: "OK", exact: true }).click();
    await page.locator('[name="householdID"]').fill(code);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await accessStarted.promise;
    if (slow) {
      assert.equal(
        await page.locator("#app").getAttribute("data-gather-initial"),
        "visitor",
      );
      assert.match(await page.locator("#notice").innerText(), /Checking/);
      await page
        .locator('form[data-form="recipient-access"]')
        .evaluate((form) => form.requestSubmit());
      assert.equal(accessRequests, 1);
    }
    if (width === 390) {
      accessResponse.resolve();
      await page.getByText("Opening your RSVP…", { exact: true }).waitFor();
      assert.equal(await page.locator('form[data-form="rsvp"]').count(), 0);
      bundle.resolve();
    } else {
      bundle.resolve();
      if (slow)
        await page.waitForFunction(
          () =>
            !document.querySelector("#app").hasAttribute("data-gather-initial"),
        );
      accessResponse.resolve();
    }
    await page.locator('form[data-form="rsvp"]').waitFor();
    assert.equal(accessRequests, 1);
    assert.equal(await page.locator("dialog[open]").count(), 0);
    await page.locator(`[name="attendance:${guest.id}"]`).selectOption("yes");
    await page
      .locator('form[data-form="rsvp"] button')
      .filter({ hasText: /^RSVP$/ })
      .click();
    await page
      .getByRole("heading", { name: event.title, exact: true })
      .waitFor();
    assert.equal(await page.locator('form[data-form="rsvp"]').count(), 0);
    await page.reload();
    await page
      .getByRole("heading", { name: event.title, exact: true })
      .waitFor();
    assert.equal(
      (await context.cookies()).some((c) => c.name.includes("session")),
      false,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`Public no-login RSVP browser passed: ${width}px`);
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  store.db.close();
}
