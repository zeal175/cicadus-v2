import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

export async function POST(request) {
  try {
    // Parse the incoming JSON payload.
    const payload = await request.json();
    console.log("Received payload:", payload);

    // Check if it's a research payload:
    // Research payloads include a "message" property (a single string).
    if (payload.message && typeof payload.message === "string") {
      console.log("Detected research payload. Forwarding to /api/research.");

      // Build the research endpoint URL.
      // Use an environment variable if available, otherwise default to localhost.
      const siteUrl = "http://localhost:3000";
      const researchEndpoint = `${siteUrl}/api/research`;

      // Forward the payload to the research endpoint.
      const researchResponse = await fetch(researchEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      // Get the research endpoint's response and return it.
      const researchData = await researchResponse.json();
      console.log("Research response:", researchData);
      return NextResponse.json(researchData);
    }

    // Otherwise, if it's a chat payload (with a messages array):
    if (payload.messages && Array.isArray(payload.messages) && payload.messages.length > 0) {
      console.log("Detected chat payload.");

      // Use the last message's content as the prompt.
      let prompt = payload.messages[payload.messages.length - 1].content;
      // If file content is provided, prepend it.
      if (payload.fileContent) {
        prompt = `File content from "${payload.fileName}":\n\n${payload.fileContent}\n\n${prompt}`;
      }
      console.log("Constructed prompt:", prompt);

      // Generate a response using Gemini.
      const result = await model.generateContent(prompt);
      const responseText = await result.response.text();
      console.log("Gemini response:", responseText);

      // Optionally, trigger an asynchronous embeddings job.
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
      fetch(`${siteUrl}/api/embeddings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: responseText,
          messageId: null,
        }),
      }).catch((err) => {
        console.error("Embedding job error:", err);
      });

      return NextResponse.json({
        role: "assistant",
        content: responseText,
        id: crypto.randomUUID(),
      });
    }

    // If payload doesn't match either expected structure, return an error.
    console.error("Invalid payload structure.");
    return NextResponse.json({ error: "Invalid payload structure." }, { status: 400 });
  } catch (error) {
    console.error("Error:", error);
    return NextResponse.json(
      { error: error.message || "Internal server error" },
      { status: 500 }
    );
  }
}
