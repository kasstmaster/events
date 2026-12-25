// Pixel-for-pixel comparison with approved main assets; synthetic local data only.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { Store } from "../server/node-store.js";
import { createApp } from "../server/app.js";
const approved = "9cf6eb19be051ff3193384b947d02e918714ce90",
  store = new Store();
await store.createAdmin("admin@example.test", "Synthetic-design-only-password");
store.run(
  "INSERT INTO approvals VALUES(?,?)",
  "host@example.test",
  "synthetic",
);
const host = await store.register({
  email: "host@example.test",
  password: "Synthetic-design-only-password",
  name: "Design Fixture",
});
const event = store.put("event", "design-event", host.household, {
  title: "Unchanged approved event",
  description: "Same layout and typography",
  date: "2027-01-12",
  time: "Two O'Clock",
  address: "Synthetic venue",
  deadline: "2027-01-01",
  invited: [],
  menu: [],
  registries: [],
  information: [],
  design: { descriptionColor: "#614223", sectionTitleColor: "#16572a" },
});
const baselineAssets = new Map();
const servers = [3230, 3231].map((port, index) => {
  const origin = `http://127.0.0.1:${port}`;
  const server = createApp({
    store,
    origin,
    readAsset: index
      ? (file) => readFile(new URL(`../public/${file}`, import.meta.url))
      : async (file) => {
          if (!baselineAssets.has(file))
            baselineAssets.set(
              file,
              execFileSync("git", ["show", `${approved}:public/${file}`]),
            );
          return baselineAssets.get(file);
        },
  });
  server.listen(port, "127.0.0.1");
  return { server, origin, port };
});
await Promise.all(servers.map(({ server }) => once(server, "listening")));
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH ||
    (existsSync("/usr/bin/chromium")
      ? "/usr/bin/chromium"
      : chromium.executablePath()),
  args: ["--no-sandbox"],
});
try {
  for (const width of [390, 1366]) {
    const pairs = [];
    for (const { origin } of servers) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
      });
      const auth = store.newSession(
        { user: host.user, household: host.household, role: "host" },
        origin,
      );
      await context.addCookies([
        { name: "events_session", value: auth.token, url: origin },
      ]);
      const page = await context.newPage();
      await page.goto(origin);
      await page.locator('[data-action="open-event"]').first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      pairs.push({ context, page });
    }
    async function compare(label, selector, style) {
      const screenshots = await Promise.all(
        pairs.map(async ({ page }) => {
          await page.evaluate(() => document.fonts.ready);
          const region = page.locator(selector);
          const pixelOffset = await region.evaluate((el) => {
            const y = el.getBoundingClientRect().y;
            return Math.round(y) - y;
          });
          return region.screenshot({
            animations: "disabled",
            caret: "hide",
            style:
              style +
              `${selector} { position: relative; top: ${pixelOffset}px; }`,
          });
        }),
      );
      assert.equal(
        createHash("sha256").update(screenshots[0]).digest("hex"),
        createHash("sha256").update(screenshots[1]).digest("hex"),
        `${label} approved screenshot at ${width}px`,
      );
    }
    // Compare the preserved content independently of intentional toolbar and Address Book header changes.
    for (const { page } of pairs) {
      await page.locator(".hero .eyebrow").waitFor();
    }
    // Removing the top Create control changes the hero's vertical origin.
    // Compare at the same pixel alignment so text rasterization is comparable.
    const heroScreenshots = await Promise.all(
      pairs.map(async ({ page }) => {
        const hero = page.locator(".hero");
        const offset = await hero.evaluate((el) => {
          const y = el.getBoundingClientRect().y;
          return Math.round(y) - y;
        });
        return hero.screenshot({
          animations: "disabled",
          style: `.hero { position: relative; top: ${offset}px; }`,
        });
      }),
    );
    assert.equal(
      createHash("sha256").update(heroScreenshots[0]).digest("hex"),
      createHash("sha256").update(heroScreenshots[1]).digest("hex"),
      "Home hero appearance remains unchanged",
    );
    const updatedHome = pairs[1].page;
    await updatedHome
      .locator(".home-invitations > .eyebrow")
      .getByText("Your events", { exact: true })
      .waitFor();
    for (const { page } of pairs)
      await page
        .locator(`[data-action="open-event"][data-id="${event.id}"]`)
        .first()
        .click();
    // Compare the approved event content at the newly requested Meyer widths.
    const eventGutter = width <= 650 ? 0 : 32;
    const eventPadding = width <= 650 ? 0 : 30;
    const panelWidth = Math.min(
      900,
      Math.min(1000 + 2 * eventGutter, width) -
        2 * (eventGutter + eventPadding),
    );
    const baselineSizing = await pairs[0].page.addStyleTag({
      content: `
        #main {width: 100%; max-width: ${1000 + 2 * eventGutter}px; padding-inline: ${eventGutter}px}
        #main > :is(.event-hero, [data-event-section], [data-event-actions]) {
          width: min(900px, calc(100% - ${2 * eventPadding}px));
          margin-inline: auto;
        }
      `,
    });
    if (width <= 600) {
      assert.equal(
        await updatedHome
          .locator(".event-hero .event-meta")
          .evaluate((element) => getComputedStyle(element).flexDirection),
        "column",
      );
      await baselineSizing.evaluate((style) => {
        style.textContent +=
          "#main .event-hero .event-meta { flex-direction: column; }";
      });
    }
    assert.equal(
      Math.round(
        (await updatedHome.locator("[data-event-actions]").boundingBox()).width,
      ),
      panelWidth,
    );
    assert.equal(
      await updatedHome
        .locator("#main")
        .evaluate((main) => getComputedStyle(main, "::before").content),
      "none",
    );
    await pairs[0].page.locator("#main").evaluate((main) => {
      const plans = main.querySelector('[data-event-section="personal"]');
      plans?.querySelector(":scope > .eyebrow")?.remove();
      const heading = plans?.querySelector(":scope > h2");
      if (heading) heading.textContent = "Your Plans";
    });
    const hideChrome =
      "#app > .top-shell, #app > .toolbar, .event-role-preview-control { visibility: hidden }";
    const detailLabels = ".event-meta > div > b, .event-deadline > b";
    const detailTypography = await updatedHome.evaluate((selector) => {
      const properties = [
        "font-family",
        "font-size",
        "font-style",
        "font-weight",
        "letter-spacing",
        "text-transform",
        "text-shadow",
        "-webkit-text-stroke",
      ];
      const heading = getComputedStyle(
        document.querySelector("#main h2.event-container-title"),
      );
      return {
        heading: properties.map((property) =>
          heading.getPropertyValue(property),
        ),
        headingColor: heading.color,
        properties,
        labels: [...document.querySelectorAll(selector)].map((label) => {
          const style = getComputedStyle(label);
          return {
            values: properties.map((property) =>
              style.getPropertyValue(property),
            ),
            color: style.color,
          };
        }),
      };
    }, detailLabels);
    assert.equal(detailTypography.labels.length, 3);
    for (const label of detailTypography.labels) {
      assert.deepEqual(label.values, detailTypography.heading);
      assert.notEqual(label.color, detailTypography.headingColor);
    }
    // Normalize the intentional typography change in the baseline only.
    await baselineSizing.evaluate(
      (style, { selector, declarations }) => {
        style.textContent += `body #app :is(${selector}) { ${declarations} }`;
      },
      {
        selector: detailLabels,
        declarations: detailTypography.properties
          .map(
            (property, index) =>
              `${property}: ${detailTypography.heading[index]} !important;`,
          )
          .join(""),
      },
    );
    await compare("Event introduction", ".event-hero", hideChrome);
    await updatedHome.locator('.toolbar [data-icon="rsvp"]').waitFor();
    assert.equal(
      await updatedHome
        .locator('[data-event-actions] [data-action="rsvp"]')
        .count(),
      0,
    );
    assert.equal(
      await updatedHome
        .locator('[data-event-section="personal"] > h2')
        .textContent(),
      "Your Plans",
    );
    await baselineSizing.evaluate((style) => style.remove());
    for (const { page } of pairs)
      await page.locator('[data-action="home"]').first().click();
    for (const { page } of pairs)
      await page.locator('[data-action="addresses"]').first().click();
    await updatedHome.locator("#main .address-book-panel").waitFor();
    assert.equal(
      await updatedHome
        .locator('.toolbar [data-action="share-details"]')
        .count(),
      0,
    );
    for (const { context } of pairs) await context.close();
    console.log(
      `Approved Home and Event pixels and Address Book control check passed at ${width}px`,
    );
  }
} finally {
  await browser.close();
  await Promise.all(
    servers.map(
      ({ server }) => new Promise((resolve) => server.close(resolve)),
    ),
  );
  store.db.close();
}
