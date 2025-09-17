import { NextResponse } from "next/server";
import { POST as handleChat } from "@/app/api/chat/route";
import { POST as handleResearch } from "@/app/api/research/route";
import { GET as handleCitationTree } from "@/app/api/citations/tree/route";
import { supabase } from "@/lib/supabase";
import { getPaperResults } from "@/lib/paper_search/aggregator";
import { generateClarificationQuestion } from "@/lib/failsafeHandler";
import { getApiBaseUrl } from "@/lib/config";
import { 
  getPaperMetadataFromCache,
  savePaperMetadataToCache,
} from '@/lib/paper_search/paperMetadataCache';
import crypto from 'crypto'

// Timeout helper function with retry logic
const fetchWithTimeout = async (url, options = {}, timeoutMs = 30000, retries = 2) => {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      // For localhost development, ensure we use IPv4 to avoid connection issues
      let cleanUrl = url.replace(/\/\[::1\]/, '//127.0.0.1');
      cleanUrl = cleanUrl.replace(/localhost/g, '127.0.0.1');
      cleanUrl = cleanUrl.replace(/::1/g, '127.0.0.1');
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
      // Next retry will create a new controller and timeout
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
    console.log("🔗 Using baseUrl:", baseUrl);

    // 🎯 Simple Intent Detection (no external classifier)
    const messageLength = message.length;
    const hasFileContent = !!payload.fileContent;
    const messageCount = payload.messages?.length || 0;
    
    // Enhanced heuristics for intent detection
    const researchKeywords = [
      'research', 'papers', 'find', 'search', 'literature', 'studies', 
      'papers about', 'find papers', 'need papers', 'want papers',
      'papers related to', 'find me papers', 'get me papers',
      'show me papers', 'look for papers', 'search for papers'
    ];
    
    // Scientific and technical terms that indicate research intent
    const scientificTerms = [
      'experimental evidence', 'theoretical predictions', 'mechanisms', 'superconductivity',
      'temperature', 'electron pairing', 'phonon', 'BCS', 'room-temperature',
      'what do you think about', 'how do these results compare', 'recent evidence',
      'experimental data', 'theoretical models', 'hypothesis', 'findings',
      'studies show', 'research indicates', 'evidence suggests', 'data reveals',
      'according to', 'based on', 'analysis of', 'investigation into',
      'comparison with', 'contrast between', 'relationship between', 'correlation',
      'implications of', 'significance of', 'impact of', 'effects of',
      'properties of', 'characteristics of', 'behavior of', 'dynamics of',
      'mechanism', 'process', 'phenomenon', 'theory', 'model', 'framework',
      'approach', 'methodology', 'technique', 'strategy', 'solution',
      'challenges', 'limitations', 'advantages', 'disadvantages', 'benefits',
      'applications', 'uses', 'potential', 'future', 'development', 'advancement'
    ];
    
    // Academic and research question patterns
    const researchQuestionPatterns = [
      /what do you think about/i,
      /how do.*compare/i,
      /what is the relationship between/i,
      /what are the implications of/i,
      /what does.*evidence suggest/i,
      /how does.*work/i,
      /what causes.*to/i,
      /why does.*happen/i,
      /what factors.*influence/i,
      /how can.*be improved/i,
      /what are the benefits of/i,
      /what are the challenges in/i,
      /what is the significance of/i,
      /what is the impact of/i,
      /how effective is/i,
      /what is the role of/i,
      /how does.*affect/i,
      /what determines.*/i,
      /what influences.*/i,
      /what drives.*/i,
      /what leads to.*/i,
      /what results in.*/i,
      /what causes.*/i,
      /what explains.*/i,
      /what accounts for.*/i,
      /what is responsible for.*/i
    ];
    
    const citationTreeKeywords = ['citation tree', 'generate.*tree', 'build.*tree', 'create.*tree', 'tree.*citation', 'citation.*network', 'citation.*graph'];
    
    const hasResearchKeywords = researchKeywords.some(keyword => 
      message.toLowerCase().includes(keyword)
    );
    
    const hasScientificTerms = scientificTerms.some(term => 
      message.toLowerCase().includes(term.toLowerCase())
    );
    
    const hasResearchQuestionPattern = researchQuestionPatterns.some(pattern => 
      pattern.test(message)
    );
    
    const hasCitationTreeKeywords = citationTreeKeywords.some(keyword => 
      new RegExp(keyword, 'i').test(message)
    );
    
    let intent = "chat"; // Default to chat
    let topic = null;
    let paperTitle = null;
    
    if (hasCitationTreeKeywords) {
      intent = "citation_tree";
      // Extract paper title from quotes or after "for" - handle multiple quote patterns
      const doubleQuotedMatch = message.match(/""([^"]+)"/); // Handle double quotes like ""title"
      const singleQuotedMatch = message.match(/["'"]([^"']+)["'"]/); // Handle single quotes
      const forMatch = message.match(/for\s+(.+?)$/i);
      
      if (doubleQuotedMatch) {
        paperTitle = doubleQuotedMatch[1].trim();
      } else if (singleQuotedMatch) {
        paperTitle = singleQuotedMatch[1].trim();
      } else if (forMatch) {
        // Clean up the "for X" part to remove any command words
        paperTitle = forMatch[1].replace(/["'"]/g, '').trim();
      } else {
        // Fallback: remove citation tree command words from the message
        paperTitle = message
          .replace(/generate.*?tree.*?for/gi, '')
          .replace(/create.*?tree.*?for/gi, '')
          .replace(/build.*?tree.*?for/gi, '')
          .replace(/citation.*?tree.*?for/gi, '')
          .replace(/tree.*?for/gi, '')
          .replace(/for/gi, '')
          .replace(/["'"]/g, '')
          .trim();
      }
    } else if ((hasResearchKeywords || hasScientificTerms || hasResearchQuestionPattern) && messageLength > 10) {
      intent = "research";
      
      // Better topic extraction for research queries
      let extractedTopic = message;
      
      // Remove common research prefixes in order of specificity
      extractedTopic = extractedTopic.replace(/^(i\s+)?(need|want|find|search|look\s+for|get|show\s+me)\s+(papers?\s+)?(related\s+to|about|on|for)\s+/gi, '');
      extractedTopic = extractedTopic.replace(/^(i\s+)?(need|want|find|search|look\s+for|get|show\s+me)\s+papers?\s+/gi, '');
      extractedTopic = extractedTopic.replace(/^(papers?\s+)?(related\s+to|about|on|for)\s+/gi, '');
      extractedTopic = extractedTopic.replace(/^(research|literature|studies)\s+(on|about|for)\s+/gi, '');
      
      // Remove question starters for scientific questions
      extractedTopic = extractedTopic.replace(/^(what do you think about|what are your thoughts on|what is your opinion on)\s+/gi, '');
      extractedTopic = extractedTopic.replace(/^(how do|what do|why do|when do|where do|which do)\s+/gi, '');
      extractedTopic = extractedTopic.replace(/^(what is|what are|how is|how are|why is|why are|when is|when are|where is|where are)\s+/gi, '');
      
      // Clean up extra words and normalize whitespace
      extractedTopic = extractedTopic.replace(/\b(research|papers?|find|search|literature|studies|for|about|on|the|a|an|me|you|think|thoughts|opinion)\b/gi, '');
      extractedTopic = extractedTopic.replace(/\s+/g, ' ').trim();
      
      topic = extractedTopic || message;
    }
    
    console.log("🧠 Intent detection results:");
    console.log("  - hasResearchKeywords:", hasResearchKeywords);
    console.log("  - hasScientificTerms:", hasScientificTerms);
    console.log("  - hasResearchQuestionPattern:", hasResearchQuestionPattern);
    console.log("  - hasCitationTreeKeywords:", hasCitationTreeKeywords);
    console.log("  - messageLength:", messageLength);
    console.log("🧠 Intent detected:", intent);
    console.log("🔍 Topic:", topic);
    console.log("🔍 Paper Title:", paperTitle);
    
    if (intent === "citation_tree") {
      console.log("📝 Original message:", message);
      console.log("📝 Extracted title:", paperTitle);
    }

    // 🌳 Citation Tree Mode
    if (intent === "citation_tree") {
      try {
        console.log("[DEBUG] 🚀 Citation tree processing started");
        console.log("[DEBUG] 📝 Paper title:", paperTitle);
        console.log("[DEBUG] 🌐 Base URL:", baseUrl);
        
        // Forward the user's cookies to maintain authentication
        const cookieHeader = request.headers.get('cookie') || '';
        console.log("[DEBUG] 🍪 Cookie header length:", cookieHeader.length);
        
        console.log("[DEBUG] 📤 About to call citation-jobs endpoint...");
        console.log("[DEBUG] 📋 Request payload:", {
          jobType: "citation_tree",
          title: paperTitle,
          paperId: paperTitle
        });
        
        const triggerRes = await fetchWithTimeout(`${baseUrl}/api/citation-jobs`, {
          method: "POST",
          headers: { 
            "Content-Type": "application/json",
            "X-Internal-Request": "true",
            "Cookie": cookieHeader
          },
          body: JSON.stringify({
            jobType: "citation_tree",
            title: paperTitle,
            paperId: paperTitle // Use title as paperId for now
          })
        }, 15000);

        console.log("[DEBUG] ✅ Citation-jobs response received");
        console.log("[DEBUG] 📊 Response status:", triggerRes.status);
        console.log("[DEBUG] 📊 Response ok:", triggerRes.ok);

        if (!triggerRes.ok) {
          const errBody = await triggerRes.json().catch(() => ({}));
          console.error("❌ Citation tree job submission failed:", errBody);
          return NextResponse.json({
            role: "assistant",
            content: "I'm having trouble processing your citation tree request right now. Please try again in a moment.",
            intent: "citation_tree",
            error: true,
            id: crypto.randomUUID()
          }, { status: 502 });
        }

        console.log("[DEBUG] 📥 Parsing response JSON...");
        const jobData = await triggerRes.json();
        console.log("[DEBUG] 📋 Job data received:", jobData);
        console.log("[DEBUG] 🆔 Job ID:", jobData.jobId);
        
        console.log("[DEBUG] 🎯 Returning success response to frontend");
        return NextResponse.json({
          role: "assistant", 
          content: "",
          intent: "citation_tree",
          jobId: jobData.jobId,
          status: "processing",
          jobSubmitted: true,
          id: crypto.randomUUID()
        });
        
      } catch (error) {
        console.error("❌ Citation tree mode error:", error);
        console.error("❌ Error stack:", error.stack);
        console.error("❌ Error message:", error.message);
        return NextResponse.json({
          role: "assistant",
          content: "I'm having trouble generating citation trees right now. Please try again later.",
          intent: "citation_tree",
          error: true,
          id: crypto.randomUUID()
        });
      }
    }

    // 🔬 Research Mode
    if (intent === "research") {
      try {
        console.log("[DEBUG] Proceeding to research processing");
        const researchQuery = topic || message;

        // Route through new citation jobs system for async processing
        // Forward the user's cookies to maintain authentication
        const cookieHeader = request.headers.get('cookie') || '';
        
        const triggerRes = await fetchWithTimeout(`${baseUrl}/api/citation-jobs`, {
          method: "POST",
          headers: { 
            "Content-Type": "application/json",
            "X-Internal-Request": "true", // Mark as internal request
            "Cookie": cookieHeader // Forward user's session cookies
          },
          body: JSON.stringify({
            jobType: "research",
            title: researchQuery
          })
        }, 15000);

        if (!triggerRes.ok) {
          const errBody = await triggerRes.json().catch(() => ({}));
          console.error("❌ Research job submission failed:", errBody);
          return NextResponse.json({
            role: "assistant",
            content: errBody?.error || "I'm having trouble processing your research request right now.",
            intent,
            error: true,
            id: crypto.randomUUID()
          }, { status: 502 });
        }

        const jobData = await triggerRes.json();
        
        // Return a response indicating the job was submitted
        return NextResponse.json({
          role: "assistant", 
          content: "", // Remove hardcoded content to show thinking animation
          intent,
          jobId: jobData.jobId,
          status: "processing", // Add status for consistency
          jobSubmitted: true,
          id: crypto.randomUUID()
        });
        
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
      
        // Get base URL for API
        const baseUrl = getApiBaseUrl(request);
        
        // If we have a direct arXiv ID or URL, use it
        let directId = null;
        if (message.includes('arxiv.org')) {
          const match = message.match(/arxiv\.org(?:\/abs|\/pdf)?\/(\d{4}\.\d{4,5})/i);
          if (match) directId = match[1];
        } else if (message.match(/\d{4}\.\d{4,5}/)) {
          directId = message.match(/(\d{4}\.\d{4,5})/)[1];
        }

        if (directId) {
          console.log("📎 Using direct arXiv ID:", directId);
          // Use cron trigger to generate tree by ID
          const triggerRes = await fetchWithTimeout(`${baseUrl}/api/cron/trigger`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ type: "citations", id: directId })
          }, 15000);
          if (!triggerRes.ok) {
            const errBody = await triggerRes.json().catch(() => ({}));
            console.error("❌ Citation ID cron trigger failed:", errBody);
            return NextResponse.json({
              role: "assistant",
              content: errBody?.error || "I'm having trouble building the citation tree right now.",
              intent,
              error: true,
              id: crypto.randomUUID()
            }, { status: 502 });
          }
          const data = await triggerRes.json();
          return NextResponse.json({
            role: "assistant",
            content: `Building citation tree for arXiv:${directId}`,
            tree: data.tree,
            intent,
            id: crypto.randomUUID()
          });
        }
      
        // Otherwise search for papers
        const searchTopic = (topic || message || '').trim();
        // Trigger citation tree building by search via cron (lets backend resolve an arXiv paper)
        const triggerRes = await fetchWithTimeout(`${baseUrl}/api/cron/trigger`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "citations", search: searchTopic })
        }, 15000);
        if (!triggerRes.ok) {
          const errBody = await triggerRes.json().catch(() => ({}));
          console.error("❌ Citation search cron trigger failed:", errBody);
          return NextResponse.json({
            role: "assistant",
            content: errBody?.error || "I could not build a citation tree from that query.",
            intent,
            error: true,
            id: crypto.randomUUID()
          }, { status: 502 });
        }
        const data = await triggerRes.json();
        if (data?.tree) {
          return NextResponse.json({
            role: "assistant",
            content: `Here is the citation tree for: ${searchTopic}`,
            tree: data.tree,
            intent,
            id: crypto.randomUUID()
          });
        }
        return NextResponse.json({
          role: "assistant",
          content: data?.error || "I could not build a citation tree from that query.",
          intent,
          error: true,
          id: crypto.randomUUID()
        });
        
      } catch (error) {
        console.error("❌ Citation tree mode error:", error);
        return NextResponse.json({
          role: "assistant",
          content: "I'm having trouble generating citation trees right now. Please try again later.",
          intent,
          error: true,
          id: crypto.randomUUID()
        });
      }
    }
    
    // 💬 Chat Mode - ALL requests go to background jobs to avoid Vercel timeout
    try {
      console.log("💬 Routing ALL chat requests to background jobs system...");
      
      // Forward the user's cookies to maintain authentication
      const cookieHeader = request.headers.get('cookie') || '';
      
      const triggerRes = await fetchWithTimeout(`${baseUrl}/api/citation-jobs`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "X-Internal-Request": "true", // Mark as internal request
          "Cookie": cookieHeader // Forward user's session cookies
        },
        body: JSON.stringify({
          jobType: "chat",
          title: payload.messages[payload.messages.length - 1].content.substring(0, 100) + "...", // Truncated title
          messagePayload: payload
        })
      }, 15000);

      if (!triggerRes.ok) {
        const errBody = await triggerRes.json().catch(() => ({}));
        console.error("❌ Chat job submission failed:", errBody);
        return NextResponse.json({
          role: "assistant",
          content: "I'm having trouble processing your request right now. Please try again in a moment.",
          intent: "chat",
          error: true,
          id: crypto.randomUUID()
        }, { status: 502 });
      }

      const jobData = await triggerRes.json();
      
      // Return a response indicating the job was submitted
      return NextResponse.json({
        role: "assistant", 
        content: "", // Empty content to show thinking animation
        intent: "chat",
        jobId: jobData.jobId,
        status: "processing",
        jobSubmitted: true,
        id: crypto.randomUUID()
      });
      
    } catch (error) {
      console.error("❌ Chat mode error:", error);
      
      // Handle specific error types
      if (error.message?.includes('500 Internal Server Error') || 
          error.message?.includes('An internal error has occurred')) {
        return NextResponse.json({
          role: "assistant",
          content: "Google's AI service is temporarily unavailable. Please try again in a few moments.",
          intent: intent || "chat",
          error: true,
          id: crypto.randomUUID()
        });
      }
      
      // Handle timeout errors specifically
      if (error.message?.includes('timeout') || error.message?.includes('Request timeout')) {
        return NextResponse.json({
          role: "assistant",
          content: "The AI service is taking too long to respond. Please try a shorter question or try again later.",
          intent: intent || "chat",
          error: true,
          id: crypto.randomUUID()
        });
      }
      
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
