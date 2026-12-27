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
}) {
  let directory, editing;
  const endpoint = "/api/admin/family-relationships";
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
  function page() {
    const { entries, selected } = state.familyHistory;
    const household = selected === null ? null : entries[selected];
    if (household) {
      const { name, live, content, addresses, members, events, connections } =
        household;
      return browseInformationPage(
        escape(name),
        ui`
          <section class="panel family-history-details">
          <p class="small muted">${C(live ? "Registered host household" : "Archived household")}</p>
          <div class="event-additional-content">${renderInformation(content)}</div>
          ${addresses.length ? ui`<h4>${C("Address history")}</h4><ul>${addresses.map(({ address, movedIn }) => ui`<li>${escape(address)}${movedIn ? ui` <small>${escape(movedIn)}</small>` : ""}</li>`).join("")}</ul>` : ""}
          ${members.length ? ui`<h4>${C("Family members")}</h4><ul>${members.map(({ name, relationship }) => ui`<li>${escape(name)}${relationship ? " · " + escape(relationship) : ""}</li>`).join("")}</ul>` : ""}
          ${connections?.length ? ui`<h4>${C("Family connections")}</h4><ul>${connections.map(({ name, relationship, relative, household }) => ui`<li>${escape(name)} · ${escape(relationship)} ${C("of")} ${escape(relative)} (${escape(household)})</li>`).join("")}</ul>` : ""}
          ${events.length ? ui`<h4>${C("Past events")}</h4><ul>${events.map(({ title, date, address }) => ui`<li>${escape(title)} · ${escape(date)}${address ? " · " + escape(address) : ""}</li>`).join("")}</ul>` : ""}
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
                meta: C(
                  live ? "Registered host household" : "Archived household",
                ),
                action: "family-history-household",
                id: String(index),
                symbol: "home",
              }),
            )
            .join("")}</ul>`
        : ui`<p class="connection">${C("No households have been registered yet.")}</p>`,
      state.session.platformAdmin
        ? button("family-relationship-manage", H("Connect family members"))
        : "",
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
    modal(
      C("Connect family members"),
      ui`<p>${C("Choose two people and describe how each is related to the other. A person can have different relationships with different relatives.")}</p>
      ${select(H("First person"), "first", people, existing?.first || "", "required")}
      ${select(H("Relationship to second person"), "relation", [["", C("Choose a relationship")], ...labels], existing?.relation || "", "required")}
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
              tool(
                "family-relationship-edit",
                "Edit",
                escape(link.id),
                "edit",
              ) +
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
  }
  return {
    page,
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
      } else if (action === "family-relationship-manage") {
        directory = await api(endpoint);
        showConnections();
      } else if (action === "family-relationship-edit") {
        const link = directory?.connections.find((row) => row.id === key);
        if (link) showConnections(link);
      } else if (action === "family-relationship-remove") {
        const link = directory?.connections.find((row) => row.id === key);
        if (link && confirm(String(C("Remove this family relationship?")))) {
          directory = await api(endpoint, {
            method: "POST",
            data: { id: link.id, version: link.version, remove: true },
          });
          showConnections();
          notify(C("Relationship removed."));
        }
      } else return false;
      return true;
    },
    async submit(form) {
      if (form.dataset.form !== "family-relationship") return false;
      const data = Object.fromEntries(new FormData(form));
      if (editing)
        Object.assign(data, { id: editing.id, version: editing.version });
      await api(endpoint, { method: "POST", data });
      closeModal();
      state.familyHistory = {
        ...state.familyHistory,
        entries: await api("/api/host/family-biography-archive"),
      };
      render();
      notify(C("Relationship saved."));
      return true;
    },
  };
}
