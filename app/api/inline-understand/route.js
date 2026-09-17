import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import { handleApiError } from "@/lib/apiErrorHandler";
import { corsPreflightResponse, jsonWithCors } from "@/lib/inlineUnderstand/cors";
import {
  qualifySelection,
  capText,
  SELECTION_MAX,
  SURROUNDING_MAX,
  normalizeSurface,
  getSurfacePerks,
} from "@/lib/inlineUnderstand/perkContract";
import {
  generateInlineUnderstanding,
  listInlineUnderstandings,
  deleteInlineUnderstanding,
} from "@/lib/inlineUnderstand/service";

export const maxDuration = 60;

export async function OPTIONS(request) {
  return corsPreflightResponse(request);
}

export async function GET(request) {
  try {
    const authResult = await requireAuth({ request });
    if (authResult.error) {
      const body = await authResult.error.json();
      return jsonWithCors(request, body, { status: authResult.error.status || 401 });
    }
    const { user } = authResult;

    const url = new URL(request.url);
    const limit = parseInt(url.searchParams.get("limit") || "20", 10);
    const items = await listInlineUnderstandings(user.id, limit);
    const perks = getSurfacePerks("web");

    return jsonWithCors(request, { items, perks });
  } catch (error) {
    const res = handleApiError(error, "inline-understand GET");
    const body = await res.json();
    return jsonWithCors(request, body, { status: res.status });
  }
}

export async function POST(request) {
  try {
    const authResult = await requireAuth({ request });
    if (authResult.error) {
      const body = await authResult.error.json();
      return jsonWithCors(request, body, { status: authResult.error.status || 401 });
    }
    const { user } = authResult;

    const body = await request.json().catch(() => ({}));
    const surface = normalizeSurface(body.surface);
    const mode = body.mode || "fact-check";
    const selectedText = capText(body.selectedText, SELECTION_MAX);
    const surroundingPassage = capText(body.surroundingPassage, SURROUNDING_MAX);

    if (!selectedText) {
      return jsonWithCors(request, { error: "selectedText is required" }, { status: 400 });
    }
    if (!qualifySelection(selectedText)) {
      return jsonWithCors(
        request,
        { error: "Selection too short. Highlight a passage (about 40+ characters or 8+ words)." },
        { status: 400 }
      );
    }

    const result = await generateInlineUnderstanding({
      userId: user.id,
      surface,
      selectedText,
      surroundingPassage,
      pageUrl: body.pageUrl || null,
      pageTitle: body.pageTitle || null,
      mode,
      followUp: body.followUp || null,
      priorAnswer: body.priorAnswer || null,
      understandingId: body.understandingId || null,
    });

    return jsonWithCors(request, result);
  } catch (error) {
    const message = error?.message === "Cannot support this yet"
      ? error.message
      : null;
    if (message) {
      return jsonWithCors(request, { error: message }, { status: 502 });
    }
    const res = handleApiError(error, "inline-understand POST");
    const resBody = await res.json();
    return jsonWithCors(request, resBody, { status: res.status });
  }
}

export async function DELETE(request) {
  try {
    const authResult = await requireAuth({ request });
    if (authResult.error) {
      const body = await authResult.error.json();
      return jsonWithCors(request, body, { status: authResult.error.status || 401 });
    }
    const { user } = authResult;

    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    if (!id) {
      return jsonWithCors(request, { error: "id is required" }, { status: 400 });
    }

    await deleteInlineUnderstanding(user.id, id);
    return jsonWithCors(request, { ok: true });
  } catch (error) {
    const res = handleApiError(error, "inline-understand DELETE");
    const body = await res.json();
    return jsonWithCors(request, body, { status: res.status });
  }
}
