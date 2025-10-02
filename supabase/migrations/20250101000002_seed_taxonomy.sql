-- Seed curated taxonomy for UBC Research Match MVP
-- Topics and skills relevant to medical school and graduate research

-- Insert research topics
INSERT INTO taxonomy_topics (slug, name, synonyms) VALUES
('cancer-biology', 'Cancer Biology', '["oncology", "tumor biology", "carcinogenesis", "metastasis"]'),
('neuroscience', 'Neuroscience', '["brain research", "neural circuits", "neurodegeneration", "cognitive science"]'),
('immunology', 'Immunology', '["immune system", "autoimmunity", "immunotherapy", "inflammation"]'),
('genetics', 'Genetics', '["genomics", "gene expression", "heredity", "molecular genetics"]'),
('cell-biology', 'Cell Biology', '["cellular processes", "organelles", "cell division", "apoptosis"]'),
('microbiology', 'Microbiology', '["bacteria", "viruses", "pathogens", "microbial ecology"]'),
('biochemistry', 'Biochemistry', '["protein structure", "enzymes", "metabolism", "molecular biology"]'),
('pharmacology', 'Pharmacology', '["drug discovery", "pharmacokinetics", "therapeutics", "drug interactions"]'),
('public-health', 'Public Health', '["epidemiology", "health policy", "population health", "health disparities"]'),
('clinical-research', 'Clinical Research', '["clinical trials", "patient studies", "medical research", "translational research"]'),
('data-science', 'Data Science', '["statistical analysis", "machine learning", "bioinformatics", "computational biology"]'),
('environmental-health', 'Environmental Health', '["environmental toxins", "climate health", "occupational health", "environmental exposure"]');

-- Insert research skills
INSERT INTO taxonomy_skills (slug, name, synonyms) VALUES
('crispr', 'CRISPR', '["gene editing", "CRISPR-Cas9", "genome editing", "gene modification"]'),
('qpcr', 'qPCR', '["quantitative PCR", "real-time PCR", "RT-qPCR", "quantitative polymerase chain reaction"]'),
('r-programming', 'R Programming', '["R language", "R statistical software", "RStudio", "statistical computing"]'),
('python', 'Python', '["Python programming", "data analysis", "scientific computing", "programming"]'),
('redcap', 'REDCap', '["research data capture", "electronic data capture", "EDC", "clinical data management"]'),
('cell-culture', 'Cell Culture', '["tissue culture", "cell lines", "primary cells", "cell maintenance"]'),
('microscopy', 'Microscopy', '["fluorescence microscopy", "confocal microscopy", "light microscopy", "imaging"]'),
('flow-cytometry', 'Flow Cytometry', '["FACS", "cell sorting", "fluorescence activated cell sorting", "cytometry"]'),
('western-blot', 'Western Blot', '["protein analysis", "immunoblotting", "protein detection", "gel electrophoresis"]'),
('elisa', 'ELISA', '["enzyme-linked immunosorbent assay", "protein quantification", "immunoassay", "protein detection"]'),
('pcr', 'PCR', '["polymerase chain reaction", "DNA amplification", "molecular biology", "genetic analysis"]'),
('statistical-analysis', 'Statistical Analysis', '["biostatistics", "data analysis", "statistical modeling", "hypothesis testing"]'),
('literature-review', 'Literature Review', '["systematic review", "research synthesis", "evidence synthesis", "literature analysis"]'),
('data-visualization', 'Data Visualization', '["graphing", "charts", "plots", "scientific figures"]'),
('lab-safety', 'Lab Safety', '["biosafety", "chemical safety", "laboratory protocols", "safety training"]'),
('animal-research', 'Animal Research', '["animal models", "in vivo studies", "animal care", "animal ethics"]'),
('clinical-trials', 'Clinical Trials', '["human subjects research", "clinical study design", "patient recruitment", "trial management"]'),
('bioinformatics', 'Bioinformatics', '["computational biology", "genomic analysis", "sequence analysis", "computational tools"]'),
('grant-writing', 'Grant Writing', '["research proposals", "funding applications", "scientific writing", "proposal development"]'),
('presentation-skills', 'Presentation Skills', '["scientific presentations", "poster presentations", "oral presentations", "communication"]');

