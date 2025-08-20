#!/usr/bin/env node

/**
 * Basic Workflow Test Script
 * Tests the complete research → citation tree workflow
 */

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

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

async function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function testBasicWorkflow() {
  log('🧪 Starting Basic Research → Citation Tree Workflow Test', colors.blue);
  
  try {
    // Step 1: Submit research job
    log('\n📝 Step 1: Submitting research job for "quantum computing"');
    
    const researchResponse = await fetch(`${BASE_URL}/api/citation-jobs`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        jobType: 'research',
        title: 'quantum computing'
      })
    });
    
    if (!researchResponse.ok) {
      throw new Error(`Research job submission failed: ${researchResponse.status} ${researchResponse.statusText}`);
    }
    
    const researchJob = await researchResponse.json();
    log(`✅ Research job created: ${researchJob.jobId}`, colors.green);
    
    // Step 2: Poll until research complete
    log('\n⏳ Step 2: Polling research job status...');
    let researchStatus;
    let pollCount = 0;
    const maxPolls = 60; // 2 minutes max
    
    do {
      await delay(2000);
      pollCount++;
      
      const statusResponse = await fetch(`${BASE_URL}/api/citation-jobs/status/${researchJob.jobId}`);
      
      if (!statusResponse.ok) {
        throw new Error(`Status check failed: ${statusResponse.status}`);
      }
      
      researchStatus = await statusResponse.json();
      log(`📊 Poll ${pollCount}: Research status = ${researchStatus.status}`, colors.yellow);
      
      if (pollCount >= maxPolls) {
        throw new Error('Research job timeout - exceeded maximum polling attempts');
      }
      
    } while (researchStatus.status === 'pending' || researchStatus.status === 'processing');
    
    if (researchStatus.status === 'complete') {
      log(`✅ Research completed with ${researchStatus.summary?.paperCount || 0} papers`, colors.green);
      
      // Validate research results
      if (!researchStatus.result || !researchStatus.result.papers || researchStatus.result.papers.length === 0) {
        throw new Error('Research completed but no papers found in results');
      }
      
      // Step 3: Submit citation tree job for first paper
      log('\n🌳 Step 3: Submitting citation tree job for first paper');
      const firstPaper = researchStatus.result.papers[0];
      
      log(`   📄 Selected paper: "${firstPaper.title}"`);
      log(`   🆔 Paper ID: ${firstPaper.id || 'title-based'}`);
      
      const citationResponse = await fetch(`${BASE_URL}/api/citation-jobs`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({
          jobType: 'citation_tree',
          title: firstPaper.title,
          paperId: firstPaper.id || firstPaper.title,
          researchJobId: researchJob.jobId
        })
      });
      
      if (!citationResponse.ok) {
        throw new Error(`Citation tree job submission failed: ${citationResponse.status}`);
      }
      
      const citationJob = await citationResponse.json();
      log(`✅ Citation tree job created: ${citationJob.jobId}`, colors.green);
      
      // Step 4: Poll until citation tree complete
      log('\n⏳ Step 4: Polling citation tree job status...');
      let citationStatus;
      pollCount = 0;
      const maxCitationPolls = 120; // 6 minutes max for citation tree
      
      do {
        await delay(3000); // Longer delay for citation tree processing
        pollCount++;
        
        const statusResponse = await fetch(`${BASE_URL}/api/citation-jobs/status/${citationJob.jobId}`);
        
        if (!statusResponse.ok) {
          throw new Error(`Citation status check failed: ${statusResponse.status}`);
        }
        
        citationStatus = await statusResponse.json();
        log(`🌳 Poll ${pollCount}: Citation tree status = ${citationStatus.status}`, colors.yellow);
        
        if (pollCount >= maxCitationPolls) {
          throw new Error('Citation tree job timeout - exceeded maximum polling attempts');
        }
        
      } while (citationStatus.status === 'pending' || citationStatus.status === 'processing');
      
      if (citationStatus.status === 'complete') {
        log(`✅ Citation tree completed with ${citationStatus.summary?.totalCitations || 0} citations`, colors.green);
        
        // Validate citation tree results
        if (!citationStatus.result || !citationStatus.result.citationTree) {
          throw new Error('Citation tree completed but no tree data found in results');
        }
        
        log('\n🎉 FULL WORKFLOW TEST PASSED!', colors.green);
        log('📊 Test Summary:', colors.blue);
        log(`   📝 Research Job: ${researchJob.jobId}`);
        log(`   📄 Papers Found: ${researchStatus.summary.paperCount}`);
        log(`   🌳 Citation Job: ${citationJob.jobId}`);
        log(`   🔗 Citations Found: ${citationStatus.summary.totalCitations}`);
        log(`   ⏱️  Total Test Time: ~${(pollCount * 3) + 30} seconds`);
        
        return {
          success: true,
          researchJobId: researchJob.jobId,
          citationJobId: citationJob.jobId,
          papersFound: researchStatus.summary.paperCount,
          citationsFound: citationStatus.summary.totalCitations
        };
        
      } else {
        throw new Error(`Citation tree failed: ${citationStatus.error || 'Unknown error'}`);
      }
      
    } else {
      throw new Error(`Research failed: ${researchStatus.error || 'Unknown error'}`);
    }
    
  } catch (error) {
    log(`\n❌ TEST FAILED: ${error.message}`, colors.red);
    log('🔍 Troubleshooting tips:', colors.yellow);
    log('   1. Check if the server is running on the correct port');
    log('   2. Verify database migrations have been applied');
    log('   3. Ensure API keys (Gemini, etc.) are configured');
    log('   4. Check server logs for background processing errors');
    
    return {
      success: false,
      error: error.message
    };
  }
}

// Run the test if this script is executed directly
if (require.main === module) {
  testBasicWorkflow()
    .then(result => {
      if (result.success) {
        process.exit(0);
      } else {
        process.exit(1);
      }
    })
    .catch(error => {
      log(`💥 Unexpected error: ${error.message}`, colors.red);
      process.exit(1);
    });
}

module.exports = { testBasicWorkflow };

