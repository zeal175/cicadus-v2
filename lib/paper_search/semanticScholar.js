import axios from "axios";

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function searchSemanticScholar(topic, retryCount = 1) {
  const baseUrl = "https://api.semanticscholar.org/graph/v1/paper/search";
  console.log("Searching Semantic Scholar for: ", topic);
  try {
    const response = await axios.get(baseUrl, {
      params: {
        query: topic,
        fields: "title,authors,abstract,doi,year",
        limit: 10,
      },
    });
    return response.data?.data || [];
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
