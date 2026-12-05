import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Globe,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  fetchAdminSystemHealth,
  resolveAdminSystemError,
  type AdminSystemHealthResponse,
} from '../../services/adminApi';
import type { VerificationCheckStatus } from '../../utils/installationLogic';

function HealthBadge({ status }: { status: VerificationCheckStatus }) {
  if (status === 'connected') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3" />
        Connected
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-300 border border-rose-400/35 whitespace-nowrap">
        <AlertCircle className="w-3 h-3" />
        Failed
      </span>
    );
  }
  if (status === 'needs_attention') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-400/35 whitespace-nowrap">
        <AlertTriangle className="w-3 h-3" />
        Needs Attention
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/8 text-[#ABA4CC] border border-white/12 whitespace-nowrap">
      Pending
    </span>
  );
}

export function AdminSystemHealthTab({
  adminToken,
  onUnauthorized,
}: {
  adminToken: string;
  onUnauthorized: () => void;
}) {
  const [health, setHealth] = useState<AdminSystemHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [upgradeCopied, setUpgradeCopied] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const loadHealth = useCallback(
    async (manual = false) => {
      if (manual) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setFetchError(null);
      try {
        const data = await fetchAdminSystemHealth(adminToken);
        setHealth(data);
      } catch (err) {
        const status = (err as Error & { status?: number })?.status;
        if (status === 401) {
          onUnauthorized();
          return;
        }
        setFetchError(
          err instanceof Error ? err.message : 'Unable to fetch live system health diagnostics.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [adminToken, onUnauthorized]
  );

  useEffect(() => {
    void loadHealth(false);
  }, [loadHealth]);

  const handleCopyUpgradeSql = async () => {
    if (!health?.migrations.upgradeSql) return;
    try {
      await navigator.clipboard.writeText(health.migrations.upgradeSql);
      setUpgradeCopied(true);
      window.setTimeout(() => setUpgradeCopied(false), 2400);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = health.migrations.upgradeSql;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setUpgradeCopied(true);
      window.setTimeout(() => setUpgradeCopied(false), 2400);
    }
  };

  const handleResolveError = async (id: string) => {
    setResolvingId(id);
    try {
      await resolveAdminSystemError(adminToken, id);
      setHealth((prev) =>
        prev
          ? {
              ...prev,
              errorLogs: prev.errorLogs.map((entry) =>
                entry.id === id ? { ...entry, resolved: true } : entry
              ),
              unresolvedErrorCount: Math.max(0, prev.unresolvedErrorCount - 1),
            }
          : prev
      );
    } catch (err) {
      const status = (err as Error & { status?: number })?.status;
      if (status === 401) {
        onUnauthorized();
      }
    } finally {
      setResolvingId(null);
    }
  };

  if (loading && !health) {
    return (
      <div className="rounded-2xl bg-[#141126] border border-white/10 p-10 text-center text-sm text-[#A39DC4] flex items-center justify-center gap-2.5">
        <Loader2 className="w-4 h-4 animate-spin text-[#A855F7]" />
        Running live Supabase health, schema &amp; error diagnostics...
      </div>
    );
  }

  const tableChecks = health?.report.checks.filter((c) => c.category === 'table') ?? [];
  const systemChecks = health?.report.checks.filter((c) => c.category !== 'table') ?? [];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-[#141126] border border-white/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#C084FC]" />
            <h2 className="font-display font-extrabold text-base sm:text-lg text-white">
              Real-Time System Health &amp; Error Diagnostics
            </h2>
          </div>
          <p className="text-xs text-[#9E97BE]">
            Admin-only diagnostics. Public storefront visitors never see technical database,
            SQL, or backend errors.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadHealth(true)}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-[#7C3AED] hover:bg-[#8B5CF6] disabled:opacity-60 text-xs font-extrabold text-white shadow-[0_6px_18px_rgba(124,58,237,0.35)] shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Checking Live...' : 'Run Live Health Check'}
        </button>
      </div>

      {fetchError && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-500/15 border border-rose-400/35 px-4 py-3 text-xs font-semibold text-rose-200 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{fetchError}</span>
        </div>
      )}

      {health && (
        <>
          {/* Live Status Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-[#141126] border border-white/10 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#A39DC4]">
                  Supabase Connection
                </span>
                <Database className="w-4 h-4 text-[#C084FC]" />
              </div>
              <div className="pt-0.5">
                <HealthBadge status={health.connected ? 'connected' : 'failed'} />
              </div>
              <div className="text-[11px] text-[#9E97BE] truncate font-mono">
                {health.supabaseHost || 'Not configured'} · {health.report.latencyMs}ms
              </div>
            </div>

            <div className="rounded-2xl bg-[#141126] border border-white/10 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#A39DC4]">
                  Tables &amp; Schema
                </span>
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="font-display font-extrabold text-xl text-white tabular-nums">
                {health.report.summary.tablesVerified} / {health.report.summary.tablesTotal}
              </div>
              <div className="text-[11px] text-[#9E97BE]">
                {health.report.missingTables.length === 0
                  ? 'All required tables present'
                  : `${health.report.missingTables.length} table(s) need upgrade`}
              </div>
            </div>

            <div className="rounded-2xl bg-[#141126] border border-white/10 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#A39DC4]">
                  Migration Status
                </span>
                <Wrench className="w-4 h-4 text-sky-400" />
              </div>
              <div className="font-display font-extrabold text-xl text-white">
                {health.migrations.pendingVersions.length === 0
                  ? `Up to date (${health.migrations.latestVersion})`
                  : `${health.migrations.pendingVersions.length} Pending`}
              </div>
              <div className="text-[11px] text-[#9E97BE]">
                Latest schema: {health.migrations.latestVersion}
              </div>
            </div>

            <div className="rounded-2xl bg-[#141126] border border-white/10 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#A39DC4]">
                  Domain &amp; Lock
                </span>
                <Globe className="w-4 h-4 text-amber-400" />
              </div>
              <div className="text-xs font-bold text-white truncate font-mono pt-1">
                {health.currentDomain}
              </div>
              <div className="text-[11px] text-[#9E97BE] flex items-center gap-1">
                <Lock className="w-3 h-3 text-emerald-400" />
                {health.installationLocked
                  ? `Locked (${health.configSource})`
                  : `Active via ${health.configSource}`}
              </div>
            </div>
          </div>

          {/* Pending Migrations & Safe Non-Destructive Upgrade Panel */}
          <div className="rounded-2xl bg-[#141126] border border-white/10 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-sm sm:text-base text-white flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-[#C084FC]" />
                  Database Schema Migrations &amp; Safe Upgrade
                </h3>
                <p className="text-xs text-[#9E97BE] mt-0.5">
                  Non-destructive migrations preserve all existing tables, users, products, and
                  orders.
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold self-start ${
                  health.migrations.pendingVersions.length === 0
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                    : 'bg-amber-500/15 text-amber-200 border border-amber-400/35'
                }`}
              >
                {health.migrations.pendingVersions.length === 0
                  ? `All migrations applied (${health.migrations.latestVersion})`
                  : `Pending: ${health.migrations.pendingVersions.join(', ')}`}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {health.migrations.allMigrations.map((m) => (
                <div
                  key={m.version}
                  className="rounded-xl bg-[#1A1631] border border-white/8 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-2 py-0.5 rounded bg-[#7C3AED]/25 text-[#DDD6FE] font-mono text-[11px] font-bold">
                        {m.version}
                      </span>
                      <span className="text-xs font-bold text-white truncate">{m.name}</span>
                    </div>
                    <HealthBadge status={m.applied ? 'connected' : 'needs_attention'} />
                  </div>
                  <p className="text-[11px] text-[#A59EC7] leading-relaxed">
                    {m.description}
                  </p>
                  <p className="text-[10px] text-[#847CA6]">
                    Recovery note: {m.rollbackGuidance}
                  </p>
                </div>
              ))}
            </div>

            {health.migrations.upgradeSql && (
              <div className="rounded-xl bg-[#0B0816] border border-amber-400/30 overflow-hidden">
                <div className="px-4 py-3 bg-amber-500/10 border-b border-amber-400/20 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-amber-200">
                    Safe Upgrade SQL Ready ({health.migrations.pendingVersions.join(', ')}) —
                    Run in Supabase SQL Editor, then click Verify
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyUpgradeSql()}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#7C3AED] hover:bg-[#8B5CF6] text-xs font-bold text-white"
                    >
                      {upgradeCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Copied Upgrade SQL
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy Upgrade SQL
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void loadHealth(true)}
                      disabled={refreshing}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                      />
                      Verify Migrations
                    </button>
                  </div>
                </div>
                <pre className="p-3.5 max-h-56 overflow-auto text-[11px] font-mono text-[#CFC8F2] leading-relaxed">
                  {health.migrations.upgradeSql}
                </pre>
              </div>
            )}
          </div>

          {/* Live Architecture & Per-Table Verification Matrix */}
          <div className="rounded-2xl bg-[#141126] border border-white/10 p-5 space-y-4">
            <h3 className="font-display font-bold text-sm sm:text-base text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-[#C084FC]" />
              Live Database &amp; RLS Verification
            </h3>

            <div className="rounded-xl bg-[#1A1631] border border-white/8 divide-y divide-white/[0.06]">
              {systemChecks.map((check) => (
                <div
                  key={check.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-bold text-white">{check.label}</div>
                    <div className="text-[11px] text-[#A59EC7]">{check.detail}</div>
                    {check.solution && (
                      <div className="text-[11px] text-amber-200/90">
                        Recommended fix: {check.solution}
                      </div>
                    )}
                  </div>
                  <HealthBadge status={check.status} />
                </div>
              ))}
            </div>

            {tableChecks.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {tableChecks.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-xl bg-[#1A1631] border border-white/8 px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="font-mono text-xs text-white truncate">
                      {t.label.replace(/^Table:\s*/i, '')}
                    </span>
                    <HealthBadge status={t.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Admin-Only System Error Diagnostics Log */}
          <div className="rounded-2xl bg-[#141126] border border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-sm sm:text-base text-white flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                  Admin-Only System Error Logs
                </h3>
                <p className="text-xs text-[#9E97BE] mt-0.5">
                  Sanitized database, connection, and backend diagnostics captured privately for
                  administrators.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white/8 text-xs font-bold text-[#DDD6FE] tabular-nums">
                {health.unresolvedErrorCount} active
              </span>
            </div>

            {health.errorLogs.length === 0 ? (
              <div className="rounded-xl bg-emerald-500/8 border border-emerald-400/20 p-5 text-center text-xs text-emerald-200 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                No system errors recorded. All services are operating cleanly.
              </div>
            ) : (
              <div className="space-y-2.5">
                {health.errorLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                      entry.resolved
                        ? 'bg-[#17132A]/60 border-white/6 opacity-70'
                        : entry.severity === 'critical' || entry.severity === 'error'
                          ? 'bg-rose-500/10 border-rose-400/30'
                          : 'bg-amber-500/10 border-amber-400/25'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-black/30 text-[10px] font-extrabold uppercase tracking-wider text-white">
                          {entry.severity}
                        </span>
                        <span className="font-mono text-[11px] text-[#C4B5FD]">
                          {entry.category} · {entry.source}
                        </span>
                        <span className="text-[11px] text-[#9E97BE]">
                          {new Date(entry.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-xs text-white break-words">{entry.message}</p>
                    </div>

                    {entry.resolved ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300 shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Resolved
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={resolvingId === entry.id}
                        onClick={() => void handleResolveError(entry.id)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white/10 hover:bg-white/16 text-xs font-bold text-white shrink-0"
                      >
                        {resolvingId === entry.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        Mark Resolved
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
