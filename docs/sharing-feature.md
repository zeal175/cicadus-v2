# Conversation Sharing Feature

## Overview

The sharing feature allows users to share their conversations with others using **Snapshot Mode**:
- Creates a read-only copy of the conversation at the time of sharing
- Recipients see exactly what was shared at that moment
- No future changes are visible to recipients
- No authentication required to view

## Architecture

### Database Schema

#### New Tables

1. **`shared_conversation_access`**
   - Tracks who has access to collaborative shared conversations
   - Fields: `conversation_id`, `shared_by_user_id`, `shared_with_user_id`, `access_token`, `can_edit`

2. **`shared_conversation_snapshots`**
   - Stores snapshot copies of conversations
   - Fields: `original_conversation_id`, `share_token`, `title`, `snapshot_data` (JSONB), `is_active`

#### Updated Tables

- **`conversations`**
  - Added: `is_shared`, `share_token`, `share_mode`, `shared_at`

### API Routes

1. **`POST /api/conversations/[conversationId]/share`**
   - Creates a snapshot share link
   - Body: `{}` (no parameters needed)
   - Returns: `{ shareToken, shareUrl, mode: 'snapshot' }`

2. **`GET /api/conversations/[conversationId]/share`**
   - Gets share status for a conversation
   - Returns: `{ isShared, shareToken, shareMode: 'snapshot', shareUrl }`

3. **`DELETE /api/conversations/[conversationId]/share`**
   - Revokes sharing for a conversation
   - Deactivates snapshot records

4. **`GET /api/shared/[token]`**
   - Accesses a shared conversation by token
   - Returns snapshot conversation data

### Frontend Components

1. **`ShareDialog`** (`components/ShareDialog.jsx`)
   - Modal dialog for creating/managing shares
   - Shows share mode selection (snapshot vs collaborative)
   - Displays share URL with copy functionality
   - Allows revoking shares

2. **`/shared/[token]`** (`app/shared/[token]/page.jsx`)
   - Public page for viewing shared conversation snapshots
   - Read-only view
   - No authentication required

### Service Functions

Added to `chatService`:
- `shareConversation(conversationId)` - Creates snapshot share
- `getShareStatus(conversationId)` - Gets share status
- `revokeShare(conversationId)` - Revokes share
- `getSharedConversation(token)` - Loads shared snapshot

## Usage Flow

### Creating a Share Link

1. User clicks "Share" button in chat header
2. ShareDialog opens showing snapshot mode explanation
3. User clicks "Create Share Link"
4. System generates share token and creates snapshot
5. Share URL is displayed and can be copied

### Accessing a Shared Conversation

1. User visits `/shared/[token]`
2. System fetches snapshot data from `shared_conversation_snapshots`
3. Messages from the snapshot are displayed
4. View is read-only (no message input)

### Revoking a Share

1. User opens ShareDialog for a shared conversation
2. Clicks "Revoke Share Link"
3. System deactivates snapshot records
4. Share link becomes invalid

## Security & Permissions

### Row Level Security (RLS)

- Users can view conversations they own
- Snapshot shares are public (anyone with token can view)
- Snapshots are read-only

### Access Control

- **Snapshot**: Read-only, no authentication required
- Anyone with the share token can view the snapshot
- Owner can revoke the share at any time

## Features

### Snapshot Mode
- ✅ Creates a frozen copy of conversation at sharing time
- ✅ Read-only access
- ✅ No authentication required
- ✅ Independent of original conversation
- ✅ Can be deactivated/revoked
- ✅ Perfect for sharing research findings, Q&A sessions, or documentation

## Future Enhancements

Potential improvements:
- [ ] Collaborative mode (live sharing with editing)
- [ ] Share expiration dates
- [ ] Share analytics (views, interactions)
- [ ] Password-protected shares
- [ ] Export shared conversations
- [ ] Multiple snapshots per conversation

## Testing

To test the feature:

1. **Create a snapshot share:**
   - Open a conversation
   - Click Share → Select "Snapshot" → Create Share Link
   - Copy the link and open in incognito/another browser
   - Verify it shows a read-only copy

2. **Revoke a share:**
   - Open ShareDialog for a shared conversation
   - Click "Revoke Share Link"
   - Verify link no longer works

## Migration

Run the migration:
```bash
# Apply the migration
npx supabase db push
# Or manually run:
# supabase/migrations/20250104000000_add_conversation_sharing.sql
```

## Notes

- Share tokens are cryptographically secure (32 characters, base64url)
- Snapshots store full conversation data in JSONB for performance
- Collaborative shares update the original conversation
- RLS policies ensure proper access control
- Share links are public URLs - consider adding password protection for sensitive conversations

