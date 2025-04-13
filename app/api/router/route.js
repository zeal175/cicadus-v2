// app/api/router/route.js
import { NextResponse } from "next/server";
import { POST as handleChat } from "@/app/api/chat/route";
import { POST as handleResearch } from "@/app/api/research/route";
import { GET as handleCitationTree } from "@/app/api/citations/tree/route";

export async function POST(request) {
  try {
    const payload = await request.json();

    const message = payload?.message || payload?.messages?.slice(-1)[0]?.content;
    if (!message) {
      return NextResponse.json({ error: "No message provided." }, { status: 400 });
    }

    // Classify the query
    const classifierRes = await fetch(`${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/api/query-classifier`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message })
    });

    let parsedClassifier;
    try {
      const raw = await classifierRes.text();
      parsedClassifier = JSON.parse(raw);
    } catch (err) {
      console.error("Classifier JSON parse error:", err);
      return NextResponse.json({
        role: "assistant",
        content: "Something went wrong while classifying your query.",
        id: crypto.randomUUID(),
      });
    }

    const { intent, topic, needsClarification } = parsedClassifier;

    // 🔬 Route: Research
    if (intent === "research") {
      const req = new Request("http://localhost/api/research", {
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

      const res = await handleResearch(req);
      const data = await res.json();

      return NextResponse.json({ ...data, intent });
    }

    // 🌲 Route: Citation Tree
    if (intent === "citationTree") {
      const indexMatch = message.match(/(?:first|second|third|fourth|fifth|\d+(?:st|nd|rd|th)?|\d+)/i);
      const numberMap = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 };
      const resolvedIndex = indexMatch ? numberMap[indexMatch[0].toLowerCase()] || parseInt(indexMatch[0]) : 1;

      const url = new URL("http://localhost/api/citations/tree");
      if (parsedClassifier.index)
        url.searchParams.set("index", parsedClassifier.index);
      if (parsedClassifier.title)
        url.searchParams.set("title", parsedClassifier.title);

      const req = new Request(url.toString(), { method: "GET" });

      const res = await handleCitationTree(req);
      const data = await res.json();

      return NextResponse.json({
        ...data,
        role: "assistant",
        content: data.message || "Here is the citation tree.",
        citationId: data.tree?.id, // 👈 this MUST be present
        citationTree: data.tree,   // 👈 this MUST be present
        intent,
        id: crypto.randomUUID()
      });
    }

    // 💬 Route: Default to Chat
    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const res = await handleChat(req);
    const data = await res.json();

    return NextResponse.json({ ...data, intent });

  } catch (err) {
    console.error("/api/router error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
