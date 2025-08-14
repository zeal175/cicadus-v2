/**
 * Cron Job Handler Utility
 * Manages cron job requests and ensures proper formatting
 */

export class CronJobHandler {
  constructor(secretKey) {
    this.secretKey = secretKey || process.env.CRON_SECRET_KEY;
  }

  /**
   * Create a properly formatted cron job request
   */
  createRequest(endpoint, data) {
    return {
      url: `${process.env.NEXT_PUBLIC_SITE_URL}${endpoint}`,
      options: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Cicadus-Cron/1.0'
        },
        body: JSON.stringify({
          ...data,
          cronKey: this.secretKey,
          timestamp: new Date().toISOString()
        })
      }
    };
  }

  /**
   * Execute a cron job request
   */
  async executeRequest(endpoint, data) {
    try {
      const request = this.createRequest(endpoint, data);
      
      console.log(`🔄 Executing cron job: ${endpoint}`);
      
      const response = await fetch(request.url, request.options);
      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(`Cron job failed: ${result.error || response.statusText}`);
      }
      
      console.log(`✅ Cron job completed: ${endpoint}`, result);
      return result;
      
    } catch (error) {
      console.error(`❌ Cron job error: ${endpoint}`, error);
      throw error;
    }
  }

  /**
   * Execute research cron job
   */
  async executeResearchJob(query, filters = {}) {
    return this.executeRequest('/api/research/cron', {
      query,
      filters,
      source: 'scheduled'
    });
  }

  /**
   * Execute edge function research
   */
  async executeEdgeResearch(query, filters = {}, priority = 'normal') {
    return this.executeRequest('/api/research/edge', {
      query,
      filters,
      priority
    });
  }

  /**
   * Execute citation tree by arXiv ID
   */
  async executeCitationTreeById(id, refresh = false) {
    return this.executeRequest('/api/citations/cron', {
      id,
      refresh
    });
  }

  /**
   * Execute citation tree by search query
   */
  async executeCitationTreeBySearch(search, refresh = false) {
    return this.executeRequest('/api/citations/cron', {
      search,
      refresh
    });
  }

  /**
   * Validate cron job response
   */
  validateResponse(response) {
    if (!response || typeof response !== 'object') {
      throw new Error('Invalid response format');
    }
    
    if (response.error) {
      throw new Error(`Cron job error: ${response.error}`);
    }
    
    return response;
  }
}

/**
 * Default cron job handler instance
 */
export const cronHandler = new CronJobHandler();

/**
 * Example usage:
 * 
 * // In your cron job or scheduled task:
 * try {
 *   const result = await cronHandler.executeResearchJob(
 *     "machine learning applications",
 *     { maxResults: 50 }
 *   );
 *   console.log('Research job completed:', result);
 * } catch (error) {
 *   console.error('Research job failed:', error);
 * }
 */
