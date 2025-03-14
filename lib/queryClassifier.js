export function isResearchQuery(message) {
  const lowerMsg = message.toLowerCase();
  const retrievalRegex = /\b(recommend|find|search)\b.*\b(papers|articles)\b/;
  return retrievalRegex.test(lowerMsg);
}

  