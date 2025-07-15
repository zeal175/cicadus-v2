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

export function isCitationTreeQuery(message) {
  if (!message || typeof message !== "string") return false;

  const lower = message.toLowerCase();

  const treeTriggers = [
    "citation tree", "citation graph", "show citation", 
    "citation map", "network of papers", "visualize citations", 
    "cited papers of", "show me what this paper cites",
    "can i see the citations", "build citation tree",
    "generate citation graph", "citation trail", "show reference structure"
  ];

  return treeTriggers.some(trigger => lower.includes(trigger));
}


// Export additional utility for direct payload classification
export function classifyPayload(payload) {
  // Check for clarification context
  const clarificationContext = payload.clarificationContext;
  const message = payload.message || "";
  const messages = payload.messages || [];
  const latestMessage = messages.length > 0 ? messages[messages.length - 1]?.content : message;

  // If this is a follow-up to a clarification request
  if (clarificationContext) {
    return {
      intent: "research",
      topic: `${clarificationContext.topic} ${latestMessage}`.trim(),
      needsClarification: false,
      isFollowUp: true,
      originalContext: clarificationContext
    };
  }

  // Check single message
  if (latestMessage) {
    if (isCitationTreeQuery(latestMessage)) return { intent: "citationTree" };
    
    if (isResearchQuery(latestMessage)) {
      // Check if the topic is too broad
      const words = latestMessage.split(/\s+/).filter(w => w.length > 2);
      const isBroad = words.length < 3 || 
                     academicSubjects.some(subject => latestMessage.toLowerCase().includes(subject.toLowerCase()));
      
      return {
        intent: "research",
        topic: latestMessage,
        needsClarification: isBroad,
        reason: isBroad ? "Topic is too broad or vague." : null
      };
    }

    return { intent: "chat" };
  }

  return { intent: "unknown" };
}
