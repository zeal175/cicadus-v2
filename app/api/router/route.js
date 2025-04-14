import { NextResponse } from "next/server";
import { POST as handleChat } from "@/app/api/chat/route";
import { POST as handleResearch } from "@/app/api/research/route";
import { GET as handleCitationTree } from "@/app/api/citations/tree/route";
import { cachePapers, getSessionPaperByIndexOrTitle } from "@/lib/utils/paperLookup";
import { storeSessionPapers, restoreSessionPapers } from "@/lib/utils/sessionPapers";
import { supabase } from "@/lib/supabase";

export async function POST(request) {
  try {
    const payload = await request.json();
    const message = payload?.message || payload?.messages?.slice(-1)[0]?.content;
    const userId = payload?.user?.id || payload?.user_id || null;

    if (!message) {
      return NextResponse.json({ error: "No message provided." }, { status: 400 });
    }

    // 1️⃣ Restore cached papers if user session exists
    const {
      data: { user },
      error: authError
    } = await supabase.auth.getUser();

    if (user) {
      console.log("🔑 Authenticated user:", user.id);
      await restoreSessionPapers(user.id);
    } else {
      console.log("⚠️ No user session found — fallback to in-memory only");
    }

    // 2️⃣ Cache retrieved papers (if present in payload)
    if (payload?.retrievedPapers && Array.isArray(payload.retrievedPapers)) {
      await cachePapers(payload.retrievedPapers, userId);
      if (userId) await storeSessionPapers(userId, payload.retrievedPapers);
      console.log("📦 Papers cached in memory (and persisted)");
    }

    // 3️⃣ Classify intent
    const classifierRes = await fetch(`${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/api/query-classifier`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message })
    });

    let parsedClassifier;
    try {
      const raw = await classifierRes.text();
      parsedClassifier = JSON.parse(raw);
    } catch (err) {
      console.error("Classifier parse failed:", err);
      return NextResponse.json({
        role: "assistant",
        content: "Could not classify your query.",
        id: crypto.randomUUID(),
      });
    }

    const { intent, topic, needsClarification } = parsedClassifier;

    // 🔬 RESEARCH MODE
    if (intent === "research") {
      if (needsClarification) {
        return NextResponse.json({
          role: "assistant",
          content: "Could you please clarify the research topic you're interested in?",
          intent,
          id: crypto.randomUUID()
        });
      }

      const req = new Request("http://localhost/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          topic,
          needsClarification,
          fileContent: payload?.fileContent || null,
          fileName: payload?.fileName || null,
        }),
      });

      const res = await handleResearch(req);
      const data = await res.json();
      return NextResponse.json({ ...data, intent });
    }

    // 🌲 CITATION TREE MODE
    if (intent === "citationTree") {
      const url = new URL("http://localhost/api/citations/tree");

      const indexMatch = message.match(/(?:first|second|third|fourth|fifth|\d+(?:st|nd|rd|th)?|\d+)/i);
      const numberMap = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 };
      const resolvedIndex = parsedClassifier.index || (indexMatch ? numberMap[indexMatch[0].toLowerCase()] || parseInt(indexMatch[0]) : null);
      if (resolvedIndex) url.searchParams.set("index", resolvedIndex);

      // Try to extract fallback title from message
      const fallbackTitle = (() => {
        const match = message.match(/["“](.+?)["”]/);
        if (match && match[1]) return match[1].trim();
        if (message.length < 200) return message.trim();
        return "";
      })();

      let cleanTitle = (topic || parsedClassifier.topic || parsedClassifier.title || fallbackTitle || "").trim();

      if ((!cleanTitle || cleanTitle.length < 8) && resolvedIndex) {
        const sessionMatch = await getSessionPaperByIndexOrTitle({ index: resolvedIndex });
        if (sessionMatch?.title) {
          cleanTitle = sessionMatch.title;
          console.log(`🧠 Recovered title from session paper [#${resolvedIndex}]:`, cleanTitle);
        } else {
          console.warn("❌ Failed to resolve paper title from cache for index", resolvedIndex);
        }
      }

      if (!cleanTitle && !resolvedIndex) {
        console.warn("❌ No valid title or index.");
      } else if (cleanTitle) {
        url.searchParams.set("title", cleanTitle);
      }

      console.log("📡 Citation Tree Final Title:", cleanTitle || "(none)");

      const req = new Request(url.toString(), { method: "GET" });
      const res = await handleCitationTree(req);
      const data = await res.json();
      const paperTitle = data.tree?.title || "your selected paper";

      return NextResponse.json({
        ...data,
        role: "assistant",
        content: `Here is the citation tree for: ${paperTitle}`,
        citationId: data.tree?.id,
        citationTree: data.tree,
        intent,
        id: crypto.randomUUID()
      });
    }

    // 💬 DEFAULT: CHAT MODE
    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const res = await handleChat(req);
    const data = await res.json();
    return NextResponse.json({ ...data, intent });

  } catch (err) {
    console.error("/api/router error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
