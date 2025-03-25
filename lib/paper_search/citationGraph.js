import { supabase } from "@/lib/supabase";

export async function buildCitationTree(paperId, depth = 3) {
  if (!paperId || depth <= 0) return null;

  const { data: researchData, error } = await supabase
    .from("research_papers")
    .select("*");

  if (error || !researchData) throw new Error("Failed to load research data");

  const normalizedId = paperId.replace("http://arxiv.org/abs/", "");
  const paperData = researchData.find(
    (paper) =>
        paper.id === normalizedId ||
        paper.doi === normalizedId ||
        paper.doi === paperId
  );

  if (!paperData) return null;

  
  

  // Continue building the tree recursively
  const children = await Promise.all(
    (paperData.references || []).map((refId) =>
      buildCitationTree(refId, depth - 1)
    )
  );

  return {
    id: paperData.id,
    title: paperData.title,
    authors: paperData.authors,
    abstract: paperData.abstract,
    year: paperData.year,
    journal: paperData.journal,
    doi: paperData.doi,
    citations: paperData.citations,
    isOptimalPath: false,
    children: children.filter(Boolean),
  };
}
