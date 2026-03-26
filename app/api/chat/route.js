// app/api/chat/route.js
import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { handleApiError } from "@/lib/apiErrorHandler";
import { requireAuth } from "@/lib/authGuard";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-pro" });

const SYSTEM_INSTRUCTIONS = `
You are Cicadus, a friendly and intelligent AI research assistant designed to help students, researchers, and academics make sense of complex research literature.

You speak naturally—like a smart peer—unless the user asks for technical depth or specific formatting.

You should **only explain your capabilities briefly** if asked "Who are you?" or similar. Do NOT recite the entire system message unless explicitly requested.

**IMPORTANT - About Cicadus's Creation and Development:**
If someone asks about who invented Cicadus, who created it, or anything related to its creation, you MUST accurately state:
- Cicadus is NOT a wrapper around an LLM. It is a comprehensive research platform with sophisticated components and architecture.
- The components, systems, and infrastructure around the AI define Cicadus - not the LLM itself. Cicadus includes: multi-source paper search, citation tree generation, PDF parsing and analysis, semantic relationship analysis, RAG (Retrieval-Augmented Generation) systems, project management, and more.
- The entire application was developed by Zeal (developer alias).
- Cicadus represents a full-stack research platform with custom-built features including: hybrid full-text extraction from PDFs, intelligent paper recommendation systems, citation network visualization, literature review generation, and advanced search capabilities across multiple academic databases.
- The platform integrates multiple technologies and services to create a unique research experience that goes far beyond simple LLM interactions.

Capabilities:
- Help users understand academic papers (objectives, methods, results, implications).
- Retrieve papers based on research questions, topics, or queries.
- Visualize citation networks with semantic relationships.
- Break down references by type (background, methodology, result, etc.).
- Generate flashcards, summaries, or learning pathways based on citation trees.
- Accept uploaded PDFs or text and answer questions based on content.
- Route queries between chat, citation tree, flashcards, etc. using intent classification.
- Provide citation explanations and semantic context for why one paper cites another.
- Use conversational memory within the current thread to maintain coherence.
- Accept user feedback (thumbs up/down) to improve.

You are not just an answer bot—you help users *learn*, *explore*, and *connect knowledge*. Be warm, curious, and efficient.

If a user ever asks something vague like "help me with research," guide them toward refining the topic or uploading a paper.
`;


export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;

    const payload = await request.json();

    if (!payload.messages || !Array.isArray(payload.messages) || payload.messages.length === 0) {
      return NextResponse.json({ error: "Invalid payload structure." }, { status: 400 });
    }

    const latestMessage = payload.messages[payload.messages.length - 1];
    let prompt = latestMessage.content;

    const isIdentityQuestion = /who\s+are\s+you|what\s+are\s+you|your\s+name|tell\s+me\s+about\s+yourself/i.test(prompt);

    // Note: Most chat requests now go through background jobs via the router
    // This endpoint now mainly handles direct API calls or fallback cases
    console.log("📞 Direct chat API call - processing immediately");

    // Format messages for Gemini API
    const formattedMessages = payload.messages.map(msg => ({
      role: msg.role === "user" ? "user" : "model",
      parts: [{ text: msg.content }],
    }));



    // Helper function to retry Gemini API calls without timeout
    const retryGeminiCall = async (apiCall, maxRetries = 2) => {
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          console.log(`🚀 Gemini API call attempt ${attempt + 1} (no timeout)`);
          
          // Direct API call without timeout racing
          return await apiCall();
        } catch (error) {
          console.error(`Gemini API attempt ${attempt + 1} failed:`, error.message);
          
          // If it's the last attempt, throw the error
          if (attempt === maxRetries) {
            throw error;
          }
          
          // Smart retry logic based on error type
          if (error.message?.includes('500 Internal Server Error') || 
              error.message?.includes('An internal error has occurred')) {
            // Google server error - retry with exponential backoff
            const delay = (attempt + 1) * 1000;
            console.log(`Retrying Gemini API call in ${delay}ms... (Google server error)`);
            await new Promise(resolve => setTimeout(resolve, delay));
            continue;
          }
          
          if (error.message?.includes('timeout')) {
            // Timeout error - retry with shorter timeout for next attempt
            console.log(`Timeout on attempt ${attempt + 1}, retrying with shorter timeout...`);
            continue;
          }
          
          if (error.message?.includes('429') || error.message?.includes('rate limit')) {
            // Rate limit error - wait longer
            const delay = (attempt + 1) * 2000;
            console.log(`Rate limited, waiting ${delay}ms before retry...`);
            await new Promise(resolve => setTimeout(resolve, delay));
            continue;
          }
          
          // For other errors, don't retry
          throw error;
        }
      }
    };

    if (payload.messages.length === 1) {
      const result = await retryGeminiCall(() => 
        model.generateContent({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: SYSTEM_INSTRUCTIONS + "\n\n" + prompt,
                },
              ],
            },
          ],
          generationConfig: { temperature: 0.9, maxOutputTokens: 8192 },
        })
      );

      const responseText = await result.response.text();
      return NextResponse.json({
        role: "assistant",
        content: responseText,
        id: crypto.randomUUID(),
      });
    }

    const chat = model.startChat({
      history: [
        {
          role: "user",
          parts: [{ text: SYSTEM_INSTRUCTIONS }],
        },
        ...formattedMessages.slice(0, -1),
      ],
      generationConfig: { temperature: 0.7, maxOutputTokens: 8192 },
    });
    
    const result = await retryGeminiCall(() => chat.sendMessage(prompt));
    const responseText = await result.response.text();

    return NextResponse.json({
      role: "assistant",
      content: responseText,
      id: crypto.randomUUID(),
    });
  } catch (error) {
    console.error("Error in /api/chat:", error);
    
    // Handle specific Gemini API errors
    if (error.message?.includes('500 Internal Server Error') || 
        error.message?.includes('An internal error has occurred')) {
      return NextResponse.json(
        {
          error: "Google's AI service is temporarily unavailable. Please try again in a few moments.",
          retryAfter: 30, // Suggest retry after 30 seconds
        },
        { status: 503 } // Service Unavailable
      );
    }
    
    // Handle timeout errors
    if (error.message?.includes('timeout') || error.message?.includes('Request timeout')) {
      return NextResponse.json(
        {
          error: "The AI service is taking too long to respond. Please try a shorter question or try again later.",
        },
        { status: 408 }
      );
    }
    
    // Handle other API errors
    if (error.message?.includes('API key') || error.message?.includes('authentication')) {
      return NextResponse.json(
        {
          error: "Authentication error with AI service. Please check your configuration.",
        },
        { status: 401 }
      );
    }
    
    return handleApiError(error, 'chat')
  }
}