import { supabase } from "@/lib/supabase";

let sessionPaperCache = [];

// Store in memory + persist to Supabase
export async function cachePapers(papers = []) {
  if (!Array.isArray(papers) || !papers.length) return;
  sessionPaperCache = papers;

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    console.warn("⚠️ Cannot persist papers — user not authenticated.");
    return;
  }

  const { error } = await supabase
    .from("user_sessions")
    .upsert({
      user_id: user.id,
      papers,
      updated_at: new Date().toISOString(),
    });

  if (error) {
    console.error("❌ Failed to store session papers:", error);
  } else {
    console.log("📦 Papers persisted to Supabase");
  }
}

// Restore from Supabase into memory
export async function restoreSessionPapers() {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) return;

  const { data, error } = await supabase
    .from("user_sessions")
    .select("papers")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(1)
    .single();

  if (data?.papers?.length) {
    sessionPaperCache = data.papers;
    console.log("🔁 Restored session papers from DB.");
  }
}

// Get paper by index or fuzzy title
export async function getSessionPaperByIndexOrTitle({ index, title }) {
  // 1️⃣ Try memory cache
  if (sessionPaperCache.length) {
    if (index) return sessionPaperCache[index - 1] || null;
    if (title) {
      const lower = title.toLowerCase();
      return sessionPaperCache.find(p => p.title?.toLowerCase().includes(lower)) || null;
    }
  }

  // 2️⃣ Fallback: Supabase
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) return null;

  const { data, error } = await supabase
    .from("user_sessions")
    .select("papers")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(1)
    .single();

  if (!data?.papers?.length) return null;

  const papers = data.papers;

  if (index) return papers[index - 1] || null;
  if (title) {
    const lower = title.toLowerCase();
    return papers.find(p => p.title?.toLowerCase().includes(lower)) || null;
  }

  return null;
}
