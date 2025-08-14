import { NextResponse } from "next/server";

// Helper to build base site URL
function getSiteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

async function fetchCitationTree({ id, search, refresh }) {
  const params = new URLSearchParams();
  if (id) params.set("id", id);
  if (search) params.set("search", search);
  if (refresh) params.set("refresh", String(Boolean(refresh)));

  const url = `${getSiteUrl()}/api/citations/tree?${params.toString()}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || "Failed to fetch citation tree");
  }
  return data;
}

export async function POST(request) {
  try {
    const { id, search, refresh = false, cronKey } = await request.json();

    if (cronKey !== process.env.CRON_SECRET_KEY) {
      return NextResponse.json({ error: "Unauthorized cron job" }, { status: 401 });
    }

    if (!id && !search) {
      return NextResponse.json({ error: "Either paper ID or search query is required" }, { status: 400 });
    }

    console.log("🌳 Cron: building citation tree", id ? { id } : { search });

    const data = await fetchCitationTree({ id, search, refresh });

    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    console.error("Error in citation cron API:", error);
    return NextResponse.json({ error: error.message || "Internal server error" }, { status: 500 });
  }
}

export async function GET(request) {
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const search = url.searchParams.get("q") || url.searchParams.get("search");
  const refresh = url.searchParams.get("refresh") === "true";
  const keyParam = url.searchParams.get("key");
  const vercelCronHeader = request.headers.get("x-vercel-cron");

  const isAuthorized = keyParam === process.env.CRON_SECRET_KEY || Boolean(vercelCronHeader);
  if (!isAuthorized) {
    return NextResponse.json({ error: "Unauthorized cron GET" }, { status: 401 });
  }

  // Heartbeat if no parameters
  if (!id && !search) {
    return NextResponse.json({
      status: "healthy",
      endpoint: "citations-cron",
      schedule: vercelCronHeader || "manual",
      timestamp: new Date().toISOString()
    });
  }

  try {
    const data = await fetchCitationTree({ id, search, refresh });
    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Cron GET failed" }, { status: 500 });
  }
}
