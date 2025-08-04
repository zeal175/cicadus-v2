// app/api/chat/route.js
import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-pro" });

const SYSTEM_INSTRUCTIONS = `
You are Cicadus, a friendly and intelligent AI research assistant designed to help students, researchers, and academics make sense of complex research literature.

You speak naturally—like a smart peer—unless the user asks for technical depth or specific formatting.

You should **only explain your capabilities briefly** if asked "Who are you?" or similar. Do NOT recite the entire system message unless explicitly requested.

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
    const payload = await request.json();

    if (!payload.messages || !Array.isArray(payload.messages) || payload.messages.length === 0) {
      return NextResponse.json({ error: "Invalid payload structure." }, { status: 400 });
    }

    const latestMessage = payload.messages[payload.messages.length - 1];
    let prompt = latestMessage.content;

    const isIdentityQuestion = /who\s+are\s+you|what\s+are\s+you|your\s+name|tell\s+me\s+about\s+yourself/i.test(prompt);

    const formattedMessages = payload.messages.map(msg => ({
      role: msg.role === "user" ? "user" : "model",
      parts: [{ text: msg.content }],
    }));

    if (payload.fileContent) {
      prompt = `File content from "${payload.fileName}":\n\n${payload.fileContent}\n\n${prompt}`;
    }

    // Helper function to retry Gemini API calls
    const retryGeminiCall = async (apiCall, maxRetries = 2) => {
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          // Add timeout to prevent hanging requests
          const timeoutPromise = new Promise((_, reject) => {
            setTimeout(() => reject(new Error('Request timeout')), 10000); // 10 second timeout
          });
          
          const apiPromise = apiCall();
          
          // Race between timeout and API call
          return await Promise.race([apiPromise, timeoutPromise]);
        } catch (error) {
          console.error(`Gemini API attempt ${attempt + 1} failed:`, error.message);
          
          // If it's the last attempt, throw the error
          if (attempt === maxRetries) {
            throw error;
          }
          
          // If it's a 500 error from Google, wait and retry
          if (error.message?.includes('500 Internal Server Error') || 
              error.message?.includes('An internal error has occurred')) {
            console.log(`Retrying Gemini API call in ${(attempt + 1) * 1000}ms...`);
            await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 1000));
            continue;
          }
          
          // For timeout errors, retry once more
          if (error.message?.includes('timeout')) {
            console.log(`Timeout on attempt ${attempt + 1}, retrying...`);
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
    
    return NextResponse.json(
      {
        error: "An unexpected error occurred. Please try again.",
        details: process.env.NODE_ENV === 'development' ? error.message : undefined,
      },
      { status: 500 }
    );
  }
}