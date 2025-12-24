import { NextResponse } from "next/server";
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import crypto from "crypto";

// Helper function to get authenticated user
async function getAuthenticatedUser() {
  const cookieStore = await cookies();
  const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
  const { data: { user }, error } = await supabase.auth.getUser();
  
  if (error || !user) {
    throw new Error('Authentication required');
  }
  
  return { user, supabase };
}

// Generate secure share token
function generateShareToken() {
  return crypto.randomBytes(24).toString('base64url').substring(0, 32);
}

// POST - Create a share link for a conversation (snapshot mode only)
export async function POST(request, { params }) {
  try {
    const { conversationId } = await params;
    // Only snapshot mode is supported for now
    const mode = 'snapshot';

    // Get authenticated user
    const { user, supabase } = await getAuthenticatedUser();

    // Verify conversation exists and belongs to user
    const { data: conversation, error: convError } = await supabase
      .from('conversations')
      .select('*')
      .eq('id', conversationId)
      .eq('user_id', user.id)
      .single();

    if (convError || !conversation) {
      return NextResponse.json(
        { error: "Conversation not found or access denied" },
        { status: 404 }
      );
    }

    // Generate share token
    const shareToken = generateShareToken();

    // Create snapshot: copy conversation and all messages
    const { data: messages, error: messagesError } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    if (messagesError) {
      return NextResponse.json(
        { error: "Failed to fetch messages" },
        { status: 500 }
      );
    }

    // Create snapshot record
    const snapshotData = {
      conversation: {
        id: conversation.id,
        title: conversation.title,
        created_at: conversation.created_at,
        updated_at: conversation.updated_at,
      },
      messages: messages || [],
    };

    // Verify table exists by checking if we can query it
    const { error: tableCheckError } = await supabase
      .from('shared_conversation_snapshots')
      .select('id')
      .limit(1);
    
    if (tableCheckError && (tableCheckError.code === '42P01' || tableCheckError.message?.includes('does not exist'))) {
      console.error('Table does not exist. Migration required.');
      return NextResponse.json(
        { 
          error: "Database migration required",
          details: "Please run: npx supabase db push or apply migration 20250104000000_add_conversation_sharing.sql"
        },
        { status: 500 }
      );
    }

    const { data: snapshot, error: snapshotError } = await supabase
      .from('shared_conversation_snapshots')
      .insert({
        original_conversation_id: conversationId,
        share_token: shareToken,
        title: conversation.title,
        shared_by_user_id: user.id,
        snapshot_data: snapshotData,
        message_count: messages?.length || 0,
        is_active: true,
      })
      .select()
      .single();

    if (snapshotError) {
      // Log detailed error information
      const errorDetails = {
        code: snapshotError.code,
        message: snapshotError.message,
        details: snapshotError.details,
        hint: snapshotError.hint,
        conversationId,
        userId: user.id,
        shareToken,
        tableExists: 'shared_conversation_snapshots',
      };
      
      console.error('Error creating snapshot:', JSON.stringify(errorDetails, null, 2));
      console.error('Full error object:', snapshotError);
      
      // Check if it's a table not found error
      if (snapshotError.code === '42P01' || snapshotError.message?.includes('does not exist')) {
        return NextResponse.json(
          { 
            error: "Database migration required. Please run: npx supabase db push",
            details: "The shared_conversation_snapshots table does not exist"
          },
          { status: 500 }
        );
      }
      
      // Check if it's an RLS policy error
      if (snapshotError.code === '42501' || snapshotError.message?.includes('permission denied')) {
        return NextResponse.json(
          { 
            error: "Permission denied. Check RLS policies.",
            details: snapshotError.message || 'RLS policy violation'
          },
          { status: 500 }
        );
      }
      
      return NextResponse.json(
        { 
          error: "Failed to create snapshot",
          details: snapshotError.message || snapshotError.details || JSON.stringify(snapshotError)
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      shareToken,
      mode: 'snapshot',
      shareUrl: `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/shared/${shareToken}`,
      snapshot: {
        id: snapshot.id,
        createdAt: snapshot.created_at,
      },
    });
  } catch (error) {
    console.error('Error in share creation:', error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE - Revoke sharing for a conversation
export async function DELETE(request, { params }) {
  try {
    const { conversationId } = await params;

    // Get authenticated user
    const { user, supabase } = await getAuthenticatedUser();

    // Verify conversation belongs to user
    const { data: conversation, error: convError } = await supabase
      .from('conversations')
      .select('*')
      .eq('id', conversationId)
      .eq('user_id', user.id)
      .single();

    if (convError || !conversation) {
      return NextResponse.json(
        { error: "Conversation not found or access denied" },
        { status: 404 }
      );
    }

    // Deactivate snapshots (only snapshot mode is supported)
    await supabase
      .from('shared_conversation_snapshots')
      .update({ is_active: false })
      .eq('original_conversation_id', conversationId)
      .eq('shared_by_user_id', user.id);

    // Update conversation to remove sharing
    const { error: updateError } = await supabase
      .from('conversations')
      .update({
        is_shared: false,
        share_token: null,
        share_mode: null,
        shared_at: null,
      })
      .eq('id', conversationId);

    if (updateError) {
      console.error('Error revoking share:', updateError);
      return NextResponse.json(
        { error: "Failed to revoke share" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Share link revoked successfully",
    });
  } catch (error) {
    console.error('Error revoking share:', error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// GET - Get share status for a conversation
export async function GET(request, { params }) {
  try {
    const { conversationId } = await params;

    // Get authenticated user
    const { user, supabase } = await getAuthenticatedUser();

    // Get conversation
    const { data: conversation, error: convError } = await supabase
      .from('conversations')
      .select('*')
      .eq('id', conversationId)
      .eq('user_id', user.id)
      .single();

    if (convError || !conversation) {
      return NextResponse.json(
        { error: "Conversation not found" },
        { status: 404 }
      );
    }

    if (!conversation.is_shared) {
      return NextResponse.json({
        isShared: false,
      });
    }

    const shareUrl = `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/shared/${conversation.share_token}`;

    return NextResponse.json({
      isShared: true,
      shareToken: conversation.share_token,
      shareMode: conversation.share_mode,
      shareUrl,
      sharedAt: conversation.shared_at,
    });
  } catch (error) {
    console.error('Error getting share status:', error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

