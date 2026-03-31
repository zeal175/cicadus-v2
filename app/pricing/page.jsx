"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Check } from "lucide-react"

/**
 * Display-only prices. Override with NEXT_PUBLIC_PRO_PRICE_LINE / NEXT_PUBLIC_PRO_PRICE_LINE_INR if needed.
 */
function getProPriceLine(currency) {
  if (currency === "INR") {
    return (
      (typeof process !== "undefined" &&
        process.env.NEXT_PUBLIC_PRO_PRICE_LINE_INR) ||
      "₹599"
    )
  }
  return (
    (typeof process !== "undefined" && process.env.NEXT_PUBLIC_PRO_PRICE_LINE) ||
    "US$7.99"
  )
}

const freeFeatures = [
  "Research chat and paper discovery",
  "Saved papers and citation graph",
  "Paper details and PDF upload",
]

const proFeaturesExtra = [
  "Higher usage for research and citations",
  "Priority for intensive PDF and citation jobs",
  "Premium models where applicable",
]

export default function PricingPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  /** Drives Dodo product id: IN → *_IN envs, US → global (explicit so IP doesn’t override). */
  const [currency, setCurrency] = useState("USD")

  useEffect(() => {
    try {
      const s = sessionStorage.getItem("cicadus_pricing_currency")
      if (s === "INR" || s === "USD") setCurrency(s)
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    try {
      sessionStorage.setItem("cicadus_pricing_currency", currency)
    } catch {
      /* ignore */
    }
  }, [currency])

  const billingCountryForCheckout = currency === "INR" ? "IN" : "US"
  const proPriceDisplay = getProPriceLine(currency)

  const startProCheckout = async () => {
    setError(null)
    setLoading(true)
    try {
      const res = await fetch("/api/billing/checkout/subscription", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan: "pro",
          billingCycle: "monthly",
          billingCountry: billingCountryForCheckout,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.status === 401) {
        try {
          sessionStorage.setItem("cicadus_after_login", "/pricing")
        } catch {
          /* ignore */
        }
        router.push("/login?redirect=" + encodeURIComponent("/pricing"))
        return
      }
      if (!res.ok) {
        setError(data.error || "Checkout could not be started.")
        return
      }
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl
        return
      }
      setError("No checkout URL returned.")
    } catch (e) {
      setError(e?.message || "Something went wrong.")
    } finally {
      setLoading(false)
    }
  }

  const cardBase =
    "flex min-h-[560px] flex-col rounded-2xl bg-[#141414] p-8 md:min-h-[600px] md:p-10"

  return (
    <div className="min-h-screen w-full bg-[#0a0a0a] text-white antialiased">
      <div className="mx-auto max-w-5xl px-5 pb-16 pt-10 md:px-8 md:pb-20 md:pt-14">
        <Link
          href="/"
          className="mb-10 inline-block text-sm text-white/45 transition-colors hover:text-[#B7FF77]"
        >
          ← Back to app
        </Link>

        <header className="mb-12 text-center md:mb-16">
          <h1 className="font-poppins text-[2rem] font-medium tracking-tight text-white md:text-5xl md:leading-tight">
            Select your plan
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-white/45">
            Upgrade for deeper research, stronger citations, and premium throughput when you need it.
          </p>

          <div className="mx-auto mt-8 flex justify-center">
            <div
              className="inline-flex rounded-full border border-white/[0.12] bg-[#141414] p-1"
              role="group"
              aria-label="Billing currency"
            >
              <button
                type="button"
                onClick={() => setCurrency("USD")}
                className={`rounded-full px-5 py-2 text-sm font-medium transition-colors ${
                  currency === "USD"
                    ? "bg-[#B7FF77] text-black"
                    : "text-white/55 hover:text-white/80"
                }`}
              >
                USD
              </button>
              <button
                type="button"
                onClick={() => setCurrency("INR")}
                className={`rounded-full px-5 py-2 text-sm font-medium transition-colors ${
                  currency === "INR"
                    ? "bg-[#B7FF77] text-black"
                    : "text-white/55 hover:text-white/80"
                }`}
              >
                INR
              </button>
            </div>
          </div>
        </header>

        {error && (
          <p className="mx-auto mb-8 max-w-lg rounded-lg border border-red-500/25 bg-red-500/10 px-4 py-3 text-center text-sm text-red-300/95">
            {error}
          </p>
        )}

        <div className="mx-auto grid max-w-4xl grid-cols-1 items-stretch gap-6 md:grid-cols-2 md:gap-8">
          {/* Pro */}
          <div
            className={`${cardBase} border-2 border-[#B7FF77]/45 shadow-[0_0_0_1px_rgba(183,255,119,0.12)]`}
          >
            <div className="mb-6 min-h-[5.5rem]">
              <h2 className="text-lg font-semibold tracking-tight text-white">
                cicadus pro
              </h2>
              <p className="mt-1 text-sm leading-snug text-white/45">
                Advanced answers and full throughput for serious research
              </p>
            </div>

            {/* Price — fixed block height for alignment */}
            <div className="mb-6 min-h-[5.25rem]">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="text-4xl font-semibold tracking-tight text-white md:text-[2.5rem]">
                  {proPriceDisplay}
                </span>
                <span className="text-sm text-white/45">
                  /month when billed monthly
                </span>
              </div>
            </div>

            {/* Section label — same height on both cards */}
            <p className="mb-3 min-h-[2.5rem] text-sm leading-snug text-white/55">
              Everything in Free and:
            </p>

            {/* Features — flex-1 fills middle so buttons/spacers align at bottom */}
            <ul className="flex flex-1 flex-col space-y-3 text-[15px] leading-snug text-white/80">
              {proFeaturesExtra.map((line) => (
                <li key={line} className="flex gap-3">
                  <Check
                    className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[#B7FF77]"
                    strokeWidth={2.5}
                  />
                  <span>{line}</span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={startProCheckout}
              disabled={loading}
              className="mt-auto w-full rounded-full bg-[#B7FF77] py-3.5 text-[15px] font-semibold text-black transition-opacity hover:bg-[#9BE62A] disabled:opacity-50"
            >
              {loading ? "Opening checkout…" : "Try Cicadus"}
            </button>
          </div>

          {/* Free */}
          <div className={`${cardBase} border border-white/[0.08]`}>
            <div className="mb-6 min-h-[5.5rem]">
              <h2 className="text-lg font-semibold tracking-tight text-white">
                cicadus free
              </h2>
              <p className="mt-1 text-sm leading-snug text-white/45">
                Core tools to explore papers and citations
              </p>
            </div>

            <div className="mb-6 min-h-[5.25rem]">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="text-4xl font-semibold tracking-tight text-white md:text-[2.5rem]">
                  {currency === "INR" ? "₹0" : "US$0"}
                </span>
                <span className="text-sm text-white/45">/month</span>
              </div>
            </div>

            <p className="mb-3 min-h-[2.5rem] text-sm leading-snug text-white/55">
              What&apos;s included:
            </p>

            <ul className="flex flex-1 flex-col space-y-3 text-[15px] leading-snug text-white/80">
              {freeFeatures.map((line) => (
                <li key={line} className="flex gap-3">
                  <Check
                    className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[#84CC16]/90"
                    strokeWidth={2.5}
                  />
                  <span>{line}</span>
                </li>
              ))}
            </ul>

            {/* Matches Pro CTA height for alignment — no CTA on Free */}
            <div className="mt-auto h-[50px] shrink-0" aria-hidden />
          </div>
        </div>

        <p className="mx-auto mt-14 max-w-2xl text-center text-[13px] leading-relaxed text-white/40">
          For personal use and subject to our terms. Billing is processed securely at checkout.
        </p>
      </div>
    </div>
  )
}
