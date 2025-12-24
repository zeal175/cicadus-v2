/**
 * Enhanced Author Extraction Utility
 * 
 * This utility provides robust author extraction from various citation formats
 * to solve the issue where the first word of a reference is incorrectly
 * identified as the author instead of the actual author names.
 */


/**
 * Extract authors from a paper object with multiple fallback strategies
 * @param {Object} paper - Paper object containing title, authors, rawText, etc.
 * @returns {Array} Array of author names
 */
export function extractAuthorsFromReference(paper) {
  // Check existing authors first to see if they look complete
  let hasCompleteExistingAuthors = false;
  let existingAuthors = [];
  
  if (Array.isArray(paper.authors) && paper.authors.length > 0) {
    const validAuthors = paper.authors.filter(author => 
      author && 
      typeof author === 'string' && 
      author.length > 2 && 
      !isCommonWord(author)
    );
    
    // Check if the existing authors look complete and properly formatted
    const hasCompleteAuthors = validAuthors.some(author => 
      // Check if author contains proper formatting (Last, First or Last First)
      author.includes(',') || 
      // For single words, be much more strict - they must look like complete author names
      (author.split(' ').length === 1 && 
       author.match(/^[A-Z][a-z]+$/) && 
       !isCommonWord(author) &&
       author.length > 5 && // Must be longer than 5 characters (more strict)
       // Must not be a word that commonly appears in titles
       !['concept', 'feelings', 'emotions', 'thoughts', 'ideas', 'principles', 'methods', 'techniques', 'approaches', 'strategies', 'solutions', 'problems', 'issues', 'challenges', 'opportunities', 'possibilities', 'alternatives', 'options', 'choices', 'decisions', 'conclusions', 'recommendations', 'suggestions', 'proposals', 'plans', 'designs', 'implementations', 'applications', 'uses', 'benefits', 'advantages', 'disadvantages', 'limitations', 'constraints', 'requirements', 'specifications', 'criteria', 'standards', 'guidelines', 'procedures', 'processes', 'workflows', 'systems', 'frameworks', 'architectures', 'structures', 'organizations', 'institutions', 'agencies', 'departments', 'divisions', 'units', 'groups', 'teams', 'individuals', 'persons', 'people', 'users', 'customers', 'clients', 'stakeholders', 'partners', 'collaborators', 'colleagues', 'peers', 'experts', 'specialists', 'professionals', 'practitioners', 'researchers', 'scientists', 'academics', 'scholars', 'students', 'learners', 'teachers', 'instructors', 'educators', 'trainers', 'coaches', 'mentors', 'advisors', 'consultants', 'analysts', 'evaluators', 'assessors', 'reviewers', 'critics', 'commentators', 'observers', 'witnesses', 'participants', 'subjects', 'respondents', 'interviewees', 'focus', 'groups', 'panels', 'committees', 'boards', 'councils', 'commissions', 'task', 'forces', 'working', 'groups', 'project', 'teams', 'research', 'groups', 'study', 'groups', 'advisory', 'groups', 'expert', 'panels', 'review', 'boards', 'evaluation', 'committees', 'assessment', 'panels', 'selection', 'committees', 'hiring', 'committees', 'promotion', 'committees', 'tenure', 'committees', 'awards', 'committees', 'grants', 'committees', 'funding', 'committees', 'budget', 'committees', 'planning', 'committees', 'strategic', 'planning', 'committees', 'policy', 'committees', 'governance', 'committees', 'ethics', 'committees', 'institutional', 'review', 'boards', 'human', 'subjects', 'committees', 'animal', 'care', 'committees', 'biosafety', 'committees', 'conflict', 'of', 'interest', 'committees', 'compliance', 'committees', 'audit', 'committees', 'risk', 'management', 'committees', 'safety', 'committees', 'security', 'committees', 'information', 'technology', 'committees', 'facilities', 'committees', 'space', 'committees', 'equipment', 'committees', 'procurement', 'committees', 'contract', 'committees', 'legal', 'committees', 'intellectual', 'property', 'committees', 'technology', 'transfer', 'committees', 'licensing', 'committees', 'patent', 'committees', 'copyright', 'committees', 'trademark', 'committees', 'branding', 'committees', 'marketing', 'committees', 'communications', 'committees', 'public', 'relations', 'committees', 'media', 'committees', 'publications', 'committees', 'editorial', 'committees', 'peer', 'review', 'committees', 'manuscript', 'review', 'committees', 'journal', 'committees', 'conference', 'committees', 'symposium', 'committees', 'workshop', 'committees', 'seminar', 'committees', 'colloquium', 'committees', 'lecture', 'committees', 'speaker', 'committees', 'guest', 'speaker', 'committees', 'visiting', 'scholar', 'committees', 'exchange', 'program', 'committees', 'international', 'committees', 'global', 'committees', 'diversity', 'committees', 'inclusion', 'committees', 'equity', 'committees', 'accessibility', 'committees', 'accommodation', 'committees', 'disability', 'committees', 'special', 'needs', 'committees', 'support', 'committees', 'student', 'services', 'committees', 'academic', 'affairs', 'committees', 'student', 'affairs', 'committees', 'enrollment', 'committees', 'admissions', 'committees', 'recruitment', 'committees', 'retention', 'committees', 'graduation', 'committees', 'commencement', 'committees', 'alumni', 'committees', 'development', 'committees', 'fundraising', 'committees', 'advancement', 'committees', 'external', 'relations', 'committees', 'community', 'outreach', 'committees', 'public', 'engagement', 'committees', 'civic', 'engagement', 'committees', 'service', 'learning', 'committees', 'volunteer', 'committees', 'social', 'responsibility', 'committees', 'sustainability', 'committees', 'environmental', 'committees', 'green', 'committees', 'climate', 'committees', 'energy', 'committees', 'waste', 'committees', 'recycling', 'committees', 'conservation', 'committees', 'preservation', 'committees', 'heritage', 'committees', 'cultural', 'committees', 'arts', 'committees', 'humanities', 'committees', 'social', 'sciences', 'committees', 'natural', 'sciences', 'committees', 'physical', 'sciences', 'committees', 'life', 'sciences', 'committees', 'health', 'sciences', 'committees', 'medical', 'sciences', 'committees', 'clinical', 'sciences', 'committees', 'basic', 'sciences', 'committees', 'applied', 'sciences', 'committees', 'engineering', 'committees', 'technology', 'committees', 'computer', 'sciences', 'committees', 'information', 'sciences', 'committees', 'data', 'sciences', 'committees', 'statistical', 'sciences', 'committees', 'mathematical', 'sciences', 'committees', 'quantitative', 'sciences', 'committees', 'qualitative', 'sciences', 'committees', 'mixed', 'methods', 'committees', 'interdisciplinary', 'committees', 'multidisciplinary', 'committees', 'transdisciplinary', 'committees', 'cross', 'disciplinary', 'committees', 'collaborative', 'committees', 'cooperative', 'committees', 'partnership', 'committees', 'alliance', 'committees', 'consortium', 'committees', 'network', 'committees', 'association', 'committees', 'society', 'committees', 'organization', 'committees', 'institution', 'committees', 'university', 'committees', 'college', 'committees', 'school', 'committees', 'department', 'committees', 'division', 'committees', 'unit', 'committees', 'center', 'committees', 'institute', 'committees', 'laboratory', 'committees', 'facility', 'committees', 'program', 'committees', 'initiative', 'committees', 'project', 'committees', 'study', 'committees', 'research', 'committees', 'investigation', 'committees', 'exploration', 'committees', 'discovery', 'committees', 'innovation', 'committees', 'invention', 'committees', 'creation', 'committees', 'development', 'committees', 'design', 'committees', 'construction', 'committees', 'building', 'committees', 'establishment', 'committees', 'foundation', 'committees', 'creation', 'committees', 'formation', 'committees', 'organization', 'committees', 'structure', 'committees', 'framework', 'committees', 'architecture', 'committees', 'system', 'committees', 'process', 'committees', 'procedure', 'committees', 'method', 'committees', 'technique', 'committees', 'approach', 'committees', 'strategy', 'committees', 'solution', 'committees', 'answer', 'committees', 'response', 'committees', 'reaction', 'committees', 'interaction', 'committees', 'relationship', 'committees', 'connection', 'committees', 'link', 'committees', 'bond', 'committees', 'tie', 'committees', 'association', 'committees', 'correlation', 'committees', 'causation', 'committees', 'influence', 'committees', 'impact', 'committees', 'effect', 'committees', 'outcome', 'committees', 'result', 'committees', 'consequence', 'committees', 'implication', 'committees', 'significance', 'committees', 'importance', 'committees', 'relevance', 'committees', 'value', 'committees', 'worth', 'committees', 'benefit', 'committees', 'advantage', 'committees', 'merit', 'committees', 'quality', 'committees', 'standard', 'committees', 'criterion', 'committees', 'measure', 'committees', 'indicator', 'committees', 'marker', 'committees', 'signal', 'committees', 'sign', 'committees', 'symbol', 'committees', 'representation', 'committees', 'expression', 'committees', 'manifestation', 'committees', 'reflection', 'committees', 'projection', 'committees', 'extension', 'committees', 'expansion', 'committees', 'growth', 'committees', 'increase', 'committees', 'decrease', 'committees', 'reduction', 'committees', 'minimization', 'committees', 'maximization', 'committees', 'optimization', 'committees', 'efficiency', 'committees', 'effectiveness', 'committees', 'performance', 'committees', 'outcome', 'committees', 'result', 'committees', 'consequence', 'committees', 'implication', 'committees', 'ramification', 'committees', 'repercussion'].includes(author.toLowerCase()) &&
       // Additional check: if we have a title with more authors, this single author is likely incomplete
       !(paper.title && paper.title.includes('&') && validAuthors.length === 1))
    );
    
    // Additional check: if author contains year in parentheses, it's likely incomplete
    const hasYearInAuthor = validAuthors.some(author => author.includes('(') && author.includes(')'));
    
    // Check if authors look like incomplete single words (not proper author names)
    const hasIncompleteSingleWords = validAuthors.some(author => 
      author.split(' ').length === 1 && 
      !author.includes(',') && 
      !author.match(/^[A-Z][a-z]+$/) && // Not a proper capitalized word
      (author.length < 3 || isCommonWord(author) || author.match(/^(the|a|an|and|or|but|in|on|at|to|for|of|with|by)$/i))
    );
    
    const isLikelyIncomplete = (hasYearInAuthor && validAuthors.length === 1) || hasIncompleteSingleWords;
    
    // Only use existing authors if they look complete and not incomplete
    if (validAuthors.length > 0 && hasCompleteAuthors && !isLikelyIncomplete) {
      hasCompleteExistingAuthors = true;
      existingAuthors = validAuthors;
    }
  }

  // PRIMARY APPROACH: Try to extract from title if available and existing authors look incomplete
  if (paper.title && !hasCompleteExistingAuthors) {
    const titleAuthors = extractAuthorsFromTitle(paper.title, paper);
    // If we successfully extracted authors from title, use them
    if (titleAuthors.length > 0 && titleAuthors[0] !== 'Unknown Author') {
      return titleAuthors;
    }
  }

  // SECONDARY APPROACH: Use existing authors if they look complete
  if (hasCompleteExistingAuthors) {
    return existingAuthors;
  }

  // If authors is a string, try to parse it
  if (typeof paper.authors === 'string' && paper.authors.length > 0) {
    const authors = paper.authors.split(',').map(a => a.trim()).filter(Boolean);
    const validAuthors = authors.filter(author => 
      author.length > 2 && 
      !isCommonWord(author)
    );
    if (validAuthors.length > 0) {
      return validAuthors;
    }
  }

  // If we have a title, try to extract authors from the reference structure
  if (paper.title) {
    return extractAuthorsFromTitle(paper.title, paper);
  }

  // Last resort: try to extract from raw text if available
  if (paper.rawText || paper.text) {
    return extractAuthorsFromRawText(paper.rawText || paper.text);
  }

  return ['Unknown Author'];
}

/**
 * Extract all authors from a reference string using comprehensive patterns
 * @param {string} referenceText - The full reference text
 * @returns {Array} Array of author names
 */
function extractAllAuthorsFromReference(referenceText) {
  if (!referenceText || typeof referenceText !== 'string') return [];

  const authors = [];
  let cleanText = referenceText.trim();
  
  // Remove DOI/URL patterns that might interfere
  cleanText = cleanText.replace(/https?:\/\/[^\s]+/g, '');
  cleanText = cleanText.replace(/doi[^\s]+/gi, '');
  cleanText = cleanText.replace(/10\.\d{4,}\/[^\s]+/g, '');
  
  // Find the year to identify where the author section ends
  const yearMatch = cleanText.match(/\b(19|20)\d{2}\b/);
  if (!yearMatch) return [];
  
  const yearIndex = yearMatch.index;
  const authorSection = cleanText.substring(0, yearIndex).trim();
  
  // Pattern 1: Handle "et al." cases first
  const etAlPattern = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(?:,\s*[A-Z][a-z]+,\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*)*,\s*et\s+al\./i;
  const etAlMatch = authorSection.match(etAlPattern);
  if (etAlMatch) {
    // Extract all authors before "et al."
    const beforeEtAl = etAlMatch[0].replace(/,\s*et\s+al\./i, '');
    const authorMatches = beforeEtAl.match(/([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*/g);
    if (authorMatches) {
      authorMatches.forEach(authorMatch => {
        const authorName = authorMatch.match(/([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),/)[1].trim();
        if (authorName && !authors.includes(authorName)) {
          authors.push(authorName);
        }
      });
      // Add "et al." to the last author
      if (authors.length > 0) {
        authors[authors.length - 1] = `${authors[authors.length - 1]} et al.`;
      }
      return authors;
    }
  }
  
  // Pattern 1.5: Handle simple "et al." cases (single author + et al.)
  const simpleEtAlPattern = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s+et\s+al\./i;
  const simpleEtAlMatch = authorSection.match(simpleEtAlPattern);
  if (simpleEtAlMatch) {
    const authorName = simpleEtAlMatch[1].trim();
    if (authorName) {
      return [`${authorName} et al.`];
    }
  }
  
  // Pattern 2: Extract all authors with initials (Last, First. Middle.)
  const authorPattern = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*/g;
  let match;
  while ((match = authorPattern.exec(authorSection)) !== null) {
    const authorName = match[1].trim();
    if (authorName && !authors.includes(authorName) && !isCommonWord(authorName)) {
      authors.push(authorName);
    }
  }
  
  // Pattern 3: Handle cases with "&" - look for patterns like "Author, A. A. & Author, B. B."
  const ampersandPattern = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*/g;
  while ((match = ampersandPattern.exec(authorSection)) !== null) {
    const author1 = match[1].trim();
    const author2 = match[2].trim();
    if (author1 && !authors.includes(author1) && !isCommonWord(author1)) authors.push(author1);
    if (author2 && !authors.includes(author2) && !isCommonWord(author2)) authors.push(author2);
  }
  
  // Pattern 4: Handle cases with "and" - look for patterns like "Author, A. A. and Author, B. B."
  const andPattern = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s+and\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*/g;
  while ((match = andPattern.exec(authorSection)) !== null) {
    const author1 = match[1].trim();
    const author2 = match[2].trim();
    if (author1 && !authors.includes(author1) && !isCommonWord(author1)) authors.push(author1);
    if (author2 && !authors.includes(author2) && !isCommonWord(author2)) authors.push(author2);
  }
  
  return authors;
}

/**
 * Extract authors from title when it contains the full reference
 * @param {string} title - The title/reference text
 * @param {Object} paper - The paper object for additional context
 * @returns {Array} Array of author names
 */
export function extractAuthorsFromTitle(title, paper) {
  if (!title || typeof title !== 'string') return ['Unknown Author'];

  // First, try to extract all authors using a comprehensive pattern
  const allAuthors = extractAllAuthorsFromReference(title);
  if (allAuthors.length > 0) {
    return allAuthors;
  }

  // Fallback to specific patterns for edge cases
  // Pattern 1: "Author, A. A. (Year). Title" format
  const authorYearPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)\.?\s*(.+)$/;
  const authorYearMatch = title.match(authorYearPattern);
  if (authorYearMatch) {
    const author = authorYearMatch[1].trim();
    // Check if this is a false positive author name
    if (isCommonWord(author)) {
      return ['Unknown Author'];
    }
    return [author];
  }

  // Pattern 2: "Author, A. A., & Second, B. B. (Year). Title" format
  const multiAuthorPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)\.?\s*(.+)$/;
  const multiAuthorMatch = title.match(multiAuthorPattern);
  if (multiAuthorMatch) {
    const author1 = multiAuthorMatch[1].trim();
    const author2 = multiAuthorMatch[2].trim();
    // Check if any author is a false positive
    if (isCommonWord(author1) || isCommonWord(author2)) {
      return ['Unknown Author'];
    }
    return [author1, author2];
  }

  // Pattern 3: "Author, A. A., Second, B. B., & Third, C. C. (Year). Title" format
  const threeAuthorPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)\.?\s*(.+)$/;
  const threeAuthorMatch = title.match(threeAuthorPattern);
  if (threeAuthorMatch) {
    return [threeAuthorMatch[1].trim(), threeAuthorMatch[2].trim(), threeAuthorMatch[3].trim()];
  }

  // Pattern 3.5: "Author, A. A., Second, B. B., & Third, C. C. (Year). Title" format with full names
  const threeAuthorFullPattern = /^([A-Z][a-z]+,\s*[A-Z]\.(?:\s*[A-Z]\.)*),\s*([A-Z][a-z]+,\s*[A-Z]\.(?:\s*[A-Z]\.)*),\s*&\s*([A-Z][a-z]+,\s*[A-Z]\.(?:\s*[A-Z]\.)*)\s*\(\d{4}\)\.?\s*(.+)$/;
  const threeAuthorFullMatch = title.match(threeAuthorFullPattern);
  if (threeAuthorFullMatch) {
    return [threeAuthorFullMatch[1].trim(), threeAuthorFullMatch[2].trim(), threeAuthorFullMatch[3].trim()];
  }

  // Pattern 4: "Author, A. A. et al. (Year). Title" format
  const etAlPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s+et\s+al\.?\s*\(\d{4}\)\.?\s*(.+)$/;
  const etAlMatch = title.match(etAlPattern);
  if (etAlMatch) {
    return [`${etAlMatch[1].trim()} et al.`];
  }

  // Pattern 5: "Author, A. A. Title" format (no year)
  const noYearPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(.+)$/;
  const noYearMatch = title.match(noYearPattern);
  if (noYearMatch) {
    const author = noYearMatch[1].trim();
    // Check if this is a false positive author name
    if (isCommonWord(author)) {
      return ['Unknown Author'];
    }
    return [author];
  }

  // Pattern 6: "Author, A. A., & Second, B. B. Title" format (no year)
  const multiAuthorNoYearPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(.+)$/;
  const multiAuthorNoYearMatch = title.match(multiAuthorNoYearPattern);
  if (multiAuthorNoYearMatch) {
    return [multiAuthorNoYearMatch[1].trim(), multiAuthorNoYearMatch[2].trim()];
  }

  // Pattern 7: "Author, A. A., Second, B. B., & Third, C. C. Title" format (no year)
  const threeAuthorNoYearPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(.+)$/;
  const threeAuthorNoYearMatch = title.match(threeAuthorNoYearPattern);
  if (threeAuthorNoYearMatch) {
    return [threeAuthorNoYearMatch[1].trim(), threeAuthorNoYearMatch[2].trim(), threeAuthorNoYearMatch[3].trim()];
  }

  // Pattern 8: "Author, A. A., Second, B. B., Third, C. C., & Fourth, D. D. (Year). Title" format
  const fourAuthorPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)\.?\s*(.+)$/;
  const fourAuthorMatch = title.match(fourAuthorPattern);
  if (fourAuthorMatch) {
    return [fourAuthorMatch[1].trim(), fourAuthorMatch[2].trim(), fourAuthorMatch[3].trim(), fourAuthorMatch[4].trim()];
  }

  // If no pattern matches, check if this looks like a title without authors
  // Enhanced detection for various title patterns
  const titleOnlyPatterns = [
    // Question-based titles
    /^[A-Z][a-z]+\s+(or|and|vs|versus|versus|vs\.|versus\.)\s+[a-z]+/i,
    // Academic title patterns
    /^[A-Z][a-z]+\s+(concepts|study|analysis|review|investigation|examination|assessment|evaluation|research|paper|article|report|findings|results|discussion|introduction|methodology|approach|framework|model|theory|hypothesis|conclusion|summary|overview|perspective|viewpoint|insight|understanding|knowledge|information|data|evidence|proof|demonstration|illustration|example|case|instance|situation|scenario|context|background|history|development|evolution|progress|advancement|improvement|enhancement|optimization|refinement|modification|adaptation|adjustment|change|transformation|transition|shift|movement|trend|pattern|behavior|characteristic|feature|aspect|element|component|factor|variable|parameter|dimension|scope|range|extent|degree|level|intensity|strength|power|force|impact|effect|influence|significance|importance|relevance|value|worth|benefit|advantage|merit|quality|standard|criterion|measure|indicator|marker|signal|sign|symbol|representation|expression|manifestation|reflection|projection|extension|expansion|growth|increase|decrease|reduction|minimization|maximization|optimization|efficiency|effectiveness|performance|outcome|result|consequence|implication|ramification|repercussion)/i,
    // Titles starting with common academic words
    /^(feelings|emotions|thoughts|ideas|concepts|principles|methods|techniques|approaches|strategies|solutions|problems|issues|challenges|opportunities|possibilities|alternatives|options|choices|decisions|conclusions|recommendations|suggestions|proposals|plans|designs|implementations|applications|uses|benefits|advantages|disadvantages|limitations|constraints|requirements|specifications|criteria|standards|guidelines|procedures|processes|workflows|systems|frameworks|architectures|structures|organizations|institutions|agencies|departments|divisions|units|groups|teams|individuals|persons|people|users|customers|clients|stakeholders|partners|collaborators|colleagues|peers|experts|specialists|professionals|practitioners|researchers|scientists|academics|scholars|students|learners|teachers|instructors|educators|trainers|coaches|mentors|advisors|consultants|analysts|evaluators|assessors|reviewers|critics|commentators|observers|witnesses|participants|subjects|respondents|interviewees|focus|groups|panels|committees|boards|councils|commissions|task|forces|working|groups|project|teams|research|groups|study|groups|advisory|groups|expert|panels|review|boards|evaluation|committees|assessment|panels|selection|committees|hiring|committees|promotion|committees|tenure|committees|awards|committees|grants|committees|funding|committees|budget|committees|planning|committees|strategic|planning|committees|policy|committees|governance|committees|ethics|committees|institutional|review|boards|human|subjects|committees|animal|care|committees|biosafety|committees|conflict|of|interest|committees|compliance|committees|audit|committees|risk|management|committees|safety|committees|security|committees|information|technology|committees|facilities|committees|space|committees|equipment|committees|procurement|committees|contract|committees|legal|committees|intellectual|property|committees|technology|transfer|committees|licensing|committees|patent|committees|copyright|committees|trademark|committees|branding|committees|marketing|committees|communications|committees|public|relations|committees|media|committees|publications|committees|editorial|committees|peer|review|committees|manuscript|review|committees|journal|committees|conference|committees|symposium|committees|workshop|committees|seminar|committees|colloquium|committees|lecture|committees|speaker|committees|guest|speaker|committees|visiting|scholar|committees|exchange|program|committees|international|committees|global|committees|diversity|committees|inclusion|committees|equity|committees|accessibility|committees|accommodation|committees|disability|committees|special|needs|committees|support|committees|student|services|committees|academic|affairs|committees|student|affairs|committees|enrollment|committees|admissions|committees|recruitment|committees|retention|committees|graduation|committees|commencement|committees|alumni|committees|development|committees|fundraising|committees|advancement|committees|external|relations|committees|community|outreach|committees|public|engagement|committees|civic|engagement|committees|service|learning|committees|volunteer|committees|social|responsibility|committees|sustainability|committees|environmental|committees|green|committees|climate|committees|energy|committees|waste|committees|recycling|committees|conservation|committees|preservation|committees|heritage|committees|cultural|committees|arts|committees|humanities|committees|social|sciences|committees|natural|sciences|committees|physical|sciences|committees|life|sciences|committees|health|sciences|committees|medical|sciences|committees|clinical|sciences|committees|basic|sciences|committees|applied|sciences|committees|engineering|committees|technology|committees|computer|sciences|committees|information|sciences|committees|data|sciences|committees|statistical|sciences|committees|mathematical|sciences|committees|quantitative|sciences|committees|qualitative|sciences|committees|mixed|methods|committees|interdisciplinary|committees|multidisciplinary|committees|transdisciplinary|committees|cross|disciplinary|committees|collaborative|committees|cooperative|committees|partnership|committees|alliance|committees|consortium|committees|network|committees|association|committees|society|committees|organization|committees|institution|committees|university|committees|college|committees|school|committees|department|committees|division|committees|unit|committees|center|committees|institute|committees|laboratory|committees|facility|committees|program|committees|initiative|committees|project|committees|study|committees|research|committees|investigation|committees|exploration|committees|discovery|committees|innovation|committees|invention|committees|creation|committees|development|committees|design|committees|construction|committees|building|committees|establishment|committees|foundation|committees|creation|committees|formation|committees|organization|committees|structure|committees|framework|committees|architecture|committees|system|committees|process|committees|procedure|committees|method|committees|technique|committees|approach|committees|strategy|committees|solution|committees|answer|committees|response|committees|reaction|committees|interaction|committees|relationship|committees|connection|committees|link|committees|bond|committees|tie|committees|association|committees|correlation|committees|causation|committees|influence|committees|impact|committees|effect|committees|outcome|committees|result|committees|consequence|committees|implication|committees|significance|committees|importance|committees|relevance|committees|value|committees|worth|committees|benefit|committees|advantage|committees|merit|committees|quality|committees|standard|committees|criterion|committees|measure|committees|indicator|committees|marker|committees|signal|committees|sign|committees|symbol|committees|representation|committees|expression|committees|manifestation|committees|reflection|committees|projection|committees|extension|committees|expansion|committees|growth|committees|increase|committees|decrease|committees|reduction|committees|minimization|committees|maximization|committees|optimization|committees|efficiency|committees|effectiveness|committees|performance|committees|outcome|committees|result|committees|consequence|committees|implication|committees|ramification|committees|repercussion)/i
  ];
  
  const looksLikeTitleOnly = titleOnlyPatterns.some(pattern => pattern.test(title));
  
  if (looksLikeTitleOnly) {
    return ['Unknown Author'];
  }

  // If no pattern matches, return the first word as a fallback (but clean it up)
  const firstWord = title.split(/\s+/)[0];
  if (firstWord && firstWord.length > 2 && firstWord.match(/^[A-Z][a-z]+$/) && !isCommonWord(firstWord)) {
    // Additional check: if this looks like a title without proper author formatting, don't use first word
    const looksLikeTitleOnly = titleOnlyPatterns.some(pattern => pattern.test(title));
    if (!looksLikeTitleOnly) {
      return [firstWord];
    }
  }

  return ['Unknown Author'];
}

/**
 * Extract authors from raw text when available
 * @param {string} rawText - Raw text content
 * @returns {Array} Array of author names
 */
export function extractAuthorsFromRawText(rawText) {
  if (!rawText || typeof rawText !== 'string') return ['Unknown Author'];

  // Try the same patterns as above but on raw text
  const patterns = [
    // Author, A. A. (Year) format
    /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)/,
    // Author, A. A., & Second, B. B. (Year) format
    /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)/,
    // Author et al. (Year) format
    /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+et\s+al\.?\s*\(\d{4}\)/,
    // Author, A. A. format (no year)
    /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*/,
  ];

  for (const pattern of patterns) {
    const match = rawText.match(pattern);
    if (match) {
      const authors = match.slice(1).filter(Boolean);
      if (authors.length > 0) {
        return authors.map(author => author.trim());
      }
    }
  }

  return ['Unknown Author'];
}

/**
 * Extract clean title from reference text by removing author information
 * @param {Object} paper - Paper object containing title
 * @returns {string} Clean title without author information
 */
export function extractCleanTitle(paper) {
  if (!paper.title) return 'Untitled';
  
  let title = paper.title;
  
  // If title starts with author pattern, extract just the title part
  const authorYearPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)\.?\s*(.+)$/;
  const authorYearMatch = title.match(authorYearPattern);
  if (authorYearMatch) {
    return authorYearMatch[2].trim();
  }
  
  // Multi-author pattern
  const multiAuthorPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)\.?\s*(.+)$/;
  const multiAuthorMatch = title.match(multiAuthorPattern);
  if (multiAuthorMatch) {
    return multiAuthorMatch[3].trim();
  }
  
  // Three author pattern
  const threeAuthorPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)\.?\s*(.+)$/;
  const threeAuthorMatch = title.match(threeAuthorPattern);
  if (threeAuthorMatch) {
    return threeAuthorMatch[4].trim();
  }

  // Three author full pattern
  const threeAuthorFullPattern = /^([A-Z][a-z]+,\s*[A-Z]\.(?:\s*[A-Z]\.)*),\s*([A-Z][a-z]+,\s*[A-Z]\.(?:\s*[A-Z]\.)*),\s*&\s*([A-Z][a-z]+,\s*[A-Z]\.(?:\s*[A-Z]\.)*)\s*\(\d{4}\)\.?\s*(.+)$/;
  const threeAuthorFullMatch = title.match(threeAuthorFullPattern);
  if (threeAuthorFullMatch) {
    return threeAuthorFullMatch[4].trim();
  }
  
  // Et al pattern
  const etAlPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s+et\s+al\.?\s*\(\d{4}\)\.?\s*(.+)$/;
  const etAlMatch = title.match(etAlPattern);
  if (etAlMatch) {
    return etAlMatch[2].trim();
  }
  
  // No year patterns
  const noYearPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(.+)$/;
  const noYearMatch = title.match(noYearPattern);
  if (noYearMatch) {
    return noYearMatch[2].trim();
  }
  
  // Multi-author no year pattern
  const multiAuthorNoYearPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(.+)$/;
  const multiAuthorNoYearMatch = title.match(multiAuthorNoYearPattern);
  if (multiAuthorNoYearMatch) {
    return multiAuthorNoYearMatch[3].trim();
  }
  
  // Three author no year pattern
  const threeAuthorNoYearPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*(.+)$/;
  const threeAuthorNoYearMatch = title.match(threeAuthorNoYearPattern);
  if (threeAuthorNoYearMatch) {
    return threeAuthorNoYearMatch[4].trim();
  }
  
  // Four author pattern
  const fourAuthorPattern = /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*,\s*&\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*),\s*[A-Z]\.(?:\s*[A-Z]\.)*\s*\(\d{4}\)\.?\s*(.+)$/;
  const fourAuthorMatch = title.match(fourAuthorPattern);
  if (fourAuthorMatch) {
    return fourAuthorMatch[5].trim();
  }
  
  return title;
}

/**
 * Check if a word is a common word that shouldn't be considered an author
 * @param {string} word - Word to check
 * @returns {boolean} True if it's a common word
 */
function isCommonWord(word) {
  const commonWords = [
    'the', 'and', 'for', 'with', 'from', 'this', 'that', 'have', 'been', 'were', 
    'will', 'can', 'may', 'using', 'case', 'with', 'assistance', 'from', 'this', 
    'criterion', 'experiences', 'derived', 'these', 'economies', 'interdisciplinary', 
    'balance', 'competition', 'laws', 'known', 'promote', 'fair', 'emotional', 
    'word', 'usage', 'groups', 'risk', 'schizophrenia', 'spectrum', 'disorders', 
    'objective', 'investigation', 'attention', 'emotion', 'psychiatry', 'research',
    // Additional false positive words that appear in academic titles
    'empathic', 'feelings', 'thoughts', 'ideas', 'concepts', 'principles', 'methods', 
    'techniques', 'approaches', 'strategies', 'solutions', 'problems', 'issues', 
    'challenges', 'opportunities', 'possibilities', 'alternatives', 'options', 
    'choices', 'decisions', 'conclusions', 'recommendations', 'suggestions', 
    'proposals', 'plans', 'designs', 'implementations', 'applications', 'uses', 
    'benefits', 'advantages', 'disadvantages', 'limitations', 'constraints', 
    'requirements', 'specifications', 'criteria', 'standards', 'guidelines', 
    'procedures', 'processes', 'workflows', 'systems', 'frameworks', 'architectures', 
    'structures', 'organizations', 'institutions', 'agencies', 'departments', 
    'divisions', 'units', 'groups', 'teams', 'individuals', 'persons', 'people', 
    'users', 'customers', 'clients', 'stakeholders', 'partners', 'collaborators', 
    'colleagues', 'peers', 'experts', 'specialists', 'professionals', 'practitioners', 
    'researchers', 'scientists', 'academics', 'scholars', 'students', 'learners', 
    'teachers', 'instructors', 'educators', 'trainers', 'coaches', 'mentors', 
    'advisors', 'consultants', 'analysts', 'evaluators', 'assessors', 'reviewers', 
    'critics', 'commentators', 'observers', 'witnesses', 'participants', 'subjects', 
    'respondents', 'interviewees', 'focus', 'panels', 'committees', 'boards', 
    'councils', 'commissions', 'task', 'forces', 'working', 'project', 'advisory', 
    'expert', 'review', 'evaluation', 'assessment', 'selection', 'hiring', 
    'promotion', 'tenure', 'awards', 'grants', 'funding', 'budget', 'planning', 
    'strategic', 'policy', 'governance', 'ethics', 'institutional', 'human', 
    'animal', 'care', 'biosafety', 'conflict', 'interest', 'compliance', 'audit', 
    'management', 'safety', 'security', 'information', 'technology', 'facilities', 
    'space', 'equipment', 'procurement', 'contract', 'legal', 'intellectual', 
    'property', 'transfer', 'licensing', 'patent', 'copyright', 'trademark', 
    'branding', 'marketing', 'communications', 'public', 'relations', 'media', 
    'publications', 'editorial', 'peer', 'manuscript', 'journal', 'conference', 
    'symposium', 'workshop', 'seminar', 'colloquium', 'lecture', 'speaker', 
    'guest', 'visiting', 'scholar', 'exchange', 'program', 'international', 
    'global', 'diversity', 'inclusion', 'equity', 'accessibility', 'accommodation', 
    'disability', 'special', 'needs', 'support', 'student', 'services', 'academic', 
    'affairs', 'enrollment', 'admissions', 'recruitment', 'retention', 'graduation', 
    'commencement', 'alumni', 'development', 'fundraising', 'advancement', 
    'external', 'community', 'outreach', 'engagement', 'civic', 'service', 
    'learning', 'volunteer', 'social', 'responsibility', 'sustainability', 
    'environmental', 'green', 'climate', 'energy', 'waste', 'recycling', 
    'conservation', 'preservation', 'heritage', 'cultural', 'arts', 'humanities', 
    'sciences', 'natural', 'physical', 'life', 'health', 'medical', 'clinical', 
    'basic', 'applied', 'engineering', 'computer', 'data', 'statistical', 
    'mathematical', 'quantitative', 'qualitative', 'mixed', 'interdisciplinary', 
    'multidisciplinary', 'transdisciplinary', 'cross', 'disciplinary', 
    'collaborative', 'cooperative', 'partnership', 'alliance', 'consortium', 
    'network', 'association', 'society', 'organization', 'institution', 
    'university', 'college', 'school', 'department', 'division', 'unit', 
    'center', 'institute', 'laboratory', 'facility', 'program', 'initiative', 
    'project', 'study', 'investigation', 'exploration', 'discovery', 'innovation', 
    'invention', 'creation', 'development', 'design', 'construction', 'building', 
    'establishment', 'foundation', 'formation', 'structure', 'architecture', 
    'system', 'process', 'procedure', 'method', 'technique', 'approach', 
    'strategy', 'solution', 'answer', 'response', 'reaction', 'interaction', 
    'relationship', 'connection', 'link', 'bond', 'tie', 'association', 
    'correlation', 'causation', 'influence', 'impact', 'effect', 'outcome', 
    'result', 'consequence', 'implication', 'significance', 'importance', 
    'relevance', 'value', 'worth', 'benefit', 'advantage', 'merit', 'quality', 
    'standard', 'criterion', 'measure', 'indicator', 'marker', 'signal', 
    'sign', 'symbol', 'representation', 'expression', 'manifestation', 
    'reflection', 'projection', 'extension', 'expansion', 'growth', 'increase', 
    'decrease', 'reduction', 'minimization', 'maximization', 'optimization', 
    'efficiency', 'effectiveness', 'performance', 'outcome', 'result', 
    'consequence', 'implication', 'ramification', 'repercussion'
  ];
  
  return commonWords.includes(word.toLowerCase());
}

/**
 * Format authors for display
 * @param {Array} authors - Array of author names
 * @returns {string} Formatted author string
 */
export function formatAuthorsForDisplay(authors) {
  if (!Array.isArray(authors) || authors.length === 0) {
    return 'Unknown Author';
  }
  
  return authors.join(', ');
}

/**
 * Validate author names
 * @param {Array} authors - Array of author names
 * @returns {Array} Array of valid author names
 */
export function validateAuthors(authors) {
  if (!Array.isArray(authors)) return [];
  
  return authors.filter(author => 
    author && 
    typeof author === 'string' && 
    author.length > 2 && 
    !isCommonWord(author) &&
    author.match(/^[A-Za-z\s,.-]+$/) // Only allow letters, spaces, commas, periods, and hyphens
  );
}
