import { supabase } from "@/lib/supabase";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

export async function POST(req) {
  try {
    const { messages, fileContent, fileName } = await req.json();
    const lastMessage = messages[messages.length - 1];

    // Prepare the prompt with file content if present
    let prompt = lastMessage.content;
    if (fileContent) {
      prompt = `File content from "${fileName}":\n\n${fileContent}\n\n${prompt || 'Please analyze this file content and provide a comprehensive summary.'}`
    }

    const result = await model.generateContent(prompt);
    const response = await result.response.text();
    
    const siteUrl = "http://localhost:3000"
    fetch(`${siteUrl}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: response, 
        messageId: null,
      }),
    }).catch((err) => {
      console.error("Embedding job error:", err);
    });

    // Return a properly formatted chat message
    return Response.json({
      role: "assistant",
      content: response,
      id: crypto.randomUUID(),
    });

  } catch (error) {
    console.error('Error:', error);
    return Response.json(
      { error: error.message },
      { status: 500 }
    );
  }
}
