import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { requireAuth } from "@/lib/authGuard";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;

    const { userQuery, papers } = await request.json();

    if (!userQuery) {
      return NextResponse.json({ error: "User query is required" }, { status: 400 });
    }

    if (!papers || !Array.isArray(papers) || papers.length === 0) {
      return NextResponse.json({ error: "Papers array is required" }, { status: 400 });
    }

    const model = genAI.getGenerativeModel({ model: "gemini-2.5-pro" });

    // Generate prelude
    const preludePrompt = `Based on the user's research query: "${userQuery}"

Generate a concise, engaging introduction (prelude) for presenting research papers. The prelude should:
- Acknowledge their specific research interest
- Set context for the papers they'll see
- Be conversational and helpful
- Be 1-2 sentences maximum

User query: "${userQuery}"
Number of papers found: ${papers.length}

Generate only the prelude text, no additional formatting:`;

    const preludeResult = await model.generateContent(preludePrompt);
    const prelude = preludeResult.response.text().trim();

    // Generate conclusion
    const paperTitles = papers.slice(0, 5).map(p => p.title || "Untitled").join('\n- ');
    
    const conclusionPrompt = `Based on the user's research query: "${userQuery}"

And these research papers that were found:
- ${paperTitles}

Generate a helpful conclusion that:
- Offers to dive deeper into specific aspects
- Suggests follow-up questions or areas to explore
- Relates back to their original query
- Is encouraging and supportive
- Be 1-2 sentences maximum

User query: "${userQuery}"

Generate only the conclusion text, no additional formatting:`;

    const conclusionResult = await model.generateContent(conclusionPrompt);
    const conclusion = conclusionResult.response.text().trim();

    return NextResponse.json({
      prelude,
      conclusion
    });

  } catch (error) {
    console.error("Error generating research summary:", error);
    
    // Fallback to default messages
    return NextResponse.json({
      prelude: "Here are some relevant papers I found for your research:",
      conclusion: "Would you like me to explain any specific concepts from these papers in more detail?"
    });
  }
}
