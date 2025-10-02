import { createClient } from '@supabase/supabase-js';
import { searchSemanticScholar } from './paper_search/semanticScholar.js';
import { searchCrossref } from './paper_search/crossref.js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export class OrcidSyncService {
  constructor() {
    this.taxonomyCache = new Map();
  }

  async loadTaxonomy() {
    if (this.taxonomyCache.size === 0) {
      const { data: topics } = await supabase
        .from('taxonomy_topics')
        .select('id, slug, name, synonyms');
      
      const { data: skills } = await supabase
        .from('taxonomy_skills')
        .select('id, slug, name, synonyms');

      topics?.forEach(topic => {
        this.taxonomyCache.set(topic.name.toLowerCase(), topic);
        // Also cache synonyms
        if (topic.synonyms) {
          topic.synonyms.forEach(synonym => {
            this.taxonomyCache.set(synonym.toLowerCase(), topic);
          });
        }
      });

      skills?.forEach(skill => {
        this.taxonomyCache.set(skill.name.toLowerCase(), skill);
        // Also cache synonyms
        if (skill.synonyms) {
          skill.synonyms.forEach(synonym => {
            this.taxonomyCache.set(synonym.toLowerCase(), skill);
          });
        }
      });
    }
  }

  async searchOrcidPublications(orcid) {
    try {
      // Search Semantic Scholar for ORCID
      const semanticResults = await searchSemanticScholar(`orcid:${orcid}`);
      
      // Search Crossref for ORCID
      const crossrefResults = await searchCrossref(`orcid:${orcid}`);
      
      // Combine and deduplicate results
      const allResults = [...semanticResults, ...crossrefResults];
      const uniqueResults = this.deduplicatePublications(allResults);
      
      return uniqueResults;
    } catch (error) {
      console.error('Error searching ORCID publications:', error);
      return [];
    }
  }

  deduplicatePublications(publications) {
    const seen = new Set();
    return publications.filter(pub => {
      const key = pub.doi || pub.title;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  async mapKeywordsToTopics(keywords, title, abstract) {
    await this.loadTaxonomy();
    
    const text = `${title || ''} ${abstract || ''} ${keywords?.join(' ') || ''}`.toLowerCase();
    const matchedTopics = new Set();
    
    // Check for exact matches and synonyms
    for (const [key, topic] of this.taxonomyCache.entries()) {
      if (text.includes(key)) {
        matchedTopics.add(topic.id);
      }
    }
    
    return Array.from(matchedTopics);
  }

  async syncPublications(orcid, labId) {
    try {
      console.log(`Syncing publications for ORCID: ${orcid}, Lab: ${labId}`);
      
      // Search for publications
      const publications = await this.searchOrcidPublications(orcid);
      console.log(`Found ${publications.length} publications`);
      
      let insertedCount = 0;
      let updatedCount = 0;
      const labTopics = new Map();
      
      for (const pub of publications) {
        // Map to topics
        const topicIds = await this.mapKeywordsToTopics(
          pub.fieldsOfStudy || [],
          pub.title,
          pub.abstract
        );
        
        // Prepare publication data
        const pubData = {
          lab_id: labId,
          doi: pub.doi,
          title: pub.title || 'Untitled',
          abstract: pub.abstract || '',
          year: pub.year || new Date().getFullYear(),
          sources: {
            semantic_scholar: pub.paperId ? true : false,
            crossref: pub.doi ? true : false
          },
          topics: topicIds
        };
        
        // Upsert publication
        const { data: existingPub, error: selectError } = await supabase
          .from('lab_publications')
          .select('id')
          .eq('lab_id', labId)
          .eq('doi', pub.doi)
          .single();
        
        if (selectError && selectError.code !== 'PGRST116') {
          console.error('Error checking existing publication:', selectError);
          continue;
        }
        
        if (existingPub) {
          // Update existing
          const { error: updateError } = await supabase
            .from('lab_publications')
            .update(pubData)
            .eq('id', existingPub.id);
          
          if (updateError) {
            console.error('Error updating publication:', updateError);
            continue;
          }
          updatedCount++;
        } else {
          // Insert new
          const { error: insertError } = await supabase
            .from('lab_publications')
            .insert(pubData);
          
          if (insertError) {
            console.error('Error inserting publication:', insertError);
            continue;
          }
          insertedCount++;
        }
        
        // Track topics for lab
        topicIds.forEach(topicId => {
          const current = labTopics.get(topicId) || 0;
          labTopics.set(topicId, current + 1);
        });
      }
      
      // Update lab topics with confidence scores
      for (const [topicId, count] of labTopics.entries()) {
        const confidence = Math.min(5, Math.max(1, Math.ceil(count / 2))); // Scale 1-5
        
        const { error: upsertError } = await supabase
          .from('lab_topics')
          .upsert({
            lab_id: labId,
            topic_id: topicId,
            confidence
          });
        
        if (upsertError) {
          console.error('Error upserting lab topic:', upsertError);
        }
      }
      
      return {
        inserted: insertedCount,
        updated: updatedCount,
        total: publications.length,
        topics: Array.from(labTopics.keys())
      };
      
    } catch (error) {
      console.error('Error syncing publications:', error);
      throw error;
    }
  }
}

export const orcidSyncService = new OrcidSyncService();

