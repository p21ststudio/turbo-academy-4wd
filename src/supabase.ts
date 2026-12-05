import { createClient, SupabaseClient, User } from '@supabase/supabase-js';

function stripQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizeSupabaseUrl(raw: string): string | null {
  const cleaned = stripQuotes(raw);
  if (!cleaned || !/^https?:\/\//i.test(cleaned)) return null;

  try {
    const parsed = new URL(cleaned);
    const host = parsed.hostname.toLowerCase();

    // Auto-convert accidentally pasted Supabase Dashboard URLs to Project API URL
    if (host === 'supabase.com' || host === 'app.supabase.com') {
      const match = parsed.pathname.match(/\/project\/([a-z0-9]{10,32})/i);
      return match ? `https://${match[1].toLowerCase()}.supabase.co` : null;
    }

    // Reject Management API or frontend hosting domains accidentally pasted as Supabase URL
    if (
      host === 'api.supabase.com' ||
      host.endsWith('.run.app') ||
      host.endsWith('.pages.dev') ||
      host.endsWith('.vercel.app') ||
      (typeof window !== 'undefined' && parsed.host === window.location.host)
    ) {
      return null;
    }

    // Strip any accidental path like /rest/v1 or /auth/v1 and keep only the clean origin
    return parsed.origin;
  } catch {
    return null;
  }
}

function normalizeSupabaseKey(raw: string): string | null {
  const cleaned = stripQuotes(raw);
  if (
    !cleaned ||
    cleaned.startsWith('http') ||
    cleaned.startsWith('MY_') ||
    cleaned.startsWith('YOUR_') ||
    cleaned.length < 20
  ) {
    return null;
  }
  return cleaned;
}

const supabaseUrl = normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL || '');
const supabaseAnonKey = normalizeSupabaseKey(import.meta.env.VITE_SUPABASE_ANON_KEY || '');

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: true,
        },
        realtime: {
          params: {
            eventsPerSecond: 20,
          },
        },
      })
    : null;

export type SupabaseAuthUser = User;

export function getDisplayNameFromAuthUser(user: User): string {
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const candidate =
    meta.full_name ||
    meta.name ||
    meta.preferred_username ||
    (user.email ? user.email.split('@')[0] : null);
  return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : 'Racer Kid';
}

export async function signInWithGoogle() {
  if (!supabase) {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
      queryParams: {
        prompt: 'select_account',
      },
    },
  });
  if (error) throw error;
  return data;
}

export async function signOutUser() {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}
