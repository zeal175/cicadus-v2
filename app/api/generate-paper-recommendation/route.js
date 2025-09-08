import { GoogleGenerativeAI } from '@google/generative-ai'

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)

export async function POST(request) {
  try {
    const { title, abstract, topics, focusAreas, citationCount, categories, paperContent } = await request.json()

    if (!title && !abstract && !paperContent) {
      return Response.json({ error: 'No paper content provided' }, { status: 400 })
    }

    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' })

    const prompt = `
You are an expert research paper analyst. Analyze the following paper content and explain WHY this paper is important by highlighting the key information actually discussed in the paper.

Paper Title: "${title}"
Abstract: "${abstract || 'No abstract available'}"
Key Topics: ${topics.join(', ')}
Citation Count: ${citationCount}
Citation Categories: ${Object.entries(categories).map(([cat, count]) => `${count} ${cat}`).join(', ')}

${paperContent ? `PAPER CONTENT (first 2000 characters): "${paperContent.substring(0, 2000)}..."` : ''}

Generate a concise "WHY THIS PAPER" explanation that:
- Skims through the actual paper content to identify key information discussed
- Highlights specific findings, methods, or insights mentioned in the paper
- Mentions concrete examples, data, or results if present in the content
- Uses HTML spans with class "text-[#7AB627] font-medium" to highlight key terms
- Is direct and to the point (1-2 sentences maximum)
- Focuses on what the paper actually discusses, not just citation patterns

Examples of good "why" explanations based on content:
- "This paper presents <span class="text-[#7AB627] font-medium">novel electrospinning techniques</span> for creating <span class="text-[#7AB627] font-medium">polymeric nanofibers</span> with applications in <span class="text-[#7AB627] font-medium">drug delivery</span> and <span class="text-[#7AB627] font-medium">tissue engineering</span>."
- "Essential for understanding <span class="text-[#7AB627] font-medium">cancer survivorship statistics</span> and <span class="text-[#7AB627] font-medium">treatment outcomes</span> based on comprehensive data analysis."

Format your response as:
WHY: [your explanation here]
`

    const result = await model.generateContent(prompt)
    const response = await result.response
    const fullResponse = response.text()

    // Parse the response to extract "why" explanation
    const whyMatch = fullResponse.match(/WHY:\s*(.*?)$/s)
    const recommendation = whyMatch ? whyMatch[1].trim() : fullResponse

    return Response.json({ 
      recommendation
    })
  } catch (error) {
    console.error('Error generating paper recommendation:', error)
    return Response.json({ error: 'Failed to generate recommendation' }, { status: 500 })
  }
}
