import { createClient } from "@supabase/supabase-js";
import { GoogleAuth } from "google-auth-library";

// Initialize Supabase client
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

async function getVertexAccessToken() {
    const auth = new GoogleAuth({
        scopes: ['https://www.googleapis.com/auth/cloud-platform'],
    });
    const client = await auth.getClient();
    const tokenResponse = await client.getAccessToken();
    return tokenResponse.token;
}

async function generateEmbeddings(text) {
    const apiUrl = process.env.VERTEX_EMBEDDINGS_URL;
    if (!apiUrl) {
        throw new Error("Vertex Embeddings URL variable missing");
    }

    const token = await getVertexAccessToken();
    
    console.log("Payload text:", text);
    const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            instances: [{ inputs: text }],
        }),
    });

    if (!response.ok) {
        const errorData = await response.json();
        console.error("Raw error response:", errorData);
        throw new Error(`Embedding API error: ${response.status} - ${errorData.error.message}`);
    }

    const data = await response.json();
    console.log("Embedding API response:", JSON.stringify(data, null, 2));
    return data.predictions?.[0]?.[0] || null;
}


export async function POST(req) {
    try {
        const { text, messageId } = await req.json();
        if (!text) {
            throw new Error("No text Provided for embeddings");
        }

        const embedding = await generateEmbeddings(text);
        console.log("Generated embedding:", embedding);

        const { data, error } = await supabase 
            .from("research_embeddings")
            .insert({
                content: text,
                embedding,
                message_id: messageId || null,
            })
            .select("*");
        
        console.log("Supabase insert result:", { data, error });
        
        if (error) {
            throw new Error(error.message);
        }

        return new Response(
            JSON.stringify({ success: true, embedding, data}),
            {
                status: 200,
                headers: { "Content-Type": "application/json" },
            }
        );
    } catch (error) {
        console.error("Error in embeddings route:", error);
        return new Response(
            JSON.stringify({ error: error.message }),
            {
                status: 500,
                headers: { "Content-Type": "application/json" },
            }
        );
    }
}