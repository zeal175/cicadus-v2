import { describe, it, expect } from "vitest";
import {
  qualifySelection,
  normalizeSurface,
  normalizeMode,
  getSurfacePerks,
  capText,
} from "@/lib/inlineUnderstand/perkContract";
import { parseModelJson } from "@/lib/inlineUnderstand/parseModelJson";
import { renderInlineMarkdown } from "../../extension/src/shared.js";

describe("inlineUnderstand perkContract", () => {
  it("rejects short selections", () => {
    expect(qualifySelection("hello world")).toBe(false);
    expect(qualifySelection("ab")).toBe(false);
  });

  it("accepts passage-length selections", () => {
    const passage =
      "This is a dense claim about methodological limitations in the study that requires contextual explanation.";
    expect(qualifySelection(passage)).toBe(true);
  });

  it("accepts 8+ word selections", () => {
    expect(
      qualifySelection("one two three four five six seven eight")
    ).toBe(true);
  });

  it("returns web perks by default", () => {
    const perks = getSurfacePerks(normalizeSurface(undefined));
    expect(perks.contextLine).toContain("Field literature");
    expect(perks.canSaveOnHighlight).toBe(false);
  });

  it("maps explain to context and defaults to fact-check", () => {
    expect(normalizeMode("explain")).toBe("context");
    expect(normalizeMode(undefined)).toBe("fact-check");
    expect(normalizeMode("fact-check")).toBe("fact-check");
  });

  it("caps text length", () => {
    expect(capText("abc", 2)).toBe("ab");
  });
});

describe("parseModelJson", () => {
  it("parses valid JSON", () => {
    expect(parseModelJson('{"answer":"ok","agrees":["a"]}')).toEqual({
      answer: "ok",
      agrees: ["a"],
    });
  });

  it("strips markdown fences", () => {
    expect(parseModelJson('```json\n{"answer":"ok"}\n```').answer).toBe("ok");
  });

  it("repairs truncated JSON", () => {
    const parsed = parseModelJson('{"answer":"hello world","agrees":["one"');
    expect(parsed.answer).toBe("hello world");
  });

  it("repairs unescaped quotes in values", () => {
    const parsed = parseModelJson('{"answer":"He said "hello" there","verdict":null}');
    expect(parsed.answer).toContain("hello");
  });

  it("extracts answer from badly broken JSON", () => {
    const parsed = parseModelJson('{"answer":"usable fallback","agrees": BROKEN');
    expect(parsed.answer).toBe("usable fallback");
  });

  it("extracts JSON when prose follows the object", () => {
    const parsed = parseModelJson(
      '{"answer":"The claim holds [1]","verdict":"supported","sources":[]}\n\nSee also extra commentary.'
    );
    expect(parsed.answer).toBe("The claim holds [1]");
    expect(parsed.verdict).toBe("supported");
  });

  it("treats search-grounded prose as an answer", () => {
    const parsed = parseModelJson(
      "Supported\n\nIndependent studies confirm that professionals use AI to automate routine work and focus on strategy."
    );
    expect(parsed.verdict).toBe("supported");
    expect(parsed.answer.toLowerCase()).toContain("independent studies");
  });
});

describe("renderInlineMarkdown", () => {
  it("renders bold, italic, and grouped cites", () => {
    const html = renderInlineMarkdown(
      "Anthropic's **Jacobian lens (J-lens)** shows what the model *could* say [1, 5].",
      [
        { url: "https://a.test", title: "A" },
        { url: "https://b.test", title: "B" },
        {},
        {},
        { url: "https://e.test", title: "E" },
      ]
    );
    expect(html).toContain("<strong>Jacobian lens (J-lens)</strong>");
    expect(html).toContain("<em>could</em>");
    expect(html).not.toContain("**");
    expect(html).toContain('href="https://a.test"');
    expect(html).toContain('href="https://e.test"');
  });
});
