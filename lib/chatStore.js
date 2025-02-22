// lib/chatStore.js
import { createChatStore } from "ai";

export const chatStore = createChatStore({
  api: "/api/chat",
});
