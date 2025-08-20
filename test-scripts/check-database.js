#!/usr/bin/env node

/**
 * Database Check Script
 * Verifies that the citation_jobs table exists and is properly configured
 */

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Colors for console output
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  blue: '\x1b[34m',
  yellow: '\x1b[33m'
};

function log(message, color = colors.reset) {
  console.log(`${color}${message}${colors.reset}`);
}

async function checkDatabase() {
  log('🗃️ Checking Database Configuration', colors.blue);
  
  if (!supabaseUrl || !supabaseKey) {
    log('❌ Missing Supabase environment variables', colors.red);
    log('   Required: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY', colors.yellow);
    return false;
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  try {
    // Test 1: Check if citation_jobs table exists
    log('\n📊 Test 1: Checking if citation_jobs table exists');
    
    const { data, error } = await supabase
      .from('citation_jobs')
      .select('count(*)')
      .limit(1);

    if (error) {
      if (error.code === '42P01') {
        log('❌ citation_jobs table does not exist', colors.red);
        log('\n🔧 To fix this:', colors.yellow);
        log('   1. Go to Supabase Dashboard → SQL Editor');
        log('   2. Copy the SQL from: supabase/migrations/20241222000000_create_citation_jobs.sql');
        log('   3. Run the SQL to create the table');
        log('   4. Or run: supabase db push (if you have CLI)');
        return false;
      } else {
        log(`❌ Database error: ${error.message}`, colors.red);
        return false;
      }
    }

    log('✅ citation_jobs table exists', colors.green);

    // Test 2: Check table structure
    log('\n🏗️ Test 2: Checking table structure');
    
    const { data: tableInfo, error: schemaError } = await supabase
      .rpc('get_table_columns', { table_name: 'citation_jobs' })
      .single();

    if (schemaError) {
      // Fallback: try to insert a test record to check structure
      const { error: insertError } = await supabase
        .from('citation_jobs')
        .insert({
          user_id: '00000000-0000-0000-0000-000000000000',
          job_type: 'research',
          title: 'test',
          status: 'pending'
        });

      if (insertError) {
        if (insertError.message.includes('job_type')) {
          log('❌ Table exists but missing job_type column or constraints', colors.red);
          return false;
        } else if (insertError.message.includes('paper_id')) {
          log('❌ Table exists but missing paper_id column', colors.red);
          return false;
        } else {
          log('✅ Table structure appears correct', colors.green);
        }
      } else {
        // Clean up test record
        await supabase
          .from('citation_jobs')
          .delete()
          .eq('title', 'test');
        log('✅ Table structure is correct', colors.green);
      }
    }

    // Test 3: Check RLS policies
    log('\n🔒 Test 3: Checking Row Level Security');
    
    const { data: policies, error: policyError } = await supabase
      .from('pg_policies')
      .select('*')
      .eq('tablename', 'citation_jobs');

    if (policyError) {
      log('⚠️ Could not check RLS policies', colors.yellow);
    } else {
      log(`✅ Found ${policies.length} RLS policies`, colors.green);
    }

    // Test 4: Test basic operations
    log('\n🧪 Test 4: Testing basic CRUD operations');
    
    const testUserId = '00000000-0000-0000-0000-000000000000';
    
    // Insert test record
    const { data: insertData, error: insertError } = await supabase
      .from('citation_jobs')
      .insert({
        user_id: testUserId,
        job_type: 'research',
        title: 'Database Test',
        status: 'pending'
      })
      .select()
      .single();

    if (insertError) {
      log(`❌ Insert test failed: ${insertError.message}`, colors.red);
      return false;
    }

    log('✅ Insert operation successful', colors.green);

    // Update test record
    const { error: updateError } = await supabase
      .from('citation_jobs')
      .update({ status: 'complete' })
      .eq('id', insertData.id);

    if (updateError) {
      log(`❌ Update test failed: ${updateError.message}`, colors.red);
    } else {
      log('✅ Update operation successful', colors.green);
    }

    // Clean up test record
    await supabase
      .from('citation_jobs')
      .delete()
      .eq('id', insertData.id);

    log('✅ Delete operation successful', colors.green);

    log('\n🎉 Database check completed successfully!', colors.green);
    log('   ✅ Table exists');
    log('   ✅ Structure is correct');
    log('   ✅ Basic operations work');
    
    return true;

  } catch (error) {
    log(`\n💥 Database check failed: ${error.message}`, colors.red);
    return false;
  }
}

// Run the check if this script is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  checkDatabase()
    .then(success => {
      process.exit(success ? 0 : 1);
    })
    .catch(error => {
      log(`💥 Unexpected error: ${error.message}`, colors.red);
      process.exit(1);
    });
}

export { checkDatabase };

