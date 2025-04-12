// lib/paper_search/geminiRelationshipAnalyzer.js
import { GoogleGenerativeAI } from "@google/generative-ai";

// Initialize the Gemini API client with the same key as your main app
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

/**
 * Analyzes relationships between academic papers using Gemini AI
 * @param {Object} mainPaper - The main/parent paper
 * @param {Array} citedPapers - Array of papers cited by or related to the main paper
 * @returns {Array} - Enhanced papers with relationship data
 */
export async function analyzeRelationships(mainPaper, citedPapers) {
  try {
    // Create a concise representation of the main paper
    const mainPaperData = {
      id: mainPaper.id || mainPaper.paperId,
      title: mainPaper.title,
      abstract: mainPaper.abstract,
      year: mainPaper.year
    };
    
    // Create concise representations of cited papers
    const citedPapersData = citedPapers.map(paper => ({
      id: paper.id || paper.paperId,
      title: paper.title,
      abstract: paper.abstract,
      year: paper.year
    }));

    if (!citedPapers || !Array.isArray(citedPapers)) {
      console.warn("Invalid citedPapers:", citedPapers);
      return [];
    }
    
    
    // Construct a prompt for Gemini AI
    const prompt = `
    You are an expert in academic citation analysis. Compare the main paper with each cited paper and classify their relationship based on actual overlap in title, abstract, or methodology.
    
    Do NOT assume relationships. Only use real textual evidence from both abstracts and titles. Analyze carefully.
    
    MAIN PAPER:
    Title: ${mainPaper.title}
    Year: ${mainPaper.year || 'Unknown'}
    Abstract: ${mainPaper.abstract || 'No abstract available'}
    
    CITED PAPERS:
    ${citedPapersData.map((paper, index) => `
    PAPER ${index + 1}:
    ID: ${paper.id}
    Title: ${paper.title}
    Year: ${paper.year || 'Unknown'}
    Abstract: ${paper.abstract || 'No abstract available'}
    `).join('\n')}
    
    Classify the relationship of each cited paper with the main paper into ONE of the following categories:
    1. "methodology" – Main paper uses or adapts methods from this paper.
    2. "background" – This paper provides theoretical or foundational context.
    3. "improvement" – Main paper improves or extends this paper’s ideas.
    4. "application" – Main paper applies findings from this paper.
    5. "validation" – This paper validates/supports claims in the main paper.
    6. "comparison" – Main paper compares its method/results with this paper.
    7. "critique" – Main paper critiques or discusses limitations of this paper.
    
    Also provide a detail, specific explanation (~30 words) based on actual content on what was taken from the cited paper that is used in the main paper.
    
    Format as a JSON array:
    [
      {
        "paperId": "id-of-paper-1",
        "relationshipType": "one-of-the-types-above",
        "explanation": "Actual observed contribution or link"
      },
      ...
    ]
    `;
    

    // Send the analysis request to Gemini
    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2, // Lower temperature for more consistent results
        maxOutputTokens: 8192,
      },
    });
    
    const responseText = await result.response.text();
    
    // Parse the JSON response
    let relationships = [];
    try {
      // Extract JSON from response - it might be enclosed in ```json ... ``` blocks
      const jsonMatch = responseText.match(/```(?:json)?\s*(\[\s*\{.*\}\s*\])\s*```/s);
      const jsonStr = jsonMatch ? jsonMatch[1] : responseText;
      relationships = JSON.parse(jsonStr);
    } catch (error) {
      console.error("Error parsing Gemini relationship response:", error);
      console.log("Raw response:", responseText);
      // Fallback to simple background relationships
      relationships = citedPapersData.map(paper => ({
        paperId: paper.id,
        relationshipType: "background",
        explanation: "Related research paper"
      }));
    }
    
    // Map the relationship data back to the original paper objects
    const enhancedPapers = citedPapers.map(paper => {
      const paperRelationship = relationships.find(r => 
        r.paperId === (paper.id || paper.paperId)
      );
      
      if (paperRelationship) {
        return {
          ...paper,
          relationship: {
            type: paperRelationship.relationshipType,
            reason: paperRelationship.explanation
          }
        };
      }
      
      // Fallback if no relationship found
      return {
        ...paper,
        relationship: {
          type: "background",
          reason: "Related research paper"
        }
      };
    });
    
    return enhancedPapers;
    
  } catch (error) {
    console.error("Error in Gemini relationship analysis:", error);
    
    // Return papers with default relationships
    return citedPapers.map(paper => ({
      ...paper,
      relationship: {
        type: "background",
        reason: "Related research paper"
      }
    }));
  }
}

/**
 * Helper function to convert the relationship data for the citation tree
 * @param {Object} mainPaper - The main/parent paper
 * @param {Array} relatedPapers - Array of papers with relationship data
 * @returns {Object} - Formatted citation tree
 */
export function formatRelationshipsForTree(mainPaper, relatedPapers) {
  const rootNode = {
    id: mainPaper.id || mainPaper.paperId,
    title: mainPaper.title,
    authors: mainPaper.authors?.map(a => a.name) || [],
    year: mainPaper.year,
    abstract: mainPaper.abstract,
    citations: mainPaper.citationCount,
    url: mainPaper.url,
    isParent: true,
    children: []
  };
  
  // Add the enhanced papers as children
  rootNode.children = relatedPapers.map(paper => ({
    id: paper.id || paper.paperId,
    title: paper.title,
    authors: paper.authors?.map(a => a.name) || [],
    year: paper.year,
    abstract: paper.abstract,
    citations: paper.citationCount,
    url: paper.url,
    isParent: false,
    relationship: paper.relationship
  }));
  
  // Add links between papers
  rootNode.links = rootNode.children.map(child => ({
    source: rootNode.id,
    target: child.id,
    relationship: child.relationship,
    type: child.relationship?.type || 'background'
  }));
  
  return rootNode;
}