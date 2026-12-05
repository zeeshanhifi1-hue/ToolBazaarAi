import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConsolidatedInstallSql,
  buildPendingMigrationsSql,
  LATEST_MIGRATION_VERSION,
  SUPABASE_MIGRATIONS,
  ALL_REQUIRED_TABLES,
  REQUIRED_COLUMNS_BY_TABLE,
  REQUIRED_DB_FUNCTIONS,
  REQUIRED_DB_TRIGGERS,
  REQUIRED_DB_EXTENSIONS,
  type MigrationDefinition,
} from './supabaseMigrations';
import {
  buildVerificationReportFromCatalog,
  determineInstallationRequirement,
  domainsMatch,
  normalizeCanonicalDomain,
  sanitizeDiagnosticMessage,
  validateSupabasePublicCredentials,
} from './installationLogic';

test('normalizeCanonicalDomain ignores http/https, www, trailing slash, and default ports', () => {
  assert.equal(normalizeCanonicalDomain('https://www.ToolBazaar.com/'), 'toolbazaar.com');
  assert.equal(normalizeCanonicalDomain('http://toolbazaar.com'), 'toolbazaar.com');
  assert.equal(normalizeCanonicalDomain('https://WWW.toolbazaar.com:443/admin?x=1'), 'toolbazaar.com');
  assert.equal(normalizeCanonicalDomain('http://toolbazaar.com:80/'), 'toolbazaar.com');
  assert.equal(normalizeCanonicalDomain('shop.example.org, 10.0.0.1'), 'shop.example.org');
  assert.equal(normalizeCanonicalDomain('localhost:3000'), 'localhost:3000');

  assert.equal(domainsMatch('https://www.toolbazaar.com/', 'http://toolbazaar.com'), true);
  assert.equal(domainsMatch('https://domain-a.com', 'https://domain-b.com'), false);
});

test('validateSupabasePublicCredentials accepts valid public credentials and blocks service_role keys & SSRF URLs', () => {
  const valid = validateSupabasePublicCredentials({
    supabaseUrl: 'https://abcdefgh123456.supabase.co/',
    supabasePublishableKey: 'sb_publishable_abcdefghijklmnopqrstuvwxyz123456',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.supabaseUrl, 'https://abcdefgh123456.supabase.co');
  }

  const secretBlocked = validateSupabasePublicCredentials({
    supabaseUrl: 'https://abcdefgh123456.supabase.co',
    supabasePublishableKey: 'sb_secret_super_dangerous_key_1234567890',
  });
  assert.equal(secretBlocked.ok, false);

  const ssrfBlocked = validateSupabasePublicCredentials({
    supabaseUrl: 'http://169.254.169.254/latest/meta-data',
    supabasePublishableKey: 'sb_publishable_abcdefghijklmnopqrstuvwxyz123456',
  });
  assert.equal(ssrfBlocked.ok, false);
});

test('determineInstallationRequirement triggers fresh installation on domain change (TEST 6) and never reuses old DB', () => {
  const decision = determineInstallationRequirement({
    currentDomain: 'https://www.new-buyer-site.com/',
    registeredDomain: 'original-owner.com',
    hasValidCredentials: true,
    isPreviouslyInstalledOnSameDomain: false,
    isLockedInDb: true,
    databaseReachable: true,
    missingCoreTables: [],
    missingAllTables: [],
    appliedMigrations: ['001', '002'],
    hasAdminAccount: true,
  });

  assert.equal(decision.requiresInstallation, true);
  assert.equal(decision.reason, 'domain_changed');
  assert.equal(decision.domainMismatch, true);
  assert.equal(decision.initialStep, 'welcome');
});

test('determineInstallationRequirement keeps same domain installed across http/https & www (TEST 5)', () => {
  const decision = determineInstallationRequirement({
    currentDomain: 'http://www.toolbazaar.com/',
    registeredDomain: 'https://toolbazaar.com',
    hasValidCredentials: true,
    isPreviouslyInstalledOnSameDomain: true,
    isLockedInDb: true,
    databaseReachable: true,
    missingCoreTables: [],
    missingAllTables: [],
    appliedMigrations: ['001', '002'],
    hasAdminAccount: true,
  });

  assert.equal(decision.requiresInstallation, false);
  assert.equal(decision.reason, 'installed');
  assert.equal(decision.domainMismatch, false);
});

test('determineInstallationRequirement hides technical outage from public visitors on already-installed domain (TEST 10)', () => {
  const decision = determineInstallationRequirement({
    currentDomain: 'toolbazaar.com',
    registeredDomain: 'toolbazaar.com',
    hasValidCredentials: true,
    isPreviouslyInstalledOnSameDomain: true,
    isLockedInDb: false,
    databaseReachable: false,
    missingCoreTables: [],
    missingAllTables: [],
    appliedMigrations: [],
    hasAdminAccount: false,
  });

  assert.equal(decision.requiresInstallation, false);
  assert.equal(decision.isDatabaseDegradedOnInstalledSite, true);
});

test('determineInstallationRequirement opens installer on fresh deployment with missing config (TEST 1)', () => {
  const decision = determineInstallationRequirement({
    currentDomain: 'fresh-site.com',
    registeredDomain: null,
    hasValidCredentials: false,
    isPreviouslyInstalledOnSameDomain: false,
    isLockedInDb: false,
    databaseReachable: false,
    missingCoreTables: ['site_settings'],
    missingAllTables: ['site_settings'],
    appliedMigrations: [],
    hasAdminAccount: false,
  });

  assert.equal(decision.requiresInstallation, true);
  assert.equal(decision.reason, 'missing_config');
  assert.equal(decision.initialStep, 'welcome');
});

test('buildConsolidatedInstallSql & buildPendingMigrationsSql automatically include future migrations (TEST 9 & TEST 11)', () => {
  const currentBundle = buildConsolidatedInstallSql();
  assert.equal(currentBundle.latestVersion, LATEST_MIGRATION_VERSION);
  assert.deepEqual(currentBundle.includedVersions, ['001', '002']);
  assert.ok(currentBundle.sql.includes('create table if not exists public.installation_registry'));
  assert.ok(currentBundle.sql.includes('create or replace function public.tb_verify_installation'));

  // Simulate future Version 003 release
  const syntheticV3: MigrationDefinition = {
    version: '003',
    name: 'affiliate_commissions',
    description: 'Adds affiliate_commissions table without touching existing tables.',
    releasedAt: '2027-01-15',
    tablesIntroduced: ['affiliate_commissions'],
    requiredColumns: { affiliate_commissions: ['id', 'user_id', 'amount'] },
    requiredFunctions: [],
    requiredTriggers: [],
    requiredExtensions: [],
    rollbackGuidance: 'Non-destructive additive table.',
    sql: 'create table if not exists public.affiliate_commissions (id uuid primary key, user_id uuid, amount integer not null default 0);',
  };

  const extended = [...SUPABASE_MIGRATIONS, syntheticV3];
  const v3Bundle = buildConsolidatedInstallSql(extended);
  assert.equal(v3Bundle.latestVersion, '003');
  assert.deepEqual(v3Bundle.includedVersions, ['001', '002', '003']);
  assert.ok(v3Bundle.sql.includes('create table if not exists public.affiliate_commissions'));

  // Existing v002 installation upgrading to v003 gets ONLY v003 safely
  const upgrade = buildPendingMigrationsSql(['001', '002'], extended);
  assert.equal(upgrade.pendingMigrations.length, 1);
  assert.equal(upgrade.pendingMigrations[0].version, '003');
  assert.ok(upgrade.sql.includes('affiliate_commissions'));
  assert.ok(!upgrade.sql.includes('BEGIN MIGRATION v001'));
});

test('buildVerificationReportFromCatalog passes when all objects exist and flags missing tables individually (TEST 3 & TEST 8)', () => {
  const fullColumns: Record<string, string[]> = {};
  const fullRls: Record<string, { rlsEnabled: boolean; policyCount: number }> = {};
  for (const t of ALL_REQUIRED_TABLES) {
    fullColumns[t] = [...REQUIRED_COLUMNS_BY_TABLE[t]];
    fullRls[t] = { rlsEnabled: true, policyCount: 1 };
  }

  const okReport = buildVerificationReportFromCatalog({
    tables: [...ALL_REQUIRED_TABLES],
    columns: fullColumns,
    rls: fullRls,
    functions: [...REQUIRED_DB_FUNCTIONS],
    triggers: [...REQUIRED_DB_TRIGGERS],
    extensions: [...REQUIRED_DB_EXTENSIONS],
    migrations: [
      { version: '001', name: 'core_storefront_schema' },
      { version: '002', name: 'universal_installer_migrations_and_diagnostics' },
    ],
    registry: null,
    hasAdminAccount: false,
  });

  assert.equal(okReport.ok, true);
  assert.equal(okReport.readyForAdminSetup, true);
  assert.equal(okReport.summary.failedChecks, 0);
  assert.equal(okReport.summary.existingTableCount, ALL_REQUIRED_TABLES.length);

  // Missing table test (TEST 8)
  const partialReport = buildVerificationReportFromCatalog({
    tables: ALL_REQUIRED_TABLES.filter((t) => t !== 'orders'),
    columns: fullColumns,
    rls: fullRls,
    functions: [...REQUIRED_DB_FUNCTIONS],
    triggers: [...REQUIRED_DB_TRIGGERS],
    extensions: [...REQUIRED_DB_EXTENSIONS],
    migrations: [
      { version: '001', name: 'core_storefront_schema' },
      { version: '002', name: 'universal_installer_migrations_and_diagnostics' },
    ],
    registry: null,
    hasAdminAccount: false,
  });

  assert.equal(partialReport.ok, false);
  assert.equal(partialReport.readyForAdminSetup, false);
  assert.deepEqual(partialReport.missingTables, ['orders']);
  const ordersCheck = partialReport.checks.find((c) => c.id === 'table-orders');
  assert.equal(ordersCheck?.status, 'failed');
});

test('sanitizeDiagnosticMessage strips JWTs, secret keys, and passwords from error logs', () => {
  const dirty =
    'Auth failed with Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.abcdef1234567890 and key sb_secret_xyz123 password=MySecret123!';
  const clean = sanitizeDiagnosticMessage(dirty);
  assert.ok(!clean.includes('eyJhbGci'));
  assert.ok(!clean.includes('sb_secret_xyz123'));
  assert.ok(!clean.includes('MySecret123!'));
});
