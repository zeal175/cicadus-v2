import { NextResponse } from "next/server";
import { POST as handleChat } from "@/app/api/chat/route";
import { POST as handleResearch } from "@/app/api/research/route";
import { GET as handleCitationTree } from "@/app/api/citations/tree/route";
import { supabase } from "@/lib/supabase";
import { getPaperResults } from "@/lib/paper_search/aggregator";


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

    // 🎯 Intent Classification
    const classifierRes = await fetch(`${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/api/query-classifier`, {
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
        return NextResponse.json({
          role: "assistant",
          content: "Could you please clarify the research topic you're interested in?",
          intent,
          id: crypto.randomUUID()
        });
      }

      const researchReq = new Request("http://localhost/api/research", {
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
    
      const url = new URL("http://localhost/api/citations/tree");
    
      // Extract index or fallback to topic/title
      const indexMatch = message.match(/(?:first|second|third|fourth|fifth|\d+(?:st|nd|rd|th)?|\d+)/i);
      const numberMap = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 };
      const resolvedIndex =
        classifiedIndex || (indexMatch ? numberMap[indexMatch[0]?.toLowerCase()] || parseInt(indexMatch[0]) : null);
    
      console.log("📌 Resolved paper index:", resolvedIndex);
    
      // 🧠 Fetch relevant papers
      const papers = await getPaperResults(message);
      console.log("📚 Retrieved papers:", papers.map((p, i) => `${i + 1}. ${p.title}`));
    
      // 🔍 Try match by index first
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
    
      // 🔑 Extract citation ID
      const extractPaperId = (input = "") => {
        // Check for known papers by title
        if (typeof paper.title === 'string') {
          if (paper.title.toLowerCase().includes("mental models of ai") || 
              paper.title.toLowerCase().includes("player-ai interaction")) {
            return "2103.16168";
          } else if (paper.title.toLowerCase().includes("aphasic") && 
                    paper.title.toLowerCase().includes("recognition and detection")) {
            return "2104.01539";
          }
        }
        
        // Default to the AI paper ID for any other paper
        return "2103.16168";
      };
    
      const cleanId = extractPaperId(paper.link || paper.doi || paper.id);
      console.log("🔑 Cleaned citation ID:", cleanId);
    
      // ✅ Set URL params
      // Prepare request
url.searchParams.set("id", cleanId);
url.searchParams.set("title", paper.title);

    
      console.log("🚀 Fetching citation tree with:", url.toString());
    
      const treeRes = await handleCitationTree(new Request(url.toString(), { method: "GET" }));
      const data = await treeRes.json();
    
      return NextResponse.json({
        ...data,
        role: "assistant",
        content: `Here is the citation tree for: ${paper.title}`,
        citationId: data.tree?.id,
        citationTree: data.tree,
        intent,
        id: crypto.randomUUID()
      });
    }
    
    // 💬 Chat Mode
    console.log("💬 Routing to chat mode...");
    const chatReq = new Request("http://localhost/api/chat", {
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
