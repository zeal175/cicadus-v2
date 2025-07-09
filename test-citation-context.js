import { buildCitationTree } from './lib/paper_search/citationGraph.js';
import { invalidateCache } from './lib/paper_search/paperMetadataCache.js';

const paperId = "2501.17799";

console.log("🧪 TESTING ENHANCED CITATION CONTEXT LOGGING");
console.log("=".repeat(60));
console.log(`📄 Paper ID: ${paperId}`);
console.log("=".repeat(60));

console.log("\n🧹 Clearing cache to force fresh extraction...");
await invalidateCache(paperId, 'all');

console.log("\n🌳 Building citation tree with enhanced context logging...");
console.log("📋 Watch for the following log sections:");
console.log("   ⚡ Lightning context extraction (fast author-year matching)");
console.log("   🔄 Comprehensive context extraction (numbered references + complex patterns)");
console.log("   🔍 Context usage in relationship analysis");
console.log("   🔄 Fallback analysis with context");
console.log("\n" + "-".repeat(60));

try {
  const tree = await buildCitationTree(paperId);
  
  console.log("\n" + "=".repeat(60));
  console.log("✅ CITATION TREE GENERATION COMPLETE");
  console.log("=".repeat(60));
  console.log(`📊 Total citations processed: ${tree.children?.length || 0}`);
  console.log(`📝 Citations with context: ${tree.children?.filter(c => c.context)?.length || 0}`);
  console.log(`🎯 Final tree title: "${tree.title}"`);
  
  if (tree.children && tree.children.length > 0) {
    console.log("\n📋 Sample citations with context:");
    tree.children.slice(0, 3).forEach((citation, i) => {
      console.log(`\n   ${i + 1}. "${citation.title?.substring(0, 40)}..."`);
      if (citation.context) {
        console.log(`      📝 Context: "${citation.context.substring(0, 100)}..."`);
        console.log(`      🔗 Relationship: ${citation.relationship?.type || 'unknown'}`);
      } else {
        console.log(`      📝 Context: NO CONTEXT FOUND`);
      }
    });
  }
  
} catch (error) {
  console.error("❌ Error building citation tree:", error.message);
}

console.log("\n🏁 Test complete!");
process.exit(0); 