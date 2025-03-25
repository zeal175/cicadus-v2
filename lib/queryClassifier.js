const retrievalRegex = /\b(?:find|search|recommend|get|suggest|show|fetch|look\s+for|give\s+me|need|want|explore|help\s+me\s+with)\b.*\b(?:papers?|articles?|journals?|studies|research|topics?)\b/;

export function isResearchQuery(message) {
  const lowerMsg = message.toLowerCase();

  // Common research-seeking phrases
  const researchPhrases = [
    "research paper",
    "need papers",
    "find research",
    "recommend papers",
    "suggest papers",
    "get me papers",
    "looking for research",
    "related research",
    "academic papers",
    "scientific articles",
    "i need research on",
    "literature on",
    "background study on",
    "relevant papers on",
    "topic for research",
    "review papers",
    "survey papers",
    "recent studies",
    "latest research",
    "papers about",
    "studies about",
    "articles about",
    "research about",
    "i want to read about",
    "give me research on",
    "provide articles on"
  ];

  // Check against keyword list or regex
  const matchesPhrase = researchPhrases.some(phrase => lowerMsg.includes(phrase));
  const matchesRegex = retrievalRegex.test(lowerMsg);

  return matchesPhrase || matchesRegex;
}
