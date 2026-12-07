import { editorToolbar, editorActions, tool } from "./browse-ui.js";
import { C, H, ui } from "./ui-runtime.js";
import {
  appearanceCategories,
  appearanceKeys,
  categoryDesign,
  fontOptions,
  resolveUI,
} from "./ui-system.js";
// One draft and toolbar implementation for household, event and platform scopes.
export function appearanceEditor({
  field,
  select,
  fileData,
  notify,
  apply,
  mount,
  measure,
}) {
  let editing = null,
    category = "",
    textOpen = false,
    action = "",
    busy = false,
    revision = 0,
    pendingImage = Promise.resolve();
  const button = (kind, label, id = "") =>
    ui`<button type="button" data-action="appearance-${kind}" data-id="${id}" ${busy ? "disabled" : ""}>${C(label)}</button>`;
  const values = (d) =>
    Object.fromEntries(appearanceKeys.map((k) => [k, d[k]]));
  function controls() {
    const d = editing.draft,
      prefix = {
        Titles: "title",
        Description: "description",
        Text: "text",
        Toolbars: "toolbarLabel",
        Buttons: "buttonLabel",
      }[category];
    if (category === "Event image")
      return field(
        H("Event image size (px)"),
        "eventImageSize",
        d.eventImageSize,
        "number",
        'min="40" max="740"',
      );
    if (category === "Titles" && action === "Visibility")
      return select(
        H("Event title visibility"),
        "eventTitleVisibility",
        [
          ["show", C("Show")],
          ["hide", C("Hide")],
        ],
        d.eventTitleVisibility,
      );
    if (prefix) {
      if (action === "Shadow" || action === "Outline") {
        const key = prefix + action;
        return (
          field(
            H(action + " color"),
            key + "Color",
            d[key + "Color"],
            "color",
          ) +
          field(
            H(action + " size (px)"),
            key + "Size",
            d[key + "Size"],
            "number",
            'min="0" max="6"',
          )
        );
      }
      if (action === "Font")
        return select(
          H(category + " font"),
          prefix + "Font",
          fontOptions.map((f) => [f, f]),
          d[prefix + "Font"],
        );
      if (action === "Color")
        return field(
          H(category + " color"),
          prefix + "Color",
          d[prefix + "Color"],
          "color",
        );
      if (action === "Size")
        return field(
          H(category + " size"),
          prefix + "Size",
          d[prefix + "Size"],
          "number",
          `min="${prefix === "title" ? 22 : 14}" max="${prefix === "title" ? 64 : 28}"`,
        );
      if (action === "Style")
        return select(
          H(category + " style"),
          prefix + "Style",
          [
            ["normal", C("Normal")],
            ["bold", C("Bold")],
            ["italic", C("Italic")],
            ["boldItalic", C("Bold italic")],
          ],
          d[prefix + "Style"],
        );
    }
    if (["Toolbars", "Buttons"].includes(category)) {
      const prefix = category === "Toolbars" ? "toolbar" : "button";
      if (action === "Background")
        return (
          field(
            H(category + " background"),
            prefix + "Surface",
            d[prefix + "Surface"],
            "color",
          ) +
          field(
            H(category + " opacity (%)"),
            prefix + "Opacity",
            d[prefix + "Opacity"],
            "number",
            'min="0" max="100"',
          )
        );
      if (action === "Border")
        return (
          field(
            H(category + " border color"),
            prefix + "BorderColor",
            d[prefix + "BorderColor"],
            "color",
          ) +
          field(
            H(category + " border width"),
            prefix + "BorderWidth",
            d[prefix + "BorderWidth"],
            "number",
            'min="0" max="6"',
          ) +
          select(
            H(category + " border style"),
            prefix + "BorderStyle",
            ["solid", "dashed", "dotted", "none"].map((x) => [x, C(x)]),
            d[prefix + "BorderStyle"],
          )
        );
    }
    if (category === "Background") {
      if (action === "Color")
        return field(
          H("Background color"),
          "background",
          d.background,
          "color",
        );
      if (action === "Image")
        return (
          field(
            H("Background image (up to 2 MB)"),
            "appearanceImage",
            "",
            "file",
            'accept="image/png,image/jpeg,image/webp"',
          ) + button("remove-image", "Remove background image")
        );
    }
    if (category === "Containers") {
      const outer = action === "Outer container";
      const imageName = outer ? "outerContainerImage" : "containerImage";
      const opacityName = outer ? "outerContainerOpacity" : "opacity";
      const colorName = outer ? "outerContainerColor" : "container";
      const borderColor = outer ? "outerContainerBorderColor" : "borderColor";
      const borderWidth = outer ? "outerContainerBorderWidth" : "borderWidth";
      return (
        field(
          H(
            outer
              ? "Outer container image (up to 2 MB)"
              : "Containers image (up to 2 MB)",
          ),
          imageName,
          "",
          "file",
          'accept="image/png,image/jpeg,image/webp"',
        ) +
        (d[imageName]
          ? button("remove-image", "Remove container image", imageName)
          : "") +
        field(
          H(outer ? "Outer container color" : "Containers background"),
          colorName,
          d[colorName],
          "color",
        ) +
        field(
          H(outer ? "Outer container opacity (%)" : "Container opacity (%)"),
          opacityName,
          d[opacityName],
          "number",
          'min="0" max="100"',
        ) +
        (!outer && d[imageName]
          ? field(
              H("Container image opacity (%)"),
              "containerImageOpacity",
              d.containerImageOpacity,
              "number",
              'min="0" max="100"',
            )
          : "") +
        field(
          H(outer ? "Outer container border color" : "Containers border color"),
          borderColor,
          d[borderColor],
          "color",
        ) +
        field(
          H(outer ? "Outer container border width" : "Border width"),
          borderWidth,
          d[borderWidth],
          "number",
          'min="0" max="6"',
        )
      );
    }
    return "";
  }
  const textCategories = ["Titles", "Description", "Text"];
  function chrome() {
    if (!editing) return;
    const actions =
      category === "Event image"
        ? ["Size"]
        : category === "Background"
          ? ["Color", "Image"]
          : category === "Containers"
            ? ["Inner containers", "Outer container"]
            : ["Toolbars", "Buttons"].includes(category)
              ? ["Background", "Border", "Font", "Color", "Style", "Size"]
              : [
                  "Font",
                  "Color",
                  "Style",
                  "Size",
                  "Shadow",
                  "Outline",
                  ...(editing.eventDesign && category === "Titles"
                    ? ["Visibility"]
                    : []),
                ];
    const container = mount();
    container.innerHTML =
      tool("appearance-back", "Back", "", "back", "", " appearance-back") +
      editorToolbar({
        categoryLabel: "Appearance categories",
        actionLabel: "Appearance actions",
        controlLabel: "Appearance controls",
        categories: [
          ...appearanceCategories.filter(
            (c) => c === "Text" || !textCategories.includes(c),
          ),
          ...(editing.eventDesign ? ["Event image"] : []),
        ]
          .map(
            (c) =>
              ui`<button type="button" data-action="appearance-category" data-id="${c}" aria-pressed="${c === "Text" ? textOpen : category === c}">${C(c)}</button>`,
          )
          .join(""),
        contentActions: textOpen
          ? ui`<div class="appearance-subcategories appearance-actions" role="toolbar" aria-label="${H("Text sections")}">${textCategories.map((c) => ui`<button type="button" data-action="appearance-text-category" data-id="${c}" aria-pressed="${category === c}">${C(c === "Text" ? "Page" : c)}</button>`).join("")}</div>`
          : editing.contentActions?.length
            ? ui`<div class="appearance-content-actions" role="toolbar" aria-label="Event content">${editing.contentActions.map((item) => ui`<button type="button" data-action="${item.action}">${C(item.label)}</button>`).join("")}</div>`
            : "",
        actions: category
          ? actions.map((a) => button("action", a, a)).join("")
          : "",
        controls: action ? controls() : "",
      }) +
      editorActions("Save", "appearance-cancel", "appearance-save", busy) +
      '<span class="appearance-error" role="alert"></span>';
    measure();
  }
  function preview() {
    editing.draft = categoryDesign(editing.draft);
    editing.preview?.(editing.draft);
    apply(editing.draft);
  }
  function cancel() {
    if (!editing || busy) return;
    revision++;
    const e = editing;
    editing = null;
    category = "";
    action = "";
    e.cancel();
  }
  return {
    active: () => !!editing,
    draft: () => editing?.draft,
    start(options) {
      revision++;
      pendingImage = Promise.resolve();
      editing = {
        ...options,
        draft: values(
          resolveUI({ design: options.copiedDesign || options.design }).design,
        ),
      };
      category = "Background";
      textOpen = false;
      action = "";
      busy = false;
      chrome();
      preview();
    },
    chrome,
    async leave() {
      if (!editing) return true;
      if (busy) return false;
      if (
        JSON.stringify(values(editing.draft)) !==
          JSON.stringify(
            values(resolveUI({ design: editing.design }).design),
          ) &&
        !confirm(String(C("Discard unsaved appearance changes?")))
      )
        return false;
      cancel();
      return true;
    },
    async action(name, target) {
      if (!name.startsWith("appearance-")) return false;
      if (!editing || busy) return true;
      const kind = name.slice(11);
      if (kind === "category") {
        textOpen = target.dataset.id === "Text";
        category = textOpen ? "" : target.dataset.id;
        action = "";
        chrome();
      } else if (kind === "text-category") {
        category = target.dataset.id;
        action = "";
        chrome();
      } else if (kind === "action") {
        action = target.dataset.id;
        chrome();
      } else if (kind === "back") await this.leave();
      else if (kind === "cancel") cancel();
      else if (kind === "save") {
        busy = true;
        chrome();
        const draft = editing;
        try {
          await pendingImage;
          editing = null;
          await draft.save(values(draft.draft));
          category = "";
          action = "";
          revision++;
        } catch (error) {
          editing = draft;
          notify(error.message);
        } finally {
          busy = false;
          if (editing) chrome();
        }
      } else if (kind === "remove-image") {
        revision++;
        pendingImage = Promise.resolve();
        const key = target.dataset.id || "backgroundImage";
        if (
          ["backgroundImage", "containerImage", "outerContainerImage"].includes(
            key,
          )
        ) {
          editing.draft[key] = "";
          preview();
          chrome();
        }
      }
      return true;
    },
    async input(event) {
      if (!editing || busy || !event.target.closest(".appearance-controls"))
        return;
      const input = event.target,
        name = input.name,
        current = revision;
      if (input.type === "file") {
        try {
          pendingImage = fileData(input).then((data) => {
            if (editing && current === revision && data) {
              const key = name === "appearanceImage" ? "backgroundImage" : name;
              editing.draft[key] = data;
              if (
                key === "outerContainerImage" &&
                !editing.draft.outerContainerOpacity
              )
                editing.draft.outerContainerOpacity = 100;
              preview();
              if (!busy) chrome();
            }
            return data;
          });
          await pendingImage;
        } catch (error) {
          notify(error.message);
        }
      } else if (appearanceKeys.includes(name)) {
        if (input.type === "number" && (!input.value || !input.checkValidity()))
          return;
        editing.draft[name] =
          input.type === "number" ? Number(input.value) : input.value;
        if (
          name === "outerContainerColor" &&
          !editing.draft.outerContainerOpacity
        ) {
          editing.draft.outerContainerOpacity = 100;
          mount().querySelector('[name="outerContainerOpacity"]').value = 100;
        }
        if (name === "container" || name === "outerContainerColor") {
          revision++;
          pendingImage = Promise.resolve();
          editing.draft[
            name === "container" ? "containerImage" : "outerContainerImage"
          ] = "";
        }
        preview();
      }
    },
  };
}
