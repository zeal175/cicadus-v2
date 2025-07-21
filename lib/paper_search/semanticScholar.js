import axios from "axios";

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function searchSemanticScholar(topic, retryCount = 1) {
  const baseUrl = "https://api.semanticscholar.org/graph/v1/paper/search";
  console.log("Searching Semantic Scholar for: ", topic);
  
  // Extract field and domain information
  const fieldMatch = topic.match(/in\s+([^,]+?)(?:\s+specifically|$)/i);
  const domainMatch = topic.match(/specifically\s+([^,]+)(?:$|,)/i);
  
  // Build search parameters
  const searchParams = {
    query: topic,
    fields: "title,authors,abstract,doi,year,fieldsOfStudy",
    limit: 10,
  };

  try {
    const response = await axios.get(baseUrl, { params: searchParams });
    const papers = response.data?.data || [];
    
    // Filter results by field if specified
    if (fieldMatch) {
      const targetField = fieldMatch[1].trim().toLowerCase();
      return papers.filter(paper => {
        const paperFields = paper.fieldsOfStudy?.map(f => f.toLowerCase()) || [];
        return paperFields.some(field => 
          field === targetField || 
          field.includes(targetField) || 
          targetField.includes(field)
        );
      });
    }
    
    return papers;
  } catch (error) {
    if (error.response && error.response.status === 429 && retryCount > 0) {
      console.error("Semantic Scholar rate limit exceeded:", error.message);
      await delay(1000);
      return await searchSemanticScholar(topic, retryCount - 1);
    } else {
      console.error("Semantic Scholar error:", error.message);
      return [];
    }
  }
}
