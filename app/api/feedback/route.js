import { NextResponse } from "next/server";

export async function POST(request) {
  try {
    const { messageId, feedback } = await request.json();
    // ... Save the feedback to your database or handle it as needed ...
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Feedback API error:", error);
    return NextResponse.json(
      { error: error.message || "Server error" },
      { status: 500 }
    );
  }
}
