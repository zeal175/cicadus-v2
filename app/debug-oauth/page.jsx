'use client'

import { useState, useEffect } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { debugOAuthConfig } from '@/lib/config'

export default function DebugOAuth() {
  const [logs, setLogs] = useState([])
  const [config, setConfig] = useState(null)
  const { signInWithGoogle, user } = useAuth()

  const addLog = (message, type = 'info') => {
    const timestamp = new Date().toLocaleTimeString()
    setLogs(prev => [...prev, { timestamp, message, type }])
  }

  const fetchConfig = async () => {
    try {
      const response = await fetch('/api/debug/supabase-config')
      const data = await response.json()
      setConfig(data)
      addLog('Configuration fetched successfully', 'success')
    } catch (error) {
      addLog(`Failed to fetch config: ${error.message}`, 'error')
    }
  }

  const handleDebugConfig = () => {
    addLog('Running OAuth configuration debug...')
    debugOAuthConfig()
    addLog('Check browser console for detailed configuration info')
    fetchConfig()
  }

  const handleTestOAuth = async () => {
    try {
      addLog('Testing Google OAuth flow...', 'info')
      addLog('This will redirect to Google OAuth. Watch the URL for redirect issues.', 'info')
      const result = await signInWithGoogle()
      addLog(`OAuth result: ${JSON.stringify(result)}`, 'success')
    } catch (error) {
      addLog(`OAuth error: ${error.message}`, 'error')
    }
  }

  const clearLogs = () => {
    setLogs([])
  }

  useEffect(() => {
    fetchConfig()
  }, [])

  return (
    <div className="min-h-screen bg-[#191919] p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <Card className="bg-[#2a2a2a] border-[#404040]">
          <CardHeader>
            <CardTitle className="text-white">OAuth Debug Panel</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="text-white">
              <p><strong>Current User:</strong> {user ? user.email : 'Not authenticated'}</p>
              <p><strong>Environment:</strong> {process.env.NODE_ENV}</p>
            </div>
            
            <div className="flex gap-4">
              <Button onClick={handleDebugConfig} variant="outline">
                Debug Config
              </Button>
              <Button onClick={handleTestOAuth} className="bg-[#7AB627]">
                Test OAuth
              </Button>
              <Button onClick={clearLogs} variant="destructive">
                Clear Logs
              </Button>
            </div>
          </CardContent>
        </Card>

        {config && (
          <Card className="bg-[#2a2a2a] border-[#404040]">
            <CardHeader>
              <CardTitle className="text-white">Current Configuration</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="bg-black p-4 rounded-lg">
                <pre className="text-green-400 text-sm overflow-x-auto">
                  {JSON.stringify(config, null, 2)}
                </pre>
              </div>
            </CardContent>
          </Card>
        )}

        <Card className="bg-[#2a2a2a] border-[#404040]">
          <CardHeader>
            <CardTitle className="text-white">Debug Logs</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="bg-black p-4 rounded-lg max-h-96 overflow-y-auto">
              {logs.length === 0 ? (
                <p className="text-gray-400">No logs yet...</p>
              ) : (
                logs.map((log, index) => (
                  <div key={index} className={`mb-2 ${
                    log.type === 'error' ? 'text-red-400' : 
                    log.type === 'success' ? 'text-green-400' : 
                    'text-gray-300'
                  }`}>
                    <span className="text-gray-500">[{log.timestamp}]</span> {log.message}
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-[#2a2a2a] border-[#404040]">
          <CardHeader>
            <CardTitle className="text-white">Quick Fixes</CardTitle>
          </CardHeader>
          <CardContent className="text-white space-y-2">
            <div>
              <h4 className="font-semibold">Common Issues:</h4>
              <ul className="list-disc list-inside space-y-1 text-sm text-gray-300">
                <li>Check if NEXT_PUBLIC_SUPABASE_URL is set</li>
                <li>Check if NEXT_PUBLIC_SUPABASE_ANON_KEY is set</li>
                <li>Verify Google OAuth is configured in Supabase dashboard</li>
                <li>Ensure redirect URL matches in Google Console and Supabase</li>
                <li>Check if localhost is using http:// (not https://)</li>
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
} 