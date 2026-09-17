const PREPARING_STATUSES = new Set(["processing", "extracting_claims"]);

export function getPaperIngestionStatus(paper) {
  return paper?.ingestion_status || paper?.ingestionStatus || null;
}

export function isPaperPreparing(paper) {
  return PREPARING_STATUSES.has(getPaperIngestionStatus(paper));
}

export function paperPreparationLabel(paper) {
  switch (getPaperIngestionStatus(paper)) {
    case "processing":
      return "Indexing PDF…";
    case "extracting_claims":
      return "Extracting claims…";
    case "failed":
      return "Preparation failed";
    default:
      return null;
  }
}
