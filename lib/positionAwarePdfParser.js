import pdfjsLib from 'pdfjs-dist';
import ServerPdfParser from './serverPdfParser.js';

/**
 * Position-aware PDF parser that can identify footnotes based on page position and formatting
 */
class PositionAwarePdfParser {
  constructor() {
    // Configure PDF.js worker for both development and production
    this.setupWorker();
  }

  setupWorker() {
    try {
      if (typeof window !== 'undefined') {
        // Client-side: use the bundled worker from public directory
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';
        console.log('✅ PDF.js worker configured for client-side');
      } else {
        // Server-side: use a more robust worker configuration
        // Try to use the bundled worker first, fallback to disabled
        try {
          // Try to set up worker for server-side processing
          pdfjsLib.GlobalWorkerOptions.workerSrc = false;
          console.log('✅ PDF.js worker disabled for server-side processing');
        } catch (workerError) {
          console.warn('⚠️ Could not configure PDF.js worker, using fallback');
          pdfjsLib.GlobalWorkerOptions.workerSrc = false;
        }
      }
    } catch (error) {
      console.warn('⚠️ Could not set PDF.js worker, using fallback');
      // Fallback: disable worker completely
      try {
        pdfjsLib.GlobalWorkerOptions.workerSrc = false;
      } catch (e) {
        // If even this fails, continue without worker
        console.warn('⚠️ Could not disable PDF.js worker, continuing without worker');
      }
    }
  }

  /**
   * Extract text with position information from PDF buffer
   * @param {Buffer} pdfBuffer - PDF file buffer
   * @returns {Promise<Object>} - Parsed PDF data with page-by-page text and footnotes
   */
  async parsePdfWithPositions(pdfBuffer) {
    try {
      // Use server-side fallback if we're in a server environment and worker is disabled
      if (typeof window === 'undefined' && pdfjsLib.GlobalWorkerOptions.workerSrc === false) {
        console.log('🔄 Using server-side PDF parser fallback...');
        const serverParser = new ServerPdfParser();
        return await serverParser.parsePdfWithPositions(pdfBuffer);
      }

      // Convert Buffer to Uint8Array for PDF.js compatibility
      const uint8Array = new Uint8Array(pdfBuffer);
      
      // Server-side specific configuration to completely avoid worker issues
      const pdfConfig = {
        data: uint8Array,
        useSystemFonts: true,
        disableFontFace: false,
        disableRange: false,
        disableStream: false,
        disableAutoFetch: false,
        disableCreateObjectURL: false,
        verbosity: 0,
        isEvalSupported: false,
        disableWorker: typeof window === 'undefined' // Disable worker on server-side
      };

      // Additional server-side worker prevention
      if (typeof window === 'undefined') {
        pdfConfig.disableWorker = true;
        pdfConfig.workerSrc = false;
        pdfConfig.workerPort = null;
        pdfConfig.worker = null;
      }

      const loadingTask = pdfjsLib.getDocument(pdfConfig);

      const pdf = await loadingTask.promise;
      const pages = [];
      const allFootnotes = [];

      console.log(`📄 Processing ${pdf.numPages} pages with position-aware parser...`);

      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.0 });
        
        // Get text content with positioning
        const textContent = await page.getTextContent();
        const pageData = this.processPageContent(pageNum, textContent, viewport);
        
        pages.push(pageData);
        
        // Extract footnotes from this page
        const pageFootnotes = this.extractFootnotesFromPage(pageData, pageNum);
        allFootnotes.push(...pageFootnotes);
        
        console.log(`📄 Page ${pageNum}: ${pageData.lines.length} lines, ${pageFootnotes.length} footnotes`);
      }

      return {
        pages,
        footnotes: allFootnotes,
        totalPages: pdf.numPages,
        extractionMethod: 'position_aware'
      };

    } catch (error) {
      // If PDF.js fails due to worker issues, fall back to server parser
      if (typeof window === 'undefined' && error.message.includes('worker')) {
        console.warn('⚠️ PDF.js worker error, falling back to server parser:', error.message);
        const serverParser = new ServerPdfParser();
        return await serverParser.parsePdfWithPositions(pdfBuffer);
      }
      
      // Log and re-throw other errors
      console.error('❌ Position-aware PDF parsing error:', error);
      throw new Error(`Position-aware PDF parsing failed: ${error.message}`);
    }
  }

  /**
   * Process page content and organize text by position
   * @param {number} pageNum - Page number
   * @param {Object} textContent - PDF.js text content
   * @param {Object} viewport - Page viewport
   * @returns {Object} - Processed page data
   */
  processPageContent(pageNum, textContent, viewport) {
    const lines = [];
    const pageHeight = viewport.height;
    const pageWidth = viewport.width;

    // Group text items by line (similar Y position)
    const lineGroups = new Map();
    
    for (const item of textContent.items) {
      if (item.str.trim()) {
        const y = Math.round(item.transform[5]); // Y position
        const x = Math.round(item.transform[4]); // X position
        const fontSize = Math.round(item.height);
        
        // Group by Y position (with tolerance for slight variations)
        const yKey = Math.round(y / 2) * 2; // Round to nearest 2px for grouping
        
        if (!lineGroups.has(yKey)) {
          lineGroups.set(yKey, []);
        }
        
        lineGroups.get(yKey).push({
          text: item.str,
          x,
          y,
          fontSize,
          width: item.width,
          height: item.height
        });
      }
    }

    // Convert groups to lines, sorted by Y position (top to bottom)
    for (const [y, items] of lineGroups) {
      // Sort items by X position (left to right)
      items.sort((a, b) => a.x - b.x);
      
      const lineText = items.map(item => item.text).join('');
      const avgFontSize = items.reduce((sum, item) => sum + item.fontSize, 0) / items.length;
      const minX = Math.min(...items.map(item => item.x));
      const maxX = Math.max(...items.map(item => item.x));
      
      lines.push({
        text: lineText.trim(),
        y,
        x: minX,
        width: maxX - minX,
        fontSize: avgFontSize,
        items: items
      });
    }

    // Sort lines by Y position (top to bottom)
    lines.sort((a, b) => b.y - a.y); // PDF coordinates are bottom-up, so reverse

    return {
      pageNum,
      lines,
      pageHeight,
      pageWidth,
      totalLines: lines.length
    };
  }

  /**
   * Extract footnotes from a single page based on position and formatting
   * @param {Object} pageData - Processed page data
   * @param {number} pageNum - Page number
   * @returns {Array} - Array of footnote objects
   */
  extractFootnotesFromPage(pageData, pageNum) {
    const footnotes = [];
    const { lines, pageHeight } = pageData;
    
    // Define footer band as bottom 25% of page
    const footerBandThreshold = pageHeight * 0.75; // Bottom 25%
    
    // Find lines in footer band
    const footerLines = lines.filter(line => line.y <= footerBandThreshold);
    
    if (footerLines.length === 0) {
      return footnotes;
    }

    console.log(`📝 Page ${pageNum}: Found ${footerLines.length} lines in footer band`);

    // Group consecutive lines that look like footnotes
    let currentFootnote = null;
    
    for (let i = 0; i < footerLines.length; i++) {
      const line = footerLines[i];
      const trimmedText = line.text.trim();
      
      // Check if this line starts with a footnote number
      const footnoteMatch = trimmedText.match(/^(\d+)\s+(.+)$/);
      
      if (footnoteMatch) {
        const footnoteNumber = parseInt(footnoteMatch[1]);
        
        // If we have a previous footnote, save it
        if (currentFootnote) {
          footnotes.push(currentFootnote);
        }
        
        // Start new footnote
        currentFootnote = {
          page: pageNum,
          number: footnoteNumber,
          raw: trimmedText,
          lines: [line],
          anchors: this.extractAnchors(trimmedText),
          confidence: this.calculateConfidence(line, pageHeight),
          y: line.y,
          fontSize: line.fontSize
        };
        
      } else if (currentFootnote && this.isContinuationLine(trimmedText, currentFootnote)) {
        // This line continues the current footnote
        currentFootnote.raw += ' ' + trimmedText;
        currentFootnote.lines.push(line);
        currentFootnote.anchors = this.extractAnchors(currentFootnote.raw);
        
      } else if (currentFootnote) {
        // End of footnote sequence, save current footnote
        footnotes.push(currentFootnote);
        currentFootnote = null;
      }
    }
    
    // Don't forget the last footnote
    if (currentFootnote) {
      footnotes.push(currentFootnote);
    }

    return footnotes;
  }

  /**
   * Check if a line is a continuation of a footnote
   * @param {string} text - Line text
   * @param {Object} currentFootnote - Current footnote being built
   * @returns {boolean} - True if this line continues the footnote
   */
  isContinuationLine(text, currentFootnote) {
    // Skip empty lines
    if (!text.trim()) return false;
    
    // Don't continue if it starts with a number (new footnote)
    if (/^\d+\s/.test(text)) return false;
    
    // Don't continue if it looks like a new section
    if (/^(Chapter|Section|Page|Figure|Table|Appendix)/i.test(text)) return false;
    
    // Continue if it looks like citation content
    return text.length > 3 && (
      text.includes(',') || // Has commas (common in citations)
      text.includes('(') || // Has parentheses (years, etc.)
      text.includes('http') || // Has URLs
      text.includes('Ibid') || // Is Ibid
      text.includes('§') || // Has section symbols
      text.includes('.') // Has periods
    );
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
    
    // ISBNs
    const isbnMatches = text.match(/\b\d{13}\b|\b\d{10}\b/g);
    if (isbnMatches) {
      anchors.push(...isbnMatches.map(isbn => ({ type: 'isbn', value: isbn })));
    }
    
    return anchors;
  }

  /**
   * Calculate confidence score for a footnote based on position and formatting
   * @param {Object} line - Line data
   * @param {number} pageHeight - Page height
   * @returns {number} - Confidence score (0-1)
   */
  calculateConfidence(line, pageHeight) {
    let confidence = 0.5; // Base confidence
    
    // Higher confidence if in footer area
    const footerRatio = (pageHeight - line.y) / pageHeight;
    if (footerRatio > 0.7) confidence += 0.3; // Bottom 30%
    else if (footerRatio > 0.5) confidence += 0.2; // Bottom 50%
    
    // Higher confidence for smaller font sizes (typical for footnotes)
    if (line.fontSize < 10) confidence += 0.2;
    else if (line.fontSize < 12) confidence += 0.1;
    
    // Higher confidence if line starts with number
    if (/^\d+\s/.test(line.text)) confidence += 0.2;
    
    // Higher confidence if contains citation indicators
    const text = line.text.toLowerCase();
    if (text.includes('http') || text.includes('doi') || text.includes('ibid')) {
      confidence += 0.1;
    }
    
    return Math.min(confidence, 1.0);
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

    // Sort footnotes by page, then by number
    const sortedFootnotes = footnotes.sort((a, b) => {
      if (a.page !== b.page) return a.page - b.page;
      return a.number - b.number;
    });

    // Convert to citation details format
    const citationDetails = sortedFootnotes.map(footnote => ({
      number: footnote.number,
      text: footnote.raw,
      type: 'footnote',
      source: 'position_aware_extraction',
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
      extractionMethod: 'position_aware_footnotes',
      totalFootnotes: footnotes.length,
      pagesWithFootnotes: [...new Set(footnotes.map(f => f.page))].length
    };
  }
}

export default PositionAwarePdfParser;
