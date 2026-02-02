# Research Chat Markdown Formatting Guide

This document explains the markdown formatting system used in the research chat feature, including what markdown elements are used, how they're generated, processed, and rendered.

---

## Overview

The research chat uses a structured markdown format to display AI-generated research summaries. The system has three main components:

1. **AI Generation** - The AI is instructed to generate specific markdown formats
2. **Post-Processing** - Automatic fixes ensure proper formatting
3. **Frontend Rendering** - ReactMarkdown renders the formatted text

---

## Markdown Elements Used

### 1. Section Headings (`##`)

**Purpose:** Main section headings (e.g., "Challenges & Limitations", "Future Directions", "Why This Matters")

**Format:**
```markdown
## Section Name

Content follows here...
```

**Rules:**
- MUST be on its own line
- MUST have a line break BEFORE it (never concatenated with previous text)
- MUST have a blank line AFTER it
- Used for major sections in the summary

**Example:**
```markdown
## Challenges & Limitations

- **Computational Cost:**
  Description here...
```

**Rendered As:** H2 heading with white text, semibold font, larger size

---

### 2. Bold Text (`**text**`)

**Purpose:** Emphasize subtopic titles, key terms, or important concepts

**Format:**
```markdown
**Bold Text**
```

**Common Usage:**
- Subtopic titles in bullet lists: `- **Topic Name:**`
- Key findings or important concepts
- Section labels

**Example:**
```markdown
- **Computational Cost:**
  Traditional architectures face scalability issues...
```

**Rendered As:** White text with semibold font weight

---

### 3. Bullet Points (`-`)

**Purpose:** List items, subtopics, and nested information

**Format:**
```markdown
- Item text
```

**Rules:**
- MUST start on a new line
- NEVER concatenated with previous text, citations, or superscripts
- Used for listing subtopics, findings, or items

**Example:**
```markdown
- These findings help researchers make informed decisions¹.
- The comparative analysis reveals practical trade-offs².
```

**Rendered As:** Unordered list with disc bullets, white text, proper spacing

---

### 4. Bullet Points with Bold Topics (`- **Topic:**`)

**Purpose:** Subtopic titles within sections (most common pattern)

**Format:**
```markdown
- **Topic Name:**
  Description text here with proper indentation.
```

**Rules:**
- Bullet (`-`) MUST be on its own line
- Bold topic (`**Topic:**`) MUST be followed by a newline
- Description text MUST be on the NEXT line with 2-space indent
- NEVER put description on the same line as the topic

**Example (CORRECT):**
```markdown
- **Computational Cost:**
  Traditional architectures face scalability issues when processing large datasets¹⁰.
```

**Example (WRONG):**
```markdown
- **Computational Cost:** Traditional architectures face scalability issues... ❌
```

**Rendered As:** List item with bold topic title, followed by indented description text

---

### 5. Nested Bullet Points (`  - **Sub-topic:**`)

**Purpose:** Sub-subtopics or nested information

**Format:**
```markdown
- **Main Topic:**
  Description text here¹.
  - **Sub-topic:**
    Nested detail text here with 4-space indent².
```

**Rules:**
- Main bullet: `- **Topic:**`
- Nested bullet: `  - **Sub-topic:**` (2 spaces before `-`)
- Nested description: 4-space indent
- MUST have line breaks between all elements

**Example:**
```markdown
- **Main Subtopic:**
  Description text here with superscripts¹.
  - **Sub-subtopic:**
    Nested detail text here with superscripts².
```

**Rendered As:** Nested list with proper indentation

---

### 6. Superscript Citations (`¹ ² ³ ⁴ ⁵ ⁶ ⁷ ⁸ ⁹ ¹⁰`)

**Purpose:** Reference papers throughout the summary

**Format:**
```markdown
Text with citation¹²³.
```

**Rules:**
- Use Unicode superscript characters (not `^1` or `[1]`)
- Place at the end of sentences or paragraphs
- Multiple citations can be grouped: `¹²³`

**Example:**
```markdown
Traditional architectures face scalability issues when processing large datasets¹⁰.
```

**Rendered As:** Green-bordered citation markers that are clickable and show paper details on hover

---

## Summary Structure

The AI generates summaries with this structure:

```
[TITLE - 8-15 words, first line]

[PRELUDE - 2-3 sentences with citations]

**What We Found**

1. **[Main Category 1]:**
   [Explanation with citations]

2. **[Main Category 2]:**
   [Explanation with citations]

3. **[Main Category 3]:**
   [Explanation with citations]

## Challenges & Limitations

- **Challenge 1:**
  Description with citations¹.

- **Challenge 2:**
  Description with citations².

## Future Directions

- **Direction 1:**
  Description with citations¹.

- **Direction 2:**
  Description with citations².

## Why This Matters

[Paragraph or bullets explaining significance with citations]
```

---

## Post-Processing Fixes

The `fixMarkdownFormatting()` function automatically fixes common issues:

### 1. Heading Fixes
- Ensures `##` headings are on their own line
- Adds blank lines after headings
- Fixes concatenated headings: `text##Heading` → `text\n##Heading`

### 2. Bullet Point Fixes
- Ensures bullets start on new lines
- Fixes concatenated bullets: `text[2]- **Topic:**` → `text[2]\n- **Topic:**`
- Handles citations and superscripts before bullets

### 3. Description Text Fixes
- Moves description text to next line after `- **Topic:**`
- Adds proper 2-space indentation
- Only fixes substantial text (not just citations)

### 4. Nested Structure Fixes
- Ensures proper indentation for nested bullets
- Maintains 2-space and 4-space indentation rules

### 5. Whitespace Normalization
- Removes excessive newlines (max 2 consecutive)
- Removes trailing whitespace
- Normalizes spacing

---

## Frontend Rendering

The markdown is rendered using **ReactMarkdown** with custom components:

### Heading Components
- `h1` - 2xl, bold, white text
- `h2` - xl, semibold, white text (used for `##` headings)
- `h3` - lg, semibold, white text
- `h4-h6` - Smaller sizes with appropriate styling

### List Components
- `ul` - Unordered lists with disc bullets, proper spacing
- `ol` - Ordered lists with decimal numbering
- `li` - List items with proper padding and line height

### Text Components
- `strong` - Bold text (white, semibold)
- `em` - Italic/emphasis (green color `#B7FF77`)
- `p` - Paragraphs with proper spacing

### Special Components
- **Citation Markers** - Custom component that converts superscripts to clickable citation popups
- **Math Formulas** - Supports LaTeX math rendering
- **Code Blocks** - Styled code blocks with syntax highlighting

---

## Common Patterns

### Pattern 1: Section with Subtopic List
```markdown
## Section Name

- **Subtopic 1:**
  Description with citation¹.

- **Subtopic 2:**
  Description with citation².
```

### Pattern 2: Nested Information
```markdown
- **Main Topic:**
  Main description¹.
  - **Sub-topic:**
    Nested detail².
```

### Pattern 3: Paragraph with Citations
```markdown
This research reveals important findings about the topic. The analysis shows significant improvements in performance metrics¹²³.
```

### Pattern 4: Bullet List (Simple)
```markdown
- These findings help researchers¹.
- The analysis reveals trade-offs².
- Understanding enables optimization³.
```

---

## Validation Checklist

Before the summary is finalized, the system validates:

1. ✅ Every `##` heading is on its own line, followed by a blank line
2. ✅ Every `- **Subtopic:**` has description text on the NEXT LINE (not same line)
3. ✅ Every `-` bullet point starts on a NEW LINE (not concatenated)
4. ✅ Every nested `  - **Sub-subtopic:**` has description on NEXT LINE with 4-space indent
5. ✅ No markdown markers are concatenated with text
6. ✅ All sections use proper `##` headings

---

## Key Rules Summary

| Element | Format | Line Break Rule |
|---------|--------|-----------------|
| `## Heading` | `## Section Name` | Must be on own line, blank line after |
| `**Bold**` | `**Text**` | Can be inline or in bullets |
| `- Item` | `- Text` | Must start on new line |
| `- **Topic:**` | `- **Topic:**\n  Description` | Topic on one line, description on next with 2-space indent |
| `  - **Sub:**` | `  - **Sub:**\n    Detail` | 2-space indent before `-`, 4-space for description |
| Citations | `¹ ² ³` | Unicode superscripts, placed at end of sentences |

---

## Integration Flow

1. **AI Generation** → AI generates summary with markdown based on prompt instructions
2. **Post-Processing** → `fixMarkdownFormatting()` fixes any formatting issues
3. **Storage** → Formatted summary stored in database
4. **Rendering** → ReactMarkdown renders with custom components
5. **Display** → User sees properly formatted, interactive summary

---

## Troubleshooting

### Issue: Headings not on their own line
**Fix:** Post-processing automatically fixes this, but ensure prompt instructions are clear

### Issue: Bullet points concatenated with text
**Fix:** Post-processing handles this, but check for edge cases in regex patterns

### Issue: Description text on same line as topic
**Fix:** Post-processing moves descriptions to next line, but may need refinement for edge cases

### Issue: Citations not clickable
**Fix:** Check that superscripts are Unicode characters (¹²³), not `^1` or `[1]`

---

## Future Enhancements

Potential improvements:
- Support for numbered lists (`1.`, `2.`, etc.)
- Support for code blocks with syntax highlighting
- Support for tables
- Support for images/diagrams
- Enhanced citation formatting options



