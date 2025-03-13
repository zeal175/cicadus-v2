export function generateResponse(papers, originalTopic) {
    if (!papers || papers.length === 0) {
      return `No results found for "${originalTopic}".`;
    }
  
    const lowerTopic = originalTopic.toLowerCase();
    const exactMatch = papers.find(
      (p) => p.title && p.title.toLowerCase() === lowerTopic
    );
  
    if (exactMatch) {
      return `Exact match found: "${exactMatch.title}" (DOI: ${exactMatch.doi || "N/A"})`;
    }
  
    const suggestions = papers.slice(0, 5).map((p) => {
      return `- ${p.title} (DOI: ${p.doi || "N/A"})`;
    });
  
    return `No exact match. Here are some similar papers:\n${suggestions.join("\n")}`;
  }
  