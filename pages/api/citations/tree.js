export default async function handler(req, res) {
  try {
    const { id, title } = req.query;
    
    // Validate arXiv ID
    if (!id || !/^\d{4}\.\d{4,5}(?:v\d+)?$/.test(id)) {
      throw new Error('Invalid arXiv ID format');
    }

    const tree = await buildCitationTree(id);
    if (!tree) {
      throw new Error('Failed to build citation tree');
    }

    res.status(200).json(tree);
  } catch (error) {
    console.error('API Error:', error);
    res.status(400).json({ error: error.message });
  }
} 