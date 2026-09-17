/** Relays auth tokens from /auth/extension page to the background worker */
window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  const data = event.data;
  if (!data || data.type !== "CICADUS_EXTENSION_AUTH") return;
  chrome.runtime.sendMessage(data);
});
