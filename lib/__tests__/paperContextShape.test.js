import { describe, it, expect } from 'vitest'
import {
  normalizePaperContext,
  getRelationshipDisplayFields,
  CITING_PAPER_CONTEXT_SOURCE,
} from '../utils/paperContextShape.js'

describe('normalizePaperContext', () => {
  it('wraps plain strings', () => {
    expect(normalizePaperContext('  hello world  ')).toEqual({
      text: 'hello world',
      source: CITING_PAPER_CONTEXT_SOURCE,
    })
  })

  it('returns null for empty', () => {
    expect(normalizePaperContext('')).toBeNull()
    expect(normalizePaperContext(null)).toBeNull()
  })

  it('normalizes object with text', () => {
    expect(
      normalizePaperContext({ text: '  x ', callout: '[12]', confidence: 0.9 })
    ).toMatchObject({
      text: 'x',
      callout: '[12]',
      confidence: 0.9,
      source: CITING_PAPER_CONTEXT_SOURCE,
    })
  })

  it('flattens nested text objects instead of [object Object]', () => {
    expect(
      normalizePaperContext({ text: { _: '  nested  ' }, callout: { text: '[3]' } })
    ).toMatchObject({
      text: 'nested',
      callout: '[3]',
    })
  })
})

describe('getRelationshipDisplayFields', () => {
  it('flattens nested relationship', () => {
    const r = getRelationshipDisplayFields({
      relationship: {
        type: 'background',
        description: 'D',
        evidence: 'E',
        key_points: ['a', 'b'],
        confidence: { score: 0.8, reason: 'clear' },
      },
    })
    expect(r.type).toBe('background')
    expect(r.description).toBe('D')
    expect(r.evidence).toBe('E')
    expect(r.keyPoints).toEqual(['a', 'b'])
    expect(r.score).toBe(0.8)
    expect(r.confidenceReason).toBe('clear')
  })

  it('returns null for bad input', () => {
    expect(getRelationshipDisplayFields(null)).toBeNull()
  })
})
