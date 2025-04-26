// scripts/create-cache-tables.js
// Run this script to create the necessary cache tables in Supabase

import { createClient } from '@supabase/supabase-js';

// Create a Supabase client for this script
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

async function createCacheTables() {
  console.log("Creating cache tables in Supabase...");

  try {
    // Check if paper_metadata table exists
    const { data: paperMetadataExists, error: checkError1 } = await supabase
      .from('paper_metadata')
      .select('count')
      .limit(1)
      .catch(() => ({ data: null, error: { message: "Table doesn't exist" } }));

    if (!paperMetadataExists) {
      console.log("Creating paper_metadata table...");
      
      // Create paper_metadata table
      await supabase.rpc('create_table_if_not_exists', {
        table_name: 'paper_metadata',
        columns: `
          paper_id TEXT PRIMARY KEY,
          metadata JSONB NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        `
      });
      
      // Create index on updated_at for expiration queries
      await supabase.rpc('create_index_if_not_exists', {
        index_name: 'paper_metadata_updated_at_idx',
        table_name: 'paper_metadata',
        columns: 'updated_at'
      });
      
      console.log("✅ paper_metadata table created");
    } else {
      console.log("✅ paper_metadata table already exists");
    }

    // Check if paper_citations table exists
    const { data: paperCitationsExists, error: checkError2 } = await supabase
      .from('paper_citations')
      .select('count')
      .limit(1)
      .catch(() => ({ data: null, error: { message: "Table doesn't exist" } }));

    if (!paperCitationsExists) {
      console.log("Creating paper_citations table...");
      
      // Create paper_citations table
      await supabase.rpc('create_table_if_not_exists', {
        table_name: 'paper_citations',
        columns: `
          paper_id TEXT PRIMARY KEY,
          citations JSONB NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        `
      });
      
      // Create index on updated_at for expiration queries
      await supabase.rpc('create_index_if_not_exists', {
        index_name: 'paper_citations_updated_at_idx',
        table_name: 'paper_citations',
        columns: 'updated_at'
      });
      
      console.log("✅ paper_citations table created");
    } else {
      console.log("✅ paper_citations table already exists");
    }

    // Check if citation_trees table exists
    const { data: citationTreesExists, error: checkError3 } = await supabase
      .from('citation_trees')
      .select('count')
      .limit(1)
      .catch(() => ({ data: null, error: { message: "Table doesn't exist" } }));

    if (!citationTreesExists) {
      console.log("Creating citation_trees table...");
      
      // Create citation_trees table
      await supabase.rpc('create_table_if_not_exists', {
        table_name: 'citation_trees',
        columns: `
          paper_id TEXT PRIMARY KEY,
          tree JSONB NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        `
      });
      
      // Create index on updated_at for expiration queries
      await supabase.rpc('create_index_if_not_exists', {
        index_name: 'citation_trees_updated_at_idx',
        table_name: 'citation_trees',
        columns: 'updated_at'
      });
      
      console.log("✅ citation_trees table created");
    } else {
      console.log("✅ citation_trees table already exists");
    }

    console.log("✅ All cache tables created successfully");
  } catch (error) {
    console.error("❌ Error creating cache tables:", error);
  } finally {
    process.exit(0);
  }
}

// Run the function
createCacheTables();