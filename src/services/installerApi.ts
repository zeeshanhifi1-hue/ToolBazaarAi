import type {
  InstallationGateDecision,
  LiveVerificationReport,
} from '../utils/installationLogic';
import type { SiteSettings } from '../types/store';

export interface SystemBootstrapPayload {
  status: 'ready' | 'setup_required';
  requiresInstallation: boolean;
  reason: InstallationGateDecision['reason'];
  initialStep: InstallationGateDecision['initialStep'];
  currentDomain: string;
  registeredDomain: string | null;
  domainMismatch: boolean;
  hasAdminAccount: boolean;
  latestMigrationVersion: string;
  appliedMigrations: string[];
  pendingMigrations: string[];
  publicConfig?: {
    url: string;
    publishableKey: string;
  };
}

export interface ConsolidatedSqlResponse {
  latestVersion: string;
  includedVersions: string[];
  migrationCount: number;
  generatedAt: string;
  migrations: {
    version: string;
    name: string;
    description: string;
    releasedAt: string;
    tablesIntroduced: string[];
  }[];
  sql: string;
}

export interface ValidateCredentialsResponse {
  ok: true;
  canonicalDomain: string;
  supabaseUrl: string;
  latencyMs: number;
}

export interface CreateInstallerAdminResponse {
  ok: true;
  token: string;
  username: string;
  authUserId: string | null;
  authProvisioned: boolean;
}

export interface CompleteInstallationResponse {
  ok: true;
  canonicalDomain: string;
  settings: SiteSettings;
  persistedToFile: boolean;
  lockedInDb: boolean;
  publicConfig: {
    url: string;
    publishableKey: string;
  };
}

async function installerRequest<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    cache: 'no-store',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message =
      typeof payload.error === 'string'
        ? payload.error
        : `Installer request failed (${res.status})`;
    const err = new Error(message) as Error & {
      status?: number;
      field?: string;
      code?: string;
      report?: LiveVerificationReport;
    };
    err.status = res.status;
    if (typeof payload.field === 'string') err.field = payload.field;
    if (typeof payload.code === 'string') err.code = payload.code;
    if (payload.report && typeof payload.report === 'object') {
      err.report = payload.report as LiveVerificationReport;
    }
    throw err;
  }

  return payload as T;
}

export function fetchSystemBootstrapStatus(
  fresh = false
): Promise<SystemBootstrapPayload> {
  return installerRequest<SystemBootstrapPayload>(
    fresh ? '/api/system/status?fresh=1' : '/api/system/status'
  );
}

export function validateInstallerCredentials(payload: {
  supabaseUrl: string;
  supabasePublishableKey: string;
}): Promise<ValidateCredentialsResponse> {
  return installerRequest<ValidateCredentialsResponse>(
    '/api/installer/validate-credentials',
    {
      method: 'POST',
      body: payload,
    }
  );
}

export function fetchConsolidatedSql(): Promise<ConsolidatedSqlResponse> {
  return installerRequest<ConsolidatedSqlResponse>('/api/installer/sql');
}

export function testInstallerDatabaseConnection(payload: {
  supabaseUrl: string;
  supabasePublishableKey: string;
}): Promise<{ report: LiveVerificationReport }> {
  return installerRequest<{ report: LiveVerificationReport }>(
    '/api/installer/test-connection',
    {
      method: 'POST',
      body: payload,
    }
  );
}

export function createInstallerAdmin(payload: {
  supabaseUrl: string;
  supabasePublishableKey: string;
  username: string;
  password: string;
  confirmPassword: string;
}): Promise<CreateInstallerAdminResponse> {
  return installerRequest<CreateInstallerAdminResponse>(
    '/api/installer/create-admin',
    {
      method: 'POST',
      body: payload,
    }
  );
}

export function uploadInstallerMedia(payload: {
  folder: 'logos';
  filename: string;
  dataBase64: string;
}): Promise<{ url: string }> {
  return installerRequest<{ url: string }>('/api/installer/upload-media', {
    method: 'POST',
    body: payload,
  });
}

export function completeInstallation(payload: {
  supabaseUrl: string;
  supabasePublishableKey: string;
  siteName: string;
  siteTitle: string;
  siteTagline?: string;
  siteDescription: string;
  logoUrl?: string;
  faviconUrl?: string;
}): Promise<CompleteInstallationResponse> {
  return installerRequest<CompleteInstallationResponse>('/api/installer/complete', {
    method: 'POST',
    body: payload,
  });
}
