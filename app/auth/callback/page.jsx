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
      const supabase = createClientComponentClient();

      const code = searchParams.get("code");
      const state = searchParams.get("state");

      // ✅ skip if URL doesn't contain both values
      if (!code || !state) {
        console.warn("⛔ Skipping exchange — no code/state in URL.");
        return router.push("/"); // already logged in, just redirect
      }

      const { error } = await supabase.auth.exchangeCodeForSession();

      if (error) {
        console.error("OAuth exchange error:", error.message);
        return router.push("/login");
      }

      router.push("/");
    };

    handleOAuth();
  }, [router, searchParams]);

  return <div className="text-white p-8">🔐 Signing you in...</div>;
}
