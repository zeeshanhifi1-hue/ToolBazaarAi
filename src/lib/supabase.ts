import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  isLikelyServiceRoleKey,
  isValidSupabaseUrl,
} from '../utils/supabaseSetupLogic';

const env = import.meta.env as Record<string, string | undefined>;

const initialUrl = (
  env.NEXT_PUBLIC_SUPABASE_URL ||
  env.VITE_SUPABASE_URL ||
  ''
).trim();

const initialPublishableKey = (
  env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();

function createConfiguredClient(url: string, key: string): SupabaseClient | null {
  const cleanUrl = url.trim();
  const cleanKey = key.trim();
  if (!isValidSupabaseUrl(cleanUrl) || !cleanKey || isLikelyServiceRoleKey(cleanKey)) {
    return null;
  }
  return createClient(cleanUrl, cleanKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  });
}

export let supabase: SupabaseClient | null = createConfiguredClient(
  initialUrl,
  initialPublishableKey
);
export let isSupabaseConfigured: boolean = Boolean(supabase);

/**
 * Hydrates the browser Supabase client from runtime public config when env vars
 * are injected at runtime (e.g., container deployment) rather than Vite build time.
 * Rejects invalid URLs and blocks any privileged service_role/secret key.
 */
export function initSupabaseRuntimeConfig(url: string, publishableKey: string): boolean {
  if (supabase && isSupabaseConfigured) return true;
  const nextClient = createConfiguredClient(url, publishableKey);
  if (!nextClient) return false;
  supabase = nextClient;
  isSupabaseConfigured = true;
  return true;
}
