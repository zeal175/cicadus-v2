'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { chatService } from '@/lib/chatService' // adjust path as needed
import { CircularProgress } from "@/components/ui/circular-progress";
import { getOAuthRedirectUrl } from '@/lib/config';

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
        console.log('🔄 Initializing auth session');
        const { data: { session }, error: sessionError } = await supabase.auth.getSession()
        
        if (sessionError) {
          console.error('❌ Error getting session:', sessionError);
          throw sessionError;
        }
        
        if (mounted) {
          if (session?.user) {
            console.log('✅ Active session found for:', session.user.email);
            // Cache the user in sessionStorage
            try {
              sessionStorage.setItem('cachedUser', JSON.stringify(session.user))
              console.log('📦 User cached in sessionStorage');
            } catch (storageError) {
              console.error('❌ Error caching user:', storageError);
              // Continue even if storage fails
            }
            
            setUser(session.user)
            
            // Only call handleNewUser if this is a new session
            const lastHandledUserId = localStorage.getItem('lastHandledUserId')
            if (lastHandledUserId !== session.user.id) {
              console.log('🆕 New user detected, initializing...');
              try {
                await chatService.handleNewUser()
                localStorage.setItem('lastHandledUserId', session.user.id)
                console.log('✅ New user initialization complete');
              } catch (newUserError) {
                console.error('❌ Error handling new user:', newUserError);
                // Continue even if new user setup fails
              }
            }
          } else {
            console.log('ℹ️ No active session found');
            sessionStorage.removeItem('cachedUser')
            setUser(null)
          }
          setLoading(false)
        }
      } catch (error) {
        console.error('❌ Critical error initializing auth:', error);
        console.error('Stack trace:', error.stack);
        if (mounted) {
          setLoading(false)
          setUser(null)
        }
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
    const { data: subscription } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (mounted) {
        console.log('🔄 Auth state change:', event, session?.user?.email);
        
        // Handle account switching: clear old data when signing out
        if (event === 'SIGNED_OUT') {
          console.log('🚪 User signed out, clearing all cached data');
          sessionStorage.removeItem('cachedUser');
          localStorage.removeItem('lastHandledUserId');
          setUser(null);
          setLoading(false);
          lastActivityTimestamp = Date.now();
          return;
        }
        
        // Handle new sign in
        if (session?.user) {
          const currentUserId = session.user.id;
          const currentEmail = session.user.email;
          const lastHandledUserId = localStorage.getItem('lastHandledUserId');
          
          // Check if this is a different user (account switch)
          if (lastHandledUserId && lastHandledUserId !== currentUserId) {
            console.log('🔄 Account switch detected:', {
              previousUser: lastHandledUserId,
              newUser: currentUserId,
              newEmail: currentEmail
            });
            
            // Clear all cached data for clean slate
            sessionStorage.removeItem('cachedUser');
            localStorage.removeItem('lastHandledUserId');
            
            // Clear chat service cache
            try {
              chatService.clearCache();
              console.log('🧹 Cleared chat service cache for account switch');
            } catch (error) {
              console.error('Error clearing chat cache:', error);
            }
          }
          
          sessionStorage.setItem('cachedUser', JSON.stringify(session.user));
          setUser(session.user);
          
          // Handle new user setup
          if (lastHandledUserId !== currentUserId) {
            try {
              console.log('🆕 Setting up new user:', currentEmail);
              await chatService.handleNewUser();
              localStorage.setItem('lastHandledUserId', currentUserId);
              console.log('✅ New user setup completed');
            } catch (error) {
              console.error('❌ Error handling new user:', error);
              // Don't fail the auth process for this
            }
          }
        } else {
          sessionStorage.removeItem('cachedUser');
          setUser(null);
        }
        setLoading(false);
        lastActivityTimestamp = Date.now();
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
    signOut: async () => {
      try {
        console.log('🚪 Signing out user...');
        
        // Clear all local storage and session storage
        sessionStorage.removeItem('cachedUser');
        localStorage.removeItem('lastHandledUserId');
        
        // Clear chat service cache
        chatService.clearCache();
        
        // Sign out from Supabase
        const { error } = await supabase.auth.signOut();
        
        if (error) {
          console.error('❌ Error during sign out:', error);
          throw error;
        }
        
        console.log('✅ Sign out completed');
        return { error: null };
      } catch (error) {
        console.error('❌ Sign out failed:', error);
        return { error };
      }
    },
    signInWithGoogle: async () => {
      try {
        // Clear any cached auth data before starting OAuth to ensure clean state
        sessionStorage.removeItem('cachedUser');
        
        const redirectTo = getOAuthRedirectUrl();
      
        console.log('🔁 Starting Google OAuth with:', {
          redirectTo,
          flow: 'pkce',
          provider: 'google',
          currentUrl: typeof window !== 'undefined' ? window.location.href : 'server-side',
        });
      
        const result = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo,
            queryParams: {
              access_type: 'offline',
              prompt: 'select_account consent', // Force account selection every time
              include_granted_scopes: 'true',
            },
          },
        });
        
        console.log('🔗 OAuth result:', result);
        
        // Check if there's an error in the result
        if (result.error) {
          console.error('❌ OAuth initiation error:', result.error);
          throw result.error;
        }
        
        return result;
      } catch (error) {
        console.error('❌ OAuth error in signInWithGoogle:', error);
        throw error;
      }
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

