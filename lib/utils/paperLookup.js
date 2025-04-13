let sessionPaperCache = [];

export function cachePapers(papers = []) {
  sessionPaperCache = papers;
}

export async function getSessionPaperByIndexOrTitle({ index, title }) {
  if (!sessionPaperCache.length) return null;

  if (index) {
    const idx = parseInt(index) - 1;
    return sessionPaperCache[idx] || null;
  }

  if (title) {
    const lower = title.toLowerCase();
    return sessionPaperCache.find(p =>
      p.title?.toLowerCase().includes(lower)
    );
  }

  return null;
}
