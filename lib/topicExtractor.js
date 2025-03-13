export function extractTopic(message) {
    const commonWords = new Set(["the", "for", "about", "of", "to", "and", "research", "paper", "find"]);
    const words = message
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => !commonWords.has(w));

    return message.trim();
}