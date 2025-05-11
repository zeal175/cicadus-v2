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

  return (
    <div className="flex items-center justify-center min-h-screen p-8">
      <CircularProgress size="default" />
    </div>
  );
}
