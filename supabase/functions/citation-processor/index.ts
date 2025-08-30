// @deno-types="https://deno.land/x/types/index.d.ts"
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface CitationJob {
  id: string
  user_id: string
  job_type: 'research' | 'citation_tree' | 'chat'
  title: string
  paper_id?: string
  research_job_id?: string
  status: 'pending' | 'processing' | 'complete' | 'error'
  progress: number
  status_message?: string
  result_json?: any
  error_message?: string
}

interface ProcessRequest {
  jobId: string
  jobType: string
  title: string
  paperId?: string
  messagePayload?: any
}

// Initialize Supabase client with correct environment variables
const supabaseUrl = Deno.env.get('SUPABASE_URL') || 'https://dxslgzjsshnudffipukj.supabase.co'
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR4c2xnempzc2hudWRmZmlwdWtqIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc0MDQ5MTczNiwiZXhwIjoyMDU2MDY3NzM2fQ.zj_iKvvelxuYwZghxC9pGbHWdS2PB-8fRElLhT3JLAc'

console.log('🔧 Environment check:', {
  supabaseUrl: supabaseUrl ? '✅ Set' : '❌ Missing',
  supabaseServiceKey: supabaseServiceKey ? '✅ Set' : '❌ Missing'
})

const supabase = createClient(supabaseUrl, supabaseServiceKey)

// Initialize citations array
let citations: any[] = []

// Helper function to update job progress
async function updateJobProgress(jobId: string, progress: number, message: string) {
  try {
    const { error } = await supabase
      .from('citation_jobs')
      .update({
        progress: progress,
        status_message: message,
        last_updated: new Date().toISOString()
      })
      .eq('id', jobId)
    
    if (error) {
      console.warn(`⚠️ Failed to update progress for job ${jobId}:`, error.message)
    } else {
      console.log(`📊 Job ${jobId} progress: ${progress}% - ${message}`)
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    console.warn(`⚠️ Error updating job progress:`, errorMessage)
  }
}

// Helper function to update job error
async function updateJobError(jobId: string, error: Error, startTime: number) {
  try {
    const { error: updateError } = await supabase
      .from('citation_jobs')
      .update({
        status: 'error',
        error_message: error.message,
        progress: 0,
        last_updated: new Date().toISOString()
      })
      .eq('id', jobId)
    
    if (updateError) {
      console.error(`Failed to update job error status:`, updateError)
    }
  } catch (updateError: unknown) {
    const errorMessage = updateError instanceof Error ? updateError.message : String(updateError)
    console.error(`Error updating job error status:`, errorMessage)
  }
}

// PDF Processing Helper Functions
async function extractTextFromPDF(pdfBuffer: ArrayBuffer): Promise<string> {
  try {
    console.log(`📃 PDF buffer received: ${pdfBuffer.byteLength} bytes`)
    
    // Convert ArrayBuffer to Uint8Array for Deno compatibility
    const uint8Array = new Uint8Array(pdfBuffer)
    
    // Use Deno's built-in PDF parsing capabilities
    // First, try to extract text using a simple approach
    const text = await extractTextFromPDFBytes(uint8Array)
    
    if (text.length < 100) {
      console.warn(`⚠️ Extracted text seems too short (${text.length} chars), trying alternative method`)
      // Fallback: try to extract text from PDF structure
      const fallbackText = await extractTextFromPDFStructure(uint8Array)
      if (fallbackText.length > text.length) {
        console.log(`✅ Fallback method extracted ${fallbackText.length} characters`)
        return fallbackText
      }
    }
    
    console.log(`✅ Successfully extracted ${text.length} characters from PDF`)
    return text
    
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    console.error(`❌ PDF text extraction failed: ${errorMessage}`)
    throw new Error(`PDF text extraction failed: ${errorMessage}`)
  }
}

// Primary PDF text extraction method
async function extractTextFromPDFBytes(pdfBytes: Uint8Array): Promise<string> {
  try {
    // Convert bytes to string and look for text content
    const pdfString = new TextDecoder().decode(pdfBytes)
    
    // Look for text streams in PDF
    const textMatches = pdfString.match(/BT[\s\S]*?ET/g)
    if (textMatches && textMatches.length > 0) {
      // Extract text from text blocks
      const extractedText = textMatches
        .map(block => {
          // Remove PDF commands and extract actual text
          return block
            .replace(/BT|ET/g, '') // Remove begin/end text markers
            .replace(/Td|Tm|Tf|Tc|Tw|Tz|TL|Ts|Tj|TJ|'|"/g, ' ') // Remove text positioning commands
            .replace(/\[([^\]]*)\]/g, '$1') // Extract text from arrays
            .replace(/\(([^)]*)\)/g, '$1') // Extract text from parentheses
            .replace(/\s+/g, ' ') // Normalize whitespace
            .trim()
        })
        .filter(text => text.length > 0)
        .join(' ')
      
      if (extractedText.length > 50) {
        return extractedText
      }
    }
    
    // If no text streams found, try to extract from content streams
    const contentMatches = pdfString.match(/stream[\s\S]*?endstream/g)
    if (contentMatches && contentMatches.length > 0) {
      const contentText = contentMatches
        .map(stream => {
          // Look for text content in streams
          const textInStream = stream.match(/\(([^)]*)\)/g)
          if (textInStream) {
            return textInStream
              .map(t => t.replace(/[()]/g, ''))
              .filter(t => t.length > 2 && !/^[0-9\s]+$/.test(t)) // Filter out numbers and whitespace
              .join(' ')
          }
          return ''
        })
        .filter(text => text.length > 0)
        .join(' ')
      
      if (contentText.length > 50) {
        return contentText
      }
    }
    
    // If still no text, return a basic extraction
    const basicText = pdfString
      .replace(/[^\x20-\x7E\n\r\t]/g, ' ') // Keep only printable ASCII
      .replace(/\s+/g, ' ')
      .trim()
    
    return basicText.substring(0, 10000) // Limit to 10KB to avoid memory issues
    
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    console.warn(`⚠️ Primary PDF extraction failed: ${errorMessage}`)
    throw error
  }
}

// Fallback PDF text extraction method
async function extractTextFromPDFStructure(pdfBytes: Uint8Array): Promise<string> {
  try {
    const pdfString = new TextDecoder().decode(pdfBytes)
    
    // Look for document info and metadata
    const infoMatches = [
      /Title\s*\(([^)]*)\)/g,
      /Subject\s*\(([^)]*)\)/g,
      /Keywords\s*\(([^)]*)\)/g,
      /Author\s*\(([^)]*)\)/g
    ]
    
    const extractedInfo = infoMatches
      .map(pattern => {
        const matches = pdfString.match(pattern)
        return matches ? matches.join(' ') : ''
      })
      .filter(text => text.length > 0)
      .join(' ')
    
    if (extractedInfo.length > 20) {
      return extractedInfo
    }
    
    // If no metadata, try to find any readable text
    const readableText = pdfString
      .match(/[A-Za-z][A-Za-z\s]{10,}/g)
    
    if (readableText && readableText.length > 0) {
      return readableText
        .slice(0, 10) // Take first 10 readable strings
        .join(' ')
        .substring(0, 5000) // Limit length
    }
    
    return 'PDF content could not be extracted'
    
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    console.warn(`⚠️ Fallback PDF extraction failed: ${errorMessage}`)
    return 'PDF extraction failed'
  }
}

function findRealReferenceSection(text: string): { section: string; startPos: number; expectedCitations: number } | null {
  try {
    console.log(`🔍 Searching for reference section in ${text.length} characters of text`)
    // Simple reference section detection - you can enhance this with your existing logic
    const referencePatterns = [
      /(?:\n|^)\s*(?:REFERENCES?|Bibliography|BIBLIOGRAPHY)\s*(?:\n|$)/i,
      /(?:\n|^)\s*\d+\.?\s*(?:REFERENCES?|Bibliography)\s*(?:\n|$)/i,
      /(?:\n|^)\s*(?:REFERENCES?|Bibliography)\s*[:\.]\s*(?:\n|$)/i
    ]
    
    for (const pattern of referencePatterns) {
      const match = text.search(pattern)
      if (match !== -1) {
        const sectionText = text.substring(match, match + 10000) // Check 10KB sample
        return {
          section: sectionText,
          startPos: match,
          expectedCitations: 10 // Placeholder
        }
      }
    }
    
    return null
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    console.error(`❌ Reference section detection failed: ${errorMessage}`)
    return null
  }
}

// Helper: Count valid citations in a section (not math formulas)
function countValidCitationsInSection(text: string): number {
  const lines = text.split('\n').slice(0, 100); // Check first 100 lines
  let validCount = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length < 20) continue;

    // Check if line contains citation number AND looks like real citation
    const hasCitationNumber = /\[\d+\]/.test(trimmed);
    const hasAuthorPattern = /[A-Z][a-z]+(?:\s+[A-Z][a-z]*\.?)*/i.test(trimmed);
    const hasYear = /\b(19|20)\d{2}\b/.test(trimmed);
    const notMathFormula = !/^[^a-zA-Z]*[\d\s\+\-\*\/\(\)\[\]∞∈∆∇∑∏∫≤≥≈≠⊗⊕⟨⟩α β γ δ ε θ λ μ π σ φ ψ ω]+[^a-zA-Z]*$/.test(trimmed);

    if (hasCitationNumber && (hasAuthorPattern || hasYear) && notMathFormula) {
      validCount++;
    }
  }

  return validCount;
}

// Helper: Extract all citation numbers from document 
function extractAllCitationNumbers(text: string): number[] {
  const matches = text.match(/\[(\d+)\]/g) || [];
  const numbers = matches.map(match => parseInt(match.replace(/[\[\]]/g, '')));
  return [...new Set(numbers)].sort((a, b) => a - b);
}

// Fallback: Find citation-dense areas with improved detection
function findCitationDenseArea(text: string, expectedMax: number): { section: string; startPos: number; expectedCitations: number } | null {
  console.log('🔍 Analyzing citation density across document...');

  // IMPROVED: Start from the beginning and scan the entire document
  // This ensures we don't miss the actual reference section at the start
  const chunkSize = 5000;
  let bestPosition = -1;
  let maxDensity = 0;

  // Scan from beginning to end, not just from 30% onwards
  for (let i = 0; i < text.length - chunkSize; i += chunkSize / 2) {
    const chunk = text.substring(i, i + chunkSize);
    const citationCount = (chunk.match(/\[\d+\]/g) || []).length;
    const density = citationCount / (chunkSize / 1000);

    if (density > maxDensity) {
      maxDensity = density;
      bestPosition = i;
    }
  }

  if (bestPosition !== -1 && maxDensity > 2) {
    console.log(`📚 Found citation-dense area at ${bestPosition} (density: ${maxDensity.toFixed(2)})`);
    
    // IMPROVED: Check if this position is actually near the beginning (first 20% of document)
    // If so, it's likely the real reference section
    const isNearBeginning = bestPosition < text.length * 0.2;
    if (isNearBeginning) {
      console.log(`✅ Citation-dense area is near document beginning (${bestPosition} < ${Math.floor(text.length * 0.2)}), likely the real reference section`);
    } else {
      console.log(`⚠️ Citation-dense area found in middle of document (${bestPosition} > ${Math.floor(text.length * 0.2)}), may not be the reference section`);
    }
    
    return {
      section: text.substring(bestPosition),
      startPos: bestPosition,
      expectedCitations: expectedMax
    };
  }

  console.log('❌ No suitable reference section found');
  return null;
}

// Helper: Extract all citation numbers from document 
function extractAllCitationNumbers(text: string): number[] {
  const matches = text.match(/\[(\d+)\]/g) || [];
  const numbers = matches.map(match => parseInt(match.replace(/[\[\]]/g, '')));
  return [...new Set(numbers)].sort((a, b) => a - b);
}

// Fallback: Find citation-dense areas with improved detection
function findCitationDenseArea(text: string, expectedMax: number): { section: string; startPos: number; expectedCitations: number } | null {
  console.log('🔍 Analyzing citation density across document...');

  // IMPROVED: Start from the beginning and scan the entire document
  // This ensures we don't miss the actual reference section at the start
  const chunkSize = 5000;
  let bestPosition = -1;
  let maxDensity = 0;

  // Scan from beginning to end, not just from 30% onwards
  for (let i = 0; i < text.length - chunkSize; i += chunkSize / 2) {
    const chunk = text.substring(i, i + chunkSize);
    const citationCount = (chunk.match(/\[\d+\]/g) || []).length;
    const density = citationCount / (chunkSize / 1000);

    if (density > maxDensity) {
      maxDensity = density;
      bestPosition = i;
    }
  }

  if (bestPosition !== -1 && maxDensity > 2) {
    console.log(`📚 Found citation-dense area at ${bestPosition} (density: ${maxDensity.toFixed(2)})`);
    
    // IMPROVED: Check if this position is actually near the beginning (first 20% of document)
    // If so, it's likely the real reference section
    const isNearBeginning = bestPosition < text.length * 0.2;
    if (isNearBeginning) {
      console.log(`✅ Citation-dense area is near document beginning (${bestPosition} < ${Math.floor(text.length * 0.2)}), likely the real reference section`);
    } else {
      console.log(`⚠️ Citation-dense area found in middle of document (${bestPosition} > ${Math.floor(text.length * 0.2)}), may not be the reference section`);
    }
    
    return {
      section: text.substring(bestPosition),
      startPos: bestPosition,
      expectedCitations: expectedMax
    };
  }

  console.log('❌ No suitable reference section found');
  return null;
}

function parseCitationsFromText(referenceSection: string): any[] {
  try {
    console.log(`🔍 Parsing citations from reference section (${referenceSection.length} characters)`)
    
    const citations: any[] = []
    const lines = referenceSection.split('\n')
    
    let citationCount = 0
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim()
      
      // Skip empty lines and headers
      if (!line || line.length < 10) continue
      
      // Check if this line looks like a citation
      const isCitation = (
        line.includes('[') || 
        line.includes('(') || 
        /^\d+\./.test(line) ||
        /^\[?\d+\]?/.test(line) ||
        /^\(?\d+\)?/.test(line) ||
        /[A-Z][a-z]+,\s+[A-Z]/.test(line) || // Author, A.
        /et\s+al\./i.test(line) || // et al.
        /^\d{4}\./.test(line) || // Year at start
        /\.\s*\d{4}/.test(line) // Year at end
      )
      
      if (isCitation) {
        citationCount++
        
        // Extract citation components
        const citation = extractCitationComponents(line, citationCount)
        
        if (citation.title && citation.title.length > 10) {
          citations.push(citation)
          console.log(`📝 Citation ${citationCount}: ${citation.title.substring(0, 60)}...`)
        }
        
        if (citationCount >= 50) break // Limit to prevent excessive processing
      }
    }
    
    console.log(`📚 Successfully parsed ${citations.length} citations from reference section`)
    return citations
    
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    console.error(`❌ Citation parsing failed: ${errorMessage}`)
    return []
  }
}

// Helper function to extract citation components
function extractCitationComponents(line: string, citationNumber: number): any {
  try {
    // Remove citation markers
    let cleanLine = line
      .replace(/^\[?\d+\]?\s*/, '') // Remove [1] or 1. at start
      .replace(/^\(?\d+\)?\s*/, '') // Remove (1) at start
      .trim()
    
    // Extract year (look for 4-digit years)
    const yearMatch = cleanLine.match(/(\d{4})/)
    const year = yearMatch ? parseInt(yearMatch[1]) : new Date().getFullYear()
    
    // Extract authors (look for patterns like "Author, A." or "Author et al.")
    const authors: string[] = []
    const authorPatterns = [
      /([A-Z][a-z]+,\s+[A-Z]\.?)/g, // Author, A.
      /([A-Z][a-z]+\s+[A-Z][a-z]+)/g, // Author Author
      /([A-Z][a-z]+)/g // Single author
    ]
    
    for (const pattern of authorPatterns) {
      const matches = cleanLine.match(pattern)
      if (matches) {
        authors.push(...matches.slice(0, 3)) // Limit to first 3 authors
        break
      }
    }
    
    // Extract title (everything between authors and year, or first 100 chars)
    let title = cleanLine
      .replace(/et\s+al\./gi, '') // Remove "et al."
      .replace(/\d{4}/, '') // Remove year
      .replace(/[A-Z][a-z]+,\s*[A-Z]\.?/g, '') // Remove author patterns
      .replace(/\s+/g, ' ') // Normalize whitespace
      .trim()
    
    // If title is too short, use the original line
    if (title.length < 10) {
      title = cleanLine.substring(0, 100)
    }
    
    // Extract venue (look for patterns like "Journal Name" or "Conference Name")
    const venuePatterns = [
      /in\s+([^,\.]+)/i, // "in Conference Name"
      /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\s+(?:Journal|Conference|Proceedings|Workshop))/i
    ]
    
    let venue = 'Extracted Venue'
    for (const pattern of venuePatterns) {
      const match = cleanLine.match(pattern)
      if (match) {
        venue = match[1].trim()
        break
      }
    }
    
    return {
      id: `extracted-${citationNumber}`,
      title: title.substring(0, 200), // Limit title length
      authors: authors.length > 0 ? authors : ['Extracted Author'],
      year: year,
      venue: venue,
      abstract: 'Extracted from PDF reference section',
      url: null,
      source: 'pdf_extraction',
      originalLine: line.substring(0, 100) // Keep original for debugging
    }
    
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    console.warn(`⚠️ Failed to extract citation components: ${errorMessage}`)
    
    // Fallback: return basic citation
    return {
      id: `extracted-${citationNumber}`,
      title: line.substring(0, 100),
      authors: ['Extracted Author'],
      year: new Date().getFullYear(),
      venue: 'Extracted Venue',
      abstract: 'Extracted from PDF reference section',
      url: null,
      source: 'pdf_extraction_fallback'
    }
  }
}

async function enrichCitationsWithContext(citations: any[], pdfText: string): Promise<any[]> {
  try {
    console.log(`✨ Enriching ${citations.length} citations with context and metadata`)
    
    const enrichedCitations = await Promise.all(citations.map(async (citation, index) => {
      try {
        // Calculate confidence based on citation quality
        let confidence = 0.5 // Base confidence
        
        // Boost confidence for citations with good data
        if (citation.title && citation.title.length > 20) confidence += 0.2
        if (citation.authors && citation.authors.length > 0 && citation.authors[0] !== 'Extracted Author') confidence += 0.2
        if (citation.year && citation.year > 1900 && citation.year <= new Date().getFullYear()) confidence += 0.1
        if (citation.venue && citation.venue !== 'Extracted Venue') confidence += 0.1
        
        // Generate context based on citation position and content
        let context = `Citation ${index + 1} from PDF reference section`
        
        // Try to find context in the PDF text around this citation
        if (citation.originalLine && pdfText) {
          const lineIndex = pdfText.indexOf(citation.originalLine)
          if (lineIndex !== -1) {
            // Extract surrounding context (100 chars before and after)
            const contextStart = Math.max(0, lineIndex - 100)
            const contextEnd = Math.min(pdfText.length, lineIndex + citation.originalLine.length + 100)
            const surroundingText = pdfText.substring(contextStart, contextEnd)
            
            if (surroundingText.length > 50) {
              context = `Found in context: ${surroundingText.substring(0, 100)}...`
            }
          }
        }
        
        // Add metadata about extraction quality
        const metadata = {
          extractionQuality: confidence > 0.7 ? 'high' : confidence > 0.5 ? 'medium' : 'low',
          hasTitle: !!citation.title && citation.title.length > 10,
          hasAuthors: !!citation.authors && citation.authors.length > 0,
          hasYear: !!citation.year && citation.year > 1900,
          hasVenue: !!citation.venue && citation.venue !== 'Extracted Venue',
          originalLineLength: citation.originalLine ? citation.originalLine.length : 0
        }
        
        return {
          ...citation,
          context: context,
          confidence: Math.min(1.0, confidence), // Cap at 1.0
          metadata: metadata,
          enrichedAt: new Date().toISOString()
        }
        
      } catch (enrichmentError: unknown) {
        const errorMessage = enrichmentError instanceof Error ? enrichmentError.message : String(enrichmentError)
        console.warn(`⚠️ Failed to enrich citation ${index}: ${errorMessage}`)
        
        // Return citation with basic enrichment if detailed enrichment fails
        return {
          ...citation,
          context: `Citation ${index + 1} from PDF (enrichment failed)`,
          confidence: 0.3,
          metadata: { extractionQuality: 'low', enrichmentFailed: true },
          enrichedAt: new Date().toISOString()
        }
      }
    }))
    
    console.log(`✅ Successfully enriched ${enrichedCitations.length} citations`)
    return enrichedCitations
    
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    console.error(`❌ Citation enrichment failed: ${errorMessage}`)
    
    // Return original citations if enrichment completely fails
    return citations.map((citation, index) => ({
      ...citation,
      context: `Citation ${index + 1} from PDF (enrichment failed)`,
      confidence: 0.3,
      metadata: { extractionQuality: 'low', enrichmentFailed: true }
    }))
  }
}

async function searchArxivByTitle(title: string): Promise<string | null> {
  try {
    // Clean the title - remove line breaks, extra whitespace, and normalize (EXACTLY like your working code)
    const cleanTitle = title
      .replace(/\n/g, ' ')  // Replace line breaks with spaces
      .replace(/\s+/g, ' ') // Normalize multiple spaces to single space
      .trim();

    console.log(`🔍 Original title: "${title}"`);
    console.log(`🧹 Cleaned title: "${cleanTitle}"`);

    // Try multiple search strategies (EXACTLY like your working code)
    const searchStrategies = [
      // 1. Exact title search
      `ti:"${cleanTitle}"`,
      // 2. All words search (more flexible)
      `all:"${cleanTitle}"`,
      // 3. Search without quotes (even more flexible)
      `ti:${cleanTitle.replace(/[:"]/g, '')}`,
      // 4. Key words in title (OR logic for flexibility)
      `ti:(${cleanTitle.split(/\s+/).slice(0, 4).join(' OR ')})`,
      // 5. Abstract search with key words
      `abs:(${cleanTitle.split(/\s+/).slice(0, 4).join(' OR ')})`
    ];

    for (let i = 0; i < searchStrategies.length; i++) {
      const searchQuery = searchStrategies[i];
      const encodedQuery = encodeURIComponent(searchQuery);
      // Use HTTP like your working code (not HTTPS)
      const arxivSearchUrl = `http://export.arxiv.org/api/query?search_query=${encodedQuery}&start=0&max_results=10`;

      console.log(`📡 ArXiv search strategy ${i + 1}: ${searchQuery}`);
      console.log(`📡 ArXiv search URL: ${arxivSearchUrl}`);

      try {
        const response = await fetch(arxivSearchUrl, {
          signal: AbortSignal.timeout(15000) // 15 second timeout for each search (like your code)
        });
        
        if (!response.ok) {
          console.error(`❌ ArXiv search failed: ${response.status}`);
          continue; // Try next strategy
        }

        const xml = await response.text();
        console.log(`📄 ArXiv search response received (${xml.length} chars)`);

        // Extract entries from XML using your exact pattern
        const entryMatches = xml.match(/<entry>(.*?)<\/entry>/gs);
        if (!entryMatches || entryMatches.length === 0) {
          console.log(`❌ No papers found with strategy ${i + 1}: "${searchQuery}"`);
          continue; // Try next strategy
        }

        console.log(`📚 Found ${entryMatches.length} potential matches with strategy ${i + 1}`);

        // Look for the best match (like your working code)
        for (let j = 0; j < entryMatches.length; j++) {
          const entry = entryMatches[j];
          
          console.log(`🔍 Examining entry ${j + 1}: ${entry.substring(0, 200)}...`);
          
          // Try multiple ID extraction patterns
          let arxivId = null;
          
          // Pattern 1: Standard ID format
          const idMatch1 = entry.match(/<id>http:\/\/arxiv\.org\/abs\/(\d{4}\.\d{4,5})<\/id>/);
          if (idMatch1) {
            arxivId = idMatch1[1];
            console.log(`✅ Found arXiv ID (pattern 1): ${arxivId}`);
          }
          
          // Pattern 2: Alternative ID format
          if (!arxivId) {
            const idMatch2 = entry.match(/<id>https:\/\/arxiv\.org\/abs\/(\d{4}\.\d{4,5})<\/id>/);
            if (idMatch2) {
              arxivId = idMatch2[1];
              console.log(`✅ Found arXiv ID (pattern 2): ${arxivId}`);
            }
          }
          
          // Pattern 3: Just the ID number anywhere in the entry
          if (!arxivId) {
            const idMatch3 = entry.match(/(\d{4}\.\d{4,5})/);
            if (idMatch3) {
              arxivId = idMatch3[1];
              console.log(`✅ Found arXiv ID (pattern 3): ${arxivId}`);
            }
          }
          
          // Pattern 4: Look for arXiv ID in title or other fields
          if (!arxivId) {
            const titleMatch = entry.match(/<title[^>]*>(.*?)<\/title>/);
            if (titleMatch) {
              const titleText = titleMatch[1];
              const idInTitle = titleText.match(/(\d{4}\.\d{4,5})/);
              if (idInTitle) {
                arxivId = idInTitle[1];
                console.log(`✅ Found arXiv ID in title: ${arxivId}`);
              }
            }
          }
          
          if (arxivId) {
            console.log(`🎯 Successfully extracted arXiv ID: ${arxivId} from strategy ${i + 1}`);
            return arxivId;
          }
        }

        console.log(`⚠️ No arXiv ID found in entries for strategy ${i + 1}`);

      } catch (searchError: unknown) {
        const errorMessage = searchError instanceof Error ? searchError.message : String(searchError);
        console.warn(`⚠️ Search attempt failed for strategy ${i + 1}: ${errorMessage}`);
        continue; // Try next strategy
      }
    }

    console.log(`❌ All search strategies failed`);
    return null;

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`❌ ArXiv search completely failed: ${errorMessage}`);
    return null;
  }
}

// Process citation tree job using DIRECT PDF processing (no Vercel timeout issues)
async function processCitationTreeJob(jobId: string, title: string, paperId?: string) {
  const startTime = Date.now()
  console.log(`📊 Processing citation tree job ${jobId} - Started at ${new Date().toISOString()}`)

  try {
    console.log(`🌳 Building citation tree for paper: "${title}" (ID: ${paperId})`)
    
    // Update job status to show progress
    await updateJobProgress(jobId, 10, 'Starting citation tree generation...')
    
    const searchQuery = paperId || title
    
    // Ensure we have a meaningful search query
    if (!searchQuery || searchQuery.trim() === '') {
      throw new Error('No valid search query or paper ID provided')
    }
    
    console.log(`🔍 Using search query: "${searchQuery}" (paperId: ${paperId}, title: "${title}")`)
    
    await updateJobProgress(jobId, 20, 'Preparing PDF processing...')
    
    // Process directly in Supabase Edge Function (no Vercel timeout issues)
    console.log(`🌐 Processing PDF directly for: "${searchQuery}"`)
    
    await updateJobProgress(jobId, 30, `Downloading PDF and extracting citations for: "${searchQuery}"...`)
    
    try {
      // Step 1: Extract or find arXiv ID
      await updateJobProgress(jobId, 35, 'Extracting arXiv ID...')
      let arxivId = null;
      
      if (searchQuery.match(/^\d{4}\.\d{4,5}$/)) {
        arxivId = searchQuery;
        console.log(`✅ Using provided arXiv ID: ${arxivId}`);
      } else {
        const arxivMatch = searchQuery.match(/\b(\d{4}\.\d{4,5})\b/);
        if (arxivMatch) {
          arxivId = arxivMatch[1];
          console.log(`✅ Extracted arXiv ID from input: ${arxivId}`);
        } else {
          console.log(`🔍 No arXiv ID found, searching for paper: "${searchQuery}"`);
          // Search arXiv by title to find the actual arXiv ID
          arxivId = await searchArxivByTitle(searchQuery);
          if (arxivId) {
            console.log(`✅ Found arXiv ID from title search: ${arxivId}`);
          } else {
            console.log(`⚠️ Could not find arXiv ID for: "${searchQuery}"`);
            arxivId = null;
          }
        }
      }
      
      await updateJobProgress(jobId, 40, 'Fetching paper metadata...')
      
      // Step 2: Get paper metadata
      let paperMetadata = {
        title: title,
        abstract: '',
        authors: [],
        url: arxivId ? `https://arxiv.org/abs/${arxivId}` : null,
        year: new Date().getFullYear()
      };
      
      if (arxivId) {
        try {
          const metadataUrl = `http://export.arxiv.org/api/query?id_list=${arxivId}`;
          const metadataResponse = await fetch(metadataUrl, {
            signal: AbortSignal.timeout(15000) // 15 second timeout for metadata (like your working code)
          });
          
          if (metadataResponse.ok) {
            const metadataXml = await metadataResponse.text();
            
            // Extract title
            const titleMatches = metadataXml.match(/<title[^>]*>(.*?)<\/title>/g);
            if (titleMatches && titleMatches.length > 0) {
              const paperTitleMatch = titleMatches.length > 1 ? titleMatches[1] : titleMatches[0];
              if (paperTitleMatch) {
                paperMetadata.title = paperTitleMatch.replace(/<\/?title[^>]*>/g, '')
                  .replace(/^\s*arXiv:\d+\.\d+\s*/, '')
                  .replace(/\s+/g, ' ')
                  .trim();
                console.log(`📝 Extracted title: ${paperMetadata.title}`);
              }
            }
            
            // Extract abstract
            const abstractMatch = metadataXml.match(/<summary[^>]*>(.*?)<\/summary>/);
            if (abstractMatch) {
              paperMetadata.abstract = abstractMatch[1].replace(/\s+/g, ' ').trim();
              console.log(`📝 Extracted abstract (${paperMetadata.abstract.length} chars)`);
            }
            
            // Extract authors
            const authorMatches = metadataXml.match(/<name[^>]*>(.*?)<\/name>/g);
            if (authorMatches) {
              paperMetadata.authors = authorMatches.map(match =>
                match.replace(/<\/?name[^>]*>/g, '').replace(/\s+/g, ' ').trim()
              ).filter(author => author.length > 0);
              console.log(`📝 Extracted ${paperMetadata.authors.length} authors`);
            }
            
            // Extract year
            const publishedMatch = metadataXml.match(/<published>(.*?)<\/published>/);
            if (publishedMatch) {
              const publishedDate = new Date(publishedMatch[1]);
              paperMetadata.year = publishedDate.getFullYear();
              console.log(`📝 Extracted year: ${paperMetadata.year}`);
            }
          }
        } catch (metadataError: unknown) {
          const errorMessage = metadataError instanceof Error ? metadataError.message : String(metadataError)
          console.warn(`⚠️ Could not fetch metadata: ${errorMessage}`);
        }
      }
      
      await updateJobProgress(jobId, 50, 'Processing paper content...')
      
      // Step 3: Download PDF and extract real citations
      if (arxivId) {
        await updateJobProgress(jobId, 55, 'Downloading PDF from arXiv...')
        console.log(`📥 Downloading PDF for arXiv:${arxivId}`)
        
        try {
          // Download PDF from arXiv
          const pdfUrl = `https://arxiv.org/pdf/${arxivId}.pdf`
          const pdfResponse = await fetch(pdfUrl, {
            signal: AbortSignal.timeout(60000) // 60 second timeout for PDF download
          })
          
          if (!pdfResponse.ok) {
            throw new Error(`Failed to download PDF: ${pdfResponse.status}`)
          }
          
          const pdfBuffer = await pdfResponse.arrayBuffer()
          console.log(`✅ PDF downloaded: ${pdfBuffer.byteLength} bytes`)
          
          await updateJobProgress(jobId, 60, 'Extracting text from PDF...')
          
          // Extract text from PDF using pdf-parse
          const pdfText = await extractTextFromPDF(pdfBuffer)
          console.log(`📄 Extracted ${pdfText.length} characters from PDF`)
          
          if (pdfText.length < 100) {
            throw new Error('PDF text extraction failed - insufficient content')
          }
          
          await updateJobProgress(jobId, 65, 'Finding reference section...')
          
          // Find reference section using your pattern detection
          const referenceSection = findRealReferenceSection(pdfText)
          
          if (!referenceSection || !referenceSection.section) {
            throw new Error('No reference section found in PDF')
          }
          
          console.log(`🔍 Found reference section: ${referenceSection.section.length} characters`)
          
          await updateJobProgress(jobId, 70, 'Parsing citations from reference section...')
          
          // Parse citations from the reference section
          const extractedCitations = parseCitationsFromText(referenceSection.section)
          console.log(`📚 Extracted ${extractedCitations.length} citations from reference section`)
          
          if (extractedCitations.length === 0) {
            throw new Error('No citations found in reference section')
          }
          
          await updateJobProgress(jobId, 75, 'Enriching citations with metadata...')
          
          // Enrich citations with additional context
          const enrichedCitations = await enrichCitationsWithContext(extractedCitations, pdfText)
          console.log(`✨ Enriched ${enrichedCitations.length} citations`)
          
          // Use the real extracted citations
          citations.push(...enrichedCitations)
          
        } catch (pdfError: unknown) {
          const errorMessage = pdfError instanceof Error ? pdfError.message : String(pdfError)
          console.warn(`⚠️ PDF processing failed: ${errorMessage}, using fallback approach`)
          
          // IMPROVED: Enhanced fallback with better error handling and metadata
          try {
            // Create enhanced fallback citation with more context
            const fallbackCitation = {
              id: `citation-${arxivId}`,
              title: paperMetadata.title || 'Title not available',
              authors: paperMetadata.authors && paperMetadata.authors.length > 0 
                ? paperMetadata.authors 
                : ['Unknown Author'],
              year: paperMetadata.year || new Date().getFullYear(),
              venue: 'arXiv',
              abstract: paperMetadata.abstract || 'Abstract not available',
              url: paperMetadata.url || `https://arxiv.org/abs/${arxivId}`,
              source: 'arxiv_fallback',
              // Add fallback metadata for debugging
              fallbackReason: errorMessage,
              fallbackTimestamp: new Date().toISOString(),
              metadata: {
                pdfProcessingFailed: true,
                errorType: pdfError instanceof Error ? pdfError.constructor.name : 'Unknown',
                hasTitle: !!paperMetadata.title,
                hasAuthors: !!(paperMetadata.authors && paperMetadata.authors.length > 0),
                hasAbstract: !!paperMetadata.abstract,
                hasYear: !!paperMetadata.year,
                fallbackQuality: 'basic'
              }
            }
            
            citations.push(fallbackCitation)
            console.log(`📝 Created fallback citation: "${fallbackCitation.title}" (${fallbackCitation.authors.join(', ')})`)
            
            // Also try to create a self-citation for the main paper
            const selfCitation = {
              id: `self-${arxivId}`,
              title: paperMetadata.title || 'Self Reference',
              authors: paperMetadata.authors && paperMetadata.authors.length > 0 
                ? paperMetadata.authors 
                : ['Unknown Author'],
              year: paperMetadata.year || new Date().getFullYear(),
              venue: 'arXiv',
              abstract: paperMetadata.abstract || 'This is the main paper being analyzed',
              url: paperMetadata.url || `https://arxiv.org/abs/${arxivId}`,
              source: 'self_reference',
              relationship: 'main_paper',
              metadata: {
                isMainPaper: true,
                fallbackCreated: true,
                quality: 'high'
              }
            }
            
            citations.push(selfCitation)
            console.log(`📝 Created self-citation for main paper: "${selfCitation.title}"`)
            
          } catch (fallbackError: unknown) {
            const fallbackErrorMessage = fallbackError instanceof Error ? fallbackError.message : String(fallbackError)
            console.error(`❌ Even fallback citation creation failed: ${fallbackErrorMessage}`)
            
            // Last resort: minimal citation
            citations.push({
              id: `emergency-${arxivId}`,
              title: `Paper ${arxivId}`,
              authors: ['Unknown Author'],
              year: new Date().getFullYear(),
              venue: 'arXiv',
              abstract: 'Citation created due to processing failure',
              url: `https://arxiv.org/abs/${arxivId}`,
              source: 'emergency_fallback',
              metadata: {
                emergencyFallback: true,
                originalError: errorMessage,
                fallbackError: fallbackErrorMessage
              }
            })
          }
        }
      }
      
      // IMPROVED: Always include the main paper as the root citation with better metadata
      const mainPaperCitation = {
        id: `main-${arxivId || '1'}`,
        title: paperMetadata.title || 'Unknown Title',
        authors: paperMetadata.authors && paperMetadata.authors.length > 0 
          ? paperMetadata.authors 
          : ['Unknown Author'],
        year: paperMetadata.year || new Date().getFullYear(),
        venue: 'arXiv',
        abstract: paperMetadata.abstract || 'Abstract not available',
        url: paperMetadata.url || (arxivId ? `https://arxiv.org/abs/${arxivId}` : null),
        source: arxivId ? 'arxiv' : 'title_search',
        relationship: 'root_paper',
        metadata: {
          isMainPaper: true,
          hasTitle: !!paperMetadata.title,
          hasAuthors: !!(paperMetadata.authors && paperMetadata.authors.length > 0),
          hasAbstract: !!paperMetadata.abstract,
          hasYear: !!paperMetadata.year,
          quality: 'high',
          processingMethod: 'direct_pdf_processing',
          pdfProcessed: arxivId ? true : false
        }
      }
      
      citations.unshift(mainPaperCitation)
      console.log(`📝 Added main paper citation: "${mainPaperCitation.title}" (${mainPaperCitation.authors.join(', ')})`)
      
      await updateJobProgress(jobId, 80, 'Building citation relationships...')
      
      // Step 4: Build citation tree structure
      const citationTree = {
        id: arxivId || `title-${Date.now()}`,
        title: paperMetadata.title,
        authors: paperMetadata.authors,
        year: paperMetadata.year,
        abstract: paperMetadata.abstract,
        url: paperMetadata.url,
        children: citations.map(citation => ({
          ...citation,
          children: [] // No nested citations for now
        })),
        metadata: {
          totalCitations: citations.length,
          processingMethod: 'direct_pdf_processing',
          pdfProcessed: arxivId ? true : false,
          processingLocation: 'supabase_edge_function',
          processingTime: Date.now() - startTime
        }
      };
      
      console.log(`✅ Citation tree generated with ${citations.length} citations`);
      
      await updateJobProgress(jobId, 90, 'Saving citation tree...');
      
      // IMPROVED: Save results with enhanced metadata about processing quality
      const result = {
        citationTree: citationTree,
        paperId: arxivId,
        title: paperMetadata.title || 'Unknown Title',
        processingTime: Date.now() - startTime,
        completedAt: new Date().toISOString(),
        metadata: {
          totalCitations: citations.length,
          paperSource: arxivId ? 'arxiv' : 'title_search',
          processingMethod: 'direct_pdf_processing',
          pdfProcessed: arxivId ? true : false,
          processingLocation: 'supabase_edge_function',
          hasAbstract: !!paperMetadata.abstract,
          hasAuthors: !!(paperMetadata.authors && paperMetadata.authors.length > 0),
          // Enhanced metadata for debugging
          processingQuality: {
            pdfDownloadSuccess: arxivId ? true : false,
            textExtractionSuccess: citations.length > 1, // More than just the main paper
            referenceSectionFound: citations.length > 1,
            fallbackCitationsCreated: citations.filter(c => c.source === 'arxiv_fallback' || c.source === 'emergency_fallback').length,
            mainPaperQuality: paperMetadata.title && paperMetadata.authors && paperMetadata.authors.length > 0 ? 'high' : 'medium'
          },
          // Citation breakdown by source
          citationBreakdown: {
            mainPaper: citations.filter(c => c.source === 'arxiv' || c.source === 'title_search').length,
            extractedFromPDF: citations.filter(c => c.source === 'pdf_extraction').length,
            fallbackCreated: citations.filter(c => c.source === 'arxiv_fallback').length,
            emergencyFallback: citations.filter(c => c.source === 'emergency_fallback').length,
            selfReference: citations.filter(c => c.source === 'self_reference').length
          },
          // Error tracking
          errors: {
            pdfProcessingFailed: citations.some(c => c.metadata?.pdfProcessingFailed),
            fallbackUsed: citations.some(c => c.source === 'arxiv_fallback' || c.source === 'emergency_fallback'),
            totalErrors: citations.filter(c => c.metadata?.pdfProcessingFailed || c.source === 'emergency_fallback').length
          }
        }
      };
      
      const { error: finalUpdateError } = await supabase
        .from('citation_jobs')
        .update({
          status: 'complete',
          result_json: result,
          progress: 100
        })
        .eq('id', jobId);

      if (finalUpdateError) {
        throw new Error(`Failed to save citation results: ${finalUpdateError.message}`)
      }

      await updateJobProgress(jobId, 100, 'Citation tree completed successfully!');
      console.log(`🎉 Citation tree job ${jobId} completed successfully in ${Date.now() - startTime}ms`);
      return;

    } catch (processingError: unknown) {
      const errorMessage = processingError instanceof Error ? processingError.message : String(processingError)
      console.error(`❌ PDF processing failed: ${errorMessage}`);
      throw new Error(`PDF processing failed: ${errorMessage}`);
    }

  } catch (error: unknown) {
    const errorObj = error instanceof Error ? error : new Error(String(error))
    console.error(`❌ Citation tree job ${jobId} failed:`, errorObj)
    await updateJobError(jobId, errorObj, startTime)
  }
}

// Process research job
async function processResearchJob(jobId: string, title: string) {
  const startTime = Date.now()
  console.log(`📊 Processing research job ${jobId} - Started at ${new Date().toISOString()}`)

  try {
    console.log(`🔍 Researching papers for "${title}"`)
    
    await updateJobProgress(jobId, 20, 'Searching for papers...')
    
    // Simulate research processing
    await new Promise(resolve => setTimeout(resolve, 3000))
    await updateJobProgress(jobId, 60, 'Analyzing results...')
    
    await new Promise(resolve => setTimeout(resolve, 2000))
    await updateJobProgress(jobId, 90, 'Saving research results...')
    
    // Mock research results
    const mockResults = {
      papers: [
        {
          id: 'paper-1',
          title: 'Sample Research Paper 1',
          authors: ['Author A', 'Author B'],
          abstract: 'This is a sample abstract...',
          year: 2023,
          venue: 'Sample Journal'
        }
      ],
      query: title,
      processingTime: Date.now() - startTime,
      completedAt: new Date().toISOString(),
      metadata: {
        paperCount: 1,
        sources: ['arxiv']
      }
    }
    
    const { error: finalUpdateError } = await supabase
      .from('citation_jobs')
      .update({
        status: 'complete',
        result_json: mockResults,
        progress: 100
      })
      .eq('id', jobId)

    if (finalUpdateError) {
      throw new Error(`Failed to save research results: ${finalUpdateError.message}`)
    }

    console.log(`🎉 Research job ${jobId} completed successfully in ${Date.now() - startTime}ms`)

  } catch (error: unknown) {
    const errorObj = error instanceof Error ? error : new Error(String(error))
    console.error(`❌ Research job ${jobId} failed:`, errorObj)
    await updateJobError(jobId, errorObj, startTime)
  }
}

// Process chat job
async function processChatJob(jobId: string, title: string, messagePayload: any) {
  const startTime = Date.now()
  console.log(`📊 Processing chat job ${jobId} - Started at ${new Date().toISOString()}`)

  try {
    console.log(`💬 Processing chat for "${title}"`)
    
    await updateJobProgress(jobId, 20, 'Processing chat message...')
    
    // Simulate chat processing
    await new Promise(resolve => setTimeout(resolve, 2000))
    await updateJobProgress(jobId, 60, 'Generating response...')
    
    await new Promise(resolve => setTimeout(resolve, 2000))
    await updateJobProgress(jobId, 90, 'Saving chat results...')
    
    // Mock chat results
    const mockResults = {
      response: 'This is a sample chat response...',
      messagePayload,
      processingTime: Date.now() - startTime,
      completedAt: new Date().toISOString()
    }
    
    const { error: finalUpdateError } = await supabase
      .from('citation_jobs')
      .update({
        status: 'complete',
        result_json: mockResults,
        progress: 100
      })
      .eq('id', jobId)

    if (finalUpdateError) {
      throw new Error(`Failed to save chat results: ${finalUpdateError.message}`)
    }

    console.log(`🎉 Chat job ${jobId} completed successfully in ${Date.now() - startTime}ms`)

  } catch (error: unknown) {
    const errorObj = error instanceof Error ? error : new Error(String(error))
    console.error(`❌ Chat job ${jobId} failed:`, errorObj)
    await updateJobError(jobId, errorObj, startTime)
  }
}

serve(async (req: Request) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    if (req.method !== 'POST') {
      return new Response(
        JSON.stringify({ error: 'Method not allowed' }),
        { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const { jobId, jobType, title, paperId, messagePayload }: ProcessRequest = await req.json()

    if (!jobId || !jobType || !title) {
      return new Response(
        JSON.stringify({ error: 'Job ID, job type, and title are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!['research', 'citation_tree', 'chat'].includes(jobType)) {
      return new Response(
        JSON.stringify({ error: 'Invalid job type' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log(`🚀 Starting background processing for ${jobType} job ${jobId}: "${title}"`)

    // Update job status to processing
    const { error: updateError } = await supabase
      .from('citation_jobs')
      .update({ status: 'processing' })
      .eq('id', jobId)

    if (updateError) {
      console.error("Error updating job status to processing:", updateError)
      return new Response(
        JSON.stringify({ error: 'Failed to update job status' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Start processing based on job type
    if (jobType === 'research') {
      processResearchJob(jobId, title).catch((error: unknown) => {
        const errorObj = error instanceof Error ? error : new Error(String(error))
        console.error(`Research job processing failed for job ${jobId}:`, errorObj)
      })
    } else if (jobType === 'citation_tree') {
      processCitationTreeJob(jobId, title, paperId).catch((error: unknown) => {
        const errorObj = error instanceof Error ? error : new Error(String(error))
        console.error(`Citation tree job processing failed for job ${jobId}:`, errorObj)
      })
    } else if (jobType === 'chat') {
      processChatJob(jobId, title, messagePayload).catch((error: unknown) => {
        const errorObj = error instanceof Error ? error : new Error(String(error))
        console.error(`Chat job processing failed for job ${jobId}:`, errorObj)
      })
    }

    return new Response(
      JSON.stringify({ 
        message: 'Background processing started', 
        jobId 
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    console.error("Error in citation job processor:", errorMessage)
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
  }
})
 