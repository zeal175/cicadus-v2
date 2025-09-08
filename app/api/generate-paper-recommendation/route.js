import { GoogleGenerativeAI } from '@google/generative-ai'

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)

export async function POST(request) {
  try {
    const { title, abstract, topics, focusAreas, citationCount, categories, paperContent } = await request.json()

    // Debug logging to see what we're receiving
    console.log('🔍 DEBUG: Paper recommendation request received:', {
      hasTitle: !!title,
      hasAbstract: !!abstract,
      hasPaperContent: !!paperContent,
      paperContentLength: paperContent ? paperContent.length : 0,
      paperContentPreview: paperContent ? paperContent.substring(0, 200) + '...' : 'No content',
      topics: topics?.length || 0,
      categories: Object.keys(categories || {}).length
    })

    if (!title && !abstract && !paperContent) {
      return Response.json({ error: 'No paper content provided' }, { status: 400 })
    }

    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' })

    const prompt = `
You are an expert research paper analyst. Analyze the following paper and explain WHY this paper is important by highlighting key insights and information.

Paper Title: "${title}"
Abstract: "${abstract || 'No abstract available'}"
Key Topics: ${topics?.join(', ') || 'No topics available'}
Citation Count: ${citationCount || 0}
Citation Categories: ${Object.entries(categories || {}).map(([cat, count]) => `${count} ${cat}`).join(', ')}

${paperContent ? `PAPER CONTENT (first 3000 characters): "${paperContent.substring(0, 3000)}..."` : 'No paper content available - analyzing based on title, abstract, and topics only.'}

Generate a concise "WHY THIS PAPER" explanation that:
${paperContent ? 
  `- Skims through the actual paper content to identify key information discussed
- Highlights specific findings, methods, or insights mentioned in the paper
- Mentions concrete examples, data, or results if present in the content` :
  `- Analyzes the title, abstract, and topics to infer the paper's significance
- Explains why this research area is important based on the available information`}
- Uses HTML spans with class "text-[#7AB627] font-medium" to highlight key terms
- Is direct and to the point (1-2 sentences maximum)
- Focuses on what makes this paper valuable and worth reading

Examples of good "why" explanations:
- "This paper presents <span class="text-[#7AB627] font-medium">novel electrospinning techniques</span> for creating <span class="text-[#7AB627] font-medium">polymeric nanofibers</span> with applications in <span class="text-[#7AB627] font-medium">drug delivery</span> and <span class="text-[#7AB627] font-medium">tissue engineering</span>."
- "Essential for understanding <span class="text-[#7AB627] font-medium">competition law</span> and <span class="text-[#7AB627] font-medium">intellectual property</span> interactions in <span class="text-[#7AB627] font-medium">telecommunications</span> and <span class="text-[#7AB627] font-medium">patent regulation</span>."

Format your response as:
WHY: [your explanation here]
`

    const result = await model.generateContent(prompt)
    const response = await result.response
    const fullResponse = response.text()

    console.log('🔍 DEBUG: Gemini response received:', {
      responseLength: fullResponse.length,
      responsePreview: fullResponse.substring(0, 200) + '...'
    })

    // Parse the response to extract "why" explanation
    const whyMatch = fullResponse.match(/WHY:\s*(.*?)$/s)
    const recommendation = whyMatch ? whyMatch[1].trim() : fullResponse

    console.log('🔍 DEBUG: Final recommendation:', {
      hasRecommendation: !!recommendation,
      recommendationLength: recommendation.length,
      recommendationPreview: recommendation.substring(0, 100) + '...'
    })

    return Response.json({ 
      recommendation
    })
  } catch (error) {
    console.error('Error generating paper recommendation:', error)
    return Response.json({ error: 'Failed to generate recommendation' }, { status: 500 })
  }
}
