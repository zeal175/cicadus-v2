# Testing Guide: Async Citation Jobs Architecture

## 🧪 **Testing Overview**

This guide covers how to test the new async citation jobs system that separates research and citation tree operations.

### **What We're Testing:**
1. **Research Jobs**: Search queries → Paper results in accordion
2. **Citation Tree Jobs**: Paper selection → Citation tree display
3. **Polling System**: Real-time status updates
4. **Error Handling**: Failed jobs and edge cases
5. **UI Integration**: Citation Jobs Panel functionality

---

## 🚀 **Prerequisites & Setup**

### **1. Environment Setup**
```bash
# 1. Install dependencies
npm install

# 2. Ensure Supabase is configured
# Check these environment variables exist:
# NEXT_PUBLIC_SUPABASE_URL
# NEXT_PUBLIC_SUPABASE_ANON_KEY
# SUPABASE_SERVICE_ROLE_KEY

# 3. Run database migration
# Apply the new citation_jobs table schema
# File: supabase/migrations/20241222000000_create_citation_jobs.sql

# 4. Start development server (using IPv4 to avoid connection issues)
npm run dev

# 5. Quick connection test (run in separate terminal)
npm run test:connection
```

### **2. Required API Keys**
Ensure these are configured in your environment:
- **Gemini API Key**: For citation tree analysis
- **arXiv Access**: For paper search
- **Semantic Scholar Access**: For paper metadata

---

## 🔍 **Manual Testing Procedures**

### **Phase 1: Research Job Testing**

#### **Test 1.1: Basic Research Job Submission**
```
📍 GOAL: Verify research jobs are created and processed correctly

🎯 STEPS:
1. Open the app in browser
2. In chat, type: "research quantum computing"
3. Submit the message

✅ EXPECTED RESULTS:
- Message appears: "I'm searching for papers about 'quantum computing'"
- Citation Jobs panel opens automatically
- New job appears with:
  - Badge: "Research" 
  - Status: "Pending" → "Processing" → "Complete"
  - Title: "quantum computing"
- When complete, accordion of papers appears in chat
- Job shows "Papers found: X" in summary
```

#### **Test 1.2: Research Job Variations**
```
🎯 TEST QUERIES:
- "find papers about machine learning"
- "search literature on neural networks" 
- "research studies on climate change"

✅ EXPECTED: Each creates a separate research job
```

#### **Test 1.3: Research Job Error Handling**
```
🎯 STEPS:
1. Type: "research asdfghjklqwerty" (nonsense query)
2. Submit message

✅ EXPECTED:
- Job status becomes "Error"
- Error message appears in job panel
- User gets feedback about no papers found
```

### **Phase 2: Citation Tree Job Testing**

#### **Test 2.1: Citation Tree from Research Results**
```
📍 GOAL: Verify citation tree jobs work from paper selection

🎯 STEPS:
1. Complete a research job (from Test 1.1)
2. When accordion appears, select a paper
3. Click "Citation Tree" button on selected paper

✅ EXPECTED RESULTS:
- New job appears with:
  - Badge: "Citation Tree"
  - Status: "Pending" → "Processing" → "Complete"
  - Paper ID shown in job details
  - Reference to parent research job
- When complete, citation tree appears in split view
- Job shows "Citations found: X" in summary
```

#### **Test 2.2: Direct Citation Tree Job**
```
🎯 STEPS:
1. In chat, type: "citation tree for 1706.03762" (arXiv ID)
2. Submit message

✅ EXPECTED:
- Citation tree job created directly
- Background processing builds tree for specific paper
- Tree displays when complete
```

#### **Test 2.3: Citation Tree Error Handling**
```
🎯 STEPS:
1. Try citation tree for invalid paper ID
2. Try citation tree for paper without accessible PDF

✅ EXPECTED:
- Job status becomes "Error"
- Clear error message in job panel
- No tree display attempt
```

### **Phase 3: Polling & Real-time Updates**

#### **Test 3.1: Status Polling**
```
📍 GOAL: Verify real-time status updates work

🎯 STEPS:
1. Submit a research job
2. Watch Citation Jobs panel during processing
3. Monitor status changes

✅ EXPECTED:
- Status updates every 3 seconds
- Blue polling dot appears during active polling
- Progress bar appears for processing jobs
- Status badges update correctly
- Polling stops when job completes
```

#### **Test 3.2: Multiple Concurrent Jobs**
```
🎯 STEPS:
1. Submit research job for "quantum computing"
2. Immediately submit another for "machine learning"
3. From first results, select paper for citation tree
4. From second results, select different paper for citation tree

✅ EXPECTED:
- All jobs tracked independently
- Status updates work for all jobs
- No interference between jobs
- Proper job type identification
```

### **Phase 4: UI Integration Testing**

#### **Test 4.1: Citation Jobs Panel**
```
📍 GOAL: Verify panel functionality

🎯 STEPS:
1. Click "Citation Jobs" in sidebar
2. Submit various jobs
3. Test panel interactions

✅ EXPECTED:
- Panel opens/closes correctly
- Jobs display with proper badges
- Status updates appear in real-time
- Job details show correctly
- Refresh button works
- Error handling displays properly
```

#### **Test 4.2: Split View Integration**
```
🎯 STEPS:
1. Complete citation tree job
2. Verify split view opens automatically
3. Test split view with tree data

✅ EXPECTED:
- Split view opens when citation tree completes
- Tree data loads correctly
- Tree is interactive and functional
- Split view can be closed/reopened
```

### **Phase 5: Edge Cases & Error Scenarios**

#### **Test 5.1: Network Issues**
```
🎯 SIMULATION:
- Disconnect internet during job processing
- Reconnect and verify recovery

✅ EXPECTED:
- Polling handles network errors gracefully
- Jobs resume when connection restored
- Error counts don't exceed limits
```

#### **Test 5.2: Large Datasets**
```
🎯 STEPS:
1. Search for very broad topic (e.g., "artificial intelligence")
2. Select paper with many citations for citation tree

✅ EXPECTED:
- Research job handles large result sets
- Citation tree job processes without timeout
- UI remains responsive during processing
```

#### **Test 5.3: Invalid Inputs**
```
🎯 TEST CASES:
- Empty search queries
- Special characters in queries
- Very long queries
- Invalid paper IDs
- Malformed requests

✅ EXPECTED:
- Proper validation errors
- Graceful error handling
- No system crashes
```

---

## 🔧 **API Testing with curl/Postman**

### **Test API Endpoints Directly**

#### **Submit Research Job**
```bash
curl -X POST http://localhost:3000/api/citation-jobs \
  -H "Content-Type: application/json" \
  -d '{
    "jobType": "research",
    "title": "quantum computing"
  }'
```

#### **Submit Citation Tree Job**
```bash
curl -X POST http://localhost:3000/api/citation-jobs \
  -H "Content-Type: application/json" \
  -d '{
    "jobType": "citation_tree",
    "title": "Attention Is All You Need",
    "paperId": "1706.03762"
  }'
```

#### **Check Job Status**
```bash
curl http://localhost:3000/api/citation-jobs/status/JOB_ID_HERE
```

#### **List All Jobs**
```bash
curl http://localhost:3000/api/citation-jobs
```

---

## 🧪 **Automated Testing Scripts**

### **Quick Start Testing**
```bash
# Test connection and basic functionality
npm run test:connection

# Test authentication flow and middleware fixes
npm run test:auth

# Test complete workflow (research → citation tree)
npm run test:workflow
```

### **Test Script 1: Basic Workflow**
```javascript
// File: test-scripts/test-basic-workflow.js
async function testBasicWorkflow() {
  console.log('🧪 Testing Basic Research → Citation Tree Workflow');
  
  // Step 1: Submit research job
  const researchResponse = await fetch('/api/citation-jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jobType: 'research',
      title: 'quantum computing'
    })
  });
  
  const researchJob = await researchResponse.json();
  console.log('✅ Research job created:', researchJob.jobId);
  
  // Step 2: Poll until research complete
  let researchStatus;
  do {
    await new Promise(resolve => setTimeout(resolve, 2000));
    const statusResponse = await fetch(`/api/citation-jobs/status/${researchJob.jobId}`);
    researchStatus = await statusResponse.json();
    console.log('📊 Research status:', researchStatus.status);
  } while (researchStatus.status === 'pending' || researchStatus.status === 'processing');
  
  if (researchStatus.status === 'complete') {
    console.log('✅ Research completed with', researchStatus.summary.paperCount, 'papers');
    
    // Step 3: Submit citation tree job for first paper
    if (researchStatus.result.papers && researchStatus.result.papers.length > 0) {
      const firstPaper = researchStatus.result.papers[0];
      
      const citationResponse = await fetch('/api/citation-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobType: 'citation_tree',
          title: firstPaper.title,
          paperId: firstPaper.id || firstPaper.title,
          researchJobId: researchJob.jobId
        })
      });
      
      const citationJob = await citationResponse.json();
      console.log('✅ Citation tree job created:', citationJob.jobId);
      
      // Step 4: Poll until citation tree complete
      let citationStatus;
      do {
        await new Promise(resolve => setTimeout(resolve, 3000));
        const statusResponse = await fetch(`/api/citation-jobs/status/${citationJob.jobId}`);
        citationStatus = await statusResponse.json();
        console.log('🌳 Citation tree status:', citationStatus.status);
      } while (citationStatus.status === 'pending' || citationStatus.status === 'processing');
      
      if (citationStatus.status === 'complete') {
        console.log('✅ Citation tree completed with', citationStatus.summary.totalCitations, 'citations');
        console.log('🎉 Full workflow test PASSED!');
      } else {
        console.error('❌ Citation tree failed:', citationStatus.error);
      }
    }
  } else {
    console.error('❌ Research failed:', researchStatus.error);
  }
}

// Run the test
testBasicWorkflow().catch(console.error);
```

### **Test Script 2: Concurrent Jobs**
```javascript
// File: test-scripts/test-concurrent-jobs.js
async function testConcurrentJobs() {
  console.log('🧪 Testing Concurrent Job Processing');
  
  // Submit multiple research jobs simultaneously
  const queries = ['quantum computing', 'machine learning', 'neural networks'];
  const jobs = await Promise.all(
    queries.map(query =>
      fetch('/api/citation-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobType: 'research',
          title: query
        })
      }).then(res => res.json())
    )
  );
  
  console.log('✅ Created', jobs.length, 'concurrent jobs');
  
  // Poll all jobs until complete
  const results = await Promise.all(
    jobs.map(async (job) => {
      let status;
      do {
        await new Promise(resolve => setTimeout(resolve, 2000));
        const response = await fetch(`/api/citation-jobs/status/${job.jobId}`);
        status = await response.json();
      } while (status.status === 'pending' || status.status === 'processing');
      return status;
    })
  );
  
  console.log('✅ All jobs completed');
  results.forEach((result, index) => {
    console.log(`📊 ${queries[index]}: ${result.status} (${result.summary?.paperCount || 0} papers)`);
  });
}

testConcurrentJobs().catch(console.error);
```

---

## 📊 **Database Testing**

### **Verify Database State**
```sql
-- Check job creation
SELECT id, job_type, title, status, created_at 
FROM citation_jobs 
ORDER BY created_at DESC 
LIMIT 10;

-- Check job type distribution
SELECT job_type, status, COUNT(*) as count
FROM citation_jobs 
GROUP BY job_type, status;

-- Check citation tree job relationships
SELECT 
  ct.id as citation_job_id,
  ct.title as citation_title,
  ct.paper_id,
  r.id as research_job_id,
  r.title as research_title
FROM citation_jobs ct
LEFT JOIN citation_jobs r ON ct.research_job_id = r.id
WHERE ct.job_type = 'citation_tree';
```

---

## 🐛 **Common Issues & Troubleshooting**

### **Issue 0: Connection Refused / IPv6 Issues**
```
🔍 SYMPTOMS: "ECONNREFUSED ::1:3000" or "fetch failed" errors

🛠️ DEBUGGING:
1. Check if server is running on correct address
2. Look for IPv6 vs IPv4 connection issues
3. Verify internal API calls work

🔧 SOLUTIONS:
- Run: npm run test:connection
- Ensure server starts with: npm run dev (uses 127.0.0.1)
- Check middleware allows internal requests
- Verify X-Internal-Request header is set for background calls
```

### **Issue 1: Jobs Stuck in Processing**
```
🔍 SYMPTOMS: Jobs never complete, stay in "processing" status

🛠️ DEBUGGING:
1. Check server logs for background processor errors
2. Verify API keys are configured correctly
3. Check external API rate limits
4. Look for timeout issues in background functions

🔧 SOLUTIONS:
- Restart development server
- Check network connectivity
- Verify environment variables
```

### **Issue 2: Polling Not Working**
```
🔍 SYMPTOMS: Status doesn't update in UI

🛠️ DEBUGGING:
1. Check browser network tab for polling requests
2. Verify polling interval is reasonable (3s default)
3. Check for JavaScript errors in console
4. Ensure authentication is working

🔧 SOLUTIONS:
- Clear browser cache
- Check authentication state
- Verify API endpoints are accessible
```

### **Issue 3: Jobs Panel Not Showing**
```
🔍 SYMPTOMS: Citation Jobs panel doesn't appear

🛠️ DEBUGGING:
1. Check if sidebar button is visible
2. Verify component imports are correct
3. Check for CSS/styling issues
4. Ensure state management is working

🔧 SOLUTIONS:
- Check component file paths
- Verify CSS classes are applied
- Check for TypeScript/JavaScript errors
```

---

## ✅ **Testing Checklist**

### **Manual Testing Checklist**
- [ ] Research job submission works
- [ ] Citation tree job submission works
- [ ] Status polling updates correctly
- [ ] Jobs panel displays properly
- [ ] Split view opens for citation trees
- [ ] Error handling works for invalid inputs
- [ ] Multiple concurrent jobs work
- [ ] Job type badges display correctly
- [ ] Progress bars appear during processing
- [ ] Refresh functionality works

### **API Testing Checklist**
- [ ] POST /api/citation-jobs (research)
- [ ] POST /api/citation-jobs (citation_tree)
- [ ] GET /api/citation-jobs/status/[jobId]
- [ ] GET /api/citation-jobs (list all)
- [ ] Error responses for invalid requests
- [ ] Authentication works correctly

### **Database Testing Checklist**
- [ ] Jobs created with correct job_type
- [ ] Citation tree jobs link to research jobs
- [ ] Status updates save correctly
- [ ] Result JSON stored properly
- [ ] Error messages captured
- [ ] Timestamps update correctly

---

## 🎯 **Success Criteria**

Your implementation is working correctly when:

1. **✅ Research Flow**: "research quantum computing" → accordion of papers
2. **✅ Citation Tree Flow**: Select paper → citation tree in split view  
3. **✅ Real-time Updates**: Status changes appear automatically
4. **✅ Error Handling**: Invalid inputs show clear error messages
5. **✅ Performance**: Jobs complete without timeout issues
6. **✅ UI/UX**: Citation Jobs panel provides clear job tracking

Run through this testing guide to ensure your async citation jobs architecture is working perfectly!
