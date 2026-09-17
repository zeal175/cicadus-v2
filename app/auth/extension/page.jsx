"use client";

import { useEffect, useState } from "react";
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs";
import { useRouter } from "next/navigation";
import { CircularProgress } from "@/components/ui/circular-progress";

/**
 * Extension sign-in handoff page.
 * After login, posts session tokens to the Cicadus extension via window.postMessage.
 */
export default function ExtensionAuthPage() {
  const supabase = createClientComponentClient();
  const router = useRouter();
  const [status, setStatus] = useState("checking");
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;

        if (!session?.access_token) {
          if (!cancelled) {
            sessionStorage.setItem("cicadus_after_login", "/auth/extension");
            router.replace("/login?redirect=" + encodeURIComponent("/auth/extension"));
          }
          return;
        }

        const payload = {
          type: "CICADUS_EXTENSION_AUTH",
          access_token: session.access_token,
          refresh_token: session.refresh_token,
          expires_at: session.expires_at,
          user: {
            id: session.user?.id,
            email: session.user?.email,
          },
        };

        window.postMessage(payload, window.location.origin);
        if (window.opener) {
          window.opener.postMessage(payload, "*");
        }

        setStatus("success");
        setTimeout(() => {
          window.close();
        }, 1500);
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Authentication failed");
          setStatus("error");
        }
      }
    }

    run();
    return () => { cancelled = true; };
  }, [supabase, router]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#1B1B1B] p-6 text-[#ececec]">
      {status === "checking" && (
        <>
          <CircularProgress className="mb-4 h-8 w-8" />
          <p className="text-sm text-white/60">Connecting extension…</p>
        </>
      )}
      {status === "success" && (
        <>
          <p className="text-sm text-[#B7FF77]">Signed in. You can close this tab.</p>
        </>
      )}
      {status === "error" && (
        <>
          <p className="mb-4 text-sm text-red-400">{error}</p>
          <button
            type="button"
            onClick={() => router.push("/login?redirect=" + encodeURIComponent("/auth/extension"))}
            className="rounded-md bg-[#B7FF77] px-4 py-2 text-sm font-medium text-black"
          >
            Sign in
          </button>
        </>
      )}
    </div>
  );
}
