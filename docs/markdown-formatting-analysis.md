# Markdown Formatting Implementation Analysis

## Overview
This document lists all the markdown formatting we're trying to implement, where it's generated, how it's extracted, and where the problems are.

---

## 1. MARKDOWN FORMATTING WE'RE TRYING TO IMPLEMENT

### A. Challenges & Limitations Section
**Expected Format:**
```markdown
## Challenges & Limitations

- **Computational Cost:**
  Traditional architectures face scalability issues when processing large datasets, requiring significant computational resources¹⁰.

- **Data Scarcity:**
  Limited training data availability poses challenges for model generalization, particularly in specialized domains².

- **Interpretability Gaps:**
  Understanding model decision-making processes remains difficult, limiting clinical adoption³.
```

**Key Requirements:**
- Heading `## Challenges & Limitations` on its own line
- Blank line after heading
- Each bullet point (`- **Subtopic:**`) on its own line
- Description text on a NEW LINE after the colon (indented with 2 spaces)
- Nested subtopics use 2-space indentation before `- ` and description on new line

**Current Problem:**
- AI is generating: `## Challenges & Limitations- **Absence of Comparative Molecular Pathway Evidence:**` (heading and first bullet on same line)
- Bullet points are appearing on same line as previous text
- No line breaks between heading and content

---

### B. Future Directions Section
**Expected Format:**
```markdown
## Future Directions

- **Hybrid Architectures:**
  Develop sophisticated hybrid models that combine the strengths of different approaches, focusing on lightweight designs for real-time applications¹.

- **Explainable AI:**
  Research novel interpretability techniques that explicitly link model decisions to clinical relevance, improving trust and adoption².
```

**Key Requirements:**
- Heading `## Future Directions` on its own line
- Blank line after heading
- Each bullet point on its own line
- Description text on a NEW LINE after the colon (indented with 2 spaces)

**Current Problem:**
- Same issues as Challenges & Limitations - no line breaks, text on same line

---

### C. Why This Matters Section
**Expected Format (Paragraph):**
```markdown
## Why This Matters

This research reveals a nuanced picture of architectural trade-offs, showing how different approaches excel in different contexts. The findings provide actionable insights for researchers selecting appropriate models for their specific use cases, ultimately advancing the field through informed architectural choices¹²³.
```

**OR Bullet Format:**
```markdown
## Why This Matters

- These findings help researchers make informed decisions about model selection based on their specific requirements and constraints¹.
- The comparative analysis reveals practical trade-offs that directly impact real-world deployment scenarios².
```

**Key Requirements:**
- Heading `## Why This Matters` on its own line
- Blank line after heading
- If using bullets, each bullet on its own line

**Current Problem:**
- Same issues - no line breaks

---

## 2. WHERE MARKDOWN IS GENERATED

**Location:** `app/api/citation-jobs/process/route.js`
**Function:** `generateEnhancedSummary()`
**Lines:** 972-1050

**Prompt Structure:**
- The prompt includes explicit examples showing the correct format with line breaks
- Shows "WRONG" examples (text on same line)
- Includes mandatory requirements at the end

**Prompt Examples Provided:**
```javascript
## Challenges & Limitations

- **Computational Cost:**
  Traditional architectures face scalability issues...
```

**Mandatory Requirements Added:**
- "MANDATORY: For ALL bullet points with subtopics, the description text MUST be on a NEW LINE after the colon."
- "MANDATORY: For nested subtopics (sub-subtopics), use 2 spaces of indentation before the "- " and put description on a NEW LINE after the colon."

---

## 3. HOW MARKDOWN IS EXTRACTED

**Location:** `app/api/citation-jobs/process/route.js`
**Functions:** 
- `extractTitle()` - Lines 1557-1582
- `extractPrelude()` - Lines 1584-1611
- `extractKeyFindings()` - Lines 1613-1640
- `extractConclusion()` - Lines 1642-1666

**Problem Identified:**
- `extractKeyFindings()` extracts everything between "Key Findings:" and "Conclusion:"
- This means "Challenges & Limitations" and "Future Directions" are bundled into `keyFindings`
- `extractConclusion()` looks for "Conclusion:" but the prompt asks for "Why This Matters"
- **The extraction functions don't separately extract the three sections we're trying to format**

**Current Return Structure:**
```javascript
return {
  title,
  prelude,
  keyFindings: extractKeyFindings(summary),  // Contains Challenges & Limitations + Future Directions
  conclusion: extractConclusion(summary),     // Should contain "Why This Matters" but looks for "Conclusion:"
  fullSummary: summary
};
```

---

## 4. HOW MARKDOWN IS RENDERED

**Location:** `components/MessageItem.jsx`

### A. processText Function (Lines 352-417)
**What it handles:**
- Citation markers (`[1]` → `<CitationMarker />`)
- Math formulas (`$...$` → `<InlineMath />`)
- Bold text (`**text**` → `<strong>`)
- Special handling for "What We Found" header
- Special handling for numbered sub-topic headers (`1. **[Category]:**`)

**What it DOESN'T handle:**
- Markdown headings (`## Heading`)
- Markdown lists (`- item`)
- Line breaks in markdown format

**Problem:**
- `processText` converts `**text**` to HTML `<strong>` tags
- But it doesn't handle markdown headings (`##`) or proper list formatting
- It processes text character-by-character, which might lose markdown structure

### B. ReactMarkdown Component (Lines 105, 1510, 1629)
**What it handles:**
- Standard markdown syntax (headings, lists, paragraphs, etc.)
- Uses `createMarkdownComponents()` for custom rendering

**Problem:**
- ReactMarkdown expects properly formatted markdown with line breaks
- If the AI generates text without line breaks (e.g., `## Heading- **Item:** text`), ReactMarkdown can't parse it correctly
- The text might be rendered as a single paragraph instead of structured markdown

---

## 5. ROOT CAUSE ANALYSIS

### Problem 1: AI Not Following Format Instructions
**Issue:** The AI model (Gemini) is not generating line breaks as instructed, despite explicit examples and requirements.

**Evidence:**
- User reports show: `## Challenges & Limitations- **Absence...` (no line break)
- Bullet points appearing on same line as previous text
- No blank lines after headings

**Possible Reasons:**
- The prompt examples might not be clear enough
- The AI might be optimizing for token count (removing line breaks)
- The model might not understand that line breaks are critical for markdown parsing

### Problem 2: Extraction Functions Don't Match Prompt Structure
**Issue:** 
- Prompt asks for: "Challenges & Limitations", "Future Directions", "Why This Matters"
- Extraction looks for: "Key Findings:", "Conclusion:"
- These don't match, so sections might be lost or incorrectly bundled

### Problem 3: Rendering Pipeline Doesn't Handle Raw Markdown
**Issue:**
- `processText` expects HTML-like structure, not raw markdown
- ReactMarkdown expects properly formatted markdown
- If AI generates malformed markdown, neither can render it correctly

---

## 6. PROPOSED SOLUTIONS

### Solution 1: Strengthen Prompt with More Explicit Instructions
- Add explicit "MUST include newline characters" instructions
- Use escape sequences or explicit `\n` examples
- Add post-processing validation

### Solution 2: Post-Process AI Output to Fix Markdown
- After AI generates text, parse and fix markdown formatting
- Insert line breaks after headings
- Ensure bullets are on new lines
- Fix indentation for nested items

### Solution 3: Update Extraction Functions
- Create separate extraction functions for "Challenges & Limitations", "Future Directions", "Why This Matters"
- Update return structure to include these sections separately
- Update rendering to handle these sections individually

### Solution 4: Improve Rendering Pipeline
- Ensure `processText` preserves markdown structure
- Or bypass `processText` for these sections and use ReactMarkdown directly
- Add markdown validation before rendering

---

## 7. CURRENT STATE SUMMARY

| Component | Status | Issue |
|-----------|--------|-------|
| **Prompt Instructions** | ✅ Complete | Examples provided, but AI not following |
| **AI Generation** | ❌ Broken | Not generating line breaks |
| **Extraction** | ⚠️ Partial | Doesn't extract sections separately |
| **Rendering** | ⚠️ Partial | Can handle markdown but input is malformed |

---

## 8. NEXT STEPS

1. **Immediate Fix:** Add post-processing to fix markdown formatting in AI output
2. **Short-term:** Update extraction functions to match prompt structure
3. **Long-term:** Improve prompt to ensure AI generates correct format, or switch to structured output (JSON)



