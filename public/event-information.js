import { fontOptions, order } from "./ui-system.js";
import { C, ui, escapeMarkup as escape } from "./ui-runtime.js";
// Store bounded text runs, never arbitrary HTML. Shared by server and browser.
export function informationLink(value) {
  let source = String(value || "").trim();
  if (/^[^\s@:]+@[^\s@]+\.[^\s@]+$/.test(source)) source = "mailto:" + source;
  if (
    !source ||
    source.length > 2048 ||
    /[\u0000-\u0020\u007f]|%0[0-9a-f]|%1[0-9a-f]|%7f/i.test(source)
  )
    throw new Error("Enter a valid website URL or email address.");
  let url;
  try {
    url = new URL(source);
  } catch {
    throw new Error("Enter a valid website URL or email address.");
  }
  if (
    !["https:", "http:", "mailto:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.protocol === "mailto:" &&
      (!/^[^\s@:]+@[^\s@]+\.[^\s@]+$/.test(url.pathname) ||
        url.search ||
        url.hash))
  )
    throw new Error("Enter a valid website URL or email address.");
  return url.href;
}
const legacyFontSizes = [10, 13, 16, 18, 24, 32, 48];
export const informationSizes = Array.from(
  { length: 39 },
  (_, index) => index + 10,
);
const alignments = ["left", "center", "right", "justify"];

const imagePositions = ["left", "center", "right"];
const imageFileLimit = 300_000;
const contentBudget = () => ({
  text: 0,
  popupText: 0,
  images: 0,
  imageBytes: 0,
  sections: 0,
});

function imageInput(image) {
  if (
    !image ||
    typeof image !== "object" ||
    Array.isArray(image) ||
    typeof image.source !== "string" ||
    image.source.length - image.source.indexOf(",") - 1 >
      (imageFileLimit * 4) / 3 ||
    !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(
      image.source,
    ) ||
    typeof image.alt !== "string" ||
    image.alt.length > 200 ||
    image.alt.includes("\u0000") ||
    !Number.isInteger(image.width) ||
    image.width < 10 ||
    image.width > 100 ||
    !imagePositions.includes(image.position) ||
    (image.href !== undefined && typeof image.href !== "string")
  )
    throw new Error(
      "Choose a PNG, JPEG or WebP image up to 300 KB and a width from 10% to 100%.",
    );
  const { source, alt, width, position, href } = image;
  return {
    source,
    alt,
    width,
    position,
    ...(href?.trim() ? { href: informationLink(href) } : {}),
  };
}

export function hasInformation(runs) {
  return (runs || []).some(
    (run) =>
      run.image ||
      (run.columns ? run.columns.some(hasInformation) : run.text?.trim()),
  );
}

export function popupContentInput(value, budget = contentBudget()) {
  if (typeof value === "string") {
    if (value.length > 3000 || value.includes("\u0000"))
      throw new Error("Pop-up text must be 3,000 characters or fewer.");
    if (value.trim()) budget.popupText += value.length;
    return value.trim() ? value : "";
  }
  const runs = informationInput(value, true, budget);
  if (
    runs.every(
      (run) => typeof run.text === "string" && Object.keys(run).length === 1,
    )
  )
    return runs.map((run) => run.text).join("");
  return runs;
}

export function popupRuns(value) {
  return typeof value === "string" ? [{ text: value }] : value || [];
}

export function informationInput(
  value = [],
  popup = false,
  budget = contentBudget(),
  inColumn = false,
) {
  const initialPopupLength = budget.popupText;
  if (!Array.isArray(value) || value.length > 500)
    throw new Error("Information must contain at most 500 text sections.");
  const result = [];
  for (const run of value) {
    if (++budget.sections > 2000)
      throw new Error("This content has too many sections.");
    if (run && Object.hasOwn(run, "image") && Object.keys(run).length === 1) {
      const image = imageInput(run.image);
      if (
        ++budget.images > 12 ||
        (budget.imageBytes += image.source.length) > 1_600_000
      )
        throw new Error(
          "Use up to 12 images and 1.2 MB of image files per document.",
        );
      result.push({ image });
      continue;
    }
    if (run && Object.hasOwn(run, "columns") && Object.keys(run).length === 1) {
      if (
        inColumn ||
        !Array.isArray(run.columns) ||
        ![2, 3].includes(run.columns.length) ||
        !run.columns.every(Array.isArray)
      )
        throw new Error("Choose two or three columns without nesting them.");
      const columns = run.columns.map((column) =>
        informationInput(column, popup, budget, true),
      );
      if (columns.some(hasInformation)) result.push({ columns });
      continue;
    }
    if (
      !run ||
      typeof run !== "object" ||
      Array.isArray(run) ||
      typeof run.text !== "string" ||
      Object.keys(run).some(
        (k) =>
          ![
            "text",
            "bold",
            "italic",
            "underline",
            "font",
            "size",
            "align",
            "href",
            ...(popup ? [] : ["popup"]),
          ].includes(k),
      ) ||
      ["bold", "italic", "underline"].some(
        (k) => run[k] !== undefined && typeof run[k] !== "boolean",
      )
    )
      throw new Error("Choose supported Information text formatting.");
    budget[popup ? "popupText" : "text"] += run.text.length;
    if ((!popup && budget.text > 10000) || run.text.includes("\u0000"))
      throw new Error(
        popup
          ? "Pop-up text must be 3,000 characters or fewer."
          : "Information must be 10,000 characters or fewer.",
      );
    const next = { text: run.text };
    for (const key of ["bold", "italic", "underline"])
      if (run[key]) next[key] = true;
    for (const [key, options] of Object.entries({
      font: fontOptions,
      size: informationSizes,
      align: alignments,
    })) {
      if (run[key] === undefined) continue;
      if (!options.includes(run[key]))
        throw new Error("Choose supported Information text formatting.");
      next[key] = run[key];
    }
    if (run.href !== undefined && run.href !== "") {
      if (typeof run.href !== "string")
        throw new Error("Enter a valid website URL or email address.");
      next.href = informationLink(run.href);
    }
    if (run.popup !== undefined && run.popup !== "") {
      const content = popupContentInput(run.popup, budget);
      if (!content)
        throw new Error("Enter text or add an image to the pop-up.");
      if (budget.popupText > 50000)
        throw new Error("Pop-up text is too long across all sections.");
      if (next.href)
        throw new Error(
          "Choose either a link or pop-up text for the same words.",
        );
      next.popup = content;
    }
    if (next.text) result.push(next);
  }
  if (popup && budget.popupText - initialPopupLength > 3000)
    throw new Error("Pop-up text must be 3,000 characters or fewer.");
  return hasInformation(result) ? result : [];
}

function renderImage(image, editing = false) {
  const img = `<img src="${escape(image.source)}" alt="${escape(image.alt)}">`;
  return `<figure class="information-image" data-information-image${editing ? ' contenteditable="false" tabindex="0"' : ""} data-position="${image.position}" style="width:${image.width}%">${image.href ? `<a href="${escape(image.href)}" target="_blank" rel="noopener noreferrer">${img}</a>` : img}</figure>`;
}

function renderColumns(columns, editing) {
  return `<div class="information-columns" data-information-columns="${columns.length}">${columns.map((column) => `<div class="information-column" data-information-column>${renderRuns(column, editing) || "<br>"}</div>`).join("")}</div>`;
}

export function renderInformation(value, editing = false) {
  return renderRuns(informationInput(value), editing);
}

function renderRuns(runs, editing = false) {
  const output = [];
  let text = [];
  for (const run of runs) {
    if (run.image || run.columns) {
      output.push(
        renderText(text),
        run.image
          ? renderImage(run.image, editing)
          : renderColumns(run.columns, editing),
      );
      text = [];
    } else text.push(run);
  }
  output.push(renderText(text));
  return output.join("");
}

function textSizeStyle(size) {
  if (!size) return "";
  const fontSize = `font-size:${size}px`;
  return size <= 30
    ? fontSize
    : `${fontSize};--information-size:${size}px;--information-size-scale:${(size - 30) / 320}`;
}

function renderText(runs) {
  const renderRun = (run) => {
    let text = escape(run.text);
    if (run.bold) text = `<strong>${text}</strong>`;
    if (run.italic) text = `<em>${text}</em>`;
    if (run.underline) text = `<u>${text}</u>`;
    const style = [
      run.font && `font-family:${run.font}`,
      textSizeStyle(run.size),
    ]
      .filter(Boolean)
      .join(";");
    if (style)
      text = `<span ${run.size > 30 ? "data-responsive-information-size " : ""}style="${escape(style)}">${text}</span>`;
    if (run.href)
      text = `<a href="${escape(run.href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
    if (run.popup) {
      const rich = Array.isArray(run.popup);
      const data = rich ? "" : run.popup;
      const template = rich
        ? `<template>${renderRuns(run.popup)}</template>`
        : "";
      text = `<span class="information-popup" role="button" tabindex="0" aria-haspopup="dialog" data-information-popup="${escape(data)}"${rich ? " data-rich-popup" : ""}>${text}${template}</span>`;
    }
    return text;
  };
  if (!runs.some((run) => run.align)) return runs.map(renderRun).join("");

  const lines = [[]];
  for (const run of runs) {
    run.text.split("\n").forEach((text, index) => {
      if (index) lines.push([]);
      if (text) lines.at(-1).push({ ...run, text });
    });
  }
  return lines
    .map((line) => {
      const align = line.find((run) => run.align)?.align;
      return `<div${align ? ` style="text-align:${align}"` : ""}>${line.map(renderRun).join("") || "<br>"}</div>`;
    })
    .join("");
}

function popupFromTrigger(trigger) {
  if (!trigger) return "";
  return trigger.hasAttribute("data-rich-popup")
    ? readInformation(trigger.querySelector("template").content, true)
    : trigger.dataset.informationPopup;
}

export function readInformation(editor, popup = false) {
  return informationInput(readRuns(editor, popup), popup);
}
function readRuns(editor, popup) {
  const runs = [];
  const emptyLine = (element) =>
    ["DIV", "P"].includes(element?.tagName) &&
    element.childNodes.length === 1 &&
    element.firstChild.tagName === "BR";
  function walk(node, marks = {}) {
    if (node.nodeType === 3) {
      const text = node.parentElement?.closest("[data-information-size-caret]")
        ? node.nodeValue.replaceAll("\u200b", "")
        : node.nodeValue;
      if (text) runs.push({ text, ...marks });
      return;
    }
    if (
      node.nodeType !== 1 ||
      /^(SCRIPT|STYLE|IMG|SVG|IFRAME|OBJECT|TEMPLATE)$/.test(node.tagName)
    )
      return;
    if (node.hasAttribute("data-information-image")) {
      const img = node.querySelector("img");
      if (img)
        runs.push({
          image: {
            source: img.getAttribute("src"),
            alt: img.alt,
            width: Number.parseFloat(node.style.width),
            position: node.dataset.position,
            href: node.querySelector("a")?.getAttribute("href"),
          },
        });
      return;
    }
    if (node.hasAttribute("data-information-columns")) {
      runs.push({
        columns: [...node.children]
          .filter((child) => child.hasAttribute("data-information-column"))
          .map((column) => readRuns(column, popup)),
      });
      return;
    }
    if (node.tagName === "BR") {
      runs.push({ text: "\n", ...marks });
      return;
    }
    const next = { ...marks },
      tag = node.tagName;
    if (
      ["STRONG", "B"].includes(tag) ||
      /^(bold|[6-9]00)$/.test(node.style.fontWeight)
    )
      next.bold = true;
    if (["normal", "400"].includes(node.style.fontWeight)) delete next.bold;
    if (["EM", "I"].includes(tag) || node.style.fontStyle === "italic")
      next.italic = true;
    if (node.style.fontStyle === "normal") delete next.italic;
    if (tag === "U" || node.style.textDecoration.includes("underline"))
      next.underline = true;
    if (node.style.textDecoration === "none") delete next.underline;
    const font = (
      node.style.fontFamily || (tag === "FONT" ? node.face : "")
    ).replace(/["']/g, "");
    const size = node.style.fontSize.endsWith("px")
      ? Number.parseFloat(node.style.fontSize)
      : tag === "FONT"
        ? legacyFontSizes[Number(node.size) - 1]
        : undefined;
    const align = node.style.textAlign || node.getAttribute("align");
    if (fontOptions.includes(font)) next.font = font;
    if (informationSizes.includes(size)) next.size = size;
    if (alignments.includes(align)) next.align = align;
    if (tag === "A") {
      try {
        next.href = informationLink(node.getAttribute("href"));
        delete next.popup;
      } catch {}
    }
    if (!popup && node.hasAttribute("data-information-popup")) {
      next.popup = popupFromTrigger(node);
      delete next.href;
    }
    const block = ["DIV", "P"].includes(tag);
    if (
      block &&
      (emptyLine(node)
        ? node.previousSibling
        : emptyLine(node.previousSibling) ||
          (runs.length &&
            runs.at(-1).text !== undefined &&
            !runs.at(-1).text.endsWith("\n")))
    )
      runs.push({ text: "\n" });
    if (!emptyLine(node))
      for (const child of node.childNodes) walk(child, next);
    if (
      block &&
      !emptyLine(node) &&
      node.nextSibling &&
      !["DIV", "P"].includes(node.nextSibling.tagName) &&
      !runs.at(-1)?.text?.endsWith("\n")
    )
      runs.push({ text: "\n" });
  }
  for (const child of editor.childNodes) walk(child);
  return runs;
}
function applyTextSize(editor, range, size) {
  const doc = editor.ownerDocument;
  const span = () => {
    const element = doc.createElement("span");
    element.style.cssText = textSizeStyle(size);
    if (size > 30) element.dataset.responsiveInformationSize = "";
    return element;
  };
  const selection = doc.getSelection();
  const updated = doc.createRange();
  if (range.collapsed) {
    const cursor = span();
    cursor.dataset.informationSizeCaret = "";
    cursor.textContent = "\u200b";
    range.insertNode(cursor);
    updated.setStart(cursor.firstChild, 0);
  } else {
    const walker = doc.createTreeWalker(
      editor,
      doc.defaultView.NodeFilter.SHOW_TEXT,
    );
    const sections = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!range.intersectsNode(node)) continue;
      const start = node === range.startContainer ? range.startOffset : 0;
      const end = node === range.endContainer ? range.endOffset : node.length;
      if (start < end) sections.push({ node, start, end });
    }
    const formatted = sections.map(({ node, start, end }) => {
      if (end < node.length) node.splitText(end);
      const selected = start ? node.splitText(start) : node;
      const element = span();
      selected.replaceWith(element);
      element.append(selected);
      return element;
    });
    if (!formatted.length) return;
    updated.setStartBefore(formatted[0]);
    updated.setEndAfter(formatted.at(-1));
  }
  selection.removeAllRanges();
  selection.addRange(updated);
}

export function bindInformationEditor(
  doc = document,
  { showPopup, readImage, changedToolbar = () => {} } = {},
) {
  const ranges = new WeakMap();
  let toolbar, activeField;
  const refreshToolbar = () => {
    const dialog = toolbar?.parentElement;
    if (dialog?.matches("dialog")) {
      const actions = dialog.querySelector(".editor-actions");
      const bottom = actions?.getBoundingClientRect().bottom || 0;
      const offset = Math.max(
        0,
        bottom + 4 - dialog.getBoundingClientRect().top,
      );
      toolbar.style.setProperty("--information-dialog-offset", offset + "px");
    }
    changedToolbar();
  };

  const hideToolbar = () => {
    if (!toolbar) return;
    images.get(activeField)?.removeAttribute("data-selected-image");
    images.delete(activeField);
    if (movingImage?.field === activeField) movingImage = null;
    toolbar.remove();
    toolbar = activeField = null;
    changedToolbar();
  };
  const fieldFor = (control) =>
    control.closest("[data-information-editor]") ||
    (toolbar?.contains(control) ? activeField : null);
  const showToolbar = (editor) => {
    const field = editor.closest("[data-information-editor]");
    if (field === activeField && toolbar?.isConnected) return;
    hideToolbar();
    const template = field?.querySelector(
      ":scope > [data-information-toolbar]",
    );
    const dialog = editor.closest("dialog[open]:not(.inline-management)");
    const mount = dialog || doc.querySelector("#appearance-toolbar");
    if (!template || !mount) return;
    activeField = field;
    toolbar = doc.createElement("div");
    toolbar.className = "information-top-toolbar no-print";
    toolbar.append(template.content.cloneNode(true));
    if (dialog) mount.prepend(toolbar);
    else mount.append(toolbar);
    refreshToolbar();
  };
  const updateToolbar = (event) => {
    const editor = event.target.closest?.("[data-rich-text-input]");
    const field = editor?.closest("[data-information-editor]");
    if (field) {
      showToolbar(editor);
      if (
        event.type === "click" &&
        !event.target.closest("[data-information-image]")
      ) {
        if (movingImage?.field === field) {
          placeSelectedImage(editor);
          return;
        }
        if (images.get(field)) selectImage(field, null);
      }
    } else if (
      toolbar &&
      !toolbar.contains(event.target) &&
      !(
        activeField?.contains(event.target) &&
        event.target.closest?.(
          "[data-information-links], [data-information-popups], [data-information-image-controls]",
        )
      )
    )
      hideToolbar();
  };
  const setOptions = (group) => {
    if (!toolbar) return;
    for (const button of toolbar.querySelectorAll("[data-information-group]"))
      button.setAttribute(
        "aria-expanded",
        String(button.dataset.informationGroup === group),
      );
    for (const options of toolbar.querySelectorAll(
      "[data-information-options]",
    ))
      options.hidden = options.dataset.informationOptions !== group;
    refreshToolbar();
  };
  doc.addEventListener("click", (event) => {
    const button = event.target.closest("[data-information-group]");
    if (button && toolbar?.contains(button))
      setOptions(
        button.getAttribute("aria-expanded") === "true"
          ? null
          : button.dataset.informationGroup,
      );
  });
  doc.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !toolbar?.contains(event.target)) return;
    const group = toolbar.querySelector(
      '[data-information-group][aria-expanded="true"]',
    );
    if (!group) return;
    event.preventDefault();
    group.focus();
    setOptions(null);
  });
  doc.defaultView.addEventListener("resize", refreshToolbar);
  // Removing the toolbar may shift the control being pressed. Keep it in
  // place until the browser has resolved the click target.
  let pointerInteraction = false;
  doc.addEventListener(
    "pointerdown",
    (event) => {
      pointerInteraction = true;
      if (event.target.closest?.("[data-rich-text-input]"))
        updateToolbar(event);
    },
    true,
  );
  doc.addEventListener(
    "click",
    (event) => {
      pointerInteraction = false;
      updateToolbar(event);
    },
    true,
  );
  doc.addEventListener(
    "pointercancel",
    () => {
      pointerInteraction = false;
    },
    true,
  );
  doc.addEventListener(
    "keydown",
    (event) => {
      pointerInteraction = false;
      if (!movingImage) return;
      const { field } = movingImage;
      if (event.key === "Escape") {
        movingImage = null;
        errorFor(field).textContent = "";
      } else if (event.key === "Enter" && event.target === editorFor(field)) {
        event.preventDefault();
        placeSelectedImage(event.target);
      }
    },
    true,
  );
  doc.addEventListener("focusin", (event) => {
    if (!pointerInteraction) updateToolbar(event);
  });
  const observer = new MutationObserver(() => {
    if (
      activeField &&
      (!activeField.isConnected ||
        !toolbar.isConnected ||
        activeField.closest("[hidden]"))
    )
      hideToolbar();
  });
  observer.observe(doc.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["hidden"],
  });

  const selectedRange = (editor) => {
    const selection = doc.getSelection();
    if (
      !selection?.rangeCount ||
      !editor.contains(selection.anchorNode) ||
      !editor.contains(selection.focusNode)
    )
      return null;
    return selection.getRangeAt(0).cloneRange();
  };
  const rememberSelection = (editor) => {
    const range = selectedRange(editor);
    if (range) ranges.set(editor, range);
  };
  function restoreSelection(editor) {
    const liveRange = selectedRange(editor);
    const range =
      liveRange && !liveRange.collapsed ? liveRange : ranges.get(editor);
    editor.focus();
    if (range && editor.contains(range.commonAncestorContainer)) {
      const selection = doc.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
    return range;
  }
  const images = new WeakMap();
  let movingImage = null;
  const editorFor = (field) =>
    field.querySelector(":scope > [data-rich-text-input]");
  const panelFor = (field) =>
    field === activeField
      ? toolbar?.querySelector("[data-information-image-controls]")
      : null;
  const errorFor = (field) =>
    field.querySelector(":scope > [data-information-error]");
  const loadingImage = "[data-information-image-file][aria-busy=true]";
  const loadingMessage = "Wait for the image to finish loading.";
  const changed = (editor) =>
    editor.dispatchEvent(new Event("input", { bubbles: true }));

  function selectImage(field, image) {
    if (image) showToolbar(editorFor(field));
    if (movingImage && movingImage.image !== image) movingImage = null;
    const panel = panelFor(field);
    if (!panel) return;
    const selected = images.get(field);
    selected?.removeAttribute("data-selected-image");
    images.set(field, image);
    panel.hidden = !image;
    if (image) setOptions(null);
    for (const control of panel.parentElement.children)
      if (control !== panel) control.hidden = !!image;
    for (const control of panel.querySelectorAll("input"))
      control.setCustomValidity("");
    if (!image) return;
    image.setAttribute("data-selected-image", "");
    panel.querySelector("[data-image-width]").value = Number.parseFloat(
      image.style.width,
    );
    panel.querySelector("[data-image-position]").value = image.dataset.position;
    panel.querySelector("[data-image-alt]").value =
      image.querySelector("img").alt;
    panel.querySelector("[data-image-link]").value =
      image.querySelector("a")?.getAttribute("href") || "";
    errorFor(field).textContent = "";
  }

  function placeBlock(editor, block, range, allowColumn) {
    const anchor = editor.contains(range?.endContainer)
      ? range.endContainer
      : null;
    const element = anchor?.nodeType === 1 ? anchor : anchor?.parentElement;
    const target =
      (allowColumn && element?.closest("[data-information-column]")) || editor;
    let child = anchor;
    while (child && child !== target && child.parentNode !== target)
      child = child.parentNode;
    if (child?.parentNode === target) child.after(block);
    else if (anchor === target && range.endOffset < target.childNodes.length)
      target.childNodes[range.endOffset].before(block);
    else target.append(block);
  }

  function placeSelectedImage(editor) {
    const { field, image } = movingImage;
    const range = selectedRange(editor);
    if (!range?.collapsed || image.contains(range.endContainer)) return;
    placeBlock(editor, image, range, true);
    movingImage = null;
    errorFor(field).textContent = "";
    selectImage(field, null);
    changed(editor);
  }

  function focusContent(editor, node) {
    editor.focus();
    const range = doc.createRange();
    range.selectNodeContents(node);
    range.collapse(true);
    const selection = doc.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    rememberSelection(editor);
  }

  doc.addEventListener("focusin", (event) => {
    const image = event.target.closest?.("[data-information-image]");
    const field = image?.closest("[data-information-editor]");
    if (field && !pointerInteraction) selectImage(field, image);
    else if (
      !pointerInteraction &&
      !movingImage &&
      event.target.matches?.("[data-rich-text-input]") &&
      activeField &&
      images.get(activeField)
    )
      selectImage(activeField, null);
  });

  doc.addEventListener("click", (event) => {
    const image = event.target.closest?.("[data-information-image]");
    const field = image?.closest("[data-information-editor]");
    if (event.target.closest?.("[data-rich-text-input] a"))
      event.preventDefault();
    if (field) {
      event.preventDefault();
      image.focus();
      selectImage(field, image);
    }
    const button = event.target.closest?.("[data-information-layout-action]");
    if (!button) return;
    const owner = fieldFor(button);
    const editor = editorFor(owner);
    const action = button.dataset.informationLayoutAction;
    const range = selectedRange(editor) || ranges.get(editor);
    const error = errorFor(owner);
    error.textContent = "";
    if (action === "image") {
      if (range) ranges.set(editor, range);
      owner.querySelector(":scope > [data-information-image-file]").click();
    } else if (action === "remove-image") {
      images.get(owner)?.remove();
      selectImage(owner, null);
      editor.focus();
      changed(editor);
    } else if (action === "move-image") {
      const image = images.get(owner);
      if (!image?.isConnected) return;
      movingImage = { field: owner, image };
      error.textContent =
        "Choose where to move the image, or place the cursor and press Enter.";
      editor.focus();
    } else if (action === "remove-columns") {
      const anchor = range?.startContainer;
      const element = anchor?.nodeType === 1 ? anchor : anchor?.parentElement;
      const columns = element?.closest("[data-information-columns]");
      if (!columns || !editor.contains(columns)) {
        error.textContent =
          "Place the cursor in the columns you want to remove.";
        return;
      }
      const content = [...columns.children].map((column) => {
        const paragraph = doc.createElement("div");
        paragraph.append(...column.childNodes);
        return paragraph;
      });
      columns.replaceWith(...content);
      focusContent(editor, content[0]);
      changed(editor);
    } else {
      const template = doc.createElement("template");
      template.innerHTML = renderColumns(
        Array.from({ length: Number(action) }, () => []),
        true,
      );
      const block = template.content.firstElementChild;
      placeBlock(editor, block, range, false);
      const after = doc.createElement("div");
      after.append(doc.createElement("br"));
      block.after(after);
      focusContent(editor, block.firstElementChild);
      changed(editor);
    }
  });

  doc.addEventListener("change", async (event) => {
    const input = event.target;
    if (
      !input.matches?.("[data-information-image-file]") ||
      !input.files.length
    )
      return;
    const field = input.closest("[data-information-editor]");
    const editor = editorFor(field);
    const range = ranges.get(editor)?.cloneRange();
    const file = input.files[0];
    input.value = "";
    input.setAttribute("aria-busy", "true");
    const add =
      activeField === field
        ? toolbar?.querySelector('[data-information-layout-action="image"]')
        : null;
    if (add) add.disabled = true;
    try {
      let source = await readImage({ files: [file] });
      if (file.size > imageFileLimit) {
        const bitmap = await doc.defaultView.createImageBitmap(file);
        try {
          const canvas = doc.createElement("canvas");
          const context = canvas.getContext("2d");
          let scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
          do {
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            source = canvas.toDataURL("image/webp", 0.8);
            scale *= 0.7;
          } while (source.length > (imageFileLimit * 4) / 3);
        } finally {
          bitmap.close();
        }
      }
      if (!editor.isConnected) return;
      const template = doc.createElement("template");
      template.innerHTML = renderImage(
        imageInput({ source, alt: "", width: 60, position: "center" }),
        true,
      );
      const image = template.content.firstElementChild;
      placeBlock(editor, image, range, true);
      try {
        readInformation(editor, editor.hasAttribute("data-confirmation-input"));
      } catch (problem) {
        image.remove();
        throw problem;
      }
      const after = doc.createElement("div");
      after.append(doc.createElement("br"));
      image.after(after);
      selectImage(field, image);
      panelFor(field).querySelector("[data-image-width]").focus();
      changed(editor);
    } catch (problem) {
      errorFor(field).textContent = problem.message;
    } finally {
      input.removeAttribute("aria-busy");
      if (add) add.disabled = false;
    }
  });

  doc.addEventListener(
    "submit",
    (event) => {
      const pending = event.target.querySelector?.(loadingImage);
      if (!pending) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      errorFor(pending.closest("[data-information-editor]")).textContent =
        loadingMessage;
    },
    true,
  );

  function updateImage(event) {
    const control = event.target;
    const panel = control.closest?.("[data-information-image-controls]");
    if (!panel) return;
    const field = fieldFor(panel);
    if (!field) return;
    const image = images.get(field);
    if (!image?.isConnected) return;
    const img = image.querySelector("img");
    if (control.matches("[data-image-alt]")) img.alt = control.value;
    if (control.matches("[data-image-position]"))
      image.dataset.position = control.value;
    if (
      control.matches("[data-image-width]") &&
      control.validity.valid &&
      control.value
    )
      image.style.width = control.value + "%";
    if (control.matches("[data-image-link]") && event.type === "change") {
      try {
        const link = control.value.trim() ? informationLink(control.value) : "";
        const anchor = image.querySelector("a") || doc.createElement("a");
        if (link) {
          anchor.href = link;
          anchor.target = "_blank";
          anchor.rel = "noopener noreferrer";
          if (!anchor.contains(img)) anchor.append(img);
          image.append(anchor);
        } else {
          image.append(img);
          anchor.remove();
        }
        control.setCustomValidity("");
        errorFor(field).textContent = "";
      } catch (problem) {
        control.setCustomValidity(problem.message);
        errorFor(field).textContent = problem.message;
        return;
      }
    }
    changed(editorFor(field));
  }
  doc.addEventListener("input", updateImage);
  doc.addEventListener("change", updateImage);

  const viewPopup = (target) => {
    const popup = target.closest?.("[data-information-popup]");
    if (!popup || popup.closest("[data-rich-text-input]")) return false;
    showPopup?.(popup.textContent, popupFromTrigger(popup));
    return true;
  };
  doc.addEventListener("click", (event) => viewPopup(event.target));
  doc.addEventListener("keydown", (event) => {
    if (
      ["Enter", " "].includes(event.key) &&
      event.target.matches?.("[data-information-popup]")
    ) {
      event.preventDefault();
      viewPopup(event.target);
    }
  });
  doc.addEventListener("selectionchange", () => {
    const selection = doc.getSelection();
    const editor = selection?.anchorNode?.parentElement?.closest(
      "[data-rich-text-input]",
    );
    if (editor && !toolbar?.contains(doc.activeElement))
      rememberSelection(editor);
  });
  doc.addEventListener("pointerdown", (event) => {
    const format = event.target.closest("[data-information-format]");
    const field = format && fieldFor(format);
    if (field) rememberSelection(editorFor(field));
    if (
      event.target.closest(
        "[data-information-action], [data-information-layout-action], [data-information-group]",
      )
    )
      event.preventDefault();
  });
  doc.addEventListener("paste", (event) => {
    const editor = event.target.closest("[data-rich-text-input]");
    if (!editor) return;
    event.preventDefault();
    doc.execCommand(
      "insertText",
      false,
      event.clipboardData.getData("text/plain"),
    );
  });
  doc.addEventListener("keydown", (event) => {
    const input = event.target.closest("[data-information-links] input");
    if (!input || !["Enter", "Escape"].includes(event.key)) return;
    event.preventDefault();
    input
      .closest("[data-information-links]")
      .querySelector(
        `[data-information-action="${event.key === "Enter" ? "apply-link" : "cancel-link"}"]`,
      )
      .click();
  });
  doc.addEventListener("drop", (event) => {
    if (event.target.closest("[data-rich-text-input]")) event.preventDefault();
  });
  doc.addEventListener("click", (event) => {
    const button = event.target.closest("[data-information-action]");
    if (!button) return;
    event.preventDefault();
    const field = fieldFor(button);
    if (!field) return;
    const editor = field.querySelector(":scope > [data-rich-text-input]"),
      controls = field.querySelector(":scope > [data-information-links]"),
      input = controls?.querySelector("input"),
      error = field.querySelector(":scope > [data-information-error]"),
      popupControls = field.querySelector(":scope > [data-information-popups]"),
      popupInput = popupControls?.querySelector("[data-rich-text-input]");
    const action = button.dataset.informationAction;
    if (
      ![
        "bold",
        "italic",
        "underline",
        "justifyLeft",
        "justifyCenter",
        "justifyRight",
        "justifyFull",
        "link",
        "unlink",
        "apply-link",
        "cancel-link",
        "popup",
        "apply-popup",
        "cancel-popup",
        "remove-popup",
      ].includes(action)
    )
      return;
    error.textContent = "";
    if (action === "popup") {
      const range = ranges.get(editor);
      if (!range || range.collapsed || !range.toString().trim()) {
        error.textContent =
          "Highlight the words that should open the pop-up first.";
        return;
      }
      const node =
        range.startContainer.nodeType === 1
          ? range.startContainer
          : range.startContainer.parentElement;
      popupInput.innerHTML = renderInformation(
        popupRuns(popupFromTrigger(node.closest("[data-information-popup]"))),
        true,
      );
      controls.hidden = true;
      popupControls.hidden = false;
      popupInput.focus();
      return;
    }
    if (action === "cancel-popup") {
      popupControls.hidden = true;
      editor.focus();
      return;
    }
    let popupContent;
    if (action === "apply-popup") {
      if (popupControls.querySelector(loadingImage)) {
        error.textContent = loadingMessage;
        return;
      }
      try {
        popupContent = popupContentInput(readInformation(popupInput, true));
        if (!popupContent)
          throw new Error("Enter text or add an image to the pop-up.");
      } catch (problem) {
        error.textContent = problem.message;
        popupInput.focus();
        return;
      }
    }
    if (action === "link") {
      if (popupControls) popupControls.hidden = true;
      controls.hidden = false;
      input.value = "";
      input.focus();
      return;
    }
    let href;
    if (action === "apply-link") {
      try {
        href = informationLink(input.value);
      } catch (problem) {
        error.textContent = problem.message;
        input.focus();
        return;
      }
    }
    const range = restoreSelection(editor);
    if (action === "cancel-link") {
      controls.hidden = true;
      return;
    }
    if (["apply-link", "apply-popup", "remove-popup"].includes(action)) {
      if (
        !range ||
        range.collapsed ||
        !editor.contains(range.commonAncestorContainer)
      ) {
        error.textContent = "Highlight the words to format first.";
        return;
      }
      if (action === "apply-popup" || action === "remove-popup") {
        const container = range.commonAncestorContainer;
        const trigger = (
          container.nodeType === 1 ? container : container.parentElement
        ).closest("[data-information-popup]");
        if (trigger && range.toString() === trigger.textContent)
          range.selectNode(trigger);
      }
      const fragment = range.extractContents();
      for (const template of fragment.querySelectorAll("template"))
        template.remove();
      for (const node of [
        ...fragment.querySelectorAll("a,[data-information-popup]"),
      ])
        node.replaceWith(...node.childNodes);
      const wrapper = doc.createElement(action === "apply-link" ? "a" : "span");
      if (action === "apply-link") wrapper.setAttribute("href", href);
      if (action === "apply-popup") {
        wrapper.className = "information-popup";
        if (Array.isArray(popupContent)) {
          wrapper.dataset.richPopup = "";
          wrapper.dataset.informationPopup = "";
          const template = doc.createElement("template");
          template.innerHTML = renderRuns(popupContent);
          wrapper.append(template);
        } else wrapper.dataset.informationPopup = popupContent;
      }
      if (action === "remove-popup") wrapper.dataset.informationPopup = "";
      wrapper.prepend(fragment);
      range.insertNode(wrapper);
      const selection = doc.getSelection(),
        updated = doc.createRange();
      updated.selectNodeContents(wrapper);
      selection.removeAllRanges();
      selection.addRange(updated);
      ranges.set(editor, updated.cloneRange());
      controls.hidden = true;
      if (popupControls) popupControls.hidden = true;
    } else {
      doc.execCommand("styleWithCSS", false, false);
      doc.execCommand(action, false);
      rememberSelection(editor);
    }
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  });
  doc.addEventListener("change", (event) => {
    const control = event.target.closest("[data-information-format]");
    if (!control?.value) return;
    const field = fieldFor(control);
    if (!field) return;
    const editor = editorFor(field);
    const active = restoreSelection(editor) || selectedRange(editor);
    if (control.dataset.informationFormat === "fontSize") {
      const size = Number(control.value);
      if (active && informationSizes.includes(size))
        applyTextSize(editor, active, size);
    } else {
      doc.execCommand("styleWithCSS", false, false);
      doc.execCommand(control.dataset.informationFormat, false, control.value);
    }
    rememberSelection(editor);
    control.selectedIndex = 0;
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

export function eventIntroduction(event, layout = [], item = "") {
  const [details, deadline] = eventInformationParts(
    event,
    false,
    event.informationLayout,
  );
  const slots = [
    [
      "artwork",
      event.icon
        ? ui`<img class="event-icon" data-event-edit="iconUpload" src="${escape(event.icon)}" alt="Event artwork">`
        : "",
    ],
    ["title", `<h1 data-event-edit="title">${escape(event.title)}</h1>`],
    [
      "description",
      `<p class="event-details" data-event-edit="description">${escape(event.description)}</p>`,
    ],
    ["details", details],
    ["deadline", deadline],
  ];
  const items = slots
    .filter(([, markup]) => markup)
    .map(([id, markup]) => ({
      id,
      markup: layout.includes(id)
        ? markup.replace(/^(<\w+)/, `$1 data-layout-item="${id}"`)
        : markup,
    }));
  return `<section class="event-hero" data-layout="eventInformation"${item}>${order(
    items,
    layout,
  )
    .map(({ markup }) => markup)
    .join("")}</section>`;
}

export function eventPrintSummary(event) {
  return ui`<section class="event-print-summary"><h1>${escape(event.title)}</h1>${event.description ? `<p>${escape(event.description)}</p>` : ""}<h2>When</h2><p>${escape(dateLabel(event.date))}${event.time ? `<br>${escape(event.time)}` : ""}</p>${event.address ? ui`<h2>Where</h2><p>${escape(event.address)}</p>` : ""}${event.deadline ? ui`<h2>RSVP By</h2><p>${escape(dateLabel(event.deadline))}</p>` : ""}</section>`;
}

export const dateLabel = (value) =>
  value
    ? new Intl.DateTimeFormat(undefined, {
        dateStyle: "long",
        timeZone: "UTC",
      }).format(new Date(value + "T12:00:00Z"))
    : C("Date to come");

export function eventInformation(
  event,
  preview = false,
  layout = event.informationLayout,
) {
  return eventInformationParts(event, preview, layout).join("");
}

function eventInformationParts(event, preview, layout) {
  const edit = (name) =>
    preview ? 'data-host-content=""' : `data-event-edit="${name}"`;
  if (layout === "invitation") {
    const parts = event.date
      ? Object.fromEntries(
          new Intl.DateTimeFormat("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
            timeZone: "UTC",
          })
            .formatToParts(new Date(event.date + "T12:00:00Z"))
            .map((p) => [p.type, p.value]),
        )
      : null;
    const date = parts
      ? `${parts.weekday} ${parts.month} ${parts.day} ${parts.year}`
      : String(C("Date to come"));
    const deadline = event.deadline
      ? new Date(event.deadline + "T12:00:00Z")
      : null;
    const rsvp = deadline
      ? new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" })
          .format(deadline)
          .replace(/\.$/, "") +
        ". " +
        deadline.getUTCDate()
      : "";
    return [
      ui`<div class="event-meta event-information-invitation"><div class="invitation-date" ${edit("date")}>${escape(date)}</div>${event.time ? ui`<div class="invitation-time" ${edit("time")}>${escape(event.time)}</div>` : ""}${event.address ? ui`<div class="invitation-address" ${edit("eventAddress")}>${escape(event.address)}</div>` : ""}${deadline ? ui`<div class="invitation-rsvp"><span>${C("Kindly RSVP by")}</span> <span ${edit("deadline")}>${escape(rsvp)}</span></div>` : ""}</div>`,
    ];
  }
  return [
    ui`<div class="event-meta"><div><b>When</b><span ${edit("date")}>${escape(dateLabel(event.date))}</span><span ${edit("time")}>${escape(event.time)}</span></div>${event.address ? ui`<div><b>Where</b><span class="event-details" ${edit("eventAddress")}>${escape(event.address)}</span></div>` : ""}</div>`,
    event.deadline
      ? ui`<div class="event-deadline"><b>RSVP By</b><span ${edit("deadline")}>${escape(dateLabel(event.deadline))}</span></div>`
      : "",
  ];
}
