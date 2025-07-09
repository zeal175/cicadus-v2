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

Respond in JSON format:
{
  "topic": "string",
  "field": "string",
  "domain": "string",
  "confidence": "string",
  "needsClarification": boolean,
  "ambiguousFields": ["string"] // only if spans multiple fields
}`;

  try {
    const result = await model.generateContent(prompt);
    const response = await result.response.text();
    return JSON.parse(response.trim());
  } catch (err) {
    console.error("Research context extraction failed:", err);
    return {
      topic: message,
      field: null,
      domain: null,
      confidence: "low",
      needsClarification: true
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

Respond with just the single most appropriate category name.`;

  try {
    const result = await model.generateContent(prompt);
    return (await result.response.text()).trim().toLowerCase();
  } catch (err) {
    console.error("Paper intent classification failed:", err);
    return null;
  }
}
  