import { formatContactPhone } from "./address-system.js";
import { ui, C, H } from "./ui-runtime.js";
import { icon, removalSymbol } from "./icons.js";
export const sections = [
  ["lists", "Lists", "list"],
  ["tasks", "Tasks", "task"],
  ["records", "Records", "folder"],
  ["chores", "Chores", "task"],
];
export const sectionFor = (type) =>
  ({ list: "lists", task: "tasks", record: "records", chore: "chores" })[type];
export function toolContents(label, symbol) {
  return ui`${icon(symbol)}<span>${C(label)}</span>`;
}
export function tool(
  action,
  label,
  key = "",
  symbol = action,
  extra = "",
  className = "",
) {
  symbol = removalSymbol(action) || symbol;
  return ui`<button type="button" class="nav-control${className}" data-icon="${symbol}" ${action ? ui`data-action="${action}" data-id="${key}"` : ""} aria-label="${H(label)}" ${extra}>${toolContents(label, symbol)}</button>`;
}
export function toolLink(label, symbol, href, extra = "") {
  return ui`<a class="nav-control" data-icon="${symbol}" href="${href}" aria-label="${H(label)}" ${extra}>${toolContents(label, symbol)}</a>`;
}
function menuItems(items) {
  return ui`${items.map((i) => ui`<button type="button" role="${i.checked === undefined ? "menuitem" : "menuitemradio"}" ${i.checked === undefined ? "" : `aria-checked="${i.checked}"`} data-action="${i.action}" ${removalSymbol(i.action) ? 'data-action-icon="trash"' : ""} data-id="${i.id || ""}" ${i.disabled ? "disabled" : ""} ${i.description ? ui`aria-label="${H(i.label)}"` : ""}>${removalSymbol(i.action) ? toolContents(i.label, removalSymbol(i.action)) : C(i.label)}${i.description ? ui`<small>${C(i.description)}</small>` : ""}</button>`).join("")}`;
}
export function menu(label, symbol, items, visibleLabel = "") {
  return ui`<details class="browse-menu${visibleLabel ? " toolbar-create" : ""}"><summary${visibleLabel ? ' class="nav-control labeled-tool"' : ""} aria-label="${H(label)}">${visibleLabel ? toolContents(visibleLabel, symbol) : icon(symbol)}</summary><div role="menu" aria-label="${H(label)} menu">${menuItems(items)}</div></details>`;
}
export function sorting(prefix, mode = "manual") {
  return [
    {
      action: prefix + "sort-alpha",
      label: "Sort alphabetically",
      checked: mode === "alpha",
    },
    {
      action: prefix + "sort-manual",
      label: "Manual ordering",
      checked: mode !== "alpha",
    },
  ];
}
export function sexField(
  select,
  name,
  value = "",
  { label = "Sex", required = false } = {},
) {
  return select(
    H(label),
    name,
    [
      ["", C("Choose sex")],
      ["male", C("Male")],
      ["female", C("Female")],
    ],
    value,
    required ? "required" : "",
  );
}
export function contactIdentityFields(
  field,
  person,
  { prefix = "", requireLast = false } = {},
) {
  const name = (key) =>
    prefix ? prefix + key[0].toUpperCase() + key.slice(1) : key;
  const hidden = person.parent ? "hidden" : "";
  return ui`<div class="form-grid">${field(H("First name"), name("first"), person.first || "", "text", 'required maxlength="80"')}<span data-guest-surname data-personal-last ${hidden}>${field(H("Last name"), name("last"), person.last || "", "text", `${requireLast && !person.parent ? "required" : ""} maxlength="80"`)}</span></div>${field(H("Suffix (optional)"), name("suffix"), person.suffix || "", "text", 'maxlength="30"')}<span data-personal-phone ${prefix ? hidden : ""}>${field(H("Phone number (international)"), name("phone"), formatContactPhone(person.phone), "tel", 'placeholder="(555) 123-4567" maxlength="30" data-contact-phone')}</span>`;
}
export function temporaryActions(
  actions,
  { className = "", disabled = false, status = "" } = {},
) {
  return ui`<div class="editor-actions no-print${className ? " " + className : ""}">${status}${actions.map(({ label, command, action }) => ui`<button type="${action ? "button" : "submit"}" data-editor-command="${command}" ${action ? `data-action="${action}"` : ""} ${disabled ? "disabled" : ""}>${C(label)}</button>`).join("")}</div>`;
}
export function editorActions(
  save = "Save",
  cancel = "close",
  saveAction,
  disabled = false,
) {
  return temporaryActions(
    [
      { label: "Cancel", command: "cancel", action: cancel },
      { label: save, command: "save", action: saveAction },
    ],
    { disabled },
  );
}
export function topbar({
  title,
  titleControl = "",
  subtitle = "",
  back,
  search,
  labeledSearch = false,
  plus = [],
  labeledCreate = false,
  createMenu = false,
  sort = [],
  extra = "",
}) {
  const create =
    plus.find((item) => item.action !== "family-new-folder") || plus[0];
  return ui`<div class="app-topbar no-print">${back ? tool("page-back", "Back", "", "back") : ""}<div class="browse-heading">${titleControl || (title ? ui`<h1>${title}</h1>` : "")}${subtitle ? ui`<p>${subtitle}</p>` : ""}</div><div class="browse-top-actions">${search ? tool(search, "Search", "", "search", "", labeledSearch ? " labeled-tool" : "") : ""}${create && createMenu ? menu("Create", "plus", plus, "Create") : create ? tool(create.action, "Create", create.id || "", "plus", "", labeledCreate ? " labeled-tool" : "") : ""}${sort.length ? menu("Sorting and options", "more", sort) : ""}${extra}</div></div>`;
}
export function bottom(
  items,
  label = "Main navigation",
  summary = "",
  className = "",
  balanced = false,
) {
  const render = (item) =>
    item.markup ??
    tool(
      item.action,
      item.label,
      item.id || "",
      item.icon || item.action,
      item.current ? 'aria-current="page"' : "",
    );
  if (!balanced)
    return ui`<nav class="toolbar no-print ${className}" aria-label="${H(label)}">${summary}${items.map(render).join("")}</nav>`;
  const home = items.find(({ action }) => action === "home");
  const others = items.filter((item) => item !== home);
  const middle = Math.floor(others.length / 2);
  const ordered = home
    ? [...others.slice(0, middle), home, ...others.slice(middle)]
    : others;
  const spacer =
    home && others.length % 2
      ? '<span class="event-toolbar-spacer" aria-hidden="true"></span>'
      : "";
  return ui`<nav class="toolbar no-print ${className}" aria-label="${H(label)}">${summary}<div class="event-toolbar-row">${spacer}${ordered.map(render).join("")}</div></nav>`;
}
export function browsePage(
  header,
  content,
  { before = "", contentClass = "" } = {},
) {
  return ui`<div class="browse-shell">${header}${before}<div class="browse-content${contentClass ? " " + contentClass : ""}">${content}</div></div>`;
}

export function browseInformationPage(title, content, extra = "") {
  return browsePage(topbar({ title, back: "page-back", extra }), content);
}

export function row({
  title,
  titleAside = "",
  meta = "",
  symbol = "list",
  action,
  id = "",
  controls = "",
  attributes = "",
  disabled = false,
  buttonClass = "",
  popup,
  disclosure = "",
  detail = "",
}) {
  const name = disclosure
    ? browseDisclosure(title, disclosure, meta)
    : action || popup
      ? ui`<button type="button" class="browse-open ${buttonClass}" ${popup ? ui`popovertarget="${popup.id}"` : ui`data-action="${action}" data-id="${id}"`} ${disabled ? "disabled" : ""}>${title}</button>`
      : ui`<strong>${title}</strong>`;
  return ui`<li class="browse-row" ${attributes}><span class="browse-row-icon">${icon(symbol)}</span><div class="browse-row-content">${titleAside ? ui`<div class="browse-row-heading">${name}${titleAside}</div>` : name}${popup ? ui`<div class="browse-menu settings-popup"><div id="${popup.id}" popover role="menu" aria-label="${title} menu">${menuItems(popup.items)}</div></div>` : ""}${meta && !disclosure ? ui`<p>${meta}</p>` : ""}${detail}</div><div class="browse-row-actions">${controls}</div></li>`;
}
export function browseDisclosure(title, actions, meta = "", summaryClass = "") {
  return ui`<details class="browse-disclosure"><summary class="${summaryClass}">${title}</summary>${meta ? ui`<p>${meta}</p>` : ""}<div class="browse-row-actions">${actions}</div></details>`;
}

export function searchBox(prefix, value, escape, label = "Search") {
  return ui`<label class="browse-search">${C(label)}<input type="search" name="${prefix}Search" data-browse-search="${prefix}" value="${escape(value)}" autocomplete="off"></label>`;
}
export function ordered(rows, mode, label = (r) => r.title) {
  return [...rows].sort(
    mode === "alpha"
      ? (a, b) => label(a).localeCompare(label(b))
      : (a, b) =>
          (a.position || 0) - (b.position || 0) || a.id.localeCompare(b.id),
  );
}
export function folderInSection(folder, section, records, seen = new Set()) {
  if (folder.section === section || folder.section === "shared") return true;
  if (seen.has(folder.id)) return false;
  seen.add(folder.id);
  const children = records.filter((r) => r.folder === folder.id);
  return !children.length
    ? !folder.section && section === "lists"
    : children.some((r) =>
        r.type === "folder"
          ? folderInSection(r, section, records, new Set(seen))
          : sectionFor(r.type) === section,
      );
}

export function bindBrowseMenus() {
  if (document.gatherBrowseMenusBound) return;
  document.gatherBrowseMenusBound = true;
  document.addEventListener(
    "toggle",
    (event) => {
      const details = event.target;
      if (!details.matches?.(".browse-menu") || !details.open) return;
      for (const other of document.querySelectorAll(".browse-menu[open]"))
        if (other !== details) other.open = false;
      const panel = details.querySelector("[role=menu]");
      if (panel.querySelector('[data-action="event-role-new"]')) return;
      const summary = details.querySelector("summary"),
        rect = summary.getBoundingClientRect();
      const topbar = details
          .closest(".browse-shell")
          ?.querySelector(".app-topbar"),
        minTop = topbar
          ? Math.max(8, topbar.getBoundingClientRect().bottom + 4)
          : 8;
      const footer = document.querySelector(".toolbar"),
        bottom = footer ? footer.getBoundingClientRect().top : innerHeight;
      panel.style.position = "fixed";
      panel.style.width = Math.min(260, innerWidth - 24) + "px";
      panel.style.maxHeight = Math.max(100, bottom - minTop - 12) + "px";
      panel.style.overflowY = "auto";
      const height = panel.getBoundingClientRect().height;
      panel.style.top =
        Math.max(minTop, Math.min(rect.bottom, bottom - height - 8)) + "px";
      panel.style.left =
        Math.max(
          12,
          Math.min(
            rect.right - panel.getBoundingClientRect().width,
            innerWidth - panel.getBoundingClientRect().width - 12,
          ),
        ) + "px";
    },
    true,
  );
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".browse-menu"))
      for (const menu of document.querySelectorAll(".browse-menu[open]"))
        menu.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const menu = event.target.closest?.(".browse-menu[open]");
    if (!menu) return;
    menu.open = false;
    menu.querySelector("summary").focus();
  });
}

// Shared three-level editor chrome used by appearance and document editors.
export function editorToolbar({
  categories,
  actions = "",
  controls = "",
  categoryLabel = "Editor categories",
  categoryRole = "toolbar",
  actionLabel = "Editor actions",
  controlLabel = "Editor controls",
  contentActions = "",
}) {
  return ui`<div class="appearance-categories" role="${categoryRole}" aria-label="${H(categoryLabel)}">${categories}</div>${contentActions}${actions ? ui`<div class="appearance-actions" role="toolbar" aria-label="${H(actionLabel)}">${actions}</div>` : ""}${controls ? ui`<div class="appearance-controls" role="group" aria-label="${H(controlLabel)}">${controls}</div>` : ""}`;
}

export function addressBookDescription(canInvite = false, independent = false) {
  if (independent)
    return ui`<p class="small" data-address-book-description>${canInvite ? C("Select contacts to invite or uninvite them from your events.") : C("Your Address Book contains contacts maintained only for this household. Other hosts have separate Address Books.")}</p>`;
  return ui`<p class="small" data-address-book-description>${C("Your Address Book contains contacts and household information shared with you.")} ${canInvite ? C("Select contacts to invite or uninvite them from your events.") : C("Shared information updates according to each household’s sharing choices.")}</p>`;
}
export function addressBookHome(
  button,
  action,
  canInvite = false,
  independent = false,
) {
  return ui`<section class="panel" data-home-card="contacts" aria-label="${H("Address Book")}">${addressBookDescription(canInvite, independent)}${button(action, H("Address Book"))}</section>`;
}

export function bindListReorder({ start, target, move, onError, effect }) {
  let dragged = null;
  document.addEventListener("dragstart", (event) => {
    const id = start(event);
    if (!id) return;
    dragged = id;
    event.dataTransfer.setData("text/plain", id);
    if (effect) event.dataTransfer.effectAllowed = effect;
  });
  document.addEventListener("dragover", (event) => {
    if (dragged && target(event.target)) event.preventDefault();
  });
  document.addEventListener("drop", async (event) => {
    const destination = target(event.target);
    if (!destination || !dragged) return;
    event.preventDefault();
    const id = dragged;
    dragged = null;
    try {
      await move(id, destination);
    } catch (error) {
      onError(error.message);
    }
  });
  document.addEventListener("dragend", () => {
    dragged = null;
  });
}
