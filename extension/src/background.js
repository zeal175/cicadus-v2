import {
  DEFAULT_API_BASE,
  STORAGE_KEYS,
} from "./shared.js";

async function getApiBase() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.apiBase);
  return stored[STORAGE_KEYS.apiBase] || DEFAULT_API_BASE;
}

async function getAccessToken() {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.accessToken,
    STORAGE_KEYS.expiresAt,
  ]);
  const token = data[STORAGE_KEYS.accessToken];
  const expiresAt = data[STORAGE_KEYS.expiresAt];
  if (!token) return null;
  if (expiresAt && Date.now() / 1000 > expiresAt - 60) {
    return null;
  }
  return token;
}

export async function getAuthState() {
  const token = await getAccessToken();
  const data = await chrome.storage.local.get(STORAGE_KEYS.userEmail);
  return {
    signedIn: !!token,
    email: data[STORAGE_KEYS.userEmail] || null,
  };
}

export async function saveSession({ access_token, refresh_token, expires_at, user }) {
  await chrome.storage.local.set({
    [STORAGE_KEYS.accessToken]: access_token,
    [STORAGE_KEYS.refreshToken]: refresh_token,
    [STORAGE_KEYS.expiresAt]: expires_at,
    [STORAGE_KEYS.userEmail]: user?.email || null,
  });
}

export async function clearSession() {
  await chrome.storage.local.remove([
    STORAGE_KEYS.accessToken,
    STORAGE_KEYS.refreshToken,
    STORAGE_KEYS.expiresAt,
    STORAGE_KEYS.userEmail,
  ]);
}

export async function apiFetch(path, options = {}) {
  const apiBase = await getApiBase();
  const token = await getAccessToken();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${apiBase}${path}`, {
    ...options,
    headers,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return json;
}

export async function postUnderstand(body) {
  return apiFetch("/api/inline-understand", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function getHistory(limit = 15) {
  return apiFetch(`/api/inline-understand?limit=${limit}`);
}

export async function deleteUnderstanding(id) {
  return apiFetch(`/api/inline-understand?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function openSignIn() {
  const apiBase = await getApiBase();
  chrome.tabs.create({ url: `${apiBase}/auth/extension` });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    if (message.type === "GET_AUTH_STATE") {
      sendResponse(await getAuthState());
      return;
    }
    if (message.type === "SIGN_IN") {
      await openSignIn();
      sendResponse({ ok: true });
      return;
    }
    if (message.type === "SIGN_OUT") {
      await clearSession();
      sendResponse({ ok: true });
      return;
    }
    if (message.type === "UNDERSTAND") {
      try {
        const result = await postUnderstand(message.payload);
        sendResponse({ ok: true, result });
      } catch (err) {
        sendResponse({ ok: false, error: err.message, status: err.status });
      }
      return;
    }
    if (message.type === "GET_HISTORY") {
      try {
        const data = await getHistory(message.limit || 15);
        sendResponse({ ok: true, data });
      } catch (err) {
        sendResponse({ ok: false, error: err.message });
      }
      return;
    }
    if (message.type === "DELETE_UNDERSTANDING") {
      try {
        await deleteUnderstanding(message.id);
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({ ok: false, error: err.message });
      }
    }
  })();
  return true;
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "cicadus-understand",
    title: "Check claim with Cicadus",
    contexts: ["selection"],
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== "cicadus-understand" || !tab?.id) return;
  const text = (info.selectionText || "").trim();
  if (!text) return;
  chrome.tabs.sendMessage(tab.id, {
    type: "CONTEXT_UNDERSTAND",
    selectedText: text,
  }).catch((err) => {
    console.error("[cicadus] content script not ready:", err);
  });
});

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "CICADUS_EXTENSION_AUTH") {
    saveSession(message);
  }
});
