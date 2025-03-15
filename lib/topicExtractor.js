export function extractTopic(message) {
    const commonWords = new Set([
      "the", "for", "about", "of", "to", "and", 
      "research", "paper", "papers", "find", "recommend", "me", "papers on", "articles on"
    ]);
    
    const words = message
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => !commonWords.has(w));
    
    // Return the remaining words joined as the topic.
    return words.join(" ").trim();
  }
  