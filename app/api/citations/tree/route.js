import { NextResponse } from 'next/server'
import { buildCitationTree } from '@/lib/paper_search/citationGraph'
import { extractCitationsFromPdf } from '@/lib/paper_search/pdfCitationExtractor'

export async function GET(request) {
  const startTime = Date.now();
  const MAX_EXECUTION_TIME = 45000; // 45 seconds max
  
  try {
    const { searchParams } = new URL(request.url)
    let cleanId = searchParams.get("id")
    const title = searchParams.get("title")?.trim()
    const depth = parseInt(searchParams.get("depth") || "1") // Default to 1 for direct citations

    if (!cleanId) {
      console.error("💥 No paper ID could be resolved.")
      return NextResponse.json({ error: "Missing paper ID" }, { status: 400 })
    }

    // 🧼 Clean arXiv IDs
    if (cleanId.startsWith("arXiv:")) {
      cleanId = cleanId.substring(6);
    }
    cleanId = cleanId.replace(/v\d+$/, ""); // Remove version

    const isValidArxiv = /^\d{4}\.\d{4,5}$/.test(cleanId);
    if (!isValidArxiv) {
      console.error("💥 Invalid arXiv ID format:", cleanId);
      return NextResponse.json({ error: "Invalid arXiv ID format" }, { status: 400 });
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
    
    // Step 1: Extract citations with relationship analysis with timeout
    let citations;
    try {
      citations = await Promise.race([
        extractCitationsFromPdf(cleanId),
        timeoutPromise
      ]);
    } catch (error) {
      if (error.message.includes('timed out')) {
        console.error("⏰ Citation extraction timed out for:", cleanId);
        return NextResponse.json({ 
          error: "Citation extraction is taking too long. Please try again later.",
          timeout: true 
        }, { status: 504 });
      }
      throw error;
    }

    // Check execution time
    const elapsedTime = Date.now() - startTime;
    if (elapsedTime > MAX_EXECUTION_TIME * 0.8) { // 80% of max time
      console.warn("⚠️ Approaching timeout, returning simplified tree");
      const quickTree = await buildCitationTree(cleanId, 0); // Simplified tree
      return NextResponse.json({ 
        tree: quickTree, 
        message: "Simplified citation tree due to processing time limits." 
      });
    }

    if (!citations || citations.length === 0) {
      console.warn("⚠️ No citations found or extracted for:", cleanId);
      // Return a tree with only the root node
      const emptyTree = await buildCitationTree(cleanId, 0); // Depth 0
      return NextResponse.json({ tree: emptyTree, message: "No citations found for this paper." });
    }
    
    // Step 2: Build the tree using the enriched citation data with timeout
    console.log("🌳 Building citation tree with enriched data...");
    let citationTree;
    try {
      citationTree = await Promise.race([
        buildCitationTree(cleanId, depth, citations),
        timeoutPromise
      ]);
    } catch (error) {
      if (error.message.includes('timed out')) {
        console.error("⏰ Citation tree building timed out for:", cleanId);
        // Fallback: try with reduced depth
        try {
          const fallbackTree = await buildCitationTree(cleanId, 0, citations.slice(0, 10));
          return NextResponse.json({ 
            tree: fallbackTree,
            message: "Simplified citation tree due to processing time limits.",
            fallback: true
          });
        } catch (fallbackError) {
          return NextResponse.json({ 
            error: "Citation tree generation is taking too long. Please try again later.",
            timeout: true 
          }, { status: 504 });
        }
      }
      throw error;
    }

    if (!citationTree) {
      console.error("💥 Citation tree build failed for:", cleanId)
      return NextResponse.json({ error: "Could not build citation tree" }, { status: 404 })
    }

    console.log("✅ Citation tree generated with", citationTree.children?.length || 0, "citations");

    // User completion summary
    const endTime = new Date();
    const duration = Date.now() - startTime;
    console.log(`\n🎉 CITATION TREE GENERATION COMPLETED FOR USER:`);
    console.log(`   📄 Paper: ${title || cleanId}`);
    console.log(`   📊 Total Citations Found: ${citationTree.children?.length || 0}`);
    console.log(`   ⏱️  Processing Time: ${(duration / 1000).toFixed(1)} seconds`);
    console.log(`   ✅ Completed at: ${endTime.toLocaleTimeString()}`);
    console.log(`   🌳 Tree Status: SUCCESS`);
    console.log(`   ═══════════════════════════════════════════`);

    const response = NextResponse.json({
      tree: citationTree,
      message: "Citation tree generated successfully",
      processingTime: Date.now() - startTime
    });

    // Prevent caching
    response.headers.set('Cache-Control', 'no-store, no-cache');
    response.headers.set('Pragma', 'no-cache');

    return response;

  } catch (error) {
    console.error("💥 Error in citation tree API:", error)
    return NextResponse.json(
      { error: "Failed to generate citation tree", details: error.message },
      { status: 500 }
    )
  }
}
