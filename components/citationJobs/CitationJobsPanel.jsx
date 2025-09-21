import React from 'react';
import { useCitationJobs } from '@/hooks/use-citation-jobs';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { AlertCircle, CheckCircle, Clock, Loader2, RefreshCw } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { PulsingDot } from '@/components/ui/pulsing-dot';

export function CitationJobsPanel({ onJobComplete, onResearchComplete }) {
  const {
    jobs,
    isSubmitting,
    error,
    hasActiveJobs,
    submitResearchJob,
    submitCitationTreeJob,
    loadUserJobs,
    clearError,
    isPolling
  } = useCitationJobs({ autoStart: true, pollInterval: 3000 });

  const handleJobComplete = (job) => {
    if (job.status === 'complete' && job.result) {
      if (job.jobType === 'research' && onResearchComplete) {
        onResearchComplete(job);
      } else if (job.jobType === 'citation_tree' && onJobComplete) {
        onJobComplete(job);
      }
    }
  };

  // Watch for completed jobs
  React.useEffect(() => {
    jobs.forEach(job => {
      if (job.status === 'complete' && job.result) {
        handleJobComplete(job);
      }
    });
  }, [jobs]);

  const getStatusIcon = (status) => {
    switch (status) {
      case 'pending':
        return <Clock className="h-4 w-4" />;
      case 'processing':
        return <Loader2 className="h-4 w-4 animate-spin" />;
      case 'complete':
        return <CheckCircle className="h-4 w-4" />;
      case 'error':
        return <AlertCircle className="h-4 w-4" />;
      default:
        return <Clock className="h-4 w-4" />;
    }
  };

  const getStatusBadge = (status) => {
    const variants = {
      pending: 'secondary',
      processing: 'default',
      complete: 'success',
      error: 'destructive'
    };

    return (
      <Badge variant={variants[status] || 'secondary'} className="flex items-center gap-1">
        {getStatusIcon(status)}
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </Badge>
    );
  };

  const getProcessingProgress = (job) => {
    if (job.status !== 'processing') return null;
    
    // Estimate progress based on processing time
    const processingTime = job.processingTimeMs || 0;
    const estimatedTotal = 180000; // 3 minutes estimated total
    const progress = Math.min((processingTime / estimatedTotal) * 100, 90); // Cap at 90% until complete
    
    return Math.round(progress);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">Citation Jobs</h3>
        <Button 
          variant="outline" 
          size="sm" 
          onClick={loadUserJobs}
          disabled={isSubmitting}
        >
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </Button>
      </div>

      {error && (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="pt-4">
            <div className="flex items-center gap-2 text-red-700">
              <AlertCircle className="h-4 w-4" />
              <span className="text-sm">{error}</span>
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={clearError}
                className="ml-auto text-red-700 hover:text-red-800"
              >
                Dismiss
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {hasActiveJobs && (
        <Card className="border-blue-200 bg-blue-50">
          <CardContent className="pt-4">
            <div className="flex items-center gap-2 text-blue-700">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="text-sm">
                {jobs.filter(j => j.status === 'pending' || j.status === 'processing').length} active job(s) processing...
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        {jobs.length === 0 ? (
          <Card>
            <CardContent className="pt-6">
              <div className="text-center text-muted-foreground">
                <Clock className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p>No citation jobs yet</p>
                <p className="text-sm">Submit a paper title to start generating citation trees</p>
              </div>
            </CardContent>
          </Card>
        ) : (
          jobs.map(job => (
            <Card key={job.jobId} className="relative">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <CardTitle className="text-sm font-medium line-clamp-2 flex-1">
                        {job.title}
                      </CardTitle>
                      <Badge variant="outline" className="text-xs">
                        {job.jobType === 'research' ? 'Research' : 'Citation Tree'}
                      </Badge>
                    </div>
                    <CardDescription className="text-xs">
                      {job.createdAt ? formatDistanceToNow(new Date(job.createdAt), { addSuffix: true }) : 'Recently'}
                      {job.jobType === 'citation_tree' && job.paperId && (
                        <span className="ml-2 text-xs text-blue-600">• {job.paperId}</span>
                      )}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    {isPolling(job.jobId) && (
                      <PulsingDot 
                        className="h-2 w-2"
                        color="bg-blue-500"
                        title="Polling for updates" 
                      />
                    )}
                    {getStatusBadge(job.status)}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="pt-0">
                {job.status === 'processing' && (
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Processing...</span>
                      <span>{getProcessingProgress(job) || 0}%</span>
                    </div>
                    <Progress value={getProcessingProgress(job) || 10} className="h-2" />
                  </div>
                )}

                {job.status === 'complete' && job.summary && (
                  <div className="text-xs text-muted-foreground space-y-1">
                    {job.jobType === 'research' && (
                      <div className="flex justify-between">
                        <span>Papers found:</span>
                        <span className="font-medium">{job.summary.paperCount}</span>
                      </div>
                    )}
                    {job.jobType === 'citation_tree' && (
                      <>
                        <div className="flex justify-between">
                          <span>Citations found:</span>
                          <span className="font-medium">{job.summary.totalCitations}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Source:</span>
                          <span className="font-medium capitalize">{job.summary.paperSource}</span>
                        </div>
                      </>
                    )}
                    {job.summary.processingTime && (
                      <div className="flex justify-between">
                        <span>Processing time:</span>
                        <span className="font-medium">{Math.round(job.summary.processingTime / 1000)}s</span>
                      </div>
                    )}
                  </div>
                )}

                {job.status === 'error' && (
                  <div className="text-xs text-red-600 bg-red-50 p-2 rounded border">
                    <p className="font-medium">Error:</p>
                    <p>{job.error || 'Unknown error occurred'}</p>
                  </div>
                )}

                {job.message && job.status !== 'error' && (
                  <p className="text-xs text-muted-foreground mt-2">
                    {job.message}
                  </p>
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}

export default CitationJobsPanel;
