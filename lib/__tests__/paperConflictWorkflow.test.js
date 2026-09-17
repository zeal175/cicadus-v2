import { describe, expect, it } from "vitest";
import {
  buildTopicTerms,
  claimSimilarity,
  CLASSIFY_CLAIMS_INSTRUCTIONS,
  parseConflictModelJson,
  rankCandidatePapers,
  shouldPreservePriorConflict,
} from "@/lib/paperConflictWorkflow.js";

describe("paper conflict model JSON parsing", () => {
  it("parses fenced JSON with trailing commas", () => {
    const parsed = parseConflictModelJson(`\`\`\`json
      {"claims":[{"claim_text":"A","topic":"T",},],}
    \`\`\``);

    expect(parsed.claims).toHaveLength(1);
  });

  it("repairs a missing comma between claim objects", () => {
    const parsed = parseConflictModelJson(
      '{"claims":[{"claim_text":"A","topic":"T"} {"claim_text":"B","topic":"T"}]}'
    );

    expect(parsed.claims.map((claim) => claim.claim_text)).toEqual(["A", "B"]);
  });
});

describe("paper conflict candidate selection", () => {
  it("normalizes useful topic terms", () => {
    expect(buildTopicTerms("The study found anxiety reduction with CBT")).toEqual(
      expect.arrayContaining(["anxiety", "reduction"])
    );
    expect(buildTopicTerms("The study found anxiety reduction with CBT")).not.toContain("study");
  });

  it("scores claims about the same construct above unrelated claims", () => {
    const anxiety = {
      topic: "anxiety symptom reduction",
      claim_text: "CBT reduced anxiety symptoms in adults",
    };
    const similar = {
      topic: "adult anxiety symptoms",
      claim_text: "The intervention did not reduce anxiety symptoms",
    };
    const unrelated = {
      topic: "battery storage capacity",
      claim_text: "Lithium cells retained charge",
    };

    expect(claimSimilarity(anxiety, similar)).toBeGreaterThan(
      claimSimilarity(anxiety, unrelated)
    );
  });

  it("ranks only relevant candidate papers", () => {
    const sourcePaper = { id: "source", name: "Source", citation_tree: {} };
    const sourceClaims = [{
      topic: "anxiety symptom reduction",
      claim_text: "CBT reduced anxiety symptoms",
    }];
    const candidatePapers = [
      { id: "similar", name: "Similar", citation_tree: {} },
      { id: "unrelated", name: "Unrelated", citation_tree: {} },
    ];
    const claimsByPaper = new Map([
      ["similar", [{
        topic: "anxiety symptom reduction",
        claim_text: "CBT had no effect on anxiety symptoms",
      }]],
      ["unrelated", [{
        topic: "battery storage",
        claim_text: "Lithium cells retained charge",
      }]],
    ]);

    const ranked = rankCandidatePapers({
      sourcePaper,
      sourceClaims,
      candidatePapers,
      claimsByPaper,
    });

    expect(ranked.map((item) => item.paper.id)).toEqual(["similar"]);
  });
});

describe("claim classification instructions", () => {
  it("treats observational vs RCT opposite findings as contradictions, not scope", () => {
    expect(CLASSIFY_CLAIMS_INSTRUCTIONS).toContain("Study design is not a scope difference");
    expect(CLASSIFY_CLAIMS_INSTRUCTIONS).toContain("Observational vs RCT");
    expect(CLASSIFY_CLAIMS_INSTRUCTIONS).toContain("direct_contradiction");
  });
});

describe("prior conflict preservation", () => {
  it("keeps a high-confidence contradiction when the rescan is a weak none", () => {
    expect(
      shouldPreservePriorConflict(
        { conflict: true, conflict_type: "direct_contradiction", confidence: 1 },
        { conflict: false, conflict_type: "none", confidence: 0 }
      )
    ).toBe(true);
  });

  it("allows a confident non-conflict to replace a prior contradiction", () => {
    expect(
      shouldPreservePriorConflict(
        { conflict: true, conflict_type: "direct_contradiction", confidence: 1 },
        { conflict: false, conflict_type: "none", confidence: 0.9 }
      )
    ).toBe(false);
  });

  it("does not treat a new contradiction as something to discard", () => {
    expect(
      shouldPreservePriorConflict(
        { conflict: true, conflict_type: "direct_contradiction", confidence: 1 },
        { conflict: true, conflict_type: "direct_contradiction", confidence: 1 }
      )
    ).toBe(false);
  });
});
