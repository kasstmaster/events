import { enrollGuest } from "./helpers/guest-account.js";
// Synthetic loopback fixtures only. Instructions are plain text; guest viewing performs no writes.
import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { Store } from "../server/node-store.js";
import { createApp } from "../server/app.js";
const store = new Store(),
  origin = "http://127.0.0.1:3196",
  password = "Synthetic-popup-test-passphrase";
await store.createAdmin("admin@example.test", password);
store.run(
  "INSERT INTO approvals VALUES(?,?)",
  "popup@example.test",
  "synthetic",
);
const host = await store.register({
  name: "Popup Example",
  email: "popup@example.test",
  password,
});
const server = createApp({ store, origin });
server.listen(3196, "127.0.0.1");
await once(server, "listening");
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH ||
    (existsSync("/usr/bin/chromium")
      ? "/usr/bin/chromium"
      : chromium.executablePath()),
  args: ["--no-sandbox"],
});
async function api(path, data, cookie, method = data ? "POST" : "GET") {
  const r = await fetch(origin + path, {
    method,
    headers: {
      Origin: origin,
      ...(cookie ? { Cookie: cookie } : {}),
      ...(data ? { "Content-Type": "application/json" } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  assert.ok(r.ok, `Fixture ${path}: ${r.status}`);
  return {
    body: await r.json(),
    cookie: r.headers.get("set-cookie")?.split(";")[0],
  };
}
async function page(cookie, width) {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width, height: 900 },
  });
  await context.addCookies([
    { name: cookie.split("=")[0], value: cookie.split("=")[1], url: origin },
  ]);
  await context.route("**/*", (r) =>
    r
      .request()
      .url()
      .startsWith(origin + "/")
      ? r.continue()
      : r.abort(),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(origin);
  return { context, page };
}
async function highlight(page) {
  await page.locator("[data-information-input]").focus();
  await page.locator("[data-information-input]").evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode,
        start = node.textContent.indexOf("Liar's Dice");
      if (start < 0) continue;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + 11);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      return;
    }
    throw Error("Game text missing");
  });
}
try {
  const owner = (
    await api("/api/login", { email: "popup@example.test", password })
  ).cookie;
  const guest = (
    await api("/api/host/guests", { first: "Casey", last: "Example" }, owner)
  ).body;
  const event = (
    await api(
      "/api/host/events",
      {
        title: "Game night",
        description: "Synthetic",
        invited: [guest.id],
        menu: [],
        registries: [],
        information: [{ text: "Liar's Dice" }],
      },
      owner,
    )
  ).body;
  const signed = (
    await api(
      `/api/public/households/${store.household(host.household).slug}/login`,
      { first: guest.first, last: guest.last, inviteCode: guest.inviteCode },
    )
  ).cookie;
  await enrollGuest(origin, signed, "popup.casey");
  const instructions =
    'Roll five dice.\nKeep them hidden. <img src=x onerror="alert(1)">';
  for (const width of [390, 1280]) {
    const hostView = await page(owner, width),
      p = hostView.page,
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.getByRole("button", { name: "View Event", exact: true }).click();
    // Settings should open even when the workspace endpoint is unavailable.
    let workspaceRequested = false;
    await p.route(
      origin + "/api/family",
      async (route) => {
        workspaceRequested = true;
        await route.abort();
      },
      { times: 1 },
    );
    await p.locator('.toolbar [data-action="settings"]').click();
    const tools = p.getByRole("toolbar", {
      name: "Information formatting",
      exact: true,
    });
    assert.equal(await tools.count(), 0);
    await p.locator("[data-information-input]").focus();
    const textToolbar = p.locator(".information-top-toolbar");
    const insert = textToolbar.getByRole("button", {
      name: "Insert",
      exact: true,
    });
    const popupAction = textToolbar.getByRole("button", {
      name: "Pop-up text",
      exact: true,
    });
    await insert.click();
    await popupAction.waitFor();
    await textToolbar
      .getByRole("button", { name: "Add link", exact: true })
      .waitFor();
    assert.equal(await textToolbar.locator(":scope > :visible").count(), 2);
    assert.equal(
      workspaceRequested,
      false,
      "Opening Settings does not load workspace data",
    );
    await popupAction.click();
    await p
      .getByText("Highlight the words that should open the pop-up first.", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await p
        .getByText("Highlight the words that should open the pop-up first.", {
          exact: true,
        })
        .evaluate((el) => getComputedStyle(el).backgroundColor),
      "rgba(0, 0, 0, 0)",
    );
    await highlight(p);
    if (!(await popupAction.isVisible())) await insert.click();
    await popupAction.click();
    const popupInput = p.getByRole("textbox", {
      name: "Pop-up text",
      exact: true,
    });
    await popupInput.fill(instructions);
    const formatPopup = width === 1280;
    if (formatPopup) {
      const popupEditor = popupInput.locator("..");
      await popupInput.press("Control+a");
      const formatToolbar = p.locator(".information-top-toolbar");
      await formatToolbar
        .getByRole("button", { name: "Style", exact: true })
        .click();
      await formatToolbar
        .getByRole("button", { name: "Bold", exact: true })
        .click();
      const bold = popupInput.locator("b, strong").first();
      assert.equal(
        await bold.evaluate((node) => getComputedStyle(node).fontWeight),
        "700",
      );
      await insert.click();
      await formatToolbar
        .getByRole("button", { name: "Add two columns" })
        .click();
      const columns = popupInput.locator("[data-information-column]");
      await columns.first().click();
      const chooser = p.waitForEvent("filechooser");
      await formatToolbar.getByRole("button", { name: "Add image" }).click();
      const imageFile = {
        name: "test.png",
        mimeType: "image/png",
        buffer: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==",
          "base64",
        ),
      };
      await (await chooser).setFiles(imageFile);
      await formatToolbar.getByLabel("Image width (%)").fill("45");
      assert.equal(
        await formatToolbar.getByLabel("Text size").isVisible(),
        false,
      );
      await formatToolbar.getByLabel("Image position").selectOption("right");
      await formatToolbar.getByLabel("Image description").fill("Venue map");
      await formatToolbar
        .getByLabel("Image link")
        .fill("https://example.test/map");
      await columns.nth(1).click();
      await formatToolbar.getByLabel("Text size").waitFor();
      assert.equal(
        await formatToolbar.getByLabel("Image width (%)").isVisible(),
        false,
      );
      await p.keyboard.insertText("Venue details");
      await columns.nth(1).evaluate((column) => {
        const range = document.createRange();
        range.selectNodeContents(column);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      });
      await insert.click();
      await formatToolbar
        .getByRole("button", { name: "Add link", exact: true })
        .click();
      await popupEditor
        .getByLabel("Link URL or email")
        .fill("https://example.test/details");
      await popupEditor
        .getByRole("button", { name: "Apply link", exact: true })
        .click();
      const figure = columns.first().locator("figure");
      assert.deepEqual(
        await figure.evaluate((el) => [el.style.width, el.dataset.position]),
        ["45%", "right"],
      );
      assert.equal(
        await columns
          .nth(1)
          .getByRole("link", { name: "Venue details" })
          .getAttribute("href"),
        "https://example.test/details",
      );
      await columns.nth(1).click();
      await popupEditor
        .locator(":scope > [data-information-image-file]")
        .setInputFiles(imageFile);
      await formatToolbar.getByLabel("Image description").fill("Second image");
      await popupInput.getByRole("img", { name: "Venue map" }).tap();
      assert.equal(
        await formatToolbar.getByLabel("Image width (%)").inputValue(),
        "45",
      );
      await popupInput.getByRole("img", { name: "Second image" }).tap();
      assert.equal(
        await formatToolbar.getByLabel("Image width (%)").inputValue(),
        "60",
      );
      await formatToolbar
        .getByRole("button", { name: "Move image to cursor" })
        .click();
      await columns.first().evaluate((column) => {
        const range = document.createRange();
        range.selectNodeContents(column);
        range.collapse(true);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      });
      await p.keyboard.press("Enter");
      const moved = columns.first().getByRole("img", { name: "Second image" });
      await moved.waitFor();
      await moved.tap();
      await formatToolbar.getByRole("button", { name: "Remove image" }).click();
      await formatToolbar.getByLabel("Text size").waitFor();
      assert.equal(await popupInput.getByRole("img").count(), 1);
    }
    await p.getByRole("button", { name: "Apply pop-up", exact: true }).click();
    const saveSettings = p.locator(
      '#top-navigation [data-action="save-settings"]',
    );
    if (width === 390) {
      await p.route(
        "**/api/host/events/" + event.id,
        (route) =>
          route.fulfill({
            status: 409,
            json: { error: "Synthetic save conflict" },
          }),
        { times: 1 },
      );
      await saveSettings.click();
      await p.getByText("Synthetic save conflict").waitFor();
      assert.equal(await p.locator(".inline-event-details").isVisible(), true);
      assert.equal(
        await p
          .locator("[data-information-input] [data-information-popup]")
          .count(),
        1,
      );
    }
    await saveSettings.click();
    await p.getByText("Event saved.", { exact: true }).waitFor();
    await p.locator(".inline-event-details").waitFor({ state: "hidden" });
    const saved = store.get("event", event.id, host.household);
    const popup = saved.information.find((run) => run.popup)?.popup;
    if (formatPopup) {
      assert.ok(popup.some((run) => run.bold));
      assert.ok(
        popup
          .map((run) => run.text)
          .join("")
          .startsWith(instructions),
      );
      const columns = popup.find((run) => run.columns).columns;
      assert.equal(
        columns[0].find((run) => run.image).image.href,
        "https://example.test/map",
      );
      assert.equal(
        columns[1].find((run) => run.href).href,
        "https://example.test/details",
      );
    } else assert.equal(popup, instructions);
    const guestView = await page(signed, width),
      g = guestView.page;
    g.on("pageerror", (e) => errors.push(e.message));
    await g
      .getByRole("heading", { name: "Casey Example", exact: true })
      .waitFor();
    assert.equal(
      await g.evaluate(() => getComputedStyle(document.body).backgroundColor),
      "rgb(21, 23, 25)",
    );
    const home = await api("/api/guest", undefined, signed);
    assert.equal(
      await g
        .locator("article.card")
        .evaluate((el) => el.style.getPropertyValue("--bg")),
      home.body.events[0].invitingHousehold.ui.design.background,
    );
    await g.getByRole("button", { name: "View Event", exact: true }).click();
    const trigger = g.getByRole("button", { name: "Liar's Dice", exact: true });
    await trigger.click();
    const dialog = g.getByRole("dialog");
    await dialog
      .getByRole("heading", { name: "Liar's Dice", exact: true })
      .waitFor();
    assert.ok(
      (
        await dialog.locator(".information-popup-content").innerText()
      ).startsWith(instructions),
    );
    assert.equal(await dialog.locator("img").count(), formatPopup ? 1 : 0);
    if (formatPopup) {
      assert.equal(
        await dialog
          .getByRole("link", { name: "Venue map" })
          .getAttribute("href"),
        "https://example.test/map",
      );
      assert.equal(
        await dialog
          .getByRole("link", { name: "Venue details" })
          .getAttribute("href"),
        "https://example.test/details",
      );
    }
    if (formatPopup) {
      const bold = dialog.locator("strong").first();
      assert.equal(
        await bold.evaluate((node) => getComputedStyle(node).fontWeight),
        "700",
      );
    }
    await dialog
      .getByRole("button", { name: "Close editor", exact: true })
      .click();
    await trigger.focus();
    await trigger.press("Enter");
    await dialog.waitFor();
    await g.goBack();
    await dialog.waitFor({ state: "hidden" });
    await trigger.waitFor();
    assert.equal(store.list("response", host.household).length, 0);
    assert.deepEqual(errors, []);
    await p.locator('.toolbar [data-action="settings"]').click();
    await highlight(p);
    if (!(await popupAction.isVisible())) await insert.click();
    await popupAction.click();
    assert.ok((await popupInput.textContent()).startsWith(instructions));
    if (formatPopup) {
      await popupInput.getByRole("img", { name: "Venue map" }).click();
      assert.equal(
        await p
          .locator(".information-top-toolbar")
          .getByLabel("Image width (%)")
          .inputValue(),
        "45",
      );
    }
    await p.getByRole("button", { name: "Remove pop-up", exact: true }).click();
    const removal = p.waitForResponse(
      (response) =>
        response.request().method() === "PUT" &&
        response.url().endsWith("/api/host/events/" + event.id),
    );
    await p.locator('#top-navigation [data-action="save-settings"]').click();
    assert.equal((await removal).status(), 200);
    await p.getByText("Event saved.", { exact: true }).waitFor();
    assert.ok(
      store
        .get("event", event.id, host.household)
        .information.every((run) => !run.popup),
    );
    await hostView.context.close();
    await guestView.context.close();
  }
  console.log(
    "Information pop-ups: mobile/desktop selected-text creation, ordering, persistence, keyboard activation, escaping, removal and guest read-only behavior passed.",
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  store.db.close();
}
