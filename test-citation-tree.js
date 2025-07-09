import { supabase } from './lib/supabase.js';
import { buildCitationTree } from './lib/paper_search/citationGraph.js';
import { invalidateCache } from './lib/paper_search/paperMetadataCache.js';

const paperId = "2501.17799";

console.log("🧹 Clearing cache for paper:", paperId);

// Clear all caches for this paper
await invalidateCache(paperId, 'all');

console.log("🌳 Building citation tree for paper:", paperId);

// Build citation tree
const tree = await buildCitationTree(paperId);

console.log("✅ Citation tree built successfully!");
console.log("Final tree structure:", {
  id: tree.id,
  title: tree.title,
  authors: tree.authors,
  year: tree.year,
  abstract: tree.abstract ? tree.abstract.substring(0, 100) + "..." : "No abstract",
  url: tree.url,
  childrenCount: tree.children?.length || 0
});

process.exit(0); 