// Test database connection and table existence
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function testConnection() {
  console.log('🔍 Testing database connection...');
  
  try {
    // Test basic connection
    const { data, error } = await supabase
      .from('taxonomy_topics')
      .select('count')
      .limit(1);
    
    if (error) {
      console.error('❌ Database connection failed:', error.message);
      console.log('💡 Make sure to:');
      console.log('1. Run the migrations in Supabase');
      console.log('2. Check your environment variables');
      console.log('3. Verify the service role key has proper permissions');
      return false;
    }
    
    console.log('✅ Database connection successful');
    return true;
  } catch (err) {
    console.error('❌ Connection error:', err.message);
    return false;
  }
}

// Run the test
if (require.main === module) {
  testConnection();
}

module.exports = { testConnection };
