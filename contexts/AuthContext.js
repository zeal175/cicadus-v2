'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { chatService } from '@/lib/chatService' // adjust path as needed
import { CircularProgress } from "@/components/ui/circular-progress";
import { getOAuthRedirectUrl } from '@/lib/config';

const AuthContext = createContext()

/** Persisted user snapshot (id/email only — no tokens) for fast UI; survives dev reloads & tab restarts */
const USER_CACHE_KEY = 'cicadus_cached_user_v1'
const LEGACY_SESSION_CACHE_KEY = 'cachedUser'

function readCachedUserJson() {
  if (typeof window === 'undefined') return null
  try {
    let raw = localStorage.getItem(USER_CACHE_KEY)
    if (!raw) {
      raw = sessionStorage.getItem(LEGACY_SESSION_CACHE_KEY)
      if (raw) {
        localStorage.setItem(USER_CACHE_KEY, raw)
        sessionStorage.removeItem(LEGACY_SESSION_CACHE_KEY)
      }
    }
    return raw
  } catch {
    return null
  }
}

function writeCachedUser(user) {
  if (typeof window === 'undefined' || !user) return
  try {
    const s = JSON.stringify(user)
    localStorage.setItem(USER_CACHE_KEY, s)
    sessionStorage.setItem(LEGACY_SESSION_CACHE_KEY, s)
  } catch (e) {
    console.warn('Auth cache write failed:', e)
  }
}

function clearCachedUser() {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(USER_CACHE_KEY)
    sessionStorage.removeItem(LEGACY_SESSION_CACHE_KEY)
  } catch {
    /* ignore */
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const supabase = createClientComponentClient()

  useEffect(() => {
    let mounted = true
    let lastActivityTimestamp = Date.now()
    let sessionCheckInterval = null
    let authStateChangeTimeout = null

    // Check localStorage + legacy sessionStorage for a cached user snapshot (avoids flicker; survives dev reload)
    const cachedUser = readCachedUserJson()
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
          clearCachedUser()
        }
      } catch (e) {
        console.error('Error parsing cached user:', e)
        clearCachedUser()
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
                clearCachedUser();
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
            clearCachedUser();
            setUser(null);
            return;
          }

          // Cache user snapshot (localStorage + sessionStorage for legacy)
          try {
            writeCachedUser(session.user)
            console.log('📦 User cached (localStorage + session)');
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
          console.log('ℹ️ No active session from getSession after retries');
          const cachedRaw = readCachedUserJson()
          if (cachedRaw) {
            try {
              const { data: refreshData, error: refreshErr } =
                await supabase.auth.refreshSession()
              if (refreshErr) {
                const msg = refreshErr.message || ''
                if (
                  msg.includes('refresh_token_not_found') ||
                  msg.includes('Invalid Refresh Token') ||
                  msg.includes('JWT')
                ) {
                  console.log('🧹 Refresh token invalid, clearing auth cache')
                  clearCachedUser()
                  setUser(null)
                } else {
                  console.warn(
                    '⚠️ refreshSession error (non-fatal), keeping cached user:',
                    msg
                  )
                  try {
                    const parsed = JSON.parse(cachedRaw)
                    if (parsed?.id && parsed?.email) setUser(parsed)
                  } catch {
                    clearCachedUser()
                    setUser(null)
                  }
                }
              } else if (refreshData?.session?.user) {
                console.log('✅ Session restored via refreshSession')
                writeCachedUser(refreshData.session.user)
                setUser(refreshData.session.user)
              } else {
                clearCachedUser()
                setUser(null)
              }
            } catch (e) {
              console.warn('⚠️ refreshSession threw:', e?.message)
              try {
                const parsed = JSON.parse(cachedRaw)
                if (parsed?.id && parsed?.email) setUser(parsed)
              } catch {
                clearCachedUser()
                setUser(null)
              }
            }
          } else {
            clearCachedUser()
            setUser(null)
          }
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
            clearCachedUser()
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
    // Session duration is now controlled by Supabase (7-day JWT + refresh token rotation)
    const checkSessionActivity = () => {
      const currentTime = Date.now()
      const checkInterval = 5 * 60 * 1000 // 5 min - refresh check when tab becomes visible

      if (currentTime - lastActivityTimestamp > checkInterval) {
        init()
        lastActivityTimestamp = currentTime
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
          clearCachedUser();
          localStorage.removeItem('lastHandledUserId');
          chatService.clearCache();
          setUser(null);
          setLoading(false);
          return;
        }

        // Handle account switching: clear old data when signing out
        if (event === 'SIGNED_OUT') {
          console.log('🚪 User signed out, clearing all cached data');
          clearCachedUser();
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
            clearCachedUser();
            localStorage.removeItem('lastHandledUserId');
            chatService.clearCache();
          }

          try {
            writeCachedUser(session.user);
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
          // INITIAL_SESSION often fires with session=null before cookies hydrate to the client.
          // Clearing here caused "logged out every reload" — let init() + refreshSession reconcile.
          if (event === 'INITIAL_SESSION') {
            console.log(
              'ℹ️ INITIAL_SESSION without user yet; skipping cache clear (init reconciles)'
            );
            setLoading(false);
            lastActivityTimestamp = Date.now();
            return;
          }
          clearCachedUser();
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

        // Clear cached user snapshot + handled-user id
        clearCachedUser();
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
        const redirectTo = getOAuthRedirectUrl();

        // Keep existing storage/cookies intact so PKCE verifier survives callback exchange.
        console.log('🔐 Starting Google OAuth using existing auth client:', redirectTo);

        console.log('🔁 Starting Google OAuth with:', {
          redirectTo,
          flow: 'pkce',
          provider: 'google',
          currentUrl: typeof window !== 'undefined' ? window.location.href : 'server-side',
        });

        // Log the actual OAuth URL that will be generated
        console.log('🔗 OAuth URL will redirect to:', redirectTo);
        console.log('🌐 Current window location:', window.location.href);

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

        if (result.error) {
          console.error('❌ OAuth initiation error:', result.error);
          throw result.error;
        }

        // Supabase may return data.url; redirect explicitly for consistent behavior.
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

