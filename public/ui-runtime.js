let active = { copy: {} };
export function configureCopy(config) {
  active = config || { copy: {} };
}
class CopyValue {
  constructor(value) {
    this.value = value;
  }
  toString() {
    return this.value;
  }
}
export function C(key) {
  if (key instanceof CopyValue) return key;
  key = String(key);
  return new CopyValue(
    Object.hasOwn(active.copy || {}, key) ? active.copy[key] : key,
  );
}
export const escapeMarkup = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function H(key) {
  return escapeMarkup(C(key));
}
export function M(markup) {
  return markup
    .replace(
      /((?:aria-label|placeholder|title)=")([^"]*)(")/g,
      (_, a, key, b) => a + escapeMarkup(C(key)) + b,
    )
    .replace(/(^|>)([^<>]+)(?=<|$)/g, (_, prefix, part) => {
      const key = part.trim();
      return (
        prefix +
        (key && Object.hasOwn(active.copy || {}, key)
          ? part.replace(key, escapeMarkup(C(key)))
          : part)
      );
    });
}
export function ui(strings, ...values) {
  return strings
    .map(
      (part, index) =>
        M(part) +
        (index < values.length
          ? values[index] instanceof CopyValue
            ? escapeMarkup(String(values[index].value))
            : values[index]
          : ""),
    )
    .join("");
}

export const formError = '<p class="form-error" role="alert"></p>';

export function readDataURL(file, readError = (reader) => reader.error) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = (event) => reject(readError(reader, event));
    reader.readAsDataURL(file);
  });
}

export const field = (label, name, value = "", type = "text", extra = "") =>
  ui`<label>${label}<input name="${name}" type="${type}" value="${escapeMarkup(value)}" ${M(extra)}></label>`;
export const area = (label, name, value = "", extra = "") =>
  ui`<label>${label}<textarea aria-label="${label}" name="${name}" ${M(extra)}>${escapeMarkup(value)}</textarea></label>`;
export const select = (label, name, options, value, extra = "") =>
  ui`<label>${label}<select aria-label="${label}" name="${name}" ${extra}>${options.map(([key, label]) => ui`<option value="${escapeMarkup(key)}" ${key === value ? "selected" : ""}>${escapeMarkup(label)}</option>`).join("")}</select></label>`;

export const dialogHeading = (title = "", closeLabel = "Close editor") =>
  `<div class="dialog-head"><h2 id="dialog-title">${title}</h2><button type="button" class="quiet" data-action="close" aria-label="${closeLabel}">✕</button></div>`;

export const dialogBody = (content) =>
  `<div class="dialog-body">${content}</div>`;

export const choiceInput = (
  type,
  name,
  { checked = false, value, extra = "" } = {},
) =>
  `<input type="${type}"${name ? ` name="${name}"` : ""}${value === undefined ? "" : ` value="${escapeMarkup(value)}"`}${checked ? " checked" : ""}${extra ? " " + extra : ""}>`;

export const checkbox = (label, name, options) =>
  ui`<label class="check">${choiceInput("checkbox", name, options)}${label}</label>`;

export const radio = (label, name, options) =>
  ui`<label class="check">${choiceInput("radio", name, options)}${label}</label>`;

export const administratorPassword = (
  label = "Current administrator password",
) =>
  field(
    H(label),
    "password",
    "",
    "password",
    'required autocomplete="current-password"',
  );
