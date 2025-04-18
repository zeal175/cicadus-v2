import { supabase } from "@/lib/supabase";

const memoryStore = new Map(); // In-memory fallback for unsigned users

function getSessionKey(userId, sessionId) {
  return userId || sessionId || "__anonymous__";
}

// 🧠 Cache papers in memory (always used)
export async function cachePapers(papers = [], userId = null, sessionId = null) {
  if (!Array.isArray(papers) || !papers.length) return;
  const key = getSessionKey(userId, sessionId);
  memoryStore.set(key, papers);
  console.log("📥 Papers cached in memory for:", key);
}

// 🧠 Store into Supabase (only for signed-in users)
export async function storeSessionPapers(userId, papers) {
  if (!userId || !Array.isArray(papers)) return;
  await cachePapers(papers, userId); // also cache in memory

  const { error } = await supabase
    .from("user_sessions")
    .upsert({ user_id: userId, papers, updated_at: new Date().toISOString() });

  if (error) {
    console.warn("❌ Failed to store papers in Supabase:", error);
  } else {
    console.log("📦 Session papers stored in Supabase");
  }
}

// 🔁 Restore from Supabase and memory
export async function restoreSessionPapers(userId = null, sessionId = null) {
  const key = getSessionKey(userId, sessionId);

  if (userId) {
    const { data, error } = await supabase
      .from("user_sessions")
      .select("papers")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .single();

    if (data?.papers?.length) {
      memoryStore.set(key, data.papers);
      console.log("🔁 Restored papers from Supabase → memory");
    } else {
      console.log("⚠️ No Supabase session found. Falling back to memory.");
    }
  }
}

// 🔍 Get by index or fuzzy title
export async function getSessionPaperByIndexOrTitle({ index, title, userId = null, sessionId = null }) {
  const normalize = (str) => str?.toLowerCase().replace(/[^\w\s]/g, "").trim();
  const normalizedTitle = normalize(title);
  const key = getSessionKey(userId, sessionId);
  const papers = memoryStore.get(key);

  if (!papers?.length) return null;

  console.log("📄 Available papers:", papers.map((p, i) => `${i + 1}: ${p.title}`));

  if (index) return papers[index - 1] || null;

  if (normalizedTitle) {
    const match = papers.find(p =>
      normalize(p.title).includes(normalizedTitle)
    );
    if (match) {
      console.log("✅ Fuzzy match:", match.title);
      return match;
    }
  }

  return null;
}
