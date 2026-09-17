const __vite_import_meta_env__ = {};
const DEFAULT_API_BASE = typeof import.meta !== "undefined" && __vite_import_meta_env__?.VITE_CICADUS_API_BASE ? undefined                                      : "http://localhost:3000";
const APP_BASE = typeof import.meta !== "undefined" && __vite_import_meta_env__?.VITE_CICADUS_APP_BASE ? undefined                                      : DEFAULT_API_BASE;
const STORAGE_KEYS = {
  accessToken: "cicadus_access_token",
  refreshToken: "cicadus_refresh_token",
  expiresAt: "cicadus_expires_at",
  userEmail: "cicadus_user_email",
  apiBase: "cicadus_api_base"
};

export { APP_BASE as A, DEFAULT_API_BASE as D, STORAGE_KEYS as S };
