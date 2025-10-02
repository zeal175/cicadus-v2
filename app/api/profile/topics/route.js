import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function PUT(request) {
  try {
    const body = await request.json();
    const { userId, topics } = body;

    if (!userId || !Array.isArray(topics)) {
      return NextResponse.json({ error: 'User ID and topics array required' }, { status: 400 });
    }

    // Delete existing topics
    const { error: deleteError } = await supabase
      .from('student_topics')
      .delete()
      .eq('user_id', userId);

    if (deleteError) {
      return NextResponse.json({ error: deleteError.message }, { status: 500 });
    }

    // Insert new topics
    if (topics.length > 0) {
      const topicsData = topics.map(topic => ({
        user_id: userId,
        topic_id: topic.topicId,
        interest_level: topic.interestLevel
      }));

      const { error: insertError } = await supabase
        .from('student_topics')
        .insert(topicsData);

      if (insertError) {
        return NextResponse.json({ error: insertError.message }, { status: 500 });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error updating topics:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

