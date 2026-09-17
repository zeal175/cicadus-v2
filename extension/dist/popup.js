import { A as APP_BASE } from './chunks/shared.js';

const authSection = document.getElementById("auth-section");
const signedInSection = document.getElementById("signed-in-section");
const userEmail = document.getElementById("user-email");
const signInBtn = document.getElementById("sign-in-btn");
const signOutBtn = document.getElementById("sign-out-btn");
const historyList = document.getElementById("history-list");
const openApp = document.getElementById("open-app");

openApp.href = APP_BASE + "/saved-papers";

async function refreshAuth() {
  const res = await chrome.runtime.sendMessage({ type: "GET_AUTH_STATE" });
  if (res?.signedIn) {
    authSection.classList.add("hidden");
    signedInSection.classList.remove("hidden");
    userEmail.textContent = res.email || "Signed in";
    loadHistory();
  } else {
    authSection.classList.remove("hidden");
    signedInSection.classList.add("hidden");
    historyList.innerHTML = `<p class="muted">Sign in to see your checked claims.</p>`;
  }
}

async function loadHistory() {
  const res = await chrome.runtime.sendMessage({ type: "GET_HISTORY", limit: 15 });
  if (!res?.ok || !res.data?.items?.length) {
    historyList.innerHTML = `<p class="muted">No claims yet. Highlight a passage on any page.</p>`;
    return;
  }

  historyList.innerHTML = "";
  res.data.items.forEach((item) => {
    const el = document.createElement("div");
    el.className = "history-item";
    const quote = document.createElement("div");
    quote.className = "history-quote";
    quote.textContent = item.quote;
    const meta = document.createElement("div");
    meta.className = "history-meta";
    const verdict = item.verdict
      ? item.verdict.charAt(0).toUpperCase() + item.verdict.slice(1)
      : "";
    meta.textContent = `Check claim${verdict ? " · " + verdict : ""} · ${new Date(item.created_at).toLocaleDateString()}`;
    const actions = document.createElement("div");
    actions.className = "history-actions";
    if (item.page_url) {
      const link = document.createElement("a");
      link.href = item.page_url;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = "Open page";
      actions.appendChild(link);
    }
    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "Remove";
    del.addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "DELETE_UNDERSTANDING", id: item.id });
      loadHistory();
    });
    actions.appendChild(del);
    el.appendChild(quote);
    el.appendChild(meta);
    el.appendChild(actions);
    historyList.appendChild(el);
  });
}

signInBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "SIGN_IN" });
});

signOutBtn.addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "SIGN_OUT" });
  refreshAuth();
});

refreshAuth();
