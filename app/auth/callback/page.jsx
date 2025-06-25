'use client'
export const dynamic = 'force-dynamic';

import { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';

export default function AuthCallback() {
  const router = useRouter();
  const searchParams = useSearchParams();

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
          currentUrl: typeof window !== 'undefined' ? window.location.href : 'unknown',
        });

        // Handle OAuth errors from the provider
        if (errorParam) {
          console.error("❌ OAuth error from provider:", errorParam, errorDescription);
          setTimeout(() => {
            router.push(`/login?error=${encodeURIComponent(errorDescription || errorParam)}`);
          }, 3000);
          return;
        }

        // If we have a code, try to exchange it for a session
        if (code) {
          console.log('🔄 Exchanging code for session...');
          
          try {
            // Exchange the code for a session - let Supabase auto-detect from URL
            const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession();

            // Always check for a valid session regardless of error
            const { data: sessionCheck } = await supabase.auth.getSession();
            
            if (sessionCheck?.session?.user) {
              console.log('✅ User authenticated successfully');
              router.push("/");
              return;
            }

            // Only show error if we truly don't have a session
            if (exchangeError) {
              console.error("❌ OAuth exchange failed and no session:", exchangeError.message);
              setTimeout(() => {
                router.push(`/login?error=${encodeURIComponent(exchangeError.message)}`);
              }, 3000);
              return;
            }

          } catch (exchangeErr) {
            console.error("❌ Exchange process failed:", exchangeErr);
            
            // Still check if we somehow got a session
            const { data: sessionCheck } = await supabase.auth.getSession();
            if (sessionCheck?.session?.user) {
              console.log('✅ User authenticated despite exchange error');
              router.push("/");
              return;
            }
            
            setTimeout(() => {
              router.push("/login");
            }, 3000);
            return;
          }
        }

        // If no code and no error, check if user is already authenticated
        const { data: session, error: sessionError } = await supabase.auth.getSession();
        
        if (sessionError) {
          console.error("❌ Session check error:", sessionError);
          setTimeout(() => {
            router.push("/login");
          }, 3000);
          return;
        }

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
        
        // Final check - maybe user is authenticated despite the error
        try {
          const supabase = createClientComponentClient();
          const { data: sessionCheck } = await supabase.auth.getSession();
          if (sessionCheck?.session?.user) {
            console.log('✅ User authenticated despite callback error');
            router.push("/");
            return;
          }
        } catch (finalErr) {
          console.error("❌ Final session check failed:", finalErr);
        }
        
        setTimeout(() => {
          router.push("/login");
        }, 3000);
      }
    };

    handleOAuth();
  }, [router, searchParams]);

  return (
    <div className="flex items-center justify-center min-h-screen bg-[#191919]">
      <div className="relative">
        {/* Gradient circular loader */}
        <div className="w-16 h-16 rounded-full border-4 border-transparent bg-gradient-to-r from-[#F0FFCE] via-[#B7FF77] to-[#67FFAA] animate-spin">
          <div className="w-full h-full rounded-full bg-[#191919] scale-75 origin-center"></div>
        </div>
        
        {/* Inner spinning gradient ring */}
        <div className="absolute inset-0 w-16 h-16 rounded-full border-4 border-transparent animate-spin" 
             style={{
               background: 'conic-gradient(from 0deg, #F0FFCE, #B7FF77, #67FFAA, transparent)',
               mask: 'radial-gradient(circle, transparent 50%, black 50%)',
               WebkitMask: 'radial-gradient(circle, transparent 50%, black 50%)'
             }}>
        </div>
      </div>
    </div>
  );
}
