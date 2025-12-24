import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import PositionAwarePdfParser from './positionAwarePdfParser.js';
import pdf from 'pdf-parse/lib/pdf-parse.js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('❌ Missing Supabase environment variables for paper content service');
}

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

/**
 * Sanitize text for database storage by removing null bytes and problematic Unicode characters
 * PostgreSQL doesn't allow null bytes (\u0000) in text fields
 * @param {string} text - Text to sanitize
 * @returns {string} - Sanitized text
 */
function sanitizeTextForDatabase(text) {
  if (!text || typeof text !== 'string') {
    return text || '';
  }
  return text
    // Remove null bytes first (critical - these cause PostgreSQL errors)
    .replace(/\u0000/g, '')
    .replace(/\\u0000/g, '')
    // Remove other problematic control characters (but preserve newlines, tabs, and carriage returns)
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, ' ')
    // Remove problematic Unicode escape sequences
    .replace(/\\u([0-9a-fA-F]{4})/g, (match, hex) => {
      try {
        const charCode = parseInt(hex, 16);
        // Skip null bytes and other problematic control characters
        if (charCode === 0 || (charCode >= 1 && charCode <= 8) || 
            charCode === 11 || charCode === 12 || 
            (charCode >= 14 && charCode <= 31) ||
            (charCode >= 127 && charCode <= 159)) {
          return '';
        }
        return match;
      } catch {
        return '';
      }
    })
    // Normalize excessive whitespace
    .replace(/\s{3,}/g, ' ')
    .trim();
}

/**
 * Simple PDF text extraction using pdf-parse (same as citation tree extraction)
 * This avoids worker issues by using a simpler, more reliable extraction method
 */
async function extractTextFromPDFSimple(pdfBuffer) {
  try {
    // Use pdf-parse to extract text from the PDF buffer (same as extractTextFromPDF in citation tree)
    const data = await pdf(pdfBuffer);
    const extractedText = data.text;

    // Basic text cleaning
    const cleanText = extractedText
      .replace(/\s+/g, ' ')  // Normalize whitespace
      .replace(/\n\s*\n/g, '\n')  // Remove extra blank lines
      .trim();

    return cleanText;
  } catch (error) {
    console.error(`❌ Error in simple PDF extraction: ${error.message}`);
    throw error;
  }
}

/**
 * Extract and store full PDF text content for a saved paper
 * @param {string} savedPaperId - The saved paper ID
 * @param {string} pdfUrl - URL to the PDF file
 * @param {string} userId - The user ID
 * @returns {Promise<Object>} - The stored content
 */
export async function extractAndStorePaperContent(savedPaperId, pdfUrl, userId, fallbackContent = null) {
  try {
    // Check if content already exists
    const existing = await getPaperContent(savedPaperId);
    if (existing) {
      console.log(`📄 Content already exists for paper ${savedPaperId}`);
      return existing;
    }

    if (!pdfUrl) {
      console.warn(`No PDF URL provided for paper ${savedPaperId}`);
      // If we have fallback content, use it
      if (fallbackContent) {
        return await storeTextContent(savedPaperId, fallbackContent, userId);
      }
      return null;
    }

    console.log(`📄 Extracting content from PDF: ${pdfUrl}`);

    let fullText = '';
    let extractionMethod = 'pdf_parser';

    try {
      // Download PDF
      const pdfResponse = await fetch(pdfUrl);
      if (!pdfResponse.ok) {
        throw new Error(`Failed to download PDF: ${pdfResponse.statusText}`);
      }

      const pdfBuffer = Buffer.from(await pdfResponse.arrayBuffer());

      // Use simple text extraction (similar to extractTextFromPDF in citation tree)
      // This avoids worker issues by using a simpler extraction method
      try {
        fullText = await extractTextFromPDFSimple(pdfBuffer);
        extractionMethod = 'simple_pdf_extraction';
      } catch (simpleError) {
        console.warn(`⚠️ Simple extraction failed, trying position-aware parser:`, simpleError.message);
        // Fallback to position-aware parser if simple extraction fails
        const parser = new PositionAwarePdfParser();
        const parsedData = await parser.parsePdfWithPositions(pdfBuffer);

        // Combine all text from all pages
        for (const page of parsedData.pages || []) {
          for (const line of page.lines || []) {
            fullText += line.text + '\n';
          }
        }
        extractionMethod = 'position_aware_parser';
      }

      // Clean up text
      fullText = fullText
        .replace(/\n{3,}/g, '\n\n') // Remove excessive newlines
        .replace(/\s{2,}/g, ' ') // Remove excessive spaces
        .trim();
    } catch (parseError) {
      console.warn(`⚠️ PDF parsing failed for paper ${savedPaperId}, trying fallback:`, parseError.message);
      
      // If PDF parsing fails, try to use fallback content if available
      if (fallbackContent && fallbackContent.length > 100) {
        console.log(`📄 Using fallback content for paper ${savedPaperId}`);
        fullText = fallbackContent;
        extractionMethod = 'fallback';
      } else {
        // Re-throw if no fallback available
        throw parseError;
      }
    }

    if (!fullText || fullText.length < 50) {
      throw new Error('Extracted text is too short or empty');
    }

    // Sanitize text to remove null bytes and problematic Unicode characters before storing
    const sanitizedText = sanitizeTextForDatabase(fullText);
    
    if (!sanitizedText || sanitizedText.length < 50) {
      throw new Error('Sanitized text is too short or empty');
    }

    // Generate hash for deduplication (use sanitized text for hash)
    const textHash = crypto.createHash('sha256').update(sanitizedText).digest('hex');

    // Store in database
    const { data, error } = await supabaseAdmin
      .from('paper_content')
      .upsert({
        saved_paper_id: savedPaperId,
        user_id: userId,
        full_text: sanitizedText,
        text_hash: textHash,
        updated_at: new Date().toISOString()
      }, {
        onConflict: 'saved_paper_id'
      })
      .select()
      .single();

    if (error) {
      console.error('Error storing paper content:', error);
      throw error;
    }

    console.log(`✅ Content extracted and stored for paper ${savedPaperId} (${sanitizedText.length} characters, method: ${extractionMethod})`);

    return data;

  } catch (error) {
    console.error('Error extracting paper content:', error);
    // If we have fallback content, try to store it as last resort
    if (fallbackContent && fallbackContent.length > 100) {
      try {
        console.log(`📄 Attempting to store fallback content for paper ${savedPaperId}`);
        return await storeTextContent(savedPaperId, fallbackContent, userId);
      } catch (fallbackError) {
        console.error('Error storing fallback content:', fallbackError);
      }
    }
    throw error;
  }
}

/**
 * Store text content directly (helper function)
 */
async function storeTextContent(savedPaperId, textContent, userId) {
  // Sanitize text to remove null bytes and problematic Unicode characters before storing
  const sanitizedText = sanitizeTextForDatabase(textContent);
  
  if (!sanitizedText || sanitizedText.length < 50) {
    throw new Error('Sanitized text is too short or empty');
  }
  
  const textHash = crypto.createHash('sha256').update(sanitizedText).digest('hex');
  
  const { data, error } = await supabaseAdmin
    .from('paper_content')
    .upsert({
      saved_paper_id: savedPaperId,
      user_id: userId,
      full_text: sanitizedText,
      text_hash: textHash,
      updated_at: new Date().toISOString()
    }, {
      onConflict: 'saved_paper_id'
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Get stored content for a saved paper
 * @param {string} savedPaperId - The saved paper ID
 * @returns {Promise<Object|null>} - The content or null if not found
 */
export async function getPaperContent(savedPaperId) {
  try {
    const { data, error } = await supabaseAdmin
      .from('paper_content')
      .select('*')
      .eq('saved_paper_id', savedPaperId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        // No content found
        return null;
      }
      throw error;
    }

    return data;
  } catch (error) {
    console.error('Error getting paper content:', error);
    throw error;
  }
}

/**
 * Extract content from citation tree if PDF content is already available
 * @param {string} savedPaperId - The saved paper ID
 * @param {Object} citationTree - The citation tree with pdfContent
 * @param {string} userId - The user ID
 * @returns {Promise<Object>} - The stored content
 */
export async function extractContentFromCitationTree(savedPaperId, citationTree, userId) {
  try {
    // Check if content already exists
    const existing = await getPaperContent(savedPaperId);
    if (existing) {
      return existing;
    }

    const pdfContent = citationTree?.pdfContent || '';
    
    if (!pdfContent || pdfContent.length < 100) {
      console.warn(`No PDF content available in citation tree for paper ${savedPaperId}`);
      return null;
    }

    // Sanitize text to remove null bytes and problematic Unicode characters before storing
    const sanitizedText = sanitizeTextForDatabase(pdfContent);
    
    if (!sanitizedText || sanitizedText.length < 100) {
      console.warn(`Sanitized PDF content too short for paper ${savedPaperId}`);
      return null;
    }

    // Generate hash for deduplication (use sanitized text for hash)
    const textHash = crypto.createHash('sha256').update(sanitizedText).digest('hex');

    // Store in database
    const { data, error } = await supabaseAdmin
      .from('paper_content')
      .upsert({
        saved_paper_id: savedPaperId,
        user_id: userId,
        full_text: sanitizedText,
        text_hash: textHash,
        updated_at: new Date().toISOString()
      }, {
        onConflict: 'saved_paper_id'
      })
      .select()
      .single();

    if (error) {
      console.error('Error storing paper content from citation tree:', error);
      throw error;
    }

    console.log(`✅ Content stored from citation tree for paper ${savedPaperId}`);

    return data;

  } catch (error) {
    console.error('Error extracting content from citation tree:', error);
    throw error;
  }
}

/**
 * Get content for multiple papers
 * @param {string[]} savedPaperIds - Array of saved paper IDs
 * @returns {Promise<Object[]>} - Array of content objects
 */
export async function getMultiplePaperContent(savedPaperIds) {
  try {
    if (savedPaperIds.length === 0) {
      return [];
    }

    const { data, error } = await supabaseAdmin
      .from('paper_content')
      .select('*')
      .in('saved_paper_id', savedPaperIds);

    if (error) {
      throw error;
    }

    return data || [];
  } catch (error) {
    console.error('Error getting multiple paper content:', error);
    throw error;
  }
}


