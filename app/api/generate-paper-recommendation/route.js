import { GoogleGenerativeAI } from '@google/generative-ai'

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)

export async function POST(request) {
  try {
    const { title, abstract, topics, focusAreas, citationCount, categories } = await request.json()

    if (!title && !abstract) {
      return Response.json({ error: 'No paper content provided' }, { status: 400 })
    }

    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' })

    const prompt = `
You are an expert research paper analyst. Analyze the following paper and generate a specific, actionable recommendation.

Paper Title: "${title}"
Abstract: "${abstract}"
Key Topics: ${topics.join(', ')}
Focus Areas: ${focusAreas.join(', ')}
Citation Count: ${citationCount}
Citation Categories: ${Object.entries(categories).map(([cat, count]) => `${count} ${cat}`).join(', ')}

Generate a PAPER RECOMMENDATION that:
- Is specific and actionable (not vague like "prediction in terms of deep learning")
- Mentions the actual methods, techniques, or applications used
- Follows this format: "This paper focuses on [specific application/method] using [specific technique]. So if you're particularly focused on [specific method] and [specific application] or interested in [specific topic], go for it."
- Uses HTML spans with class "text-[#7AB627] font-medium" to highlight key terms
- Is concise but informative (2-3 sentences maximum)
- Avoids generic terms like "prediction", "analysis", "learning" unless they're truly specific to the paper

Examples of good recommendations:
- "This paper focuses on <span class="text-[#7AB627] font-medium">audio source separation</span> using <span class="text-[#7AB627] font-medium">scene graphs</span> and visual-audio dynamics. So if you're particularly focused on <span class="text-[#7AB627] font-medium">scene graphs</span> and <span class="text-[#7AB627] font-medium">audio source separation</span> or interested in <span class="text-[#7AB627] font-medium">multimodal learning</span>, go for it."

Format your response as:
RECOMMENDATION: [your recommendation here]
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
