function normalizeDoi(doi) {
  if (!doi) return null;
  const match = String(doi).match(/10\.\d{4,}\/[^\s"'<>]+/i);
  return match ? match[0].replace(/[).,;:]+$/, "").toLowerCase() : null;
}

function toCitationChild(ref, index) {
  const title = ref?.title || ref?.raw_text || ref?.rawText;
  if (!title) return null;

  const doi = normalizeDoi(ref.doi || ref.url);
  return {
    id: doi || ref.id || `stored-ref-${index + 1}`,
    title,
    authors: Array.isArray(ref.authors) ? ref.authors : [],
    year: ref.year || null,
    doi,
    url: ref.url || (doi ? `https://doi.org/${doi}` : null),
    venue: ref.venue || null,
    abstract: "",
    rawText: ref.raw_text || ref.rawText || "",
    source: "paper_references",
    relationship: {
      type: "reference",
      confidence: 0.6,
      method: "page_indexing",
    },
    children: [],
  };
}

export function referencesToCitationChildren(references = []) {
  return references
    .map(toCitationChild)
    .filter(Boolean);
}

export async function syncParsedReferencesToCitationTree(supabase, savedPaperId, references = []) {
  const children = referencesToCitationChildren(references);
  if (!supabase || !savedPaperId || children.length === 0) return false;

  try {
    const { data, error } = await supabase
      .from("saved_papers")
      .select("citation_tree")
      .eq("id", savedPaperId)
      .single();

    if (error) throw error;

    const currentTree = data?.citation_tree && typeof data.citation_tree === "object"
      ? data.citation_tree
      : {};

    if (Array.isArray(currentTree.children) && currentTree.children.length > 0) {
      return false;
    }

    const nextTree = {
      ...currentTree,
      children,
      metadata: {
        ...(currentTree.metadata || {}),
        referenceCount: children.length,
        referenceSource: "paper_references",
        referenceSyncStatus: "indexed",
        referenceSyncedAt: new Date().toISOString(),
      },
    };

    const { error: updateError } = await supabase
      .from("saved_papers")
      .update({
        citation_tree: nextTree,
        updated_at: new Date().toISOString(),
      })
      .eq("id", savedPaperId);

    if (updateError) throw updateError;
    return true;
  } catch (error) {
    console.warn("Could not sync parsed references to citation tree:", error?.message || error);
    return false;
  }
}
