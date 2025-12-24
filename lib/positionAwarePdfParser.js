import pdfjsLib from 'pdfjs-dist';

/**
 * Position-aware PDF parser that can identify footnotes based on page position and formatting
 */
class PositionAwarePdfParser {
  constructor() {
    // Configure PDF.js worker with multiple fallback strategies
    try {
      // In Vercel/serverless environment, disable worker to avoid CDN issues
      if (typeof window === 'undefined') {
        // Server-side: disable worker entirely
        pdfjsLib.GlobalWorkerOptions.workerSrc = null;
        console.log('✅ PDF.js worker disabled for server-side processing');
      } else {
        // Client-side: try CDN first
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
        console.log('✅ PDF.js worker configured with CDN');
      }
    } catch (error) {
      console.warn('⚠️ Worker configuration failed, using no worker mode');
      // Disable worker entirely as last resort
      pdfjsLib.GlobalWorkerOptions.workerSrc = null;
    }
  }

  /**
   * Extract text with position information from PDF buffer
   * @param {Buffer} pdfBuffer - PDF file buffer
   * @returns {Promise<Object>} - Parsed PDF data with page-by-page text and footnotes
   */
  async parsePdfWithPositions(pdfBuffer) {
    try {
      // Convert Buffer to Uint8Array for PDF.js compatibility
      const uint8Array = new Uint8Array(pdfBuffer);
      
      // Ensure worker is disabled for server-side processing
      if (typeof window === 'undefined') {
        pdfjsLib.GlobalWorkerOptions.workerSrc = null;
      }
      
      // Add timeout to prevent hanging
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('PDF parsing timeout after 30 seconds')), 30000);
      });
      
      // Build document options - disable worker-related features for server-side
      const documentOptions = {
        data: uint8Array,
        useSystemFonts: true,
        verbosity: 0
      };

      // For server-side, disable worker-related options
      if (typeof window === 'undefined') {
        documentOptions.useWorkerFetch = false;
        documentOptions.isEvalSupported = false;
      }
      
      // Try to load document
      let loadingTask;
      try {
        loadingTask = pdfjsLib.getDocument(documentOptions);
      } catch (workerError) {
        console.warn('⚠️ Initial parsing attempt failed, retrying with worker disabled:', workerError.message);
        // Fallback: ensure worker is completely disabled and try again
        pdfjsLib.GlobalWorkerOptions.workerSrc = null;
        const fallbackOptions = {
          ...documentOptions,
          useWorkerFetch: false,
          isEvalSupported: false
        };
        loadingTask = pdfjsLib.getDocument(fallbackOptions);
      }

      // Race between PDF loading and timeout
      let pdf;
      try {
        pdf = await Promise.race([
          loadingTask.promise,
          timeoutPromise
        ]);
      } catch (loadError) {
        // If loading fails due to worker issues, try one more time with worker completely disabled
        if (loadError.message && loadError.message.includes('worker')) {
          console.warn('⚠️ PDF loading failed due to worker issue, retrying without worker:', loadError.message);
          pdfjsLib.GlobalWorkerOptions.workerSrc = null;
          const retryOptions = {
            data: uint8Array,
            useSystemFonts: true,
            verbosity: 0,
            useWorkerFetch: false,
            isEvalSupported: false
          };
          const retryTask = pdfjsLib.getDocument(retryOptions);
          pdf = await Promise.race([
            retryTask.promise,
            timeoutPromise
          ]);
        } else {
          throw loadError;
        }
      }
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
    
    // Define footer band as bottom 15% of page (more restrictive)
    const footerBandThreshold = pageHeight * 0.85; // Bottom 15%
    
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
        const content = footnoteMatch[2];
        
        // IMPROVED: Only consider it a footnote if it looks like a citation
        const isLikelyFootnote = content.length > 10 && (
          content.includes(',') || // Has commas (common in citations)
          content.includes('(') || // Has parentheses (years, etc.)
          content.includes('http') || // Has URLs
          content.includes('Ibid') || // Is Ibid
          content.includes('§') || // Has section symbols
          content.includes('.') || // Has periods
          content.includes('Journal') || // Contains journal names
          content.includes('Review') || // Contains review names
          content.includes('Act') || // Contains act names
          content.includes('Code') || // Contains code names
          content.match(/\d{4}/) // Contains years
        );
        
        if (!isLikelyFootnote) {
          console.log(`📝 Skipping potential footnote ${footnoteNumber}: "${content}" (doesn't look like a citation)`);
          continue;
        }
        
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
