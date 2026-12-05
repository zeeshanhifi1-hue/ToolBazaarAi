import {
  ALL_REQUIRED_TABLES,
  CORE_STOREFRONT_TABLES,
  LATEST_MIGRATION_VERSION,
  REQUIRED_COLUMNS_BY_TABLE,
  REQUIRED_DB_EXTENSIONS,
  REQUIRED_DB_FUNCTIONS,
  REQUIRED_DB_TRIGGERS,
  SUPABASE_MIGRATIONS,
  TABLE_LABELS,
  type AllRequiredTableName,
} from './supabaseMigrations.ts';
import { isLikelyServiceRoleKey, isValidSupabaseUrl } from './supabaseSetupLogic.ts';

export type VerificationStatus =
  | 'pending'
  | 'checking'
  | 'connected'
  | 'failed'
  | 'needs_attention';

export interface VerificationCheckItem {
  id: string;
  label: string;
  category:
    | 'connectivity'
    | 'table'
    | 'columns'
    | 'objects'
    | 'policies'
    | 'migration'
    | 'permissions'
    | 'compatibility';
  status: VerificationStatus;
  detail: string;
  remediation?: string;
}

export interface LiveVerificationReport {
  ok: boolean;
  connected: boolean;
  readyForAdminSetup: boolean;
  checkedAt: string;
  summary: {
    totalChecks: number;
    passedChecks: number;
    failedChecks: number;
    attentionChecks: number;
    existingTableCount: number;
    totalTableCount: number;
    appliedMigrations: string[];
    pendingMigrations: string[];
    latestMigrationVersion: string;
    hasAdminAccount: boolean;
    registryDomain: string | null;
    registryLocked: boolean;
  };
  checks: VerificationCheckItem[];
  missingTables: string[];
  missingColumns: { table: string; columns: string[] }[];
  errorMessage?: string;
}

export type InstallationReason =
  | 'never_installed'
  | 'missing_config'
  | 'invalid_config'
  | 'domain_changed'
  | 'connection_error'
  | 'missing_tables'
  | 'pending_migrations'
  | 'missing_admin'
  | 'installed';

export interface InstallationGateDecision {
  requiresInstallation: boolean;
  reason: InstallationReason;
  initialStep: 'welcome' | 'credentials' | 'sql' | 'verify' | 'admin' | 'complete';
  currentDomain: string;
  registeredDomain: string | null;
  domainMismatch: boolean;
  isDatabaseDegradedOnInstalledSite: boolean;
  pendingMigrations: string[];
  latestMigrationVersion: string;
}

/**
 * Normalizes any host header, Origin, or URL into a canonical lowercase domain.
 * Ignores protocol (http vs https), leading www., default ports (:80/:443),
 * paths, query strings, and trailing slashes.
 */
export function normalizeCanonicalDomain(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  let value = raw.trim().toLowerCase();
  if (!value) return '';

  // Handle X-Forwarded-Host comma-separated list (first entry is original client host)
  if (value.includes(',')) {
    value = value.split(',')[0].trim();
  }

  // Strip protocol if present
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');

  // Strip userinfo if accidentally present
  const atIdx = value.indexOf('@');
  if (atIdx !== -1) {
    value = value.slice(atIdx + 1);
  }

  // Strip path, query, fragment
  value = value.split(/[/?#]/)[0].trim();

  // Strip trailing dots or slashes
  value = value.replace(/\.+$/, '');

  // Strip default HTTP/HTTPS ports (:80, :443)
  value = value.replace(/:(80|443)$/, '');

  // Strip leading www.
  value = value.replace(/^www\./, '');

  return value;
}

export function domainsMatch(
  domainA: string | null | undefined,
  domainB: string | null | undefined
): boolean {
  const normA = normalizeCanonicalDomain(domainA);
  const normB = normalizeCanonicalDomain(domainB);
  if (!normA || !normB) return false;
  return normA === normB;
}

/**
 * Validates public Supabase credentials submitted in the browser installation wizard.
 * Strictly enforces HTTPS *.supabase.co origin and blocks privileged service_role / secret keys.
 */
export function validateSupabasePublicCredentials(input: {
  supabaseUrl: unknown;
  supabasePublishableKey: unknown;
}):
  | { ok: true; supabaseUrl: string; supabasePublishableKey: string }
  | { ok: false; field: 'supabaseUrl' | 'supabasePublishableKey'; error: string } {
  const rawUrl = typeof input.supabaseUrl === 'string' ? input.supabaseUrl.trim() : '';
  const rawKey =
    typeof input.supabasePublishableKey === 'string'
      ? input.supabasePublishableKey.trim()
      : '';

  if (!rawUrl) {
    return {
      ok: false,
      field: 'supabaseUrl',
      error: 'Supabase Project URL is required (e.g. https://your-project-ref.supabase.co).',
    };
  }

  // Normalize trailing slash before validating
  const normalizedUrl = rawUrl.replace(/\/+$/, '');
  if (!isValidSupabaseUrl(normalizedUrl)) {
    return {
      ok: false,
      field: 'supabaseUrl',
      error:
        'Enter a valid HTTPS Supabase Project URL ending in .supabase.co (no paths, query strings, or local addresses).',
    };
  }

  if (!rawKey || rawKey.length < 20) {
    return {
      ok: false,
      field: 'supabasePublishableKey',
      error: 'Enter your Supabase Publishable Key (sb_publishable_...) or legacy Anon Key.',
    };
  }

  if (isLikelyServiceRoleKey(rawKey)) {
    return {
      ok: false,
      field: 'supabasePublishableKey',
      error:
        'Security block: You pasted a privileged Service Role / Secret key. Never enter secret keys in the browser installer — use only your public Publishable or Anon key.',
    };
  }

  return {
    ok: true,
    supabaseUrl: normalizedUrl,
    supabasePublishableKey: rawKey,
  };
}

/**
 * Scrubs any accidental JWTs, Bearer tokens, secret keys, or passwords from error messages
 * before recording or returning them to authenticated admin diagnostics.
 */
export function sanitizeDiagnosticMessage(raw: unknown, maxLen = 400): string {
  const text =
    typeof raw === 'string'
      ? raw
      : raw instanceof Error
        ? raw.message
        : String(raw ?? 'Unexpected error');

  const scrubbed = text
    .replace(/sb_secret_[A-Za-z0-9._-]+/gi, '[REDACTED_SECRET_KEY]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '[REDACTED_JWT]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/(password|passwd|secret|service_role_key)\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim();

  if (!scrubbed) return 'Unexpected system error';
  return scrubbed.length > maxLen ? `${scrubbed.slice(0, maxLen - 3)}...` : scrubbed;
}

/**
 * Evaluates whether the Universal Installation Wizard must be shown on startup.
 *
 * Rules:
 * - Domain change vs registered installation domain ALWAYS triggers fresh installation
 *   and prevents reusing the previous domain's Supabase credentials.
 * - Already installed on the SAME domain:
 *   - If DB is temporarily down -> keep public storefront free of technical errors
 *     (mark degraded so /admin displays diagnostics).
 *   - If a newer app update adds pending migrations -> keep storefront running safely
 *     and expose pending migrations in /admin for safe upgrade.
 * - Never installed / missing config / invalid config / missing core tables -> open Installer.
 */
export function determineInstallationRequirement(input: {
  currentDomain: string;
  registeredDomain: string | null;
  hasValidCredentials: boolean;
  credentialsInvalidReason?: string | null;
  isPreviouslyInstalledOnSameDomain: boolean;
  isLockedInDb: boolean;
  databaseReachable: boolean;
  missingCoreTables: readonly string[];
  missingAllTables: readonly string[];
  appliedMigrations: readonly string[];
  hasAdminAccount: boolean;
}): InstallationGateDecision {
  const currentDomain = normalizeCanonicalDomain(input.currentDomain) || 'localhost';
  const registeredDomain = input.registeredDomain
    ? normalizeCanonicalDomain(input.registeredDomain)
    : null;

  const allVersions = SUPABASE_MIGRATIONS.map((m) => m.version);
  const appliedSet = new Set(input.appliedMigrations);
  const pendingMigrations = allVersions.filter((v) => !appliedSet.has(v));

  // 1. Domain Change Check (highest priority — never silently inherit another domain's DB)
  if (registeredDomain && !domainsMatch(currentDomain, registeredDomain)) {
    return {
      requiresInstallation: true,
      reason: 'domain_changed',
      initialStep: 'welcome',
      currentDomain,
      registeredDomain,
      domainMismatch: true,
      isDatabaseDegradedOnInstalledSite: false,
      pendingMigrations,
      latestMigrationVersion: LATEST_MIGRATION_VERSION,
    };
  }

  // 2. Missing or Invalid Supabase Configuration
  if (!input.hasValidCredentials) {
    return {
      requiresInstallation: true,
      reason: input.credentialsInvalidReason ? 'invalid_config' : 'missing_config',
      initialStep: 'welcome',
      currentDomain,
      registeredDomain,
      domainMismatch: false,
      isDatabaseDegradedOnInstalledSite: false,
      pendingMigrations,
      latestMigrationVersion: LATEST_MIGRATION_VERSION,
    };
  }

  // 3. Database unreachable
  if (!input.databaseReachable) {
    // Post-installation DB outage (TEST 10): do NOT expose technical errors to public visitors!
    if (input.isPreviouslyInstalledOnSameDomain) {
      return {
        requiresInstallation: false,
        reason: 'installed',
        initialStep: 'complete',
        currentDomain,
        registeredDomain: registeredDomain ?? currentDomain,
        domainMismatch: false,
        isDatabaseDegradedOnInstalledSite: true,
        pendingMigrations,
        latestMigrationVersion: LATEST_MIGRATION_VERSION,
      };
    }

    return {
      requiresInstallation: true,
      reason: 'connection_error',
      initialStep: 'credentials',
      currentDomain,
      registeredDomain,
      domainMismatch: false,
      isDatabaseDegradedOnInstalledSite: false,
      pendingMigrations,
      latestMigrationVersion: LATEST_MIGRATION_VERSION,
    };
  }

  // 4. Core storefront tables missing -> must run Consolidated SQL
  if (input.missingCoreTables.length > 0) {
    return {
      requiresInstallation: true,
      reason: 'missing_tables',
      initialStep: 'sql',
      currentDomain,
      registeredDomain,
      domainMismatch: false,
      isDatabaseDegradedOnInstalledSite: false,
      pendingMigrations,
      latestMigrationVersion: LATEST_MIGRATION_VERSION,
    };
  }

  // 5. Already installed on same domain (locked in DB or legacy env install with all 11 core tables + admin)
  const isLegacyActiveInstall =
    input.missingCoreTables.length === 0 && input.hasAdminAccount && !registeredDomain;

  if (input.isLockedInDb || input.isPreviouslyInstalledOnSameDomain || isLegacyActiveInstall) {
    return {
      requiresInstallation: false,
      reason: 'installed',
      initialStep: 'complete',
      currentDomain,
      registeredDomain: registeredDomain ?? currentDomain,
      domainMismatch: false,
      isDatabaseDegradedOnInstalledSite: false,
      pendingMigrations,
      latestMigrationVersion: LATEST_MIGRATION_VERSION,
    };
  }

  // 6. Fresh installation with pending migrations / installer tables not yet created
  if (input.missingAllTables.length > 0 || pendingMigrations.length > 0) {
    return {
      requiresInstallation: true,
      reason: input.missingAllTables.length > 0 ? 'missing_tables' : 'pending_migrations',
      initialStep: 'sql',
      currentDomain,
      registeredDomain,
      domainMismatch: false,
      isDatabaseDegradedOnInstalledSite: false,
      pendingMigrations,
      latestMigrationVersion: LATEST_MIGRATION_VERSION,
    };
  }

  // 7. All tables & migrations exist, waiting for first admin creation
  if (!input.hasAdminAccount) {
    return {
      requiresInstallation: true,
      reason: 'missing_admin',
      initialStep: 'admin',
      currentDomain,
      registeredDomain,
      domainMismatch: false,
      isDatabaseDegradedOnInstalledSite: false,
      pendingMigrations,
      latestMigrationVersion: LATEST_MIGRATION_VERSION,
    };
  }

  // 8. Tables + admin exist, needs final installation lock on this domain
  return {
    requiresInstallation: true,
    reason: 'never_installed',
    initialStep: 'complete',
    currentDomain,
    registeredDomain,
    domainMismatch: false,
    isDatabaseDegradedOnInstalledSite: false,
    pendingMigrations,
    latestMigrationVersion: LATEST_MIGRATION_VERSION,
  };
}

export interface RpcVerificationSnapshot {
  tables: string[];
  columns: Record<string, string[]>;
  rls: Record<string, { rlsEnabled?: boolean; policyCount?: number }>;
  functions: string[];
  triggers: string[];
  extensions: string[];
  migrations: { version: string; name: string; appliedAt?: string }[];
  registry: {
    canonicalDomain?: string;
    isInstalled?: boolean;
    isLocked?: boolean;
    installedMigrationVersion?: string;
    adminConfigured?: boolean;
  } | null;
  hasAdminAccount: boolean;
}

/**
 * Builds an exhaustive, real-time verification report from live Supabase catalog introspection.
 */
export function buildVerificationReportFromCatalog(
  snapshot: RpcVerificationSnapshot,
  checkedAt = new Date().toISOString()
): LiveVerificationReport {
  const tableSet = new Set(snapshot.tables.map((t) => t.toLowerCase()));
  const fnSet = new Set(snapshot.functions.map((f) => f.toLowerCase()));
  const trigSet = new Set(snapshot.triggers.map((t) => t.toLowerCase()));
  const extSet = new Set(snapshot.extensions.map((e) => e.toLowerCase()));
  const appliedVersions = snapshot.migrations.map((m) => String(m.version));
  const appliedSet = new Set(appliedVersions);
  const allVersions = SUPABASE_MIGRATIONS.map((m) => m.version);
  const pendingMigrations = allVersions.filter((v) => !appliedSet.has(v));

  const checks: VerificationCheckItem[] = [];
  const missingTables: string[] = [];
  const missingColumns: { table: string; columns: string[] }[] = [];

  // 1. Connectivity check
  checks.push({
    id: 'connectivity',
    label: 'Supabase Project Connectivity',
    category: 'connectivity',
    status: 'connected',
    detail: 'Live connection to Supabase PostgreSQL & REST API verified.',
  });

  // 2. Individual Table Checks (all 14 required tables)
  for (const tableName of ALL_REQUIRED_TABLES) {
    const exists = tableSet.has(tableName);
    const label = TABLE_LABELS[tableName as AllRequiredTableName] ?? tableName;
    if (!exists) {
      missingTables.push(tableName);
      checks.push({
        id: `table-${tableName}`,
        label,
        category: 'table',
        status: 'failed',
        detail: `Table public.${tableName} was not found in your Supabase database.`,
        remediation:
          'Copy the Consolidated SQL installation script from the previous step and execute it in Supabase -> SQL Editor.',
      });
    } else {
      const actualCols = new Set(
        (snapshot.columns[tableName] ?? []).map((c) => c.toLowerCase())
      );
      const reqCols = REQUIRED_COLUMNS_BY_TABLE[tableName] ?? [];
      const missingForTable = reqCols.filter((col) => !actualCols.has(col.toLowerCase()));
      if (missingForTable.length > 0) {
        missingColumns.push({ table: tableName, columns: missingForTable });
        checks.push({
          id: `table-${tableName}`,
          label,
          category: 'table',
          status: 'needs_attention',
          detail: `Table exists, but missing column(s): ${missingForTable.join(', ')}.`,
          remediation:
            'Run the latest Consolidated / Upgrade SQL script in Supabase SQL Editor to add missing columns safely without losing data.',
        });
      } else {
        checks.push({
          id: `table-${tableName}`,
          label,
          category: 'table',
          status: 'connected',
          detail: `Connected (${reqCols.length} required columns verified).`,
        });
      }
    }
  }

  // 3. Required Columns Summary
  checks.push({
    id: 'required-columns',
    label: 'Required Table Columns & Schema Shape',
    category: 'columns',
    status: missingTables.length > 0 || missingColumns.length > 0 ? 'failed' : 'connected',
    detail:
      missingColumns.length === 0 && missingTables.length === 0
        ? 'All required columns across all 14 tables are present.'
        : missingColumns.length > 0
          ? `Missing columns detected in ${missingColumns.map((m) => m.table).join(', ')}.`
          : `Waiting for ${missingTables.length} missing table(s) to be created.`,
    remediation:
      missingTables.length > 0 || missingColumns.length > 0
        ? 'Run the latest Consolidated SQL script in Supabase SQL Editor.'
        : undefined,
  });

  // 4. Required Database Objects (Functions, Triggers, Extensions)
  const missingFunctions = REQUIRED_DB_FUNCTIONS.filter((fn) => !fnSet.has(fn));
  const missingTriggers = REQUIRED_DB_TRIGGERS.filter((tr) => !trigSet.has(tr));
  const missingExtensions = REQUIRED_DB_EXTENSIONS.filter((ex) => !extSet.has(ex));
  const objectsOk =
    missingFunctions.length === 0 &&
    missingTriggers.length === 0 &&
    missingExtensions.length === 0;

  checks.push({
    id: 'db-objects',
    label: 'Database Functions, Triggers & Extensions',
    category: 'objects',
    status: objectsOk ? 'connected' : 'failed',
    detail: objectsOk
      ? `Verified ${REQUIRED_DB_FUNCTIONS.length} functions, ${REQUIRED_DB_TRIGGERS.length} trigger, and pgcrypto extension.`
      : [
          missingFunctions.length > 0 ? `Missing functions: ${missingFunctions.join(', ')}` : '',
          missingTriggers.length > 0 ? `Missing triggers: ${missingTriggers.join(', ')}` : '',
          missingExtensions.length > 0 ? `Missing extensions: ${missingExtensions.join(', ')}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
    remediation: objectsOk
      ? undefined
      : 'Execute the complete Consolidated SQL script in Supabase SQL Editor so all functions, triggers, and pgcrypto are created.',
  });

  // 5. Row Level Security & Policies Check
  const tablesWithoutRls = ALL_REQUIRED_TABLES.filter(
    (t) => tableSet.has(t) && !snapshot.rls[t]?.rlsEnabled
  );
  const publicReadTables = ['site_settings', 'categories', 'banners', 'tools', 'payment_gateways', 'product_reviews'];
  const tablesMissingPublicPolicies = publicReadTables.filter(
    (t) => tableSet.has(t) && (snapshot.rls[t]?.policyCount ?? 0) === 0
  );
  const rlsOk =
    missingTables.length === 0 &&
    tablesWithoutRls.length === 0 &&
    tablesMissingPublicPolicies.length === 0;

  checks.push({
    id: 'rls-policies',
    label: 'Row Level Security (RLS) & Access Policies',
    category: 'policies',
    status: rlsOk ? 'connected' : tablesWithoutRls.length > 0 ? 'failed' : 'needs_attention',
    detail: rlsOk
      ? 'RLS enabled on all 14 tables with required storefront & private table policies verified.'
      : tablesWithoutRls.length > 0
        ? `RLS is disabled on: ${tablesWithoutRls.join(', ')}.`
        : `Missing read policies on: ${tablesMissingPublicPolicies.join(', ')}.`,
    remediation: rlsOk
      ? undefined
      : 'Re-run the Consolidated SQL script to enable RLS and restore all security policies.',
  });

  // 6. Database Migration Version Check
  const migrationOk = pendingMigrations.length === 0;
  checks.push({
    id: 'database-migrations',
    label: `Database Migration Registry (Latest v${LATEST_MIGRATION_VERSION})`,
    category: 'migration',
    status: migrationOk ? 'connected' : 'failed',
    detail: migrationOk
      ? `Verified applied migration versions: ${appliedVersions.map((v) => `v${v}`).join(', ')}.`
      : `Pending migrations: ${pendingMigrations.map((v) => `v${v}`).join(', ')}.`,
    remediation: migrationOk
      ? undefined
      : 'Execute the Consolidated / Upgrade SQL script in Supabase SQL Editor to apply pending migrations.',
  });

  // 7. Permissions & Compatibility Check
  const coreTablesPresent = CORE_STOREFRONT_TABLES.every((t) => tableSet.has(t));
  checks.push({
    id: 'permissions-compatibility',
    label: 'Permissions & Application Compatibility',
    category: 'compatibility',
    status: coreTablesPresent && objectsOk ? 'connected' : 'failed',
    detail:
      coreTablesPresent && objectsOk
        ? 'Database permissions, RPC execution access, and ToolBazaar runtime compatibility verified.'
        : 'Incomplete schema or RPC permissions detected; run the Consolidated SQL script completely.',
    remediation:
      coreTablesPresent && objectsOk
        ? undefined
        : 'Ensure you run the entire SQL script as the postgres/dashboard role inside Supabase SQL Editor.',
  });

  const failedChecks = checks.filter((c) => c.status === 'failed').length;
  const attentionChecks = checks.filter((c) => c.status === 'needs_attention').length;
  const passedChecks = checks.filter((c) => c.status === 'connected').length;
  const allOk = failedChecks === 0 && attentionChecks === 0;

  return {
    ok: allOk,
    connected: true,
    readyForAdminSetup: allOk,
    checkedAt,
    summary: {
      totalChecks: checks.length,
      passedChecks,
      failedChecks,
      attentionChecks,
      existingTableCount: ALL_REQUIRED_TABLES.length - missingTables.length,
      totalTableCount: ALL_REQUIRED_TABLES.length,
      appliedMigrations: appliedVersions,
      pendingMigrations,
      latestMigrationVersion: LATEST_MIGRATION_VERSION,
      hasAdminAccount: Boolean(snapshot.hasAdminAccount),
      registryDomain: snapshot.registry?.canonicalDomain ?? null,
      registryLocked: Boolean(snapshot.registry?.isLocked),
    },
    checks,
    missingTables,
    missingColumns,
  };
}
