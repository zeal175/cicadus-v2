import { useState, useEffect, useCallback } from 'react';
import { getBrowserTimeZoneHeader } from '@/lib/billing/clientTimezone';

/**
 * Custom hook for managing citation jobs with polling
 * @param {Object} options - Configuration options
 * @param {number} options.pollInterval - Polling interval in ms (default: 2000)
 * @param {boolean} options.autoStart - Whether to start polling automatically (default: false)
 * @returns {Object} Citation jobs state and actions
 */
export function useCitationJobs({ pollInterval = 2000, autoStart = false } = {}) {
  const [jobs, setJobs] = useState({});
  const [activePolling, setActivePolling] = useState(new Set());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Submit a new research job
  const submitResearchJob = useCallback(async (query) => {
    if (!query || typeof query !== 'string' || query.trim().length === 0) {
      throw new Error('Query is required');
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/citation-jobs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getBrowserTimeZoneHeader(),
        },
        body: JSON.stringify({ 
          jobType: 'research',
          title: query.trim()
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to submit research job');
      }

      const result = await response.json();
      
      // Initialize job state
      const jobData = {
        jobId: result.jobId,
        jobType: 'research',
        title: query.trim(),
        status: result.status,
        isExisting: result.isExisting || false,
        submittedAt: new Date().toISOString(),
        lastUpdated: new Date().toISOString()
      };

      setJobs(prev => ({
        ...prev,
        [result.jobId]: jobData
      }));

      // Start polling if not complete
      if (result.status !== 'complete' && result.status !== 'error') {
        startPolling(result.jobId);
      }

      return result;
    } catch (error) {
      setError(error.message);
      throw error;
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  // Submit a new citation tree job
  const submitCitationTreeJob = useCallback(async (paperId, paperTitle, researchJobId = null) => {
    if (!paperId || typeof paperId !== 'string' || paperId.trim().length === 0) {
      throw new Error('Paper ID is required');
    }
    if (!paperTitle || typeof paperTitle !== 'string' || paperTitle.trim().length === 0) {
      throw new Error('Paper title is required');
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/citation-jobs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getBrowserTimeZoneHeader(),
        },
        body: JSON.stringify({ 
          jobType: 'citation_tree',
          title: paperTitle.trim(),
          paperId: paperId.trim(),
          researchJobId
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to submit citation tree job');
      }

      const result = await response.json();
      
      // Initialize job state
      const jobData = {
        jobId: result.jobId,
        jobType: 'citation_tree',
        title: paperTitle.trim(),
        paperId: paperId.trim(),
        researchJobId,
        status: result.status,
        isExisting: result.isExisting || false,
        submittedAt: new Date().toISOString(),
        lastUpdated: new Date().toISOString()
      };

      setJobs(prev => ({
        ...prev,
        [result.jobId]: jobData
      }));

      // Start polling if not complete
      if (result.status !== 'complete' && result.status !== 'error') {
        startPolling(result.jobId);
      }

      return result;
    } catch (error) {
      setError(error.message);
      throw error;
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  // Start polling for a specific job
  const startPolling = useCallback((jobId) => {
    if (activePolling.has(jobId)) {
      return; // Already polling
    }

    setActivePolling(prev => new Set([...prev, jobId]));
  }, [activePolling]);

  // Stop polling for a specific job
  const stopPolling = useCallback((jobId) => {
    setActivePolling(prev => {
      const newSet = new Set(prev);
      newSet.delete(jobId);
      return newSet;
    });
  }, []);

  // Poll job status
  const pollJobStatus = useCallback(async (jobId) => {
    try {
      const response = await fetch(`/api/citation-jobs/status/${jobId}`);
      
      if (!response.ok) {
        if (response.status === 404) {
          // Job not found, stop polling
          stopPolling(jobId);
          return null;
        }
        throw new Error(`HTTP ${response.status}`);
      }

      const jobStatus = await response.json();
      
      // Update job state
      setJobs(prev => ({
        ...prev,
        [jobId]: {
          ...prev[jobId],
          ...jobStatus,
          lastUpdated: new Date().toISOString()
        }
      }));

      // Stop polling if job is complete or errored
      if (jobStatus.status === 'complete' || jobStatus.status === 'error') {
        stopPolling(jobId);
      }

      return jobStatus;
    } catch (error) {
      console.error(`Error polling job ${jobId}:`, error);
      // Don't stop polling on network errors, but limit retries
      const job = jobs[jobId];
      if (job && job.errorCount && job.errorCount > 5) {
        stopPolling(jobId);
      } else {
        setJobs(prev => ({
          ...prev,
          [jobId]: {
            ...prev[jobId],
            errorCount: (prev[jobId]?.errorCount || 0) + 1
          }
        }));
      }
      return null;
    }
  }, [jobs, stopPolling]);

  // Get job by ID
  const getJob = useCallback((jobId) => {
    return jobs[jobId] || null;
  }, [jobs]);

  // Get all jobs
  const getAllJobs = useCallback(() => {
    return Object.values(jobs);
  }, [jobs]);

  // Check if any jobs are active (pending or processing)
  const hasActiveJobs = useCallback(() => {
    return Object.values(jobs).some(job => 
      job.status === 'pending' || job.status === 'processing'
    );
  }, [jobs]);

  // Load user's existing jobs
  const loadUserJobs = useCallback(async () => {
    try {
      const response = await fetch('/api/citation-jobs');
      
      if (response.ok) {
        const { jobs: userJobs } = await response.json();
        
        const jobsMap = {};
        userJobs.forEach(job => {
          jobsMap[job.id] = {
            jobId: job.id,
            jobType: job.job_type,
            title: job.title,
            paperId: job.paper_id,
            researchJobId: job.research_job_id,
            status: job.status,
            createdAt: job.created_at,
            updatedAt: job.updated_at,
            lastUpdated: new Date().toISOString()
          };

          // Start polling for active jobs
          if (autoStart && (job.status === 'pending' || job.status === 'processing')) {
            startPolling(job.id);
          }
        });

        setJobs(prev => ({ ...prev, ...jobsMap }));
      }
    } catch (error) {
      console.error('Error loading user jobs:', error);
      setError('Failed to load existing jobs');
    }
  }, [autoStart, startPolling]);

  // Effect for polling active jobs
  useEffect(() => {
    if (activePolling.size === 0) return;

    const interval = setInterval(() => {
      activePolling.forEach(jobId => {
        pollJobStatus(jobId);
      });
    }, pollInterval);

    return () => clearInterval(interval);
  }, [activePolling, pollInterval, pollJobStatus]);

  // Load user jobs on mount if autoStart is true
  useEffect(() => {
    if (autoStart) {
      loadUserJobs();
    }
  }, [autoStart, loadUserJobs]);

  return {
    // State
    jobs: getAllJobs(),
    isSubmitting,
    error,
    hasActiveJobs: hasActiveJobs(),
    
    // Actions
    submitResearchJob,
    submitCitationTreeJob,
    getJob,
    startPolling,
    stopPolling,
    loadUserJobs,
    
    // Utils
    clearError: () => setError(null),
    isPolling: (jobId) => activePolling.has(jobId)
  };
}
