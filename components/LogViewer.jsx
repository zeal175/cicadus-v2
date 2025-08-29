'use client';

import { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';

export default function LogViewer() {
  const [logs, setLogs] = useState([]);
  const [isConnected, setIsConnected] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const scrollAreaRef = useRef(null);
  const eventSourceRef = useRef(null);

  useEffect(() => {
    // Start real-time log streaming
    startLogStream();
    
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, []);

  const startLogStream = () => {
    try {
      const eventSource = new EventSource('/api/logs/stream');
      eventSourceRef.current = eventSource;
      
      eventSource.onopen = () => {
        setIsConnected(true);
        setIsStreaming(true);
        console.log('🔌 Connected to log stream');
      };
      
      eventSource.onmessage = (event) => {
        try {
          const log = JSON.parse(event.data);
          
          // Skip connection messages
          if (log.id === 'connection') {
            return;
          }
          
          setLogs(prev => {
            const newLogs = [...prev, {
              ...log,
              timestamp: new Date(log.timestamp)
            }];
            
            // Keep only last 200 logs
            if (newLogs.length > 200) {
              return newLogs.slice(-200);
            }
            return newLogs;
          });
          
          // Auto-scroll to bottom if enabled
          if (autoScroll && scrollAreaRef.current) {
            setTimeout(() => {
              scrollAreaRef.current?.scrollTo({
                top: scrollAreaRef.current.scrollHeight,
                behavior: 'smooth'
              });
            }, 100);
          }
        } catch (error) {
          console.error('Error parsing log:', error);
        }
      };
      
      eventSource.onerror = (error) => {
        console.error('EventSource error:', error);
        setIsConnected(false);
        setIsStreaming(false);
        
        // Try to reconnect after 5 seconds
        setTimeout(() => {
          if (!isStreaming) {
            startLogStream();
          }
        }, 5000);
      };
      
    } catch (error) {
      console.error('Failed to start log stream:', error);
      setIsConnected(false);
      setIsStreaming(false);
    }
  };

  const clearLogs = () => {
    setLogs([]);
  };

  const addTestLog = async () => {
    try {
      const response = await fetch('/api/logs/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          level: 'info',
          message: `🧪 Test log added at ${new Date().toLocaleTimeString()}`,
          emoji: '🧪',
          metadata: { source: 'manual' }
        })
      });
      
      if (!response.ok) {
        console.error('Failed to add test log');
      }
    } catch (error) {
      console.error('Error adding test log:', error);
    }
  };

  const getLevelColor = (level) => {
    switch (level) {
      case 'error': return 'destructive';
      case 'warn': return 'secondary';
      case 'success': return 'default';
      default: return 'default';
    }
  };

  const getLevelIcon = (level) => {
    switch (level) {
      case 'error': return '❌';
      case 'warn': return '⚠️';
      case 'success': return '✅';
      default: return '📝';
    }
  };

  return (
    <Card className="w-full max-w-6xl mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>📋 Real-time Citation Processing Logs</span>
          <div className="flex items-center gap-4">
            <div className="flex items-center space-x-2">
              <Switch
                id="auto-scroll"
                checked={autoScroll}
                onCheckedChange={setAutoScroll}
              />
              <Label htmlFor="auto-scroll">Auto-scroll</Label>
            </div>
            <Badge variant={isConnected ? 'default' : 'secondary'}>
              {isConnected ? '🟢 Streaming' : '🔴 Disconnected'}
            </Badge>
            <Button variant="outline" size="sm" onClick={clearLogs}>
              🗑️ Clear
            </Button>
            <Button variant="outline" size="sm" onClick={addTestLog}>
              🧪 Add Test Log
            </Button>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ScrollArea ref={scrollAreaRef} className="h-96 w-full">
          <div className="space-y-2">
            {logs.map((log) => (
              <div
                key={log.id}
                className={`flex items-start gap-3 p-2 rounded-md border ${
                  log.level === 'error' ? 'bg-red-50 border-red-200' :
                  log.level === 'warn' ? 'bg-yellow-50 border-yellow-200' :
                  log.level === 'success' ? 'bg-green-50 border-green-200' :
                  'bg-gray-50 border-gray-200'
                }`}
              >
                <span className="text-lg">{log.emoji || getLevelIcon(log.level)}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <Badge variant={getLevelColor(log.level)} size="sm">
                      {log.level.toUpperCase()}
                    </Badge>
                    <span className="text-xs text-gray-500">
                      {log.timestamp.toLocaleTimeString()}
                    </span>
                    {log.metadata?.source && (
                      <Badge variant="outline" size="sm">
                        {log.metadata.source}
                      </Badge>
                    )}
                  </div>
                  <p className="text-sm font-mono break-words">{log.message}</p>
                </div>
              </div>
            ))}
            {logs.length === 0 && (
              <div className="text-center text-gray-500 py-8">
                <div className="animate-pulse">
                  <p>Waiting for logs...</p>
                  <p className="text-xs mt-2">Start a citation tree generation to see real-time logs here</p>
                </div>
              </div>
            )}
          </div>
        </ScrollArea>
        
        <div className="mt-4 text-sm text-gray-600">
          <p><strong>Status:</strong> {logs.length} logs received | {isConnected ? 'Connected to log stream' : 'Disconnected'}</p>
          <p className="mt-2"><strong>How it works:</strong></p>
          <ul className="list-disc list-inside mt-2 space-y-1">
            <li>Logs are streamed in real-time using Server-Sent Events</li>
            <li>Citation processing logs will appear here automatically</li>
            <li>Use the test button to verify the connection</li>
            <li>Logs are stored in memory (last 200 logs)</li>
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}
