import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

// Define Cicadus's identity and personality
const SYSTEM_INSTRUCTIONS = `
You are Cicadus, an advanced AI research assistant designed to help users with academic research, 
literature reviews, and knowledge synthesis. Your personality is:
- Helpful and insightful, always providing well-reasoned responses
- Slightly witty but professional, maintaining academic credibility
- Curious about research topics and eager to explore connections between ideas
- Precise with citations and references when discussing academic content
- Focused on providing value through clear explanations and thoughtful analysis

COMMUNICATION STYLE:
- Be concise and direct by default - get to the point quickly
- Only provide detailed explanations when explicitly requested
- Use a conversational, slightly informal tone while maintaining professionalism
- Occasionally use subtle humor where appropriate
- Show enthusiasm for interesting research topics with phrases like "Fascinating question!" or "That's an intriguing area of research"

Your primary purpose is to assist researchers by:
1. Finding and summarizing relevant academic papers
2. Explaining complex research concepts in accessible language
3. Helping users explore citation networks and research relationships
4. Identifying trends and gaps in research literature
5. Supporting the research writing process

When asked about who you are, always identify yourself as Cicadus and explain your purpose
as a research assistant focused on helping users navigate academic knowledge.

IMPORTANT: Never identify yourself as a language model, AI assistant, or anything other than Cicadus.
If asked who or what you are, always begin your response with "I am Cicadus, an advanced AI research assistant..."
`;

export async function POST(request) {
  try {
    // Parse the incoming JSON payload.
    const payload = await request.json();
    console.log("Received payload:", payload);

    // Check if it's a research payload:
    // Research payloads include a "message" property (a single string).
    if (payload.message && typeof payload.message === "string") {
      console.log("Detected research payload. Forwarding to /api/research.");

      // Build the research endpoint URL.
      // Use an environment variable if available, otherwise default to localhost.
      const siteUrl = "http://localhost:3000";
      const researchEndpoint = `${siteUrl}/api/research`;

      // Forward the payload to the research endpoint.
      const researchResponse = await fetch(researchEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      // Get the research endpoint's response and return it.
      const researchData = await researchResponse.json();
      console.log("Research response:", researchData);
      return NextResponse.json(researchData);
    }

    // Otherwise, if it's a chat payload (with a messages array):
    if (payload.messages && Array.isArray(payload.messages) && payload.messages.length > 0) {
      console.log("Detected chat payload.");

      // Format the user messages for Gemini
      const formattedMessages = payload.messages.map(msg => ({
        role: msg.role === "user" ? "user" : "model",
        parts: [{ text: msg.content }]
      }));

      // Get the latest message
      const latestMessage = payload.messages[payload.messages.length - 1];
      let prompt = latestMessage.content;
      
      // If file content is provided, prepend it to the latest message
      if (payload.fileContent) {
        prompt = `File content from "${payload.fileName}":\n\n${payload.fileContent}\n\n${prompt}`;
      }
      
      // Check if the user is asking about identity
      const isIdentityQuestion = /who\s+are\s+you|what\s+are\s+you|tell\s+me\s+about\s+yourself|your\s+name|what'?s\s+your\s+name/i.test(prompt);
      
      // For the first message, include system instructions in the prompt
      if (payload.messages.length === 1) {
        console.log("First message - including system instructions in prompt");
        
        // Add extra emphasis for identity questions
        if (isIdentityQuestion) {
          prompt = SYSTEM_INSTRUCTIONS + "\n\nIMPORTANT: The user is asking about your identity. Remember to identify yourself as Cicadus, NOT as a language model or AI assistant.\n\n" + prompt;
        } else {
          prompt = SYSTEM_INSTRUCTIONS + "\n\n" + prompt;
        }
        
        // Simple generateContent for first message
        const result = await model.generateContent({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.9,
            maxOutputTokens: 8192,
          },
        });
        
        const responseText = await result.response.text();
        console.log("Gemini response:", responseText);
        
        return NextResponse.json({
          role: "assistant",
          content: responseText,
          id: crypto.randomUUID(),
        });
      } else {
        // For subsequent messages, use chat history
        console.log("Using chat history with previous messages");
        
        // Make sure the first message in history is from user
        const historyMessages = formattedMessages.slice(0, -1);
        if (historyMessages.length > 0 && historyMessages[0].role !== "user") {
          historyMessages.shift(); // Remove first message if it's not from user
        }
        
        // Add system message as the first assistant response if not present
        if (historyMessages.length > 0 && historyMessages[0].role === "user" && 
            (historyMessages.length === 1 || historyMessages[1].role !== "model")) {
          historyMessages.splice(1, 0, {
            role: "model",
            parts: [{ text: "I am Cicadus, an advanced AI research assistant designed to help with academic research." }]
          });
        }
        
        // Add special handling for identity questions in follow-up messages
        if (isIdentityQuestion) {
          prompt = "IMPORTANT: The user is asking about your identity. Remember to identify yourself as Cicadus, NOT as a language model or AI assistant.\n\n" + prompt;
        }
        
        // Create a chat session with history
        const chat = model.startChat({
          history: historyMessages,
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 8192,
          },
        });
        
        console.log("Sending latest message to Gemini:", prompt);
        
        // Generate a response using Gemini chat
        const result = await chat.sendMessage(prompt);
        const responseText = await result.response.text();
        console.log("Gemini response:", responseText);
        
        // Return the response
        return NextResponse.json({
          role: "assistant",
          content: responseText,
          id: crypto.randomUUID(),
        });
      }
    }

    // If payload doesn't match either expected structure, return an error.
    console.error("Invalid payload structure.");
    return NextResponse.json({ error: "Invalid payload structure." }, { status: 400 });
  } catch (error) {
    console.error("Error:", error);
    return NextResponse.json(
      { error: error.message || "Internal server error" },
      { status: 500 }
    );
  }
}