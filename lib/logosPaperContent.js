import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const CONTENT_CHARS = 2500; // per paper — high-signal sections are denser; 2500 is enough for synthesis

/**
 * Fetch saved papers for a user (optionally filtered by ID), joined with
 * paper_summaries, paper_pages, and paper_content.
 *
 * Priority for body text:
 *   1. paper_pages rows (excludes reference sections) — most structured
 *   2. paper_content.full_text — raw extraction fallback
 *   3. citation_tree.pdfContent — last resort (stored on upload)
 */
export async function fetchPapersForLogos(userId, selectedPaperIds = []) {
  // 1. Saved papers
  let q = supabaseAdmin
    .from("saved_papers")
    .select("id, name, citation_tree")
    .eq("user_id", userId)
    .limit(60);

  if (selectedPaperIds?.length) q = q.in("id", selectedPaperIds);

  const { data: papers, error } = await q;
  if (error) throw error;
  if (!papers?.length) return [];

  const ids = papers.map((p) => p.id);

  // 2. Parallel fetch: summaries + page content + full_text content
  const [summariesRes, pagesRes, contentRes] = await Promise.all([
    supabaseAdmin
      .from("paper_summaries")
      .select("saved_paper_id, summary_text, synthesis_card")
      .in("saved_paper_id", ids),

    supabaseAdmin
      .from("paper_pages")
      .select("saved_paper_id, content, section_type, page_number")
      .in("saved_paper_id", ids)
      .neq("section_type", "references")
      .order("page_number", { ascending: true }),

    supabaseAdmin
      .from("paper_content")
      .select("saved_paper_id, full_text")
      .in("saved_paper_id", ids),
  ]);

  const summaryMap = new Map((summariesRes.data || []).map((s) => [s.saved_paper_id, s]));

  const HIGH_SIGNAL = new Set(['abstract', 'introduction', 'results', 'findings', 'discussion', 'conclusion']);

  // Group pages by paper, keeping section_type for prioritized selection
  const pageMap = new Map();
  for (const row of pagesRes.data || []) {
    if (!pageMap.has(row.saved_paper_id)) pageMap.set(row.saved_paper_id, []);
    pageMap.get(row.saved_paper_id).push({ content: row.content || "", section_type: row.section_type || "body" });
  }

  const fullTextMap = new Map((contentRes.data || []).map((c) => [c.saved_paper_id, c.full_text || ""]));

  return papers.map((p, i) => {
    const s = summaryMap.get(p.id);
    const tree = p.citation_tree || {};

    // Best available body text — prefer high-signal sections (abstract, conclusion, discussion, results)
    const allPages = pageMap.get(p.id) || [];
    const highSignalPages = allPages.filter(pg => HIGH_SIGNAL.has(pg.section_type));
    const pageSource = highSignalPages.length > 0 ? highSignalPages : allPages;
    const pageText = pageSource.map(pg => pg.content).join("\n\n");
    const bodyText = pageText.length > 300
      ? pageText
      : (fullTextMap.get(p.id) || tree.pdfContent || "");

    const authors = Array.isArray(tree.authors) ? tree.authors : [];
    const firstAuthorLastName = authors[0] ? String(authors[0]).split(" ").pop() : null;
    const inlineRef = firstAuthorLastName && tree.year
      ? `(${firstAuthorLastName}, ${tree.year})`
      : `[${i + 1}]`;

    return {
      index: i + 1,
      savedPaperId: p.id,
      title: tree.title || p.name || "Untitled",
      year: tree.year || null,
      authors,
      inlineRef,
      abstract: tree.abstract || tree.description || "",
      bodyText: bodyText.slice(0, CONTENT_CHARS),
      synthesisCard: s?.synthesis_card || null,
      summaryText: s?.summary_text || "",
    };
  });
}
