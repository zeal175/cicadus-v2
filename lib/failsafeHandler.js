import { GoogleGenerativeAI } from "@google/generative-ai";

// ⏳ Delay helper
function delay(ms) {
  return new Promise(res => setTimeout(res, ms));
}

// 🔄 Retry configuration
const RETRY_CONFIG = {
  maxRetries: 3,
  baseDelay: 1000,
  maxDelay: 8000,
  jitter: 0.1
};

// 📝 Default fallback responses
const DEFAULT_FALLBACKS = {
  queryClassifier: {
    intent: "chat",
    needsClarification: false,
    reason: "Fallback: Service temporarily unavailable"
  }
};

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-lite" });

/**
 * Creates a failsafe Gemini model instance with retries and error handling
 * @param {string} apiKey - Gemini API key
 * @param {string} modelName - Model name (e.g. 'gemini-2.0-flash')
 */
export function createFailsafeModel(apiKey, modelName = "gemini-2.0-flash-lite") {
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: modelName });

  return {
    async generateContent(prompt, options = {}) {
      const {
        maxRetries = RETRY_CONFIG.maxRetries,
        baseDelay = RETRY_CONFIG.baseDelay,
        fallbackResponse
      } = options;

      for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
          const result = await model.generateContent({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 8192,
            },
          });
          return result;
        } catch (error) {
          const isLastAttempt = attempt === maxRetries - 1;
          const isRateLimit = error.message?.includes("429");
          const isServiceUnavailable = error.message?.includes("503");

          if (isLastAttempt) {
            console.error(`💥 Gemini API failed after ${maxRetries} attempts:`, error.message);
            if (fallbackResponse) {
              console.log("⚠️ Using fallback response");
              return {
                response: {
                  text: () => JSON.stringify(fallbackResponse)
                }
              };
            }
            throw error;
          }

          if (isRateLimit || isServiceUnavailable) {
            const waitTime = Math.min(
              baseDelay * Math.pow(2, attempt) * (1 + Math.random() * RETRY_CONFIG.jitter),
              RETRY_CONFIG.maxDelay
            );
            console.warn(`⏳ Gemini API ${isRateLimit ? 'rate limited' : 'unavailable'}. Retrying in ${waitTime/1000}s...`);
            await delay(waitTime);
            continue;
          }

          throw error;
        }
      }
    }
  };
}

/**
 * Get appropriate fallback response based on the API endpoint
 * @param {string} endpoint - API endpoint name
 * @returns {Object} Fallback response object
 */
export function getFallbackResponse(endpoint) {
  return DEFAULT_FALLBACKS[endpoint] || null;
}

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

/**
 * Generates a contextual follow-up question using the LLM when clarification is needed
 * @param {Object} classifierResult - Output from the query-classifier API
 * @returns {Promise<string>} - A contextual follow-up question
 */
export async function generateClarificationQuestion(classifierResult) {
  const { intent, topic, reason } = classifierResult;
  
  const prompt = `
You are a research assistant helping to clarify a user's query.

The user's intent was classified as: ${intent}
${topic ? `The topic mentioned was: ${topic}` : ''}
The reason clarification is needed: ${reason}

Generate a single, concise follow-up question that will help clarify the user's needs.
The question should be:
1. Natural and conversational
2. Specific to the reason for clarification
3. Help guide the user to provide more precise information
4. No longer than 2 sentences

Respond with ONLY the question, no additional text or formatting.`;

  try {
    const result = await model.generateContent(prompt);
    const question = await result.response.text();
    return question.trim();
  } catch (error) {
    console.error("Failed to generate clarification question:", error);
    return "Could you please provide more details about what you're looking for?";
  }
}
  