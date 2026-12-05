import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type { SystemStatusPayload } from '../utils/supabaseSetupLogic';
import { setupFirstAdmin, type AdminAuthResponse } from '../services/adminApi';
import { ToolBazaarBolt } from './BrandIcons';

interface DatabaseSetupGateProps {
  systemStatus: SystemStatusPayload | null;
  checking: boolean;
  showAdminClaimAfterSql: boolean;
  onRecheck: () => Promise<void>;
  onAdminCreatedAndEnter: (auth: AdminAuthResponse) => void;
  onContinueToLiveStore: () => void;
}

export function DatabaseSetupGate({
  systemStatus,
  checking,
  showAdminClaimAfterSql,
  onRecheck,
  onAdminCreatedAndEnter,
  onContinueToLiveStore,
}: DatabaseSetupGateProps) {
  const [sqlCopied, setSqlCopied] = useState(false);
  const [adminUser, setAdminUser] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  // Auto-poll every 5 seconds while waiting for tables to be created in Supabase SQL Editor
  useEffect(() => {
    if (systemStatus?.status !== 'missing_tables') return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void onRecheck();
      }
    }, 5000);
    return () => window.clearInterval(intervalId);
  }, [systemStatus?.status, onRecheck]);

  const handleCopySql = async () => {
    const sql = systemStatus?.schemaSql || '';
    if (!sql) return;
    try {
      await navigator.clipboard.writeText(sql);
      setSqlCopied(true);
      window.setTimeout(() => setSqlCopied(false), 2400);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = sql;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setSqlCopied(true);
      window.setTimeout(() => setSqlCopied(false), 2400);
    }
  };

  const handleDownloadSql = () => {
    const sql = systemStatus?.schemaSql || '';
    if (!sql) return;
    const blob = new Blob([sql], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'toolbazaar-supabase-schema.sql';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCreateFirstAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    const trimmed = adminUser.trim();
    if (trimmed.length < 3) {
      setAdminError('Admin username must be at least 3 characters.');
      return;
    }
    if (adminPass.length < 8) {
      setAdminError('Admin password must be at least 8 characters.');
      return;
    }
    if (adminPass !== adminConfirm) {
      setAdminError('Passwords do not match.');
      return;
    }
    setAdminBusy(true);
    try {
      const auth = await setupFirstAdmin(trimmed, adminPass);
      onAdminCreatedAndEnter(auth);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Could not create admin account.');
    } finally {
      setAdminBusy(false);
    }
  };

  if (!systemStatus) {
    return <div className="min-h-screen bg-[#090713]" />;
  }

  // Optional final step right after missing_tables transitions to ready and no admin exists yet
  if (showAdminClaimAfterSql && systemStatus?.status === 'ready' && !systemStatus.hasAdminAccount) {
    return (
      <div
        data-testid="setup-admin-claim-screen"
        className="min-h-screen bg-[#090713] text-white flex items-center justify-center px-4 py-10 relative overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0"
          style={{
            background:
              'radial-gradient(ellipse 75% 45% at 50% 0%, rgba(16, 185, 129, 0.2) 0%, rgba(9, 7, 19, 0) 70%)',
          }}
        />
        <div className="relative z-10 w-full max-w-lg rounded-[28px] bg-[#131024]/95 border border-emerald-400/30 p-6 sm:p-8 shadow-[0_24px_64px_rgba(6,4,18,0.85)] space-y-6">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                <Sparkles className="w-3.5 h-3.5" />
                All {systemStatus.totalTableCount} Tables Live
              </span>
              <h1 className="font-display font-extrabold text-xl sm:text-2xl text-white mt-0.5">
                Create Your Admin Account
              </h1>
              <p className="text-xs text-[#A39DC4] mt-1">
                Your Supabase database is live! Set your Admin username &amp; password now — credentials are encrypted and stored inside Supabase{' '}
                <code className="text-[#C4B5FD]">public.admin_accounts</code> (never in{' '}
                <code className="text-[#C4B5FD]">.env</code>).
              </p>
            </div>
          </div>

          <form onSubmit={handleCreateFirstAdmin} className="space-y-4">
            <div>
              <label
                htmlFor="setup-admin-username"
                className="block text-xs font-semibold text-[#CFC9EA] mb-1.5"
              >
                Admin Username
              </label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-[#9A93BA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="setup-admin-username"
                  type="text"
                  required
                  value={adminUser}
                  onChange={(e) => setAdminUser(e.target.value)}
                  placeholder="e.g. owner_admin"
                  className="w-full h-11 pl-10 pr-3.5 rounded-2xl bg-[#1B1732] border border-white/12 text-sm text-white placeholder:text-[#7D769D] focus:outline-none focus:border-[#A855F7]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="setup-admin-password"
                className="block text-xs font-semibold text-[#CFC9EA] mb-1.5"
              >
                Admin Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#9A93BA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="setup-admin-password"
                  type={showPass ? 'text' : 'password'}
                  required
                  value={adminPass}
                  onChange={(e) => setAdminPass(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full h-11 pl-10 pr-11 rounded-2xl bg-[#1B1732] border border-white/12 text-sm text-white placeholder:text-[#7D769D] focus:outline-none focus:border-[#A855F7]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((p) => !p)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-xl hover:bg-white/10 flex items-center justify-center text-[#A39DC4] hover:text-white"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="setup-admin-confirm"
                className="block text-xs font-semibold text-[#CFC9EA] mb-1.5"
              >
                Confirm Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#9A93BA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="setup-admin-confirm"
                  type={showPass ? 'text' : 'password'}
                  required
                  value={adminConfirm}
                  onChange={(e) => setAdminConfirm(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full h-11 pl-10 pr-3.5 rounded-2xl bg-[#1B1732] border border-white/12 text-sm text-white placeholder:text-[#7D769D] focus:outline-none focus:border-[#A855F7]"
                />
              </div>
            </div>

            {adminError && (
              <div
                role="alert"
                className="rounded-2xl bg-rose-500/15 border border-rose-400/35 px-3.5 py-2.5 text-xs font-medium text-rose-200"
              >
                {adminError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="submit"
                disabled={adminBusy}
                className="flex-1 h-11 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#9333EA] hover:from-[#8B5CF6] hover:to-[#A855F7] disabled:opacity-60 text-sm font-bold text-white shadow-[0_8px_24px_rgba(124,58,237,0.45)] flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                {adminBusy ? 'Saving to Supabase...' : 'Create Admin & Launch'}
              </button>
              <button
                type="button"
                onClick={onContinueToLiveStore}
                className="h-11 px-4 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-bold text-[#E2DCFF] flex items-center justify-center gap-1.5"
              >
                <span>Open Store</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const status = systemStatus?.status ?? 'missing_env';
  const env = systemStatus?.env ?? {
    supabaseUrl: false,
    supabasePublishableKey: false,
    supabaseServiceRoleKey: false,
    publishableKeyLeaksSecret: false,
  };

  // STATE: missing_tables — Supabase IS connected, show live SQL code to paste & run
  if (status === 'missing_tables' && systemStatus) {
    const progressPct = Math.round(
      (systemStatus.createdTableCount / Math.max(1, systemStatus.totalTableCount)) * 100
    );

    return (
      <div
        data-testid="setup-missing-tables-screen"
        className="min-h-screen bg-[#090713] text-white px-3 sm:px-6 py-6 sm:py-10 relative overflow-x-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0"
          style={{
            background:
              'radial-gradient(ellipse 80% 45% at 50% -5%, rgba(124, 58, 237, 0.28) 0%, rgba(9, 7, 19, 0) 70%)',
          }}
        />

        <div className="relative z-10 max-w-4xl mx-auto space-y-5">
          {/* Header Card */}
          <div className="rounded-[26px] bg-[#131024]/95 border border-white/12 p-5 sm:p-7 shadow-[0_24px_64px_rgba(6,4,18,0.85)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/18 border border-emerald-400/40 flex items-center justify-center shrink-0">
                  <Database className="w-6 h-6 text-emerald-400" />
                </div>
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Supabase Connected · Schema Required
                  </div>
                  <h1 className="font-display font-extrabold text-xl sm:text-2xl text-white mt-0.5 leading-tight">
                    Create Database Tables to Go Live
                  </h1>
                  <p className="text-xs sm:text-sm text-[#A9A2CA] mt-1">
                    Your Supabase project is connected, but the required database tables are not created yet. Copy the SQL code below, run it once in{' '}
                    <strong className="text-white">Supabase → SQL Editor</strong>, and your website will go live automatically.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void onRecheck()}
                disabled={checking}
                data-testid="verify-tables-btn"
                className="h-11 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#9333EA] hover:from-[#8B5CF6] hover:to-[#A855F7] disabled:opacity-60 text-xs sm:text-sm font-bold text-white shadow-[0_8px_24px_rgba(124,58,237,0.45)] flex items-center justify-center gap-2 shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
                <span>{checking ? 'Checking...' : 'Verify Tables & Go Live'}</span>
              </button>
            </div>

            {/* Table Creation Progress */}
            <div className="mt-5 pt-5 border-t border-white/10 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#D6D0F0]">
                  Required Supabase Tables ({systemStatus.createdTableCount} / {systemStatus.totalTableCount} ready)
                </span>
                <span className="text-[11px] text-[#9E97BE]">
                  Auto-detecting every 5s...
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-white/8 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] to-emerald-400 transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div
                data-testid="supabase-tables-checklist"
                className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 pt-1"
              >
                {systemStatus.tables.map((t) => (
                  <div
                    key={t.name}
                    className={`rounded-xl px-2.5 py-2 border text-xs font-mono flex items-center gap-2 ${
                      t.exists
                        ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-200'
                        : 'bg-[#1A162F] border-amber-400/25 text-amber-200/90'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        t.exists ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    <span className="truncate">{t.name}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 3-Step Guide */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              {
                step: '1',
                title: 'Copy SQL Schema',
                desc: 'Click the Copy SQL Code button below to copy all 11 tables, RLS policies & Realtime triggers.',
              },
              {
                step: '2',
                title: 'Run in Supabase SQL Editor',
                desc: 'Open Supabase Dashboard → SQL Editor → New Query, paste the SQL and press Run.',
              },
              {
                step: '3',
                title: 'Website Goes Live Automatically',
                desc: 'This page detects the created tables in real time and unlocks your store & Admin Panel.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl bg-[#131024]/90 border border-white/10 p-4 flex items-start gap-3"
              >
                <span className="w-7 h-7 rounded-xl bg-[#7C3AED]/25 border border-[#C084FC]/40 text-xs font-extrabold text-[#DDD6FE] flex items-center justify-center shrink-0">
                  {item.step}
                </span>
                <div>
                  <h2 className="font-display font-bold text-xs sm:text-sm text-white">
                    {item.title}
                  </h2>
                  <p className="text-[11px] sm:text-xs text-[#A39DC4] mt-0.5 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Complete Copyable SQL Code Box */}
          <div className="rounded-[24px] bg-[#100D1E] border border-white/12 overflow-hidden shadow-[0_20px_56px_rgba(6,4,18,0.8)]">
            <div className="px-4 sm:px-5 py-3.5 bg-[#17132B] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-mono font-bold text-[#DDD6FE] truncate">
                  supabase/schema.sql
                </span>
                <span className="text-[11px] text-[#9E97BE] hidden sm:inline">
                  · Includes admin_accounts, tools, orders, profiles, reviews &amp; RLS
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadSql}
                  className="h-9 px-3 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-semibold text-[#E2DCFF] inline-flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .sql</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopySql()}
                  data-testid="copy-schema-sql-btn"
                  className={`h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                    sqlCopied
                      ? 'bg-emerald-500 text-[#052014]'
                      : 'bg-[#7C3AED] hover:bg-[#8B5CF6] text-white shadow-[0_4px_16px_rgba(124,58,237,0.45)]'
                  }`}
                >
                  {sqlCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>SQL Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy SQL Code</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <pre
              data-testid="supabase-schema-sql"
              className="p-4 sm:p-5 text-[11px] sm:text-xs font-mono text-[#D7D2F5] overflow-x-auto max-h-[380px] overflow-y-auto leading-relaxed select-all bg-[#0B0916]"
            >
              <code>{systemStatus.schemaSql || '-- Loading schema SQL...'}</code>
            </pre>
          </div>
        </div>
      </div>
    );
  }

  // STATE: missing_env OR connection_error — Own Supabase Integration Required
  const envItems = [
    {
      name: 'NEXT_PUBLIC_SUPABASE_URL',
      scope: 'Public',
      ok: env.supabaseUrl,
      desc: 'Your Supabase Project URL (e.g. https://your-project-ref.supabase.co)',
    },
    {
      name: 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
      scope: 'Public',
      ok: env.supabasePublishableKey,
      desc: 'Your public Publishable / Anon key from Supabase Project Settings → API Keys',
    },
    {
      name: 'SUPABASE_SERVICE_ROLE_KEY',
      scope: 'Server-Only Secret',
      ok: env.supabaseServiceRoleKey,
      desc: 'Private Service Role key kept strictly on the server (never exposed to browser)',
    },
  ];

  return (
    <div
      data-testid={
        status === 'connection_error'
          ? 'setup-connection-error-screen'
          : 'setup-missing-env-screen'
      }
      className="min-h-screen bg-[#090713] text-white flex items-center justify-center px-3 sm:px-6 py-8 relative overflow-x-hidden"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 45% at 50% -5%, rgba(124, 58, 237, 0.28) 0%, rgba(9, 7, 19, 0) 70%)',
        }}
      />

      <div className="relative z-10 w-full max-w-2xl rounded-[28px] bg-[#131024]/95 border border-white/12 p-5 sm:p-8 shadow-[0_24px_64px_rgba(6,4,18,0.85)] space-y-6">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#7C3AED]/20 border border-[#C084FC]/40 flex items-center justify-center shrink-0">
            <ToolBazaarBolt className="w-7 h-7" />
          </div>
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#C4B5FD]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Secure Self-Hosted Setup
            </div>
            <h1 className="font-display font-extrabold text-xl sm:text-2xl text-white mt-0.5 leading-tight">
              {status === 'connection_error'
                ? 'Supabase Connection Failed'
                : 'Connect Your Own Supabase Database'}
            </h1>
            <p className="text-xs sm:text-sm text-[#A9A2CA] mt-1 leading-relaxed">
              {status === 'connection_error'
                ? 'Your environment variables are set, but the server could not authenticate with Supabase. Double-check your Project URL and Service Role Key.'
                : 'No owner credentials or database keys are bundled with this project. Connect your own Supabase project to initialize tables and launch your live store.'}
            </p>
          </div>
        </div>

        {(systemStatus?.errorMessage || env.publishableKeyLeaksSecret) && (
          <div
            role="alert"
            className="rounded-2xl bg-rose-500/15 border border-rose-400/35 px-4 py-3 text-xs font-medium text-rose-200 flex items-start gap-2.5"
          >
            <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <span>
              {systemStatus?.errorMessage ||
                'Security Alert: Do not place a service_role or secret key inside NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.'}
            </span>
          </div>
        )}

        {/* Environment Variables Checklist */}
        <div className="space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#B6AFD4] flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-[#C084FC]" />
            Required Environment Variables (Secrets)
          </h2>

          <div className="space-y-2">
            {envItems.map((item) => (
              <div
                key={item.name}
                className={`rounded-2xl border p-3.5 flex items-start justify-between gap-3 ${
                  item.ok
                    ? 'bg-emerald-500/10 border-emerald-400/30'
                    : 'bg-[#19152E] border-white/10'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="text-xs sm:text-[13px] font-mono font-bold text-white break-all">
                      {item.name}
                    </code>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md ${
                        item.scope === 'Server-Only Secret'
                          ? 'bg-rose-500/18 text-rose-200 border border-rose-400/25'
                          : 'bg-sky-500/18 text-sky-200 border border-sky-400/25'
                      }`}
                    >
                      {item.scope}
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-xs text-[#9E97BE] mt-1">
                    {item.desc}
                  </p>
                </div>

                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-xl shrink-0 ${
                    item.ok
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                      : 'bg-amber-500/18 text-amber-200 border border-amber-400/30'
                  }`}
                >
                  {item.ok ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Connected</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Missing</span>
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* How it works & security guarantee */}
        <div className="rounded-2xl bg-[#1A1631] border border-white/10 p-4 space-y-2 text-xs text-[#C5BFE4]">
          <div className="font-bold text-white flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#C084FC]" />
            Zero-Leak Deployment Workflow
          </div>
          <ol className="list-decimal list-inside space-y-1.5 text-[11px] sm:text-xs text-[#A9A2CA] leading-relaxed">
            <li>
              Create a free project at <strong className="text-white">supabase.com</strong> and copy your Project URL, Publishable/Anon Key, and Service Role Key.
            </li>
            <li>
              Add those 3 variables in your hosting platform&apos;s <strong className="text-white">Environment Variables / Secrets</strong> panel (never commit them to GitHub or <code className="text-[#C4B5FD]">.env</code>).
            </li>
            <li>
              Restart or redeploy — once connected, this screen will automatically show the one-click <strong className="text-white">Supabase SQL Schema</strong> to create all tables and store your encrypted Admin login inside Supabase.
            </li>
          </ol>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-[#8F88B2]">
            Admin username &amp; password are stored encrypted inside Supabase{' '}
            <code className="text-[#C4B5FD]">admin_accounts</code> — never in <code className="text-[#C4B5FD]">.env</code>.
          </p>
          <button
            type="button"
            onClick={() => void onRecheck()}
            disabled={checking}
            data-testid="recheck-supabase-btn"
            className="w-full sm:w-auto h-11 px-5 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#9333EA] hover:from-[#8B5CF6] hover:to-[#A855F7] disabled:opacity-60 text-sm font-bold text-white shadow-[0_8px_24px_rgba(124,58,237,0.45)] flex items-center justify-center gap-2 shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Checking...' : 'Re-check Connection'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
