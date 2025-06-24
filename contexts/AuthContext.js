'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { chatService } from '@/lib/chatService' // adjust path as needed
import { CircularProgress } from "@/components/ui/circular-progress";

const AuthContext = createContext()

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const supabase = createClientComponentClient()
  
  useEffect(() => {
    let mounted = true
    let lastActivityTimestamp = Date.now()
    let sessionCheckInterval = null

    // Check if we have a cached user in sessionStorage to avoid flicker
    const cachedUser = sessionStorage.getItem('cachedUser')
    if (cachedUser) {
      try {
        setUser(JSON.parse(cachedUser))
        setLoading(false)
      } catch (e) {
        console.error('Error parsing cached user:', e)
      }
    }

    // Initial check for active session
    const init = async () => {
      try {
        const { data: { session }} = await supabase.auth.getSession()
        
        if (mounted) {
          if (session?.user) {
            // Cache the user in sessionStorage
            sessionStorage.setItem('cachedUser', JSON.stringify(session.user))
            setUser(session.user)
            
            // Only call handleNewUser if this is a new session
            const lastHandledUserId = localStorage.getItem('lastHandledUserId')
            if (lastHandledUserId !== session.user.id) {
              await chatService.handleNewUser()
              localStorage.setItem('lastHandledUserId', session.user.id)
            }
          } else {
            sessionStorage.removeItem('cachedUser')
            setUser(null)
          }
          setLoading(false)
        }
      } catch (error) {
        console.error('Error initializing auth:', error)
        if (mounted) setLoading(false)
      }
    }

    // Function to check if we need to refresh the session
    const checkSessionActivity = () => {
      const currentTime = Date.now()
      // Only refresh if more than 5 minutes have passed since last activity
      if (currentTime - lastActivityTimestamp > 5 * 60 * 1000) {
        init()
        lastActivityTimestamp = currentTime
      }
    }

    // Set up visibility change listener to optimize tab switching
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        // Update timestamp and check session when tab becomes visible
        lastActivityTimestamp = Date.now()
        checkSessionActivity()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    
    // Set up interval to periodically check session (every 15 minutes)
    sessionCheckInterval = setInterval(checkSessionActivity, 15 * 60 * 1000)

    init()

    // Real-time listener for login/logout
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) {
        if (session?.user) {
          sessionStorage.setItem('cachedUser', JSON.stringify(session.user))
          setUser(session.user)
        } else {
          sessionStorage.removeItem('cachedUser')
          setUser(null)
        }
        setLoading(false)
        lastActivityTimestamp = Date.now()
      }
    })

    return () => {
      mounted = false
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      clearInterval(sessionCheckInterval)
      subscription?.subscription.unsubscribe()
    }
  }, [supabase])

  const value = {
    signUp: (data) => supabase.auth.signUp(data),
    signIn: (data) => supabase.auth.signInWithPassword(data),
    signOut: () => supabase.auth.signOut(),
    signInWithGoogle: () => {
      // Get the proper base URL for the current environment
      const getBaseUrl = () => {
        if (typeof window !== 'undefined') {
          // Client-side: use window.location.origin
          return window.location.origin;
        }
        
        // Server-side: try to get from environment variable
        if (process.env.NEXT_PUBLIC_SITE_URL) {
          return process.env.NEXT_PUBLIC_SITE_URL;
        }
        
        // Last resort fallback for development only
        if (process.env.NODE_ENV === 'development') {
          return 'http://localhost:3000';
        }
        
        // In production, this should never happen if NEXT_PUBLIC_SITE_URL is set
        throw new Error('NEXT_PUBLIC_SITE_URL must be set in production environment');
      };

      const redirectTo = `${getBaseUrl()}/auth/callback`;
    
      console.log('🔁 Starting Google OAuth with:', {
        redirectTo,
        flow: 'pkce',
        baseUrl: getBaseUrl(),
      });
    
      return supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          flow: 'pkce',
        },
      });
    },    
    user,
    loading,
    supabase,
  }

  return (
    <AuthContext.Provider value={value}>
      {loading ? (
    <div className="flex items-center justify-center min-h-screen p-8">
          <CircularProgress size="default" />
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

