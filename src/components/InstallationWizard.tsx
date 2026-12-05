import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  UserCheck,
} from 'lucide-react';
import { ToolBazaarBolt } from './BrandIcons';
import type {
  CompleteInstallationResponse,
  ConsolidatedSqlResponse,
  SystemBootstrapPayload,
} from '../services/installerApi';
import {
  completeInstallation,
  createInstallerAdmin,
  fetchConsolidatedSql,
  testInstallerDatabaseConnection,
  uploadInstallerMedia,
  validateInstallerCredentials,
} from '../services/installerApi';
import type {
  LiveVerificationReport,
  VerificationCheckStatus,
} from '../utils/installationLogic';
import type { AdminAuthResponse } from '../services/adminApi';

type WizardStepId = 'welcome' | 'credentials' | 'sql' | 'verify' | 'admin' | 'finish';

const WIZARD_STEPS: { id: WizardStepId; label: string; shortLabel: string }[] = [
  { id: 'welcome', label: 'Welcome', shortLabel: 'Welcome' },
  { id: 'credentials', label: 'Connect Supabase', shortLabel: 'Supabase' },
  { id: 'sql', label: 'Database SQL', shortLabel: 'SQL Setup' },
  { id: 'verify', label: 'Verify Database', shortLabel: 'Verify' },
  { id: 'admin', label: 'Admin Account', shortLabel: 'Admin' },
  { id: 'finish', label: 'Final Config', shortLabel: 'Finish' },
];

interface InstallationWizardProps {
  systemStatus: SystemBootstrapPayload;
  onAdminAuthenticated?: (auth: AdminAuthResponse) => void;
  onInstallationCompleted: (result: CompleteInstallationResponse) => void;
}

function StatusBadge({ status }: { status: VerificationCheckStatus }) {
  if (status === 'connected') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3" />
        Connected
      </span>
    );
  }
  if (status === 'checking') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/15 text-sky-300 border border-sky-400/30 whitespace-nowrap">
        <Loader2 className="w-3 h-3 animate-spin" />
        Checking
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

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export function InstallationWizard({
  systemStatus,
  onAdminAuthenticated,
  onInstallationCompleted,
}: InstallationWizardProps) {
  const [step, setStep] = useState<WizardStepId>('welcome');

  // Step 2: Supabase Public Credentials (NEVER asks for Service Role Key)
  const [supabaseUrl, setSupabaseUrl] = useState(systemStatus.publicConfig?.url || '');
  const [supabasePublishableKey, setSupabasePublishableKey] = useState(
    systemStatus.publicConfig?.publishableKey || ''
  );
  const [credValidating, setCredValidating] = useState(false);
  const [credError, setCredError] = useState<string | null>(null);
  const [credLatencyMs, setCredLatencyMs] = useState<number | null>(null);

  // Step 3: Consolidated SQL
  const [sqlBundle, setSqlBundle] = useState<ConsolidatedSqlResponse | null>(null);
  const [sqlLoading, setSqlLoading] = useState(false);
  const [sqlError, setSqlError] = useState<string | null>(null);
  const [sqlCopied, setSqlCopied] = useState(false);

  // Step 4: Live Verification
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [report, setReport] = useState<LiveVerificationReport | null>(null);

  // Step 5: Admin Account Creation
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [adminCreating, setAdminCreating] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminCreatedInWizard, setAdminCreatedInWizard] = useState(false);

  // Step 6: Final Website Configuration
  const [siteName, setSiteName] = useState('ToolBazaar');
  const [siteTitle, setSiteTitle] = useState(
    'ToolBazaar — Premium Digital Tools & Subscriptions'
  );
  const [siteDescription, setSiteDescription] = useState(
    'Instant access to premium AI, design, video editing, and productivity tools with verified delivery.'
  );
  const [logoUrl, setLogoUrl] = useState('');
  const [faviconUrl, setFaviconUrl] = useState('');
  const [uploadingField, setUploadingField] = useState<'logo' | 'favicon' | null>(null);
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);

  const currentStepIndex = WIZARD_STEPS.findIndex((s) => s.id === step);

  const loadSqlBundle = useCallback(async () => {
    setSqlLoading(true);
    setSqlError(null);
    try {
      const data = await fetchConsolidatedSql();
      setSqlBundle(data);
    } catch (err) {
      setSqlError(
        err instanceof Error ? err.message : 'Unable to load the consolidated SQL script.'
      );
    } finally {
      setSqlLoading(false);
    }
  }, []);

  useEffect(() => {
    if (step === 'sql' && !sqlBundle && !sqlLoading) {
      void loadSqlBundle();
    }
  }, [step, sqlBundle, sqlLoading, loadSqlBundle]);

  const handleValidateCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredError(null);
    setCredValidating(true);
    try {
      const res = await validateInstallerCredentials({
        supabaseUrl: supabaseUrl.trim(),
        supabasePublishableKey: supabasePublishableKey.trim(),
      });
      setSupabaseUrl(res.supabaseUrl);
      setCredLatencyMs(res.latencyMs);
      setReport(null);
      setStep('sql');
    } catch (err) {
      setCredError(
        err instanceof Error ? err.message : 'Could not validate Supabase credentials.'
      );
    } finally {
      setCredValidating(false);
    }
  };

  const handleCopySql = async () => {
    if (!sqlBundle?.sql) return;
    try {
      await navigator.clipboard.writeText(sqlBundle.sql);
      setSqlCopied(true);
      window.setTimeout(() => setSqlCopied(false), 2400);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = sqlBundle.sql;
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
    if (!sqlBundle?.sql) return;
    const blob = new Blob([sqlBundle.sql], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `toolbazaar-consolidated-${sqlBundle.latestVersion}.sql`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRunLiveVerification = async () => {
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await testInstallerDatabaseConnection({
        supabaseUrl: supabaseUrl.trim(),
        supabasePublishableKey: supabasePublishableKey.trim(),
      });
      setReport(res.report);
    } catch (err) {
      const e = err as Error & { report?: LiveVerificationReport };
      setVerifyError(e.message || 'Database connection verification failed.');
      if (e.report) {
        setReport(e.report);
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);

    const trimmedUser = adminUsername.trim();
    if (trimmedUser.length < 3) {
      setAdminError('Admin username must be at least 3 characters.');
      return;
    }
    if (adminPassword.length < 8) {
      setAdminError('Admin password must be at least 8 characters.');
      return;
    }
    if (adminPassword !== confirmPassword) {
      setAdminError('Admin password and confirm password do not match.');
      return;
    }

    setAdminCreating(true);
    try {
      const res = await createInstallerAdmin({
        supabaseUrl: supabaseUrl.trim(),
        supabasePublishableKey: supabasePublishableKey.trim(),
        username: trimmedUser,
        password: adminPassword,
        confirmPassword,
      });
      setAdminCreatedInWizard(true);
      onAdminAuthenticated?.({
        token: res.token,
        username: res.username,
        supabaseAdminConnected: true,
      });
      setStep('finish');
    } catch (err) {
      setAdminError(
        err instanceof Error ? err.message : 'Unable to create administrator account.'
      );
    } finally {
      setAdminCreating(false);
    }
  };

  const handleUploadBrandingImage = async (
    target: 'logo' | 'favicon',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingField(target);
    setCompleteError(null);
    try {
      const dataBase64 = await readFileAsBase64(file);
      const res = await uploadInstallerMedia({
        folder: 'logos',
        filename: file.name,
        dataBase64,
      });
      if (target === 'logo') {
        setLogoUrl(res.url);
      } else {
        setFaviconUrl(res.url);
      }
    } catch (err) {
      setCompleteError(
        err instanceof Error ? err.message : 'Could not upload selected image.'
      );
    } finally {
      setUploadingField(null);
    }
  };

  const handleCompleteInstallation = async (e: React.FormEvent) => {
    e.preventDefault();
    setCompleteError(null);
    if (!siteName.trim()) {
      setCompleteError('Please enter your Website Name.');
      return;
    }
    setCompleting(true);
    try {
      const res = await completeInstallation({
        supabaseUrl: supabaseUrl.trim(),
        supabasePublishableKey: supabasePublishableKey.trim(),
        siteName: siteName.trim(),
        siteTitle: siteTitle.trim() || `${siteName.trim()} — Premium Digital Tools`,
        siteDescription: siteDescription.trim(),
        logoUrl: logoUrl.trim(),
        faviconUrl: faviconUrl.trim(),
      });
      onInstallationCompleted(res);
    } catch (err) {
      setCompleteError(
        err instanceof Error ? err.message : 'Could not finalize installation.'
      );
    } finally {
      setCompleting(false);
    }
  };

  const tableChecks = report?.checks.filter((c) => c.category === 'table') ?? [];
  const otherChecks = report?.checks.filter((c) => c.category !== 'table') ?? [];

  return (
    <div className="min-h-screen bg-[#090713] text-white relative overflow-x-hidden flex flex-col">
      {/* ToolBazaar ambient purple radial backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 48% at 50% -10%, rgba(124, 58, 237, 0.28) 0%, rgba(9, 7, 19, 0) 70%)',
        }}
      />

      {/* Top Installer Bar */}
      <header className="relative z-10 border-b border-white/[0.08] bg-[#0B0818]/90 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#7C3AED]/20 border border-[#C084FC]/35 flex items-center justify-center shrink-0">
              <ToolBazaarBolt className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-extrabold text-base sm:text-lg leading-tight tracking-tight">
                <span className="text-[#B688FF]">Tool</span>
                <span className="text-white">Bazaar</span>
              </div>
              <p className="text-[11px] text-[#9E97BE] truncate">
                Universal Installation Wizard · Schema {systemStatus.latestMigrationVersion}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#191430] border border-white/10 text-[11px] font-semibold text-[#C8C1E8] max-w-[190px] sm:max-w-[260px] truncate">
              <Globe className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
              <span className="truncate">{systemStatus.currentDomain}</span>
            </span>
          </div>
        </div>
      </header>

      {/* Main Centered Container */}
      <main className="relative z-10 flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col gap-6">
        {/* Progress Stepper */}
        <nav aria-label="Installation progress" className="w-full">
          <ol className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {WIZARD_STEPS.map((item, idx) => {
              const isCompleted = idx < currentStepIndex;
              const isActive = idx === currentStepIndex;
              return (
                <li
                  key={item.id}
                  className={`rounded-xl border px-3 py-2.5 flex items-center gap-2 transition-all ${
                    isActive
                      ? 'bg-[#7C3AED]/20 border-[#A855F7]/70 text-white shadow-[0_0_20px_rgba(124,58,237,0.22)]'
                      : isCompleted
                        ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-200'
                        : 'bg-[#120F22] border-white/[0.08] text-[#8E87B0]'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-[#7C3AED] text-white'
                        : isCompleted
                          ? 'bg-emerald-500 text-[#051B11]'
                          : 'bg-white/10 text-[#9F98BF]'
                    }`}
                  >
                    {isCompleted ? <Check className="w-3 h-3 stroke-[3]" /> : idx + 1}
                  </span>
                  <span className="text-[11px] sm:text-xs font-bold truncate">
                    {item.shortLabel}
                  </span>
                </li>
              );
            })}
          </ol>
        </nav>

        {/* Domain Change Notice (shown prominently whenever a new domain is detected) */}
        {systemStatus.domainMismatch && systemStatus.registeredDomain && (
          <div
            role="alert"
            className="rounded-2xl bg-amber-500/12 border border-amber-400/35 px-4 sm:px-5 py-3.5 flex items-start gap-3"
          >
            <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs sm:text-sm">
              <p className="font-bold text-amber-200">
                New Deployment Domain Detected — Fresh Installation Required
              </p>
              <p className="text-amber-100/85 leading-relaxed">
                This build was previously configured for{' '}
                <span className="font-mono font-bold text-white">
                  {systemStatus.registeredDomain}
                </span>
                , and is now running on{' '}
                <span className="font-mono font-bold text-white">
                  {systemStatus.currentDomain}
                </span>
                . For security and data isolation, the previous database configuration is not
                reused. Connect a dedicated Supabase project below.
              </p>
            </div>
          </div>
        )}

        {/* Active Step Card */}
        <section className="rounded-[24px] bg-[#131024] border border-white/10 shadow-[0_24px_60px_rgba(4,2,14,0.65)] p-5 sm:p-8">
          {/* ============================================================== */}
          {/* STEP 1: WELCOME SCREEN                                         */}
          {/* ============================================================== */}
          {step === 'welcome' && (
            <div className="space-y-6">
              <div className="flex flex-col items-center text-center max-w-2xl mx-auto pt-2 space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#7C3AED]/30 to-[#A855F7]/15 border border-[#C084FC]/40 flex items-center justify-center shadow-[0_0_32px_rgba(124,58,237,0.35)]">
                  <ToolBazaarBolt className="w-9 h-9" />
                </div>
                <div className="space-y-2">
                  <h1 className="font-display font-extrabold text-2xl sm:text-4xl tracking-tight text-white">
                    WELCOME TO TOOL BAZAR
                  </h1>
                  <p className="text-sm sm:text-base text-[#BEB7DE] leading-relaxed">
                    Let&apos;s set up your application and connect your database.
                  </p>
                </div>
              </div>

              {/* Automatic Requirements Detection Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-2">
                <div className="rounded-2xl bg-[#1A1631] border border-white/10 p-4 space-y-2">
                  <div className="w-9 h-9 rounded-xl bg-[#7C3AED]/20 border border-[#C084FC]/30 flex items-center justify-center text-[#C4B5FD]">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <h2 className="font-display font-bold text-sm text-white">
                    1. Public Supabase Credentials
                  </h2>
                  <p className="text-xs text-[#A59EC7] leading-relaxed">
                    Only your <strong className="text-white">Project URL</strong> and{' '}
                    <strong className="text-white">Publishable / Anon Key</strong> are required.
                    Secret keys are never requested in the browser.
                  </p>
                </div>

                <div className="rounded-2xl bg-[#1A1631] border border-white/10 p-4 space-y-2">
                  <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300">
                    <Database className="w-4 h-4" />
                  </div>
                  <h2 className="font-display font-bold text-sm text-white">
                    2. Single Consolidated SQL ({systemStatus.latestMigrationVersion})
                  </h2>
                  <p className="text-xs text-[#A59EC7] leading-relaxed">
                    One idempotent SQL script creates all tables, triggers, RLS security
                    policies, RPC functions, and migration tracking safely.
                  </p>
                </div>

                <div className="rounded-2xl bg-[#1A1631] border border-white/10 p-4 space-y-2">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <h2 className="font-display font-bold text-sm text-white">
                    3. Live Verification &amp; Admin Lock
                  </h2>
                  <p className="text-xs text-[#A59EC7] leading-relaxed">
                    Every table, column, policy, and RPC is verified live against Supabase before
                    creating your admin account and locking installation to{' '}
                    <span className="font-mono text-white">{systemStatus.currentDomain}</span>.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-white/10">
                <p className="text-xs text-[#9C95BC]">
                  Estimated setup time: 2 minutes · Real Supabase PostgreSQL connection
                </p>
                <button
                  type="button"
                  onClick={() => setStep('credentials')}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-12 px-7 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#9333EA] hover:from-[#8B5CF6] hover:to-[#A855F7] text-sm font-extrabold text-white shadow-[0_10px_28px_rgba(124,58,237,0.45)] transition-all active:scale-[0.98]"
                >
                  <span>Start Installation</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 2: CONNECT SUPABASE (PUBLIC CREDENTIALS ONLY)             */}
          {/* ============================================================== */}
          {step === 'credentials' && (
            <form onSubmit={handleValidateCredentials} className="space-y-6">
              <div className="space-y-1.5">
                <h1 className="font-display font-extrabold text-xl sm:text-2xl text-white">
                  Connect Your Supabase Project
                </h1>
                <p className="text-xs sm:text-sm text-[#AFA8CF]">
                  Enter your Supabase Project URL and Publishable (or Anon) Key from{' '}
                  <strong className="text-white">
                    Supabase Dashboard → Project Settings → API
                  </strong>
                  .
                </p>
              </div>

              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/25 px-4 py-3 flex items-start gap-3">
                <Lock className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                <p className="text-xs text-emerald-100/90 leading-relaxed">
                  <strong>Security guarantee:</strong> This installer never asks for your{' '}
                  <code className="font-mono text-emerald-200">SUPABASE_SERVICE_ROLE_KEY</code>{' '}
                  or secret key. Privileged keys are automatically blocked if entered here.
                </p>
              </div>

              {credError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-200"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                  <span>{credError}</span>
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="installer-supabase-url"
                    className="block text-xs font-bold text-[#DDD6FE] mb-1.5"
                  >
                    Supabase Project URL <span className="text-rose-400">*</span>
                  </label>
                  <input
                    id="installer-supabase-url"
                    type="url"
                    required
                    autoComplete="off"
                    placeholder="https://your-project-ref.supabase.co"
                    value={supabaseUrl}
                    onChange={(e) => setSupabaseUrl(e.target.value)}
                    className="w-full h-12 px-4 rounded-xl bg-[#1B1733] border border-white/15 focus:border-[#A855F7] text-sm text-white placeholder:text-[#78709B] focus:outline-none font-mono"
                  />
                  <p className="text-[11px] text-[#8E87B0] mt-1">
                    Must be an HTTPS Supabase endpoint (for example,{' '}
                    <code className="text-[#C4B5FD]">https://abcdefghij.supabase.co</code>).
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="installer-supabase-key"
                    className="block text-xs font-bold text-[#DDD6FE] mb-1.5"
                  >
                    Supabase Publishable Key (or Anon Key){' '}
                    <span className="text-rose-400">*</span>
                  </label>
                  <textarea
                    id="installer-supabase-key"
                    required
                    rows={3}
                    autoComplete="off"
                    placeholder="sb_publishable_... or eyJhbGciOiJIUzI1NiIs..."
                    value={supabasePublishableKey}
                    onChange={(e) => setSupabasePublishableKey(e.target.value)}
                    className="w-full p-3.5 rounded-xl bg-[#1B1733] border border-white/15 focus:border-[#A855F7] text-xs sm:text-sm text-white placeholder:text-[#78709B] focus:outline-none font-mono resize-y"
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setStep('welcome')}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-white/8 hover:bg-white/14 text-xs sm:text-sm font-bold text-[#DFD9F8] transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="submit"
                  disabled={credValidating}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-11 px-6 rounded-xl bg-[#7C3AED] hover:bg-[#8B5CF6] disabled:opacity-60 text-xs sm:text-sm font-extrabold text-white shadow-[0_8px_22px_rgba(124,58,237,0.4)] transition-all"
                >
                  {credValidating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Validating Connection...
                    </>
                  ) : (
                    <>
                      Validate &amp; Continue
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* ============================================================== */}
          {/* STEP 3: CONSOLIDATED DATABASE SQL INSTALLATION                 */}
          {/* ============================================================== */}
          {step === 'sql' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="space-y-1">
                  <h1 className="font-display font-extrabold text-xl sm:text-2xl text-white">
                    Run Consolidated Database SQL
                  </h1>
                  <p className="text-xs sm:text-sm text-[#AFA8CF]">
                    Copy and execute this single version-controlled SQL script in your Supabase
                    SQL Editor to initialize all tables, RLS policies, and functions.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#7C3AED]/20 border border-[#A855F7]/40 text-xs font-bold text-[#DDD6FE]">
                    SQL Version: {sqlBundle?.latestVersion || systemStatus.latestMigrationVersion}
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-xs font-bold text-amber-200">
                    {report?.ok ? 'Status: Verified' : 'Status: Ready to Execute'}
                  </span>
                </div>
              </div>

              {credLatencyMs !== null && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300" />
                  <span>
                    Supabase endpoint reached ({credLatencyMs}ms):{' '}
                    <code className="font-mono text-white">{supabaseUrl}</code>
                  </span>
                </div>
              )}

              {/* Clear Step-by-Step Instructions */}
              <div className="rounded-2xl bg-[#1A1631] border border-white/10 p-4 space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#C4B5FD]">
                  Execution Steps (Safe &amp; Idempotent — Never Drops Tables)
                </h2>
                <ol className="text-xs sm:text-sm text-[#D6D0F0] space-y-1.5 list-decimal list-inside">
                  <li>
                    Open your Supabase project dashboard and click{' '}
                    <strong className="text-white">SQL Editor → New Query</strong>.
                  </li>
                  <li>
                    Click <strong className="text-white">Copy SQL</strong> below and paste the
                    entire consolidated script into the editor.
                  </li>
                  <li>
                    Click <strong className="text-white">Run</strong> and wait until Supabase
                    reports <code className="text-emerald-300 font-mono">Success</code>.
                  </li>
                  <li>
                    Return here and click{' '}
                    <strong className="text-white">Continue to Verification</strong> to run live
                    checks on every table and policy.
                  </li>
                </ol>
              </div>

              {/* Included Migration Versions */}
              {sqlBundle && sqlBundle.migrations.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {sqlBundle.migrations.map((m) => (
                    <div
                      key={m.version}
                      className="rounded-xl bg-[#17132B] border border-white/8 px-3.5 py-2.5 flex items-start gap-2.5"
                    >
                      <span className="px-2 py-0.5 rounded-md bg-[#7C3AED]/25 text-[#DDD6FE] font-mono text-[11px] font-bold shrink-0">
                        {m.version}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{m.name}</div>
                        <div className="text-[11px] text-[#9E97BE] line-clamp-2">
                          {m.description}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* SQL Viewer + Action Bar */}
              <div className="rounded-2xl bg-[#0B0816] border border-white/12 overflow-hidden">
                <div className="px-4 py-3 bg-[#151129] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-mono text-[#B7B0D8]">
                    toolbazaar-consolidated-
                    {sqlBundle?.latestVersion || systemStatus.latestMigrationVersion}.sql
                    {sqlBundle
                      ? ` · ${sqlBundle.migrationCount} migrations · ${(sqlBundle.sql.length / 1024).toFixed(1)} KB`
                      : ''}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopySql()}
                      disabled={!sqlBundle?.sql}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#7C3AED] hover:bg-[#8B5CF6] disabled:opacity-50 text-xs font-bold text-white transition-colors"
                    >
                      {sqlCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Copied SQL!
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy SQL
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadSql}
                      disabled={!sqlBundle?.sql}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-white/8 hover:bg-white/15 disabled:opacity-50 text-xs font-bold text-[#DDD6FE] transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                  </div>
                </div>

                {sqlLoading ? (
                  <div className="p-8 text-center text-xs text-[#A39DC4] flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Compiling consolidated SQL script...
                  </div>
                ) : sqlError ? (
                  <div className="p-6 text-center space-y-3">
                    <p className="text-xs text-rose-300">{sqlError}</p>
                    <button
                      type="button"
                      onClick={() => void loadSqlBundle()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-white"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Retry Loading SQL
                    </button>
                  </div>
                ) : (
                  <pre className="p-4 max-h-[300px] overflow-auto text-[11px] leading-relaxed font-mono text-[#CFC8F2] select-all">
                    {sqlBundle?.sql || ''}
                  </pre>
                )}
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setStep('credentials')}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-white/8 hover:bg-white/14 text-xs sm:text-sm font-bold text-[#DFD9F8]"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Edit Supabase Credentials
                </button>
                <button
                  type="button"
                  onClick={() => setStep('verify')}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-11 px-6 rounded-xl bg-[#7C3AED] hover:bg-[#8B5CF6] text-xs sm:text-sm font-extrabold text-white shadow-[0_8px_22px_rgba(124,58,237,0.4)]"
                >
                  Continue to Verification
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 4: LIVE DATABASE VERIFICATION                             */}
          {/* ============================================================== */}
          {step === 'verify' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1">
                  <h1 className="font-display font-extrabold text-xl sm:text-2xl text-white">
                    Live Database Verification
                  </h1>
                  <p className="text-xs sm:text-sm text-[#AFA8CF]">
                    Run a real live verification against your Supabase database to confirm
                    tables, columns, functions, RLS policies, and schema version.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleRunLiveVerification()}
                  disabled={verifying}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#9333EA] hover:from-[#8B5CF6] hover:to-[#A855F7] disabled:opacity-60 text-xs sm:text-sm font-extrabold text-white shadow-[0_10px_28px_rgba(124,58,237,0.45)] shrink-0"
                >
                  {verifying ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      CHECKING DATABASE...
                    </>
                  ) : (
                    <>
                      <Database className="w-4 h-4" />
                      TEST DATABASE CONNECTION
                    </>
                  )}
                </button>
              </div>

              {verifyError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-200"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                  <span>{verifyError}</span>
                </div>
              )}

              {/* Summary Metrics Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-[#1A1631] border border-white/10 p-3.5">
                  <div className="text-[11px] font-semibold text-[#9F98BF]">Connection</div>
                  <div className="mt-1.5">
                    <StatusBadge
                      status={
                        verifying
                          ? 'checking'
                          : !report
                            ? 'pending'
                            : report.connected
                              ? 'connected'
                              : 'failed'
                      }
                    />
                  </div>
                </div>

                <div className="rounded-2xl bg-[#1A1631] border border-white/10 p-3.5">
                  <div className="text-[11px] font-semibold text-[#9F98BF]">
                    Tables Verified
                  </div>
                  <div className="mt-1 font-display font-extrabold text-lg text-white tabular-nums">
                    {report
                      ? `${report.summary.tablesVerified} / ${report.summary.tablesTotal}`
                      : '— / 14'}
                  </div>
                </div>

                <div className="rounded-2xl bg-[#1A1631] border border-white/10 p-3.5">
                  <div className="text-[11px] font-semibold text-[#9F98BF]">
                    Schema Version
                  </div>
                  <div className="mt-1 font-display font-extrabold text-lg text-white">
                    {report
                      ? report.summary.appliedMigrations.length > 0
                        ? report.summary.appliedMigrations[
                            report.summary.appliedMigrations.length - 1
                          ]
                        : 'Pending'
                      : 'Pending'}
                  </div>
                </div>

                <div className="rounded-2xl bg-[#1A1631] border border-white/10 p-3.5">
                  <div className="text-[11px] font-semibold text-[#9F98BF]">Latency</div>
                  <div className="mt-1 font-display font-extrabold text-lg text-white tabular-nums">
                    {report ? `${report.latencyMs} ms` : '—'}
                  </div>
                </div>
              </div>

              {/* Detailed Live Verification Checklist */}
              {!report && !verifying ? (
                <div className="rounded-2xl bg-[#17132B] border border-dashed border-white/15 p-8 text-center space-y-2">
                  <Database className="w-8 h-8 text-[#A78BFA] mx-auto" />
                  <p className="text-sm font-bold text-white">
                    Ready to Verify Your Supabase Database
                  </p>
                  <p className="text-xs text-[#9E97BE] max-w-md mx-auto">
                    Click <strong>TEST DATABASE CONNECTION</strong> above after running the
                    Consolidated SQL script in Supabase SQL Editor.
                  </p>
                </div>
              ) : verifying ? (
                <div className="rounded-2xl bg-[#17132B] border border-white/10 p-8 text-center space-y-3">
                  <Loader2 className="w-7 h-7 animate-spin text-[#A855F7] mx-auto" />
                  <p className="text-sm font-bold text-white">
                    Running live Supabase schema, table, column, RLS &amp; RPC checks...
                  </p>
                </div>
              ) : report ? (
                <div className="space-y-4">
                  {/* Core Architecture Checks */}
                  <div className="rounded-2xl bg-[#161229] border border-white/10 divide-y divide-white/[0.06] overflow-hidden">
                    {otherChecks.map((check) => (
                      <div
                        key={check.id}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-white">
                            {check.label}
                          </div>
                          <div className="text-xs text-[#A59EC7]">{check.detail}</div>
                          {check.solution && (
                            <div className="text-[11px] text-amber-200/90 mt-1">
                              Fix: {check.solution}
                            </div>
                          )}
                        </div>
                        <div className="shrink-0">
                          <StatusBadge status={check.status} />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Individual Per-Table Status Grid */}
                  {tableChecks.length > 0 && (
                    <div className="space-y-2">
                      <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#C4B5FD]">
                        Database Tables ({report.summary.tablesVerified} /{' '}
                        {report.summary.tablesTotal})
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {tableChecks.map((t) => (
                          <div
                            key={t.id}
                            className="rounded-xl bg-[#17132B] border border-white/8 px-3 py-2.5 flex items-center justify-between gap-2"
                          >
                            <span className="font-mono text-xs text-white truncate">
                              {t.label.replace(/^Table:\s*/i, '')}
                            </span>
                            <StatusBadge status={t.status} />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {report.readyForAdminSetup && (
                    <div className="rounded-2xl bg-emerald-500/12 border border-emerald-400/30 px-4 py-3 flex items-center gap-3 text-xs sm:text-sm text-emerald-200">
                      <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0" />
                      <span>
                        All required tables, columns, RLS policies, and migration checks passed!
                        You can now proceed to create your administrator account.
                      </span>
                    </div>
                  )}
                </div>
              ) : null}

              <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setStep('sql')}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-white/8 hover:bg-white/14 text-xs sm:text-sm font-bold text-[#DFD9F8]"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back to SQL Script
                </button>

                <button
                  type="button"
                  disabled={!report?.readyForAdminSetup}
                  onClick={() => {
                    if (report?.summary.hasAdminAccount) {
                      setStep('finish');
                    } else {
                      setStep('admin');
                    }
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-11 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-white/10 disabled:text-[#7E789D] disabled:cursor-not-allowed text-xs sm:text-sm font-extrabold text-white transition-all"
                >
                  {report?.summary.hasAdminAccount
                    ? 'Continue to Final Configuration'
                    : 'Continue to Admin Account'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 5: CREATE YOUR ADMIN ACCOUNT                              */}
          {/* ============================================================== */}
          {step === 'admin' && (
            <form onSubmit={handleCreateAdmin} className="space-y-6 max-w-xl mx-auto">
              <div className="text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-[#7C3AED]/20 border border-[#C084FC]/40 flex items-center justify-center mx-auto text-[#C4B5FD]">
                  <UserCheck className="w-6 h-6" />
                </div>
                <h1 className="font-display font-extrabold text-xl sm:text-2xl text-white">
                  CREATE YOUR ADMIN ACCOUNT
                </h1>
                <p className="text-xs sm:text-sm text-[#AFA8CF]">
                  This creates your primary Super Admin account for{' '}
                  <code className="font-mono text-white">/admin</code>. Password is salted and
                  hashed inside PostgreSQL — never stored in plain text.
                </p>
              </div>

              {adminError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-200"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                  <span>{adminError}</span>
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="installer-admin-username"
                    className="block text-xs font-bold text-[#DDD6FE] mb-1.5"
                  >
                    Admin Username <span className="text-rose-400">*</span>
                  </label>
                  <input
                    id="installer-admin-username"
                    type="text"
                    required
                    minLength={3}
                    maxLength={64}
                    autoComplete="username"
                    placeholder="e.g. admin or founder"
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    className="w-full h-12 px-4 rounded-xl bg-[#1B1733] border border-white/15 focus:border-[#A855F7] text-sm text-white placeholder:text-[#78709B] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="installer-admin-password"
                    className="block text-xs font-bold text-[#DDD6FE] mb-1.5"
                  >
                    Admin Password <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="installer-admin-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="Minimum 8 characters"
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      className="w-full h-12 pl-4 pr-11 rounded-xl bg-[#1B1733] border border-white/15 focus:border-[#A855F7] text-sm text-white placeholder:text-[#78709B] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A79EC9] hover:text-white p-1"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="installer-admin-confirm"
                    className="block text-xs font-bold text-[#DDD6FE] mb-1.5"
                  >
                    Confirm Password <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="installer-admin-confirm"
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="Re-enter your admin password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full h-12 pl-4 pr-11 rounded-xl bg-[#1B1733] border border-white/15 focus:border-[#A855F7] text-sm text-white placeholder:text-[#78709B] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A79EC9] hover:text-white p-1"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setStep('verify')}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-white/8 hover:bg-white/14 text-xs sm:text-sm font-bold text-[#DFD9F8]"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="submit"
                  disabled={adminCreating}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-11 px-6 rounded-xl bg-[#7C3AED] hover:bg-[#8B5CF6] disabled:opacity-60 text-xs sm:text-sm font-extrabold text-white shadow-[0_8px_22px_rgba(124,58,237,0.4)]"
                >
                  {adminCreating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Creating Admin...
                    </>
                  ) : (
                    <>
                      Create Admin Account
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* ============================================================== */}
          {/* STEP 6: INSTALLATION COMPLETED SUCCESSFULLY / FINAL CONFIG     */}
          {/* ============================================================== */}
          {step === 'finish' && (
            <form onSubmit={handleCompleteInstallation} className="space-y-6">
              <div className="text-center space-y-2 max-w-2xl mx-auto">
                <div className="w-14 h-14 rounded-2xl bg-emerald-500/18 border border-emerald-400/40 flex items-center justify-center mx-auto text-emerald-300 shadow-[0_0_28px_rgba(16,185,129,0.28)]">
                  <Sparkles className="w-7 h-7" />
                </div>
                <h1 className="font-display font-extrabold text-xl sm:text-3xl text-white tracking-tight">
                  INSTALLATION COMPLETED SUCCESSFULLY
                </h1>
                <p className="text-xs sm:text-sm text-[#B8B1D9]">
                  {adminCreatedInWizard
                    ? 'Your database is verified and your administrator account is securely registered. '
                    : 'Your database is verified. '}
                  Configure your website branding below and click{' '}
                  <strong className="text-white">COMPLETE INSTALLATION</strong> to lock this
                  domain and launch your storefront.
                </p>
              </div>

              {completeError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-200"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                  <span>{completeError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="installer-site-name"
                    className="block text-xs font-bold text-[#DDD6FE] mb-1.5"
                  >
                    Website Name <span className="text-rose-400">*</span>
                  </label>
                  <input
                    id="installer-site-name"
                    type="text"
                    required
                    value={siteName}
                    onChange={(e) => setSiteName(e.target.value)}
                    placeholder="ToolBazaar"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#1B1733] border border-white/15 focus:border-[#A855F7] text-sm text-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="installer-site-title"
                    className="block text-xs font-bold text-[#DDD6FE] mb-1.5"
                  >
                    Website Title
                  </label>
                  <input
                    id="installer-site-title"
                    type="text"
                    value={siteTitle}
                    onChange={(e) => setSiteTitle(e.target.value)}
                    placeholder="ToolBazaar — Premium Digital Tools & Subscriptions"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#1B1733] border border-white/15 focus:border-[#A855F7] text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Website Logo & Favicon */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="installer-logo-url"
                    className="block text-xs font-bold text-[#DDD6FE]"
                  >
                    Website Logo (URL or Upload)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="installer-logo-url"
                      type="text"
                      value={logoUrl}
                      onChange={(e) => setLogoUrl(e.target.value)}
                      placeholder="https://... or upload PNG/WEBP"
                      className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#1B1733] border border-white/15 focus:border-[#A855F7] text-xs sm:text-sm text-white focus:outline-none"
                    />
                    <label className="inline-flex items-center justify-center gap-1.5 h-11 px-3.5 rounded-xl bg-white/10 hover:bg-white/16 border border-white/10 text-xs font-bold text-white cursor-pointer shrink-0">
                      {uploadingField === 'logo' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Upload className="w-4 h-4" />
                      )}
                      <span>Upload</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="sr-only"
                        onChange={(e) => void handleUploadBrandingImage('logo', e)}
                      />
                    </label>
                  </div>
                  {logoUrl && (
                    <div className="flex items-center gap-2 pt-1">
                      <img
                        src={logoUrl}
                        alt="Website logo preview"
                        className="w-8 h-8 rounded-lg object-contain bg-white/5 border border-white/10 p-0.5"
                      />
                      <span className="text-[11px] text-[#A39DC4] truncate">{logoUrl}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="installer-favicon-url"
                    className="block text-xs font-bold text-[#DDD6FE]"
                  >
                    Website Favicon (URL or Upload)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="installer-favicon-url"
                      type="text"
                      value={faviconUrl}
                      onChange={(e) => setFaviconUrl(e.target.value)}
                      placeholder="https://... or upload icon"
                      className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#1B1733] border border-white/15 focus:border-[#A855F7] text-xs sm:text-sm text-white focus:outline-none"
                    />
                    <label className="inline-flex items-center justify-center gap-1.5 h-11 px-3.5 rounded-xl bg-white/10 hover:bg-white/16 border border-white/10 text-xs font-bold text-white cursor-pointer shrink-0">
                      {uploadingField === 'favicon' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Upload className="w-4 h-4" />
                      )}
                      <span>Upload</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="sr-only"
                        onChange={(e) => void handleUploadBrandingImage('favicon', e)}
                      />
                    </label>
                  </div>
                  {faviconUrl && (
                    <div className="flex items-center gap-2 pt-1">
                      <img
                        src={faviconUrl}
                        alt="Website favicon preview"
                        className="w-6 h-6 rounded object-contain bg-white/5 border border-white/10 p-0.5"
                      />
                      <span className="text-[11px] text-[#A39DC4] truncate">
                        {faviconUrl}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="installer-site-description"
                  className="block text-xs font-bold text-[#DDD6FE] mb-1.5"
                >
                  Basic Website Description
                </label>
                <textarea
                  id="installer-site-description"
                  rows={3}
                  value={siteDescription}
                  onChange={(e) => setSiteDescription(e.target.value)}
                  placeholder="Describe your digital tools storefront for SEO and social previews..."
                  className="w-full p-3.5 rounded-xl bg-[#1B1733] border border-white/15 focus:border-[#A855F7] text-sm text-white placeholder:text-[#78709B] focus:outline-none resize-y"
                />
              </div>

              <div className="rounded-xl bg-[#1A1631] border border-white/10 px-4 py-3 text-xs text-[#B6AFD8] flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Installation will be permanently locked to canonical domain{' '}
                  <strong className="font-mono text-white">
                    {systemStatus.currentDomain}
                  </strong>
                  . Future visits will load your storefront directly.
                </span>
              </div>

              <div className="flex justify-end pt-2 border-t border-white/10">
                <button
                  type="submit"
                  disabled={completing}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-12 px-8 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 disabled:opacity-60 text-sm font-extrabold text-white shadow-[0_10px_28px_rgba(16,185,129,0.35)] transition-all"
                >
                  {completing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      FINALIZING INSTALLATION...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      COMPLETE INSTALLATION
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
