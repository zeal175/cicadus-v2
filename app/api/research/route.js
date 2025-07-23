import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { extractResearchContext, classifyPaperIntent } from "@/lib/topicExtractor";
import { searchArxiv } from "@/lib/paper_search/arxiv";
import { searchCrossref } from "@/lib/paper_search/crossref";
import { getPaperResults } from "@/lib/paper_search/aggregator";
import { supabase } from "@/lib/supabase";
import { cachePapers } from "@/lib/utils/paperLookup";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

async function generateWithRetry(model, prompt, retries = 3, delay = 2000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const result = await model.generateContent(prompt);
      return result;
    } catch (err) {
      if (err.message?.includes("503") && attempt < retries) {
        console.warn(`Gemini overload, retrying in ${delay}ms (attempt ${attempt})...`);
        await new Promise(res => setTimeout(res, delay));
        delay *= 2;
      } else {
        throw err;
      }
    }
  }
}

function normalizeAuthors(authors) {
  if (Array.isArray(authors)) {
    if (authors.every(a => typeof a === "string")) return authors;
    if (authors.every(a => typeof a === "object" && a?.name)) return authors.map(a => a.name);
  }
  if (typeof authors === "string") {
    return authors.split(/[,;]/).map(a => a.trim()).filter(Boolean);
  }
  return ["Unknown Author"];
}

export async function POST(request) {
  console.time("🔄 /api/research");

  try {
    const requestBody = await request.json();
    console.log("[DEBUG] Research route - Initial request body:", {
      message: requestBody.message,
      needsClarification: requestBody.needsClarification
    });

    const count = Math.min(requestBody.count || 5, 5);
    const { 
      message, 
      fileContent, 
      fileName,
      field: userField,
      domain: userDomain,
      intent: userIntent,
      classifyIntent,
      needsClarification: routerNeedsClarification
    } = requestBody;

    if (!message || typeof message !== "string") {
      return NextResponse.json({ error: "A valid message is required." }, { status: 400 });
    }

    let prompt = message;
    if (fileContent) {
      prompt = `File content from "${fileName}":\n\n${fileContent}\n\n${message}`;
    }

    // Extract research context
    const context = await extractResearchContext(prompt);
    console.log("[DEBUG] Research route - Context extraction:", {
      context,
      userField,
      userDomain,
      routerNeedsClarification
    });
    
    // Only check for field clarification if router hasn't already decided
    if (!userField && routerNeedsClarification !== false) {
      console.log("[DEBUG] Research route - No user field provided, checking for fields");
      // Detect potential fields from the query
      const detectedFields = new Set();
      
      // Add explicitly mentioned fields
      if (context.field) detectedFields.add(context.field);
      if (context.ambiguousFields?.length > 0) {
        context.ambiguousFields.forEach(field => detectedFields.add(field));
      }
      
      // Add fields based on keyword analysis
      const keywords = prompt.toLowerCase().split(/\s+/);
      const fieldMappings = {
        'robotics': ['Robotics Engineering', 'Automation'],
        'surgery': ['Medical Science', 'Healthcare'],
        'medical': ['Medical Science', 'Healthcare'],
        'healthcare': ['Medical Science', 'Healthcare'],
        'engineering': ['Engineering', 'Robotics Engineering'],
        'health': ['Medical Science', 'Healthcare'],
        'clinical': ['Medical Science', 'Healthcare'],
        'patient': ['Medical Science', 'Healthcare'],
        'robot': ['Robotics Engineering', 'Automation']
      };
      
      keywords.forEach(word => {
        if (fieldMappings[word]) {
          fieldMappings[word].forEach(field => detectedFields.add(field));
        }
      });

      const suggestedFields = Array.from(detectedFields);
      console.log("[DEBUG] Research route - Detected fields:", suggestedFields);
      
      let clarificationMessage = "";
      if (suggestedFields.length > 1) {
        clarificationMessage = `I notice your query spans multiple fields: ${suggestedFields.join(", ")}. To provide the most relevant results, which perspective interests you most?\n\n`;
        clarificationMessage += `You can:\n`;
        suggestedFields.forEach(field => {
          clarificationMessage += `- Focus on ${field}\n`;
        });
        clarificationMessage += `- Or specify a different field if none of these match your interest`;
      } else if (suggestedFields.length === 1) {
        clarificationMessage = `Would you like to focus on ${suggestedFields[0]}, or are you interested in a different field?`;
      } else {
        clarificationMessage = "To provide more accurate results, please specify your field of interest (e.g., Medical Science, Robotics Engineering, etc.).";
      }

      console.log("[DEBUG] Research route - Sending clarification response");
      return NextResponse.json({
        role: "assistant",
        content: clarificationMessage,
        needsClarification: true,
        context: {
          ...context,
          detectedFields: suggestedFields
        },
        suggestedFields,
        id: crypto.randomUUID(),
        intent: "research_clarification"
      });
    }

    console.log("[DEBUG] Research route - Proceeding with paper search");
    // If no user field but router says no clarification needed, use context field
    const finalField = userField || context.field || "Computer Science";
    const finalDomain = userDomain || context.domain;
    const searchTopic = `${context.topic} in ${finalField}${finalDomain ? ` specifically ${finalDomain}` : ''}`.trim();

    let papers = [];
    const arxivPapers = await searchArxiv(searchTopic, count);
    if (arxivPapers?.length) {
      papers = arxivPapers;
    } else {
      const crossrefPapers = await searchCrossref(searchTopic);
      if (crossrefPapers?.length) {
        papers = crossrefPapers;
      } else {
        papers = await getPaperResults(searchTopic);
      }
    }

    if (!papers?.length) {
      const fallback = await generateWithRetry(model, "No papers could be found for this query.");
      return NextResponse.json({
        content: await fallback.response.text(),
        id: crypto.randomUUID(),
        intent: "research"
      });
    }

    // Classify paper intent if requested
    if (classifyIntent || userIntent) {
      papers = await Promise.all(papers.map(async paper => {
        const intent = await classifyPaperIntent(
          paper.title,
          paper.abstract,
          paper.categories || paper.subject || ""
        );
        return { ...paper, intent };
      }));

      // Filter by user intent if specified
      if (userIntent) {
        papers = papers.filter(paper => paper.intent === userIntent.toLowerCase());
      }
    }

    cachePapers(papers);

    // Update Supabase schema to include new fields
    await Promise.all(
      papers.map(async (paper) => {
        const id = paper.id || paper.doi || crypto.randomUUID();
        const authors = normalizeAuthors(paper.authors);
        const doi = paper.doi || id;

        // Basic payload with existing columns
        const payload = {
          id,
          doi,
          title: paper.title || "Untitled",
          authors: authors.join(", "),
          abstract: paper.abstract?.slice(0, 1000) || "No abstract provided",
          year: isNaN(new Date(paper.year)) ? paper.year : new Date(paper.year).toLocaleDateString("en-US", {
            year: "numeric", month: "short", day: "numeric"
          }),
          citations: paper.citations || null,
          reference_data: paper.references || null,
          link: paper.doi?.startsWith("http") ? paper.doi : `https://doi.org/${paper.doi || id}`,
          topic: context.topic
        };

        // Try to upsert with basic payload first
        const { error: basicError } = await supabase.from("research_papers").upsert(payload, { onConflict: "id" });
        
        if (basicError) {
          console.error("❌ Basic upsert error:", basicError);
        } else {
          // If basic upsert succeeds, try to update with new fields
          try {
            const { error: updateError } = await supabase
              .from("research_papers")
              .update({
                field: finalField,
                domain: finalDomain,
                intent: paper.intent || null
              })
              .eq("id", id);

            if (updateError && !updateError.message?.includes("column") && !updateError.code?.includes("PGRST204")) {
              console.error("❌ Update error:", updateError);
            }
          } catch (err) {
            // Ignore column not found errors
            if (!err.message?.includes("column") && !err.code?.includes("PGRST204")) {
              console.error("❌ Update attempt error:", err);
            }
          }
        }
      })
    );

    const finalPrompt = `You are Cicadus, an advanced research assistant. The user asked: "${message}".

Based on their query in the field of ${finalField} (${finalDomain}), you have found ${papers.length} relevant research papers.

Your task is to generate a JSON response with two fields: "prelude" and "conclusion".

1. **prelude**: A 1-2 sentence introduction to the papers that addresses the user's query and mentions the field/domain context.
2. **conclusion**: A 1-2 sentence conclusion that summarizes the findings and suggests a clear next step.

Example response:
{
  "prelude": "I found several papers from the field of computer science, specifically focusing on AI, that address your query about reinforcement learning.",
  "conclusion": "These papers cover various aspects of the topic. Would you like me to explain a specific concept or create a citation tree for one of the papers?"
}`;
    
    const result = await generateWithRetry(model, finalPrompt);
    const text = await result.response.text();
    const cleanedText = text.replace(/```json/g, "").replace(/```/g, "").trim();
    const generatedResponse = JSON.parse(cleanedText);

    console.timeEnd("🔄 /api/research");

    return NextResponse.json({
      ...generatedResponse,
      id: crypto.randomUUID(),
      papers,
      context,
      intent: "research"
    });

  } catch (error) {
    console.error("❌ Research API Error:", error);
    return NextResponse.json({
      error: {
        message: error.message || "Internal server error",
        type: error.name || "UnknownError",
        details: {
          timestamp: new Date().toISOString(),
          requestId: crypto.randomUUID()
        }
      }
    }, { status: 500 });
  }
}
