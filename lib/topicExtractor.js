import { GoogleGenerativeAI } from "@google/generative-ai";

export async function extractResearchContext(message) {
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-lite" });

  const prompt = `Analyze the following research query and extract:
1. Topic: Main research topic in 3-7 words (be concise, no sentences)
2. Field: Primary field of study (e.g., computer science, biology, physics)
3. Domain: Specific domain or subfield (e.g., AI, bioethics, quantum mechanics)
4. Confidence: Your confidence level (high/medium/low) in field and domain classification
5. Ambiguity: Note if query spans multiple fields/domains that need clarification

Query: "${message}"

Return ONLY a JSON object with these exact fields (no markdown, no code blocks):
{
  "topic": "string",
  "field": "string",
  "domain": "string",
  "confidence": "string",
  "needsClarification": boolean,
  "ambiguousFields": ["string"]
}`;

  try {
    const result = await model.generateContent(prompt);
    const response = await result.response.text();
    
    // Clean the response text by removing markdown code blocks and any extra whitespace
    const cleanedResponse = response
      .replace(/```json\n?/g, '')  // Remove ```json
      .replace(/```\n?/g, '')      // Remove closing ```
      .trim();                     // Remove extra whitespace
    
    try {
      return JSON.parse(cleanedResponse);
    } catch (parseError) {
      console.error("Failed to parse JSON response:", parseError);
      console.log("Raw response:", response);
      console.log("Cleaned response:", cleanedResponse);
      // Return a default response if parsing fails
      return {
        topic: message,
        field: null,
        domain: null,
        confidence: "low",
        needsClarification: true,
        ambiguousFields: []
      };
    }
  } catch (err) {
    console.error("Research context extraction failed:", err);
    return {
      topic: message,
      field: null,
      domain: null,
      confidence: "low",
      needsClarification: true,
      ambiguousFields: []
    };
  }
}

export async function classifyPaperIntent(title, summary, category) {
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-lite" });

  const prompt = `Classify the following paper into one of these categories:
- background: foundational knowledge or literature review
- methodology: new methods, algorithms, or approaches
- application: practical implementation of existing methods
- validation: testing or verifying existing methods
- comparison: comparing different approaches
- critique: critical analysis or limitations discussion

Paper details:
Title: ${title}
Summary: ${summary}
Category: ${category}

Return ONLY the single most appropriate category name (no extra text, no punctuation):`;

  try {
    const result = await model.generateContent(prompt);
    const response = await result.response.text();
    return response.trim().toLowerCase();
  } catch (err) {
    console.error("Paper intent classification failed:", err);
    return null;
  }
}
  