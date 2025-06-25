'use client'
export const dynamic = 'force-dynamic';

import { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import { CircularProgress } from "@/components/ui/circular-progress";

export default function AuthCallback() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const handleOAuth = async () => {
      try {
        const supabase = createClientComponentClient();

        const code = searchParams.get("code");
        const state = searchParams.get("state");
        const error = searchParams.get("error");
        const errorDescription = searchParams.get("error_description");

        console.log('🔄 OAuth callback received:', {
          hasCode: !!code,
          hasState: !!state,
          error,
          errorDescription,
          allParams: Object.fromEntries(searchParams.entries()),
        });

        // Handle OAuth errors
        if (error) {
          console.error("❌ OAuth error from provider:", error, errorDescription);
          router.push(`/login?error=${encodeURIComponent(errorDescription || error)}`);
          return;
        }

        // If we have a code, try to exchange it regardless of state
        // Some OAuth flows might not include state parameter
        if (code) {
          console.log('🔄 Exchanging code for session...');
          
          // Use the exchangeCodeForSession without passing the code parameter
          // as it should automatically detect it from the URL
          const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession();

          if (exchangeError) {
            console.error("❌ OAuth exchange error:", exchangeError.message);
            router.push(`/login?error=${encodeURIComponent(exchangeError.message)}`);
            return;
          }

          console.log('✅ OAuth exchange successful:', data);
          router.push("/");
          return;
        }

        // If no code and no error, check if user is already authenticated
        const { data: session } = await supabase.auth.getSession();
        if (session?.session?.user) {
          console.log('✅ User already authenticated, redirecting...');
          router.push("/");
          return;
        }

        // If we get here, something went wrong
        console.warn("⛔ No code, no error, and no existing session. Redirecting to login.");
        router.push("/login");

      } catch (err) {
        console.error("❌ Unexpected error in OAuth callback:", err);
        router.push(`/login?error=${encodeURIComponent('Authentication failed. Please try again.')}`);
      }
    };

    handleOAuth();
  }, [router, searchParams]);

  return (
    <div className="flex items-center justify-center min-h-screen p-8 bg-[#191919]">
      <div className="text-center">
        <CircularProgress size="default" />
        <p className="text-white/60 mt-4">Completing authentication...</p>
      </div>
    </div>
  );
}
