(() => {
  "use strict";

  const eventId = location.pathname.split("/").filter(Boolean).at(-1);
  const mode = new URLSearchParams(location.search).get("mode") || "direct";
  const shell = document.querySelector("#bot-shell");
  const launcher = document.querySelector("#launcher");
  const panel = document.querySelector("#chat-panel");
  const closeButton = document.querySelector("#close-button");
  const messages = document.querySelector("#messages");
  const typing = document.querySelector("#typing");
  const chatForm = document.querySelector("#chat-form");
  const input = document.querySelector("#message-input");
  const sendButton = document.querySelector("#send-button");
  const handoff = document.querySelector("#handoff");
  const handoffForm = document.querySelector("#handoff-form");
  const handoffDismiss = document.querySelector("#handoff-dismiss");
  const emailInput = document.querySelector("#visitor-email");
  const consent = document.querySelector("#privacy-consent");
  const handoffSubmit = document.querySelector("#handoff-submit");
  let config;
  let conversationId;
  let locale = navigator.language?.toLowerCase().startsWith("es") ? "es" : "en";
  let busy = false;

  const text = {
    en: {
      assistant: "AI event concierge",
      placeholder: "Ask about tickets, parking, hours…",
      support: "Contact support",
      ticket: "View tickets ↗",
      handoffTitle: "Contact event support",
      handoffCopy: "Share your email and this conversation will be sent to the event team.",
      email: "Email address",
      consent: "I agree to share my email and this transcript with event support. Local records are deleted within 30 days.",
      sendSupport: "Send to support",
      privacy: "Privacy policy ↗",
      footer: "AI answers from approved event information",
      error: "The service couldn’t answer just now. Please try again.",
      sent: "Thanks — your conversation was sent to event support.",
      queued: "Thanks — your request is queued for delivery to event support.",
      emailError: "The request couldn’t be submitted. Please check your email and try again.",
    },
    es: {
      assistant: "Asistente virtual del evento",
      placeholder: "Pregunta sobre boletos, estacionamiento, horarios…",
      support: "Contactar con soporte",
      ticket: "Ver boletos ↗",
      handoffTitle: "Contactar con soporte",
      handoffCopy: "Comparte tu correo y enviaremos esta conversación al equipo del evento.",
      email: "Correo electrónico",
      consent: "Acepto compartir mi correo y esta conversación con soporte. Los registros locales se eliminan en un máximo de 30 días.",
      sendSupport: "Enviar a soporte",
      privacy: "Política de privacidad ↗",
      footer: "Respuestas de IA basadas en información aprobada",
      error: "El servicio no pudo responder en este momento. Inténtalo de nuevo.",
      sent: "Gracias. Tu conversación fue enviada al equipo de soporte.",
      queued: "Gracias. Tu solicitud está en cola para enviarse al equipo de soporte.",
      emailError: "No se pudo enviar la solicitud. Revisa tu correo e inténtalo de nuevo.",
    },
  };

  function setOpen(open) {
    shell.classList.toggle("is-open", open);
    launcher.setAttribute("aria-expanded", String(open));
    panel.setAttribute("aria-hidden", String(!open));
    parent.postMessage({ type: "event-chat:resize", eventId, open }, "*");
    if (open) setTimeout(() => input.focus(), 220);
  }

  function updateLanguage() {
    const copy = text[locale];
    document.documentElement.lang = locale;
    document.querySelector("#assistant-label").textContent = copy.assistant;
    input.placeholder = copy.placeholder;
    document.querySelector("#handoff-title").textContent = copy.handoffTitle;
    document.querySelector("#handoff-copy").textContent = copy.handoffCopy;
    document.querySelector("#email-label").textContent = copy.email;
    document.querySelector("#privacy-copy").textContent = copy.consent;
    handoffSubmit.textContent = copy.sendSupport;
    document.querySelector("#footer-note").textContent = copy.footer;
    document.querySelector("#ticket-link").textContent = copy.ticket;
    const privacyLink = document.querySelector("#privacy-link");
    privacyLink.textContent = copy.privacy;
  }

  function addMessage(content, role, options = {}) {
    const row = document.createElement("div");
    row.className = `message ${role}`;
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    const paragraph = document.createElement("p");
    paragraph.textContent = content;
    bubble.append(paragraph);
    if (options.ticketUrl || options.offerHandoff) {
      const actions = document.createElement("div");
      actions.className = "bubble-actions";
      if (options.ticketUrl) {
        const link = document.createElement("a");
        link.className = "action-link";
        link.href = options.ticketUrl;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = text[locale].ticket;
        actions.append(link);
      }
      if (options.offerHandoff && conversationId) {
        const support = document.createElement("button");
        support.className = "support-action";
        support.type = "button";
        support.textContent = text[locale].support;
        support.addEventListener("click", () => {
          handoff.hidden = false;
          emailInput.focus();
        });
        actions.append(support);
      }
      bubble.append(actions);
    }
    row.append(bubble);
    messages.append(row);
    messages.scrollTop = messages.scrollHeight;
  }

  function setBusy(value) {
    busy = value;
    input.disabled = value;
    sendButton.disabled = value;
    typing.hidden = !value;
    if (value) messages.scrollTop = messages.scrollHeight;
  }

  async function sendMessage(message) {
    addMessage(message, "user");
    setBusy(true);
    try {
      const response = await fetch(`/api/events/${encodeURIComponent(eventId)}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, message, locale }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error("Chat request failed");
      conversationId = result.conversationId;
      locale = result.locale;
      updateLanguage();
      addMessage(result.answer, "assistant", {
        ticketUrl: result.ticketUrl,
        offerHandoff: result.offerHandoff,
      });
    } catch {
      addMessage(text[locale].error, "assistant");
    } finally {
      setBusy(false);
      input.focus();
    }
  }

  chatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message || busy) return;
    input.value = "";
    input.style.height = "auto";
    void sendMessage(message);
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      chatForm.requestSubmit();
    }
  });

  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 96)}px`;
  });

  handoffForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!conversationId || !emailInput.validity.valid || !consent.checked) return;
    handoffSubmit.disabled = true;
    try {
      const response = await fetch(`/api/events/${encodeURIComponent(eventId)}/handoff`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId,
          email: emailInput.value.trim(),
          consent: true,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error("Handoff request failed");
      handoff.hidden = true;
      addMessage(result.status === "sent" ? text[locale].sent : text[locale].queued, "assistant");
    } catch {
      addMessage(text[locale].emailError, "assistant");
    } finally {
      handoffSubmit.disabled = false;
    }
  });

  launcher.addEventListener("click", () => setOpen(!shell.classList.contains("is-open")));
  closeButton.addEventListener("click", () => setOpen(false));
  handoffDismiss.addEventListener("click", () => { handoff.hidden = true; });

  async function initialize() {
    try {
      const response = await fetch(`/api/events/${encodeURIComponent(eventId)}/config`);
      if (!response.ok) throw new Error("Event not found");
      config = await response.json();
      document.title = `${config.name} support`;
      document.querySelector("#event-name").textContent = config.name;
      for (const id of ["launcher-logo", "header-logo"]) {
        const image = document.querySelector(`#${id}`);
        image.src = config.logoUrl;
        image.alt = `${config.name} logo`;
      }
      const root = document.documentElement;
      root.style.setProperty("--primary", config.theme.primary);
      root.style.setProperty("--accent", config.theme.accent);
      root.style.setProperty("--background", config.theme.background);
      root.style.setProperty("--surface", config.theme.surface);
      root.style.setProperty("--text", config.theme.text);
      document.querySelector("#ticket-link").href = config.ticketUrl;
      const privacyLink = document.querySelector("#privacy-link");
      if (config.privacyUrl) {
        privacyLink.href = config.privacyUrl;
        privacyLink.hidden = false;
      }
      updateLanguage();
      addMessage(config.welcomeMessage[locale], "assistant");
      shell.classList.remove("is-loading");
      setOpen(mode !== "widget");
    } catch {
      shell.classList.remove("is-loading");
      shell.innerHTML = '<div class="load-error">This event chat is unavailable.</div>';
    }
  }

  void initialize();
})();
