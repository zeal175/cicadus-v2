import { GoogleGenerativeAI } from '@google/generative-ai'
import { extractMetadataFromPDFText } from '../citations/tree/route.js'
import pdf from 'pdf-parse/lib/pdf-parse.js'

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)

// Helper function to extract topics and focus areas from PDF text
async function extractTopicsAndFocusAreas(text, title, abstract) {
  try {
    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' })
    
    const prompt = `
Analyze this research paper and extract key topics and focus areas.

Title: "${title}"
Abstract: "${abstract}"
Paper Text (first 2000 chars): "${text.substring(0, 2000)}"

Extract:
1. 3-5 key technical topics (specific methods, techniques, domains)
2. 2-3 focus areas (applications, research directions, domains)

Return ONLY a JSON object in this exact format:
{
  "topics": ["topic1", "topic2", "topic3"],
  "focusAreas": ["area1", "area2"]
}

Be specific and technical. Examples:
- Topics: "machine learning", "natural language processing", "semantic analysis", "citation networks", "CRISPR-Cas9", "electrospun nanofibres", "comparative competition law", "IP market governance"
- Focus Areas: "AI regulation in telecoms", "breast cancer drug delivery", "telecommunications competition", "biomedical applications"

AVOID vague terms like: "background analysis", "legal scholarship", "research analysis", "document processing", "content analysis", "academic research", "theoretical framework", "methodological approach", "comprehensive study".
`

    const result = await model.generateContent(prompt)
    const response = await result.response
    const responseText = response.text()
    
    // Try to parse JSON response
    try {
      const parsed = JSON.parse(responseText)
      return {
        topics: parsed.topics || [],
        focusAreas: parsed.focusAreas || []
      }
    } catch (parseError) {
      console.warn('Failed to parse topics/focus areas JSON, using fallback')
      return {
        topics: ['text analysis', 'pattern recognition'],
        focusAreas: ['data processing', 'information extraction']
      }
    }
  } catch (error) {
    console.error('Error extracting topics and focus areas:', error)
    return {
      topics: ['text analysis', 'pattern recognition'],
      focusAreas: ['data processing', 'information extraction']
    }
  }
}

export async function POST(request) {
  try {
    const { title, abstract, topics, focusAreas, citationCount, categories, pdfContent, filename } = await request.json()

    let finalTitle = title
    let finalAbstract = abstract
    let extractedTopics = topics || []
    let extractedFocusAreas = focusAreas || []
    let extractedCitationCount = citationCount || 0
    let extractedCategories = categories || {}

    // If PDF content is provided, extract metadata from it
    if (pdfContent) {
      try {
        console.log('📄 Extracting metadata from PDF for recommendation...')
        const pdfBuffer = Buffer.from(pdfContent, 'base64')
        const data = await pdf(pdfBuffer)
        const rawText = data.text

        // Extract metadata using the same function used in citation tree building
        const extractedMetadata = extractMetadataFromPDFText(rawText, filename)
        
        // Use extracted metadata if not provided in request
        if (!finalTitle && extractedMetadata.title) {
          finalTitle = extractedMetadata.title
        }
        if (!finalAbstract && extractedMetadata.abstract) {
          finalAbstract = extractedMetadata.abstract
        }

        // Extract topics and focus areas from the text using AI
        if (!extractedTopics.length || !extractedFocusAreas.length) {
          const extractedInfo = await extractTopicsAndFocusAreas(rawText, finalTitle, finalAbstract)
          if (!extractedTopics.length) extractedTopics = extractedInfo.topics
          if (!extractedFocusAreas.length) extractedFocusAreas = extractedInfo.focusAreas
        }

        console.log('✅ PDF metadata extracted for recommendation:', {
          title: finalTitle,
          abstractLength: finalAbstract?.length || 0,
          topicsCount: extractedTopics.length,
          focusAreasCount: extractedFocusAreas.length
        })
      } catch (error) {
        console.error('❌ Error extracting PDF metadata for recommendation:', error)
        // Continue with provided data if PDF extraction fails
      }
    }

    if (!finalTitle && !finalAbstract) {
      return Response.json({ error: 'No paper content provided' }, { status: 400 })
    }

    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' })

    const prompt = `
You are an expert research paper analyst.  
Your task is to generate a **punchy, specific PAPER RECOMMENDATION**.

INPUT:  
- Title: "${finalTitle}"  
- Abstract: "${finalAbstract}"  
- Key Topics: ${extractedTopics.join(', ')}  
- Focus Areas: ${extractedFocusAreas.join(', ')}  
- Citation Count: ${extractedCitationCount}  
- Citation Categories: ${Object.entries(extractedCategories).map(([cat, count]) => `${count} ${cat}`).join(', ')}  

OUTPUT FORMAT (strict):  
RECOMMENDATION: "This paper focuses on <span class="text-[#7AB627] font-medium">[specific application/method]</span> using <span class="text-[#7AB627] font-medium">[specific technique]</span>. So if you're particularly focused on <span class="text-[#7AB627] font-medium">[method]</span> and <span class="text-[#7AB627] font-medium">[application]</span> or interested in <span class="text-[#7AB627] font-medium">[topic]</span>, go for it."

RULES:  
- Keep it 2–3 sentences maximum.  
- Always highlight key technical methods, applications, or topics with <span class="text-[#7AB627] font-medium">...</span>.
- Be **punchy and specific**: use tight, concrete terms (e.g., "CRISPR-Cas9 guide RNA design", "electrospun PVA nanofibres", "semantic citation trees", "AI regulation in telecoms", "comparative competition law", "IP market governance").  
- AVOID vague academic terms like: "background analysis", "legal scholarship", "research analysis", "document processing", "content analysis", "academic research", "theoretical framework", "methodological approach", "comprehensive study".
- Focus on **actionable techniques** and **specific applications** that researchers can immediately understand and use.
- If the abstract is vague, infer the most concrete method/application from the text and still follow the format.  
- Return **only the RECOMMENDATION line** (no extra commentary).
`

    const result = await model.generateContent(prompt)
    const response = await result.response
    const fullResponse = response.text()

    // Parse the response to extract recommendation
    const recommendationMatch = fullResponse.match(/RECOMMENDATION:\s*(.*?)$/s)
    const recommendation = recommendationMatch ? recommendationMatch[1].trim() : fullResponse

    return Response.json({ 
      recommendation
    })
  } catch (error) {
    console.error('Error generating paper recommendation:', error)
    return Response.json({ error: 'Failed to generate recommendation' }, { status: 500 })
  }
}
