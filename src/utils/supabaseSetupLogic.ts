export const REQUIRED_SUPABASE_TABLES = [
  'site_settings',
  'admin_accounts',
  'categories',
  'banners',
  'tools',
  'profiles',
  'orders',
  'product_accounts',
  'payment_gateways',
  'notifications',
  'product_reviews',
] as const;

export type RequiredSupabaseTable = (typeof REQUIRED_SUPABASE_TABLES)[number];

export type SystemSetupStatus =
  | 'missing_env'
  | 'connection_error'
  | 'missing_tables'
  | 'ready';

export type TableProbeOutcome = 'ok' | 'missing_table' | 'connection_error';

export interface SupabaseEnvCheck {
  supabaseUrl: boolean;
  supabasePublishableKey: boolean;
  supabaseServiceRoleKey: boolean;
  publishableKeyLeaksSecret: boolean;
}

export interface TableStatusItem {
  name: RequiredSupabaseTable;
  exists: boolean;
}

export interface SystemStatusPayload {
  status: SystemSetupStatus;
  env: SupabaseEnvCheck;
  tables: TableStatusItem[];
  missingTables: RequiredSupabaseTable[];
  createdTableCount: number;
  totalTableCount: number;
  hasAdminAccount: boolean;
  errorMessage?: string;
  schemaSql?: string;
  publicConfig?: {
    url: string;
    publishableKey: string;
  };
}

/**
 * Validates that a Supabase URL is strictly an HTTPS *.supabase.co origin
 * without credentials, query parameters, or private loopback hosts.
 */
export function isValidSupabaseUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 200) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.search || parsed.hash) return false;
    if (parsed.pathname !== '/' && parsed.pathname !== '') return false;
    return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.supabase\.co$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Detects if a key appears to be a privileged Supabase service_role or secret key.
 * Used to block accidental exposure of server-only keys in NEXT_PUBLIC_* browser variables.
 */
export function isLikelyServiceRoleKey(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;

  // New Supabase secret key format
  if (/^sb_secret_/i.test(trimmed)) {
    return true;
  }

  // Legacy JWT format: header.payload.signature
  const parts = trimmed.split('.');
  if (parts.length === 3 && parts[1]) {
    try {
      const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
      const decoded =
        typeof Buffer !== 'undefined'
          ? Buffer.from(padded, 'base64').toString('utf8')
          : atob(padded);
      const payload = JSON.parse(decoded) as { role?: unknown };
      if (typeof payload.role === 'string' && payload.role.toLowerCase() === 'service_role') {
        return true;
      }
    } catch {
      // Non-JWT or malformed payload — not detected as a service_role JWT
    }
  }

  return false;
}

/**
 * Classifies a PostgREST / Supabase table probe error into:
 * - 'ok': table exists and is reachable
 * - 'missing_table': Supabase connected, but this table has not been created yet
 * - 'connection_error': wrong URL, invalid service role key, or network outage
 */
export function classifySupabaseTableProbeError(
  error: {
    code?: string | null;
    message?: string | null;
    details?: string | null;
    hint?: string | null;
    status?: number | null;
  } | null
): TableProbeOutcome {
  if (!error) return 'ok';

  const code = String(error.code || '').trim().toUpperCase();
  const msg = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`.toLowerCase();

  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    /does not exist/i.test(msg) ||
    /could not find the table/i.test(msg) ||
    /in the schema cache/i.test(msg)
  ) {
    return 'missing_table';
  }

  return 'connection_error';
}

export function evaluateSystemSetupState(input: {
  supabaseUrl: string;
  supabasePublishableKey: string;
  supabaseServiceRoleKey: string;
  tableOutcomes: Partial<Record<RequiredSupabaseTable, TableProbeOutcome>> | null;
  hasAdminAccount: boolean;
  connectionErrorMessage?: string;
}): Omit<SystemStatusPayload, 'schemaSql' | 'publicConfig'> {
  const urlValid = isValidSupabaseUrl(input.supabaseUrl);
  const pubKeyTrimmed = input.supabasePublishableKey.trim();
  const svcKeyTrimmed = input.supabaseServiceRoleKey.trim();
  const publishableKeyLeaksSecret = isLikelyServiceRoleKey(pubKeyTrimmed);

  const env: SupabaseEnvCheck = {
    supabaseUrl: urlValid,
    supabasePublishableKey: Boolean(pubKeyTrimmed) && !publishableKeyLeaksSecret,
    supabaseServiceRoleKey: Boolean(svcKeyTrimmed),
    publishableKeyLeaksSecret,
  };

  const totalTableCount = REQUIRED_SUPABASE_TABLES.length;

  if (!env.supabaseUrl || !env.supabasePublishableKey || !env.supabaseServiceRoleKey) {
    return {
      status: 'missing_env',
      env,
      tables: REQUIRED_SUPABASE_TABLES.map((name) => ({ name, exists: false })),
      missingTables: [...REQUIRED_SUPABASE_TABLES],
      createdTableCount: 0,
      totalTableCount,
      hasAdminAccount: false,
      errorMessage: publishableKeyLeaksSecret
        ? 'Security Warning: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY contains a secret/service_role key. Replace it with your public anon/publishable key.'
        : undefined,
    };
  }

  if (!input.tableOutcomes) {
    return {
      status: 'connection_error',
      env,
      tables: REQUIRED_SUPABASE_TABLES.map((name) => ({ name, exists: false })),
      missingTables: [...REQUIRED_SUPABASE_TABLES],
      createdTableCount: 0,
      totalTableCount,
      hasAdminAccount: false,
      errorMessage:
        input.connectionErrorMessage ||
        'Could not connect to your Supabase project. Check NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.',
    };
  }

  let hasConnectionFailure = false;
  const tables: TableStatusItem[] = [];
  const missingTables: RequiredSupabaseTable[] = [];

  for (const name of REQUIRED_SUPABASE_TABLES) {
    const outcome = input.tableOutcomes[name] ?? 'connection_error';
    if (outcome === 'connection_error') {
      hasConnectionFailure = true;
      tables.push({ name, exists: false });
      missingTables.push(name);
    } else if (outcome === 'missing_table') {
      tables.push({ name, exists: false });
      missingTables.push(name);
    } else {
      tables.push({ name, exists: true });
    }
  }

  const createdTableCount = totalTableCount - missingTables.length;

  if (hasConnectionFailure && createdTableCount === 0) {
    return {
      status: 'connection_error',
      env,
      tables,
      missingTables,
      createdTableCount: 0,
      totalTableCount,
      hasAdminAccount: false,
      errorMessage:
        input.connectionErrorMessage ||
        'Supabase authentication or connection failed. Verify your Project URL and SUPABASE_SERVICE_ROLE_KEY.',
    };
  }

  if (missingTables.length > 0) {
    return {
      status: 'missing_tables',
      env,
      tables,
      missingTables,
      createdTableCount,
      totalTableCount,
      hasAdminAccount: false,
    };
  }

  return {
    status: 'ready',
    env,
    tables,
    missingTables: [],
    createdTableCount: totalTableCount,
    totalTableCount,
    hasAdminAccount: Boolean(input.hasAdminAccount),
  };
}
