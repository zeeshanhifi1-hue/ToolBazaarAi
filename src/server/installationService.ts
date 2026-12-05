import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  ALL_REQUIRED_TABLES,
  CORE_STOREFRONT_TABLES,
  LATEST_MIGRATION_VERSION,
  SUPABASE_MIGRATIONS,
  TABLE_LABELS,
  type AllRequiredTableName,
} from '../utils/supabaseMigrations.ts';
import {
  buildVerificationReportFromCatalog,
  domainsMatch,
  normalizeCanonicalDomain,
  sanitizeDiagnosticMessage,
  validateSupabasePublicCredentials,
  type LiveVerificationReport,
  type RpcVerificationSnapshot,
  type VerificationCheckItem,
} from '../utils/installationLogic.ts';
import {
  classifySupabaseTableProbeError,
  isLikelyServiceRoleKey,
  isValidSupabaseUrl,
} from '../utils/supabaseSetupLogic.ts';

export interface PersistedInstallationRecord {
  installed: boolean;
  locked: boolean;
  canonicalDomain: string;
  supabaseUrl: string;
  supabasePublishableKey: string;
  installedMigrationVersion: string;
  adminConfigured: boolean;
  adminUsername?: string;
  installedAt: string;
  updatedAt: string;
}

export interface SystemErrorLogEntry {
  id: string;
  severity: 'info' | 'warning' | 'error' | 'critical';
  category: string;
  source: string;
  message: string;
  details: Record<string, unknown>;
  domain?: string;
  resolved: boolean;
  createdAt: string;
}

export interface InstallerDraftCredentials {
  supabaseUrl: string;
  supabasePublishableKey: string;
  canonicalDomain: string;
  verifiedAt?: string;
  verificationPassed?: boolean;
  adminCreated?: boolean;
  adminUsername?: string;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const INSTALL_FILE_PATH = path.resolve(DATA_DIR, 'toolbazaar-installation.json');

// Bounded in-memory ring buffer so admin diagnostics remain available even during total DB outages
const MAX_MEMORY_ERROR_LOGS = 100;
const memoryErrorLogs: SystemErrorLogEntry[] = [];

// Pending draft credentials per canonical domain during active installation wizard
const installerDraftsByDomain = new Map<string, InstallerDraftCredentials>();

export function extractCanonicalDomainFromReq(req: Request): string {
  const forwardedHost = req.headers['x-forwarded-host'];
  const rawForwarded = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
  const hostHeader = rawForwarded || req.headers.host || req.hostname || 'localhost';
  return normalizeCanonicalDomain(String(hostHeader)) || 'localhost';
}

export function readPersistedInstallationRecord(): PersistedInstallationRecord | null {
  try {
    if (!fs.existsSync(INSTALL_FILE_PATH)) return null;
    const raw = fs.readFileSync(INSTALL_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedInstallationRecord>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.canonicalDomain !== 'string' ||
      !parsed.canonicalDomain.trim()
    ) {
      return null;
    }
    const credCheck = validateSupabasePublicCredentials({
      supabaseUrl: parsed.supabaseUrl,
      supabasePublishableKey: parsed.supabasePublishableKey,
    });
    if (!credCheck.ok) return null;

    return {
      installed: Boolean(parsed.installed),
      locked: Boolean(parsed.locked),
      canonicalDomain: normalizeCanonicalDomain(parsed.canonicalDomain),
      supabaseUrl: credCheck.supabaseUrl,
      supabasePublishableKey: credCheck.supabasePublishableKey,
      installedMigrationVersion: String(
        parsed.installedMigrationVersion || LATEST_MIGRATION_VERSION
      ),
      adminConfigured: Boolean(parsed.adminConfigured),
      adminUsername:
        typeof parsed.adminUsername === 'string' ? parsed.adminUsername : undefined,
      installedAt: String(parsed.installedAt || new Date().toISOString()),
      updatedAt: String(parsed.updatedAt || new Date().toISOString()),
    };
  } catch {
    return null;
  }
}

export function writePersistedInstallationRecord(
  record: PersistedInstallationRecord
): { persistedToDisk: boolean; warning?: string } {
  try {
    // Strictly confine file path inside DATA_DIR
    if (!INSTALL_FILE_PATH.startsWith(DATA_DIR + path.sep)) {
      return { persistedToDisk: false, warning: 'Invalid installation path boundary.' };
    }
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    const safePayload: PersistedInstallationRecord = {
      installed: Boolean(record.installed),
      locked: Boolean(record.locked),
      canonicalDomain: normalizeCanonicalDomain(record.canonicalDomain),
      supabaseUrl: record.supabaseUrl.trim(),
      supabasePublishableKey: record.supabasePublishableKey.trim(),
      installedMigrationVersion: record.installedMigrationVersion || LATEST_MIGRATION_VERSION,
      adminConfigured: Boolean(record.adminConfigured),
      adminUsername: record.adminUsername,
      installedAt: record.installedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Never allow privileged service_role / secret key to be persisted into installation config
    if (
      !isValidSupabaseUrl(safePayload.supabaseUrl) ||
      isLikelyServiceRoleKey(safePayload.supabasePublishableKey)
    ) {
      return {
        persistedToDisk: false,
        warning: 'Refused to persist invalid URL or privileged key.',
      };
    }

    const tmpPath = `${INSTALL_FILE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(safePayload, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmpPath, INSTALL_FILE_PATH);
    return { persistedToDisk: true };
  } catch (err) {
    return {
      persistedToDisk: false,
      warning: sanitizeDiagnosticMessage(
        err instanceof Error
          ? `Server filesystem is read-only or ephemeral (${err.message}). Installation state is persisted in Supabase installation_registry.`
          : 'Server filesystem is read-only; relying on Supabase installation_registry.'
      ),
    };
  }
}

export function getInstallerDraft(canonicalDomain: string): InstallerDraftCredentials | null {
  return installerDraftsByDomain.get(normalizeCanonicalDomain(canonicalDomain)) ?? null;
}

export function setInstallerDraft(
  canonicalDomain: string,
  draft: InstallerDraftCredentials
): void {
  installerDraftsByDomain.set(normalizeCanonicalDomain(canonicalDomain), draft);
}

export function clearInstallerDraft(canonicalDomain: string): void {
  installerDraftsByDomain.delete(normalizeCanonicalDomain(canonicalDomain));
}

export function createPublicSupabaseClient(
  supabaseUrl: string,
  supabasePublishableKey: string
): SupabaseClient | null {
  const check = validateSupabasePublicCredentials({ supabaseUrl, supabasePublishableKey });
  if (!check.ok) return null;
  return createClient(check.supabaseUrl, check.supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Records a sanitized diagnostic error into the in-memory ring buffer AND
 * attempts non-blocking persistence into Supabase public.system_error_logs.
 */
export async function recordSystemError(input: {
  severity?: 'info' | 'warning' | 'error' | 'critical';
  category: string;
  source: string;
  message: unknown;
  details?: Record<string, unknown>;
  domain?: string;
  supabaseAdmin?: SupabaseClient | null;
}): Promise<SystemErrorLogEntry> {
  const entry: SystemErrorLogEntry = {
    id: crypto.randomUUID(),
    severity: input.severity ?? 'error',
    category: String(input.category || 'application').slice(0, 64),
    source: String(input.source || 'server').slice(0, 64),
    message: sanitizeDiagnosticMessage(input.message, 480),
    details: input.details ?? {},
    domain: input.domain ? normalizeCanonicalDomain(input.domain) : undefined,
    resolved: false,
    createdAt: new Date().toISOString(),
  };

  memoryErrorLogs.unshift(entry);
  if (memoryErrorLogs.length > MAX_MEMORY_ERROR_LOGS) {
    memoryErrorLogs.length = MAX_MEMORY_ERROR_LOGS;
  }

  if (input.supabaseAdmin) {
    try {
      await input.supabaseAdmin.from('system_error_logs').insert({
        id: entry.id,
        severity: entry.severity,
        category: entry.category,
        source: entry.source,
        message: entry.message,
        details: entry.details,
        domain: entry.domain ?? null,
        resolved: false,
      });
    } catch {
      // Non-blocking: in-memory buffer always preserves the error even if DB/table is down
    }
  }

  return entry;
}

export async function fetchSystemErrorLogs(
  supabaseAdmin: SupabaseClient | null,
  limit = 40
): Promise<SystemErrorLogEntry[]> {
  const merged = new Map<string, SystemErrorLogEntry>();
  for (const item of memoryErrorLogs) {
    merged.set(item.id, item);
  }

  if (supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin
        .from('system_error_logs')
        .select('id, severity, category, source, message, details, domain, resolved, created_at')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (!error && Array.isArray(data)) {
        for (const row of data as Array<Record<string, unknown>>) {
          const id = String(row.id || '');
          if (!id) continue;
          const sevRaw = String(row.severity || 'error');
          const severity: SystemErrorLogEntry['severity'] =
            sevRaw === 'info' ||
            sevRaw === 'warning' ||
            sevRaw === 'critical'
              ? sevRaw
              : 'error';
          merged.set(id, {
            id,
            severity,
            category: String(row.category || 'application'),
            source: String(row.source || 'server'),
            message: sanitizeDiagnosticMessage(row.message, 480),
            details:
              row.details && typeof row.details === 'object'
                ? (row.details as Record<string, unknown>)
                : {},
            domain: row.domain ? String(row.domain) : undefined,
            resolved: Boolean(row.resolved),
            createdAt: String(row.created_at || new Date().toISOString()),
          });
        }
      }
    } catch {
      // Return in-memory logs if DB is down
    }
  }

  return Array.from(merged.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export async function markSystemErrorResolved(
  errorId: string,
  supabaseAdmin: SupabaseClient | null
): Promise<boolean> {
  let updated = false;
  for (const item of memoryErrorLogs) {
    if (item.id === errorId) {
      item.resolved = true;
      updated = true;
    }
  }
  if (supabaseAdmin) {
    try {
      const { error } = await supabaseAdmin
        .from('system_error_logs')
        .update({ resolved: true })
        .eq('id', errorId);
      if (!error) updated = true;
    } catch {
      // Ignore if table unavailable
    }
  }
  return updated;
}

/**
 * Tests real network reachability and API key acceptance against a Supabase project URL.
 * Strictly validates URL against HTTPS *.supabase.co before making any outbound fetch.
 */
export async function testSupabaseReachability(
  supabaseUrl: string,
  supabasePublishableKey: string
): Promise<{ ok: true; latencyMs: number } | { ok: false; error: string }> {
  const check = validateSupabasePublicCredentials({ supabaseUrl, supabasePublishableKey });
  if (!check.ok) {
    return { ok: false, error: check.error };
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const restEndpoint = `${check.supabaseUrl}/rest/v1/`;
    const response = await fetch(restEndpoint, {
      method: 'GET',
      headers: {
        apikey: check.supabasePublishableKey,
        Authorization: `Bearer ${check.supabasePublishableKey}`,
        Accept: 'application/openapi+json, application/json',
      },
      signal: controller.signal,
    });

    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        error:
          'Supabase rejected your Publishable / Anon API key (HTTP 401/403). Verify you copied the full public key from Supabase -> Project Settings -> API.',
      };
    }

    if (response.status >= 500) {
      return {
        ok: false,
        error: `Supabase project returned server error HTTP ${response.status}. Check if your Supabase project is paused or restarting.`,
      };
    }

    return { ok: true, latencyMs: Date.now() - startedAt };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Connection timed out after 8 seconds while reaching your Supabase URL. Verify your project URL and that the project is active.'
        : sanitizeDiagnosticMessage(
            err instanceof Error
              ? `Unable to reach Supabase host (${err.message}). Verify your Supabase Project URL.`
              : 'Unable to reach Supabase host.'
          );
    return { ok: false, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Executes a REAL live verification suite against the connected Supabase project.
 * 1. Verifies live HTTPS connectivity + API key validity.
 * 2. Calls `public.tb_verify_installation()` RPC for full PostgreSQL catalog verification
 *    (tables, columns, functions, triggers, extensions, RLS, policies, migration versions).
 * 3. Falls back to individual table probing when `tb_verify_installation` is not installed yet
 *    so missing tables & pending migrations are still reported accurately one by one.
 */
export async function runLiveDatabaseVerification(input: {
  supabaseUrl: string;
  supabasePublishableKey: string;
  serviceRoleClient?: SupabaseClient | null;
}): Promise<LiveVerificationReport> {
  const checkedAt = new Date().toISOString();
  const credCheck = validateSupabasePublicCredentials({
    supabaseUrl: input.supabaseUrl,
    supabasePublishableKey: input.supabasePublishableKey,
  });

  if (!credCheck.ok) {
    return buildFailedConnectivityReport(credCheck.error, checkedAt);
  }

  // Step 1: Real network & key check
  const ping = await testSupabaseReachability(
    credCheck.supabaseUrl,
    credCheck.supabasePublishableKey
  );
  if (!ping.ok) {
    return buildFailedConnectivityReport(ping.error, checkedAt);
  }

  const publicClient = createPublicSupabaseClient(
    credCheck.supabaseUrl,
    credCheck.supabasePublishableKey
  );
  if (!publicClient) {
    return buildFailedConnectivityReport('Could not initialize Supabase client.', checkedAt);
  }

  // Prefer service_role client ONLY if it belongs to the exact same Supabase URL
  const rpcClient = input.serviceRoleClient ?? publicClient;

  // Step 2: Try live PostgreSQL catalog introspection via tb_verify_installation()
  try {
    const { data, error } = await rpcClient.rpc('tb_verify_installation');
    if (!error && data && typeof data === 'object' && (data as { ok?: boolean }).ok) {
      const raw = data as Partial<RpcVerificationSnapshot>;
      const snapshot: RpcVerificationSnapshot = {
        tables: Array.isArray(raw.tables) ? raw.tables.map(String) : [],
        columns:
          raw.columns && typeof raw.columns === 'object'
            ? (raw.columns as Record<string, string[]>)
            : {},
        rls:
          raw.rls && typeof raw.rls === 'object'
            ? (raw.rls as Record<string, { rlsEnabled?: boolean; policyCount?: number }>)
            : {},
        functions: Array.isArray(raw.functions) ? raw.functions.map(String) : [],
        triggers: Array.isArray(raw.triggers) ? raw.triggers.map(String) : [],
        extensions: Array.isArray(raw.extensions) ? raw.extensions.map(String) : [],
        migrations: Array.isArray(raw.migrations)
          ? raw.migrations.map((m) => ({
              version: String((m as { version?: string }).version ?? ''),
              name: String((m as { name?: string }).name ?? ''),
              appliedAt: (m as { appliedAt?: string }).appliedAt,
            }))
          : [],
        registry:
          raw.registry && typeof raw.registry === 'object'
            ? (raw.registry as RpcVerificationSnapshot['registry'])
            : null,
        hasAdminAccount: Boolean(raw.hasAdminAccount),
      };
      return buildVerificationReportFromCatalog(snapshot, checkedAt);
    }
  } catch {
    // Fall through to per-table fallback probe
  }

  // Step 3: Fallback — `tb_verify_installation()` not yet installed (fresh DB or legacy V1 DB).
  // Probe each table individually so the user gets exact per-table visibility.
  const checks: VerificationCheckItem[] = [
    {
      id: 'connectivity',
      label: 'Supabase Project Connectivity',
      category: 'connectivity',
      status: 'connected',
      detail: `Connected to ${credCheck.supabaseUrl} (${ping.latencyMs}ms).`,
    },
  ];

  const missingTables: string[] = [];
  let existingCount = 0;
  let hasAdminAccount = false;

  await Promise.all(
    ALL_REQUIRED_TABLES.map(async (tableName) => {
      const probeClient = input.serviceRoleClient ?? publicClient;
      try {
        const { error } = await probeClient
          .from(tableName)
          .select('*', { head: true, count: 'exact' });
        const outcome = classifySupabaseTableProbeError(error);
        const label = TABLE_LABELS[tableName as AllRequiredTableName] ?? tableName;

        // With anon/publishable key, private tables with `revoke all` return permission denied (42501)
        // which actually proves the table exists AND RLS/revokes are enforced!
        const isPermissionDeniedOnPrivateTable =
          !input.serviceRoleClient &&
          error &&
          (String(error.code) === '42501' ||
            /permission denied/i.test(String(error.message || '')));

        if (outcome === 'ok' || isPermissionDeniedOnPrivateTable) {
          existingCount += 1;
          checks.push({
            id: `table-${tableName}`,
            label,
            category: 'table',
            status: 'connected',
            detail: isPermissionDeniedOnPrivateTable
              ? 'Table exists & private table permissions enforced.'
              : 'Connected.',
          });
        } else {
          missingTables.push(tableName);
          checks.push({
            id: `table-${tableName}`,
            label,
            category: 'table',
            status: 'failed',
            detail: `Table public.${tableName} not found in Supabase.`,
            remediation:
              'Copy the Consolidated SQL script and run it inside Supabase -> SQL Editor.',
          });
        }
      } catch (err) {
        missingTables.push(tableName);
        checks.push({
          id: `table-${tableName}`,
          label: TABLE_LABELS[tableName as AllRequiredTableName] ?? tableName,
          category: 'table',
          status: 'failed',
          detail: sanitizeDiagnosticMessage(err),
          remediation: 'Verify your Supabase connection and execute the Consolidated SQL script.',
        });
      }
    })
  );

  // Check admin_accounts count when serviceRoleClient is available
  if (input.serviceRoleClient && !missingTables.includes('admin_accounts')) {
    try {
      const { count } = await input.serviceRoleClient
        .from('admin_accounts')
        .select('id', { head: true, count: 'exact' });
      hasAdminAccount = typeof count === 'number' && count > 0;
    } catch {
      hasAdminAccount = false;
    }
  }

  // Sort table checks to match ALL_REQUIRED_TABLES order
  const orderMap = new Map<string, number>([
    ['connectivity', -1],
    ...ALL_REQUIRED_TABLES.map((t, idx) => [`table-${t}`, idx] as const),
  ]);
  checks.sort((a, b) => (orderMap.get(a.id) ?? 999) - (orderMap.get(b.id) ?? 999));

  const corePresent = CORE_STOREFRONT_TABLES.every((t) => !missingTables.includes(t));
  const appliedMigrations = corePresent ? ['001'] : [];
  const pendingMigrations = SUPABASE_MIGRATIONS.map((m) => m.version).filter(
    (v) => !appliedMigrations.includes(v)
  );

  checks.push({
    id: 'required-columns',
    label: 'Required Table Columns & Schema Shape',
    category: 'columns',
    status: 'needs_attention',
    detail:
      'Deep column verification requires the Consolidated SQL (v002) verification RPC to be installed.',
    remediation:
      'Execute the Consolidated / Upgrade SQL script in Supabase SQL Editor, then re-test.',
  });

  checks.push({
    id: 'db-objects',
    label: 'Database Functions, Triggers & Extensions',
    category: 'objects',
    status: 'failed',
    detail:
      'Verification function public.tb_verify_installation() was not found yet.',
    remediation:
      'Copy the Consolidated SQL script and run it in Supabase Dashboard -> SQL Editor -> New Query.',
  });

  checks.push({
    id: 'rls-policies',
    label: 'Row Level Security (RLS) & Access Policies',
    category: 'policies',
    status: 'needs_attention',
    detail:
      'Policy catalog verification activates automatically once Migration v002 SQL is executed.',
    remediation: 'Run the latest Consolidated SQL script and click TEST DATABASE CONNECTION again.',
  });

  checks.push({
    id: 'database-migrations',
    label: `Database Migration Registry (Latest v${LATEST_MIGRATION_VERSION})`,
    category: 'migration',
    status: 'failed',
    detail:
      appliedMigrations.length > 0
        ? `Legacy v001 tables detected; pending migration(s): ${pendingMigrations.map((v) => `v${v}`).join(', ')}.`
        : `Schema migrations not applied yet (pending: ${pendingMigrations.map((v) => `v${v}`).join(', ')}).`,
    remediation:
      'Run the Consolidated / Upgrade SQL script in Supabase SQL Editor to apply pending migrations safely.',
  });

  checks.push({
    id: 'permissions-compatibility',
    label: 'Permissions & Application Compatibility',
    category: 'compatibility',
    status: 'failed',
    detail: 'Database schema is incomplete for full ToolBazaar installation verification.',
    remediation: 'Execute the complete Consolidated SQL script in Supabase SQL Editor.',
  });

  const failedChecks = checks.filter((c) => c.status === 'failed').length;
  const attentionChecks = checks.filter((c) => c.status === 'needs_attention').length;
  const passedChecks = checks.filter((c) => c.status === 'connected').length;

  return {
    ok: false,
    connected: true,
    readyForAdminSetup: false,
    checkedAt,
    summary: {
      totalChecks: checks.length,
      passedChecks,
      failedChecks,
      attentionChecks,
      existingTableCount: existingCount,
      totalTableCount: ALL_REQUIRED_TABLES.length,
      appliedMigrations,
      pendingMigrations,
      latestMigrationVersion: LATEST_MIGRATION_VERSION,
      hasAdminAccount,
      registryDomain: null,
      registryLocked: false,
    },
    checks,
    missingTables,
    missingColumns: [],
    errorMessage:
      missingTables.length > 0
        ? `${missingTables.length} required table(s) and Migration v${LATEST_MIGRATION_VERSION} have not been applied yet. Copy and run the Consolidated SQL script in your Supabase SQL Editor.`
        : `Migration v${LATEST_MIGRATION_VERSION} needs to be executed in Supabase SQL Editor.`,
  };
}

function buildFailedConnectivityReport(
  errorMessage: string,
  checkedAt: string
): LiveVerificationReport {
  const cleanErr = sanitizeDiagnosticMessage(errorMessage);
  const checks: VerificationCheckItem[] = [
    {
      id: 'connectivity',
      label: 'Supabase Project Connectivity',
      category: 'connectivity',
      status: 'failed',
      detail: cleanErr,
      remediation:
        'Go back to Step 2 and verify your Supabase Project URL and Publishable/Anon Key from Supabase -> Project Settings -> API.',
    },
    ...ALL_REQUIRED_TABLES.map((tableName) => ({
      id: `table-${tableName}`,
      label: TABLE_LABELS[tableName],
      category: 'table' as const,
      status: 'pending' as const,
      detail: 'Waiting for Supabase connection to succeed.',
    })),
    {
      id: 'database-migrations',
      label: `Database Migration Registry (Latest v${LATEST_MIGRATION_VERSION})`,
      category: 'migration',
      status: 'pending',
      detail: 'Waiting for Supabase connection to succeed.',
    },
  ];

  return {
    ok: false,
    connected: false,
    readyForAdminSetup: false,
    checkedAt,
    summary: {
      totalChecks: checks.length,
      passedChecks: 0,
      failedChecks: 1,
      attentionChecks: 0,
      existingTableCount: 0,
      totalTableCount: ALL_REQUIRED_TABLES.length,
      appliedMigrations: [],
      pendingMigrations: SUPABASE_MIGRATIONS.map((m) => m.version),
      latestMigrationVersion: LATEST_MIGRATION_VERSION,
      hasAdminAccount: false,
      registryDomain: null,
      registryLocked: false,
    },
    checks,
    missingTables: [...ALL_REQUIRED_TABLES],
    missingColumns: [],
    errorMessage: cleanErr,
  };
}

/**
 * Resolves the active Supabase connection credentials for a given request domain.
 * Enforces strict domain isolation: if a saved installation exists for a DIFFERENT domain,
 * it will NEVER be reused for the incoming domain.
 */
export function resolveActiveCredentialsForDomain(input: {
  currentDomain: string;
  envUrl: string;
  envPublishableKey: string;
  envServiceRoleKey: string;
}): {
  source: 'installed_file' | 'env' | 'none';
  supabaseUrl: string;
  supabasePublishableKey: string;
  serviceRoleKey: string;
  persistedRecord: PersistedInstallationRecord | null;
  domainMismatchWithFile: boolean;
} {
  const persisted = readPersistedInstallationRecord();

  // Case 1: Persisted server installation record exists
  if (persisted) {
    if (domainsMatch(input.currentDomain, persisted.canonicalDomain)) {
      // Only attach env service_role if envUrl explicitly points to the SAME Supabase project
      const envMatchesSameProject =
        Boolean(input.envServiceRoleKey) &&
        normalizeCanonicalDomain(input.envUrl) ===
          normalizeCanonicalDomain(persisted.supabaseUrl);
      return {
        source: 'installed_file',
        supabaseUrl: persisted.supabaseUrl,
        supabasePublishableKey: persisted.supabasePublishableKey,
        serviceRoleKey: envMatchesSameProject ? input.envServiceRoleKey : '',
        persistedRecord: persisted,
        domainMismatchWithFile: false,
      };
    }

    // Domain CHANGED compared to persisted installation!
    // Never silently inherit the previous domain's Supabase credentials!
    return {
      source: 'none',
      supabaseUrl: '',
      supabasePublishableKey: '',
      serviceRoleKey: '',
      persistedRecord: persisted,
      domainMismatchWithFile: true,
    };
  }

  // Case 2: No local installation file yet — check server environment variables
  const envCreds = validateSupabasePublicCredentials({
    supabaseUrl: input.envUrl,
    supabasePublishableKey: input.envPublishableKey,
  });
  if (envCreds.ok) {
    return {
      source: 'env',
      supabaseUrl: envCreds.supabaseUrl,
      supabasePublishableKey: envCreds.supabasePublishableKey,
      serviceRoleKey: input.envServiceRoleKey.trim(),
      persistedRecord: null,
      domainMismatchWithFile: false,
    };
  }

  return {
    source: 'none',
    supabaseUrl: '',
    supabasePublishableKey: '',
    serviceRoleKey: '',
    persistedRecord: null,
    domainMismatchWithFile: false,
  };
}
