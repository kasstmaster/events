import { eventContainerTitle } from "./first-paint.js";
import { ui, C, H, formError, checkbox } from "./ui-runtime.js";
import {
  bindListReorder,
  browsePage,
  topbar,
  tool,
  row,
  editorActions,
} from "./browse-ui.js";
import { renderInformation, readInformation } from "./event-information.js";
import { takeInvitationFragment } from "./auth-bootstrap.js";
export function eventPagesUI({
  state,
  api,
  field,
  button,
  select,
  escape,
  render,
  load,
  fileData,
  informationEditor,
  notify,
  modal,
  closeModal,
  fullName,
}) {
  let pending = takeInvitationFragment(),
    active = null,
    editing = null,
    catalog = null,
    roleCatalog = null,
    editingRole = null,
    member = null,
    memberGrant = "",
    memberPages = [],
    eventID = "",
    draggedPage = null,
    ordering = false;
  addEventListener("gather-invitation-fragment", () => {
    pending = takeInvitationFragment();
    load();
  });
  const event = () =>
    state.data?.events?.find((e) => e.id === eventID) ||
    state.data?.events?.find((e) => e.id === state.event);
  const names = fullName;
  const invited = () => [
    ...(state.data.hostFamily || []),
    ...(state.data.guests?.filter((p) => event()?.invited.includes(p.id)) ||
      []),
  ];
  const hostPath = (section) => `/api/host/events/${eventID}/${section}`;
  const publicPaths = (page = "") =>
    `/api/public/events/${state.visitor.reference}/pages${page ? "/" + encodeURIComponent(page) : ""}`;
  const householdRequest = (person, page) =>
    api(publicPaths(page), {
      method: "POST",
      data: {
        householdGrant: state.visitor.grant,
        member: person || undefined,
      },
    });
  const lookup = () => [
    ...new Map(
      [...(state.data.guests || []), ...(state.data.hostFamily || [])].map(
        (person) => [person.id, person],
      ),
    ).values(),
  ];
  const canonicalRolePerson = (key) => {
    const aliases = roleCatalog?.aliases || {};
    return Object.hasOwn(aliases, key) ? aliases[key] : key;
  };
  const roleCandidates = () =>
    lookup().filter(({ id }) => canonicalRolePerson(id) === id);
  function matches(query) {
    return roleCandidates()
      .filter(
        (p) =>
          !editingRole.members.some(
            (key) => canonicalRolePerson(key) === p.id,
          ) && names(p).toLowerCase().includes(query),
      )
      .slice(0, 12);
  }
  document.addEventListener("input", (e) => {
    if (e.target.matches('form[data-form="event-page"] [name="audience"]')) {
      for (const options of e.target.form.querySelectorAll(
        "[data-page-audience]",
      ))
        options.hidden = options.dataset.pageAudience !== e.target.value;
    }
    const form = e.target.closest('form[data-form="event-role"]');
    if (!form || !editingRole) return;
    if (e.target.name === "roleName") editingRole.name = e.target.value;
    if (e.target.name === "roleContact") {
      const query = e.target.value.trim().toLowerCase();
      form.querySelector("[data-role-matches]").innerHTML = query
        ? matches(query)
            .map(
              (p) =>
                ui`<li>${button("event-role-assign", escape(names(p)), `data-id="${escape(p.id)}"`, "quiet")}${p.hostFamily ? ui`<small> ${C("My Family")}</small>` : p.address ? ui`<small> ${escape(state.data.addresses?.find((address) => address.id === p.address)?.label || "")}</small>` : ""}</li>`,
            )
            .join("") || ui`<li>${C("No matching contacts.")}</li>`
        : "";
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !e.target.matches('[name="roleContact"]')) return;
    e.preventDefault();
    e.target.form.querySelector('[data-action="event-role-assign"]')?.focus();
  });
  const loadPages = async () => {
    [catalog, roleCatalog] = await Promise.all([
      api(hostPath("pages")),
      api(hostPath("roles")),
    ]);
  };
  function pageAudience(page) {
    if (page.audience === "public")
      return C(
        state.hostOnly
          ? "Any invited household after verification"
          : "Everyone with the event link",
      );
    if (page.audience === "members") return C("Selected individual members");
    const names = roleCatalog.roles
      .filter((role) => page.roles.includes(role.id))
      .map((role) => role.name);
    return names.length ? escape(names.join(", ")) : C("No active roles");
  }
  async function movePage(id, destination, offset = 0) {
    if (ordering || !catalog || state.view !== "event-pages-manage") return;
    const event = eventID;
    const pages = [...catalog.pages];
    const from = pages.findIndex((page) => page.id === id);
    const to = destination
      ? pages.findIndex((page) => page.id === destination)
      : from + offset;
    if (from < 0 || to < 0 || to >= pages.length || from === to) return;
    pages.splice(to, 0, pages.splice(from, 1)[0]);
    ordering = true;
    try {
      const result = await api(hostPath("pages"), {
        method: "PUT",
        data: { pages: pages.map(({ id, version }) => ({ id, version })) },
      });
      if (eventID === event && state.view === "event-pages-manage") {
        catalog.pages = result.pages;
        const selected = state.data.events?.find(({ id }) => id === event);
        if (selected)
          selected.extraPages = result.pages.map(({ id, title, position }) => ({
            id,
            title,
            position,
          }));
        render();
        document
          .querySelector(`[data-page-sort="${CSS.escape(id)}"] .browse-open`)
          ?.focus({ preventScroll: true });
      }
    } finally {
      ordering = false;
    }
  }
  let pageDragPointer = null;
  const pageDragID = (node) =>
    node.closest("[data-page-sort]")?.dataset.pageSort;
  bindListReorder({
    start(event) {
      const id = pageDragID(event.target);
      if (!id || ordering) return;
      if (pageDragPointer !== null) {
        event.preventDefault();
        return;
      }
      return id;
    },
    target: pageDragID,
    move: (id, destination) => movePage(id, destination),
    onError: notify,
    effect: "move",
  });
  let pageDropTarget = null;
  const setPageDropTarget = (row) => {
    pageDropTarget?.removeAttribute("data-page-drop-target");
    pageDropTarget = row;
    row?.setAttribute("data-page-drop-target", "");
  };
  document.addEventListener("pointerdown", (e) => {
    const handle = e.target.closest("[data-page-sort] .browse-row-icon");
    if (!e.isPrimary || e.button !== 0 || !handle || ordering) return;
    e.preventDefault();
    pageDragPointer = e.pointerId;
    draggedPage = handle.closest("[data-page-sort]").dataset.pageSort;
    handle.setPointerCapture(e.pointerId);
  });
  const pageRowAt = (e) =>
    document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest("[data-page-sort]") || null;
  document.addEventListener("pointermove", (e) => {
    if (pageDragPointer === e.pointerId) setPageDropTarget(pageRowAt(e));
  });
  function finishPageDrag(e) {
    if (pageDragPointer !== e.pointerId) return;
    const row = e.type === "pointerup" && pageRowAt(e);
    const id = draggedPage;
    pageDragPointer = draggedPage = null;
    setPageDropTarget(null);
    if (row && id)
      movePage(id, row.dataset.pageSort).catch((error) =>
        notify(error.message),
      );
  }
  document.addEventListener("pointerup", finishPageDrag);
  document.addEventListener("pointercancel", finishPageDrag);
  document.addEventListener("lostpointercapture", finishPageDrag);
  function previousLinks() {
    const grants = catalog.grants.filter(
      (grant) => !grant.revoked && grant.expires > Date.now(),
    );
    if (!grants.length) return "";
    return ui`<details><summary>${C("Previously shared links")}</summary><ul class="browse-rows">${grants
      .map((grant) => {
        const contact = invited().find((p) => p.id === grant.guest);
        return row({
          title: contact ? escape(names(contact)) : C("Uninvited member"),
          symbol: "contacts",
          controls: tool(
            "event-page-revoke",
            "Revoke access",
            grant.id,
            "close",
          ),
        });
      })
      .join("")}</ul></details>`;
  }
  const memberButtons = (people) =>
    people
      .map((person) =>
        button(
          "event-member-pages",
          escape(names(person)),
          `data-id="${escape(person.id)}"`,
        ),
      )
      .join("");
  function showInformation(view) {
    state.view = view;
    render();
    const heading = document.querySelector(
      '[data-event-section="additional-information"] h2',
    );
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: "start" });
  }
  function pageButtonFields(link = {}) {
    return ui`<div data-page-button>${field(H("Button label"), "buttonLabel", link.label || "", "text", 'required maxlength="80"')}${field(H("Button link"), "buttonURL", link.url || "", "url", 'required maxlength="2048"')}${button("event-page-button-remove", H("Remove button"))}</div>`;
  }
  function rolesSection() {
    const assigned = new Map(lookup().map((p) => [p.id, p]));
    const orderedMembers = [
      ...new Set(editingRole?.members.map(canonicalRolePerson)),
    ].filter((key) => assigned.has(key));
    return ui`<section class="${editingRole ? "panel" : ""}"><h2 class="browse-category">${C("Event roles")}</h2><p class="browse-list-intro">Create roles for groups like your wedding party. Open a role and select people from your Address Book or My Family. Choose those roles in a page’s access settings to share it with that group.</p>${
      editingRole
        ? ui`<form data-form="event-role">${field(H("Role name"), "roleName", editingRole.name, "text", 'required maxlength="100"')}${field(H("Find a contact"), "roleContact", "", "search", 'autocomplete="off" aria-controls="event-role-matches"')}<ul id="event-role-matches" class="browse-rows" data-role-matches aria-live="polite"></ul><ul class="browse-rows">${orderedMembers
            .map((key, index) =>
              row({
                title: escape(names(assigned.get(key))),
                meta: assigned.get(key).hostFamily ? C("My Family") : "",
                symbol: "contacts",
                controls: ui`${tool("event-role-member-up", "Move member up", key, "up", index === 0 ? "disabled" : "")}${tool("event-role-member-down", "Move member down", key, "down", index === orderedMembers.length - 1 ? "disabled" : "")}${tool("event-role-unassign", "Remove assignment", key)}`,
              }),
            )
            .join(
              "",
            )}</ul>${formError}${editorActions("Save role", "event-role-cancel")}</form>`
        : ui`<ul class="browse-rows">${roleCatalog.roles.map((role) => row({ title: escape(role.name), action: "event-role-edit", id: escape(role.id), symbol: "contacts", controls: tool("event-role-remove", "Delete role", escape(role.id)) })).join("") || ui`<li class="browse-empty">${C("No roles yet.")}</li>`}</ul>`
    }</section>`;
  }
  function pageContent(page) {
    return ui`<section class="panel" data-event-section="additional-information">${eventContainerTitle(page.title, 'tabindex="-1"', true)}${page.image ? ui`<img class="event-icon" src="${escape(page.image)}" alt="">` : ""}<div class="event-additional-content" data-host-content>${renderInformation(page.content)}</div>${page.buttons?.length ? ui`<div class="row" data-event-actions>${page.buttons.map((link) => ui`<a class="button" href="${escape(link.url)}" target="_blank" rel="noopener noreferrer">${escape(link.label)}</a>`).join("")}</div>` : ""}</section>`;
  }
  const rolePreviewPath = (id) =>
    `/api/host/events/${encodeURIComponent(id)}/role-preview`;
  return {
    navigation: () => ({ active, eventID, member, memberGrant, memberPages }),
    restoreNavigation(page) {
      if (!page) return;
      ({ active, eventID, member, memberGrant, memberPages } = page);
    },
    memberButtons,
    rolePreviewInformation() {
      const page = state.eventRolePreview?.page;
      return page ? pageContent(page) : "";
    },
    async rolePreviewAction(action, target) {
      const preview = state.eventRolePreview;
      if (action === "event-role-preview-open") {
        const id = target.dataset.id;
        if (
          state.session.role !== "host" ||
          state.event !== id ||
          state.preview
        )
          return true;
        const { roles } = await api(rolePreviewPath(id));
        if (state.event !== id || state.view !== "home" || !target.isConnected)
          return true;
        modal(
          C("View as Role"),
          select(
            H("Event role"),
            "eventRole",
            [
              ["guests", C("Guests")],
              ...roles.map(({ id, name }) => [id, name]),
            ],
            "guests",
          ),
          "event-role-preview",
          C("View"),
        );
        return true;
      }
      if (!preview) return false;
      if (action === "event-role-preview-cancel") {
        state.eventRolePreview = null;
        render();
        window.scrollTo(0, preview.scroll);
        document
          .querySelector('[data-action="event-role-preview-open"]')
          ?.focus({ preventScroll: true });
      } else if (action === "event-extra-page") {
        const id = target.dataset.id;
        if (!preview.pages.some((page) => page.id === id)) return true;
        const { page } = await api(
          `/api/host/events/${preview.event}/pages/${id}`,
        );
        if (state.eventRolePreview !== preview) return true;
        preview.page = page;
        render();
        document
          .querySelector('[data-event-section="additional-information"] h2')
          ?.focus();
      } else if (["print", "close", "page-back"].includes(action)) return false;
      else notify(C("This role preview is read-only."));
      return true;
    },
    async hydrate(data, visitor) {
      if (pending) {
        visitor.privateGrant =
          new URLSearchParams(pending.slice(1)).get("private") || "";
        pending = "";
      }
      let adoptHousehold;
      const householdGrant = visitor.grant;
      if (householdGrant && data.hostOnly) {
        try {
          const request = (person) =>
            api(`/api/public/events/${visitor.reference}/pages`, {
              method: "POST",
              data: { householdGrant, member: person?.id },
            });
          const members = data.events[0].pageMembers || [];
          const person = member;
          const inMemberView =
            person &&
            ["event-member-home", "event-extra-page"].includes(state.view);
          const pages =
            inMemberView && members.some((entry) => entry.id === person.id)
              ? (await request(person)).pages
              : [];
          adoptHousehold = () => {
            if (visitor.grant !== householdGrant) return;
            data.events[0] = { ...data.events[0], pageMembers: members };
            if (inMemberView && member === person) {
              const changed =
                JSON.stringify(memberPages) !== JSON.stringify(pages);
              memberPages = pages;
              if (
                !pages.length ||
                (state.view === "event-extra-page" &&
                  !pages.some((entry) => entry.id === active?.id))
              ) {
                active = null;
                state.view = pages.length ? "event-member-home" : "home";
              }
              return changed;
            }
          };
        } catch (error) {
          if (error.status === 404)
            adoptHousehold = () => {
              if (visitor.grant !== householdGrant) return;
              visitor.grant = "";
              if (
                member &&
                ["event-member-home", "event-extra-page"].includes(state.view)
              ) {
                active = null;
                state.view = "home";
              }
            };
        }
      }
      const grant = visitor.privateGrant;
      if (data.hostOnly && !visitor.grant) return adoptHousehold;
      if (!grant) return adoptHousehold;
      try {
        const result = await api(
          `/api/public/events/${visitor.reference}/pages`,
          {
            method: "POST",
            data: {
              grant,
              ...(data.hostOnly ? { householdGrant: visitor.grant } : {}),
            },
          },
        );
        return () => {
          const changed = adoptHousehold?.();
          data.events[0] = { ...data.events[0], extraPages: result.pages };
          if (
            state.view === "event-extra-page" &&
            active &&
            !member &&
            !result.pages.some((p) => p.id === active.id)
          ) {
            active = null;
            state.view = "home";
          }
          return changed;
        };
      } catch {
        return () => {
          const changed = adoptHousehold?.();
          visitor.privateGrant = "";
          if (state.view === "event-extra-page" && !member) {
            active = null;
            state.view = "home";
          }
          notify("Private page access is unavailable or has been revoked.");
          return changed;
        };
      }
    },
    information() {
      if (eventID !== state.event) return "";
      if (state.view === "event-member-home") {
        if (!member || memberGrant !== state.visitor?.grant) return "";
        return ui`<section class="panel" data-event-section="additional-information">${eventContainerTitle(names(member), 'tabindex="-1"', true)}<ul class="browse-rows">${memberPages.map((page) => row({ title: escape(page.title), symbol: "list", action: "event-member-page", id: page.id })).join("") || ui`<li>${C("No pages are available.")}</li>`}</ul></section>`;
      }
      if (
        state.view !== "event-extra-page" ||
        !active ||
        (member && memberGrant !== state.visitor?.grant)
      )
        return "";
      return pageContent(active);
    },
    page() {
      if (state.view === "event-pages-manage" && eventID !== state.event)
        return "";
      return browsePage(
        topbar({
          title: C("Event Pages & Roles"),
          back: "page-back",
          createMenu: true,
          plus:
            editing || editingRole
              ? []
              : [
                  {
                    action: "event-page-new",
                    label: "Create Event Page",
                    description: "Add a page and choose who can see it.",
                  },
                  {
                    action: "event-role-new",
                    label: "Create Event Role",
                    description:
                      "Create a role and assign it to guests. Great for wedding parties.",
                  },
                ],
        }),
        ui`${
          editingRole
            ? ""
            : ui`<section class="${editing ? "panel" : ""}"><h2 class="browse-category">${C("Event pages")}</h2><p class="browse-list-intro">Add pages for details like directions, dress code, or a weekend schedule. Use Create to add a page, then choose who can open it from the event.</p>${
                editing
                  ? ui`<form data-form="event-page"><fieldset><legend>Page buttons</legend>${button("event-page-button-add", H("Add button"), (editing.buttons || []).length >= 10 ? "disabled" : "")}<div class="event-page-button-fields" data-event-page-buttons>${(editing.buttons || []).map(pageButtonFields).join("")}</div></fieldset>${field(H("Page title"), "title", editing.title || "", "text", 'required maxlength="160"')}${select(
                      H("Who can open this page?"),
                      "audience",
                      [
                        [
                          "public",
                          C(
                            state.hostOnly
                              ? "Any invited household after verification"
                              : "Everyone with the event link",
                          ),
                        ],
                        ["roles", C("Assigned event roles")],
                        ["members", C("Selected individual members")],
                      ],
                      editing.audience || "public",
                    )}${field(H("Page image"), "pageImage", "", "file", 'accept="image/png,image/jpeg,image/webp"')}${editing.image ? ui`${checkbox(C("Remove page image"), "removeImage")}` : ""}<fieldset data-page-audience="roles" ${editing.audience === "roles" ? "" : "hidden"}><legend>Allowed roles</legend>${roleCatalog.roles.map((role) => ui`${checkbox(escape(role.name), "roles", { value: role.id, checked: (editing.roles || []).includes(role.id) })}`).join("")}</fieldset><fieldset data-page-audience="members" ${editing.audience === "members" ? "" : "hidden"}><legend>Individual members</legend>${invited()
                      .map(
                        (p) =>
                          ui`${checkbox(escape(names(p)), "members", { value: p.id, checked: (editing.members || []).includes(p.id) })}`,
                      )
                      .join(
                        "",
                      )}</fieldset>${informationEditor(editing.content || [])}${formError}${editorActions("Save page", "event-page-cancel")}${editing.id ? button("event-page-archive", H("Archive page"), "", "danger") : ""}</form>`
                  : ui`<ul class="browse-rows">${catalog.pages.map((p, index) => row({ title: escape(p.title), meta: pageAudience(p), action: "event-page-edit", id: p.id, symbol: "pages", attributes: ui`data-page-sort="${escape(p.id)}" draggable="true"`, controls: ui`${tool("event-page-up", "Move page up", p.id, "up", index === 0 ? "disabled" : "")}${tool("event-page-down", "Move page down", p.id, "down", index === catalog.pages.length - 1 ? "disabled" : "")}${tool("event-page-archive", "Remove page", p.id)}` })).join("") || ui`<li class="browse-empty">${C("No event pages yet.")}</li>`}</ul>${previousLinks()}`
              }</section>`
        }${editing ? "" : rolesSection()}`,
      );
    },
    async action(action, target) {
      if (
        action === "event-page-button-add" ||
        action === "event-page-button-remove"
      ) {
        const form = document.querySelector('form[data-form="event-page"]');
        if (!form) return true;
        const fields = form.querySelector("[data-event-page-buttons]");
        if (action === "event-page-button-remove") {
          target.closest("[data-page-button]")?.remove();
        } else if (fields.childElementCount < 10) {
          fields.insertAdjacentHTML("beforeend", pageButtonFields());
          fields.lastElementChild.querySelector("input").focus();
        }
        const add = form.querySelector('[data-action="event-page-button-add"]');
        if (add) add.disabled = fields.childElementCount >= 10;
        if (action === "event-page-button-remove") add?.focus();
        return true;
      }
      if (action === "event-member-pages") {
        const person = state.data.events[0].pageMembers?.find(
          (p) => p.id === target.dataset.id,
        );
        if (!person || !state.visitor?.grant) throw Error("Page unavailable.");
        const grant = state.visitor.grant;
        const result = await householdRequest(person.id);
        if (state.visitor.grant !== grant) return true;
        eventID = state.event;
        memberGrant = grant;
        member = person;
        memberPages = result.pages;
        showInformation("event-member-home");
        return true;
      }
      if (action === "event-member-page") {
        if (!member || memberGrant !== state.visitor?.grant)
          throw Error("Page unavailable.");
        const grant = memberGrant;
        const result = await householdRequest(member.id, target.dataset.id);
        if (state.visitor.grant !== grant) return true;
        active = result.page;
        showInformation("event-extra-page");
        return true;
      }
      if (action === "event-role-new" || action === "event-role-edit") {
        if (editing) return true;
        editingRole =
          action === "event-role-edit"
            ? structuredClone(
                roleCatalog.roles.find((role) => role.id === target.dataset.id),
              )
            : { name: "", members: [] };
        render();
        return true;
      }
      if (action === "event-role-assign" || action === "event-role-unassign") {
        const key = target.dataset.id;
        if (
          action === "event-role-assign" &&
          !editingRole.members.some((id) => canonicalRolePerson(id) === key) &&
          roleCandidates().some((contact) => contact.id === key)
        )
          editingRole.members.push(key);
        else if (action === "event-role-unassign")
          editingRole.members = editingRole.members.filter(
            (id) => canonicalRolePerson(id) !== key,
          );
        render();
        document.querySelector('[name="roleContact"]')?.focus();
        return true;
      }
      if (
        action === "event-role-member-up" ||
        action === "event-role-member-down"
      ) {
        const key = target.dataset.id;
        const assigned = new Set(lookup().map(({ id }) => id));
        const members = editingRole.members.map((id) => ({
          id,
          person: canonicalRolePerson(id),
        }));
        const visible = [
          ...new Set(members.map(({ person }) => person)),
        ].filter((person) => assigned.has(person));
        const index = visible.indexOf(key);
        const neighbor =
          visible[index + (action === "event-role-member-up" ? -1 : 1)];
        if (index < 0 || !neighbor) return true;
        const otherIndex = visible.indexOf(neighbor);
        [visible[index], visible[otherIndex]] = [
          visible[otherIndex],
          visible[index],
        ];
        const ordered = visible
          .flatMap((person) =>
            members.filter((member) => member.person === person),
          )
          .values();
        editingRole.members = members.map((member) =>
          assigned.has(member.person) ? ordered.next().value.id : member.id,
        );
        render();
        const controls = document.querySelectorAll(
          `[data-id="${CSS.escape(key)}"][data-action^="event-role-member-"]:not(:disabled)`,
        );
        (
          [...controls].find((control) => control.dataset.action === action) ||
          controls[0]
        )?.focus();
        return true;
      }
      if (action === "event-role-cancel") {
        editingRole = null;
        render();
        return true;
      }
      if (action === "event-role-remove") {
        if (
          !confirm(
            "Delete this role? Its assignments will stop granting access to event pages.",
          )
        )
          return true;
        roleCatalog = await api(hostPath("roles"), {
          method: "POST",
          data: {
            id: target.dataset.id,
            version: roleCatalog.version,
            remove: true,
          },
        });
        render();
        return true;
      }
      if (action === "event-extra-page") {
        member = null;
        eventID = state.event;
        const e = event();
        if (state.session.role === "host") {
          active = (
            await api(`/api/host/events/${e.id}/pages/${target.dataset.id}`)
          ).page;
        } else {
          active = (
            await api(
              `/api/public/events/${state.visitor.reference}/pages/${target.dataset.id}`,
              {
                method: "POST",
                data: {
                  grant: state.visitor.privateGrant || undefined,
                  ...(state.hostOnly
                    ? { householdGrant: state.visitor.grant }
                    : {}),
                },
              },
            )
          ).page;
        }
        if (!active) throw Error("Page unavailable.");
        showInformation("event-extra-page");
        return true;
      }
      if (action === "event-pages-manage") {
        eventID = state.event;
        await loadPages();
        editing = null;
        editingRole = null;
        state.view = "event-pages-manage";
        render();
        return true;
      }
      if (action === "event-page-up" || action === "event-page-down") {
        await movePage(
          target.dataset.id,
          null,
          action === "event-page-up" ? -1 : 1,
        );
        return true;
      }
      if (action === "event-page-new") {
        editing = {};
        render();
        return true;
      }
      if (action === "event-page-edit") {
        if (editingRole) return true;
        editing = catalog.pages.find((p) => p.id === target.dataset.id);
        render();
        return true;
      }
      if (action === "event-page-cancel") {
        editing = null;
        render();
        return true;
      }
      if (action === "event-page-archive") {
        if (
          !confirm(
            "Archive this page? Its saved history will be retained and guest access will close.",
          )
        )
          return true;
        const page =
          editing || catalog.pages.find((p) => p.id === target.dataset.id);
        await api(hostPath("pages/" + page.id), {
          method: "DELETE",
          version: page.version,
          data: { confirm: true },
        });
        editing = null;
        catalog = await api(`/api/host/events/${eventID}/pages`);
        render();
        return true;
      }
      if (action === "event-page-revoke") {
        if (!confirm("Revoke this person's previously shared link?"))
          return true;
        const grant = catalog.grants.find(
          (entry) => entry.id === target.dataset.id,
        );
        await api(hostPath("page-grants"), {
          method: "POST",
          data: { revoke: grant.id, version: grant.version, confirm: true },
        });
        catalog = await api(hostPath("pages"));
        render();
        return true;
      }
      return false;
    },
    async submit(form) {
      if (form.dataset.form === "event-role-preview") {
        const event = state.event;
        const selected = form.elements.eventRole.value;
        const result = await api(
          rolePreviewPath(event) + "?role=" + encodeURIComponent(selected),
        );
        if (!form.isConnected || state.event !== event || state.view !== "home")
          return true;
        state.eventRolePreview = { event, ...result, scroll: window.scrollY };
        closeModal();
        render();
        window.scrollTo(0, 0);
        document
          .querySelector('[data-action="event-role-preview-cancel"]')
          ?.focus({ preventScroll: true });
        return true;
      }
      const kind = form.dataset.form,
        values = Object.fromEntries(new FormData(form));
      if (kind === "event-page") {
        await api(
          `/api/host/events/${eventID}/pages` +
            (editing.id ? "/" + editing.id : ""),
          {
            method: editing.id ? "PUT" : "POST",
            version: editing.version,
            data: {
              title: values.title,
              buttons: [...form.querySelectorAll("[data-page-button]")].map(
                (fields) => ({
                  label: fields.querySelector('[name="buttonLabel"]').value,
                  url: fields.querySelector('[name="buttonURL"]').value,
                }),
              ),
              audience: values.audience,
              roles: new FormData(form).getAll("roles"),
              members: new FormData(form).getAll("members"),
              content: readInformation(
                form.querySelector("[data-information-input]"),
              ),
              image: values.removeImage
                ? ""
                : (await fileData(form.elements.pageImage)) ||
                  editing.image ||
                  "",
            },
          },
        );
        editing = null;
        catalog = await api(`/api/host/events/${eventID}/pages`);
        render();
        return true;
      }
      if (kind === "event-role") {
        roleCatalog = await api(hostPath("roles"), {
          method: "POST",
          data: {
            id: editingRole.id,
            name: values.roleName,
            members: editingRole.members,
            version: roleCatalog.version,
          },
        });
        editingRole = null;
        render();
        return true;
      }
      return false;
    },
  };
}
