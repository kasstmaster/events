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
  const directGroups = [
    ["Parents", ["child", "stepChild"]],
    ["Spouse or partner", ["spouse", "partner"]],
    ["Children", ["parent", "stepParent"]],
  ];
  const isDirect = (link) =>
    directGroups.some(([, types]) => types.includes(link.relationshipType));
  function relativesOf(personID) {
    return state.familyHistory.entries.flatMap(({ connections }) =>
      (connections || []).filter((link) => link.personID === personID),
    );
  }
  function directRelatives(personID) {
    return relativesOf(personID).filter(isDirect);
  }
  function extendedRelatives(personID) {
    const relatives = relativesOf(personID).filter((link) => !isDirect(link));
    return relatives.length
      ? ui`<details class="browse-list-intro"><summary>${C("Extended family")}</summary><ul class="browse-rows">${relatives
          .map(
            ({ relationship, relativeID, relativeName }) =>
              ui`<li class="browse-list-intro">${escape(relationship)} ${C("of")} ${personLink(relativeID, relativeName)}</li>`,
          )
          .join("")}</ul></details>`
      : "";
  }
  function personLink(id, name) {
    return ui`<a href="#family-person-${id}" data-action="family-history-person" data-id="${id}">${escape(name)}</a>`;
  }
  function treeBranches(path) {
    const links = directRelatives(path.at(-1));
    return directGroups
      .map(([group, types]) => {
        const branches = links.filter((link) =>
          types.includes(link.relationshipType),
        );
        return branches.length
          ? ui`<h3>${C(group)}</h3><ul class="browse-rows">${branches
              .map(({ relativeID, relativeName }) => {
                const name = personLink(relativeID, relativeName);
                return ui`<li class="browse-list-intro">${
                  path.includes(relativeID)
                    ? name
                    : ui`<details data-family-tree-path="${escape(JSON.stringify([...path, relativeID]))}"><summary>${escape(relativeName)}</summary>${name}<div data-family-tree-branches></div></details>`
                }</li>`;
              })
              .join("")}</ul>`
          : "";
      })
      .join("");
  }
  document.addEventListener(
    "toggle",
    (event) => {
      const branch = event.target;
      if (branch.matches?.("details[data-family-history-member][open]")) {
        const content = branch.querySelector("[data-family-member-details]");
        if (content.dataset.loaded) return;
        const personID = Number(branch.dataset.familyHistoryMember);
        content.dataset.loaded = "true";
        content.innerHTML = ui`${personSummary(personID, branch.querySelector("summary").textContent)}
          <details data-family-tree-path="${escape(JSON.stringify([personID]))}">
            <summary>${C("View family tree")}</summary>
            <div data-family-tree-branches></div>
            ${extendedRelatives(personID)}
          </details>`;
      } else if (branch.matches?.("details[data-family-tree-path][open]")) {
        const content = branch.querySelector("[data-family-tree-branches]");
        if (content.dataset.loaded) return;
        content.dataset.loaded = "true";
        content.innerHTML =
          treeBranches(JSON.parse(branch.dataset.familyTreePath)) ||
          ui`<p>${C("No direct family connections recorded.")}</p>`;
      }
    },
    true,
  );

  function personSummary(id, name) {
    const direct = directRelatives(id);
    const relatives = [...directGroups]
      .reverse()
      .flatMap(([, types]) =>
        direct.filter(({ relationshipType }) =>
          types.includes(relationshipType),
        ),
      );
    return relatives.length
      ? ui`<p><strong>${escape(name)}</strong> · ${relatives
          .map(
            ({ relationship, relativeID, relativeName }) =>
              ui`${escape(relationship)} ${C("of")} ${personLink(relativeID, relativeName)}`,
          )
          .join(" · ")}</p>`
      : ui`<p>${C("No direct family connections recorded.")}</p>`;
  }

  function householdDetails({ members, content, live }, showBiography = false) {
    return ui`${live ? "" : ui`<p class="small muted">${C("Archived household")}</p>`}
      <h3 class="browse-category">${C("Family members")}</h3>
      <ul class="browse-rows">${members
        .map(
          ({ name, historyName, personID }) =>
            ui`<li class="browse-list-intro"><details data-family-history-member="${personID}">
          <summary>${escape(historyName || name)}</summary>
          <div data-family-member-details></div>
        </details></li>`,
        )
        .join("")}</ul>
      <details class="browse-list-intro" ${showBiography ? "open" : ""}>
        <summary>${C("Family biography")}</summary>
        <div class="event-additional-content">${renderInformation(content) || ui`<p>${C("No biography recorded.")}</p>`}</div>
      </details>`;
  }

  function page() {
    const { entries, group, selected, person, tree } = state.familyHistory;
    const household = entries[selected];
    if (person != null) {
      const family = entries.find(({ members }) =>
        members.some((member) => member.personID === person),
      );
      const member = family?.members.find(
        ({ personID }) => personID === person,
      );
      const link = entries
        .flatMap(({ connections }) => connections || [])
        .find(({ relativeID }) => relativeID === person);
      const name = member?.historyName || link?.relativeName;
      if (name) {
        return browseInformationPage(
          escape(name),
          ui`
          <section class="family-history-details">
          <div class="browse-list-intro">${
            tree
              ? treeBranches([person]) ||
                ui`<p>${C("No direct family connections recorded.")}</p>`
              : personSummary(person, name)
          }</div>
          ${tree ? extendedRelatives(person) : ""}
          ${family ? ui`<div class="browse-list-intro">${button("family-history-household", H("Family biography"), `data-id="${entries.indexOf(family)}"`)}</div>` : ""}
          </section>`,
          button(
            "family-history-tree",
            H(tree ? "Show list" : "View family tree"),
          ),
        );
      }
    }
    if (household) {
      return browseInformationPage(
        escape(household.name),
        ui`
        <section class="family-history-details">${householdDetails(household, true)}</section>`,
      );
    }
    const surnameOf = (entry) => entry.surname || entry.name;
    if (group) {
      return browseInformationPage(
        escape(group),
        entries
          .filter(
            (entry) => surnameOf(entry).toLowerCase() === group.toLowerCase(),
          )
          .map(
            (entry) => ui`<section class="family-history-details">
            <h2 class="browse-category">${escape(entry.name)}</h2>
            ${householdDetails(entry)}
          </section>`,
          )
          .join(""),
      );
    }
    const surnames = new Map();
    for (const entry of entries) {
      const surname = surnameOf(entry);
      if (!surnames.has(surname.toLowerCase()))
        surnames.set(surname.toLowerCase(), surname);
    }
    return browseInformationPage(
      C("Family History"),
      surnames.size
        ? ui`<ul class="browse-rows">${[...surnames.values()]
            .sort((a, b) => a.localeCompare(b))
            .map((name) =>
              row({
                title: escape(name),
                action: "family-history-group",
                id: escape(name),
                symbol: "home",
              }),
            )
            .join("")}</ul>`
        : ui`<p class="connection">${C("No households have been registered yet.")}</p>`,
    );
  }
  const sexPicker = (person, label) =>
    select(
      H(label),
      person + "Sex",
      [
        ["", C("Choose sex")],
        ["male", C("Male")],
        ["female", C("Female")],
      ],
      "",
    );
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
      <div data-family-search-results="first" aria-live="polite" hidden></div>
      ${select(H("First person"), "first", people, existing?.first || "", "required")}
      <div data-family-sex="first" hidden>${sexPicker("first", "Sex of first person")}</div>
      ${select(H("Relationship to second person"), "relation", [["", C("Choose a relationship")], ...labels], existing?.relationOption || "", "required")}
      <label>${C("Search for second person")}<input type="search" data-family-person-search="second" autocomplete="off"></label>
      <div data-family-search-results="second" aria-live="polite" hidden></div>
      ${select(H("Second person"), "second", people, existing?.second || "", "required")}
      <div data-family-sex="second" hidden>${sexPicker("second", "Sex of second person")}</div>
      ${select(H("Second person’s relationship to first · optional"), "reciprocal", [["", C("Choose automatically")], ...labels], existing?.reciprocalOption || "")}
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
      const results = form.querySelector(
        `[data-family-search-results="${picker.name}"]`,
      );
      const filter = () => {
        const query = input.value.trim().toLocaleLowerCase();
        const selected = picker.value;
        const matches = options.filter(
          (option) =>
            option.value &&
            option.textContent.toLocaleLowerCase().includes(query),
        );
        const visible = new Set(matches);
        picker.replaceChildren(
          ...options.filter(
            (option) =>
              !option.value || option.value === selected || visible.has(option),
          ),
        );
        picker.value = selected;
        results.hidden = !query;
        results.replaceChildren();
        if (!query) return;
        if (!matches.length) {
          results.textContent = C("No matching people.");
          return;
        }
        const list = document.createElement("ul");
        list.className = "browse-rows";
        for (const option of matches.slice(0, 10)) {
          const item = document.createElement("li");
          item.className = "browse-list-intro";
          const result = document.createElement("button");
          result.type = "button";
          result.className = "quiet";
          result.textContent = option.textContent;
          result.addEventListener("click", () => {
            picker.value = option.value;
            input.value = "";
            picker.focus();
            filter();
            picker.dispatchEvent(new Event("change", { bubbles: true }));
          });
          item.append(result);
          list.append(item);
        }
        results.append(list);
      };
      input.addEventListener("input", filter);
      picker.addEventListener("change", filter);
      const section = form.querySelector(`[data-family-sex="${picker.name}"]`);
      const sex = section.querySelector("select");
      const updateSex = () => {
        const required =
          form.elements.relation.value !== "No relationship" &&
          directory.people.some(
            ({ key, needsSex }) => key === picker.value && needsSex,
          );
        section.hidden = !required;
        sex.disabled = !required;
        sex.required = required;
      };
      picker.addEventListener("change", () => {
        sex.value = "";
        updateSex();
      });
      form.elements.relation.addEventListener("change", updateSex);
      updateSex();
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
      else if (
        [
          "family-history-group",
          "family-history-household",
          "family-history-person",
          "family-history-tree",
        ].includes(action)
      ) {
        if (state.view !== "family-history" || !state.familyHistory)
          return true;
        const current = state.familyHistory;
        const changes = {
          "family-history-group": {
            group: key,
            selected: null,
            person: null,
            tree: false,
          },
          "family-history-household": {
            selected: Number(key),
            person: null,
            tree: false,
          },
          "family-history-person": { person: Number(key), tree: false },
          "family-history-tree": { tree: !current.tree },
        };
        state.familyHistory = { ...current, ...changes[action] };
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
