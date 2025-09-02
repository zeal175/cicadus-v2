/**
 * Example usage of the upgraded GeminiValidator with sequential batch processing
 * This demonstrates how to use the new methods for citation validation
 */

import { GeminiValidator } from './geminiValidator.js';

// Example citation data structure
const exampleCitations = [
  {
    id: 'cite_1',
    title: 'Machine Learning Fundamentals',
    authors: ['Smith, J.', 'Johnson, A.'],
    year: 2020,
    citationMarker: '[1]'
  },
  {
    id: 'cite_2',
    title: 'Deep Learning Applications',
    authors: ['Brown, M.'],
    year: 2021,
    citationMarker: '[2]'
  },
  // ... more citations
];

const exampleContexts = [
  'This paper builds upon the foundational work in machine learning...',
  'The methodology described here extends previous approaches...',
  // ... more contexts
];

const exampleClassifications = [
  {
    type: 'builds_upon',
    confidence: 0.8,
    evidence: ['builds upon', 'extends'],
    reason: 'Citation shows building upon previous work'
  },
  {
    type: 'methodology',
    confidence: 0.7,
    evidence: ['methodology', 'approach'],
    reason: 'Citation describes methodological approach'
  },
  // ... more classifications
];

/**
 * Example 1: Basic sequential batch processing
 */
async function exampleBasicSequentialBatch() {
  const validator = new GeminiValidator(process.env.GEMINI_API_KEY);
  
  console.log('🚀 Starting basic sequential batch validation...');
  
  const results = await validator.validateSequentialBatch(
    exampleCitations,
    exampleContexts,
    exampleClassifications
  );
  
  console.log(`✅ Validation completed for ${results.length} citations`);
  return results;
}

/**
 * Example 2: Sequential batch processing with progress callbacks
 */
async function exampleSequentialBatchWithCallbacks() {
  const validator = new GeminiValidator(process.env.GEMINI_API_KEY);
  
  console.log('🚀 Starting sequential batch validation with callbacks...');
  
  const results = await validator.validateSequentialBatch(
    exampleCitations,
    exampleContexts,
    exampleClassifications,
    // Batch completion callback
    async (batchResults, batchNumber, totalBatches, progress) => {
      console.log(`📦 Batch ${batchNumber}/${totalBatches} completed!`);
      console.log(`   Progress: ${progress.progress}% (${progress.completed}/${progress.total})`);
      console.log(`   Elapsed time: ${progress.elapsed}s`);
      
      // You can save batch results to database here
      // await saveBatchResultsToDatabase(batchResults);
      
      // Or send progress updates to frontend
      // await sendProgressUpdate(progress);
    }
  );
  
  console.log(`✅ Validation completed for ${results.length} citations`);
  return results;
}

/**
 * Example 3: Streaming sequential batch processing for real-time updates
 */
async function exampleStreamingSequentialBatch() {
  const validator = new GeminiValidator(process.env.GEMINI_API_KEY);
  
  console.log('🌊 Starting streaming sequential batch validation...');
  
  const results = await validator.validateSequentialBatchStream(
    exampleCitations,
    exampleContexts,
    exampleClassifications,
    // Individual result callback (streaming)
    async (result, currentIndex, total) => {
      console.log(`📄 Result ${currentIndex}/${total} received:`, {
        citationId: result.citationId,
        relationshipType: result.validation.relationshipType,
        confidence: result.validation.confidence
      });
      
      // Stream individual results to frontend in real-time
      // await streamResultToFrontend(result);
    },
    // Batch completion callback
    async (batchResults, batchNumber, totalBatches, progress) => {
      console.log(`📦 Batch ${batchNumber}/${totalBatches} completed!`);
      console.log(`   Progress: ${progress.progress}%`);
      
      // Send batch completion notification
      // await notifyBatchCompletion(batchNumber, totalBatches, progress);
    }
  );
  
  console.log(`✅ Streaming validation completed for ${results.length} citations`);
  return results;
}

/**
 * Example 4: Calculate optimal batch timing for different rate limits
 */
function exampleBatchTimingCalculation() {
  const validator = new GeminiValidator('dummy-key');
  
  console.log('⏱️ Calculating optimal batch timing...');
  
  // Default timing (10 citations, 2000 RPM)
  const defaultTiming = validator.calculateBatchTiming();
  console.log('Default timing:', defaultTiming);
  
  // Custom timing (20 citations, 1000 RPM)
  const customTiming = validator.calculateBatchTiming(20, 1000);
  console.log('Custom timing:', customTiming);
  
  // High-volume timing (50 citations, 5000 RPM)
  const highVolumeTiming = validator.calculateBatchTiming(50, 5000);
  console.log('High-volume timing:', highVolumeTiming);
}

/**
 * Example 5: Error handling and fallback strategies
 */
async function exampleErrorHandling() {
  const validator = new GeminiValidator(process.env.GEMINI_API_KEY);
  
  try {
    console.log('🚀 Starting validation with error handling...');
    
    const results = await validator.validateSequentialBatch(
      exampleCitations,
      exampleContexts,
      exampleClassifications,
      // Batch completion callback with error handling
      async (batchResults, batchNumber, totalBatches, progress) => {
        console.log(`📦 Batch ${batchNumber} completed successfully`);
        
        // Check for any failed validations in this batch
        const failedValidations = batchResults.filter(
          result => result.validation.method === 'fallback'
        );
        
        if (failedValidations.length > 0) {
          console.warn(`⚠️ Batch ${batchNumber} had ${failedValidations.length} fallback results`);
          
          // Log failed validations for review
          failedValidations.forEach(failed => {
            console.warn(`   Citation ${failed.citationId}: ${failed.validation.reasoning}`);
          });
        }
      }
    );
    
    // Analyze overall results
    const successfulValidations = results.filter(
      result => result.validation.method === 'gemini_validation'
    );
    const fallbackValidations = results.filter(
      result => result.validation.method === 'fallback'
    );
    
    console.log(`\n📊 Final Results Summary:`);
    console.log(`   ✅ Successful validations: ${successfulValidations.length}`);
    console.log(`   ⚠️ Fallback validations: ${fallbackValidations.length}`);
    console.log(`   📊 Success rate: ${Math.round((successfulValidations.length / results.length) * 100)}%`);
    
    return results;
    
  } catch (error) {
    console.error('❌ Validation process failed:', error.message);
    
    // Implement your error recovery strategy here
    // For example, retry with smaller batches or use fallback validation
    
    throw error;
  }
}

// Export examples for use in other files
export {
  exampleBasicSequentialBatch,
  exampleSequentialBatchWithCallbacks,
  exampleStreamingSequentialBatch,
  exampleBatchTimingCalculation,
  exampleErrorHandling
};

// Run examples if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  console.log('🧪 Running GeminiValidator examples...\n');
  
  // Note: These examples require a valid GEMINI_API_KEY environment variable
  if (!process.env.GEMINI_API_KEY) {
    console.log('⚠️ GEMINI_API_KEY not set. Examples will show usage patterns only.');
    exampleBatchTimingCalculation();
  } else {
    // Run examples in sequence
    (async () => {
      try {
        await exampleBasicSequentialBatch();
        console.log('\n' + '='.repeat(50) + '\n');
        
        await exampleSequentialBatchWithCallbacks();
        console.log('\n' + '='.repeat(50) + '\n');
        
        await exampleStreamingSequentialBatch();
        console.log('\n' + '='.repeat(50) + '\n');
        
        await exampleErrorHandling();
        
      } catch (error) {
        console.error('❌ Example execution failed:', error.message);
      }
    })();
  }
}
