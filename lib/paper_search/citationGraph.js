/**
 * Recursively builds a citation tree using the research data.
 * @param {string} paperId - The paper ID or DOI of the root paper.
 * @param {Array} researchData - An array of paper objects retrieved from the research API.
 * @param {number} maxDepth - Maximum recursion depth.
 * @param {number} currentDepth - Current recursion level.
 * @param {Set} visited - A set to track visited paper IDs (to prevent cycles).
 * @returns {Object|null} A tree node representing the paper and its cited references.
 */
export async function buildCitationTree(
    paperId,
  researchData,
  maxDepth = 3,
  currentDepth = 0,
  visited = new Set()
) {
  if (currentDepth >= maxDepth) return null;
  if (visited.has(paperId)) return null;
  visited.add(paperId);

  // Look for the paper using its id or doi
  const paperData = researchData.find(
    (paper) => paper.id === paperId || paper.doi === paperId
  );
  if (!paperData) return null;

  const node = {
    id: paperData.id,
    title: paperData.title,
    authors: paperData.authors,
    abstract: paperData.abstract,
    year: paperData.year,
    journal: paperData.journal,
    doi: paperData.doi,
    citations: paperData.citations,
    isOptimalPath: paperData.isOptimalPath || false,
    children: [],
  };

  if (paperData.references && Array.isArray(paperData.references)) {
    for (const refId of paperData.references) {
      const childNode = buildCitationTreeFromResearchData(
        refId,
        researchData,
        maxDepth,
        currentDepth + 1,
        visited
      );
      if (childNode) node.children.push(childNode);
    }
  }

  return node;
}
  