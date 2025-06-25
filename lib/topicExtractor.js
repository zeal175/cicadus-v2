import { GoogleGenerativeAI } from "@google/generative-ai";

export async function extractTopic(message) {
   const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
   const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-lite" });

   const prompt = `given the following user query, extract the main research topic in a few keywords ( ideally 3-7 words max). Avoid Full sentences, be concise since this will be used to fetch papers. \n\nQuery:\n"${message}"\n\nTopic:`
   
   try {
    const result = await model.generateContent(prompt);
    const topic = await result.response.text();
    return topic.trim().replace(/^["']|["']$/g, ""); // Remove quotes if any
  } catch (err) {
    console.error("Topic extraction failed:", err);
    return message;
   }
  }
  