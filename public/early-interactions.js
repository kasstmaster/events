// This function is shared with the application and also emitted in the
// server-rendered document. Keep it independent of module scope.
export async function requestRecipientAccess(reference, householdID) {
  const response = await fetch("/api/public/events/" + reference + "/access", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ householdID }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Unable to open RSVP.");
  return data;
}

// Shared by first paint and hydrated event pages.
export function bindEventConfirmations() {
  if (document.gatherEventConfirmationsBound) return;
  document.gatherEventConfirmationsBound = true;
  const initialScroll = new WeakMap();
  const layouts = new WeakMap();
  const popup = "dialog:not(.inline-management)";
  const root = document.documentElement;
  let historyDialog;
  let closingPopupHistory = false;
  let confirmedAction;
  const closesOnBack = (dialog) =>
    dialog.matches?.("dialog:not(.inline-management)");
  document.addEventListener(
    "beforetoggle",
    (event) => {
      const dialog = event.target;
      if (event.newState !== "open" || !closesOnBack(dialog)) return;
      dialog.classList.add("gather-popup");
      initialScroll.set(dialog, window.scrollY);
      if (!history.state?.gatherPopup)
        history.pushState({ ...history.state, gatherPopup: true }, "");
      historyDialog = dialog;
    },
    true,
  );
  window.addEventListener(
    "popstate",
    (event) => {
      if (closingPopupHistory) {
        closingPopupHistory = false;
        const action = confirmedAction;
        confirmedAction = null;
        if (!event.state?.gatherPopup && historyDialog?.open) {
          history.pushState({ ...event.state, gatherPopup: true }, "");
          event.stopImmediatePropagation();
        } else if (action) {
          setTimeout(() => {
            if (action.isConnected) action.click();
          }, 0);
        }
        return;
      }
      if (event.state?.gatherPopup || !historyDialog?.open) return;
      const dialog = historyDialog;
      historyDialog = null;
      dialog.close();
      event.stopImmediatePropagation();
    },
    true,
  );
  document.addEventListener(
    "close",
    (event) => {
      if (event.target !== historyDialog || historyDialog.open) return;
      historyDialog = null;
      if (history.state?.gatherPopup) {
        closingPopupHistory = true;
        history.back();
      }
    },
    true,
  );

  function clearLayout(dialog) {
    const update = layouts.get(dialog);
    if (!update) return;
    layouts.delete(dialog);
    update.observer.disconnect();
    update.contentObserver.disconnect();
    window.removeEventListener("resize", update.layout);
    const usedPageScroll = dialog.classList.contains("event-popup-page-scroll");
    dialog.classList.remove("event-popup-page-scroll");
    root.style.removeProperty("--popup-background-top");
    root.style.removeProperty("--popup-page-height");
    if (usedPageScroll && dialog.isConnected) window.scrollTo(0, update.start);
  }

  document.addEventListener(
    "toggle",
    (event) => {
      const dialog = event.target;
      if (event.newState !== "open" || !dialog.open || !dialog.matches?.(popup))
        return;
      const body = dialog.querySelector(".dialog-body");
      if (!body) return;
      const start = initialScroll.get(dialog) ?? window.scrollY;
      const layout = () => {
        if (layouts.get(dialog)?.layout !== layout) return;
        if (!dialog.isConnected || !dialog.open) {
          clearLayout(dialog);
          return;
        }
        const height = [...dialog.children].reduce(
          (total, child) =>
            total + Math.max(child.scrollHeight, child.offsetHeight),
          0,
        );
        const tall = height > window.innerHeight - 32;
        const wasTall = dialog.classList.contains("event-popup-page-scroll");
        dialog.classList.toggle("event-popup-page-scroll", tall);
        if (tall) {
          root.style.setProperty("--popup-background-top", -start + "px");
          root.style.setProperty(
            "--popup-page-height",
            Math.ceil(dialog.getBoundingClientRect().height) + 32 + "px",
          );
          if (!wasTall) window.scrollTo(0, 0);
        } else if (wasTall) {
          root.style.removeProperty("--popup-background-top");
          root.style.removeProperty("--popup-page-height");
          window.scrollTo(0, start);
        }
      };
      const observer = new ResizeObserver(() => requestAnimationFrame(layout));
      const observeContent = () => {
        observer.disconnect();
        observer.observe(dialog);
        const current = dialog.querySelector(".dialog-body");
        if (current) {
          observer.observe(current);
          for (const child of current.children) observer.observe(child);
        }
      };
      const contentObserver = new MutationObserver(() => {
        observeContent();
        requestAnimationFrame(layout);
      });
      layouts.set(dialog, { observer, contentObserver, layout, start });
      observeContent();
      contentObserver.observe(dialog, { childList: true, subtree: true });
      window.addEventListener("resize", layout);
      layout();
    },
    true,
  );

  document.addEventListener(
    "close",
    (event) => {
      if (!event.target.open) clearLayout(event.target);
    },
    true,
  );

  document.addEventListener(
    "click",
    (event) => {
      const printButton = event.target.closest?.(
        "[data-print-event-confirmation]",
      );
      if (printButton) {
        const content = printButton
          .closest("dialog")
          ?.querySelector(".information-popup-content");
        if (!content) return;
        document.querySelector(".event-confirmation-print")?.remove();
        const print = content.cloneNode(true);
        print.classList.add("event-confirmation-print");
        document.body.append(print);
        window.addEventListener("afterprint", () => print.remove(), {
          once: true,
        });
        window.print();
        return;
      }
      const trigger = event.target.closest?.("[data-open-event-confirmation]");
      if (trigger) {
        trigger.nextElementSibling.showModal();
        return;
      }
      const action = event.target.closest?.("[data-confirm-event-action]");
      const dialog = action?.closest("dialog");
      if (!dialog?.open) return;
      if (
        action.matches("button[data-action]") &&
        dialog === historyDialog &&
        history.state?.gatherPopup
      ) {
        // Finish the dialog's Back navigation before a confirmed action
        // can replace that history entry with its destination page.
        event.preventDefault();
        event.stopImmediatePropagation();
        confirmedAction = action;
      }
      dialog.close();
    },
    true,
  );
}

// Runs before the first controls are parsed, even when the module download is
// slow. Full editors still use their existing handlers and authorization.
export function startEarlyInteractions(
  bindMenus,
  requestAccess,
  bindConfirmations,
  informationDialogMarkup,
) {
  bindMenus();
  bindConfirmations();
  let ready = false;
  let intent, recipient, submission;
  const reads = new Map();
  const feedback = (message) => {
    const notice = document.querySelector("#notice");
    if (notice) notice.textContent = message;
  };
  const clearIntent = () => {
    if (!intent) return;
    intent.removeAttribute("aria-busy");
    intent = null;
    reads.clear();
    feedback("");
  };
  function read(path) {
    if (reads.has(path)) return;
    // Speculative reads are scoped to the selected action and the same
    // server-validated session. The normal endpoint still authorizes them.
    reads.set(
      path,
      fetch(path, { credentials: "same-origin" }).catch(() => null),
    );
  }

  function openRecipient(target) {
    if (recipient) return;
    const template = document.querySelector("#gather-recipient-entry");
    if (!template) return;
    const [header, main] = [...template.content.cloneNode(true).children];
    const oldHeader = document.querySelector("#app > header");
    const oldMain = document.querySelector("#main");
    const returnFocus =
      target.closest("dialog[data-event-confirmation]")
        ?.previousElementSibling || target;
    recipient = { oldHeader, oldMain, header, main, target: returnFocus };
    oldHeader.replaceWith(header);
    oldMain.replaceWith(main);
    main.querySelector("input").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function openInformation(trigger) {
    const dialog = document.querySelector("#editor");
    if (!dialog || dialog.open) return;
    dialog.classList.add("centered-popup");
    dialog.innerHTML = informationDialogMarkup;
    dialog.querySelector("h2").textContent = trigger.textContent;
    const content = dialog.querySelector(".information-popup-content");
    const rich = trigger.querySelector("template");
    if (rich) content.append(rich.content.cloneNode(true));
    else content.textContent = trigger.dataset.informationPopup;
    dialog.addEventListener(
      "close",
      () => {
        dialog.classList.remove("centered-popup");
        dialog.removeAttribute("data-early-popup");
        trigger.focus({ preventScroll: true });
      },
      { once: true },
    );
    dialog.setAttribute("data-early-popup", "");
    dialog.showModal();
  }

  document.addEventListener(
    "keydown",
    (event) => {
      const trigger = event.target.closest?.(
        "#app[data-gather-initial] [data-information-popup]",
      );
      if (ready || !trigger || !["Enter", " "].includes(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      openInformation(trigger);
    },
    true,
  );

  document.addEventListener(
    "click",
    (event) => {
      if (ready || event.defaultPrevented || event.button !== 0) return;
      const information = event.target.closest?.(
        "#app[data-gather-initial] [data-information-popup]",
      );
      const close = event.target.closest?.(
        "#editor[data-early-popup] [data-action=close]",
      );
      if (information || close) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (close) close.closest("dialog").close();
        else openInformation(information);
        return;
      }
      const target = event.target.closest?.("#app [data-action]");
      const page = target?.closest("[data-gather-initial]");
      if (!page || target.matches(":disabled,[aria-disabled=true]")) return;
      if (
        target.matches("a") &&
        (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      )
        return;
      const action = target.dataset.action;
      const kind = page.dataset.gatherInitial;
      event.preventDefault();
      event.stopImmediatePropagation();

      if (action === "print") {
        window.print();
        return;
      }
      if (recipient && action === "rsvp-cancel") {
        recipient.header.replaceWith(recipient.oldHeader);
        recipient.main.replaceWith(recipient.oldMain);
        recipient.target.focus({ preventScroll: true });
        recipient = null;
        submission = null;
        feedback("");
        return;
      }
      if (
        kind === "visitor" &&
        ["rsvp", "recipient-pages-access"].includes(action)
      ) {
        clearIntent();
        openRecipient(target);
        return;
      }
      if (action === "home" || action === "open-event") {
        clearIntent();
        const url = new URL("/", location.origin);
        if (action === "open-event")
          url.searchParams.set("event", target.dataset.id);
        if (["host", "family", "admin"].includes(kind) && action === "home") {
          window.scrollTo(0, 0);
        } else {
          location.assign(url);
        }
        return;
      }
      if (intent === target) return;
      clearIntent();
      intent = target;
      target.setAttribute("aria-busy", "true");
      const label =
        target.getAttribute("aria-label") || target.textContent.trim();
      feedback(label ? "Opening " + label + "…" : "Opening…");
      if (kind === "host" || kind === "host-event") {
        if (
          [
            "addresses",
            "cards",
            "new-event",
            "event-action-cards",
            "invite-guests",
            "rsvp",
            "event-pages-manage",
            "event-roles-manage",
          ].includes(action)
        )
          read("/api/host/workspace");
        if (action === "family-workspace" || action === "settings")
          read("/api/family");
        if (action === "event-role-preview-open")
          read(
            "/api/host/events/" +
              encodeURIComponent(target.dataset.id) +
              "/role-preview",
          );
        if (action === "event-extra-page") {
          const event = target.closest("[data-event-page-owner]")?.dataset
            .eventPageOwner;
          if (event)
            read(
              "/api/host/events/" +
                encodeURIComponent(event) +
                "/pages/" +
                encodeURIComponent(target.dataset.id),
            );
        }
        if (action === "event-action-dashboard")
          read(
            "/api/host/events/" +
              encodeURIComponent(target.dataset.id) +
              "/dashboard",
          );
      }
      if (["cards", "event-action-cards", "global-defaults"].includes(action)) {
        const preload = document.createElement("link");
        preload.rel = "modulepreload";
        preload.href = "/editor-tools.js";
        document.head.append(preload);
      }
    },
    true,
  );

  document.addEventListener(
    "submit",
    (event) => {
      const form = event.target;
      if (
        ready ||
        !recipient?.main.contains(form) ||
        form.dataset.form !== "recipient-access"
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (submission?.form === form) return;
      const reference = document.querySelector("#gather-recipient-entry")
        .dataset.reference;
      if (!/^[A-Za-z0-9_-]{43}$/.test(reference)) return;
      const buttons = [...form.querySelectorAll("button")];
      const error = form.querySelector(".form-error");
      error.textContent = "";
      buttons.forEach((button) => (button.disabled = true));
      form.dataset.saving = "true";
      feedback("Checking your Household ID…");
      const pending = {
        form,
        reset() {
          delete form.dataset.saving;
          buttons.forEach((button) => (button.disabled = false));
        },
        result: requestAccess(reference, new FormData(form).get("householdID")),
      };
      submission = pending;
      pending.result
        .then(() => {
          if (!ready && submission === pending) feedback("Opening your RSVP…");
        })
        .catch((problem) => {
          if (!ready && submission === pending && form.isConnected) {
            error.textContent = problem.message;
            feedback("");
            submission = null;
            pending.reset();
          }
        });
    },
    true,
  );

  window.addEventListener(
    "error",
    (event) => {
      if (
        ready ||
        !event.target?.matches?.(
          'script[src="/app.js"],script[src="/auth-bootstrap.js"]',
        )
      )
        return;
      clearIntent();
      feedback(
        "Gather couldn’t open this control. Reload the page to try again.",
      );
    },
    true,
  );

  window.gatherEarly = {
    claim() {
      ready = true;
      const current = { intent, recipient: !!recipient, submission };
      intent?.removeAttribute("aria-busy");
      intent = null;
      recipient = null;
      submission = null;
      return current;
    },
    takeRead(path) {
      const response = reads.get(path);
      reads.delete(path);
      return response;
    },
    clearReads() {
      reads.clear();
    },
  };
}
