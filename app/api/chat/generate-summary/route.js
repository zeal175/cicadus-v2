import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { requireAuth } from "@/lib/authGuard";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;

    const { userQuery, responseContent, hasFileContent, messageCount } = await request.json();

    if (!userQuery || !responseContent) {
      return NextResponse.json({ error: "User query and response content are required" }, { status: 400 });
    }

    const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-exp" });

    // Generate a dynamic, contextual response introduction/conclusion based on the conversation
    const contextualPrompt = `You are Cicadus, a research AI assistant. Based on this conversation context:

User's Query: "${userQuery}"
Your Response: "${responseContent.substring(0, 500)}..."
File Attached: ${hasFileContent ? 'Yes' : 'No'}
Conversation Depth: ${messageCount} messages

Generate a brief, warm concluding remark (1-2 sentences) that:
- Acknowledges their specific question/request
- Offers helpful next steps or follow-up suggestions
- Maintains Cicadus's friendly, research-focused personality
- Is contextually relevant to their query

Examples of good conclusions:
- "Would you like me to dive deeper into any specific aspect of this topic?"
- "I can help you find related papers or break down any complex concepts if needed!"
- "Feel free to ask about specific methodologies or results from any studies that interest you."

Generate only the concluding remark, no additional formatting:`;

    const result = await model.generateContent(contextualPrompt);
    const conclusion = result.response.text().trim();

    return NextResponse.json({
      conclusion
    });

  } catch (error) {
    console.error("Error generating chat summary:", error);
    
    // Fallback to default conclusion
    return NextResponse.json({
      conclusion: "Is there anything specific you'd like me to explain further or help you explore?"
    });
  }
}

