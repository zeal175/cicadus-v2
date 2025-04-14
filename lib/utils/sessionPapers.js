import { supabase } from "@/lib/supabase";
import { cachePapers } from "./paperLookup";

export async function storeSessionPapers(userId, papers) {
  if (!userId || !Array.isArray(papers)) return;
  await supabase
    .from("user_sessions")
    .upsert({ user_id: userId, papers: JSON.stringify(papers), updated_at: new Date().toISOString() });
}

export async function restoreSessionPapers(userId) {
  const { data } = await supabase
    .from("user_sessions")
    .select("papers")
    .eq("user_id", userId)
    .single();

  if (data?.papers) {
    cachePapers(JSON.parse(data.papers));
    console.log("🔁 Loaded cached papers from Supabase");
  }
}
