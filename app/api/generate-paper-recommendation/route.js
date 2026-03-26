import { GoogleGenerativeAI } from '@google/generative-ai'
import { extractMetadataFromPDFText } from '../citations/tree/route.js'
import pdf from 'pdf-parse/lib/pdf-parse.js'
import { requireAuth } from '@/lib/authGuard'

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)

// Helper function to extract topics and focus areas from PDF text
async function extractTopicsAndFocusAreas(text, title, abstract) {
  try {
    const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' })
    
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
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;

    console.log('🎯 Paper recommendation API called');
    const { title, abstract, topics, focusAreas, citationCount, categories, pdfContent, filename, analysisType, requestType, citationTypes, citationDescriptions, authors, year, citations, url, doi } = await request.json()
    
    console.log('📝 Recommendation request data:', {
      title: title?.substring(0, 50) + '...',
      abstractLength: abstract?.length || 0,
      citationCount,
      hasPdfContent: !!pdfContent
    })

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
        console.log('📄 PDF content type check:', {
          startsWithData: pdfContent.startsWith('data:'),
          length: pdfContent.length,
          firstChars: pdfContent.substring(0, 50),
          isLikelyBase64: /^[A-Za-z0-9+/=]+$/.test(pdfContent) && pdfContent.length > 1000
        })
        
        let rawText = pdfContent
        
        // Check if pdfContent is base64 encoded PDF or raw text
        // More strict base64 detection: must be long enough and have proper base64 pattern
        if (pdfContent.startsWith('data:') || 
            (/^[A-Za-z0-9+/=]+$/.test(pdfContent) && pdfContent.length > 1000 && pdfContent.includes('='))) {
          // It's base64 encoded PDF, decode it
          console.log('📄 Detected base64 PDF, decoding...')
          const pdfBuffer = Buffer.from(pdfContent, 'base64')
          const data = await pdf(pdfBuffer)
          rawText = data.text
          console.log('📄 PDF decoded, extracted text length:', rawText.length)
        } else {
          // It's already raw text from citation tree
          console.log('📄 Using raw text from citation tree, length:', rawText.length)
        }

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

    const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' })

    // Check if this is a paper review request
    if (analysisType === 'paper_review' && requestType === 'comprehensive_analysis') {
      console.log('📋 Generating comprehensive paper review...')
      
      // Get the raw text content for analysis
      let paperText = ''
      if (pdfContent) {
        // Use the raw text from PDF content
        paperText = pdfContent.length > 10000 ? pdfContent.substring(0, 10000) + '...' : pdfContent
        console.log('📄 Paper review using text content, length:', paperText.length)
        console.log('📄 Paper text preview:', paperText.substring(0, 200) + '...')
      } else {
        console.log('⚠️ No PDF content available for paper review')
      }

      const reviewPrompt = `
You are an expert research paper analyst.  
Generate a **comprehensive PAPER REVIEW** for research scholars.

INPUT:  
- Title: "${finalTitle}"  
- Abstract: "${finalAbstract}"  
- Authors: ${authors?.join(', ') || 'Unknown'}  
- Year: ${year || 'Unknown'}  
- Citation Count: ${extractedCitationCount}  
- Key Topics: ${extractedTopics.join(', ')}  
${paperText ? `- Paper Content: "${paperText}"` : ''}

OUTPUT FORMAT (strict):  
PAPER REVIEW: "**Key Claims:** <span class="text-[#7AB627] font-medium">[main assertions/findings]</span> | **Topics:** <span class="text-[#7AB627] font-medium">[2-3 core areas]</span> | **Research Headstart:** <span class="text-[#7AB627] font-medium">[essential background knowledge]</span>"

RULES:  
- Keep to 1 sentence maximum for quick scanning.
- **Key Claims**: Main assertions/findings from the paper content (with green highlighting).
- **Topics**: 2-3 core research areas identified from the paper (with green highlighting).
- **Research Headstart**: Essential background knowledge needed before reading (with green highlighting).
- Use the paper content to provide specific, non-generic insights.
- Be specific and actionable.
- Avoid generic academic language.
- Return **only the PAPER REVIEW line** (no extra commentary).
`

      const result = await model.generateContent(reviewPrompt)
      const response = await result.response
      const fullResponse = response.text()

      // Parse the response to extract review
      const reviewMatch = fullResponse.match(/PAPER REVIEW:\s*(.*?)$/s)
      const review = reviewMatch ? reviewMatch[1].trim() : fullResponse

      console.log('✅ Paper review generated:', review.substring(0, 100) + '...')

      return Response.json({ 
        review,
        recommendation: review // For backward compatibility
      })
    }

    // Original recommendation logic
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

    console.log('✅ Recommendation generated:', recommendation.substring(0, 100) + '...')

    return Response.json({ 
      recommendation
    })
  } catch (error) {
    console.error('Error generating paper recommendation:', error)
    return Response.json({ error: 'Failed to generate recommendation' }, { status: 500 })
  }
}
