import { NextResponse } from 'next/server'
import { buildCitationTree, analyzeRelationshipsForCitations } from '@/lib/paper_search/citationGraph'
import { extractCitationsFromPdf } from '@/lib/paper_search/pdfCitationExtractor'
import { analyzeCitationRelationshipBatch } from '@/lib/paper_search/geminiRelationshipAnalyzer'

export async function GET(request) {
  const startTime = Date.now();
  const MAX_EXECUTION_TIME = 45000; // 45 seconds max
  
  try {
    // Wrap the entire URL parsing in try/catch
    let cleanId, title, depth;
    try {
      const { searchParams } = new URL(request.url)
      cleanId = searchParams.get("id")
      title = searchParams.get("title")?.trim()
      depth = parseInt(searchParams.get("depth") || "1") // Default to 1 for direct citations
    } catch (urlError) {
      console.error("💥 Invalid request URL:", urlError);
      return NextResponse.json({ 
        error: "Invalid request URL", 
        details: urlError.message 
      }, { 
        status: 400,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache'
        }
      });
    }

    if (!cleanId) {
      console.error("💥 No paper ID could be resolved.")
      return NextResponse.json({ 
        error: "Missing paper ID" 
      }, { 
        status: 400,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache'
        }
      });
    }

    // 🧼 Clean arXiv IDs
    if (cleanId.startsWith("arXiv:")) {
      cleanId = cleanId.substring(6);
    }
    cleanId = cleanId.replace(/v\d+$/, ""); // Remove version

    const isValidArxiv = /^\d{4}\.\d{4,5}$/.test(cleanId);
    if (!isValidArxiv) {
      console.error("💥 Invalid arXiv ID format:", cleanId);
      return NextResponse.json({ 
        error: "Invalid arXiv ID format" 
      }, { 
        status: 400,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache'
        }
      });
    }
    
    console.log("🔑 Processing citations for:", cleanId);
    
    // User-friendly logging
    console.log(`\n🚀 STARTING CITATION TREE GENERATION FOR USER:`);
    console.log(`   📄 Paper ID: ${cleanId}`);
    console.log(`   📝 Paper Title: ${title || 'Not provided'}`);
    console.log(`   📊 Analysis Depth: ${depth} level(s)`);
    console.log(`   ⏱️  Started at: ${new Date().toLocaleTimeString()}`);
    console.log(`   ═══════════════════════════════════════════`);
    
    // Timeout handler
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('Citation tree generation timed out')), MAX_EXECUTION_TIME);
    });
    
    // Step 1: Extract citations
    let citations;
    try {
      citations = await Promise.race([
        extractCitationsFromPdf(cleanId),
        timeoutPromise
      ]);
    } catch (error) {
      console.error("💥 Citation extraction error:", error);
      return NextResponse.json({ 
        error: error.message.includes('timed out') 
          ? "Citation extraction is taking too long. Please try again later."
          : "Failed to extract citations",
        details: error.message,
        timeout: error.message.includes('timed out')
      }, { 
        status: error.message.includes('timed out') ? 504 : 500,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache'
        }
      });
    }

    if (!citations || citations.length === 0) {
      console.warn("⚠️ No citations found or extracted for:", cleanId);
      try {
        const emptyTree = await buildCitationTree(cleanId, 0); // Depth 0
        return NextResponse.json({ 
          tree: emptyTree, 
          message: "No citations found for this paper." 
        }, {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store, no-cache'
          }
        });
      } catch (treeError) {
        console.error("💥 Failed to build empty tree:", treeError);
        return NextResponse.json({ 
          error: "Failed to build citation tree",
          details: treeError.message
        }, { 
          status: 500,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store, no-cache'
          }
        });
      }
    }

    // Step 2: Analyze relationships
    console.log("🔍 Analyzing citation relationships...");
    let enrichedCitations;
    try {
      // Process citations in batches
      const batchSize = 5;
      const batches = [];
      for (let i = 0; i < citations.length; i += batchSize) {
        batches.push(citations.slice(i, i + batchSize));
      }
      
      console.log(`\n🔬 STARTING RELATIONSHIP ANALYSIS:`);
      console.log(`   📄 Parent Paper: "${title || cleanId}"`);
      console.log(`   📊 Total Citations: ${citations.length}`);
      console.log(`   🔄 Processing ${batches.length} batches of ${batchSize} citations each`);
      
      const relationships = [];
      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        console.log(`\n   📦 Batch ${i + 1}/${batches.length}:`);
        
        try {
          const batchResults = await Promise.race([
            analyzeCitationRelationshipBatch(batch, { title: title || cleanId }),
            timeoutPromise
          ]);
          relationships.push(...batchResults);
          
          // Add delay between batches
          if (i < batches.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
        } catch (batchError) {
          console.warn(`   ⚠️ Batch ${i + 1} failed:`, batchError.message);
          // Add fallback relationships for failed batch
          batch.forEach(() => {
            relationships.push({
              type: "unknown",
              description: `Batch ${i + 1} analysis failed: ${batchError.message}`,
              confidence: "low",
              method: "batch_error"
            });
          });
        }
      }
      
      // Enrich citations with relationships
      enrichedCitations = citations.map((citation, index) => ({
        ...citation,
        relationship: relationships[index] || {
          type: "unknown",
          description: "No relationship analysis available",
          confidence: "low",
          method: "missing"
        }
      }));
      
    } catch (error) {
      console.error("💥 Relationship analysis error:", error);
      // If relationship analysis fails, continue with unenriched citations
      console.log("⚠️ Continuing with unenriched citations due to analysis failure");
      enrichedCitations = citations.map(citation => ({
        ...citation,
        relationship: {
          type: "unknown",
          description: "Relationship analysis failed",
          confidence: "low",
          method: "error_fallback"
        }
      }));
    }
    
    // Check execution time after relationship analysis
    const elapsedTime = Date.now() - startTime;
    if (elapsedTime > MAX_EXECUTION_TIME * 0.8) {
      console.warn("⚠️ Approaching timeout after relationship analysis");
      try {
        const quickTree = await buildCitationTree(cleanId, 0, enrichedCitations);
        return NextResponse.json({ 
          tree: quickTree, 
          message: "Simplified citation tree due to processing time limits." 
        }, {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store, no-cache'
          }
        });
      } catch (treeError) {
        console.error("💥 Failed to build quick tree:", treeError);
        return NextResponse.json({ 
          error: "Failed to build citation tree",
          details: treeError.message
        }, { 
          status: 500,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store, no-cache'
          }
        });
      }
    }
    
    // Step 3: Build the tree using the enriched citation data
    console.log("🌳 Building citation tree with enriched data...");
    let citationTree;
    try {
      citationTree = await Promise.race([
        buildCitationTree(cleanId, depth, enrichedCitations),
        timeoutPromise
      ]);
    } catch (error) {
      if (error.message.includes('timed out')) {
        console.error("⏰ Citation tree building timed out for:", cleanId);
        try {
          const fallbackTree = await buildCitationTree(cleanId, 0, enrichedCitations);
          return NextResponse.json({ 
            tree: fallbackTree,
            message: "Simplified citation tree due to processing time limits.",
            fallback: true
          }, {
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store, no-cache'
            }
          });
        } catch (fallbackError) {
          return NextResponse.json({ 
            error: "Citation tree generation is taking too long. Please try again later.",
            timeout: true 
          }, { 
            status: 504,
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store, no-cache'
            }
          });
        }
      }
      throw error;
    }

    if (!citationTree) {
      console.error("💥 Citation tree build failed for:", cleanId)
      return NextResponse.json({ error: "Could not build citation tree" }, { status: 404 })
    }

    // Calculate relationship statistics
    const relationshipStats = {};
    let successfulRelationships = 0;
    citationTree.children.forEach(node => {
      const type = node.relationship?.type?.toLowerCase() || 'unknown';
      relationshipStats[type] = (relationshipStats[type] || 0) + 1;
      if (type !== 'unknown') {
        successfulRelationships++;
      }
    });

    // User completion summary
    const duration = Date.now() - startTime;
    console.log(`\n🎉 CITATION TREE GENERATION COMPLETED:`);
    console.log(`   📄 Paper: ${title || cleanId}`);
    console.log(`   📊 Total Citations: ${citationTree.children?.length || 0}`);
    console.log(`   ⏱️  Processing Time: ${(duration / 1000).toFixed(1)} seconds`);
    console.log(`   ✅ Completed at: ${new Date().toLocaleTimeString()}`);
    console.log(`   \n   📈 RELATIONSHIP ANALYSIS:`);
    console.log(`   🎯 Successfully Analyzed: ${successfulRelationships} of ${citationTree.children.length}`);
    console.log(`   📊 By Type:`);
    Object.entries(relationshipStats)
      .sort(([typeA, countA], [typeB, countB]) => {
        if (typeA === 'unknown') return 1;
        if (typeB === 'unknown') return -1;
        return countB - countA;
      })
      .forEach(([type, count]) => {
        const percentage = ((count / citationTree.children.length) * 100).toFixed(1);
        console.log(`      • ${type.padEnd(12)}: ${count.toString().padStart(3)} (${percentage}%)`);
      });
    console.log(`   ═══════════════════════════════════════════`);

    const response = NextResponse.json({
      tree: citationTree,
      message: "Citation tree generated successfully",
      processingTime: duration,
      relationshipStats: {
        total: citationTree.children.length,
        successful: successfulRelationships,
        types: relationshipStats
      }
    });

    // Set proper headers
    response.headers.set('Content-Type', 'application/json');
    response.headers.set('Cache-Control', 'no-store, no-cache');
    response.headers.set('Pragma', 'no-cache');

    return response;

  } catch (error) {
    console.error("💥 Error in citation tree API:", error);
    
    // Ensure error response also has proper headers
    return NextResponse.json(
      { 
        error: "Failed to generate citation tree", 
        details: error.message,
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
      },
      { 
        status: 500,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache'
        }
      }
    );
  }
}
