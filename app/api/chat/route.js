import { createClient } from "@supabase/supabase-js";
import { GoogleAuth } from "google-auth-library";

// 1) Supabase client
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

// 2) OAuth function to get a Vertex AI access token
async function getVertexAccessToken() {
  const auth = new GoogleAuth({
    scopes: ["https://www.googleapis.com/auth/cloud-platform"],
  });
  const client = await auth.getClient();
  const tokenResponse = await client.getAccessToken();
  return tokenResponse.token;
}

// 3) Generate embeddings from Vertex AI
async function generateEmbeddings(text) {
  // Example endpoint: 
  // https://us-central1-aiplatform.googleapis.com/v1/projects/<PROJECT_NUMBER>/locations/us-central1/endpoints/<ENDPOINT_ID>:predict
  const apiUrl = process.env.VERTEX_EMBEDDINGS_URL;
  if (!apiUrl) {
    throw new Error("Missing VERTEX_EMBEDDINGS_URL environment variable");
  }

  const token = await getVertexAccessToken();
  const res = await fetch(apiUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      instances: [{ inputs: text }],
    }),
  });

  if (!res.ok) {
    const err = await res.json();
    throw new Error(`Embedding API error: ${res.status} - ${err.error.message}`);
  }

  const data = await res.json();
  // For E5-based models, embeddings typically in data.predictions[0].embeddings
  return data.predictions?.[0]?.embeddings || null;
}

// 4) Generate Gemini AI response
// (Replace with your actual Gemini API call)
async function generateGeminiResponse(prompt) {
  // Example: fetch your Gemini endpoint or use a Gemini client library
  // For now, returning a mock
  return `Gemini says: This is a mock response to "${prompt}"`;
}

// 5) The Next.js API route
export async function POST(req) {
  try {
    const { messages, fileContent, fileName } = await req.json();
    if (!messages || messages.length === 0) {
      throw new Error("No messages provided");
    }

    // A) Get the last user message
    const lastMessage = messages[messages.length - 1];
    const userText = lastMessage.content || "Empty user message";

    // B) Generate embeddings for user message
    const userEmbeddings = await generateEmbeddings(userText);
    if (userEmbeddings) {
      // Store user embeddings in "research_embeddings"
      await supabase
        .from("research_embeddings")
        .insert({
          text: userText,
          embedding: userEmbeddings,
          // link to your user message ID if you have it
        });
    }

    // C) Generate Gemini AI response
    const assistantReply = await generateGeminiResponse(userText);

    // D) Generate embeddings for the assistant's reply
    const assistantEmbeddings = await generateEmbeddings(assistantReply);
    if (assistantEmbeddings) {
      // Store assistant embeddings in "research_embeddings"
      await supabase
        .from("research_embeddings")
        .insert({
          text: assistantReply,
          embedding: assistantEmbeddings,
          // link to your assistant message ID if you have it
        });
    }

    // E) Return the assistant’s reply to the frontend
    return new Response(
      JSON.stringify({
        // Return a unique "id" if you like
        id: crypto.randomUUID(),
        content: assistantReply,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Error in /api/chat POST:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
}
