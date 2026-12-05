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

let activeUrl = initialUrl;
let activeKey = initialPublishableKey;

export let supabase: SupabaseClient | null = createConfiguredClient(
  initialUrl,
  initialPublishableKey
);
export let isSupabaseConfigured: boolean = Boolean(supabase);

/**
 * Hydrates or updates the browser Supabase client from runtime public config
 * (e.g., container deployment or freshly completed installation wizard).
 * Rejects invalid URLs and blocks any privileged service_role/secret key.
 */
export function initSupabaseRuntimeConfig(url: string, publishableKey: string): boolean {
  const cleanUrl = url.trim();
  const cleanKey = publishableKey.trim();
  if (supabase && isSupabaseConfigured && activeUrl === cleanUrl && activeKey === cleanKey) {
    return true;
  }
  const nextClient = createConfiguredClient(cleanUrl, cleanKey);
  if (!nextClient) return false;
  activeUrl = cleanUrl;
  activeKey = cleanKey;
  supabase = nextClient;
  isSupabaseConfigured = true;
  return true;
}
