(() => {
  "use strict";
  const script = document.currentScript;
  if (!script) return;
  const eventId = script.dataset.event;
  if (!eventId || !/^[a-z0-9-]+$/.test(eventId)) {
    console.error("Event chatbot: data-event is missing or invalid.");
    return;
  }
  const instanceId = `event-chat-${eventId}`;
  if (document.getElementById(instanceId)) return;

  const scriptUrl = new URL(script.src, document.baseURI);
  const iframe = document.createElement("iframe");
  iframe.id = instanceId;
  iframe.src = `${scriptUrl.origin}/embed/${encodeURIComponent(eventId)}?mode=widget`;
  iframe.title = script.dataset.label || "Event support chat";
  iframe.setAttribute("aria-label", iframe.title);
  iframe.style.cssText = [
    "position:fixed",
    "right:12px",
    "bottom:12px",
    "width:78px",
    "height:78px",
    "border:0",
    "background:transparent",
    "z-index:2147483000",
    "color-scheme:normal",
    "transition:width .22s ease,height .22s ease,right .22s ease,bottom .22s ease",
  ].join(";");
  document.body.append(iframe);

  let open = false;
  function resize() {
    if (!open) {
      iframe.style.width = "78px";
      iframe.style.height = "78px";
      iframe.style.right = "12px";
      iframe.style.bottom = "12px";
      return;
    }
    if (window.innerWidth <= 520) {
      iframe.style.width = "100vw";
      iframe.style.height = "100dvh";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
    } else {
      iframe.style.width = "400px";
      iframe.style.height = "640px";
      iframe.style.right = "18px";
      iframe.style.bottom = "18px";
    }
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== scriptUrl.origin || event.source !== iframe.contentWindow) return;
    if (event.data?.type !== "event-chat:resize" || event.data.eventId !== eventId) return;
    open = Boolean(event.data.open);
    resize();
  });
  window.addEventListener("resize", resize, { passive: true });
})();
