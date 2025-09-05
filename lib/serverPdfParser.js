/**
 * Server-side PDF parser that completely avoids worker-related issues
 * This is a fallback parser for server-side environments where PDF.js workers cause problems
 */

import pdf from 'pdf-parse/lib/pdf-parse.js';

/**
 * Server-side PDF parser that uses pdf-parse instead of pdfjs-dist
 * This avoids all worker-related issues in serverless environments
 */
class ServerPdfParser {
  constructor() {
    console.log('🔧 Using server-side PDF parser (pdf-parse)');
  }

  /**
   * Extract text with basic position information from PDF buffer
   * @param {Buffer} pdfBuffer - PDF file buffer
   * @returns {Promise<Object>} - Parsed PDF data with page-by-page text
   */
  async parsePdfWithPositions(pdfBuffer) {
    try {
      console.log('📄 Processing PDF with server-side parser...');
      
      // Use pdf-parse for server-side processing
      const data = await pdf(pdfBuffer);
      
      // Convert to the expected format
      const pages = [{
        pageNum: 1,
        lines: this.splitTextIntoLines(data.text),
        pageHeight: 800, // Default page height
        pageWidth: 600,  // Default page width
        totalLines: data.text.split('\n').length
      }];

      // Extract basic footnotes using text patterns
      const footnotes = this.extractFootnotesFromText(data.text);

      console.log(`📄 Processed ${pages.length} pages, found ${footnotes.length} footnotes`);

      return {
        pages,
        footnotes,
        totalPages: data.numpages || 1,
        extractionMethod: 'server_side_pdf_parse'
      };

    } catch (error) {
      console.error('❌ Server-side PDF parsing error:', error);
      throw new Error(`Server-side PDF parsing failed: ${error.message}`);
    }
  }

  /**
   * Split text into lines for basic processing
   * @param {string} text - PDF text content
   * @returns {Array} - Array of line objects
   */
  splitTextIntoLines(text) {
    return text.split('\n').map((line, index) => ({
      text: line.trim(),
      y: index * 20, // Approximate line spacing
      x: 0,
      width: line.length * 6, // Approximate character width
      fontSize: 12, // Default font size
      items: [{
        text: line.trim(),
        x: 0,
        y: index * 20,
        fontSize: 12,
        width: line.length * 6,
        height: 12
      }]
    }));
  }

  /**
   * Extract footnotes using text patterns
   * @param {string} text - PDF text content
   * @returns {Array} - Array of footnote objects
   */
  extractFootnotesFromText(text) {
    const footnotes = [];
    const lines = text.split('\n');
    
    // Look for footnote patterns
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      
      // Check if line starts with a footnote number
      const footnoteMatch = line.match(/^(\d+)\s+(.+)$/);
      
      if (footnoteMatch) {
        const footnoteNumber = parseInt(footnoteMatch[1]);
        const footnoteText = footnoteMatch[2];
        
        footnotes.push({
          page: 1,
          number: footnoteNumber,
          raw: line,
          lines: [{
            text: line,
            y: i * 20,
            x: 0,
            fontSize: 12,
            width: line.length * 6,
            height: 12
          }],
          anchors: this.extractAnchors(footnoteText),
          confidence: 0.7, // Medium confidence for text-based extraction
          y: i * 20,
          fontSize: 12
        });
      }
    }

    return footnotes;
  }

  /**
   * Extract anchor elements (URLs, DOIs, etc.) from footnote text
   * @param {string} text - Footnote text
   * @returns {Array} - Array of anchor objects
   */
  extractAnchors(text) {
    const anchors = [];
    
    // URLs
    const urlMatches = text.match(/https?:\/\/[^\s]+/g);
    if (urlMatches) {
      anchors.push(...urlMatches.map(url => ({ type: 'url', value: url })));
    }
    
    // DOIs
    const doiMatches = text.match(/10\.\d+\/[^\s]+/g);
    if (doiMatches) {
      anchors.push(...doiMatches.map(doi => ({ type: 'doi', value: doi })));
    }
    
    return anchors;
  }

  /**
   * Convert footnotes to the format expected by the citation tree system
   * @param {Array} footnotes - Array of footnote objects
   * @returns {Object} - Reference data in expected format
   */
  convertFootnotesToReferenceData(footnotes) {
    if (footnotes.length === 0) {
      return null;
    }

    // Sort footnotes by number
    const sortedFootnotes = footnotes.sort((a, b) => a.number - b.number);

    // Convert to citation details format
    const citationDetails = sortedFootnotes.map(footnote => ({
      number: footnote.number,
      text: footnote.raw,
      type: 'footnote',
      source: 'server_side_extraction',
      page: footnote.page,
      confidence: footnote.confidence,
      anchors: footnote.anchors
    }));

    // Create reference section text
    const referenceSection = sortedFootnotes
      .map(f => `${f.number} ${f.raw}`)
      .join('\n');

    return {
      section: referenceSection,
      startPos: 0,
      endPos: referenceSection.length,
      isMainTextFallback: false,
      isFootnoteExtraction: true,
      scatteredCitations: false,
      pageBasedReferences: false,
      expectedCitations: Math.max(...sortedFootnotes.map(f => f.number)),
      citationDetails: citationDetails,
      extractionMethod: 'server_side_footnotes',
      totalFootnotes: footnotes.length,
      pagesWithFootnotes: 1
    };
  }
}

export default ServerPdfParser;
