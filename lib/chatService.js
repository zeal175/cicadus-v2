import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';

// Create a singleton instance of Supabase client
let supabaseInstance = null;
const getSupabase = () => {
  if (!supabaseInstance) {
    supabaseInstance = createClientComponentClient();
  }
  return supabaseInstance;
};

// In-memory cache for API responses
const cache = {
  conversations: new Map(),
  messages: new Map(),
  user: null,
  lastFetch: {
    conversations: 0,
    messages: new Map()
  },
  
  // Cache TTL in milliseconds
  ttl: {
    conversations: 300000,  // 5 minutes
    messages: 120000,       // 2 minutes
    user: 300000           // 5 minutes
  },
  
  // Check if cache is valid
  isValid(type, id = null) {
    const now = Date.now();
    
    if (type === 'conversations') {
      return this.conversations.size > 0 && 
             (now - this.lastFetch.conversations) < this.ttl.conversations;
    }
    
    if (type === 'messages' && id) {
      return this.messages.has(id) && 
             this.lastFetch.messages.has(id) &&
             (now - this.lastFetch.messages.get(id)) < this.ttl.messages;
    }
    
    if (type === 'user') {
      return this.user && (now - this.user.timestamp) < this.ttl.user;
    }
    
    return false;
  },
  
  // Set cache data with error handling
  set(type, data, id = null) {
    try {
      const now = Date.now();
      
      if (type === 'conversations') {
        this.conversations.clear();
        if (Array.isArray(data)) {
          data.forEach(conv => {
            if (conv && conv.id) {
              this.conversations.set(conv.id, conv);
            }
          });
        }
        this.lastFetch.conversations = now;
      }
      
      if (type === 'messages' && id) {
        if (Array.isArray(data)) {
          this.messages.set(id, data);
          this.lastFetch.messages.set(id, now);
        }
      }
      
      if (type === 'user' && data) {
        this.user = { ...data, timestamp: now };
      }
    } catch (error) {
      console.error('Cache set error:', error);
      // Clear potentially corrupted data
      this.clear(type, id);
    }
  },
  
  // Get cache data
  get(type, id = null) {
    if (type === 'conversations') {
      return Array.from(this.conversations.values());
    }
    
    if (type === 'messages' && id) {
      return this.messages.get(id);
    }
    
    if (type === 'user') {
      return this.user;
    }
    
    return null;
  },
  
  // Clear cache
  clear(type = null, id = null) {
    if (!type) {
      this.conversations.clear();
      this.messages.clear();
      this.user = null;
      this.lastFetch.conversations = 0;
      this.lastFetch.messages.clear();
      return;
    }
    
    if (type === 'conversations') {
      this.conversations.clear();
      this.lastFetch.conversations = 0;
    }
    
    if (type === 'messages') {
      if (id) {
        this.messages.delete(id);
        this.lastFetch.messages.delete(id);
      } else {
        this.messages.clear();
        this.lastFetch.messages.clear();
      }
    }
    
    if (type === 'user') {
      this.user = null;
    }
  },
  
  // Invalidate cache for a specific conversation
  invalidateConversation(id) {
    if (this.conversations.has(id)) {
      this.conversations.delete(id);
    }
    
    if (this.messages.has(id)) {
      this.messages.delete(id);
      this.lastFetch.messages.delete(id);
    }
  }
};

// Helper function to get current user with caching
const getCurrentUser = async () => {
  if (cache.isValid('user')) {
    return cache.get('user');
  }
  
  const supabase = getSupabase();
  const { data, error } = await supabase.auth.getUser();
  
  if (error) {
    console.error('Auth error:', error);
    throw new Error('Authentication failed');
  }
  
  if (!data.user) {
    throw new Error('Not authenticated');
  }
  
  cache.set('user', data.user);
  return data.user;
};

// Add retry logic for Supabase operations
const withRetry = async (operation, maxRetries = 3, delay = 500) => {
  let lastError;
  
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      
      // Don't retry if it's an authentication error
      if (error.message.includes('Not authenticated') || 
          error.message.includes('Authentication failed')) {
        throw error;
      }
      
      // Wait before retrying
      if (attempt < maxRetries - 1) {
        await new Promise(resolve => setTimeout(resolve, delay * Math.pow(2, attempt)));
      }
    }
  }
  
  throw lastError;
};

export const chatService = {
  // Create a new chat conversation
  async createConversation(title = 'New Chat', projectId = null) {
    return withRetry(async () => {
      const supabase = getSupabase();
      const user = await getCurrentUser();

      const { data, error } = await supabase
        .from('conversations')
        .insert([
          {
            title,
            user_id: user.id,
            project_id: projectId,
            created_at: new Date().toISOString(),
          },
        ])
        .select()
        .single();

      if (error) {
        console.error('Supabase error:', JSON.stringify(error, null, 2));
        throw error;
      }
      
      // Update cache instead of clearing
      if (cache.isValid('conversations')) {
        const currentConvs = cache.get('conversations') || [];
        cache.set('conversations', [data, ...currentConvs]);
      } else {
        cache.clear('conversations');
      }
      
      return data;
    });
  },

  // Handle first-time login setup
  async handleNewUser() {
    return withRetry(async () => {
      const supabase = getSupabase();
      const user = await getCurrentUser();

      const { data: existingProfile } = await supabase
        .from('profiles')
        .select('id')
        .eq('id', user.id)
        .single();

      if (!existingProfile) {
        await supabase.from('profiles').insert({
          id: user.id,
          email: user.email,
          created_at: new Date().toISOString(),
        });

        await chatService.createConversation('Welcome to Cicadus!');
      }
    });
  },

  // Get all conversations for the current user
  async getConversations() {
    // Check cache first
    if (cache.isValid('conversations')) {
      console.log('📦 Returning conversations from cache');
      return cache.get('conversations');
    }
    
    return withRetry(async () => {
      console.log('🔄 Fetching conversations from Supabase');
      const supabase = getSupabase();
      
      try {
        const user = await getCurrentUser();
        console.log('👤 Current user:', user.email);

        const { data, error } = await supabase
          .from('conversations')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });

        if (error) {
          console.error('❌ Supabase error fetching conversations:', error);
          // Try to return cached data even if expired
          const cachedData = cache.get('conversations');
          if (cachedData && cachedData.length > 0) {
            console.log('📦 Returning expired cache data as fallback');
            return cachedData;
          }
          throw error;
        }

        console.log(`✅ Successfully fetched ${data?.length || 0} conversations`);
        
        // Cache the results
        cache.set('conversations', data || []);
        return data || [];
      } catch (error) {
        console.error('❌ Error in getConversations:', error);
        // Try to return cached data as last resort
        const cachedData = cache.get('conversations');
        if (cachedData && cachedData.length > 0) {
          console.log('📦 Returning cached data as error fallback');
          return cachedData;
        }
        throw error;
      }
    });
  },

  // Get conversations for a specific project
  async getConversationsByProject(projectId) {
    return withRetry(async () => {
      const supabase = getSupabase();
      const user = await getCurrentUser();

      const { data, error } = await supabase
        .from('conversations')
        .select('*')
        .eq('user_id', user.id)
        .eq('project_id', projectId)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching conversations by project:', error);
        throw error;
      }

      return data || [];
    });
  },

  // Get projects with conversation counts
  async getProjectsWithConversations() {
    return withRetry(async () => {
      const supabase = getSupabase();
      const user = await getCurrentUser();

      // First get all projects
      const { data: projects, error: projectsError } = await supabase
        .from('projects')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (projectsError) {
        console.error('Error fetching projects:', projectsError);
        throw projectsError;
      }

      // Get all conversations to count per project
      const { data: conversations, error: convError } = await supabase
        .from('conversations')
        .select('project_id')
        .eq('user_id', user.id);

      if (convError) {
        console.error('Error fetching conversations for count:', convError);
        throw convError;
      }

      // Count conversations per project
      const conversationCounts = {};
      (conversations || []).forEach(conv => {
        if (conv.project_id) {
          conversationCounts[conv.project_id] = (conversationCounts[conv.project_id] || 0) + 1;
        }
      });

      // Add conversation counts to projects
      const projectsWithCounts = (projects || []).map(project => ({
        ...project,
        conversation_count: conversationCounts[project.id] || 0
      }));

      return projectsWithCounts;
    });
  },

  // Get a specific conversation and its messages (RLS will ensure user match)
  async getConversation(conversationId) {
    // Check cache first
    if (cache.isValid('messages', conversationId)) {
      return cache.get('messages', conversationId);
    }
    
    return withRetry(async () => {
      const supabase = getSupabase();
      const user = await getCurrentUser();

      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true });

      if (error) {
        console.error('Supabase error:', JSON.stringify(error, null, 2));
        throw error;
      }
      
      // Update cache
      cache.set('messages', data || [], conversationId);
      
      return data || [];
    });
  },

  // Save a new message
  async saveMessage(conversationId, content, role) {
    return withRetry(async () => {
      const supabase = getSupabase();
      const user = await getCurrentUser();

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
        .single();

      if (error) {
        console.error('Supabase error:', JSON.stringify(error, null, 2));
        throw error;
      }
      
      // Invalidate messages cache for this conversation
      cache.clear('messages', conversationId);
      
      return data;
    });
  },

  // Delete a conversation and its messages
  async deleteConversation(conversationId) {
    return withRetry(async () => {
      const supabase = getSupabase();
      const user = await getCurrentUser();

      const { error } = await supabase
        .from('conversations')
        .delete()
        .eq('id', conversationId)
        .eq('user_id', user.id);

      if (error) {
        console.error('Supabase error:', JSON.stringify(error, null, 2));
        throw error;
      }
      
      // Invalidate caches
      cache.invalidateConversation(conversationId);
      cache.clear('conversations');
      
      return true;
    });
  },

  async generateTitleforConversation(content) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      
      const res = await fetch('/api/generateTitle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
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
    return withRetry(async () => {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from("conversations")
        .update({ title })
        .eq("id", conversationId);

      if (error) {
        console.error("Error updating conversation title:", error);
        throw error;
      }
      
      // Invalidate conversations cache
      cache.clear('conversations');
      
      return data;
    });
  },

  // Pin a conversation
  async pinConversation(conversationId) {
    return withRetry(async () => {
      const supabase = getSupabase();
      const user = await getCurrentUser();
      
      const { data, error } = await supabase
        .from("conversations")
        .update({ pinned: true })
        .eq("id", conversationId)
        .eq("user_id", user.id)
        .select()
        .single();

      if (error) {
        console.error("Error pinning conversation:", error);
        throw error;
      }
      
      // Invalidate conversations cache
      cache.clear('conversations');
      
      return data;
    });
  },

  // Unpin a conversation
  async unpinConversation(conversationId) {
    return withRetry(async () => {
      const supabase = getSupabase();
      const user = await getCurrentUser();
      
      const { data, error } = await supabase
        .from("conversations")
        .update({ pinned: false })
        .eq("id", conversationId)
        .eq("user_id", user.id)
        .select()
        .single();

      if (error) {
        console.error("Error unpinning conversation:", error);
        throw error;
      }
      
      // Invalidate conversations cache
      cache.clear('conversations');
      
      return data;
    });
  },
  
  // Clear all caches (useful for logout)
  clearCache() {
    cache.clear();
  },

  // Share conversation (snapshot mode only)
  async shareConversation(conversationId) {
    return withRetry(async () => {
      const response = await fetch(`/api/conversations/${conversationId}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to share conversation');
      }

      return await response.json();
    });
  },

  // Get share status
  async getShareStatus(conversationId) {
    return withRetry(async () => {
      const response = await fetch(`/api/conversations/${conversationId}/share`);

      if (!response.ok) {
        if (response.status === 404) {
          return { isShared: false };
        }
        const error = await response.json();
        throw new Error(error.error || 'Failed to get share status');
      }

      return await response.json();
    });
  },

  // Revoke sharing
  async revokeShare(conversationId) {
    return withRetry(async () => {
      const response = await fetch(`/api/conversations/${conversationId}/share`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to revoke share');
      }

      // Invalidate conversations cache
      cache.clear('conversations');
      
      return await response.json();
    });
  },

  // Get shared conversation by token (snapshot only)
  async getSharedConversation(token) {
    return withRetry(async () => {
      const response = await fetch(`/api/shared/${token}`);

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to load shared conversation');
      }

      return await response.json();
    });
  }
};
