// /app/api/citations/semantic/route.js
import { NextResponse } from "next/server";
import { buildCitationTree } from "@/lib/paper_search/citationGraph";
import {
  analyzeCitationRelationship,
  formatRelationshipsForTree,
} from "@/lib/paper_search/geminiRelationshipAnalyzer";
import { analyzeCitationRelationshipFallback } from "@/lib/paper_search/fallbackRelationshipAnalyzer";
import { 
  normalizePaperId,
  getCitationTreeFromCache,
  saveCitationTreeToCache
} from "@/lib/paper_search/paperMetadataCache";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawId = searchParams.get("id");
    const forceRefresh = searchParams.get("refresh") === "true";

    if (!rawId) {
      return NextResponse.json({ error: "Paper ID is required" }, { status: 400 });
    }

    const cleanId = normalizePaperId(rawId);
    const depth = parseInt(searchParams.get("depth") || "1");
    
    // Check cache first (unless force refresh is requested)
    if (!forceRefresh) {
      const cachedTree = await getCitationTreeFromCache(cleanId);
      if (cachedTree) {
        console.log("🔄 Using cached citation tree for:", cleanId);
        return NextResponse.json(cachedTree);
      }
    }

    console.log(`🔍 Building citation tree for ${cleanId} (depth: ${depth})`);
    const baseTree = await buildCitationTree(cleanId, depth);
    if (!baseTree?.children || baseTree.children.length === 0) {
      return NextResponse.json({ error: "No citation tree found" }, { status: 404 });
    }

    const root = extractRootMetadata(baseTree);
    const children = baseTree.children.slice(0, 20).map((c, i) => ({
      ...c,
      id: c.id || `child-${i}`
    }));

    // Analyze relationships for each child individually
    const relationshipPromises = children.map(async (child) => {
      // ONLY analyze if we have a specific context from the PDF body.
      if (child.context) {
        try {
          const prompt = `Analyze the relationship where a parent paper cites a child paper.
          
          Parent Paper: { title: "${root.title}" }
          Child Paper: { title: "${child.title}", abstract: "${child.abstract}" }

          Context: The parent paper mentions the child paper in this specific context: "${child.context}"

          Based ONLY on the provided context, what is the primary relationship? Respond in JSON with a single "relationship" object containing "type", "description", "sentiment", "confidence", and "relevantContext".
          
          CRITICAL: The "type" MUST be EXACTLY one of these values: background, methodology, comparison, builds_upon, critique, unknown
          DO NOT use "citation" or any other values. If the context is insufficient, use "unknown".`;
          
          return await analyzeCitationRelationship(prompt);
        } catch (error) {
          console.error(`Failed to analyze relationship for "${child.title}":`, error.message);
          
          // If AI analysis fails due to quota, try fallback analysis
          if (error.message.includes('QUOTA_EXCEEDED') || error.message.includes('quota')) {
            console.log(`🔄 Using fallback analysis for "${child.title}"`);
            return await analyzeCitationRelationshipFallback(child.context, child.title, child.abstract);
          }
          
          return { 
            relationship: { 
              type: "unknown", 
              description: "AI analysis failed. Please try again later." 
            } 
          };
        }
      } else {
        // If no context, return a default "unknown" relationship without calling the AI.
        return Promise.resolve({ 
          relationship: { 
            type: "unknown", 
            description: "No specific context was found in the parent paper's body." 
          } 
        });
      }
    });

    const relationships = await Promise.all(relationshipPromises);
    
    // Define allowed relationship types
    const allowedTypes = ['background', 'methodology', 'comparison', 'builds_upon', 'critique', 'unknown'];
    
    console.log("\n🔍 Final Relationship Analysis Results:");
    relationships.forEach((rel, index) => {
        const child = children[index];
        let type = rel?.relationship?.type || 'unknown';
        
        // Validate and sanitize relationship type
        if (!allowedTypes.includes(type.toLowerCase())) {
            console.warn(`⚠️ For "${child.title}": AI returned invalid relationship type "${type}". Mapping to "unknown".`);
            type = 'unknown';
            // Update the relationship object
            if (rel?.relationship) {
                rel.relationship.type = 'unknown';
                rel.relationship.description = `Original invalid type "${type}" mapped to unknown. ${rel.relationship.description || ''}`;
            }
        }
        
        // Enhanced logging with user context
        console.log(`\n📊 RELATIONSHIP ASSIGNMENT FOR USER:`);
        console.log(`   Paper: "${child.title}"`);
        console.log(`   Year: ${child.year || 'Unknown'}`);
        console.log(`   Authors: ${child.authors ? child.authors.slice(0, 2).join(', ') + (child.authors.length > 2 ? '...' : '') : 'Unknown'}`);
        console.log(`   📋 Context Available: ${child.context ? 'YES' : 'NO'}`);
        if (child.context) {
            console.log(`   📝 Context Preview: "${child.context.substring(0, 100)}${child.context.length > 100 ? '...' : ''}"`);
        }
        console.log(`   🏷️  ASSIGNED RELATIONSHIP: ${type.toUpperCase()}`);
        console.log(`   📖 Description: ${rel?.relationship?.description || 'No description provided'}`);
        console.log(`   🤖 Analysis Method: ${rel?.relationship?.method || 'AI'}`);
        if (rel?.relationship?.confidence) {
            console.log(`   🎯 Confidence: ${rel.relationship.confidence.toUpperCase()}`);
        }
        
        if (type === 'unknown') {
            const reason = child.context ? "AI analysis of the provided context was inconclusive." : "No specific citation context was found in the PDF.";
            console.log(`   ⚠️  REASON FOR UNKNOWN: ${reason}`);
        } else {
            console.log(`   ✅ RELATIONSHIP SUCCESSFULLY DETERMINED`);
        }
        console.log(`   ────────────────────────────────────────`);
    });

    const enrichedChildren = children.map((child, index) => ({
      ...child,
      relationship: relationships[index]?.relationship || null
    }));

    // Add summary statistics for user
    const relationshipStats = {};
    enrichedChildren.forEach(child => {
      const type = child.relationship?.type || 'unknown';
      relationshipStats[type] = (relationshipStats[type] || 0) + 1;
    });
    
    console.log(`\n📊 FINAL RELATIONSHIP DISTRIBUTION FOR USER:`);
    console.log(`   📈 Total Citations Analyzed: ${enrichedChildren.length}`);
    console.log(`   🏷️  Relationship Breakdown:`);
    Object.entries(relationshipStats).forEach(([type, count]) => {
      const percentage = ((count / enrichedChildren.length) * 100).toFixed(1);
      console.log(`      ${type.toUpperCase()}: ${count} citations (${percentage}%)`);
    });
    console.log(`   ═══════════════════════════════════════════════════════════`);

    const formattedTree = formatRelationshipsForTree(root, enrichedChildren);

    // Save to cache
    await saveCitationTreeToCache(cleanId, formattedTree);

    return NextResponse.json(formattedTree);

  } catch (err) {
    console.error("Semantic citation analysis failed:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}

function extractRootMetadata(tree) {
  const meta = tree.metadata || {};
  const rawTitle = tree.title || meta.title || '';
  const cleanTitle = typeof rawTitle === 'string' ? rawTitle.trim() : '';

  return {
    id: tree.id || meta.id || '',
    title: cleanTitle || tree.id || 'Untitled',
    abstract: tree.abstract || meta.abstract || 'No abstract available',
    authors: tree.authors || meta.authors || [],
    year: tree.year || meta.year || '',
    citations: tree.citations ?? meta.citations ?? 0,
    url: tree.url || meta.url || '#'
  };
}
