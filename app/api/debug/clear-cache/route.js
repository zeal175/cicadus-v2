import { NextResponse } from 'next/server';
import { invalidateCache } from '@/lib/paper_search/paperMetadataCache';
import { supabase } from '@/lib/supabase';

export async function POST(request) {
  try {
    const { paperId, clearAllRelationships = false } = await request.json();
    
    if (!paperId && !clearAllRelationships) {
      return NextResponse.json({ error: "Paper ID is required or set clearAllRelationships to true" }, { status: 400 });
    }
    
    if (clearAllRelationships) {
      console.log("🧹 Clearing ALL relationship caches...");
      
      // Clear all paper_citations (relationship cache)
      const { error: citationsError } = await supabase
        .from('paper_citations')
        .delete()
        .neq('paper_id', ''); // Delete all records
      
      if (citationsError) {
        console.error("❌ Error clearing paper_citations:", citationsError);
      } else {
        console.log("✅ Cleared all paper_citations");
      }
      
      return NextResponse.json({ 
        success: true, 
        message: "All relationship caches cleared successfully" 
      });
    }
    
    console.log("🧹 Clearing cache for paper:", paperId);
    
    // Clear all caches for this paper
    await invalidateCache(paperId, 'all');
    
    console.log("✅ Cache cleared successfully for paper:", paperId);
    
    return NextResponse.json({ 
      success: true, 
      message: `Cache cleared for paper ${paperId}` 
    });
    
  } catch (error) {
    console.error("❌ Error clearing cache:", error);
    return NextResponse.json({ 
      error: "Internal server error", 
      message: error.message 
    }, { status: 500 });
  }
} 