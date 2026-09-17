import { describe, expect, it } from 'vitest';
import { normalizePubMedText } from '../paper_search/pubmed.js';

describe('normalizePubMedText', () => {
  it('returns ordinary PubMed title strings unchanged', () => {
    expect(normalizePubMedText('A plain article title')).toBe('A plain article title');
  });

  it('extracts text from xml2js objects created by inline title markup', () => {
    expect(
      normalizePubMedText({
        _: 'Modular multi-cathode microbial electrosynthesis enabling predictable scale-out conversion of CO₂ to acetate',
        i: 'CO₂',
      })
    ).toBe(
      'Modular multi-cathode microbial electrosynthesis enabling predictable scale-out conversion of CO₂ to acetate'
    );
  });

  it('joins nested text fragments when no aggregate text field exists', () => {
    expect(
      normalizePubMedText({
        first: 'Recent advances in bio-cathode materials',
        second: ['and configurations', { '#text': 'for microbial electrosynthesis' }],
      })
    ).toBe(
      'Recent advances in bio-cathode materials and configurations for microbial electrosynthesis'
    );
  });

  it('returns an empty string for missing values', () => {
    expect(normalizePubMedText(null)).toBe('');
    expect(normalizePubMedText(undefined)).toBe('');
  });
});
