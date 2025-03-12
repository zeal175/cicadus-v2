export function generateResponse(papers, originalTopic){
    if(!papers || papers.length===0){
        return `no results found for "${originalTopic}".`;
    }

    const lowerTopic = originalTopic.toLowerCase();
    const exactMatch = papers.find(
        (p) => p.title && p.title.toLowerCase() === lowerTopic
    );

    if (exactMatch) {
        return `Exact match found: "${exactMatch.title}" (DOI: ${exactMatch.doi || "N/A"})`;
    }
}