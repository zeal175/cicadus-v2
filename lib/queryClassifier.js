const retrievalRegex = /\b(?:find|search|recommend|get)\b.*\b(?:papers|articles)\b/;

export function isResearchQuery(message) {
  const lowerMsg = message.toLowerCase();
  return (
    lowerMsg.includes("research paper") ||
    lowerMsg.includes("i need papers") ||
    lowerMsg.includes("need papers") ||
    retrievalRegex.test(lowerMsg)
  );
}
