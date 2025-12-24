/**
 * Test script for author extraction utility
 */

import { 
  extractAuthorsFromReference, 
  extractAuthorsFromTitle, 
  extractCleanTitle, 
  formatAuthorsForDisplay 
} from '../lib/utils/authorExtractor.js';

console.log('🧪 Testing Author Extraction Utility\n');

// Test cases
const testCases = [
  {
    name: 'Single author with year',
    input: {
      title: "Smith, J. A. (2023). Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252"
    },
    expectedAuthors: ['Smith'],
    expectedTitle: "Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252"
  },
  {
    name: 'Multiple authors with year',
    input: {
      title: "Smith, J. A., & Johnson, M. B. (2023). Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252"
    },
    expectedAuthors: ['Smith', 'Johnson'],
    expectedTitle: "Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252"
  },
  {
    name: 'Et al. format',
    input: {
      title: "Smith, J. A. et al. (2023). Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252"
    },
    expectedAuthors: ['Smith et al.'],
    expectedTitle: "Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252"
  },
  {
    name: 'Problematic case from image (no author pattern)',
    input: {
      title: "Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252"
    },
    expectedAuthors: ['Unknown Author'],
    expectedTitle: "Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252"
  },
  {
    name: 'Existing valid authors',
    input: {
      authors: ['Smith, J. A.', 'Johnson, M. B.'],
      title: 'Some title'
    },
    expectedAuthors: ['Smith, J. A.', 'Johnson, M. B.'],
    expectedTitle: 'Some title'
  },
  {
    name: 'Invalid authors (common words)',
    input: {
      authors: ['emotional', 'Smith, J. A.', 'the'],
      title: 'Some title'
    },
    expectedAuthors: ['Smith, J. A.'],
    expectedTitle: 'Some title'
  },
  {
    name: 'Kooiman case - incomplete authors with full reference in title',
    input: {
      authors: ['Kooiman (2002)'],
      title: 'Kooiman, C. G., Spinhoven, P., & Trijsburg, R. W. (2002). The assessment of alexithymia a critical review of the literature and a psychometric study of the Toronto Alexithymia scale-20. Journal of Psychosomatic Research, 53(6), 1083–1090.'
    },
    expectedAuthors: ['Kooiman', 'Spinhoven', 'Trijsburg'],
    expectedTitle: 'The assessment of alexithymia a critical review of the literature and a psychometric study of the Toronto Alexithymia scale-20. Journal of Psychosomatic Research, 53(6), 1083–1090.'
  },
  {
    name: 'Two concepts case - title-only reference without author pattern',
    input: {
      authors: ['Two (2014)'],
      title: 'Two concepts of metacognition. Journal of Comparative Psychology, 128(2), 138-139'
    },
    expectedAuthors: ['Unknown Author'],
    expectedTitle: 'Two concepts of metacognition. Journal of Comparative Psychology, 128(2), 138-139'
  },
  {
    name: 'Feelings or words case - question-based title without author pattern',
    input: {
      authors: ['Feelings (2004)'],
      title: 'Feelings or words? Understanding the content in self-report ratings of experienced emotion. Journal of Personality and Social Psychology, 87'
    },
    expectedAuthors: ['Unknown Author'],
    expectedTitle: 'Feelings or words? Understanding the content in self-report ratings of experienced emotion. Journal of Personality and Social Psychology, 87'
  }
];

// Run tests
let passed = 0;
let failed = 0;

testCases.forEach((testCase, index) => {
  console.log(`\n📝 Test ${index + 1}: ${testCase.name}`);
  console.log(`Input: ${JSON.stringify(testCase.input, null, 2)}`);
  
  try {
    const authors = extractAuthorsFromReference(testCase.input);
    const cleanTitle = extractCleanTitle(testCase.input);
    const authorsString = formatAuthorsForDisplay(authors);
    
    console.log(`Extracted authors: ${JSON.stringify(authors)}`);
    console.log(`Clean title: ${cleanTitle}`);
    console.log(`Formatted authors: ${authorsString}`);
    
    // Check if authors match expected
    const authorsMatch = JSON.stringify(authors) === JSON.stringify(testCase.expectedAuthors);
    const titleMatch = cleanTitle === testCase.expectedTitle;
    
    if (authorsMatch && titleMatch) {
      console.log('✅ PASSED');
      passed++;
    } else {
      console.log('❌ FAILED');
      console.log(`Expected authors: ${JSON.stringify(testCase.expectedAuthors)}`);
      console.log(`Expected title: ${testCase.expectedTitle}`);
      failed++;
    }
  } catch (error) {
    console.log('❌ ERROR:', error.message);
    failed++;
  }
});

console.log(`\n📊 Test Results: ${passed} passed, ${failed} failed`);

if (failed === 0) {
  console.log('🎉 All tests passed!');
} else {
  console.log('⚠️ Some tests failed. Please check the implementation.');
}
