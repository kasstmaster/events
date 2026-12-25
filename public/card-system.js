import { dateLabel } from "./event-information.js";
import { roleDefaults } from "./ui-system.js";
import { escapeMarkup as escapeCard } from "./ui-runtime.js";
export const cardKinds = ["invitation", "thank-you", "holiday"];
export const cardFieldLabels = {
  text: "Custom text",
  image: "Image",
  "household.name": "Household name",
  "event.title": "Event title",
  "event.description": "Event description",
  "event.date": "Event date",
  "event.time": "Event time",
  "event.address": "Event address",
  "event.deadline": "RSVP deadline",
  "recipient.name": "Recipient name",
  "recipient.householdName": "Invitee household name",
  "recipient.first": "Recipient first name",
  "recipient.last": "Recipient last name",
  "recipient.address": "Recipient address",
  "recipient.inviteCode": "Invitee Household ID",
  qr: "QR code",
};
export const cardFields = Object.keys(cardFieldLabels);
export const cardFonts = [
  "Georgia",
  "system-ui",
  "Arial",
  "Verdana",
  "Times New Roman",
];
export function populateField(field, context) {
  if (field.field === "text") return field.text || "";
  const value = field.field
    .split(".")
    .reduce((data, key) => data?.[key], context);
  return value === undefined || value === null || value === ""
    ? field.fallback || ""
    : String(value);
}
// The same SVG is used for editor preview, download, native sharing and printing.
export function renderCard(card, context = {}, qr = "", idPrefix = "") {
  const background = card.background
    ? `<image href="${escapeCard(card.background)}" width="${card.width}" height="${card.height}" preserveAspectRatio="xMidYMid slice"/>`
    : "";
  const prefix = escapeCard(idPrefix);
  const fields = card.elements
    .filter(
      (e) =>
        (e.field !== "qr" || card.includeQR) &&
        !(e.whenNoRSVP && context.includeRSVPCard),
    )
    .map((e) => {
      const index = card.elements.indexOf(e);
      if (e.field === "image")
        return e.image
          ? `<image data-card-element="${index}" href="${escapeCard(e.image)}" x="${e.x}" y="${e.y}" width="${e.width}" height="${e.height}" preserveAspectRatio="xMidYMid meet"/>`
          : "";
      if (e.field === "qr")
        return qr
          ? `<svg data-card-element="${index}" x="${e.x}" y="${e.y}" width="${e.width}" height="${e.height}" viewBox="0 0 120 120">${e.qrTransparent ? "" : '<rect data-qr-background="" width="120" height="120" fill="#fff"/>'}<defs><filter id="${prefix}qr-invert-${index}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="-1 0 0 0 1 0 -1 0 0 1 0 0 -1 0 1 0 0 0 1 0"/></filter><mask id="${prefix}qr-mask-${index}" maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120" style="mask-type:luminance"><image href="${escapeCard(qr)}" x="6" y="6" width="108" height="108" filter="url(#${prefix}qr-invert-${index})"/></mask></defs><rect data-qr-modules="" width="120" height="120" fill="${escapeCard(e.qrColor || "#000000")}" mask="url(#${prefix}qr-mask-${index})"/></svg>`
          : "";
      const words = cardTextLines(
        populateField(e, context),
        e.width,
        e.fontSize,
      );
      const left =
        e.align === "center"
          ? e.x - e.width / 2
          : e.align === "right"
            ? e.x - e.width
            : e.x;
      const clip = prefix + "field-" + index;
      return `<g data-card-element="${index}"><defs><clipPath id="${clip}"><rect x="${left}" y="${e.y}" width="${e.width}" height="${e.height}"/></clipPath></defs><text xml:space="preserve" style="white-space:pre" clip-path="url(#${clip})" x="${e.x}" y="${e.y + e.fontSize}" fill="${e.color}" font-family="${escapeCard(e.font)}" font-size="${e.fontSize}" font-weight="${e.bold ? "700" : "400"}" text-anchor="${e.align === "center" ? "middle" : e.align === "right" ? "end" : "start"}">${words.map((line, index) => `<tspan x="${e.x}" dy="${index ? "1.3em" : 0}">${escapeCard(line)}</tspan>`).join("")}</text></g>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${card.width}" height="${card.height}" viewBox="0 0 ${card.width} ${card.height}" role="img" aria-label="${escapeCard(card.name)}"><rect width="100%" height="100%" fill="${card.color}"/>${background}${fields}</svg>`;
}
export function downloadCardFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function drawCardPNG(
  svg,
  { width, height },
  onBlob,
  { fit = false } = {},
) {
  const image = new Image();
  image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (fit) context.drawImage(image, 0, 0, width, height);
  else context.drawImage(image, 0, 0);
  canvas.toBlob(onBlob, "image/png");
}

export function cardPNG(svg, size) {
  return new Promise((resolve, reject) => {
    drawCardPNG(svg, size, (blob) =>
      blob ? resolve(blob) : reject(new Error("Unable to export this card.")),
    ).catch(reject);
  });
}
export function newCard(name = "Untitled card") {
  return {
    name,
    kind: "invitation",
    width: 600,
    height: 800,
    color: "#fffdf9",
    background: "",
    includeQR: true,
    elements: [
      {
        id: "title",
        field: "event.title",
        text: "",
        fallback: "You’re invited",
        x: 300,
        y: 100,
        width: 450,
        height: 70,
        font: "Georgia",
        fontSize: 36,
        color: "#294d42",
        bold: false,
        align: "center",
      },
      {
        id: "details",
        field: "event.date",
        fallback: "Save the date",
        x: 300,
        y: 220,
        width: 450,
        height: 50,
        font: "Georgia",
        fontSize: 24,
        color: "#294d42",
        bold: false,
        align: "center",
      },
      {
        id: "qr",
        field: "qr",
        x: 210,
        y: 500,
        width: 180,
        height: 180,
        font: "Georgia",
        fontSize: 20,
        color: "#000000",
        bold: false,
        align: "left",
      },
    ],
  };
}

function invitationInformation(runs) {
  return (runs || [])
    .map(({ text, columns }) =>
      columns
        ? "\n" + columns.map(invitationInformation).join("\n") + "\n"
        : text || "",
    )
    .join("");
}

export function websiteInvitationCard(event, { includeQR = true } = {}) {
  const design = { ...roleDefaults, ...event.design, ...event.ui?.design };
  const width = 760;
  const innerWidth = 664;
  const elements = [];
  const color = design.textColor;
  let y = 48;
  const addText = (id, value, fontSize, font, bold = false) => {
    if (!value) return;
    font = cardFonts.includes(font) ? font : "system-ui";
    const lines = cardTextLines(value, innerWidth, fontSize);
    let chunk = [];
    let length = 0;
    const addChunk = () => {
      const height = Math.ceil(chunk.length * fontSize * 1.3);
      elements.push({
        id: id + "-" + elements.length,
        field: "text",
        text: chunk.join("\n"),
        x: width / 2,
        y,
        width: innerWidth,
        height,
        font,
        fontSize,
        color,
        bold,
        align: "center",
      });
      y += height;
      chunk = [];
      length = 0;
    };
    for (const line of lines) {
      if (length + line.length + 1 > 2900) addChunk();
      chunk.push(line);
      length += line.length + 1;
    }
    if (chunk.length) addChunk();
    y += 18;
  };
  if (event.icon) {
    const size = Math.min(360, Math.max(80, design.eventImageSize));
    elements.push({
      id: "artwork",
      field: "image",
      image: event.icon,
      x: (width - size) / 2,
      y,
      width: size,
      height: size,
      font: "system-ui",
      fontSize: 18,
      color,
      align: "left",
    });
    y += size + 24;
  }
  if (design.eventTitleVisibility !== "hide")
    addText(
      "title",
      event.title,
      Math.min(72, Math.max(28, design.titleSize)),
      design.titleFont,
      true,
    );
  const detailSize = Math.min(30, Math.max(18, design.textSize));
  addText(
    "when",
    ["When", dateLabel(event.date), event.time].filter(Boolean).join("\n"),
    detailSize,
    design.textFont,
  );
  if (event.location || event.address)
    addText(
      "where",
      ["Where", event.location, event.address].filter(Boolean).join("\n"),
      detailSize,
      design.textFont,
    );
  if (event.deadline)
    addText(
      "deadline",
      "RSVP by " + dateLabel(event.deadline),
      detailSize,
      design.textFont,
    );
  addText(
    "information",
    invitationInformation(event.information).trim(),
    detailSize,
    design.textFont,
  );
  if (includeQR) {
    elements.push({
      ...newCard().elements.find(({ field }) => field === "qr"),
      x: 290,
      y,
    });
    y += 180;
  }
  const height = Math.max(600, Math.ceil(y + 30));
  if (height > 2400)
    throw new Error(
      "The Information text is too long for a single invitation card.",
    );
  return {
    name: event.title,
    kind: "invitation",
    event: event.id,
    width,
    height,
    color: design.container,
    background: design.containerImage,
    includeQR,
    elements,
  };
}

export function cardTextLines(text, width, fontSize) {
  const limit = Math.max(1, Math.floor(width / (fontSize * 0.55))),
    lines = [];
  for (const paragraph of String(text).split("\n")) {
    if (!paragraph) {
      lines.push("");
      continue;
    }
    let remaining = [...paragraph];
    while (remaining.length > limit) {
      let at = remaining.lastIndexOf(" ", limit);
      if (at <= 0 || !remaining.slice(0, at).join("").trim()) at = limit;
      const line = remaining.slice(0, at).join("");
      lines.push(line);
      remaining = remaining.slice(
        at + (remaining[at] === " " && line.trim() ? 1 : 0),
      );
    }
    lines.push(remaining.join(""));
  }
  return lines;
}

export function cardBounds(element) {
  const offset = ["qr", "image"].includes(element.field)
    ? 0
    : element.align === "center"
      ? element.width / 2
      : element.align === "right"
        ? element.width
        : 0;
  return {
    left: element.x - offset,
    top: element.y,
    width: element.width,
    height: element.height,
    offset,
  };
}
export function snapCardElement(element, canvas, tolerance = 12) {
  const bounds = cardBounds(element),
    guides = {};
  const snap = (value, size, total, axis) => {
    const candidates = [0, (total - size) / 2, total - size];
    const nearest = candidates.reduce((a, b) =>
      Math.abs(b - value) < Math.abs(a - value) ? b : a,
    );
    if (Math.abs(nearest - value) <= tolerance) {
      value = nearest;
      guides[axis] =
        nearest === 0 ? 0 : nearest === total - size ? total : total / 2;
    }
    return Math.max(0, Math.min(Math.max(0, total - size), value));
  };
  element.x =
    snap(bounds.left, bounds.width, canvas.width, "x") + bounds.offset;
  element.y = snap(bounds.top, bounds.height, canvas.height, "y");
  return guides;
}

export { escapeCard };

export function printCardDocument(markup) {
  const frame = document.createElement("iframe");
  frame.className = "print-frame";
  document.body.append(frame);
  frame.contentDocument.open();
  frame.contentDocument.write(markup);
  frame.contentDocument.close();
  frame.contentWindow.focus();
  frame.contentWindow.print();
  setTimeout(() => frame.remove(), 60000);
}
