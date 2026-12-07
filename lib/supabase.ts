import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// The app's Supabase project, used by the officer portal in the browser. Only the publishable key
// lives here: every read is limited by row-level security and every change goes through the app's
// own permission-checked database functions, the same ones the app calls.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabaseConfigured = Boolean(url && key);

let client: SupabaseClient | null = null;

/** The one browser client; null when the env vars aren't set (the portal then runs on sample data). */
export function supabase(): SupabaseClient | null {
  if (!supabaseConfigured) return null;
  if (!client) client = createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "cr-portal-auth" } });
  return client;
}

let links: SupabaseClient | null = null;

/**
 * The client the email-link page (/auth/confirm) uses. It keeps its session in memory only and
 * never reads the address bar by itself: confirming an email or setting a new password must not
 * leave a signed-in session behind in this browser, or sign the portal in as someone else.
 */
export function linkClient(): SupabaseClient | null {
  if (!supabaseConfigured) return null;
  if (!links) {
    links = createClient(url!, key!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "cr-auth-link" },
    });
  }
  return links;
}
