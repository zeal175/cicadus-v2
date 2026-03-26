import { NextResponse } from 'next/server';

// In-memory log storage (in production, use Redis or database)
let logSubscribers = new Set();
let recentLogs = [];

// Function to broadcast logs to all subscribers
function broadcastLog(log) {
  recentLogs.push(log);
  // Keep only last 100 logs
  if (recentLogs.length > 100) {
    recentLogs.shift();
  }
  
  // Broadcast to all subscribers
  logSubscribers.forEach(subscriber => {
    try {
      subscriber.write(`data: ${JSON.stringify(log)}\n\n`);
    } catch (error) {
      // Remove dead subscribers
      logSubscribers.delete(subscriber);
    }
  });
}

// Function to add a log (can be called from other parts of the system)
export function addLog(level, message, emoji = '📝', metadata = {}) {
  const log = {
    id: Date.now(),
    timestamp: new Date().toISOString(),
    level,
    message,
    emoji,
    metadata
  };
  
  broadcastLog(log);
  return log;
}

export async function GET() {
  const stream = new ReadableStream({
    start(controller) {
      const subscriber = {
        write: (chunk) => {
          try {
            controller.enqueue(new TextEncoder().encode(chunk));
          } catch (error) {
            console.error('Error writing to stream:', error);
          }
        }
      };
      
      // Add subscriber
      logSubscribers.add(subscriber);
      
      // Send initial connection message
      subscriber.write(`data: ${JSON.stringify({
        id: 'connection',
        timestamp: new Date().toISOString(),
        level: 'info',
        message: 'Connected to log stream',
        emoji: '🔌'
      })}\n\n`);
      
      // Send recent logs
      recentLogs.forEach(log => {
        subscriber.write(`data: ${JSON.stringify(log)}\n\n`);
      });
      
      // Handle client disconnect
      controller.signal?.addEventListener('abort', () => {
        logSubscribers.delete(subscriber);
      });
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Cache-Control'
    }
  });
}

// POST endpoint to add logs (for testing or from other parts of the system)
export async function POST(request) {
  try {
    const { level, message, emoji, metadata } = await request.json();
    
    if (!level || !message) {
      return NextResponse.json({ error: 'Level and message are required' }, { status: 400 });
    }
    
    const log = addLog(level, message, emoji, metadata);
    return NextResponse.json({ success: true, log });
    
  } catch (error) {
    const { handleApiError } = await import('@/lib/apiErrorHandler')
    return handleApiError(error, 'logs-stream')
  }
}
