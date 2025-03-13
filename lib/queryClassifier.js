export function isResearchQuery(message) {
    if (!message || typeof message !== "string") {
        throw new Error("Invalid input: message must be a non-empty string");
    }
    
    const keywords = ["paper", "research", "study", "journal", "ieee", "arxiv", "semantic scholar"];
    const lowerMsg = message.toLowerCase();
    return keywords.some((keyword) => lowerMsg.includes(keyword))
}