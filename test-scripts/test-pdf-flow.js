#!/usr/bin/env node

/**
 * Test script for PDF storage URL flow debugging
 * Usage: node test-scripts/test-pdf-flow.js <jobId>
 */

const jobId = process.argv[2];

if (!jobId) {
  console.error('❌ Please provide a job ID as an argument');
  console.log('Usage: node test-scripts/test-pdf-flow.js <jobId>');
  process.exit(1);
}

async function testPdfFlow() {
  try {
    console.log(`🔍 Testing PDF storage URL flow for jobId: ${jobId}`);
    
    const response = await fetch('http://localhost:3000/api/debug/pdf-storage-flow', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jobId: jobId,
        action: 'flow_check'
      })
    });

    if (!response.ok) {
      console.error(`❌ API request failed: ${response.status} ${response.statusText}`);
      const errorText = await response.text();
      console.error('Error response:', errorText);
      return;
    }

    const result = await response.json();
    
    console.log('\n📊 PDF Storage URL Flow Check Results:');
    console.log('=====================================');
    
    console.log(`\n🎯 Job ID: ${result.jobId}`);
    console.log(`⏰ Timestamp: ${result.timestamp}`);
    
    if (result.error) {
      console.log(`❌ Error: ${result.error}`);
    }
    
    console.log('\n📋 Flow Steps:');
    result.steps.forEach(step => {
      const status = step.success ? '✅' : '❌';
      console.log(`\n${status} Step ${step.step}: ${step.name}`);
      
      if (step.data) {
        console.log('   Data:', JSON.stringify(step.data, null, 2));
      }
      
      if (step.error) {
        console.log('   Error:', JSON.stringify(step.error, null, 2));
      }
    });
    
    if (result.summary) {
      console.log('\n📊 Summary:');
      console.log('===========');
      Object.entries(result.summary).forEach(([key, value]) => {
        const status = value === true ? '✅' : value === false ? '❌' : 'ℹ️';
        console.log(`${status} ${key}: ${value}`);
      });
      
      console.log(`\n🎯 Flow Status: ${result.summary.flow_status}`);
      
      if (result.summary.flow_status === 'COMPLETE') {
        console.log('✅ PDF storage URL flow is working correctly!');
      } else {
        console.log('❌ PDF storage URL flow has issues that need to be addressed.');
      }
    }
    
  } catch (error) {
    console.error('❌ Error running flow test:', error);
  }
}

testPdfFlow();

