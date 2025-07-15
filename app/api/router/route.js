import { NextResponse } from "next/server";
import { POST as handleChat } from "@/app/api/chat/route";
import { POST as handleResearch } from "@/app/api/research/route";
import { GET as handleCitationTree } from "@/app/api/citations/tree/route";
import { supabase } from "@/lib/supabase";
import { getPaperResults } from "@/lib/paper_search/aggregator";
import { generateClarificationQuestion } from "@/lib/failsafeHandler";
import { getApiBaseUrl } from "@/lib/config";
import { 
  saveCitationTreeToCache,
  getPaperMetadataFromCache,
  savePaperMetadataToCache,
} from '@/lib/paper_search/paperMetadataCache';
import crypto from 'crypto'

// Timeout helper function with retry logic
const fetchWithTimeout = async (url, options = {}, timeoutMs = 30000, retries = 2) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      // For localhost development, ensure we use IPv4
      const cleanUrl = url.replace(/\/\/\[::1\]/, '//127.0.0.1');
      
      const response = await fetch(cleanUrl, {
        ...options,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      return response;
    } catch (error) {
      clearTimeout(timeoutId);
      
      // If this is the last attempt, throw the error
      if (attempt === retries) {
        if (error.name === 'AbortError') {
          throw new Error(`Request timed out after ${timeoutMs}ms`);
        }
        if (error.code === 'ECONNREFUSED') {
          throw new Error(`Connection refused - unable to connect to ${url}`);
        }
        throw error;
      }
      
      // Wait before retrying (exponential backoff)
      await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt) * 1000));
      
      // Reset timeout for retry
      const newController = new AbortController();
      const newTimeoutId = setTimeout(() => newController.abort(), timeoutMs);
      controller.signal = newController.signal;
      timeoutId = newTimeoutId;
    }
  }
};

// Note: Using centralized getApiBaseUrl from config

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
    const baseUrl = getApiBaseUrl(request);

    // 🎯 Intent Classification with timeout
    let classifierRes;
    try {
      classifierRes = await fetchWithTimeout(`${baseUrl}/api/query-classifier`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          message,
          clarificationContext: payload.clarificationContext 
        })
      }, 10000); // 10 second timeout for classification
    } catch (error) {
      console.error("❌ Query classifier timeout:", error);
      // Fallback to chat mode if classifier fails
      console.log("🔄 Falling back to chat mode due to classifier timeout");
      const chatReq = new Request(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const chatRes = await handleChat(chatReq);
      const data = await chatRes.json();
      return NextResponse.json({ ...data, intent: "chat", fallback: true });
    }

    const parsedClassifier = await classifierRes.json();
    const { 
      intent, 
      topic, 
      title, 
      index: classifiedIndex, 
      needsClarification,
      isFollowUp,
      originalContext 
    } = parsedClassifier;

    console.log("🧠 Intent detected:", intent);
    console.log("🔍 Classifier result:", parsedClassifier);

    // 🔬 Research Mode
    if (intent === "research") {
      try {
        if (needsClarification && !isFollowUp) {
          console.log("❓ Needs clarification before proceeding with research.");
          const clarificationQuestion = await generateClarificationQuestion(parsedClassifier);
          return NextResponse.json({
            role: "assistant",
            content: clarificationQuestion,
            intent,
            id: crypto.randomUUID(),
            clarificationContext: {
              topic: topic,
              originalQuery: message,
              ...parsedClassifier
            }
          });
        }

        const researchReq = new Request(`${baseUrl}/api/research`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: isFollowUp ? `${originalContext.originalQuery} ${message}` : message,
            topic: isFollowUp ? topic : undefined,
            needsClarification,
            fileContent: payload?.fileContent || null,
            fileName: payload?.fileName || null,
          }),
        });

        console.log("📡 Sending to research endpoint...");
        
        // Add timeout to research request
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 45000); // 45 second timeout
        
        const res = await handleResearch(researchReq);
        clearTimeout(timeoutId);
        
        const data = await res.json();
        return NextResponse.json({ ...data, intent });
        
      } catch (error) {
        console.error("❌ Research endpoint error:", error);
        return NextResponse.json({
          role: "assistant",
          content: "I'm having trouble processing your research request right now. Let me try a simpler approach to help you.",
          intent,
          error: true,
          id: crypto.randomUUID()
        });
      }
    }

    // 🌲 Citation Tree Mode with enhanced error handling
    if (intent === "citationTree") {
      try {
        console.log("🌳 Building citation tree...");
      
        const url = new URL(`${baseUrl}/api/citations/tree`);
      
        // 🧠 Fetch relevant papers using just the topic with timeout
        const searchTopic = topic || message;
        let papers;
        
        try {
          papers = await Promise.race([
            getPaperResults(searchTopic.trim()),
            new Promise((_, reject) => 
              setTimeout(() => reject(new Error('Paper search timeout')), 15000)
            )
          ]);
        } catch (error) {
          console.error("❌ Paper search failed:", error);
          return NextResponse.json({
            role: "assistant",
            content: "I'm having trouble finding papers right now. Please try rephrasing your query or try again later.",
            intent,
            error: true,
            id: crypto.randomUUID()
          });
        }
        
        console.log("📚 Retrieved papers:", papers.map((p, i) => `${i + 1}. ${p.title}`));
      
        // If we have an arXiv paper, use it directly
        const arxivPaper = papers.find(p => p.isArxiv);
        if (arxivPaper) {
          console.log("📑 Using arXiv paper directly:", arxivPaper.id);
          
          url.searchParams.set("id", arxivPaper.id);
          url.searchParams.set("title", arxivPaper.title);
      
          console.log("🚀 Fetching citation tree with:", url.toString());
      
          try {
            const treeRes = await Promise.race([
              fetch(url.toString(), {
                method: "GET",
                headers: { 
                  "Cache-Control": "no-store",
                  "Accept": "application/json"
                },
                credentials: 'include'
              }),
              new Promise((_, reject) => 
                setTimeout(() => reject(new Error('Citation tree timeout')), 180000)
              )
            ]);

            // Check if we got redirected to login
            if (treeRes.redirected && treeRes.url.includes('/login')) {
              return NextResponse.json({
                role: "assistant",
                content: "I apologize, but you need to be logged in to analyze citation trees. Would you like me to help you with something else?",
                error: true,
                errorType: "auth",
                id: crypto.randomUUID()
              });
            }
            
            if (!treeRes.ok) {
              const errorText = await treeRes.text();
              console.error("❌ Citation tree API error:", {
                status: treeRes.status,
                statusText: treeRes.statusText,
                body: errorText
              });
              
              throw new Error(`Citation tree API error: ${treeRes.status} ${treeRes.statusText}`);
            }

            // Check content type
            const contentType = treeRes.headers.get("content-type");
            if (!contentType || !contentType.includes("application/json")) {
              const body = await treeRes.text();
              console.error("❌ Invalid content type from citation tree API:", {
                contentType,
                body: body.substring(0, 200) + "..."
              });
              throw new Error("Invalid response format from citation tree API");
            }
            
            const data = await treeRes.json();
            
            if (!data.tree) {
              console.error("❌ Missing tree data in response:", data);
              throw new Error("Invalid tree data in response");
            }

            return NextResponse.json({
              role: "assistant",
              content: `Here is the citation tree for: ${arxivPaper.title}`,
              tree: data.tree,
              relationshipStats: data.relationshipStats,
              intent,
              id: crypto.randomUUID()
            });
          } catch (treeError) {
            console.error("❌ Citation tree generation failed:", treeError);
            
            // Check if it's a timeout error
            if (treeError.message.includes('timeout')) {
              return NextResponse.json({
                role: "assistant",
                content: `I found the paper "${arxivPaper.title}" but the citation analysis is taking longer than expected. This might be due to the paper having many citations. Would you like me to try again with a simpler analysis?`,
                intent,
                error: true,
                errorType: "timeout",
                id: crypto.randomUUID()
              });
            }
            
            return NextResponse.json({
              role: "assistant",
              content: `I found the paper "${arxivPaper.title}" but encountered an error while analyzing its citations. ${treeError.message.includes('API error') ? 'The citation analysis service is currently having issues.' : 'Would you like me to search for information about this paper instead?'}`,
              intent,
              error: true,
              id: crypto.randomUUID()
            });
          }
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
            content: `I couldn't find the specific paper you're referring to. Here are the papers I found: ${papers.slice(0, 3).map((p, i) => `${i + 1}. ${p.title}`).join('; ')}. Could you specify which one you'd like to explore?`,
            intent,
            papers: papers.slice(0, 5), // Return first 5 papers for user to choose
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
            content: `I found "${paper.title}" but it doesn't appear to be an arXiv paper with a citation tree available. Would you like me to search for information about this paper instead?`,
            intent,
            error: true,
            id: crypto.randomUUID()
          });
        }
      
        // ✅ Set URL params
        url.searchParams.set("id", cleanId);
        url.searchParams.set("title", paper.title);
      
        console.log("🚀 Fetching citation tree with:", url.toString());
      
        try {
          const treeRes = await Promise.race([
            handleCitationTree(new Request(url.toString(), { method: "GET" })),
            new Promise((_, reject) => 
              setTimeout(() => reject(new Error('Citation tree timeout')), 180000)
            )
          ]);
          
          const data = await treeRes.json();
      
          return NextResponse.json({
            role: "assistant",
            content: `Here is the citation tree for: ${paper.title}`,
            tree: data.tree,
            intent,
            id: crypto.randomUUID()
          });
        } catch (treeError) {
          console.error("❌ Citation tree generation failed:", treeError);
          return NextResponse.json({
            role: "assistant",
            content: `I found the paper "${paper.title}" but couldn't generate its citation tree right now. This might be due to high server load. Would you like me to search for information about this paper instead?`,
            intent,
            error: true,
            fallbackAvailable: true,
            id: crypto.randomUUID()
          });
        }
        
      } catch (error) {
        console.error("❌ Citation tree mode error:", error);
        return NextResponse.json({
          role: "assistant",
          content: "I'm having trouble generating citation trees right now. Let me help you in a different way - what specific information about research papers are you looking for?",
          intent,
          error: true,
          id: crypto.randomUUID()
        });
      }
    }
    
    // 💬 Chat Mode with timeout
    try {
      console.log("💬 Routing to chat mode...");
      const chatReq = new Request(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000); // 30 second timeout

      const chatRes = await handleChat(chatReq);
      clearTimeout(timeoutId);
      
      const data = await chatRes.json();
      return NextResponse.json({ ...data, intent });
      
    } catch (error) {
      console.error("❌ Chat mode error:", error);
      return NextResponse.json({
        role: "assistant",
        content: "I'm experiencing some technical difficulties right now. Please try rephrasing your question or try again in a moment.",
        intent: intent || "chat",
        error: true,
        id: crypto.randomUUID()
      });
    }

  } catch (err) {
    console.error("🔥 /api/router error:", err);
    return NextResponse.json({ 
      error: "Internal server error", 
      message: "Something went wrong. Please try again.",
      role: "assistant",
      content: "I'm experiencing technical difficulties. Please try your request again.",
      id: crypto.randomUUID()
    }, { status: 500 });
  }
}
