import { createClient } from "@supabase/supabase-js";
import { GoogleAuth } from "google-auth-library";

// Initialize Supabase client
const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

function chunkText(text, maxWords = 400) {
    const paragraphs = text.split(/\n\s*\n/);
    const chunks = [];
    let currentChunk = "";

    for (const para of paragraphs) {
        const combined = currentChunk ? currentChunk + "\n\n" + para : para;
        const wordCount = combined.split(/\s+/).length;
        if (wordCount <= maxWords) {
            currentChunk = combined;
        } else {
            if (currentChunk) {
                chunks.push(currentChunk.trim());
            }

            currentChunk = para;
        }
    }
    if (currentChunk) {
        chunks.push(currentChunk.trim());
    }
    return chunks;
}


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
        const errorText = await response.text();
        console.error("Raw error response:", errorText);
        throw new Error(`Embedding API error: ${response.status} - ${errorData.error.message}`);
    }

    const data = await response.json();
    //console.log("Embedding API response:", JSON.stringify(data, null, 2));
    return data.predictions?.[0]?.[0] || null;
}


export async function POST(req) {
    try {
        const { text, messageId } = await req.json();
        if (!text) {
            throw new Error("No text Provided for embeddings");
        }

        const wordCount = text.split(/\s+/).length;
        let chunks;
        if(wordCount > 400){
            chunks = chunkText(text, 400);
            console.log(`Text chunked into ${chunks.length} chunks.`);
        } else {
            chunks = [text];
        }

        const embeddingResults = [];

        for (let i = 0; i < chunks.length;i++) {
            const chunk = chunks[i];
            const embedding = await generateEmbeddings(chunk);
            embeddingResults.push({
                chunkIndex: i,
                chunkText: chunk,
                embedding,
            });
            
            console.log("Generated embedding:", embedding);
            const { data, error } = await supabase
            .from("research_embeddings")
            .insert({
                content: text,
                embedding,
                message_id: messageId || null,
            })
            .select("*");

            console.log(`Inserted chunk ${i}:`, { data, error });
            if (error) {
              console.error(`Error inserting chunk ${i}:`, error);
            }

        }


        return new Response(
            JSON.stringify({ success: true, embeddingsResults }),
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