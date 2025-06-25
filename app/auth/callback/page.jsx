'use client'
export const dynamic = 'force-dynamic';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import { CircularProgress } from "@/components/ui/circular-progress";

export default function AuthCallback() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState('processing');
  const [error, setError] = useState(null);

  useEffect(() => {
    const handleOAuth = async () => {
      try {
        const supabase = createClientComponentClient();

        const code = searchParams.get("code");
        const state = searchParams.get("state");
        const errorParam = searchParams.get("error");
        const errorDescription = searchParams.get("error_description");

        console.log('🔄 OAuth callback received:', {
          hasCode: !!code,
          hasState: !!state,
          error: errorParam,
          errorDescription,
          allParams: Object.fromEntries(searchParams.entries()),
        });

        // Handle OAuth errors from the provider
        if (errorParam) {
          console.error("❌ OAuth error from provider:", errorParam, errorDescription);
          setError(errorDescription || errorParam);
          setStatus('error');
          setTimeout(() => {
            router.push(`/login?error=${encodeURIComponent(errorDescription || errorParam)}`);
          }, 3000);
          return;
        }

        // If we have a code, try to exchange it for a session
        if (code) {
          console.log('🔄 Exchanging code for session...');
          setStatus('exchanging');
          
          // Exchange the code for a session
          const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

          if (exchangeError) {
            console.error("❌ OAuth exchange error:", exchangeError.message);
            setError(exchangeError.message);
            setStatus('error');
            setTimeout(() => {
              router.push(`/login?error=${encodeURIComponent(exchangeError.message)}`);
            }, 3000);
            return;
          }

          console.log('✅ OAuth exchange successful:', data);
          setStatus('success');
          
          // Small delay to show success state, then redirect
          setTimeout(() => {
            router.push("/");
          }, 1500);
          return;
        }

        // If no code and no error, check if user is already authenticated
        const { data: session, error: sessionError } = await supabase.auth.getSession();
        
        if (sessionError) {
          console.error("❌ Session check error:", sessionError);
          setError('Failed to verify authentication status');
          setStatus('error');
          setTimeout(() => {
            router.push("/login");
          }, 3000);
          return;
        }

        if (session?.session?.user) {
          console.log('✅ User already authenticated, redirecting...');
          setStatus('success');
          setTimeout(() => {
            router.push("/");
          }, 1000);
          return;
        }

        // If we get here, something went wrong
        console.warn("⛔ No code, no error, and no existing session. Redirecting to login.");
        setError('Authentication incomplete');
        setStatus('error');
        setTimeout(() => {
          router.push("/login");
        }, 3000);

      } catch (err) {
        console.error("❌ Unexpected error in OAuth callback:", err);
        setError('Authentication failed. Please try again.');
        setStatus('error');
        setTimeout(() => {
          router.push(`/login?error=${encodeURIComponent('Authentication failed. Please try again.')}`);
        }, 3000);
      }
    };

    handleOAuth();
  }, [router, searchParams]);

  const getStatusMessage = () => {
    switch (status) {
      case 'processing':
        return 'Processing authentication...'
      case 'exchanging':
        return 'Completing sign in...'
      case 'success':
        return 'Authentication successful! Redirecting...'
      case 'error':
        return error || 'Authentication failed'
      default:
        return 'Completing authentication...'
    }
  };

  const getStatusColor = () => {
    switch (status) {
      case 'success':
        return 'text-green-400'
      case 'error':
        return 'text-red-400'
      default:
        return 'text-white/60'
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen p-8 bg-[#191919]">
      <div className="text-center max-w-md">
        {status !== 'error' && <CircularProgress size="default" />}
        {status === 'error' && (
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-500/20 flex items-center justify-center">
            <svg className="w-8 h-8 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
        )}
        {status === 'success' && (
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-green-500/20 flex items-center justify-center">
            <svg className="w-8 h-8 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
        )}
        <p className={`mt-4 ${getStatusColor()}`}>{getStatusMessage()}</p>
        {status === 'error' && (
          <p className="text-white/40 text-sm mt-2">Redirecting to login page...</p>
        )}
      </div>
    </div>
  );
}
