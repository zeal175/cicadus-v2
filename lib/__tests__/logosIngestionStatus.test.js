import { describe, expect, it } from "vitest";
import {
  getPaperIngestionStatus,
  isPaperPreparing,
  paperPreparationLabel,
} from "@/lib/logosIngestionStatus.js";

describe("logos ingestion status helpers", () => {
  it("reads snake_case and camelCase status fields", () => {
    expect(getPaperIngestionStatus({ ingestion_status: "processing" })).toBe("processing");
    expect(getPaperIngestionStatus({ ingestionStatus: "extracting_claims" })).toBe("extracting_claims");
  });

  it("treats indexing and claim extraction as preparing", () => {
    expect(isPaperPreparing({ ingestion_status: "processing" })).toBe(true);
    expect(isPaperPreparing({ ingestionStatus: "extracting_claims" })).toBe(true);
    expect(isPaperPreparing({ ingestion_status: "indexed" })).toBe(false);
    expect(isPaperPreparing({ ingestion_status: "failed" })).toBe(false);
  });

  it("labels each preparation phase", () => {
    expect(paperPreparationLabel({ ingestion_status: "processing" })).toBe("Indexing PDF…");
    expect(paperPreparationLabel({ ingestion_status: "extracting_claims" })).toBe("Extracting claims…");
    expect(paperPreparationLabel({ ingestion_status: "failed" })).toBe("Preparation failed");
    expect(paperPreparationLabel({ ingestion_status: "indexed" })).toBeNull();
  });
});
