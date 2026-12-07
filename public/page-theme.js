import { appearancePreset, categoryDesign, roleDefaults } from "./ui-system.js";

// Produce exactly the same root variables as client/app.js's applyDesign()
// before the browser parses its first frame. The client can still adjust them
// for navigation, appearance editing, and event-specific designs.
const safe = (value) =>
  String(value ?? "").replace(/[;{}<>\u0000-\u001f\u007f]/g, "");
const image = (value) => {
  const source = String(value || "");
  if (!source || !/^(?:https:\/\/|data:image\/|\/)/i.test(source))
    return "none";
  // Quoted CSS URLs are still CSS values: remove structural characters
  // rather than allowing saved appearance data to escape into a style tag.
  const escaped = source
    .replace(/[<>\u0000-\u001f\u007f]/g, "")
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"');
  return `url("${escaped}")`;
};

const fontStack = (font) =>
  font === "Times New Roman" ? '"Times New Roman", Times, serif' : font;

export function designProperties(design = {}, defaults = {}) {
  const d = categoryDesign({ ...roleDefaults, ...defaults, ...design });
  const props = {};
  const set = (name, value) => {
    props[name] = safe(value);
  };
  set("--bg", d.background);
  set("--panel-solid", d.container);
  set(
    "--panel",
    d.containerImage
      ? d.background
      : `color-mix(in srgb, ${d.container} ${d.opacity}%, transparent)`,
  );
  set(
    "--outer-container",
    `color-mix(in srgb, ${d.outerContainerColor} ${d.outerContainerOpacity}%, transparent)`,
  );
  props["--outer-container-image"] = image(d.outerContainerImage);
  set("--outer-container-image-opacity", String(d.outerContainerOpacity / 100));
  set("--outer-container-border-color", d.outerContainerBorderColor);
  set("--outer-container-border-width", d.outerContainerBorderWidth + "px");
  for (const prefix of ["toolbar", "button"]) {
    set(`--${prefix}-surface`, d[prefix + "Surface"]);
    set(
      `--${prefix}-panel`,
      `color-mix(in srgb, ${d[prefix + "Surface"]} ${d[prefix + "Opacity"]}%, transparent)`,
    );
    set(`--${prefix}-border-color`, d[prefix + "BorderColor"]);
    set(`--${prefix}-border-width`, d[prefix + "BorderWidth"] + "px");
    set(`--${prefix}-border-style`, d[prefix + "BorderStyle"]);
    set(`--${prefix}-label-color`, d[prefix + "LabelColor"]);
    set(`--${prefix}-label-font`, fontStack(d[prefix + "LabelFont"]));
    set(`--${prefix}-label-size`, d[prefix + "LabelSize"] + "px");
    set(
      `--${prefix}-label-weight`,
      d[prefix + "LabelStyle"].includes("bold") ? "700" : "400",
    );
    set(
      `--${prefix}-label-style`,
      /italic/i.test(d[prefix + "LabelStyle"]) ? "italic" : "normal",
    );
  }
  // Section headings use a fixed palette with a light counterpart for dark surfaces.
  const surface =
    d.containerImage || d.opacity < 50 ? d.background : d.container;
  const [red, green, blue] = (String(surface).slice(1).match(/../g) || []).map(
    (part) => parseInt(part, 16),
  );
  set(
    "--event-container-title-color",
    red * 0.299 + green * 0.587 + blue * 0.114 < 120 ? "#d3d8d5" : "#64786a",
  );
  set("--heading", d.titleColor);
  set("--ink", d.textColor);
  set("--title-font", fontStack(d.titleFont));
  set("--body-font", fontStack(d.textFont));
  set("--title-size", d.titleSize + "px");
  set("--event-image-size", d.eventImageSize + "px");
  set(
    "--event-title-display",
    d.eventTitleVisibility === "hide" ? "none" : "block",
  );
  set("--text-size", d.textSize + "px");
  for (const role of [
    "description",
    "button",
    "eyebrow",
    "status",
    "toolbar",
    "notes",
  ]) {
    set(`--${role}-font`, fontStack(d[role + "Font"]));
    set(`--${role}-size`, d[role + "Size"] + "px");
    set(`--${role}-color`, d[role + "Color"]);
  }
  set(
    "--invitation-detail-font",
    d.descriptionFont === "system-ui"
      ? 'Georgia, "Times New Roman", serif'
      : fontStack(d.descriptionFont),
  );
  const meyerSerif = d.descriptionFont === "Times New Roman";
  set(
    "--invitation-detail-size",
    meyerSerif
      ? d.descriptionSize + "px"
      : "clamp(18px, 2.8vw, calc(var(--description-size) * 1.4))",
  );
  set("--invitation-detail-line-height", meyerSerif ? "1.6" : "initial");
  set("--invitation-detail-tracking", meyerSerif ? "0.1em" : "initial");
  set("--button-text", d.buttonText);
  for (const key of [
    "borderColor",
    "statusBackground",
    "toolbarBackground",
    "inputColor",
    "inputBackground",
    "linkColor",
    "accentColor",
    "dangerColor",
    "dangerBackground",
    "notesBackground",
  ])
    set("--" + key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()), d[key]);
  for (const prefix of ["title", "description", "text"]) {
    const shadow = d[prefix + "ShadowSize"],
      outline = d[prefix + "OutlineSize"];
    set(
      `--${prefix}-shadow`,
      shadow ? `0 1px ${shadow}px ${d[prefix + "ShadowColor"]}` : "none",
    );
    set(
      `--${prefix}-outline`,
      outline ? `${outline}px ${d[prefix + "OutlineColor"]}` : "0 transparent",
    );
    set(
      `--${prefix}-weight`,
      d[prefix + "Style"].includes("bold") ? "700" : "400",
    );
    set(
      `--${prefix}-style`,
      /italic/i.test(d[prefix + "Style"]) ? "italic" : "normal",
    );
  }
  props["--container-image"] = image(d.containerImage);
  set("--container-image-opacity", String(d.containerImageOpacity / 100));
  set("--border-width", d.borderWidth + "px");
  set("--border-style", d.borderStyle);
  props["--background-image"] = image(d.backgroundImage);
  return props;
}

export function settingsPageDesign(household) {
  return appearancePreset(
    household?.appearanceMode === "light" ? "light" : "dark",
  );
}
