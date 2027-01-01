import { C, H, ui } from "/ui-runtime.js";
import { browseInformationPage, row, tool } from "/browse-ui.js";
import { renderInformation } from "/event-information.js";

export function familyHistoryUI({
  state,
  api,
  escape,
  modal,
  closeModal,
  render,
  button,
  select,
  notify,
  fileData,
}) {
  let directory, editing, photo;
  const photoEndpoint = (key) =>
    "/api/host/family-member-photo?member=" + encodeURIComponent(key);
  const endpoint = () =>
    state.session.platformAdmin
      ? "/api/admin/family-relationships"
      : "/api/host/family-relationships";
  async function showHistory() {
    const session = state.session;
    const entries = await api("/api/host/family-biography-archive");
    if (state.session !== session) return;
    state.familyHistory = { entries, selected: null };
    state.view = "family-history";
    state.event = null;
    state.actionEvent = null;
    state.settingsOpen = false;
    state.adminMode = false;
    render();
    window.scrollTo(0, 0);
  }
  function historyGroup(title, entries) {
    return entries.length
      ? ui`<h2 class="browse-category">${C(title)}</h2><ul class="browse-rows">${entries.map((entry) => row(entry)).join("")}</ul>`
      : "";
  }

  function connectionRows(connections = []) {
    const people = new Map();
    for (const {
      personIndex,
      name,
      relationship,
      relative,
      household,
    } of connections) {
      const key = personIndex ?? name;
      if (!people.has(key)) people.set(key, [escape(name)]);
      people
        .get(key)
        .push(
          ui`${escape(relationship)} ${C("of")} ${escape(relative)} (${escape(household)})`,
        );
    }
    return [...people.values()].map((parts) => ({ title: parts.join(" · ") }));
  }

  function page() {
    const { entries, selected } = state.familyHistory;
    const household = selected === null ? null : entries[selected];
    if (household) {
      const { name, live, content, addresses, members, events, connections } =
        household;
      return browseInformationPage(
        escape(name),
        ui`
          <section class="family-history-details">
          <div class="browse-list-intro">
            ${live ? "" : ui`<p class="small muted">${C("Archived household")}</p>`}
            <div class="event-additional-content">${renderInformation(content)}</div>
          </div>
          ${historyGroup(
            "Address history",
            addresses.map(({ address, movedIn }) => ({
              title: escape(address),
              meta: escape(movedIn || ""),
            })),
          )}
          ${historyGroup(
            "Family members",
            members.map(({ name, relationship }) => ({
              title: escape(name),
              meta: escape(relationship || ""),
            })),
          )}
          ${historyGroup("Family connections", connectionRows(connections))}
          ${historyGroup(
            "Past events",
            events.map(({ title, date, address }) => ({
              title: escape(title),
              meta: [date, address].filter(Boolean).map(escape).join(" · "),
            })),
          )}
          </section>
      `,
      );
    }
    return browseInformationPage(
      C("Family History"),
      entries.length
        ? ui`<ul class="browse-rows">${entries
            .map(({ name, live }, index) =>
              row({
                title: escape(name),
                meta: live ? "" : C("Archived household"),
                action: "family-history-household",
                id: String(index),
                symbol: "home",
              }),
            )
            .join("")}</ul>`
        : ui`<p class="connection">${C("No households have been registered yet.")}</p>`,
    );
  }
  function showConnections(existing) {
    editing = existing;
    const people = [
      ["", C("Choose a person")],
      ...directory.people.map(({ key, name, household }) => [
        key,
        `${name} · ${household}`,
      ]),
    ];
    const labels = directory.labels.map((label) => [label, C(label)]);
    const activePeople = new Set(directory.people.map(({ key }) => key));
    modal(
      C("Connect family members"),
      ui`<p>${C("Choose a relative and describe how the two people are related. Choose No relationship to suppress a suggestion, or choose a different label to correct it.")}</p>
      <label>${C("Search for first person")}<input type="search" data-family-person-search="first" autocomplete="off"></label>
      ${select(H("First person"), "first", people, existing?.first || "", "required")}
      ${select(H("Relationship to second person"), "relation", [["", C("Choose a relationship")], ...labels], existing?.relation || "", "required")}
      <label>${C("Search for second person")}<input type="search" data-family-person-search="second" autocomplete="off"></label>
      ${select(H("Second person"), "second", people, existing?.second || "", "required")}
      ${select(H("Second person’s relationship to first · optional"), "reciprocal", [["", C("Choose automatically")], ...labels], existing?.reciprocal || "")}
      <h3>${C("Saved connections")}</h3>
      <ul class="browse-rows">${directory.connections
        .map((link) =>
          row({
            title:
              escape(link.firstName || "Unavailable family member") +
              " · " +
              escape(link.relation) +
              " · " +
              escape(link.secondName || "Unavailable family member"),
            symbol: "contacts",
            controls:
              (activePeople.has(link.first) && activePeople.has(link.second)
                ? tool(
                    "family-relationship-edit",
                    "Edit",
                    escape(link.id),
                    "edit",
                  )
                : "") +
              tool(
                "family-relationship-remove",
                "Remove relationship",
                escape(link.id),
              ),
          }),
        )
        .join("")}</ul>`,
      "family-relationship",
      C("Save relationship"),
    );
    const form = document.querySelector(
      '#editor form[data-form="family-relationship"]',
    );
    for (const input of form.querySelectorAll("[data-family-person-search]")) {
      const picker = form.elements[input.dataset.familyPersonSearch];
      const options = [...picker.options];
      const filter = () => {
        const query = input.value.trim().toLocaleLowerCase();
        const selected = picker.value;
        picker.replaceChildren(
          ...options.filter(
            (option) =>
              !option.value ||
              option.value === selected ||
              option.textContent.toLocaleLowerCase().includes(query),
          ),
        );
        picker.value = selected;
      };
      input.addEventListener("input", filter);
      picker.addEventListener("change", filter);
    }
  }
  return {
    page,
    photoOption(person, household = state.data.household?.id) {
      if (
        state.session.role !== "host" ||
        !person.id ||
        person.archived ||
        person.deceased ||
        !household
      )
        return "";
      const key = escape(
        JSON.stringify([
          household,
          person.relationshipKey ||
            person.rsvpID ||
            (person.owner ? "family-" + person.id : person.id),
        ]),
      );
      return button(
        "family-member-photo",
        H("Profile photo"),
        `data-id="${key}"`,
      );
    },
    async action(action, key) {
      if (action === "family-history-open") await showHistory();
      else if (action === "family-history-household") {
        if (
          state.view !== "family-history" ||
          !state.familyHistory?.entries[key]
        )
          return true;
        state.familyHistory = { ...state.familyHistory, selected: Number(key) };
        render();
        window.scrollTo(0, 0);
      } else if (action === "family-member-photo") {
        photo = { ...(await api(photoEndpoint(key))), key };
        modal(
          C("Profile photo") + " · " + photo.name,
          ui`${photo.source ? ui`<p><img width="128" height="128" style="object-fit: cover" src="${escape(photo.source)}" alt="${escape(photo.name)}"></p>` : ""}
          <label>${C("Upload profile photo · up to 1 MB")}<input type="file" name="photo" accept="image/png,image/jpeg,image/webp" ${photo.source ? "" : "required"}></label>
          ${photo.source ? ui`<label><input type="checkbox" name="removePhoto">${C("Remove profile photo")}</label>` : ""}`,
          "family-member-photo",
          C("Save"),
        );
      } else if (action === "family-relationship-manage") {
        directory = await api(endpoint());
        showConnections();
      } else if (action === "family-relationship-edit") {
        const link = directory?.connections.find((row) => row.id === key);
        if (link) showConnections(link);
      } else if (action === "family-relationship-remove") {
        const link = directory?.connections.find((row) => row.id === key);
        if (link && confirm(String(C("Remove this family relationship?")))) {
          directory = await api(endpoint(), {
            method: "POST",
            data: { id: link.id, version: link.version, remove: true },
          });
          closeModal();
          showConnections();
          notify(C("Relationship removed."));
        }
      } else return false;
      return true;
    },
    async submit(form) {
      if (form.dataset.form === "family-member-photo") {
        const { key, version } = photo;
        const source = form.elements.removePhoto?.checked
          ? ""
          : await fileData(form.elements.photo);
        if (source !== null)
          await api(photoEndpoint(key), {
            method: "PUT",
            version,
            data: { source },
          });
        closeModal();
        if (source !== null) notify(C("Profile photo saved."));
        return true;
      }
      if (form.dataset.form !== "family-relationship") return false;
      const data = Object.fromEntries(new FormData(form));
      if (editing)
        Object.assign(data, { id: editing.id, version: editing.version });
      await api(endpoint(), { method: "POST", data });
      closeModal();
      notify(C("Relationship saved."));
      return true;
    },
  };
}
