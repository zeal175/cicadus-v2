import { NextResponse } from "next/server";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { PUBLIC_DEMO_CONVERSATION_ID } from "@/lib/demo/publicDemoConfig";
import { DEFAULT_DEMO_ESSENTIAL_PAPERS, DEFAULT_DEMO_USER_QUERY } from "@/lib/demo/defaultDemoEssentialPapers";
import { runMainPipelineCitationTreeForPaper } from "@/lib/demo/runMainPipelineCitationTree";

export const maxDuration = 800;

function verifyDemoSecret(headerValue) {
  const secret = process.env.CICADUS_DEMO_EMBED_SECRET;
  if (!secret || typeof headerValue !== "string") return false;
  try {
    const a = Buffer.from(secret, "utf8");
    const b = Buffer.from(headerValue, "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function stripPdfContentDeep(value) {
  if (value == null) return value;
  if (Array.isArray(value)) return value.map(stripPdfContentDeep);
  if (typeof value !== "object") return value;
  const out = { ...value };
  delete out.pdfContent;
  delete out.pdf_content;
  for (const k of Object.keys(out)) {
    out[k] = stripPdfContentDeep(out[k]);
  }
  return out;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function hasUsableCitationTree(p) {
  const t = p?.citation_tree;
  if (t == null || typeof t !== "object") return false;
  if (t.type === "citation_tree") return true;
  return Array.isArray(t.children);
}

/**
 * POST — rebuild demo messages: user query + research JSON with essentialPapers
 * and citation_tree on each (main pipeline only).
 *
 * Header: x-cicadus-demo-secret: must equal CICADUS_DEMO_EMBED_SECRET
 * Body: {
 *   conversationId?, papers?, replaceMessages?, gapMs?, stripPdf?,
 *   forceRebuildAll?, forceRebuildIndices? — rebuild even when citation_tree is already set;
 * }
 *
 * Resume: if a run fails, the 500 body includes `papers` (same shape as input, with trees
 * on completed indices). POST again with that `papers` array to continue without redoing them.
 */
export async function POST(request) {
  try {
    const secretHeader = request.headers.get("x-cicadus-demo-secret");
    if (!verifyDemoSecret(secretHeader)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      return NextResponse.json({ error: "Supabase admin not configured" }, { status: 503 });
    }

    const body = await request.json().catch(() => ({}));
    const conversationId = body.conversationId || PUBLIC_DEMO_CONVERSATION_ID;
    const papersInput = Array.isArray(body.papers) && body.papers.length > 0
      ? body.papers
      : DEFAULT_DEMO_ESSENTIAL_PAPERS;
    const replaceMessages = body.replaceMessages !== false;
    const gapMs = Math.max(0, Number(body.gapMs) || 2500);
    const stripPdf = body.stripPdf !== false;
    const forceRebuildAll = body.forceRebuildAll === true;
    const forceRebuildSet = new Set(
      Array.isArray(body.forceRebuildIndices)
        ? body.forceRebuildIndices.map((n) => Number(n)).filter((n) => !Number.isNaN(n))
        : []
    );

    if (
      conversationId.toLowerCase() !== PUBLIC_DEMO_CONVERSATION_ID.toLowerCase()
    ) {
      return NextResponse.json(
        { error: "conversationId must match PUBLIC_DEMO_CONVERSATION_ID" },
        { status: 403 }
      );
    }

    const supabase = createClient(url, key);

    const { data: conv, error: convErr } = await supabase
      .from("conversations")
      .select("id, user_id, title")
      .eq("id", conversationId)
      .maybeSingle();

    if (convErr || !conv) {
      return NextResponse.json(
        { error: "Conversation not found — create it in the app first (same UUID)." },
        { status: 404 }
      );
    }

    const essentialPapers = papersInput.map((p) => ({
      ...p,
      accessibility: p.accessibility || "pdf-available",
      connectionType: p.connectionType || "direct",
      readingReasons: p.readingReasons || [
        "Included in the public demo to illustrate Cicadus citation graphs across disciplines.",
      ],
      actionItems: p.actionItems || [
        {
          instruction:
            "**Visualize** this paper to explore its reference network and how Cicadus surfaces relationships.",
        },
      ],
    }));

    const results = [];
    for (let i = 0; i < essentialPapers.length; i++) {
      const p = essentialPapers[i];
      const label = p.title?.slice(0, 60) || `paper ${i + 1}`;
      const forceThis = forceRebuildAll || forceRebuildSet.has(i);
      if (hasUsableCitationTree(p) && !forceThis) {
        if (stripPdf) p.citation_tree = stripPdfContentDeep(p.citation_tree);
        delete p.citationTree;
        console.log(`[demo-embed] ${i + 1}/${essentialPapers.length} ${label}… (reused citation_tree)`);
        results.push({
          index: i,
          title: p.title,
          children: p.citation_tree?.children?.length ?? 0,
          ok: true,
          reused: true,
        });
        if (i < essentialPapers.length - 1 && gapMs > 0) await sleep(gapMs);
        continue;
      }
      console.log(`[demo-embed] ${i + 1}/${essentialPapers.length} ${label}…`);
      try {
        let tree = await runMainPipelineCitationTreeForPaper(p);
        if (stripPdf) tree = stripPdfContentDeep(tree);
        p.citation_tree = tree;
        delete p.citationTree;
        results.push({
          index: i,
          title: p.title,
          children: tree?.children?.length ?? 0,
          ok: true,
          reused: false,
        });
      } catch (e) {
        console.error(`[demo-embed] failed paper ${i + 1}:`, e);
        return NextResponse.json(
          {
            error: e.message || "Tree build failed",
            partial: results,
            failedIndex: i,
            failedTitle: p.title,
            papers: essentialPapers,
            resumeHint:
              "POST again with body.papers set to this `papers` array to retry only missing trees.",
          },
          { status: 500 }
        );
      }
      if (i < essentialPapers.length - 1 && gapMs > 0) await sleep(gapMs);
    }

    const researchPayload = {
      query: DEFAULT_DEMO_USER_QUERY,
      essentialPapers,
      additionalPapers: [],
      summary: {
        title: "Cross-disciplinary demo — burden studies, physics, methods, and oncology",
        declaration:
          "This read-only demo highlights five papers spanning global health, gravitational-wave astronomy, qualitative methodology, and cancer immunotherapy biomarkers. Use “Visualize paper” on each essential item to inspect citation structure the same way as in a live Cicadus session.",
        selectionCriteria:
          "Papers were chosen to show breadth: PubMed-indexed epidemiology, arXiv physics, and journal DOIs for methods and oncology.",
        howToProceed:
          "Open each essential paper accordion and run **Visualize paper** to browse the graph. Sign in to run new searches and trees on your own corpora.",
        authority:
          "Demo snapshot; verify claims and citations against the original publications.",
      },
    };

    const userContent = body.userQuery?.trim() || DEFAULT_DEMO_USER_QUERY;
    const assistantContent = JSON.stringify(researchPayload);

    if (replaceMessages) {
      const { error: delErr } = await supabase
        .from("messages")
        .delete()
        .eq("conversation_id", conversationId);

      if (delErr) {
        console.error("[demo-embed] delete messages:", delErr);
        return NextResponse.json({ error: "Failed to clear old messages" }, { status: 500 });
      }

      const tUser = new Date().toISOString();
      const tAssistant = new Date(Date.now() + 1000).toISOString();
      const { error: insErr } = await supabase.from("messages").insert([
        {
          conversation_id: conversationId,
          user_id: conv.user_id,
          role: "user",
          content: userContent,
          created_at: tUser,
        },
        {
          conversation_id: conversationId,
          user_id: conv.user_id,
          role: "assistant",
          content: assistantContent,
          created_at: tAssistant,
        },
      ]);

      if (insErr) {
        console.error("[demo-embed] insert messages:", insErr);
        return NextResponse.json({ error: "Failed to insert messages" }, { status: 500 });
      }
    } else {
      const { data: msgs } = await supabase
        .from("messages")
        .select("id, role, content")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(5);

      const assistantRow = (msgs || []).find((m) => m.role === "assistant");
      if (!assistantRow) {
        return NextResponse.json(
          { error: "No assistant message to update; use replaceMessages: true" },
          { status: 400 }
        );
      }
      const { error: upErr } = await supabase
        .from("messages")
        .update({
          content: assistantContent,
          updated_at: new Date().toISOString(),
        })
        .eq("id", assistantRow.id);

      if (upErr) {
        return NextResponse.json({ error: "Failed to update assistant message" }, { status: 500 });
      }
    }

    const demoTitle =
      body.conversationTitle || "Cicadus demo — cross-disciplinary highlights";
    await supabase
      .from("conversations")
      .update({ title: demoTitle, updated_at: new Date().toISOString() })
      .eq("id", conversationId);

    return NextResponse.json({
      ok: true,
      conversationId,
      messageChars: assistantContent.length,
      trees: results,
    });
  } catch (e) {
    console.error("[demo-embed]", e);
    return NextResponse.json(
      { error: e.message || "Internal error" },
      { status: 500 }
    );
  }
}
