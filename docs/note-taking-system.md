# 📝 **Note-Taking System Documentation**

## 🎯 **Overview**

The Note-Taking System is a comprehensive research organization tool integrated into Cicadus v2 that enables researchers to capture, organize, and retrieve insights throughout their literature review process.

## 🏗️ **System Architecture**

### **Database Schema**

#### **1. Notes Table (`public.notes`)**
The central table for storing all research notes:

```sql
- id: UUID (Primary Key)
- user_id: UUID (Foreign Key to auth.users)
- title: TEXT (Required)
- content: TEXT (Required)
- note_type: ENUM ('general', 'paper', 'citation', 'idea', 'todo')
- paper_id: TEXT (Optional - references arXiv IDs, DOIs, etc.)
- saved_paper_id: UUID (Optional - links to saved_papers table)
- conversation_id: UUID (Optional - links to chat context)
- tags: TEXT[] (Array of tag names)
- color: TEXT (Hex color for organization)
- is_favorite: BOOLEAN
- word_count: INTEGER (Auto-calculated)
- reading_time: INTEGER (Auto-calculated in minutes)
- created_at: TIMESTAMPTZ
- updated_at: TIMESTAMPTZ
```

#### **2. Paper Annotations Table (`public.paper_annotations`)**
Stores text highlights and annotations on specific papers:

```sql
- id: UUID (Primary Key)
- user_id: UUID (Foreign Key)
- paper_id: TEXT (Required - paper identifier)
- annotation_type: ENUM ('highlight', 'note', 'bookmark', 'question')
- content: TEXT (Annotation text)
- page_number: INTEGER
- position_start: INTEGER (Character position)
- position_end: INTEGER
- selected_text: TEXT (Highlighted text)
- color: TEXT (Highlight color)
- note_id: UUID (Optional link to notes table)
- created_at: TIMESTAMPTZ
- updated_at: TIMESTAMPTZ
```

#### **3. Reading Progress Table (`public.reading_progress`)**
Tracks reading status and progress for papers:

```sql
- id: UUID (Primary Key)
- user_id: UUID (Foreign Key)
- paper_id: TEXT (Required)
- status: ENUM ('to_read', 'reading', 'completed', 'skipped')
- priority: INTEGER (1-5, 1=highest)
- pages_read: INTEGER
- total_pages: INTEGER
- progress_percentage: INTEGER (0-100)
- reading_time_minutes: INTEGER
- estimated_time_minutes: INTEGER
- last_read_at: TIMESTAMPTZ
- started_reading_at: TIMESTAMPTZ
- completed_at: TIMESTAMPTZ
- created_at: TIMESTAMPTZ
- updated_at: TIMESTAMPTZ
```

#### **4. Note Tags Table (`public.note_tags`)**
Manages user-defined tags with usage tracking:

```sql
- id: UUID (Primary Key)
- user_id: UUID (Foreign Key)
- name: TEXT (Required, unique per user)
- color: TEXT (Hex color)
- description: TEXT
- usage_count: INTEGER (Auto-updated)
- created_at: TIMESTAMPTZ
- updated_at: TIMESTAMPTZ
```

#### **5. Research Projects Table (`public.research_projects`)**
Organizes research into projects:

```sql
- id: UUID (Primary Key)
- user_id: UUID (Foreign Key)
- name: TEXT (Required)
- description: TEXT
- status: ENUM ('active', 'completed', 'on_hold', 'archived')
- start_date: DATE
- end_date: DATE
- tags: TEXT[]
- color: TEXT
- total_papers: INTEGER
- papers_read: INTEGER
- notes_count: INTEGER
- created_at: TIMESTAMPTZ
- updated_at: TIMESTAMPTZ
```

#### **6. Project Papers Junction Table (`public.project_papers`)**
Links papers to research projects:

```sql
- id: UUID (Primary Key)
- project_id: UUID (Foreign Key)
- paper_id: TEXT (Required)
- user_id: UUID (Foreign Key)
- relevance_score: INTEGER (1-5)
- paper_role: ENUM ('primary', 'secondary', 'reference', 'background')
- added_at: TIMESTAMPTZ
```

## 🔧 **API Endpoints**

### **Notes API (`/api/notes`)**

#### **GET /api/notes**
Retrieve user's notes with advanced filtering:

**Query Parameters:**
- `type`: Filter by note type ('general', 'paper', 'citation', 'idea', 'todo', 'all')
- `paperId`: Filter notes for specific paper
- `projectId`: Filter notes by research project
- `tags`: Comma-separated list of tags
- `search`: Search in title and content
- `limit`: Number of notes to return (default: 50)
- `offset`: Pagination offset (default: 0)
- `sortBy`: Sort field (default: 'created_at')
- `sortOrder`: 'asc' or 'desc' (default: 'desc')

**Response:**
```json
{
  "notes": [...],
  "pagination": {
    "total": 150,
    "limit": 50,
    "offset": 0,
    "hasMore": true
  }
}
```

#### **POST /api/notes**
Create a new note:

**Request Body:**
```json
{
  "title": "Key Insights from Paper X",
  "content": "This paper introduces...",
  "note_type": "paper",
  "paper_id": "2402.17193",
  "tags": ["machine-learning", "nlp"],
  "color": "#6366f1",
  "is_favorite": false
}
```

#### **PUT /api/notes**
Update an existing note:

**Request Body:**
```json
{
  "id": "note-uuid",
  "title": "Updated title",
  "is_favorite": true
}
```

#### **DELETE /api/notes?id={noteId}**
Delete a note.

### **Annotations API (`/api/annotations`)**

#### **GET /api/annotations**
Retrieve annotations for papers:

**Query Parameters:**
- `paperId`: Filter by specific paper
- `type`: Filter by annotation type
- `limit`: Results limit
- `offset`: Pagination offset

#### **POST /api/annotations**
Create text annotation:

**Request Body:**
```json
{
  "paper_id": "2402.17193",
  "annotation_type": "highlight",
  "selected_text": "This novel approach...",
  "content": "Important methodology insight",
  "page_number": 5,
  "position_start": 1240,
  "position_end": 1280,
  "color": "#fbbf24"
}
```

### **Tags API (`/api/tags`)**

#### **GET /api/tags**
Retrieve user's tags sorted by usage:

**Query Parameters:**
- `search`: Search tag names
- `limit`: Results limit

#### **POST /api/tags**
Create new tag:

**Request Body:**
```json
{
  "name": "deep-learning",
  "color": "#059669",
  "description": "Papers related to deep learning techniques"
}
```

## 🎨 **Frontend Components**

### **NoteTakingPanel Component**
The main note-taking interface with features:

- **Search & Filter**: Real-time search across notes
- **Type Filtering**: Filter by note type (papers, ideas, todos, etc.)
- **Rich Note Creation**: Form with type selection, color coding, and tagging
- **Note Management**: Edit, delete, favorite notes
- **Tag Management**: Add/remove tags with auto-completion
- **Integration**: Links to papers, saved papers, and conversations

**Usage:**
```jsx
<NoteTakingPanel
  paperId="2402.17193"
  savedPaperId="uuid"
  conversationId="uuid"
  onNoteCreated={(note) => console.log('Created:', note)}
/>
```

### **Integration Points**

#### **1. Chat Interface**
- **Side Panel**: Accessible via "Research Notes" button in sidebar
- **Context Linking**: Notes automatically link to current conversation
- **Real-time Updates**: Notes update without page refresh

#### **2. Citation Graph**
- **Paper-specific Notes**: Filter notes by paper when viewing citation trees
- **Quick Note Creation**: Add notes directly from paper details

#### **3. Saved Papers**
- **Research Organization**: Link notes to saved paper collections
- **Progress Tracking**: Monitor reading progress and note-taking activity

## 🔄 **Advanced Features**

### **1. Automatic Metadata Calculation**
- **Word Count**: Auto-calculated on save/update
- **Reading Time**: Estimated based on 200 words/minute
- **Tag Usage Tracking**: Automatic usage count updates

### **2. Smart Tagging System**
- **Auto-suggestion**: Suggests existing tags while typing
- **Usage Analytics**: Shows most used tags first
- **Color Coding**: Visual organization with customizable colors

### **3. Full-Text Search**
- **Content Search**: Search across note titles and content
- **Tag Search**: Find notes by tag combinations
- **Cross-Reference**: Search notes related to specific papers

### **4. Data Relationships**
- **Paper Linking**: Connect notes to papers via arXiv IDs, DOIs
- **Conversation Context**: Link notes to chat conversations
- **Project Organization**: Group notes under research projects

## 🔒 **Security & Privacy**

### **Row Level Security (RLS)**
All tables implement RLS policies ensuring users can only access their own data:

```sql
CREATE POLICY "Users can view their own notes" ON public.notes
    FOR SELECT USING (auth.uid() = user_id);
```

### **Authentication**
- **JWT-based**: Uses Supabase Auth with JWT tokens
- **Route Protection**: API endpoints require valid authentication
- **User Isolation**: Complete data isolation between users

## 📊 **Performance Optimizations**

### **Database Indexes**
Optimized indexes for common query patterns:

```sql
CREATE INDEX idx_notes_user_id ON public.notes(user_id);
CREATE INDEX idx_notes_paper_id ON public.notes(paper_id);
CREATE INDEX idx_notes_created_at ON public.notes(created_at DESC);
CREATE INDEX idx_notes_tags ON public.notes USING GIN(tags);
```

### **Frontend Optimizations**
- **Lazy Loading**: Notes load on demand with pagination
- **Real-time Updates**: Efficient state management
- **Debounced Search**: Optimized search with debouncing

## 🚀 **Usage Workflow**

### **1. Basic Note-Taking**
1. Click "Research Notes" in sidebar
2. Click "New Note" button
3. Select note type and color
4. Add title, content, and tags
5. Save note

### **2. Paper-Specific Notes**
1. View a paper in citation graph
2. Open notes panel
3. Notes automatically filter to current paper
4. Create context-specific notes

### **3. Research Organization**
1. Create research projects
2. Add papers to projects
3. Take notes within project context
4. Track reading progress

### **4. Advanced Search**
1. Use search bar in notes panel
2. Filter by type, tags, or content
3. Sort by date, relevance, or favorites
4. Export or share note collections

## 🔮 **Future Enhancements**

### **Planned Features**
- **Export Capabilities**: Export notes to Markdown, PDF, BibTeX
- **Collaborative Notes**: Share notes with team members
- **AI-Powered Insights**: Automatic note summarization and insights
- **Integration Expansions**: Connect to Mendeley, Zotero, EndNote
- **Advanced Analytics**: Note-taking patterns and research progress tracking

## 🛠️ **Technical Integration**

### **Adding to Existing Components**
The note-taking system integrates seamlessly with existing components:

```jsx
// In paper detail views
<NoteTakingPanel paperId={paper.id} />

// In saved papers
<NoteTakingPanel savedPaperId={savedPaper.id} />

// In chat interface
<NoteTakingPanel conversationId={conversation.id} />
```

### **Database Migration**
Run the migration to create all necessary tables:

```bash
# Apply the migration
psql -f supabase/migrations/20241220000000_create_notes_system.sql
```

This comprehensive note-taking system transforms Cicadus v2 into a powerful research organization platform, enabling researchers to capture insights, track progress, and maintain organized knowledge throughout their literature review process. 