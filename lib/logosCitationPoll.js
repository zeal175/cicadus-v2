/**
 * Poll `/api/citation-jobs/status/:jobId` until complete or error.
 * Mirrors the soft-timeout behavior in components/PDFUpload.jsx.
 *
 * @param {string} jobId
 * @returns {Promise<object>} Final status JSON (includes `result` when complete)
 */
export function pollCitationJobUntilComplete(jobId) {
  const pollInterval = 8000;
  let pollCount = 0;
  const maxPolls = 37;
  let isInExtraPolls = false;

  return new Promise((resolve, reject) => {
    const poll = async () => {
      try {
        pollCount += 1;
        const response = await fetch(`/api/citation-jobs/status/${jobId}`);
        if (!response.ok) {
          throw new Error(`Failed to check job status: ${response.status}`);
        }

        const statusData = await response.json();

        switch (statusData.status) {
          case "complete":
            resolve(statusData);
            return;
          case "error":
            reject(new Error(statusData.error || "Citation job failed"));
            return;
          case "pending":
          case "processing":
            if (pollCount >= maxPolls && !isInExtraPolls) {
              isInExtraPolls = true;
              pollCount = 0;
              setTimeout(poll, pollInterval);
              return;
            }
            if (isInExtraPolls && pollCount >= 5) {
              reject(new Error("Citation analysis timed out — try again."));
              return;
            }
            setTimeout(poll, pollInterval);
            return;
          default:
            if (pollCount >= maxPolls && !isInExtraPolls) {
              isInExtraPolls = true;
              pollCount = 0;
              setTimeout(poll, pollInterval);
              return;
            }
            if (isInExtraPolls && pollCount >= 5) {
              reject(new Error("Citation analysis timed out — try again."));
              return;
            }
            setTimeout(poll, pollInterval);
        }
      } catch (err) {
        pollCount += 1;
        if (pollCount >= maxPolls && !isInExtraPolls) {
          isInExtraPolls = true;
          pollCount = 0;
          setTimeout(poll, pollInterval);
          return;
        }
        if (isInExtraPolls && pollCount >= 5) {
          reject(err instanceof Error ? err : new Error(String(err)));
          return;
        }
        setTimeout(poll, pollInterval);
      }
    };

    poll();
  });
}
