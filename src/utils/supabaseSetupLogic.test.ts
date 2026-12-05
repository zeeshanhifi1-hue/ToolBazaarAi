import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifySupabaseTableProbeError,
  evaluateSystemSetupState,
  isLikelyServiceRoleKey,
  isValidSupabaseUrl,
  REQUIRED_SUPABASE_TABLES,
  type RequiredSupabaseTable,
  type TableProbeOutcome,
} from './supabaseSetupLogic';

function makeJwt(payloadObj: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  return `${header}.${payload}.signatureplaceholder`;
}

test('isValidSupabaseUrl accepts valid https *.supabase.co URLs and rejects unsafe URLs', () => {
  assert.equal(isValidSupabaseUrl('https://abcdef12345.supabase.co'), true);
  assert.equal(isValidSupabaseUrl('https://my-project.supabase.co/'), true);
  assert.equal(isValidSupabaseUrl('http://abcdef12345.supabase.co'), false);
  assert.equal(isValidSupabaseUrl('https://localhost:54321'), false);
  assert.equal(isValidSupabaseUrl('https://evil.example.com'), false);
  assert.equal(isValidSupabaseUrl('https://user:pass@my-proj.supabase.co'), false);
  assert.equal(isValidSupabaseUrl(''), false);
});

test('isLikelyServiceRoleKey catches sb_secret_ and service_role JWTs while allowing anon/publishable keys', () => {
  const serviceJwt = makeJwt({ iss: 'supabase', role: 'service_role' });
  const anonJwt = makeJwt({ iss: 'supabase', role: 'anon' });

  assert.equal(isLikelyServiceRoleKey(serviceJwt), true);
  assert.equal(isLikelyServiceRoleKey('sb_secret_abc123xyz'), true);
  assert.equal(isLikelyServiceRoleKey(anonJwt), false);
  assert.equal(isLikelyServiceRoleKey('sb_publishable_abc123xyz'), false);
  assert.equal(isLikelyServiceRoleKey(''), false);
});

test('classifySupabaseTableProbeError distinguishes missing tables from connection/auth errors', () => {
  assert.equal(classifySupabaseTableProbeError(null), 'ok');
  assert.equal(classifySupabaseTableProbeError({ code: '42P01', message: 'relation "public.tools" does not exist' }), 'missing_table');
  assert.equal(classifySupabaseTableProbeError({ code: 'PGRST205', message: "Could not find the table 'public.admin_accounts' in the schema cache" }), 'missing_table');
  assert.equal(classifySupabaseTableProbeError({ code: 'PGRST301', message: 'Invalid API key' }), 'connection_error');
  assert.equal(classifySupabaseTableProbeError({ message: 'fetch failed' }), 'connection_error');
});

test('evaluateSystemSetupState returns missing_env when any required Supabase env var is absent', () => {
  const result = evaluateSystemSetupState({
    supabaseUrl: '',
    supabasePublishableKey: '',
    supabaseServiceRoleKey: '',
    tableOutcomes: null,
    hasAdminAccount: false,
  });

  assert.equal(result.status, 'missing_env');
  assert.equal(result.env.supabaseUrl, false);
  assert.equal(result.env.supabasePublishableKey, false);
  assert.equal(result.env.supabaseServiceRoleKey, false);
  assert.equal(result.missingTables.length, REQUIRED_SUPABASE_TABLES.length);
  assert.equal(result.hasAdminAccount, false);
});

test('evaluateSystemSetupState blocks publishable key if deployer accidentally pasted service_role key', () => {
  const serviceJwt = makeJwt({ role: 'service_role' });
  const result = evaluateSystemSetupState({
    supabaseUrl: 'https://demo123.supabase.co',
    supabasePublishableKey: serviceJwt,
    supabaseServiceRoleKey: serviceJwt,
    tableOutcomes: null,
    hasAdminAccount: false,
  });

  assert.equal(result.status, 'missing_env');
  assert.equal(result.env.publishableKeyLeaksSecret, true);
  assert.equal(result.env.supabasePublishableKey, false);
  assert.match(result.errorMessage || '', /service_role/i);
});

test('evaluateSystemSetupState returns missing_tables when connected but schema SQL has not been run yet', () => {
  const outcomes: Partial<Record<RequiredSupabaseTable, TableProbeOutcome>> = {};
  for (const t of REQUIRED_SUPABASE_TABLES) {
    outcomes[t] = t === 'site_settings' ? 'ok' : 'missing_table';
  }

  const result = evaluateSystemSetupState({
    supabaseUrl: 'https://demo123.supabase.co',
    supabasePublishableKey: 'sb_publishable_demo123',
    supabaseServiceRoleKey: 'sb_secret_demo123',
    tableOutcomes: outcomes,
    hasAdminAccount: false,
  });

  assert.equal(result.status, 'missing_tables');
  assert.equal(result.createdTableCount, 1);
  assert.equal(result.totalTableCount, REQUIRED_SUPABASE_TABLES.length);
  assert.ok(result.missingTables.includes('admin_accounts'));
  assert.ok(result.missingTables.includes('product_reviews'));
});

test('evaluateSystemSetupState returns ready when all required tables exist', () => {
  const outcomes: Partial<Record<RequiredSupabaseTable, TableProbeOutcome>> = {};
  for (const t of REQUIRED_SUPABASE_TABLES) {
    outcomes[t] = 'ok';
  }

  const result = evaluateSystemSetupState({
    supabaseUrl: 'https://demo123.supabase.co',
    supabasePublishableKey: 'sb_publishable_demo123',
    supabaseServiceRoleKey: 'sb_secret_demo123',
    tableOutcomes: outcomes,
    hasAdminAccount: true,
  });

  assert.equal(result.status, 'ready');
  assert.equal(result.missingTables.length, 0);
  assert.equal(result.createdTableCount, REQUIRED_SUPABASE_TABLES.length);
  assert.equal(result.hasAdminAccount, true);
});
