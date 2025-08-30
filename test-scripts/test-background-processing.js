#!/usr/bin/env node

/**
 * Test script for background citation job processing
 * This script tests the new background processing system
 */

import fetch from 'node-fetch';

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://127.0.0.1:3000';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SERVICE_ROLE_KEY) {
  console.error('❌ SUPABASE_SERVICE_ROLE_KEY environment variable is required');
  process.exit(1);
}

async function testBackgroundProcessing() {
  console.log('🧪 Testing background citation job processing...');
  console.log(`📍 Base URL: ${BASE_URL}`);
  
  try {
    // Test 1: Create a citation tree job
    console.log('\n📋 Test 1: Creating citation tree job...');
    
    const jobData = {
      jobType: 'citation_tree',
      title: 'Test Citation Tree Job',
      paperId: '2401.00001' // Test arXiv ID
    };
    
    const createResponse = await fetch(`${BASE_URL}/api/citation-jobs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${SERVICE_ROLE_KEY}`
      },
      body: JSON.stringify(jobData)
    });
    
    if (!createResponse.ok) {
      const errorText = await createResponse.text();
      throw new Error(`Failed to create job: ${createResponse.status} - ${errorText}`);
    }
    
    const createResult = await createResponse.json();
    console.log('✅ Job created successfully:', createResult);
    
    const jobId = createResult.jobId;
    
    // Test 2: Check job status
    console.log('\n📊 Test 2: Checking job status...');
    
    const statusResponse = await fetch(`${BASE_URL}/api/citation-jobs?id=${jobId}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${SERVICE_ROLE_KEY}`
      }
    });
    
    if (!statusResponse.ok) {
      const errorText = await statusResponse.text();
      throw new Error(`Failed to check job status: ${statusResponse.status} - ${errorText}`);
    }
    
    const statusResult = await statusResponse.json();
    console.log('✅ Job status retrieved:', statusResult);
    
    // Test 3: Wait for job completion (with timeout)
    console.log('\n⏳ Test 3: Waiting for job completion...');
    
    const maxWaitTime = 120000; // 2 minutes
    const checkInterval = 5000; // Check every 5 seconds
    const startTime = Date.now();
    
    while (Date.now() - startTime < maxWaitTime) {
      await new Promise(resolve => setTimeout(resolve, checkInterval));
      
      const checkResponse = await fetch(`${BASE_URL}/api/citation-jobs?id=${jobId}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${SERVICE_ROLE_KEY}`
        }
      });
      
      if (checkResponse.ok) {
        const checkResult = await checkResponse.json();
        const job = checkResult.job;
        
        console.log(`📊 Job status: ${job.status} (${job.progress || 0}%)`);
        
        if (job.status === 'complete') {
          console.log('🎉 Job completed successfully!');
          console.log('📊 Final result:', JSON.stringify(job.result_json, null, 2));
          break;
        } else if (job.status === 'error') {
          console.error('❌ Job failed:', job.error_message);
          break;
        }
      }
    }
    
    if (Date.now() - startTime >= maxWaitTime) {
      console.log('⏰ Test timed out after 2 minutes');
    }
    
    console.log('\n✅ Background processing test completed!');
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    process.exit(1);
  }
}

// Run the test
testBackgroundProcessing().catch(console.error);
