import { PWA } from "../platform";

/** Public values, set at build time (the deploy workflow). The key is the project's publishable key. */
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY;
export const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY;

/** Cloud sync is on in the standalone build when the project is configured. */
export const CLOUD = PWA && !!SUPABASE_URL && !!SUPABASE_KEY;
