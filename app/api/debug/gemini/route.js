import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

export async function GET() {
  try {
    // Check if API key exists
    const apiKey = process.env.GEMINI_API_KEY;
    
    if (!apiKey) {
      return NextResponse.json({
        status: 'error',
        error: 'GEMINI_API_KEY not found in environment variables',
        environment: process.env.NODE_ENV,
        timestamp: new Date().toISOString()
      }, { status: 500 });
    }

    // Check API key format
    if (!apiKey.startsWith('AIza')) {
      return NextResponse.json({
        status: 'error',
        error: 'GEMINI_API_KEY appears to have invalid format (should start with AIza)',
        keyPrefix: apiKey.substring(0, 4),
        environment: process.env.NODE_ENV,
        timestamp: new Date().toISOString()
      }, { status: 500 });
    }

    // Test API connection
    const genAI = new GoogleGenerativeAI(apiKey);
    
    // Try multiple models to see which one works
    const modelsToTest = [
      "gemini-1.5-flash",
      "gemini-1.5-pro",
      "gemini-2.0-flash-lite"
    ];
    
    let workingModel = null;
    let lastError = null;
    
    for (const modelName of modelsToTest) {
      try {
        const model = genAI.getGenerativeModel({ 
          model: modelName,
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.2,
          }
        });

        // Simple test prompt
        const testPrompt = 'Return this JSON: {"status": "success", "message": "API working"}';
        
        const result = await model.generateContent(testPrompt);
        const response = await result.response;
        const text = response.text();
        
        workingModel = { modelName, response: text };
        break;
      } catch (error) {
        lastError = error;
        console.log(`Model ${modelName} failed:`, error.message);
      }
    }
    
    if (!workingModel) {
      throw lastError;
    }
    
    const text = workingModel.response;

    // Try to parse response
    let parsedResponse;
    try {
      parsedResponse = JSON.parse(text);
    } catch (parseError) {
      return NextResponse.json({
        status: 'warning',
        message: 'API responded but JSON parsing failed',
        rawResponse: text,
        parseError: parseError.message,
        environment: process.env.NODE_ENV,
        timestamp: new Date().toISOString()
      });
    }

    return NextResponse.json({
      status: 'success',
      message: 'Gemini API is working correctly',
      response: parsedResponse,
      workingModel: workingModel.modelName,
      environment: process.env.NODE_ENV,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('Gemini debug error:', error);
    
    // Detailed error analysis
    let errorDetails = {
      status: 'error',
      message: error.message,
      environment: process.env.NODE_ENV,
      timestamp: new Date().toISOString()
    };

    // Specific error patterns
    if (error.message.includes('API_KEY_INVALID')) {
      errorDetails.issue = 'Invalid API key';
      errorDetails.solution = 'Check your GEMINI_API_KEY in Vercel environment variables';
    } else if (error.message.includes('429') || error.message.includes('quota')) {
      errorDetails.issue = 'Rate limit or quota exceeded';
      errorDetails.solution = 'Wait for quota reset or upgrade your Gemini plan';
    } else if (error.message.includes('fetch')) {
      errorDetails.issue = 'Network connectivity issue';
      errorDetails.solution = 'Check if Gemini API is accessible from your deployment region';
    } else if (error.message.includes('ENOTFOUND') || error.message.includes('ECONNRESET')) {
      errorDetails.issue = 'DNS or connection issue';
      errorDetails.solution = 'Verify network connectivity to generativelanguage.googleapis.com';
    }

    return NextResponse.json(errorDetails, { status: 500 });
  }
} 