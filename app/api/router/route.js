import { NextResponse } from "next/server";
import { POST as handleChat } from "@/app/api/chat/route";
import { POST as handleResearch } from "@/app/api/research/route";
import { GET as handleCitationTree } from "@/app/api/citations/tree/route";
import { supabase } from "@/lib/supabase";
import { getPaperResults } from "@/lib/paper_search/aggregator";
import { generateClarificationQuestion } from "@/lib/failsafeHandler";

// Helper function to get the base URL for internal API calls
function getBaseUrl(request) {
  const protocol = request.headers.get('x-forwarded-proto') || 'http';
  const host = request.headers.get('host');
  
  // Use host header if available and not localhost
  if (host && !host.includes('localhost')) {
    return `${protocol}://${host}`;
  }
  
  // Try environment variable first
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    return process.env.NEXT_PUBLIC_SITE_URL;
  }
  
  // Development fallback only
  if (process.env.NODE_ENV === 'development') {
    return 'http://localhost:3000';
  }
  
  // In production, this should never happen if NEXT_PUBLIC_SITE_URL is set
  throw new Error('NEXT_PUBLIC_SITE_URL must be set in production environment');
}

export async function POST(request) {
  try {
    const payload = await request.json();
    const message = payload?.message || payload?.messages?.at(-1)?.content;

    if (!message) {
      console.warn("❌ No message provided.");
      return NextResponse.json({ error: "No message provided." }, { status: 400 });
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user?.id) {
      console.log("⚠️ No user session found — fallback to in-memory only");
    }

    console.log("📨 Incoming user message:", message);

    // Get the base URL for internal API calls
    const baseUrl = getBaseUrl(request);

    // 🎯 Intent Classification
    const classifierRes = await fetch(`${baseUrl}/api/query-classifier`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message })
    });

    const parsedClassifier = await classifierRes.json();
    const { intent, topic, title, index: classifiedIndex, needsClarification } = parsedClassifier;

    console.log("🧠 Intent detected:", intent);
    console.log("🔍 Classifier result:", parsedClassifier);

    // 🔬 Research Mode
    if (intent === "research") {
      if (needsClarification) {
        console.log("❓ Needs clarification before proceeding with research.");
        const clarificationQuestion = await generateClarificationQuestion(parsedClassifier);
        return NextResponse.json({
          role: "assistant",
          content: clarificationQuestion,
          intent,
          id: crypto.randomUUID()
        });
      }

      const researchReq = new Request(`${baseUrl}/api/research`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          topic,
          needsClarification,
          fileContent: payload?.fileContent || null,
          fileName: payload?.fileName || null,
        }),
      });

      console.log("📡 Sending to research endpoint...");
      const res = await handleResearch(researchReq);
      const data = await res.json();
      return NextResponse.json({ ...data, intent });
    }

    // 🌲 Citation Tree Mode
    if (intent === "citationTree") {
      console.log("🌳 Building citation tree...");
    
      const url = new URL(`${baseUrl}/api/citations/tree`);
    
      // 🧠 Fetch relevant papers using just the topic
      const searchTopic = topic || message; // Fallback to message if no topic
      const papers = await getPaperResults(searchTopic.trim()); // Use topic directly
      console.log("📚 Retrieved papers:", papers.map((p, i) => `${i + 1}. ${p.title}`));
    
      // If we have an arXiv paper, use it directly
      const arxivPaper = papers.find(p => p.isArxiv);
      if (arxivPaper) {
        console.log("📑 Using arXiv paper directly:", arxivPaper.id);
        
        url.searchParams.set("id", arxivPaper.id);
        url.searchParams.set("title", arxivPaper.title);
    
        console.log("🚀 Fetching citation tree with:", url.toString());
    
        const treeRes = await handleCitationTree(new Request(url.toString(), { method: "GET" }));
        const data = await treeRes.json();
    
        return NextResponse.json({
          role: "assistant",
          content: `Here is the citation tree for: ${arxivPaper.title}`,
          tree: data.tree,
          intent,
          id: crypto.randomUUID()
        });
      }
    
      // Existing fallback logic for non-arXiv papers...
      const indexMatch = message.match(/(?:first|second|third|fourth|fifth|\d+(?:st|nd|rd|th)?|\d+)/i);
      const numberMap = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 };
      const resolvedIndex =
        classifiedIndex || (indexMatch ? numberMap[indexMatch[0]?.toLowerCase()] || parseInt(indexMatch[0]) : null);
    
      let paper = resolvedIndex ? papers[resolvedIndex - 1] : null;
    
      // 🔁 Fallback: fuzzy match by title (from topic)
      if (!paper && topic) {
        paper = papers.find(p => p.title?.toLowerCase().includes(topic.toLowerCase()));
        if (paper) {
          console.log("🧠 Fallback matched by title:", paper.title);
        }
      }
    
      if (!paper) {
        console.warn("❌ Could not resolve paper from index or topic:", resolvedIndex, topic);
        return NextResponse.json({
          role: "assistant",
          content: `Couldn't find the paper. Try rephrasing your query or using a more precise title.`,
          intent,
          id: crypto.randomUUID()
        });
      }
    
      // 🔑 Extract citation ID - prioritize arXiv ID
      const extractPaperId = (paper) => {
        // If it's already an arXiv ID format, return it
        if (/^\d{4}\.\d{4,5}(?:v\d+)?$/.test(paper.id)) {
          return paper.id;
        }
        
        // Check for arXiv ID in URL
        const arxivMatch = (paper.url || "").match(/arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5}(?:v\d+)?)/);
        if (arxivMatch) {
          return arxivMatch[1];
        }

        // Check if paper.id contains arXiv ID
        const idMatch = (paper.id || "").match(/(\d{4}\.\d{4,5}(?:v\d+)?)/);
        if (idMatch) {
          return idMatch[1];
        }

        return null;
      };
    
      const cleanId = extractPaperId(paper);
      console.log("🔑 Cleaned citation ID:", cleanId);
    
      if (!cleanId) {
        console.warn("❌ Could not extract valid arXiv ID");
        return NextResponse.json({
          role: "assistant",
          content: "Could not find a valid arXiv ID for this paper. Please try with a different paper.",
          intent,
          id: crypto.randomUUID()
        });
      }
    
      // ✅ Set URL params
      url.searchParams.set("id", cleanId);
      url.searchParams.set("title", paper.title);
    
      console.log("🚀 Fetching citation tree with:", url.toString());
    
      const treeRes = await handleCitationTree(new Request(url.toString(), { method: "GET" }));
      const data = await treeRes.json();
    
      return NextResponse.json({
        role: "assistant",
        content: `Here is the citation tree for: ${arxivPaper?.title || paper.title}`,
        tree: data.tree,
        intent,
        id: crypto.randomUUID()
      });
    }
    
    // 💬 Chat Mode
    console.log("💬 Routing to chat mode...");
    const chatReq = new Request(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const chatRes = await handleChat(chatReq);
    const data = await chatRes.json();
    return NextResponse.json({ ...data, intent });

  } catch (err) {
    console.error("🔥 /api/router error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
