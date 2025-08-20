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
    // Debug log for needsClarification
    console.log("[DEBUG] needsClarification:", needsClarification, "isFollowUp:", isFollowUp);

    // 🔬 Research Mode
    if (intent === "research") {
      try {
        if (needsClarification && !isFollowUp) {
          console.log("[DEBUG] Sending clarification response");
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
        console.log("[DEBUG] Proceeding to cron research trigger (no clarification needed)");
        const researchQuery = isFollowUp && originalContext?.originalQuery
          ? `${originalContext.originalQuery} ${message}`
          : (topic || message);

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
    
    // 💬 Chat Mode with optimized timeout for Vercel's 10s limit
    try {
      console.log("💬 Routing to chat mode...");
      
      // Check if this is a complex chat request that should be processed as background job
      const messageLength = payload.messages?.[payload.messages.length - 1]?.content?.length || 0;
      const hasFileContent = !!payload.fileContent;
      const messageCount = payload.messages?.length || 0;
      const isComplexChatRequest = messageLength > 500 || hasFileContent || messageCount >= 5;

      if (isComplexChatRequest) {
        console.log("🔄 Complex chat request detected, routing to citation jobs system");
        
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
          // Fall back to immediate processing if job submission fails
        } else {
          const jobData = await triggerRes.json();
          
          // Return a response indicating the job was submitted
          return NextResponse.json({
            role: "assistant", 
            content: "", // Remove hardcoded content to show thinking animation
            intent: "chat",
            jobId: jobData.jobId,
            status: "processing", // Add status for consistency
            jobSubmitted: true,
            id: crypto.randomUUID()
          });
        }
      }

      // For simple chat requests or fallback, process immediately
      console.log("⚡ Processing simple chat request immediately");
      
      // Calculate timeout based on complexity (capped at 8s to leave buffer)
      let timeoutMs = 6000; // Base timeout
      if (messageLength > 200) timeoutMs += 500; // Slightly longer messages
      if (hasFileContent) timeoutMs += 1000; // File processing (shouldn't happen for simple requests)
      
      // Hard cap at 8 seconds to leave 2s buffer for Vercel
      timeoutMs = Math.min(timeoutMs, 8000);
      
      console.log(`⏱️ Using timeout: ${timeoutMs}ms (complexity: ${messageLength} chars, ${messageCount} messages, file: ${hasFileContent})`);
      
      const chatReq = new Request(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const chatRes = await handleChat(chatReq);
        clearTimeout(timeoutId);
        
        const data = await chatRes.json();
        return NextResponse.json({ ...data, intent });
      } catch (chatError) {
        clearTimeout(timeoutId);
        
        // Handle specific chat errors
        if (chatError.name === 'AbortError') {
          return NextResponse.json({
            role: "assistant",
            content: "The request took too long to process. Please try a shorter question or try again later.",
            intent: intent || "chat",
            error: true,
            id: crypto.randomUUID()
          });
        }
        
        // Re-throw other errors to be handled by outer catch
        throw chatError;
      }
      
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
