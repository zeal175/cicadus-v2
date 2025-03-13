export function isResearchQuery(message) {
    const lowerMsg = message.toLowerCase();
    // This regex only matches if the query explicitly asks to find, search, or recommend papers/articles.
    const retrievalRegex = /\b(find|search|recommend)\s+(for\s+)?(papers|articles)\b/;
    return retrievalRegex.test(lowerMsg);
  }
  