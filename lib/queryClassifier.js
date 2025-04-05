// Enhanced regex pattern with more precise matching
const retrievalRegex = /\b(?:find|search|recommend|get|suggest|show|fetch|look\s+for|give\s+me|need|want|explore|help\s+me\s+with)\b.*\b(?:papers?|articles?|journals?|studies|research|publications?|literature|citations?|references?|doi|arxiv)\b/;

// Academic subject areas to improve context detection
const academicSubjects = [
  "biology", "physics", "chemistry", "psychology", "sociology", 
  "economics", "mathematics", "computer science", "medicine", 
  "engineering", "linguistics", "philosophy", "history", 
  "neuroscience", "artificial intelligence", "machine learning"
];

export function isResearchQuery(message) {
  if (!message || typeof message !== 'string') return false;
  
  const lowerMsg = message.toLowerCase();
  
  // Fast path: check for obvious research indicators first
  if (lowerMsg.includes("doi:") || 
      lowerMsg.includes("arxiv:") || 
      /\b10\.\d{4,}\/\S+\b/.test(lowerMsg)) {
    return true;
  }

  // Common research-seeking phrases - prioritized by specificity
  const researchPhrases = [
    // High confidence phrases (very specific to research)
    "systematic review", "meta-analysis", "literature review",
    "citation network", "bibliometric analysis", "academic database",
    "peer-reviewed", "journal article", "scholarly publication",
    
    // Medium confidence phrases
    "research paper", "academic papers", "scientific articles",
    "review papers", "survey papers", "recent studies",
    "latest research", "relevant papers on",
    
    // Lower confidence phrases that need context
    "papers about", "studies about", "articles about",
    "research about", "literature on", "background study on"
  ];

  // Check against high-confidence phrases first
  for (let i = 0; i < 9; i++) {
    if (lowerMsg.includes(researchPhrases[i])) return true;
  }
  
  // Check for academic subject context
  const hasAcademicContext = academicSubjects.some(subject => 
    lowerMsg.includes(subject)
  );
  
  // If we have academic context, check medium confidence phrases
  if (hasAcademicContext) {
    for (let i = 9; i < 17; i++) {
      if (lowerMsg.includes(researchPhrases[i])) return true;
    }
  }
  
  // Check regex pattern
  if (retrievalRegex.test(lowerMsg)) {
    // Additional context check for ambiguous matches
    return hasAcademicContext || 
           lowerMsg.length > 50 || // Longer queries tend to be research-oriented
           /\b(?:phd|thesis|dissertation|professor|researcher)\b/.test(lowerMsg);
  }
  
  // Check remaining phrases with lower confidence
  return researchPhrases.slice(17).some(phrase => lowerMsg.includes(phrase)) && hasAcademicContext;
}

// Export additional utility for direct payload classification
export function classifyPayload(payload) {
  // Check if it's a research payload with a single message string
  if (payload.message && typeof payload.message === "string") {
    return "research";
  }
  
  // Check if it's a chat payload with messages array
  if (payload.messages && Array.isArray(payload.messages) && payload.messages.length > 0) {
    // Get the latest message
    const latestMessage = payload.messages[payload.messages.length - 1];
    
    // If the latest message content suggests research, classify as research
    if (latestMessage.content && isResearchQuery(latestMessage.content)) {
      return "research";
    }
    
    return "chat";
  }
  
  // Default fallback
  return "unknown";
}