/**
 * Annotation Service for PDF Annotations
 * Handles saving, loading, and managing PDF annotations
 */

class AnnotationService {
  constructor() {
    this.storageKey = 'pdf_annotations';
  }

  /**
   * Save annotations for a specific PDF
   * @param {string} pdfUrl - The PDF URL
   * @param {Array} annotations - Array of annotation objects
   */
  saveAnnotations(pdfUrl, annotations) {
    try {
      const annotationData = {
        pdfUrl: pdfUrl,
        annotations: annotations,
        timestamp: new Date().toISOString(),
        version: '1.0'
      };

      const existingData = this.getAllAnnotations();
      existingData[pdfUrl] = annotationData;
      
      localStorage.setItem(this.storageKey, JSON.stringify(existingData));
      console.log('✅ Annotations saved for PDF:', pdfUrl);
      return true;
    } catch (error) {
      console.error('❌ Failed to save annotations:', error);
      return false;
    }
  }

  /**
   * Load annotations for a specific PDF
   * @param {string} pdfUrl - The PDF URL
   * @returns {Array} Array of annotation objects
   */
  loadAnnotations(pdfUrl) {
    try {
      const allData = this.getAllAnnotations();
      const pdfData = allData[pdfUrl];
      
      if (pdfData && pdfData.annotations) {
        console.log('✅ Annotations loaded for PDF:', pdfUrl);
        return pdfData.annotations;
      }
      
      return [];
    } catch (error) {
      console.error('❌ Failed to load annotations:', error);
      return [];
    }
  }

  /**
   * Get all annotations from storage
   * @returns {Object} All annotation data
   */
  getAllAnnotations() {
    try {
      const data = localStorage.getItem(this.storageKey);
      return data ? JSON.parse(data) : {};
    } catch (error) {
      console.error('❌ Failed to get all annotations:', error);
      return {};
    }
  }

  /**
   * Delete annotations for a specific PDF
   * @param {string} pdfUrl - The PDF URL
   */
  deleteAnnotations(pdfUrl) {
    try {
      const allData = this.getAllAnnotations();
      delete allData[pdfUrl];
      localStorage.setItem(this.storageKey, JSON.stringify(allData));
      console.log('✅ Annotations deleted for PDF:', pdfUrl);
      return true;
    } catch (error) {
      console.error('❌ Failed to delete annotations:', error);
      return false;
    }
  }

  /**
   * Clear all annotations
   */
  clearAllAnnotations() {
    try {
      localStorage.removeItem(this.storageKey);
      console.log('✅ All annotations cleared');
      return true;
    } catch (error) {
      console.error('❌ Failed to clear all annotations:', error);
      return false;
    }
  }

  /**
   * Export annotations for a specific PDF
   * @param {string} pdfUrl - The PDF URL
   * @returns {Object} Exportable annotation data
   */
  exportAnnotations(pdfUrl) {
    try {
      const allData = this.getAllAnnotations();
      const pdfData = allData[pdfUrl];
      
      if (pdfData) {
        const exportData = {
          ...pdfData,
          exportedAt: new Date().toISOString()
        };
        
        // Create downloadable file
        const blob = new Blob([JSON.stringify(exportData, null, 2)], {
          type: 'application/json'
        });
        
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `annotations_${pdfUrl.split('/').pop() || 'document'}.json`;
        link.click();
        
        URL.revokeObjectURL(url);
        console.log('✅ Annotations exported for PDF:', pdfUrl);
        return true;
      }
      
      return false;
    } catch (error) {
      console.error('❌ Failed to export annotations:', error);
      return false;
    }
  }

  /**
   * Import annotations from a file
   * @param {File} file - The annotation file
   * @returns {Promise<boolean>} Success status
   */
  async importAnnotations(file) {
    try {
      const text = await file.text();
      const importData = JSON.parse(text);
      
      if (importData.pdfUrl && importData.annotations) {
        this.saveAnnotations(importData.pdfUrl, importData.annotations);
        console.log('✅ Annotations imported for PDF:', importData.pdfUrl);
        return true;
      }
      
      return false;
    } catch (error) {
      console.error('❌ Failed to import annotations:', error);
      return false;
    }
  }

  /**
   * Get annotation statistics
   * @returns {Object} Statistics about annotations
   */
  getStatistics() {
    try {
      const allData = this.getAllAnnotations();
      const pdfs = Object.keys(allData);
      const totalAnnotations = pdfs.reduce((sum, pdfUrl) => {
        return sum + (allData[pdfUrl].annotations?.length || 0);
      }, 0);

      return {
        totalPdfs: pdfs.length,
        totalAnnotations: totalAnnotations,
        averageAnnotationsPerPdf: pdfs.length > 0 ? Math.round(totalAnnotations / pdfs.length) : 0,
        lastUpdated: pdfs.length > 0 ? Math.max(...pdfs.map(pdfUrl => 
          new Date(allData[pdfUrl].timestamp).getTime()
        )) : null
      };
    } catch (error) {
      console.error('❌ Failed to get statistics:', error);
      return {
        totalPdfs: 0,
        totalAnnotations: 0,
        averageAnnotationsPerPdf: 0,
        lastUpdated: null
      };
    }
  }
}

// Create singleton instance
const annotationService = new AnnotationService();

export default annotationService;
