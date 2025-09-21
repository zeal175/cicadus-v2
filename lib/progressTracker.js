// Progress tracking utility for research jobs
// This module provides real-time progress tracking by parsing console logs

class ProgressTracker {
  constructor(jobId, supabaseClient) {
    this.jobId = jobId;
    this.supabase = supabaseClient;
    this.lastProgress = 0;
    this.lastUpdate = 0;
    this.updateInterval = 2000; // Update every 2 seconds max
  }

  // Parse progress from console logs
  parseProgressFromLog(logMessage) {
    const progressMatch = logMessage.match(/📊 PROGRESS_UPDATE: (\d+)% - (.+)/);
    if (progressMatch) {
      return {
        progress: parseInt(progressMatch[1]),
        message: progressMatch[2]
      };
    }
    return null;
  }

  // Update job progress with throttling
  async updateProgress(progress, message) {
    const now = Date.now();
    
    // Throttle updates to prevent too many database calls
    if (now - this.lastUpdate < this.updateInterval && progress < 100) {
      return;
    }

    // Only update if progress has increased significantly (5% or more)
    if (progress - this.lastProgress < 5 && progress < 100) {
      return;
    }

    try {
      console.log(`📊 Job ${this.jobId} progress: ${progress}% - ${message}`);
      
      // Update the job status in database
      const { error } = await this.supabase
        .from('citation_jobs')
        .update({
          status: progress === 100 ? 'complete' : 'processing',
          updated_at: new Date().toISOString()
        })
        .eq('id', this.jobId);
      
      if (error) {
        console.warn(`⚠️ Failed to update job status for job ${this.jobId}:`, error.message);
      }

      this.lastProgress = progress;
      this.lastUpdate = now;
    } catch (error) {
      console.warn(`⚠️ Error updating job progress:`, error.message);
    }
  }

  // Process a log message and update progress if it contains progress info
  async processLogMessage(logMessage) {
    const progressInfo = this.parseProgressFromLog(logMessage);
    if (progressInfo) {
      await this.updateProgress(progressInfo.progress, progressInfo.message);
    }
  }
}

// Export the ProgressTracker class
export { ProgressTracker };

// Helper function to create a progress tracker instance
export function createProgressTracker(jobId, supabaseClient) {
  return new ProgressTracker(jobId, supabaseClient);
}
