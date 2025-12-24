/**
 * Test suite for author extraction utility
 */

import { 
  extractAuthorsFromReference, 
  extractAuthorsFromTitle, 
  extractCleanTitle, 
  formatAuthorsForDisplay,
  validateAuthors 
} from '../authorExtractor.js';

describe('Author Extractor Utility', () => {
  describe('extractAuthorsFromTitle', () => {
    test('should extract single author from standard format', () => {
      const title = "Smith, J. A. (2023). Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252";
      const authors = extractAuthorsFromTitle(title);
      expect(authors).toEqual(['Smith']);
    });

    test('should extract multiple authors from standard format', () => {
      const title = "Smith, J. A., & Johnson, M. B. (2023). Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252";
      const authors = extractAuthorsFromTitle(title);
      expect(authors).toEqual(['Smith', 'Johnson']);
    });

    test('should extract three authors from standard format', () => {
      const title = "Smith, J. A., Johnson, M. B., & Williams, C. D. (2023). Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252";
      const authors = extractAuthorsFromTitle(title);
      expect(authors).toEqual(['Smith', 'Johnson', 'Williams']);
    });

    test('should extract et al. format', () => {
      const title = "Smith, J. A. et al. (2023). Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252";
      const authors = extractAuthorsFromTitle(title);
      expect(authors).toEqual(['Smith et al.']);
    });

    test('should handle no year format', () => {
      const title = "Smith, J. A. Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252";
      const authors = extractAuthorsFromTitle(title);
      expect(authors).toEqual(['Smith']);
    });

    test('should return Unknown Author for invalid input', () => {
      const authors = extractAuthorsFromTitle('');
      expect(authors).toEqual(['Unknown Author']);
    });

    test('should handle the problematic case from the image', () => {
      const title = "Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252";
      const authors = extractAuthorsFromTitle(title);
      // This should return Unknown Author since there's no author pattern at the start
      expect(authors).toEqual(['Unknown Author']);
    });
  });

  describe('extractCleanTitle', () => {
    test('should extract clean title from author-year format', () => {
      const paper = {
        title: "Smith, J. A. (2023). Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252"
      };
      const cleanTitle = extractCleanTitle(paper);
      expect(cleanTitle).toBe("Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252");
    });

    test('should extract clean title from multi-author format', () => {
      const paper = {
        title: "Smith, J. A., & Johnson, M. B. (2023). Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252"
      };
      const cleanTitle = extractCleanTitle(paper);
      expect(cleanTitle).toBe("Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252");
    });

    test('should return original title if no author pattern found', () => {
      const paper = {
        title: "Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252"
      };
      const cleanTitle = extractCleanTitle(paper);
      expect(cleanTitle).toBe("Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252");
    });
  });

  describe('extractAuthorsFromReference', () => {
    test('should use existing authors if valid', () => {
      const paper = {
        authors: ['Smith, J. A.', 'Johnson, M. B.'],
        title: 'Some title'
      };
      const authors = extractAuthorsFromReference(paper);
      expect(authors).toEqual(['Smith, J. A.', 'Johnson, M. B.']);
    });

    test('should filter out common words from authors', () => {
      const paper = {
        authors: ['emotional', 'Smith, J. A.', 'the'],
        title: 'Some title'
      };
      const authors = extractAuthorsFromReference(paper);
      expect(authors).toEqual(['Smith, J. A.']);
    });

    test('should extract from title when authors are invalid', () => {
      const paper = {
        authors: ['emotional'],
        title: "Smith, J. A. (2023). Emotional word usage in groups at risk for schizophrenia-spectrum disorders: An objective investigation of attention to emotion. Psychiatry Research, 252"
      };
      const authors = extractAuthorsFromReference(paper);
      expect(authors).toEqual(['Smith']);
    });

    test('should handle string authors', () => {
      const paper = {
        authors: "Smith, J. A., Johnson, M. B.",
        title: 'Some title'
      };
      const authors = extractAuthorsFromReference(paper);
      expect(authors).toEqual(['Smith, J. A.', 'Johnson, M. B.']);
    });
  });

  describe('formatAuthorsForDisplay', () => {
    test('should format authors array correctly', () => {
      const authors = ['Smith, J. A.', 'Johnson, M. B.'];
      const formatted = formatAuthorsForDisplay(authors);
      expect(formatted).toBe('Smith, J. A., Johnson, M. B.');
    });

    test('should handle empty array', () => {
      const authors = [];
      const formatted = formatAuthorsForDisplay(authors);
      expect(formatted).toBe('Unknown Author');
    });
  });

  describe('validateAuthors', () => {
    test('should filter out invalid authors', () => {
      const authors = ['Smith, J. A.', 'emotional', 'Johnson, M. B.', 'the'];
      const valid = validateAuthors(authors);
      expect(valid).toEqual(['Smith, J. A.', 'Johnson, M. B.']);
    });

    test('should handle empty array', () => {
      const authors = [];
      const valid = validateAuthors(authors);
      expect(valid).toEqual([]);
    });
  });
});

