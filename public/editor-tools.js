import {
  topbar,
  tool,
  editorToolbar,
  editorActions,
  browsePage,
  row,
} from "/browse-ui.js";
import { ui, M, C, H, formError, checkbox } from "/ui-runtime.js";
import { layouts, roleDefaults, viewLabels } from "./ui-system.js";
import {
  newCard,
  websiteInvitationCard,
  cardFields,
  cardFonts,
  renderCard,
  cardPNG,
  downloadCardFile,
  printCardDocument,
  cardTextLines,
  populateField,
  cardFieldLabels,
  cardBounds,
  snapCardElement,
} from "./card-system.js";
export function featureTools(ctx) {
  const {
    state,
    api,
    fullName,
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
    startAppearance,
    previousPage,
  } = ctx;
  let editingPrivate = false,
    saveAsPrivate = false,
    shareTemplate = false,
    invitationDraft = null,
    editingRSVP = false,
    backgroundRead = Promise.resolve();
  let cardBaseline = "",
    artworkRevision = 0;
  const draftSignature = () =>
    JSON.stringify([
      invitationDraft,
      saveAsPrivate,
      shareTemplate,
      artworkRevision,
    ]);
  function markCardClean() {
    cardBaseline = draftSignature();
  }
  let previewZoom = 100,
    selectedCardField = 0,
    snapGuides = {};
  let editingUI,
    editingCard,
    cardContext = {},
    dragIndex = null;
  const previewHeights = { 390: 844, 768: 1024, 1440: 900 };
  const role = () =>
    state.session.role === "host" &&
    state.session.platformAdmin &&
    state.adminMode
      ? "admin"
      : state.session.role;
  const options = () => [
    ["", C("None")],
    ...state.data.events.map((e) => [e.id, e.title]),
  ];
  const cardOptions = () =>
    role() === "admin" ? [] : state.data.guests.map((g) => [g.id, fullName(g)]);
  async function uiEditor(scope = "global", key = "") {
    if (role() !== "admin" || scope !== "global")
      throw new Error("Administrators edit page defaults only.");
    const path =
      scope === "global"
        ? "/api/admin/defaults"
        : `/api/${role()}/interface/${scope}/${key}`;
    const result = await api(path);
    editingUI = { path, ...result, scope, key };
    editingUI.draftCopy = { ...result.ui.copy };
    editingUI.draftLayouts = structuredClone(result.ui.layouts);
    modal(
      C("Page defaults · visual editor"),
      ui`<p>Example pages only. Double-click interface text and type to change wording. Double-click a container to format or move it. Drag the selected item within its group, or use Move up / Move down. Wording and positions apply to every household. Existing household and event formatting is preserved when defaults change.</p>${select(
        H("Example page"),
        "examplePage",
        Object.entries({
          ...viewLabels,
          event: "Host event page",
          eventInvitation: "Event information · invitation layout",
          eventSettings: "Event Settings · layout choices",
          guestEvent: "Guest event · RSVP saved",
          guestEventUnanswered: "Guest event · no RSVP yet",
          guestLoginSuffix: "Guest sign-in · suffix revealed",
          familyLogin: "Family member sign-in",
          contacts: "Address Book",
          adminHosts: "Administrator hosts",
          adminSettings: "Administrator Settings",
          hostSettings: "Host Settings",
          guestSettings: "Guest Settings",
          familySettings: "Family Settings",
          personalFamily: "Family name list",
          personalFamilyDetails: "Edit family addresses and sharing",
          personalAccount: "Guest private sign-in settings",
          personalSetup: "Guest first-time username setup",
          personalContacts: "Registered household Address Book",
          familyHome: "Family workspace · owner",
          familyKidHome: "Family workspace · kid",
          familyList: "Family list",
          familyKidList: "Family list · kid",
          familyRecord: "Private home record",
          familyChore: "Family chore",
          familyTasks: "My Tasks · adult",
          familyKidTasks: "My Tasks · kid",
          hostLogin: "Host sign-in",
          registration: "Host registration",
        })
          .filter(
            ([id]) =>
              !state.hostOnly ||
              ![
                "guestHome",
                "guestLogin",
                "guestLoginSuffix",
                "guestSettings",
                "personalAccount",
                "personalSetup",
                "personalContacts",
              ].includes(id),
          )
          .map(([id, label]) => [id, C(label)]),
        "hostHome",
      )}${select(
        H("Example screen size"),
        "exampleWidth",
        [
          ["fit", C("Fit to container")],
          ["390", C("Phone")],
          ["768", C("Tablet")],
          ["1440", C("Desktop")],
        ],
        "fit",
      )}<p class="small muted">These are the real page layouts with sample information. Select elements to edit defaults; example buttons do not change data.</p><div id="page-example" class="page-example"><iframe id="page-example-frame" title="Example page" sandbox="allow-same-origin"></iframe></div><section id="visual-inspector" hidden><h3>Selected element</h3><p id="selected-element"></p><div id="selected-wording"></div><p>Appearance is edited with the five categories in the top toolbar. These controls change shared wording and layout only.</p><div class="row">${button("visual-up", H("Move up"))}${button("visual-down", H("Move down"))}</div></section>`,
      "ui-settings",
    );
    renderExample("hostHome");
    const previousDesign = structuredClone(result.ui.design);
    await startAppearance("global", {
      design: previousDesign,
      defaults: roleDefaults,
      sources: [],
      preview: (design) => {
        editingUI.ui.design = design;
        styleExample();
      },
      save: persistDefaults,
      cancel: () => {
        closeModalForDefaults();
      },
    });
  }
  function closeModalForDefaults() {
    document.querySelector("#editor [data-action=close]")?.click();
  }
  async function persistDefaults(design) {
    const config = { copy: {}, design, layouts: {} };
    for (const [key, value] of Object.entries(editingUI.draftCopy))
      if (value !== key) config.copy[key] = value;
    for (const [key, value] of Object.entries(editingUI.draftLayouts))
      if (JSON.stringify(value) !== JSON.stringify(layouts[key]))
        config.layouts[key] = value;
    await api(editingUI.path, {
      method: "PUT",
      version: editingUI.version,
      data: config,
    });
    closeModalForDefaults();
    await load();
    notify(C("Page settings saved."));
  }
  let visualSelection;
  const exampleDocument = () =>
    document.querySelector("#page-example-frame")?.contentDocument;
  function sizeExample() {
    const frame = document.querySelector("#page-example-frame"),
      wrapper = frame?.parentElement;
    if (!frame || !wrapper) return;
    const size = document.querySelector("[name=exampleWidth]").value;
    const fit = size === "fit";
    const width = fit ? Math.max(1, wrapper.clientWidth) : Number(size);
    const height = fit ? previewHeights[1440] : previewHeights[width];
    const scale = Math.min(1, wrapper.clientWidth / width);
    frame.style.width = width + "px";
    frame.style.height = height + "px";
    frame.style.transform = `scale(${scale})`;
    frame.style.left =
      Math.max(0, (wrapper.clientWidth - width * scale) / 2) + "px";
    wrapper.style.height = height * scale + "px";
    const doc = frame.contentDocument;
    if (doc?.documentElement) {
      doc.documentElement.style.setProperty(
        "--top-height",
        (doc.querySelector(".top-shell")?.getBoundingClientRect().height || 0) +
          "px",
      );
      doc.documentElement.style.setProperty(
        "--bottom-height",
        (doc.querySelector(".toolbar")?.getBoundingClientRect().height || 0) +
          "px",
      );
    }
  }
  function renderExample(view) {
    visualSelection = null;
    document.querySelector("#visual-inspector").hidden = true;
    const form = document.querySelector("form[data-form=ui-settings]");
    const config = {
      ...editingUI.ui,
      copy: editingUI.draftCopy,
      layouts: editingUI.draftLayouts,
      design: editingUI.ui.design,
    };
    const rendered = renderDefaultExample(view, config);
    const frame = document.querySelector("#page-example-frame");
    frame.onload = () => {
      const doc = frame.contentDocument;
      if (view === "guestLoginSuffix")
        doc.querySelector("#unified-suffix")?.removeAttribute("hidden");
      doc.addEventListener("click", (event) => {
        if (!event.target.closest?.("summary")) event.preventDefault();
      });
      doc.addEventListener(
        "wheel",
        (event) => {
          if (event.ctrlKey || !event.deltaY) return;
          const scrolling = doc.scrollingElement;
          const atEdge =
            event.deltaY < 0
              ? scrolling.scrollTop <= 0
              : scrolling.scrollTop + scrolling.clientHeight >=
                scrolling.scrollHeight - 1;
          if (!atEdge) return;
          event.preventDefault();
          const multiplier =
            event.deltaMode === 1
              ? 16
              : event.deltaMode === 2
                ? innerHeight
                : 1;
          window.scrollBy(0, event.deltaY * multiplier);
        },
        { passive: false },
      );
      doc.addEventListener("submit", (event) => {
        event.preventDefault();
      });
      doc.addEventListener("beforeinput", (event) => {
        if (!event.target.closest?.('[contenteditable="plaintext-only"]'))
          event.preventDefault();
      });
      doc.addEventListener("input", (event) => {
        const el = event.target.closest?.(
          '[contenteditable="plaintext-only"][data-default-copy]',
        );
        if (el) updateExampleCopy(el.dataset.defaultCopy, el.textContent, el);
      });
      doc.addEventListener("focusout", (event) => {
        const el = event.target.closest?.('[contenteditable="plaintext-only"]');
        if (el) {
          el.removeAttribute("contenteditable");
          const row = el.closest("[data-layout-item]");
          if (row) row.draggable = true;
        }
      });
      doc.addEventListener("dblclick", (event) => {
        const element = event.target.closest?.("[data-default-role]");
        if (element && role() === "admin") {
          event.preventDefault();
          selectVisual(element);
          if (element.dataset.defaultCopy) editWordingInline(element);
        }
      });
      doc.addEventListener("keydown", (event) => {
        const element = event.target.closest?.("[data-default-role]");
        if (element?.isContentEditable) {
          if (event.key === "Escape") {
            event.preventDefault();
            updateExampleCopy(
              element.dataset.defaultCopy,
              element.dataset.previousWording,
              element,
            );
            element.textContent = element.dataset.previousWording;
            element.blur();
          } else if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            element.blur();
          }
          return;
        }
        if (element && ["Enter", " "].includes(event.key)) {
          event.preventDefault();
          selectVisual(element);
          if (element.dataset.defaultCopy) editWordingInline(element);
        }
      });
      doc.addEventListener("dragstart", (event) => {
        const row = event.target.closest?.("[data-layout-item]");
        if (row?.draggable) {
          dragIndex = row;
          event.dataTransfer.setData("text/plain", row.dataset.layoutItem);
        }
      });
      doc.addEventListener("dragover", (event) => {
        if (event.target.closest?.("[data-layout-item]"))
          event.preventDefault();
      });
      doc.addEventListener("drop", (event) => {
        const row = event.target.closest?.("[data-layout-item]");
        if (row && dragIndex && row.parentElement === dragIndex.parentElement) {
          event.preventDefault();
          row.before(dragIndex);
          saveExampleLayout(row);
        }
        dragIndex = null;
      });
      const top = doc.querySelector(".top-shell");
      doc.documentElement.style.setProperty(
        "--top-height",
        (top?.getBoundingClientRect().height || 0) + "px",
      );
      sizeExample();
    };
    frame.srcdoc = `<!doctype html><html lang="en" style="${escape(rendered.style)}"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body data-defaults-example><div id="app"${rendered.pageChrome ? ` data-page-chrome="${escape(rendered.pageChrome)}"` : ""}>${rendered.markup}</div></body></html>`;
    sizeExample();
  }
  function styleExample() {
    const root = exampleDocument()?.documentElement;
    if (!root) return;
    const form = document.querySelector("form[data-form=ui-settings]");
    const d = editingUI.ui.design;
    // The shared renderer applies the complete design variables; preserve the selected node.
    const rendered = renderDefaultExample(
      document.querySelector("[name=examplePage]").value,
      {
        ...editingUI.ui,
        copy: editingUI.draftCopy,
        layouts: editingUI.draftLayouts,
        design: d,
      },
    );
    root.setAttribute("style", rendered.style);
    sizeExample();
  }
  function updateExampleCopy(key, value, source) {
    editingUI.draftCopy[key] = value;
    for (const el of exampleDocument().querySelectorAll("[data-default-copy]"))
      if (el.dataset.defaultCopy === key && el !== source)
        el.textContent = value;
    const inspector = document.querySelector("[name=selectedWording]");
    if (inspector && source !== inspector) inspector.value = value;
  }
  function editWordingInline(element) {
    element.dataset.previousWording = element.textContent;
    element.setAttribute("contenteditable", "plaintext-only");
    element.draggable = false;
    element.closest("[data-layout-item]")?.setAttribute("draggable", "false");
    element.focus();
    const selection = element.ownerDocument.getSelection(),
      range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  function selectVisual(element) {
    const form = document.querySelector("form[data-form=ui-settings]");
    visualSelection = element;
    element.ownerDocument.getSelection()?.removeAllRanges();
    for (const el of exampleDocument().querySelectorAll(
      "[data-default-role]",
    )) {
      el.classList.toggle("layout-selected", el === element);
      el.draggable = el === element && el.hasAttribute("data-layout-item");
    }
    const selectedRow = element.closest("[data-layout-item]");
    if (selectedRow) selectedRow.draggable = true;
    const selectedRole = element.dataset.defaultRole;
    document.querySelector("#visual-inspector").hidden = false;
    document.querySelector("#selected-element").textContent =
      selectedRole + " · " + element.textContent.trim().slice(0, 80);
    const key = element.dataset.defaultCopy;
    document.querySelector("#selected-wording").innerHTML = key
      ? area(
          H("Selected wording"),
          "selectedWording",
          editingUI.draftCopy[key] ?? key,
        )
      : "<p>Example content represents household data; only its default formatting is editable here.</p>";
  }

  function saveExampleLayout(element) {
    const group = element.parentElement?.closest("[data-layout]");
    if (group) {
      const keys = [...group.children]
        .map((el) => el.dataset.layoutItem)
        .filter((key) => layouts[group.dataset.layout]?.includes(key));
      editingUI.draftLayouts[group.dataset.layout] = [
        ...keys,
        ...layouts[group.dataset.layout].filter((key) => !keys.includes(key)),
      ];
    }
  }

  async function chooseScope(preview = false) {
    const data = state.session.platformAdmin
      ? await api("/api/admin/households")
      : [
          {
            id: state.data.household.id,
            name: state.data.household.name,
            events: state.data.events.map((e) => ({
              id: e.id,
              title: e.title,
            })),
          },
        ];
    state.previewHouseholds = data;
    modal(
      preview ? C("Preview guest pages") : C("Choose an editing scope"),
      ui`${select(
        H("Household"),
        "previewHousehold",
        data.map((h) => [h.id, h.name]),
        data[0]?.id,
      )}<div id="preview-events"></div>${preview ? M("<p>Read-only guest preview: no RSVP, messages or guest-data changes.</p>") : ""}`,
      preview ? "admin-preview" : "choose-scope",
      preview ? C("Preview") : C("Open editor"),
    );
    updateScopeEvents();
  }
  function updateScopeEvents() {
    const h = state.previewHouseholds?.find(
      (h) => h.id === document.querySelector("[name=previewHousehold]")?.value,
    );
    const el = document.querySelector("#preview-events");
    if (el)
      el.innerHTML = select(
        H("Event (optional)"),
        "previewEvent",
        [
          ["", C("Household home")],
          ["__login__", C("Guest login page")],
          ...(h?.events || []).map((e) => [e.id, e.title]),
        ],
        "",
      );
  }
  async function cards({ show = true } = {}) {
    const admin = role() === "admin";
    const [records, shared, privateTemplates] = admin
      ? [await api("/api/admin/templates?view=gallery"), [], []]
      : await Promise.all([
          api("/api/host/cards?view=gallery"),
          api("/api/host/shared-templates?view=gallery"),
          api("/api/host/private-templates?view=gallery"),
        ]);
    const own = new Set(privateTemplates.map((template) => template.id));
    const templates = [
      ...shared.filter((template) => !own.has(template.id)),
      ...privateTemplates,
    ];
    const preview = (card) =>
      ui`<div class="card-library-preview" style="background-color:${escape(card.color)}">${card.background ? ui`<img src="${escape(card.background)}" alt="" loading="lazy" decoding="async">` : ""}${renderCard({ ...card, background: "", color: "transparent" }, {}, "/card-qr-example.svg", "library-" + card.id + "-")}</div>`;
    state.cardsPageMarkup = ui`<div class="browse-list-intro">${!admin && selectedEvent() ? button("event-template", H("Edit invitation")) : ""}<p>One editor for invitations, thank-you cards and holiday cards. Use a desktop or larger tablet for detailed layout work.</p></div><h3 class="browse-category">${admin ? C("Shared templates") : C("Saved cards")}</h3><ul class="browse-rows">${
      records
        .map((r) =>
          row({
            title: escape(r.name),
            detail: admin ? preview(r) : "",
            controls:
              button("edit-card", H("Open"), `data-id="${r.id}"`, "quiet") +
              button("remove-card", H("Remove"), `data-id="${r.id}"`, "quiet"),
          }),
        )
        .join("") ||
      ui`<li class="browse-empty">${C("Nothing saved yet.")}</li>`
    }</ul>${
      admin
        ? ""
        : ui`<h3 class="browse-category">${C("Start from a template")}</h3><ul class="browse-rows">${templates
            .map((t) =>
              row({
                title: escape(t.name),
                action: "use-card-template",
                id: t.id,
                detail: preview(t),
              }),
            )
            .join("")}</ul>`
    }`;
    state.cardPrivateTemplates = privateTemplates;
    state.cardRecords = records;
    state.cardTemplates = templates;
    if (role() === "host" && state.cardPrivateTemplates.length)
      state.cardsPageMarkup += ui`<h3 class="browse-category">${C("Private template editing")}</h3><ul class="browse-rows">${state.cardPrivateTemplates
        .map((t) =>
          row({
            title: escape(t.name),
            action: "edit-private-template",
            id: t.id,
          }),
        )
        .join("")}</ul>`;
    if (show) {
      document.querySelector("#editor").close();
      state.view = "cards-page";
      render();
    }
  }
  function cardsPage() {
    return browsePage(
      topbar({
        title: C(
          role() === "admin"
            ? "Shared card templates"
            : "Your Cards & Templates",
        ),
        back: "page-back",
        plus: [{ action: "new-card", label: "Create" }],
      }),
      state.cardsPageMarkup || "",
    );
  }
  async function cardPreview(card, source = false) {
    state.cardPreviewSource = source;
    await cardEditor(card, false, false, "card-preview");
  }
  function cardPreviewPage() {
    return ui`<section class="card-preview-page"><div id="card-preview-canvas" aria-label="${H("Card preview")}"></div>${field(H("Print quantity"), "printQuantity", 1, "number", 'min="1" max="50"')}</section>`;
  }
  function cardTopbar() {
    if (state.view === "card-preview")
      return topbar({
        title: escape(editingCard.name),
        back: "page-back",
        extra: [
          ...((state.hostOnly || state.passwordless?.universal) &&
          role() === "host" &&
          editingCard?.event
            ? [["rsvp-card-open", "RSVP cards", "invite"]]
            : []),
          ...(role() === "host" &&
          editingCard?.kind === "invitation" &&
          editingCard.event
            ? [["card-website-design", "Use website design", "palette"]]
            : []),
          ["download-card", "Download SVG", "download"],
          ["download-png", "Download PNG", "download"],
          ["print-card", "Print", "print"],
          ["share-card", "Share", "share"],
          ["email-card", "Email", "email"],
          ["card-preview-edit", "Edit", "edit"],
        ]
          .map(([action, label, symbol]) => tool(action, label, "", symbol))
          .join(""),
      });
    if (state.view === "card-editor") return topbar({ back: "page-back" });
    return "";
  }
  const cardActions = {
    Card: [
      "Design",
      "Name",
      "Type",
      "Event",
      "Recipient",
      "Dimensions",
      "Save Template",
    ],
    Background: ["Color", "Image"],
    Variables: ["Add", "Select", "Type", "QR"],
    Text: ["Text", "Font", "Color", "Style", "Size", "QR Background"],
    Position: ["Position", "Alignment", "Remove"],
  };
  const cardControl = {
    cardName: ["Card", "Name"],
    cardKind: ["Card", "Type"],
    cardEvent: ["Card", "Event"],
    cardRecipient: ["Card", "Recipient"],
    cardWidth: ["Card", "Dimensions"],
    cardHeight: ["Card", "Dimensions"],
    savePrivateTemplate: ["Card", "Save Template"],
    publishCardTemplate: ["Card", "Save Template"],
    positionedImage: ["Background", "Image"],
    whenNoRSVP: ["Variables", "Type"],
    cardBackground: ["Background", "Image"],
    removeCardBackground: ["Background", "Image"],
    cardColor: ["Background", "Color"],
    cardSelected: ["Variables", "Select"],
    field: ["Variables", "Type"],
    includeQR: ["Variables", "QR"],
    fieldText: ["Text", "Text"],
    font: ["Text", "Font"],
    color: ["Text", "Color"],
    bold: ["Text", "Style"],
    fontSize: ["Text", "Size"],
    qrTransparent: ["Text", "QR Background"],
    x: ["Position", "Position"],
    y: ["Position", "Position"],
    width: ["Position", "Position"],
    height: ["Position", "Position"],
    align: ["Position", "Alignment"],
  };
  function mountCardToolbar() {
    const host = document.querySelector("#appearance-toolbar");
    const controls = document.querySelector(".card-controls");
    if (!controls) return;
    const category = state.cardToolCategory || "Variables",
      action = state.cardToolAction || cardActions[category][0];
    const toolbarScroll = host.firstElementChild?.scrollLeft || 0;
    host.innerHTML = ui`<div class="card-editing-toolbar">${editorToolbar({
      categoryLabel: "Card categories",
      actionLabel: "Card editor commands",
      categories: Object.keys(cardActions)
        .map((c) =>
          button(
            "card-tool-category",
            C(c),
            `data-id="${c}" aria-pressed="${c === category}"`,
          ),
        )
        .join(""),
    })}</div>`;
    host.firstElementChild.scrollLeft = toolbarScroll;
    const panel = controls.closest(".card-variable-panel");
    panel.querySelector("h2").textContent = C(category);
    panel.querySelector(".card-option-actions").innerHTML = cardActions[
      category
    ]
      .map((option) =>
        button(
          "card-tool-action",
          C(option),
          `data-id="${option}" aria-pressed="${option === action}"`,
        ),
      )
      .join("");
    panel.querySelector(".card-variable-list").hidden =
      category !== "Variables" || action !== "Add";
    controls.querySelectorAll("label").forEach((label) => {
      const input = label.querySelector("input,select,textarea");
      if (input) {
        const group = cardControl[input.name];
        label.hidden = !group || group[0] !== category || group[1] !== action;
      }
    });
    controls.querySelectorAll("button").forEach((b) => {
      const a = b.dataset.action;
      b.hidden = !(
        (["card-design-switch", "card-design-remove"].includes(a) &&
          category === "Card" &&
          action === "Design") ||
        (a === "add-card-field" &&
          category === "Variables" &&
          action === "Add") ||
        (a === "remove-card-field" &&
          category === "Position" &&
          action === "Remove") ||
        (a === "add-qr-text" && category === "Variables" && action === "QR")
      );
    });
    controls
      .querySelectorAll("p,hr,legend")
      .forEach((el) => (el.hidden = true));
    controls
      .querySelectorAll(".form-grid")
      .forEach((el) => (el.style.display = "contents"));
    for (const row of controls.querySelectorAll("[data-card-index]"))
      row.hidden = Number(row.dataset.cardIndex) !== selectedCardField;
    host.closest(".top-shell").classList.add("appearance-active");
    requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
  }
  function normalizeCard(card) {
    return {
      ...newCard(card.name),
      ...card,
      background: card.background ?? card.image ?? "",
      elements: structuredClone(card.elements ?? newCard().elements),
      ...(card.rsvpCard ? { rsvpCard: normalizeCard(card.rsvpCard) } : {}),
    };
  }
  async function cardEditor(
    card = newCard(),
    source = false,
    privateTemplate = false,
    view = "card-editor",
  ) {
    previewZoom = 100;
    editingPrivate = privateTemplate;
    saveAsPrivate = false;
    shareTemplate = privateTemplate && card.shared === true;
    editingRSVP = false;
    backgroundRead = Promise.resolve();
    artworkRevision = 0;
    selectedCardField = 0;
    editingCard = invitationDraft = normalizeCard(card);
    if (role() === "host") editingCard.event ??= selectedEvent()?.id || "";
    if (source) {
      delete editingCard.id;
      delete editingCard.version;
      editingCard.sourceTemplate = card.id;
    }
    cardContext = editingCard.context || {
      household: { name: state.data.household?.name || "Your household" },
      event: selectedEvent() || { title: "An event", date: "2028-06-12" },
      recipient: {
        name: "Recipient name",
        first: C("Recipient"),
        last: "Name",
        address: "Address",
        inviteCode: "0123",
        householdName: "Invitee household",
      },
    };
    notify("");
    if (state.view !== "card-editor") state.cardReturnView = state.view;
    document.querySelector("#editor").close();
    state.view = view;
    render();
    if (view === "card-editor") {
      collectCard();
      markCardClean();
      refreshCard();
    }
  }
  const previewContext = () => ({
    ...cardContext,
    recipient: {
      name: "Invitee name",
      householdName: "Invitee household",
      first: "Invitee",
      last: "Name",
      address: "Household address",
      inviteCode: "0123",
      ...cardContext.recipient,
    },
  });
  const exampleQR = "/card-qr-example.svg";
  function cardQRPath(card) {
    if (role() !== "host") return exampleQR;
    if (!state.hostOnly) return "/api/host/qr";
    const event = card.event || invitationDraft?.event;
    return event ? "/api/host/qr?event=" + encodeURIComponent(event) : "";
  }
  function cardEditorPage() {
    const card = editingCard;
    return ui`${editorActions("Save", "card-editor-back", "card-save")}<form id="card-editor-form" data-form="card" class="card-editor-page">${formError}<p>Select a field to edit. Drag or use arrow keys to move it.</p><div class="card-workspace"><aside class="card-variable-panel" aria-label="Card editing options"><h2>${C("Variables")}</h2><div class="card-option-actions" role="toolbar" aria-label="${H("Card actions")}"></div><div class="card-variable-list">${cardFields.map((key) => ui`<button type="button" draggable="true" data-card-variable="${key}" data-action="add-card-variable" data-id="${key}">${C(cardFieldLabels[key])}</button>`).join("")}</div><div class="card-controls"><div class="row">${button("card-design-switch", H(editingRSVP ? "Edit main invitation" : invitationDraft.rsvpCard ? "Edit RSVP card" : "Add RSVP card"))}${invitationDraft.rsvpCard ? button("card-design-remove", H("Remove RSVP design")) : ""}</div>${select(
      H("Selected item"),
      "cardSelected",
      card.elements.map((e, index) => [
        String(index),
        `${index + 1}. ${String(C(cardFieldLabels[e.field]))}`,
      ]),
      String(selectedCardField),
    )}${field(H("Card name"), "cardName", card.name, "text", 'required maxlength="100"')}${select(
      H("Card type"),
      "cardKind",
      [
        ["invitation", C("Invitation")],
        ["thank-you", C("Thank-you")],
        ["holiday", C("Holiday")],
      ],
      card.kind,
    )}${role() === "host" && !editingRSVP ? `${select(H("Populate from event"), "cardEvent", options(), card.event || "")}${select(H("Recipient"), "cardRecipient", [["", C("No recipient")], ...cardOptions()], card.recipient || "")}` : ""}${field(H("Background artwork"), "cardBackground", "", "file", 'accept="image/png,image/jpeg,image/webp"')}${checkbox(C("Remove background artwork"), "removeCardBackground")}${field(H("Card background color"), "cardColor", card.color, "color")}<div class="form-grid">${field(H("Canvas width"), "cardWidth", card.width, "number", 'min="300" max="2400"')}${field(H("Canvas height"), "cardHeight", card.height, "number", 'min="300" max="2400"')}</div>${checkbox(C("Include QR code"), "includeQR", { checked: card.includeQR })}${role() === "host" && !editingRSVP ? ui`${checkbox(C("Save as a reusable private template"), "savePrivateTemplate", { checked: saveAsPrivate })}${checkbox(C("Share template with other hosts"), "publishCardTemplate", { checked: shareTemplate })}` : ""}<div id="card-fields">${card.elements
      .map(
        (e, index) =>
          ui`<fieldset data-card-index="${index}" ${index === selectedCardField ? "" : "hidden"}><legend>Field ${index + 1}</legend>${select(
            H("Dynamic field"),
            "field",
            cardFields.map((f) => [f, C(cardFieldLabels[f])]),
            e.field,
          )}${e.field === "image" ? field(H("Positioned image"), "positionedImage", "", "file", 'accept="image/png,image/jpeg,image/webp"') : ""}${!editingRSVP ? ui`${checkbox(C("Show only without the separate RSVP card"), "whenNoRSVP", { checked: e.whenNoRSVP })}` : ""}${e.field === "qr" ? ui`${checkbox(C("Transparent QR background"), "qrTransparent", { checked: e.qrTransparent })}${button("add-qr-text", H("Add text above QR"), `data-index="${index}"`, "quiet")}${role() === "admin" ? ui`<p class="small">${C("Example QR for template layout.")}</p>` : state.hostOnly && !card.event ? ui`<p class="small">${C("Choose an event to include its QR code on exported cards.")}</p>` : ""}` : ""}${area(H("Text / fallback"), "fieldText", e.field === "text" ? e.text : e.fallback)}<div class="form-grid">${["x", "y", "width", "height", "fontSize"].map((k) => field(C({ x: "Horizontal position", y: "Vertical position", width: "Box width", height: "Box height", fontSize: "Text size" }[k]), k, e[k], "number", `min="${k === "fontSize" ? 8 : 0}" max="2400" step="any"`)).join("")}${field(e.field === "qr" ? H("QR color") : H("Text color"), "color", e.field === "qr" ? e.qrColor || "#000000" : e.color, "color")}${select(
            H("Font"),
            "font",
            cardFonts.map((f) => [f, f]),
            e.font,
          )}${select(
            H("Alignment"),
            "align",
            [
              ["left", C("Left")],
              ["center", C("Center")],
              ["right", C("Right")],
            ],
            e.align,
          )}</div>${checkbox(C("Bold"), "bold", { checked: e.bold })}${button("remove-card-field", H("Remove field"), `data-index="${index}"`, "quiet")}</fieldset>`,
      )
      .join(
        "",
      )}</div>${button("add-card-field", H("Add field"))}</div></aside><section class="card-preview-panel" aria-label="Card workspace"><div class="card-preview-zoom" role="group" aria-label="Preview zoom">${button("card-zoom-out", "−", 'aria-label="Zoom out"')}${button("card-zoom-reset", "100%", 'aria-label="Reset zoom"')}${button("card-zoom-in", "+", 'aria-label="Zoom in"')}</div><div class="card-preview-area" tabindex="0" role="region" aria-label="Scrollable card preview"><div id="card-canvas" tabindex="0" aria-label="Card preview"></div></div></section></div></form>`;
  }
  function drawCardEditor() {
    render();
  }
  function chooseCardField(index) {
    selectedCardField = Math.max(
      0,
      Math.min(editingCard.elements.length - 1, index),
    );
    const select = document.querySelector("[name=cardSelected]");
    if (select) select.value = String(selectedCardField);
    for (const row of document.querySelectorAll("[data-card-index]"))
      row.hidden = Number(row.dataset.cardIndex) !== selectedCardField;
    refreshCard();
  }
  function addCardVariable(field, point) {
    if (!cardFields.includes(field)) return;
    collectCard();
    if (field === "qr") editingCard.includeQR = true;
    const element = {
      ...newCard().elements[0],
      id: crypto.randomUUID(),
      field,
      text: field === "text" ? String(C("Your text")) : "",
      fallback: "",
      x: point?.x ?? editingCard.width / 2,
      y: point?.y ?? editingCard.height / 2,
      width: Math.min(field === "qr" ? 160 : 240, editingCard.width),
      height: field === "qr" ? 160 : 70,
      fontSize: 24,
      align: ["qr", "image"].includes(field) ? "left" : "center",
      whenNoRSVP:
        !editingRSVP &&
        ["recipient.householdName", "recipient.inviteCode"].includes(field),
    };
    snapCardElement(element, editingCard);
    editingCard.elements.push(element);
    selectedCardField = editingCard.elements.length - 1;
    if (field === "image") {
      state.cardToolCategory = "Background";
      state.cardToolAction = "Image";
    }
    drawCardEditor();
  }
  function collectCard() {
    const form = document.querySelector("form[data-form=card]");
    if (!form) return;
    const fd = new FormData(form),
      previousEvent = editingCard.event || "",
      previousRecipient = editingCard.recipient || "";
    if (!editingRSVP) {
      saveAsPrivate = fd.has("savePrivateTemplate");
      shareTemplate = fd.has("publishCardTemplate");
    }
    Object.assign(editingCard, {
      name: fd.get("cardName"),
      kind: fd.get("cardKind"),
      width: Number(fd.get("cardWidth")),
      height: Number(fd.get("cardHeight")),
      color: fd.get("cardColor"),
      includeQR: fd.has("includeQR"),
      ...(editingRSVP
        ? {}
        : {
            event: fd.get("cardEvent") || "",
            recipient: fd.get("cardRecipient") || "",
          }),
    });
    if (fd.has("removeCardBackground")) editingCard.background = "";
    editingCard.elements = [
      ...document.querySelectorAll("#card-fields [data-card-index]"),
    ].map((row, index) => {
      const value = (name) => row.querySelector(`[name="${name}"]`).value;
      const existing = editingCard.elements[index];
      return {
        ...existing,
        field: value("field"),
        text: value("field") === "text" ? value("fieldText") : "",
        fallback: value("field") === "text" ? "" : value("fieldText"),
        ...Object.fromEntries(
          ["x", "y", "width", "height", "fontSize"].map((k) => [
            k,
            Number(value(k)),
          ]),
        ),
        font: value("font"),
        color: value("field") === "qr" ? existing.color : value("color"),
        align: value("align"),
        bold: row.querySelector("[name=bold]").checked,
        whenNoRSVP: !!row.querySelector("[name=whenNoRSVP]")?.checked,
        ...(value("field") === "image" ? { image: existing.image || "" } : {}),
        ...(value("field") === "qr"
          ? {
              qrColor: value("color"),
              qrTransparent: !!row.querySelector("[name=qrTransparent]")
                ?.checked,
            }
          : {}),
      };
    });
    if (role() === "host" && !editingRSVP) {
      const event = state.data.events.find((e) => e.id === editingCard.event),
        recipient = state.data.guests.find(
          (g) => g.id === editingCard.recipient,
        ),
        address = state.data.addresses.find((a) => a.id === recipient?.address);
      cardContext = {
        household: editingCard.context?.household ||
          cardContext.household || { name: state.data.household.name },
        event:
          previousEvent === editingCard.event && cardContext.event
            ? cardContext.event
            : event || {},
        recipient: recipient
          ? {
              ...(previousRecipient === editingCard.recipient &&
              cardContext.recipient
                ? cardContext.recipient
                : {
                    name: [
                      recipient.first,
                      ...(recipient.parent
                        ? []
                        : [recipient.last, recipient.suffix]),
                    ]
                      .filter(Boolean)
                      .join(" "),
                    first: recipient.first,
                    last: recipient.parent ? "" : recipient.last,
                    address: address?.lines || "",
                  }),
              householdName:
                (previousRecipient === editingCard.recipient &&
                  cardContext.recipient?.householdName) ||
                address?.label ||
                [recipient.first, recipient.last, recipient.suffix]
                  .filter(Boolean)
                  .join(" "),
              ...([
                ...editingCard.elements,
                ...(editingCard.rsvpCard?.elements || []),
              ].some((e) => e.field === "recipient.inviteCode")
                ? {
                    inviteCode:
                      (previousRecipient === editingCard.recipient &&
                        cardContext.recipient?.inviteCode) ||
                      recipient.inviteCode ||
                      "",
                  }
                : { inviteCode: undefined }),
            }
          : {},
      };
    }
  }
  const previewZoomActions = {
    "card-zoom-out": -25,
    "card-zoom-reset": 0,
    "card-zoom-in": 25,
  };
  function setPreviewZoom(zoom) {
    previewZoom = Math.max(50, Math.min(300, zoom));
    document
      .querySelector("#card-canvas")
      .style.setProperty("--preview-scale", previewZoom / 100);
    document.querySelector('[data-action="card-zoom-reset"]').textContent =
      `${previewZoom}%`;
    document.querySelector('[data-action="card-zoom-out"]').disabled =
      previewZoom === 50;
    document.querySelector('[data-action="card-zoom-in"]').disabled =
      previewZoom === 300;
  }
  function refreshCard() {
    const target = document.querySelector("#card-canvas");
    if (!target) return;
    target.innerHTML = renderCard(
      editingCard,
      previewContext(),
      cardQRPath(editingCard) || exampleQR,
    );
    const svg = target.querySelector("svg"),
      selected = editingCard.elements[selectedCardField];
    if (selected) {
      const b = cardBounds(selected);
      svg.insertAdjacentHTML(
        "beforeend",
        `<rect class="card-selection" x="${b.left}" y="${b.top}" width="${b.width}" height="${b.height}" fill="none" stroke="#b7784c" stroke-width="2" pointer-events="none"/><rect data-card-resize="${selectedCardField}" aria-label="Resize selected item" x="${b.left + b.width - 7}" y="${b.top + b.height - 7}" width="14" height="14" fill="#b7784c" style="cursor:nwse-resize"/>`,
      );
    }
    for (const [axis, value] of Object.entries(snapGuides))
      svg.insertAdjacentHTML(
        "beforeend",
        axis === "x"
          ? `<line class="card-snap-guide" x1="${value}" x2="${value}" y1="0" y2="${editingCard.height}" stroke="#b7784c" stroke-dasharray="6 4" pointer-events="none"/>`
          : `<line class="card-snap-guide" y1="${value}" y2="${value}" x1="0" x2="${editingCard.width}" stroke="#b7784c" stroke-dasharray="6 4" pointer-events="none"/>`,
      );

    const clipped = editingCard.elements.some(
      (e) =>
        !["qr", "image"].includes(e.field) &&
        cardTextLines(populateField(e, cardContext), e.width, e.fontSize)
          .length *
          e.fontSize *
          1.3 >
          e.height,
    );
    let warning = document.querySelector("#card-fit-warning");
    if (!warning) {
      warning = document.createElement("p");
      warning.id = "card-fit-warning";
      warning.className = "small muted";
      target.after(warning);
    }
    warning.textContent = clipped
      ? C(
          "Some text may be clipped. Increase the field height or reduce its size before exporting.",
        )
      : "";
  }
  async function cardSVG() {
    collectCard();
    const card = editingCard,
      context = cardContext;
    const path = cardQRPath(card);
    let qr = "";
    if (
      path &&
      card.includeQR &&
      card.elements.some((element) => element.field === "qr")
    ) {
      const response = await fetch(path, { credentials: "same-origin" });
      if (!response.ok)
        throw new Error(String(C("Could not load the QR code for export.")));
      qr = "data:image/svg+xml;base64," + btoa(await response.text());
    }
    return renderCard(card, context, qr);
  }
  function downloadBlob(blob, extension) {
    downloadCardFile(
      blob,
      editingCard.name.replace(/[^a-z0-9-]/gi, "-") + "." + extension,
    );
  }
  async function download() {
    downloadBlob(new Blob([await cardSVG()], { type: "image/svg+xml" }), "svg");
    notify(C("Card downloaded."));
  }
  async function pngCard() {
    const svg = await cardSVG();
    return cardPNG(svg, editingCard);
  }
  async function print() {
    const svg = await cardSVG(),
      quantity = Math.max(
        1,
        Math.min(
          50,
          Number(document.querySelector("[name=printQuantity]")?.value || 1),
        ),
      );
    printCardDocument(
      M(
        "<!doctype html><title>Print cards</title><style>@page{margin:10mm}.copy{break-after:page;display:grid;place-items:center;height:90vh}.copy:last-child{break-after:auto}svg{max-width:100%;max-height:100%}</style>",
      ) +
        Array.from(
          { length: quantity },
          () => ui`<div class="copy">${svg}</div>`,
        ).join(""),
    );
  }
  async function deletion(key) {
    const summary = await api(`/api/admin/hosts/${key}/deletion`);
    state.deletingHost = { key, ...summary };
    modal(
      C("Permanently delete host"),
      ui`<p><strong>${escape(summary.email)}</strong></p><p>Affected domain: ${escape(summary.domain || "No household domain")}</p>${summary.aliases?.length ? ui`<p>Aliases: ${summary.aliases.map(escape).join(", ")}</p>` : ""}<p>${escape(summary.scope)}</p><ul>${Object.entries(
        summary.counts,
      )
        .map(([k, v]) => ui`<li>${k}: ${v}</li>`)
        .join(
          "",
        )}</ul>${field(H("Type the host email to confirm"), "confirmEmail", "", "email", "required")}${field(H("Type the affected domain (leave blank if none)"), "confirmDomain")}`,
      "delete-host",
      C("Permanently delete host"),
    );
  }
  async function inlineInvitationArtwork(source) {
    if (!source || source.startsWith("data:")) return source || "";
    if (!source.startsWith("/api/display-media/"))
      throw new Error("Invitation artwork is unavailable.");
    const response = await fetch(source, { credentials: "same-origin" });
    if (!response.ok)
      throw new Error("Invitation artwork could not be loaded.");
    return fileData({ files: [await response.blob()] });
  }
  async function websiteInvitation(event) {
    const card = websiteInvitationCard(event);
    const artwork = card.elements.find(({ field }) => field === "image");
    const [background, image] = await Promise.all([
      inlineInvitationArtwork(card.background),
      inlineInvitationArtwork(artwork?.image),
    ]);
    card.background = background;
    if (artwork) artwork.image = image;
    return card;
  }
  async function eventInvitationCard(event, shared = false, website = false) {
    const templateKey = website ? "website-design" : event.template || "";
    const records = await api("/api/host/cards");
    const saved = records.findLast(
      (card) =>
        card.event === event.id &&
        card.kind === "invitation" &&
        (!shared || !card.recipient) &&
        card.sourceTemplate === templateKey,
    );
    if (saved) return { card: saved, source: false };
    if (website)
      return {
        card: {
          ...(await websiteInvitation(event)),
          sourceTemplate: templateKey,
        },
        source: false,
      };
    const template = state.templates.find(
      (entry) => entry.id === event.template,
    );
    const source = template
      ? await api(
          `/api/host/${template.privateTemplate ? "private" : "shared"}-templates/${encodeURIComponent(template.id)}`,
        )
      : newCard(event.title);
    return {
      card: {
        ...source,
        event: event.id,
        sourceTemplate: event.template || "",
      },
      source: true,
    };
  }
  return {
    uiEditor,
    cards,
    async invitation() {
      const { card, source } = await eventInvitationCard(selectedEvent());
      await cardPreview(card, source);
    },
    async editInvitation(event, website = false) {
      const { card, source } = await eventInvitationCard(event, true, website);
      await cardEditor(card, source);
    },
    cleanupPanel: () =>
      (state.data.deletions || []).length
        ? ui`<section class="panel"><h2>Account cleanup</h2><ul>${state.data.deletions.map((job) => ui`<li>${escape(job.email || job.label || "Deleted household")}: ${escape(job.phase)} ${job.error ? escape(job.error) : ""}</li>`).join("")}</ul></section>`
        : "",
    leaveCard(action) {
      if (state.view !== "card-editor") return true;
      if (
        document.querySelector("#card-editor-form")?.dataset.saving === "true"
      )
        return false;
      if (
        ![
          "home",
          "page-back",
          "logout",
          "cards",
          "admin-templates",
          "admin-hosts",
          "admin-approvals",
          "family-workspace",
          "addresses",
          "open-event",
          "card-editor-back",
        ].includes(action)
      )
        return true;
      collectCard();
      return (
        draftSignature() === cardBaseline ||
        confirm(String(C("Discard unsaved card changes?")))
      );
    },
    cardEditorPage,
    cardPreviewPage,
    cardsPage,
    cardTopbar,
    mountCardPreview() {
      document.querySelector("#card-preview-canvas").innerHTML = renderCard(
        editingCard,
        previewContext(),
        cardQRPath(editingCard) || exampleQR,
      );
    },
    mountCardEditor() {
      mountCardToolbar();
      setPreviewZoom(previewZoom);
      refreshCard();
    },
    async action(action, target) {
      if (Object.hasOwn(previewZoomActions, action)) {
        setPreviewZoom(
          action === "card-zoom-reset"
            ? 100
            : previewZoom + previewZoomActions[action],
        );
        return true;
      }
      const key = target.dataset.id;
      if (action === "card-website-design") {
        const event = state.data.events.find(
          ({ id }) => id === editingCard?.event,
        );
        if (event && role() === "host" && !state.preview)
          await this.editInvitation(event, true);
        return true;
      }
      if (action === "card-preview-edit") {
        await cardEditor(
          editingCard,
          !!state.cardPreviewSource,
          editingPrivate,
        );
        return true;
      }
      if (action === "card-design-switch" || action === "card-design-remove") {
        if (
          action === "card-design-remove" &&
          !confirm("Remove this RSVP card design?")
        )
          return true;
        collectCard();
        await backgroundRead;
        if (action === "card-design-remove") {
          delete invitationDraft.rsvpCard;
          editingRSVP = false;
        } else {
          invitationDraft.rsvpCard ??= newCard("RSVP card");
          editingRSVP = !editingRSVP;
        }
        editingCard = editingRSVP ? invitationDraft.rsvpCard : invitationDraft;
        selectedCardField = 0;
        drawCardEditor();
        return true;
      }
      if (action === "card-save") {
        document.querySelector("#card-editor-form").requestSubmit();
        return true;
      }
      if (action === "card-tool-category") {
        collectCard();
        state.cardToolCategory = key;
        state.cardToolAction = "";
        mountCardToolbar();
        return true;
      }
      if (action === "card-tool-action") {
        collectCard();
        state.cardToolAction = key;
        mountCardToolbar();
        return true;
      }
      if (action === "global-defaults") {
        await uiEditor();
        return true;
      }
      if (action === "preview-guest") {
        if (role() !== "admin" && !state.session.platformAdmin) return true;
        await chooseScope(true);
        return true;
      }
      if (action === "host-ui") {
        await uiEditor(
          state.event ? "event" : "household",
          state.event || state.data.household.id,
        );
        return true;
      }
      if (action === "exit-preview") {
        state.preview = null;
        state.event = null;
        await load();
        return true;
      }
      if (action === "cards") {
        await cards();
        return true;
      }
      if (action === "new-card") {
        await cardEditor();
        return true;
      }
      if (action === "edit-private-template") {
        await cardEditor(
          await api(
            state.cardPrivateTemplates.find((t) => t.id === key).libraryPath,
          ),
          false,
          true,
        );
        return true;
      }
      if (action === "edit-card") {
        const record = state.cardRecords.find((r) => r.id === key);
        await cardPreview(
          record.libraryPath ? await api(record.libraryPath) : record,
        );
        return true;
      }
      if (action === "use-card-template") {
        await cardPreview(
          await api(state.cardTemplates.find((r) => r.id === key).libraryPath),
          true,
        );
        return true;
      }
      if (action === "remove-card") {
        const r = state.cardRecords.find((r) => r.id === key);
        if (!confirm("Remove this saved card or template?")) return true;
        await api(
          (role() === "admin" ? "/api/admin/templates/" : "/api/host/cards/") +
            key,
          { method: "DELETE", version: r.version, data: {} },
        );
        await cards();
        return true;
      }
      if (action === "card-tools-toggle") {
        state.cardToolCategory = "Variables";
        state.cardToolAction = "Add";
        mountCardToolbar();
        return true;
      }
      if (action === "unused-card-tools-toggle") {
        state.cardToolsOpen = !state.cardToolsOpen;
        document.body.classList.toggle("card-tools-open", state.cardToolsOpen);
        document.querySelector(".card-controls").inert =
          window.innerWidth < 850 && !state.cardToolsOpen;
        for (const b of document.querySelectorAll(
          "[data-action=card-tools-toggle]",
        ))
          b.setAttribute("aria-expanded", String(state.cardToolsOpen));
        return true;
      }
      if (action === "card-editor-back") {
        state.actionEvent = null;
        if (role() === "admin" && state.cardReturnView === "management") {
          state.view = "home";
          await cards();
        } else await previousPage();
        return true;
      }
      if (action === "add-card-variable") {
        addCardVariable(key);
        return true;
      }
      if (action === "add-qr-text") {
        collectCard();
        const qr = editingCard.elements[Number(target.dataset.index)];
        if (qr?.field !== "qr") return true;
        const text = {
          ...newCard().elements[0],
          id: crypto.randomUUID(),
          field: "text",
          text: String(C("Scan to view invitations")),
          fallback: "",
          x: qr.x + qr.width / 2,
          y: Math.max(0, qr.y - 64),
          width: qr.width,
          height: 56,
          fontSize: 18,
          color: qr.qrColor || "#000000",
        };
        editingCard.elements.push(text);
        selectedCardField = editingCard.elements.length - 1;
        drawCardEditor();
        return true;
      }
      if (action === "add-card-field") {
        addCardVariable("text");
        return true;
      }
      if (action === "remove-card-field") {
        collectCard();
        editingCard.elements.splice(Number(target.dataset.index), 1);
        selectedCardField = Math.max(
          0,
          Math.min(selectedCardField, editingCard.elements.length - 1),
        );
        drawCardEditor();
        return true;
      }
      if (action === "download-png") {
        downloadBlob(await pngCard(), "png");
        return true;
      }
      if (action === "rsvp-card-open") {
        ctx.openRSVPCards(editingCard.event, editingCard);
        return true;
      }
      if (action === "download-card") {
        await download();
        return true;
      }
      if (
        action === "print-card" &&
        (state.hostOnly || state.passwordless?.universal) &&
        role() === "host" &&
        editingCard?.event
      ) {
        ctx.openRSVPCards(editingCard.event, editingCard);
        return true;
      }
      if (action === "print-card") {
        await print();
        return true;
      }
      if (action === "share-card") {
        const file = new File([await pngCard()], "card.png", {
          type: "image/png",
        });
        if (navigator.canShare?.({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: editingCard.name });
          } catch (error) {
            if (error.name !== "AbortError") throw error;
          }
        } else {
          downloadBlob(file, "png");
          notify(
            C(
              "Attach the downloaded card in your text app. No message was sent.",
            ),
          );
        }
        return true;
      }
      if (action === "email-card") {
        downloadBlob(await pngCard(), "png");
        location.href =
          "mailto:?subject=" +
          encodeURIComponent(editingCard.name) +
          "&body=" +
          encodeURIComponent("Please attach the card you downloaded.");
        notify(
          C("Attach the downloaded card in your email app. No email was sent."),
        );
        return true;
      }
      if (action === "visual-up" || action === "visual-down") {
        const row = visualSelection?.closest("[data-layout-item]");
        if (row) {
          if (action === "visual-up" && row.previousElementSibling)
            row.previousElementSibling.before(row);
          if (action === "visual-down" && row.nextElementSibling)
            row.nextElementSibling.after(row);
          saveExampleLayout(row);
        }
        return true;
      }
      if (action === "layout-up" || action === "layout-down") {
        const row = target.closest("[data-layout-item]");
        if (action === "layout-up" && row.previousElementSibling)
          row.previousElementSibling.before(row);
        if (action === "layout-down" && row.nextElementSibling)
          row.nextElementSibling.after(row);
        return true;
      }
      if (action === "delete-host") {
        await deletion(key);
        return true;
      }
      return false;
    },
    async submit(form, kind) {
      const fd = new FormData(form);
      if (kind === "ui-settings") return true; // Only the shared toolbar Save persists defaults.
      if (kind === "choose-scope") {
        await uiEditor(
          fd.get("previewEvent") ? "event" : "household",
          fd.get("previewEvent") || fd.get("previewHousehold"),
        );
        return true;
      }
      if (kind === "admin-preview") {
        state.preview = {
          endpoint: state.session.platformAdmin
            ? "/api/admin/preview"
            : "/api/host/preview",
          household: fd.get("previewHousehold"),
          event:
            fd.get("previewEvent") === "__login__"
              ? ""
              : fd.get("previewEvent"),
          mode: fd.get("previewEvent") === "__login__" ? "login" : "guest",
        };
        state.event =
          fd.get("previewEvent") === "__login__"
            ? null
            : fd.get("previewEvent") || null;
        await saved("Read-only guest preview.");
        return true;
      }
      if (kind === "card") {
        collectCard();
        const surfaces = [
          form,
          document.querySelector("#appearance-toolbar"),
        ].filter(Boolean);
        surfaces.forEach((surface) => (surface.inert = true));
        try {
          await backgroundRead;
          if (fd.has("removeCardBackground")) editingCard.background = "";
          const privateTemplate =
            saveAsPrivate || shareTemplate || editingPrivate;
          const base =
            role() === "admin"
              ? "/api/admin/templates"
              : privateTemplate
                ? "/api/host/private-templates"
                : "/api/host/cards";
          const key =
            privateTemplate && !editingPrivate ? null : invitationDraft.id;
          const storedCard = await api(base + (key ? "/" + key : ""), {
            method: key ? "PUT" : "POST",
            version: key ? invitationDraft.version : undefined,
            data: {
              ...invitationDraft,
              rsvpCard: invitationDraft.rsvpCard || null,
              ...(privateTemplate ? { shared: shareTemplate } : {}),
            },
          });
          editingCard = invitationDraft = normalizeCard(storedCard);
          editingRSVP = false;
          saveAsPrivate = false;
          markCardClean();
          cardContext = editingCard.context || cardContext;
          if (state.cardReturnView === "card-preview") {
            await cards({ show: false });
            await saved("Card saved. Source templates remain unchanged.");
            await previousPage();
            return true;
          }
          const returnTemplates =
            role() === "admin" && state.cardReturnView === "management";
          state.view = returnTemplates
            ? "home"
            : state.cardReturnView || "home";
          await saved("Card saved. Source templates remain unchanged.");
          if (returnTemplates || state.view === "cards-page") await cards();
          return true;
        } finally {
          surfaces.forEach((surface) => (surface.inert = false));
        }
      }
      if (kind === "delete-host") {
        const d = state.deletingHost;
        await api(`/api/admin/hosts/${d.key}/deletion`, {
          method: "POST",
          data: {
            confirmEmail: fd.get("confirmEmail"),
            confirmDomain: fd.get("confirmDomain"),
            householdVersion: d.householdVersion,
            confirmRevision: d.revision,
          },
        });
        await saved("Account disabled. Owned routing cleanup is queued.");
        return true;
      }
      return false;
    },
    input(event) {
      if (event.target.name === "cardSelected") {
        chooseCardField(Number(event.target.value));
        return;
      }
      if (event.target.name === "exampleWidth") sizeExample();
      if (event.target.name === "examplePage")
        renderExample(event.target.value);
      if (
        event.target.name === "selectedWording" &&
        visualSelection?.dataset.defaultCopy
      ) {
        updateExampleCopy(
          visualSelection.dataset.defaultCopy,
          event.target.value,
          event.target,
        );
      }
      if (event.target.closest("#default-design-controls")) styleExample();
      if (event.target.name === "positionedImage") {
        const draft = editingCard;
        const index = Number(
          event.target.closest("[data-card-index]").dataset.cardIndex,
        );
        const fieldID = draft.elements[index].id;
        artworkRevision++;
        const upload = fileData(event.target);
        backgroundRead = Promise.all([backgroundRead, upload]).then(
          ([, value]) => {
            const element = draft.elements.find(
              (element) => element.id === fieldID && element.field === "image",
            );
            if (!element || !value) return;
            element.image = value;
            if (draft === editingCard) refreshCard();
          },
        );
        backgroundRead.catch((error) => notify(error.message));
      }
      if (event.target.name === "cardBackground") {
        const draft = editingCard;
        artworkRevision++;
        const upload = fileData(event.target);
        backgroundRead = Promise.all([backgroundRead, upload]).then(
          ([, value]) => {
            if (draft === editingCard && value) {
              draft.background = document.querySelector(
                "[name=removeCardBackground]",
              )?.checked
                ? ""
                : value;
              refreshCard();
            }
          },
        );
        // Keep the rejection for Save while reporting it without an unhandled promise.
        backgroundRead.catch((error) => notify(error.message));
      }
      const form = event.target.form || event.target.closest("form");
      if (form?.dataset.form === "card") {
        collectCard();
        if (event.target.name === "field") drawCardEditor();
        else refreshCard();
      }
      if (event.target.matches("[data-copy-search]"))
        for (const label of document.querySelectorAll("[data-copy-key]"))
          label.hidden = !label.dataset.copyKey
            .toLowerCase()
            .includes(event.target.value.toLowerCase());
      if (event.target.name === "previewHousehold") updateScopeEvents();
    },
    bind() {
      window.addEventListener("resize", () => {
        sizeExample();
        if (state.view === "card-editor") {
          const side = document.querySelector(".card-controls");
          if (side) side.inert = false;
        }
      });
      document.addEventListener("dblclick", (event) => {
        const element = event.target.closest(
          "#page-example [data-default-role]",
        );
        if (element && role() === "admin") {
          event.preventDefault();
          selectVisual(element);
        }
      });
      document.addEventListener("click", (event) => {
        if (event.target.closest("#page-example")) event.preventDefault();
      });
      document.addEventListener("keydown", (event) => {
        const element = event.target.closest(
          "#page-example [data-default-role]",
        );
        if (
          element &&
          role() === "admin" &&
          ["Enter", " "].includes(event.key)
        ) {
          event.preventDefault();
          selectVisual(element);
        }
      });
      document.addEventListener("dragstart", (event) => {
        const row = event.target.closest("[data-layout-item]");
        if (row && row.draggable && role() === "admin") {
          dragIndex = row;
          event.dataTransfer.setData("text/plain", row.dataset.layoutItem);
        }
      });
      document.addEventListener("dragover", (event) => {
        if (event.target.closest("[data-layout-item]")) event.preventDefault();
      });
      document.addEventListener("drop", (event) => {
        const row = event.target.closest("[data-layout-item]");
        if (row && dragIndex && row.parentElement === dragIndex.parentElement) {
          event.preventDefault();
          row.before(dragIndex);
          saveExampleLayout(row);
        }
        dragIndex = null;
      });
      let dragging;
      const point = (event) => {
        const rect = document
          .querySelector("#card-canvas svg")
          .getBoundingClientRect();
        return {
          x: ((event.clientX - rect.left) * editingCard.width) / rect.width,
          y: ((event.clientY - rect.top) * editingCard.height) / rect.height,
        };
      };
      document.addEventListener("dragstart", (event) => {
        const palette = event.target.closest?.("[data-card-variable]");
        if (palette) {
          event.dataTransfer.setData(
            "application/x-events-card-variable",
            palette.dataset.cardVariable,
          );
          event.dataTransfer.effectAllowed = "copy";
        }
      });
      document.addEventListener("dragover", (event) => {
        if (event.target.closest?.("#card-canvas")) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
        }
      });
      document.addEventListener("drop", (event) => {
        if (event.target.closest?.("#card-canvas")) {
          event.preventDefault();
          const field = event.dataTransfer.getData(
            "application/x-events-card-variable",
          );
          if (cardFields.includes(field)) addCardVariable(field, point(event));
        }
      });
      document.addEventListener("pointerdown", (event) => {
        const canvas = event.target.closest?.("#card-canvas");
        if (!canvas || event.button !== 0) return;
        const p = point(event);
        const resize = event.target.closest("[data-card-resize]");
        const marked = event.target.closest("[data-card-element]");
        const index = resize
          ? Number(resize.dataset.cardResize)
          : marked
            ? Number(marked.dataset.cardElement)
            : editingCard.elements.findLastIndex((e) => {
                if (e.field === "qr" && !editingCard.includeQR) return false;
                const b = cardBounds(e);
                return (
                  p.x >= b.left &&
                  p.x <= b.left + b.width &&
                  p.y >= b.top &&
                  p.y <= b.top + b.height
                );
              });
        if (index < 0) return;
        chooseCardField(index);
        const e = editingCard.elements[index];
        dragging = {
          index,
          x: p.x,
          y: p.y,
          startX: e.x,
          startY: e.y,
          resize: !!resize,
          startWidth: e.width,
          startHeight: e.height,
          bounds: cardBounds(e),
        };
        canvas.focus();
        canvas.setPointerCapture(event.pointerId);
        event.preventDefault();
      });
      document.addEventListener("pointermove", (event) => {
        if (!dragging) return;
        const p = point(event),
          e = editingCard.elements[dragging.index];
        if (Math.abs(p.x - dragging.x) + Math.abs(p.y - dragging.y) > 4)
          dragging.moved = true;
        if (dragging.resize) {
          const min = e.field === "qr" ? 100 : 10;
          e.width = Math.max(
            min,
            Math.min(
              editingCard.width - dragging.bounds.left,
              Math.round(dragging.startWidth + p.x - dragging.x),
            ),
          );
          e.height = Math.max(
            min,
            Math.min(
              editingCard.height - dragging.bounds.top,
              Math.round(dragging.startHeight + p.y - dragging.y),
            ),
          );
          const offset = ["qr", "image"].includes(e.field)
            ? 0
            : e.align === "center"
              ? e.width / 2
              : e.align === "right"
                ? e.width
                : 0;
          e.x = dragging.bounds.left + offset;
          const row = document.querySelector(
            `[data-card-index="${dragging.index}"]`,
          );
          for (const key of ["x", "y", "width", "height"])
            row.querySelector(`[name=${key}]`).value = e[key];
          refreshCard();
          return;
        }
        e.x = Math.round(dragging.startX + p.x - dragging.x);
        e.y = Math.round(dragging.startY + p.y - dragging.y);
        const scale =
          document.querySelector("#card-canvas svg").getBoundingClientRect()
            .width / editingCard.width;
        snapGuides = snapCardElement(e, editingCard, 8 / scale);
        const row = document.querySelector(
          `[data-card-index="${dragging.index}"]`,
        );
        row.querySelector("[name=x]").value = e.x;
        row.querySelector("[name=y]").value = e.y;
        refreshCard();
      });
      const release = () => {
        if (dragging && !dragging.moved && window.innerWidth < 850) {
          state.cardToolsOpen = true;
          document.body.classList.add("card-tools-open");
          document.querySelector(".card-controls").inert = false;
        }
        dragging = null;
        snapGuides = {};
        if (state.view === "card-editor") refreshCard();
      };
      document.addEventListener("pointerup", release);
      document.addEventListener("pointercancel", release);
      document.addEventListener("keydown", (event) => {
        if (
          !event.target.matches?.("#card-canvas") ||
          !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
            event.key,
          )
        )
          return;
        const e = editingCard.elements[selectedCardField];
        if (!e) return;
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        e.x +=
          event.key === "ArrowLeft"
            ? -step
            : event.key === "ArrowRight"
              ? step
              : 0;
        e.y +=
          event.key === "ArrowUp"
            ? -step
            : event.key === "ArrowDown"
              ? step
              : 0;
        const row = document.querySelector(
          `[data-card-index="${selectedCardField}"]`,
        );
        row.querySelector("[name=x]").value = e.x;
        row.querySelector("[name=y]").value = e.y;
        refreshCard();
      });
    },
  };
}
