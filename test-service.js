#!/usr/bin/env node

// Test script for the Citation Tree Service
// Run with: node test-service.js

const BASE_URL = process.env.SERVICE_URL || 'http://localhost:8080';

async function testHealth() {
  console.log('🧪 Testing health endpoint...');
  try {
    const response = await fetch(`${BASE_URL}/health`);
    const data = await response.json();
    console.log('✅ Health check passed:', data);
    return true;
  } catch (error) {
    console.error('❌ Health check failed:', error.message);
    return false;
  }
}

async function testCitationTree() {
  console.log('\n🧪 Testing citation tree generation...');
  try {
    const response = await fetch(`${BASE_URL}/api/citations/tree`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paperInput: '2501.02493',
        options: { timeout: 300000 }
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(`HTTP ${response.status}: ${errorData.error}`);
    }

    const data = await response.json();
    console.log('✅ Citation tree generation successful!');
    console.log(`📊 Tree ID: ${data.tree.id}`);
    console.log(`📄 Title: ${data.tree.title}`);
    console.log(`📚 Citations: ${data.tree.children?.length || 0}`);
    console.log(`⏱️ Processing time: ${data.processingTime}ms`);
    console.log(`🏷️ Source: ${data.source}`);
    return true;
  } catch (error) {
    console.error('❌ Citation tree generation failed:', error.message);
    return false;
  }
}

async function testBatchProcessing() {
  console.log('\n🧪 Testing batch processing...');
  try {
    const response = await fetch(`${BASE_URL}/api/citations/tree/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        papers: ['2501.02493'],
        options: { maxBatchSize: 2 }
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(`HTTP ${response.status}: ${errorData.error}`);
    }

    const data = await response.json();
    console.log('✅ Batch processing successful!');
    console.log(`📊 Summary: ${data.summary.successful}/${data.summary.total} papers processed`);
    console.log(`🏷️ Source: ${data.source}`);
    return true;
  } catch (error) {
    console.error('❌ Batch processing failed:', error.message);
    return false;
  }
}

async function testInvalidInput() {
  console.log('\n🧪 Testing invalid input handling...');
  try {
    const response = await fetch(`${BASE_URL}/api/citations/tree`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    if (response.status === 400) {
      const errorData = await response.json();
      console.log('✅ Invalid input properly rejected:', errorData.error);
      return true;
    } else {
      throw new Error(`Expected 400 status, got ${response.status}`);
    }
  } catch (error) {
    console.error('❌ Invalid input test failed:', error.message);
    return false;
  }
}

async function runAllTests() {
  console.log('🚀 Starting Citation Tree Service Tests');
  console.log(`📍 Service URL: ${BASE_URL}`);
  console.log('');

  const tests = [
    { name: 'Health Check', fn: testHealth },
    { name: 'Citation Tree Generation', fn: testCitationTree },
    { name: 'Batch Processing', fn: testBatchProcessing },
    { name: 'Invalid Input Handling', fn: testInvalidInput }
  ];

  let passed = 0;
  let total = tests.length;

  for (const test of tests) {
    console.log(`\n${'='.repeat(50)}`);
    console.log(`🧪 Running: ${test.name}`);
    console.log(`${'='.repeat(50)}`);
    
    const success = await test.fn();
    if (success) passed++;
    
    // Add delay between tests
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  console.log(`\n${'='.repeat(50)}`);
  console.log('📊 Test Results Summary');
  console.log(`${'='.repeat(50)}`);
  console.log(`✅ Passed: ${passed}/${total}`);
  console.log(`❌ Failed: ${total - passed}/${total}`);
  
  if (passed === total) {
    console.log('\n🎉 All tests passed! The service is working correctly.');
  } else {
    console.log('\n⚠️ Some tests failed. Check the logs above for details.');
    process.exit(1);
  }
}

// Handle command line arguments
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`
Usage: node test-service.js [options]

Options:
  --url <url>     Service URL to test (default: http://localhost:8080)
  --help, -h      Show this help message

Examples:
  node test-service.js
  node test-service.js --url https://citation-tree-service-xxxxx-uc.a.run.app
  `);
  process.exit(0);
}

// Parse custom URL if provided
const urlIndex = process.argv.indexOf('--url');
if (urlIndex !== -1 && process.argv[urlIndex + 1]) {
  process.env.SERVICE_URL = process.argv[urlIndex + 1];
  console.log(`🔧 Using custom service URL: ${process.env.SERVICE_URL}`);
}

// Run tests
runAllTests().catch(error => {
  console.error('💥 Test suite failed:', error);
  process.exit(1);
});
