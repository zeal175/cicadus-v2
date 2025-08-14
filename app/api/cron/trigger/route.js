import { NextResponse } from "next/server";

function getSiteUrl() {
	if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
	if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
	return "http://localhost:3000";
}

async function postJson(url, body) {
	const res = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body)
	});
	const data = await res.json();
	return { ok: res.ok, data };
}

export async function POST(request) {
	try {
		const { type, query, filters, id, search, refresh = false } = await request.json();
		const siteUrl = getSiteUrl();
		const cronKey = process.env.CRON_SECRET_KEY;

		if (!type || !["research", "citations"].includes(type)) {
			return NextResponse.json({ error: "Invalid type. Use 'research' or 'citations'" }, { status: 400 });
		}

		if (type === "research") {
			if (!query) {
				return NextResponse.json({ error: "Query is required for research" }, { status: 400 });
			}
			const { ok, data } = await postJson(`${siteUrl}/api/research/cron`, {
				query,
				filters: filters || {},
				cronKey
			});
			return NextResponse.json(data, { status: ok ? 200 : 500 });
		}

		// citations
		if (!id && !search) {
			return NextResponse.json({ error: "Either 'id' or 'search' is required for citations" }, { status: 400 });
		}
		const { ok, data } = await postJson(`${siteUrl}/api/citations/cron`, {
			id,
			search,
			refresh,
			cronKey
		});
		return NextResponse.json(data, { status: ok ? 200 : 500 });
	} catch (error) {
		console.error("Error in cron trigger API:", error);
		return NextResponse.json({ error: error.message || "Internal server error" }, { status: 500 });
	}
}

export async function GET() {
	return NextResponse.json({ status: "healthy", endpoint: "cron-trigger" });
}
