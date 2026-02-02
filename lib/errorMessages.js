/**
 * User-friendly error messages with actionable next steps
 */

export const ErrorMessages = {
  // Network/Offline errors
  NETWORK_ERROR: {
    title: "Connection Problem",
    message: "We couldn't reach our servers. Please check your internet connection.",
    nextSteps: ["Check your internet connection", "Wait a moment and try again"],
    canRetry: true,
    retryDelay: 2000,
  },
  
  OFFLINE_ERROR: {
    title: "You're Offline",
    message: "It looks like you've lost your internet connection.",
    nextSteps: ["Check your Wi-Fi or mobile data", "Reconnect and try again"],
    canRetry: true,
    retryDelay: 0,
  },

  TIMEOUT_ERROR: {
    title: "Request Timed Out",
    message: "The request took too long to complete.",
    nextSteps: ["Try a shorter query", "Wait a moment and try again"],
    canRetry: true,
    retryDelay: 3000,
  },

  // Rate limiting
  RATE_LIMIT_ERROR: {
    title: "Too Many Requests",
    message: "You've made too many requests. Please wait a moment.",
    nextSteps: ["Wait 60 seconds before trying again", "Try a simpler query"],
    canRetry: true,
    retryDelay: 60000,
  },

  // PDF/Upload errors
  PDF_UPLOAD_ERROR: {
    title: "PDF Upload Failed",
    message: "We couldn't process your PDF file.",
    nextSteps: ["Re-upload the PDF", "Make sure the file is a valid PDF", "Try a smaller file size"],
    canRetry: true,
    retryDelay: 0,
  },

  PDF_PARSE_ERROR: {
    title: "PDF Processing Error",
    message: "We couldn't read the contents of your PDF.",
    nextSteps: ["Re-upload the PDF", "Make sure the PDF isn't password-protected", "Try a different PDF"],
    canRetry: true,
    retryDelay: 0,
  },

  // Research/Job errors
  RESEARCH_ERROR: {
    title: "Research Failed",
    message: "We couldn't complete your research request.",
    nextSteps: ["Try a shorter or more specific query", "Wait a moment and try again"],
    canRetry: true,
    retryDelay: 5000,
  },

  CITATION_TREE_ERROR: {
    title: "Citation Tree Failed",
    message: "We couldn't build the citation tree.",
    nextSteps: ["Re-upload the PDF", "Make sure the PDF contains citations", "Try again in a moment"],
    canRetry: true,
    retryDelay: 5000,
  },

  // Generic errors
  GENERIC_ERROR: {
    title: "Something Went Wrong",
    message: "An unexpected error occurred.",
    nextSteps: ["Try again in a moment", "If the problem persists, contact support"],
    canRetry: true,
    retryDelay: 3000,
  },

  // Server errors
  SERVER_ERROR: {
    title: "Server Error",
    message: "Our servers are experiencing issues.",
    nextSteps: ["Wait a moment and try again", "If the problem persists, contact support"],
    canRetry: true,
    retryDelay: 5000,
  },
};

/**
 * Parse error and return user-friendly message
 */
export function getUserFriendlyError(error, context = {}) {
  const errorMessage = error?.message || error?.toString() || '';
  const errorString = errorMessage.toLowerCase();
  const statusCode = error?.status || error?.statusCode || error?.response?.status;

  // Network/Offline errors
  if (
    errorString.includes('network') ||
    errorString.includes('fetch') ||
    errorString.includes('failed to fetch') ||
    errorString.includes('enotfound') ||
    errorString.includes('econnrefused') ||
    !navigator.onLine
  ) {
    return {
      ...ErrorMessages.OFFLINE_ERROR,
      technicalDetails: errorMessage,
    };
  }

  // Timeout errors
  if (
    errorString.includes('timeout') ||
    errorString.includes('timed out') ||
    errorString.includes('etimedout')
  ) {
    return {
      ...ErrorMessages.TIMEOUT_ERROR,
      technicalDetails: errorMessage,
    };
  }

  // Rate limit errors
  if (
    statusCode === 429 ||
    errorString.includes('rate limit') ||
    errorString.includes('429') ||
    errorString.includes('quota')
  ) {
    const retryAfter = error?.retryAfter || error?.details?.retryAfter || 60;
    return {
      ...ErrorMessages.RATE_LIMIT_ERROR,
      nextSteps: [`Wait ${retryAfter} seconds before trying again`, "Try a simpler query"],
      retryDelay: retryAfter * 1000,
      technicalDetails: errorMessage,
    };
  }

  // PDF errors
  if (context.type === 'pdf_upload' || errorString.includes('pdf')) {
    if (errorString.includes('parse') || errorString.includes('read')) {
      return {
        ...ErrorMessages.PDF_PARSE_ERROR,
        technicalDetails: errorMessage,
      };
    }
    return {
      ...ErrorMessages.PDF_UPLOAD_ERROR,
      technicalDetails: errorMessage,
    };
  }

  // Citation tree errors
  if (context.type === 'citation_tree' || errorString.includes('citation')) {
    return {
      ...ErrorMessages.CITATION_TREE_ERROR,
      technicalDetails: errorMessage,
    };
  }

  // Research errors
  if (context.type === 'research' || errorString.includes('research')) {
    return {
      ...ErrorMessages.RESEARCH_ERROR,
      technicalDetails: errorMessage,
    };
  }

  // Server errors (5xx)
  if (statusCode >= 500) {
    return {
      ...ErrorMessages.SERVER_ERROR,
      technicalDetails: errorMessage,
    };
  }

  // Generic error
  return {
    ...ErrorMessages.GENERIC_ERROR,
    technicalDetails: errorMessage,
  };
}

/**
 * Format error for display
 */
export function formatErrorForDisplay(error, context = {}) {
  const friendlyError = getUserFriendlyError(error, context);
  
  return {
    title: friendlyError.title,
    message: friendlyError.message,
    nextSteps: friendlyError.nextSteps,
    canRetry: friendlyError.canRetry,
    retryDelay: friendlyError.retryDelay,
    technicalDetails: friendlyError.technicalDetails,
  };
}


