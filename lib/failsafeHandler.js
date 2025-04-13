/**
 * Handles post-classification logic to determine if we need to prompt the user for clarification
 * @param {Object} classifierResult - Output from the query-classifier API
 * @param {Array<Object>} previousPapers - Array of papers (from prior response), each with a title or id
 * @returns {string|null} - A follow-up clarification prompt, or null if none needed
 */


export function getFailsafePrompt(classifierResult, previousPapers = []) {
    const { intent, needsClarification, reason } = classifierResult;
  
    if (intent === "citationTree") {
      if (previousPapers.length > 1) {
        return "Ok sure, Which one would you like the citation tree for?";
      }
  
      if (previousPapers.length === 0) {
        return "Awesome, please mention the paper title or ID you'd like to explore the citation tree for.";
      }
    }
  
    if (needsClarification && reason) {
      return reason;
    }
  
    return null;
  }
  