/**
 * Single allowlisted conversation served at `/demo/[conversationId]` without auth.
 * Populate this row in Supabase with the demo messages (research + citation trees in JSON content).
 */
export const PUBLIC_DEMO_CONVERSATION_ID = "1802c37f-1b20-4d3f-a2ca-046d70b20aa9";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isAllowlistedPublicDemoId(id) {
  return (
    typeof id === "string" &&
    UUID_RE.test(id) &&
    id.toLowerCase() === PUBLIC_DEMO_CONVERSATION_ID.toLowerCase()
  );
}
