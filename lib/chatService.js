import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { supabase } from './supabase'

const getSupabase = () => createClientComponentClient()

export const chatService = {
  // Create a new chat conversation
  async createConversation(title = 'New Chat') {
    const supabase = getSupabase()
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Not authenticated')

      const { data, error } = await supabase
        .from('conversations')
        .insert([
          {
            title,
            user_id: user.id,
            created_at: new Date().toISOString(),
          },
        ])
        .select()
        .single()

      if (error) {
        console.error('Supabase error:', JSON.stringify(error, null, 2));
        throw error;
      }
      return data
    } catch (error) {
      console.error("API Error:", error);
      return NextResponse.json(
        { error: error.message || "Internal server error" },
        { status: 500 }
      );
    }
  },

  // Get all conversations for the current user
  async getConversations() {
    const supabase = getSupabase()
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Not authenticated')

      const { data, error } = await supabase
        .from('conversations')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })

      if (error) {
        console.error('Supabase error:', JSON.stringify(error, null, 2));
        throw error;
      }
      return data || []
    } catch (error) {
      console.error("API Error:", error);
      return NextResponse.json(
        { error: error.message || "Internal server error" },
        { status: 500 }
      );
    }
  },

  // Get a specific conversation and its messages
  async getConversation(conversationId) {
    const supabase = getSupabase()
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Not authenticated')

      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true })

      if (error) {
        console.error('Supabase error:', JSON.stringify(error, null, 2));
        throw error;
      }
      return data || []
    } catch (error) {
      console.error('Get conversation error:', error);
      throw error
    }
  },

  // Save a new message
  async saveMessage(conversationId, content, role) {
    const supabase = getSupabase()
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Not authenticated')

      const { data, error } = await supabase
        .from('messages')
        .insert([
          {
            conversation_id: conversationId,
            content,
            role,
            user_id: user.id,
            created_at: new Date().toISOString(),
          },
        ])
        .select()
        .single()

      if (error) {
        console.error('Supabase error:', JSON.stringify(error, null, 2));
        throw error;
      }
      return data
    } catch (error) {
      console.error('Save message error:', error);
      throw error
    }
  },

  // Delete a conversation and its messages
  async deleteConversation(conversationId) {
    const supabase = getSupabase()
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Not authenticated')

      const { error } = await supabase
        .from('conversations')
        .delete()
        .eq('id', conversationId)
        .eq('user_id', user.id)

      if (error) {
        console.error('Supabase error:', JSON.stringify(error, null, 2));
        throw error;
      }
      return true
    } catch (error) {
      console.error('Delete conversation error:', error);
      throw error
    }
  },

  async generateTitleforConversation(content) {
    try {
      const res = await fetch('/api/generateTitle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const data = await res.json();
      if (data.title) {
        return data.title;
      }
      return "New Chat";
    } catch (error) {
      console.error('Generate title error:', error);
      return "New Chat";
    }
  },

  async updateConversationTitle(conversationId, title) {
    const { data, error } = await supabase
      .from("conversations")
      .update({ title })
      .eq("id", conversationId);
  
    if (error) {
      console.error("Error updating conversation title:", error);
      throw error;
    }
  
    return data;
  }
} 