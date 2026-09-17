import { NextResponse } from "next/server";

function allowedOrigins() {
  const fromEnv = process.env.INLINE_UNDERSTAND_ALLOWED_ORIGINS;
  const list = fromEnv
    ? fromEnv.split(",").map((o) => o.trim()).filter(Boolean)
    : [];
  return list;
}

export function isAllowedCorsOrigin(origin) {
  if (!origin) return false;
  if (origin.startsWith("chrome-extension://")) return true;
  if (process.env.NODE_ENV === "development") {
    if (origin.startsWith("http://localhost") || origin.startsWith("http://127.0.0.1")) {
      return true;
    }
  }
  const allowed = allowedOrigins();
  return allowed.includes(origin);
}

export function corsHeaders(request) {
  const origin = request.headers.get("origin");
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
  };
  if (origin && isAllowedCorsOrigin(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Vary"] = "Origin";
  }
  return headers;
}

export function jsonWithCors(request, data, init = {}) {
  const headers = { ...corsHeaders(request), ...(init.headers || {}) };
  return NextResponse.json(data, { ...init, headers });
}

export function corsPreflightResponse(request) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request) });
}
