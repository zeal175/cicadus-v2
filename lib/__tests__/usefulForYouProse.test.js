import { describe, it, expect } from "vitest"
import { normalizeUsefulForYouProse } from "../utils/usefulForYouProse.js"

describe("normalizeUsefulForYouProse", () => {
  it("joins legacy hyphen bullets into one sentence", () => {
    const s = `- gRNA length: 20 nt.\n- Arms: ~500 bp.\n- Uses Gibson assembly.`
    const out = normalizeUsefulForYouProse(s)
    expect(out).toContain("—")
    expect(out).not.toMatch(/^\s*-\s/m)
  })

  it("fixes comma-hyphen fragments in one line", () => {
    expect(normalizeUsefulForYouProse("A, - B, - C")).toBe("A, B, C")
  })
})
