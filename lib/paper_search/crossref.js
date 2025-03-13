import axios from "axios";

export async function searchCrossref(topic) {
  const baseUrl = "https://api.crossref.org/works";
  console.log("Searching CrossRef for: ", topic);
  const params = {
    query: topic,
    rows: 10
  };

  try {
    const response = await axios.get(baseUrl, { params });
    if (response.status === 200) {
      const data = response.data;
      return data.message.items;
    }
    return [];
  } catch (error) {
      if (error.response && error.response.status === 429 && retryCount > 0) {
        console.error("Cross Ref rate limit exceeded:", error.message);
        await delay(1000);
        return await searchSemanticScholar(topic, retryCount - 1);
      } else {
        console.error("Cross ref error:", error.message);
        return [];
      }
    }
}
