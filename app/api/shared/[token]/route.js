import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

// GET - Access a shared conversation by token
export async function GET(request, { params }) {
  try {
    const { token } = await params;

    if (!token) {
      return NextResponse.json(
        { error: "Share token is required" },
        { status: 400 }
      );
    }

    // Find snapshot share
    const { data: snapshot, error: snapshotError } = await supabase
      .from('shared_conversation_snapshots')
      .select(`
        *,
        shared_by:profiles!shared_conversation_snapshots_shared_by_user_id_fkey(email, full_name)
      `)
      .eq('share_token', token)
      .eq('is_active', true)
      .single();

    if (snapshotError || !snapshot) {
      return NextResponse.json(
        { error: "Shared conversation not found or has been deleted" },
        { status: 404 }
      );
    }

    // Check if snapshot has expired
    if (snapshot.expires_at && new Date(snapshot.expires_at) < new Date()) {
      return NextResponse.json(
        { error: "This shared conversation has expired" },
        { status: 410 }
      );
    }

    return NextResponse.json({
      type: 'snapshot',
      snapshot: {
        id: snapshot.id,
        title: snapshot.title,
        createdAt: snapshot.created_at,
        messageCount: snapshot.message_count,
      },
      conversation: snapshot.snapshot_data.conversation,
      messages: snapshot.snapshot_data.messages || [],
      sharedBy: {
        email: snapshot.shared_by?.email,
        name: snapshot.shared_by?.full_name,
      },
      sharedAt: snapshot.created_at,
      isPublic: true,
    });
  } catch (error) {
    console.error('Error accessing shared conversation:', error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

