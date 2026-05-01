/**
 * Default essential papers for seeding the public demo conversation.
 * Citation trees are built via the same path as production citation_tree jobs:
 * getPaperResults(title) → buildCitationTreeFromContent(selected.title | arxivId).
 */
export const DEFAULT_DEMO_ESSENTIAL_PAPERS = [
  {
    title:
      "Global, regional, and national burden of depression, 1990-2021: a decomposition and age-period-cohort analysis with projection to 2040",
    link: "https://pubmed.ncbi.nlm.nih.gov/40782921/",
    url: "https://pubmed.ncbi.nlm.nih.gov/40782921/",
    pmid: "40782921",
    year: "2025",
    source: "PubMed",
    author: "GBD / epidemiology literature",
  },
  {
    title:
      "Comprehensive age-period-cohort analysis of global pancreatitis burden and socioeconomic disparities (1990-2021)",
    link: "https://pubmed.ncbi.nlm.nih.gov/40890638/",
    url: "https://pubmed.ncbi.nlm.nih.gov/40890638/",
    pmid: "40890638",
    year: "2025",
    source: "PubMed",
    author: "Liu et al.",
  },
  {
    title:
      "Search for continuous gravitational waves from known pulsars in the first part of the fourth LIGO-Virgo-KAGRA observing run",
    link: "https://arxiv.org/abs/2501.01495",
    url: "https://arxiv.org/abs/2501.01495",
    year: "2025",
    source: "arXiv",
    author: "LIGO-Virgo-KAGRA Collaboration",
  },
  {
    title: "Thematic Analysis: Striving to Meet the Trustworthiness Criteria",
    link: "https://doi.org/10.1177/1609406917733847",
    url: "https://doi.org/10.1177/1609406917733847",
    doi: "10.1177/1609406917733847",
    year: "2017",
    source: "SAGE Open",
    author: "Nowell et al.",
  },
  {
    title:
      "Tumor Mutational Burden as an Independent Predictor of Response to Immunotherapy in Diverse Cancers",
    link: "https://doi.org/10.1158/1535-7163.mct-17-0386",
    url: "https://doi.org/10.1158/1535-7163.mct-17-0386",
    doi: "10.1158/1535-7163.mct-17-0386",
    year: "2017",
    source: "Mol Cancer Ther",
    author: "Goodman et al.",
  },
];

export const DEFAULT_DEMO_USER_QUERY = `Representative literature across global health burden analyses (depression, pancreatitis), gravitational-wave astrophysics (continuous waves from pulsars), qualitative methods (thematic analysis rigor), and oncology biomarkers (tumor mutational burden and immunotherapy). For each essential paper, explore the citation network to see how evidence and methods connect.`;
