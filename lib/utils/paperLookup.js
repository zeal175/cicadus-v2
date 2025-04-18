import { supabase } from "@/lib/supabase";
import { cachePapers, restoreSessionPapers, storeSessionPapers } from "./sessionPapers";

const memoryStore = new Map();

function normalize(str) {
  return str?.toLowerCase().replace(/[^\w\s]/g, "").trim();
}

function getSessionKey(userId, sessionId) {
  return userId || sessionId || "__anonymous__";
}

// 🧠 Lookup paper by index or fuzzy title from in-memory chat history
export async function getSessionPaperByIndexOrTitle({ index, title, userId, sessionId }) {
  const normalizedTitle = normalize(title);

  // 🛑 1. Bail if no index or title provided
  if (!index && !normalizedTitle) {
    console.warn("⚠️ No valid paper index or title provided for lookup.");
    return null;
  }

  // 🛑 2. Bail if no index or title provided
  if (!index && !normalizedTitle) {
    console.warn("⚠️ No valid paper index or title provided for lookup.");
    return null;
  }

  // ⏳ 3. Fallback logic (Supabase or memory store, currently disabled for safety)
  // const key = getSessionKey(userId, sessionId);
  // const cached = memoryStore.get(key);
  // if (Array.isArray(cached)) {
  //   if (typeof index === "number" && cached[index - 1]) return cached[index - 1];
  //   if (normalizedTitle) {
  //     return cached.find(p => normalize(p.title).includes(normalizedTitle));
  //   }
  // }

  return null;
}

export {
  cachePapers,
  restoreSessionPapers,
  storeSessionPapers
};
