'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { chatService } from '@/lib/chatService' // adjust path as needed

const AuthContext = createContext()

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const supabase = createClientComponentClient()
  
  useEffect(() => {
    let mounted = true

    // Initial check for active session
    const init = async () => {
      const { data: { session }} = await supabase.auth.getSession()
      if (mounted) {
        setUser(session?.user || null)
        setLoading(false)
      }

      if (session?.user) {
        await chatService.handleNewUser()
      }
    }

    init()

    // Real-time listener for login/logout
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) {
        setUser(session?.user || null)
        setLoading(false)
      }
    })

    return () => {
      mounted = false
      subscription?.subscription.unsubscribe()
    }
  }, [supabase])

  const value = {
    signUp: (data) => supabase.auth.signUp(data),
    signIn: (data) => supabase.auth.signInWithPassword(data),
    signOut: () => supabase.auth.signOut(),
    signInWithGoogle: () => {
      const redirectTo = `${window.location.origin}/auth/callback`;
    
      console.log('🔁 Starting Google OAuth with:', {
        redirectTo,
        flow: 'pkce',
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
    {loading ? <div className="text-white p-8">🔐 Checking session...</div> : children}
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

