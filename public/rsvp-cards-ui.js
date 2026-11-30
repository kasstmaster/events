import { ui, C, H } from "./ui-runtime.js";
import { topbar, tool } from "./browse-ui.js";
export function rsvpCardsUI({ state, api, button, escape, render, field }) {
  let eventId = "",
    cardId = "",
    cardDraft = null,
    includeRSVPCard = true,
    copies = 1,
    items = [],
    selected = new Set(),
    returnView = "home";
  const event = () => state.data.events?.find((e) => e.id === eventId);
  function download({ svg, width, height }, index, extension, label) {
    const save = (blob) => {
      const url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = url;
      a.download = "Gather-" + label + "-" + (index + 1) + "." + extension;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    if (extension === "svg")
      return save(new Blob([svg], { type: "image/svg+xml" }));
    const image = new Image();
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    return image.decode().then(() => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas
        .getContext("2d")
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (blob) save(blob);
      }, "image/png");
    });
  }
  return {
    open(event, card) {
      eventId = event;
      cardId = typeof card === "string" ? card : card?.id || "";
      cardDraft = typeof card === "object" ? card : null;
      copies = Math.max(
        1,
        Math.min(
          50,
          Number(document.querySelector("[name=printQuantity]")?.value || 1),
        ),
      );
      items = [];
      includeRSVPCard = true;
      selected = new Set(
        state.data.events.find((e) => e.id === event)?.invited || [],
      );
      returnView = state.view;
      state.view = "rsvp-cards";
      render();
    },
    page() {
      return ui`${topbar({ title: C("QR RSVP cards"), back: "rsvp-cards-close" })}<section class="panel"><p>${state.hostOnly ? "Choose whether to include a separate RSVP card. If you skip it, the invitation includes the invitee’s household name and ID." : "Each selected household receives a separate RSVP enclosure. Its QR opens sign-in and never authenticates the person holding the card."}</p><form data-form="rsvp-cards">${state.hostOnly ? ui`<label class="check"><input name="includeRSVPCard" type="checkbox" ${includeRSVPCard ? "checked" : ""}>${C("Include a separate RSVP card")}</label>` : ""}${state.data.guests
        .filter((g) => event()?.invited.includes(g.id))
        .map(
          (g) =>
            ui`<label class="check"><input name="recipient" type="checkbox" value="${escape(g.id)}" ${selected.has(g.id) ? "checked" : ""}>${escape([g.first, ...(g.parent ? [] : [g.last, g.suffix])].filter(Boolean).join(" "))}</label>`,
        )
        .join(
          "",
        )}<p class="form-error" role="alert"></p><button>${state.hostOnly ? C("Generate invitations") : C("Generate RSVP cards")}</button></form>${field(H("Copies per recipient"), "enclosureCopies", copies, "number", 'min="1" max="50"')}${items.length ? button("rsvp-cards-print", H(includeRSVPCard ? "Print invitations and RSVP cards" : "Print invitations")) + (includeRSVPCard ? button("rsvp-cards-print-only", H("Print RSVP cards only")) : "") : ""}<div class="grid">${items.map((item, index) => ui`<article class="panel"><h2>${escape(item.name)}</h2>${item.invitation ? ui`<div class="rsvp-enclosure-preview">${item.invitation}</div>` : ""}<div class="rsvp-enclosure-preview">${item.svg}</div>${item.invitation ? button("rsvp-invitation-svg", H("Download invitation SVG"), `data-id="${index}"`) + button("rsvp-invitation-png", H("Download invitation PNG"), `data-id="${index}"`) : ""}${button("rsvp-cards-svg", H("Download SVG"), `data-id="${index}"`)}${button("rsvp-cards-png", H("Download PNG"), `data-id="${index}"`)}</article>`).join("")}</div></section>`;
    },
    async submit(form) {
      const fields = new FormData(form);
      selected = new Set(fields.getAll("recipient"));
      includeRSVPCard = !state.hostOnly || fields.has("includeRSVPCard");
      items = (
        await api("/api/host/events/" + eventId + "/rsvp-cards", {
          method: "POST",
          version: event().version,
          data: {
            guestIds: [...selected],
            card: cardId,
            cardDraft,
            includeRSVPCard,
          },
        })
      ).cards;
      render();
    },
    async action(action, target) {
      if (action === "rsvp-cards-close") {
        state.view = returnView;
        render();
        return true;
      }
      if (
        [
          "rsvp-cards-svg",
          "rsvp-cards-png",
          "rsvp-invitation-svg",
          "rsvp-invitation-png",
        ].includes(action)
      ) {
        const index = Number(target.dataset.id);
        const item = items[index];
        const main = action.startsWith("rsvp-invitation");
        if (item)
          await download(
            main
              ? {
                  svg: item.invitation,
                  width: item.invitationWidth,
                  height: item.invitationHeight,
                }
              : item,
            index,
            action.endsWith("svg") ? "svg" : "png",
            main || item.invitationOnly ? "Invitation" : "RSVP",
          );
        return true;
      }
      if (["rsvp-cards-print", "rsvp-cards-print-only"].includes(action)) {
        copies = Math.max(
          1,
          Math.min(
            50,
            Math.floor(
              Number(
                document.querySelector("[name=enclosureCopies]")?.value ||
                  copies,
              ),
            ) || 1,
          ),
        );
        const frame = document.createElement("iframe");
        frame.className = "print-frame";
        document.body.append(frame);
        frame.contentDocument.open();
        frame.contentDocument.write(
          "<!doctype html><title>Gather RSVP cards</title><style>@page{margin:10mm}.pair{break-after:page;display:grid;justify-items:center;gap:8mm}.enclosure svg{width:100mm;max-width:100%;height:auto}.invitation svg{max-width:126mm;max-height:180mm}.pair:last-child{break-after:auto}</style>" +
            Array.from({ length: copies }, () => items)
              .flat()
              .map(
                (item) =>
                  '<section class="pair">' +
                  (action === "rsvp-cards-print" && item.invitation
                    ? '<div class="invitation">' +
                      item.invitation +
                      (item.publicInvitation
                        ? '</div></section><section class="pair">'
                        : "</div>")
                    : "") +
                  (item.invitationOnly
                    ? '<div class="invitation">'
                    : '<div class="enclosure">') +
                  item.svg +
                  "</div></section>",
              )
              .join(""),
        );
        frame.contentDocument.close();
        frame.contentWindow.focus();
        frame.contentWindow.print();
        setTimeout(() => frame.remove(), 60000);
        return true;
      }
      return false;
    },
  };
}
