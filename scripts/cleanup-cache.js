// scripts/cleanup-cache.js
// Run this script periodically to clean up expired cache entries

import { createClient } from '@supabase/supabase-js';

// Create a Supabase client for this script
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

// Cache expiration times in days
const CACHE_EXPIRATION = {
  METADATA: 30,    // 30 days for paper metadata
  CITATIONS: 14,   // 14 days for citation relationships
  TREES: 7         // 7 days for citation trees
};

async function cleanupCache() {
  console.log("Cleaning up expired cache entries...");
  const now = new Date();
  
  try {
    // Clean up paper_metadata table
    const metadataExpiration = new Date(now);
    metadataExpiration.setDate(now.getDate() - CACHE_EXPIRATION.METADATA);
    
    const { data: deletedMetadata, error: metadataError } = await supabase
      .from('paper_metadata')
      .delete()
      .lt('updated_at', metadataExpiration.toISOString())
      .select('count');
    
    if (metadataError) {
      console.error("❌ Error cleaning up paper_metadata:", metadataError);
    } else {
      console.log(`✅ Deleted ${deletedMetadata?.length || 0} expired paper metadata entries`);
    }
    
    // Clean up paper_citations table
    const citationsExpiration = new Date(now);
    citationsExpiration.setDate(now.getDate() - CACHE_EXPIRATION.CITATIONS);
    
    const { data: deletedCitations, error: citationsError } = await supabase
      .from('paper_citations')
      .delete()
      .lt('updated_at', citationsExpiration.toISOString())
      .select('count');
    
    if (citationsError) {
      console.error("❌ Error cleaning up paper_citations:", citationsError);
    } else {
      console.log(`✅ Deleted ${deletedCitations?.length || 0} expired citation relationship entries`);
    }
    
    // Clean up citation_trees table
    const treesExpiration = new Date(now);
    treesExpiration.setDate(now.getDate() - CACHE_EXPIRATION.TREES);
    
    const { data: deletedTrees, error: treesError } = await supabase
      .from('citation_trees')
      .delete()
      .lt('updated_at', treesExpiration.toISOString())
      .select('count');
    
    if (treesError) {
      console.error("❌ Error cleaning up citation_trees:", treesError);
    } else {
      console.log(`✅ Deleted ${deletedTrees?.length || 0} expired citation tree entries`);
    }
    
    console.log("✅ Cache cleanup completed");
  } catch (error) {
    console.error("❌ Error during cache cleanup:", error);
  } finally {
    process.exit(0);
  }
}

// Run the function
cleanupCache();