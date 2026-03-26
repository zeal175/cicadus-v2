import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { requireAuth } from "@/lib/authGuard";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

export async function POST(request) {
    try{
        const authResult = await requireAuth();
        if (authResult.error) return authResult.error;

        const { content } = await request.json();
        if(!content || typeof content !== "string") {
            return NextResponse.json(
                { error: "A valid content is required." },
                { status: 400 }
            );
        }

        // Handle simple greetings and short inputs with fallback titles
        const trimmedContent = content.trim().toLowerCase();
        const simpleInputs = {
            'hi': 'General chat',
            'hello': 'General chat', 
            'hey': 'General chat',
            'yo': 'General chat',
            'sup': 'General chat',
            'how are you': 'General Chat',
            'what is': 'Quick Question',
            'who is': 'Quick Question',
            'help': 'Help Request',
            'test': 'Test Chat'
        };

        // Check for very short inputs or common greetings
        if (trimmedContent.length <= 3 || simpleInputs[trimmedContent]) {
            const fallbackTitle = simpleInputs[trimmedContent] || 'New Chat';
            console.log("Using fallback title for simple input:", fallbackTitle);
            return NextResponse.json({ title: fallbackTitle });
        }

        // For longer, more meaningful content, use AI generation
        const prompt = `Generate a short, concise title (maximum 6 words) that summarizes the following user message.  
        Focus on the main topic or question. Return only plain text without any Markdown symbols like ** or _:

        User message: "${content}"

        Examples:
        - "What is machine learning?" → "Machine Learning Question"
        - "Help me with Python code" → "Python Programming Help"
        - "Research about climate change" → "Climate Change Research"`;
        
        const result = await model.generateContent(prompt);
        console.log("Generated content:", result.response);
        let title = (await result.response.text()).trim();
        
        // Clean up the title and ensure it's reasonable
        title = title.replace(/[*_`"]/g, ''); // Remove markdown symbols
        title = title.replace(/^["']|["']$/g, ''); // Remove quotes at start/end
        
        // Fallback if title is too long or generic
        if (title.length > 50 || title.toLowerCase().includes('summarization') || 
            title.toLowerCase().includes('ai-driven') || title.toLowerCase().includes('query')) {
            title = content.length > 30 ? content.substring(0, 30) + '...' : content;
        }
        
        console.log("Generated title:", title);
        return NextResponse.json({ title });
    } catch(error) {
        console.error("Failed to generate title:", error.message);
        // Fallback to content-based title on error
        const fallbackTitle = content && content.length > 30 ? 
            content.substring(0, 30) + '...' : 
            content || 'New Chat';
        return NextResponse.json({ title: fallbackTitle });
    }
}