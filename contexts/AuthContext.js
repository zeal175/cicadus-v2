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
    let authStateChangeTimeout = null

    // Check if we have a cached user in sessionStorage to avoid flicker
    const cachedUser = sessionStorage.getItem('cachedUser')
    if (cachedUser) {
      try {
        const parsedUser = JSON.parse(cachedUser)
        // Validate that the cached user has required fields
        if (parsedUser && parsedUser.id && parsedUser.email) {
          console.log('📦 Using cached user:', parsedUser.email);
          setUser(parsedUser)
          setLoading(false)
        } else {
          console.log('🧹 Invalid cached user data, clearing...');
          sessionStorage.removeItem('cachedUser')
        }
      } catch (e) {
        console.error('Error parsing cached user:', e)
        sessionStorage.removeItem('cachedUser')
      }
    }

    // Initial check for active session
    const init = async () => {
      try {
        console.log('🔄 Initializing auth session');
        
        // Check if we're coming from an OAuth callback
        const urlParams = new URLSearchParams(window.location.search);
        const isOAuthCallback = urlParams.has('code') || window.location.pathname.includes('/auth/callback');
        
        if (isOAuthCallback) {
          console.log('🔄 Detected OAuth callback, waiting for session...');
          // Wait a bit longer for OAuth callback to complete
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        
        // Add retry logic for session detection
        let session = null;
        let retries = 0;
        const maxRetries = isOAuthCallback ? 5 : 3; // More retries for OAuth callback
        
        while (retries < maxRetries) {
          try {
            const { data: { session: currentSession }, error: sessionError } = await supabase.auth.getSession()
            
            if (sessionError) {
              console.error('❌ Error getting session:', sessionError);
              // Don't throw immediately, try to continue
              if (sessionError.message?.includes('refresh_token_not_found') || 
                  sessionError.message?.includes('Invalid Refresh Token')) {
                console.log('🧹 Invalid token detected, clearing auth state');
                sessionStorage.removeItem('cachedUser');
                localStorage.removeItem('lastHandledUserId');
                chatService.clearCache();
                break;
              }
            }
            
            if (currentSession?.user) {
              session = currentSession;
              console.log('✅ Active session found for:', session.user.email);
              break;
            } else {
              retries++;
              if (retries < maxRetries) {
                const delay = isOAuthCallback ? 1000 : 500; // Longer delays for OAuth callback
                console.log(`⏳ No session found, retrying in ${delay}ms (attempt ${retries}/${maxRetries})`);
                await new Promise(resolve => setTimeout(resolve, delay));
              } else {
                console.log('ℹ️ No active session found after retries');
              }
            }
          } catch (error) {
            console.error('❌ Error in session detection loop:', error);
            retries++;
            if (retries < maxRetries) {
              const delay = isOAuthCallback ? 1000 : 500;
              console.log(`⏳ Error occurred, retrying in ${delay}ms (attempt ${retries}/${maxRetries})`);
              await new Promise(resolve => setTimeout(resolve, delay));
            } else {
              console.log('ℹ️ Max retries reached after errors');
              break;
            }
          }
        }
        
        if (!mounted) return;
        
        if (session?.user) {
          // Validate session before using it
          if (!session.user.id || !session.user.email) {
            console.log('❌ Invalid session data, clearing...');
            sessionStorage.removeItem('cachedUser');
            setUser(null);
            return;
          }
          
          // Cache the user in sessionStorage
          try {
            sessionStorage.setItem('cachedUser', JSON.stringify(session.user))
            console.log('📦 User cached in sessionStorage');
          } catch (storageError) {
            console.error('❌ Error caching user:', storageError);
          }
          
          setUser(session.user)
          
          // Clean up OAuth callback URL parameters
          if (isOAuthCallback) {
            console.log('🧹 Cleaning up OAuth callback URL');
            const cleanUrl = window.location.pathname;
            window.history.replaceState({}, document.title, cleanUrl);
          }
          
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
            }
          }
        } else {
          console.log('ℹ️ No active session found');
          sessionStorage.removeItem('cachedUser')
          setUser(null)
        }
        
        if (mounted) setLoading(false)
      } catch (error) {
        console.error('❌ Critical error initializing auth:', error);
        
        if (!mounted) return;
        
        // If it's an auth error related to invalid tokens, clear everything
        if (error.message?.includes('refresh_token_not_found') || 
            error.message?.includes('Invalid Refresh Token') ||
            error.status === 400) {
          console.log('🧹 Clearing invalid auth state')
          try {
            sessionStorage.removeItem('cachedUser')
            localStorage.removeItem('lastHandledUserId')
            chatService.clearCache()
            await supabase.auth.signOut()
          } catch (clearError) {
            console.error('Error clearing auth state:', clearError)
          }
        }
        
        setLoading(false)
        setUser(null)
      }
    }

    // Function to check if we need to refresh the session
    const checkSessionActivity = () => {
      const currentTime = Date.now()
      const rememberMe = localStorage.getItem('rememberMe') === 'true'
      const rememberMeTimestamp = localStorage.getItem('rememberMeTimestamp')
      
      // Adjust session check interval based on remember me setting
      const checkInterval = rememberMe ? 15 * 60 * 1000 : 5 * 60 * 1000 // 15 min vs 5 min
      
      if (currentTime - lastActivityTimestamp > checkInterval) {
        init()
        lastActivityTimestamp = currentTime
      }
      
      // If remember me is enabled, check if the session is still valid
      if (rememberMe && rememberMeTimestamp) {
        const timeSinceLogin = currentTime - parseInt(rememberMeTimestamp)
        const maxSessionDuration = 30 * 24 * 60 * 60 * 1000 // 30 days in milliseconds
        
        if (timeSinceLogin > maxSessionDuration) {
          console.log('🕐 Remember me session expired, clearing auth state')
          sessionStorage.removeItem('cachedUser')
          localStorage.removeItem('lastHandledUserId')
          localStorage.removeItem('rememberMe')
          localStorage.removeItem('rememberMeTimestamp')
          chatService.clearCache()
          setUser(null)
        }
      }
    }

    // Set up visibility change listener
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        lastActivityTimestamp = Date.now()
        checkSessionActivity()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    sessionCheckInterval = setInterval(checkSessionActivity, 15 * 60 * 1000)

    init()

    // Real-time listener for auth state changes
    const { data: subscription } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;
      
      // Clear any pending timeouts
      if (authStateChangeTimeout) {
        clearTimeout(authStateChangeTimeout)
      }
      
      // Debounce auth state changes to prevent race conditions
      authStateChangeTimeout = setTimeout(async () => {
        console.log('🔄 Auth state change:', event, session?.user?.email);
        
        // Handle auth errors - clear invalid state
        if (event === 'TOKEN_REFRESHED' && !session) {
          console.log('🚨 Token refresh failed, clearing auth state');
          sessionStorage.removeItem('cachedUser');
          localStorage.removeItem('lastHandledUserId');
          chatService.clearCache();
          setUser(null);
          setLoading(false);
          return;
        }
        
        // Handle account switching: clear old data when signing out
        if (event === 'SIGNED_OUT') {
          console.log('🚪 User signed out, clearing all cached data');
          sessionStorage.removeItem('cachedUser');
          localStorage.removeItem('lastHandledUserId');
          chatService.clearCache();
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
            chatService.clearCache();
          }
          
          try {
            sessionStorage.setItem('cachedUser', JSON.stringify(session.user));
            setUser(session.user);
            
            // Handle new user setup
            if (lastHandledUserId !== currentUserId) {
              console.log('🆕 Setting up new user:', currentEmail);
              await chatService.handleNewUser();
              localStorage.setItem('lastHandledUserId', currentUserId);
              console.log('✅ New user setup completed');
            }
          } catch (error) {
            console.error('❌ Error in auth state change:', error);
          }
        } else {
          sessionStorage.removeItem('cachedUser');
          setUser(null);
        }
        
        setLoading(false);
        lastActivityTimestamp = Date.now();
      }, 100); // Debounce for 100ms
    })

    return () => {
      mounted = false
      if (authStateChangeTimeout) {
        clearTimeout(authStateChangeTimeout)
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      clearInterval(sessionCheckInterval)
      subscription?.subscription.unsubscribe()
    }
  }, [supabase])

  const value = {
    signUp: (data) => supabase.auth.signUp(data),
    signIn: async (data) => {
      const { rememberMe, ...authData } = data;
      
      // Configure session duration based on remember me
      const sessionDuration = rememberMe ? 30 * 24 * 60 * 60 : 24 * 60 * 60; // 30 days or 1 day
      
      // Set session duration in Supabase client
      const result = await supabase.auth.signInWithPassword({
        ...authData,
        options: {
          ...authData.options,
          // Note: Supabase handles session duration through refresh tokens
          // The rememberMe flag is used for UI state and can be stored locally
        }
      });
      
      // Store remember me preference locally
      if (result.data?.session) {
        localStorage.setItem('rememberMe', rememberMe ? 'true' : 'false');
        localStorage.setItem('rememberMeTimestamp', Date.now().toString());
      }
      
      return result;
    },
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
        sessionStorage.clear();
        localStorage.clear();
        
        // Force clear Supabase client cache by creating a fresh instance
        const freshSupabase = createClientComponentClient();
        
        const redirectTo = getOAuthRedirectUrl();
        
        console.log('🧹 Cleared all caches and using redirect URL:', redirectTo);
      
        console.log('🔁 Starting Google OAuth with:', {
          redirectTo,
          flow: 'pkce',
          provider: 'google',
          currentUrl: typeof window !== 'undefined' ? window.location.href : 'server-side',
        });
        
        // Log the actual OAuth URL that will be generated
        console.log('🔗 OAuth URL will redirect to:', redirectTo);
        console.log('🌐 Current window location:', window.location.href);
      
        const result = await freshSupabase.auth.signInWithOAuth({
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
        
        if (result.error) {
          console.error('❌ OAuth initiation error:', result.error);
          throw result.error;
        }
        
        // Supabase returns data.url; the client must redirect to it for OAuth to proceed
        if (result.data?.url && typeof window !== 'undefined') {
          window.location.href = result.data.url;
          return result;
        }
        if (typeof window !== 'undefined' && !result.data?.url) {
          console.error('❌ OAuth succeeded but no redirect URL returned');
          throw new Error('Google sign-in could not start. Check redirect URL in Supabase (e.g. Site URL and Redirect URLs).');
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

