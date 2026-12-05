import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  Lock,
  Minus,
  Plus,
  ShoppingBag,
  Tag,
  Trash2,
  Upload,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import type {
  CartItem,
  CurrencyCode,
  PaymentGateway,
  PaymentMethod,
  ToolProduct,
  UserProfile,
} from '../types/store';
import {
  calculateCartTotals,
  formatCurrency,
  PROMO_CODES,
} from '../utils/storeLogic';
import { sanitizeSafeMediaUrl } from '../utils/supabaseMappers';
import { validateCheckoutPaymentSelection } from '../utils/mediaValidation';
import {
  uploadPaymentProofApi,
  type PlaceOrderPaymentInput,
} from '../services/toolbazaarApi';
import { BrandAppIcon } from './BrandIcons';
import { GoogleSignInButton } from './GoogleSignInButton';

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read screenshot file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read screenshot file.'));
    reader.readAsDataURL(file);
  });
}

interface CartDrawerProps {
  open: boolean;
  cart: CartItem[];
  tools: ToolProduct[];
  paymentGateways: PaymentGateway[];
  currency: CurrencyCode;
  user: UserProfile | null;
  authLoading: boolean;
  authError: string | null;
  onContinueWithGoogle: () => void;
  onClose: () => void;
  onUpdateQty: (toolId: string, planId: string, delta: number) => void;
  onRemoveItem: (toolId: string, planId: string) => void;
  onPlaceOrder: (
    email: string,
    promoCode: string | undefined,
    payment: PlaceOrderPaymentInput
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function CartDrawer({
  open,
  cart,
  tools,
  paymentGateways,
  currency,
  user,
  authLoading,
  authError,
  onContinueWithGoogle,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onPlaceOrder,
}: CartDrawerProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [promoInput, setPromoInput] = useState('');
  const [appliedCode, setAppliedCode] = useState('');
  const [promoError, setPromoError] = useState('');
  const [email, setEmail] = useState(user?.email ?? '');
  const [emailError, setEmailError] = useState('');

  // Step 2: Payment method state
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('gateway');
  const [selectedGatewayId, setSelectedGatewayId] = useState<string>('');
  const [trxId, setTrxId] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);

  const activeGateways = useMemo(
    () => paymentGateways.filter((g) => g.isActive),
    [paymentGateways]
  );

  const totals = calculateCartTotals(cart, appliedCode);
  const canPayWithBalance = Boolean(user && user.walletCredits >= totals.grandTotal);

  useEffect(() => {
    if (user?.email) {
      setEmail(user.email);
      setEmailError('');
    }
  }, [user?.email]);

  useEffect(() => {
    if (!open || cart.length === 0) {
      setStep(1);
      setPaymentError('');
      setSubmitting(false);
    }
  }, [open, cart.length]);

  useEffect(() => {
    if (activeGateways.length > 0 && !selectedGatewayId) {
      setSelectedGatewayId(activeGateways[0].id);
    }
  }, [activeGateways, selectedGatewayId]);

  if (!open) return null;

  const selectedGateway =
    activeGateways.find((g) => g.id === selectedGatewayId) || activeGateways[0] || null;

  const handleApplyPromo = (codeOverride?: string) => {
    const candidate = (codeOverride ?? promoInput).trim().toUpperCase();
    if (!candidate) {
      setAppliedCode('');
      setPromoError('');
      return;
    }
    if (!PROMO_CODES[candidate]) {
      setPromoError('Invalid promo code. Try SAVE10 or BAZAAR20.');
      return;
    }
    setPromoInput(candidate);
    setAppliedCode(candidate);
    setPromoError('');
  };

  const handleProceedToPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (user) {
      const trimmed = email.trim();
      if (!trimmed || !trimmed.includes('@') || !trimmed.includes('.')) {
        setEmailError('Enter a valid email for instant license delivery.');
        return;
      }
    }
    setEmailError('');
    setPaymentError('');
    // Default to My Balance if user has enough credits, otherwise Payment Gateway
    if (canPayWithBalance) {
      setPaymentMethod('balance');
    } else {
      setPaymentMethod('gateway');
      if (activeGateways.length > 0 && !selectedGatewayId) {
        setSelectedGatewayId(activeGateways[0].id);
      }
    }
    setStep(2);
  };

  const handleCopyAccountNumber = async (accountNum: string) => {
    try {
      await navigator.clipboard.writeText(accountNum);
    } catch {
      // ignore clipboard fallback
    }
    setCopiedAccount(true);
    window.setTimeout(() => setCopiedAccount(false), 1800);
  };

  const handleUploadProofFile = async (file: File | undefined) => {
    if (!file) return;
    if (!user) {
      setPaymentError('Please sign in with Google first to upload your payment screenshot.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPaymentError('Payment screenshot must be 5 MB or smaller (PNG, JPG, WebP, GIF).');
      return;
    }
    setPaymentError('');
    setUploadingProof(true);
    try {
      const dataBase64 = await readImageAsDataUrl(file);
      const url = await uploadPaymentProofApi(file.name, dataBase64);
      setProofUrl(url);
    } catch (err) {
      setPaymentError(
        err instanceof Error ? err.message : 'Could not upload payment screenshot.'
      );
    } finally {
      setUploadingProof(false);
    }
  };

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onContinueWithGoogle();
      return;
    }

    const validation = validateCheckoutPaymentSelection({
      method: paymentMethod,
      walletCredits: user.walletCredits,
      grandTotal: totals.grandTotal,
      gatewayId: selectedGateway?.id,
      trxId,
      proofUrl,
    });
    if (!validation.ok) {
      setPaymentError(validation.error || 'Please complete your payment details.');
      return;
    }

    setPaymentError('');
    setSubmitting(true);
    try {
      const result = await onPlaceOrder(
        (email || user.email).trim(),
        totals.appliedPromo ?? undefined,
        paymentMethod === 'balance'
          ? { paymentMethod: 'balance' }
          : {
              paymentMethod: 'gateway',
              paymentGatewayId: selectedGateway?.id,
              paymentTrxId: trxId.trim(),
              paymentProofUrl: proofUrl.trim() || undefined,
            }
      );

      if (!result.ok) {
        setPaymentError(result.error || 'Could not place order. Please try again.');
        return;
      }

      // Reset local checkout inputs on success
      setAppliedCode('');
      setPromoInput('');
      setTrxId('');
      setProofUrl('');
      setStep(1);
    } finally {
      setSubmitting(false);
    }
  };

  const safeQrUrl = sanitizeSafeMediaUrl(selectedGateway?.qrCodeUrl);
  const safeProofPreview = sanitizeSafeMediaUrl(proofUrl);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-end sm:justify-center bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92vh] flex flex-col rounded-t-[28px] sm:rounded-[26px] border border-white/15 bg-[#120F22] text-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-[#17132C]">
          <div className="flex items-center gap-2.5">
            {step === 2 ? (
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setPaymentError('');
                }}
                aria-label="Back to cart"
                className="w-9 h-9 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 flex items-center justify-center text-white transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <div className="w-9 h-9 rounded-xl bg-[#7C3AED]/30 border border-[#C084FC]/40 flex items-center justify-center text-[#D8B4FE]">
                <ShoppingBag className="w-4 h-4" />
              </div>
            )}
            <div>
              <h2
                id="cart-drawer-title"
                className="font-display font-bold text-lg leading-tight"
              >
                {step === 1 ? 'Your Cart' : 'Payment Method'}
              </h2>
              <p className="text-xs text-[#A39DC4]">
                {totals.itemCount === 0
                  ? 'No tools added yet'
                  : step === 1
                    ? `Step 1 of 2 · ${totals.itemCount} ${totals.itemCount === 1 ? 'item' : 'items'}`
                    : `Step 2 of 2 · Total ${formatCurrency(totals.grandTotal, currency)}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close shopping cart"
            className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/12 border border-white/10 flex items-center justify-center text-white/80 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {cart.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-[#1E1938] border border-white/10 flex items-center justify-center text-[#A78BFA]">
                <ShoppingBag className="w-8 h-8" />
              </div>
              <h3 className="font-display font-bold text-lg text-white">
                Your cart is empty
              </h3>
              <p className="text-sm text-[#A59EC4] max-w-xs mx-auto">
                Add any trending AI, video, or design tool to unlock instant official activation.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 px-5 py-2.5 rounded-full bg-white text-[#120D24] font-bold text-sm hover:bg-[#EFEAFF] transition-colors"
              >
                Browse Tools
              </button>
            </div>
          ) : step === 1 ? (
            /* ==================== STEP 1: CART REVIEW ==================== */
            <>
              <div className="space-y-3">
                {cart.map((item) => {
                  const tool = tools.find((t) => t.id === item.toolId);
                  const stock = tool?.available ?? 99;
                  return (
                    <div
                      key={`${item.toolId}-${item.planId}`}
                      className="rounded-2xl bg-[#19152E] border border-white/10 p-3.5 flex items-center gap-3"
                    >
                      <BrandAppIcon
                        brand={item.brand}
                        logoUrl={tool?.logoUrl}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display font-bold text-sm text-white truncate">
                            {item.name}
                          </h3>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.toolId, item.planId)}
                            aria-label={`Remove ${item.name} from cart`}
                            className="p-1.5 rounded-lg text-[#9D97BC] hover:text-[#FF6B7B] hover:bg-white/5 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-[11px] text-[#A9A2C8]">
                          {item.planLabel} Plan
                        </p>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="flex items-baseline gap-1.5 flex-wrap">
                            <span className="font-display font-extrabold text-base text-white tabular-nums whitespace-nowrap">
                              {formatCurrency(item.unitPrice * item.quantity, currency)}
                            </span>
                            <span className="text-[11px] text-[#8A84A8] line-through tabular-nums whitespace-nowrap">
                              {formatCurrency(
                                item.unitOriginalPrice * item.quantity,
                                currency
                              )}
                            </span>
                          </div>

                          <div className="inline-flex items-center gap-1 rounded-xl bg-[#100D1E] border border-white/10 p-0.5">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.toolId, item.planId, -1)}
                              aria-label={`Decrease quantity for ${item.name}`}
                              className="w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center text-white"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span
                              data-testid={`qty-${item.toolId}`}
                              className="w-6 text-center text-xs font-bold tabular-nums"
                            >
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              disabled={item.quantity >= stock}
                              onClick={() => onUpdateQty(item.toolId, item.planId, 1)}
                              aria-label={`Increase quantity for ${item.name}`}
                              className="w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center text-white disabled:opacity-35"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Promo Code Box */}
              <div className="rounded-2xl bg-[#18142C] border border-white/10 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="promo-code-input"
                    className="text-xs font-semibold text-[#CFC9EB] flex items-center gap-1.5"
                  >
                    <Tag className="w-3.5 h-3.5 text-[#C084FC]" />
                    Promo Code
                  </label>
                  <div className="flex items-center gap-1.5">
                    {(['SAVE10', 'BAZAAR20'] as const).map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => handleApplyPromo(code)}
                        className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#7C3AED]/25 hover:bg-[#7C3AED]/45 border border-[#C084FC]/40 text-[#E9D5FF] transition-colors"
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex gap-2">
                  <input
                    id="promo-code-input"
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder="Enter SAVE10 or BAZAAR20"
                    className="flex-1 h-10 rounded-xl bg-[#0E0B1B] border border-white/12 px-3 text-xs text-white placeholder:text-[#787296] focus:outline-none focus:border-[#A855F7]"
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyPromo()}
                    className="px-4 h-10 rounded-xl bg-[#7C3AED] hover:bg-[#8B5CF6] text-xs font-bold text-white transition-colors"
                  >
                    Apply
                  </button>
                </div>
                {promoError && (
                  <p className="text-[11px] text-[#FF6B7B]">{promoError}</p>
                )}
                {totals.appliedPromo && (
                  <p className="text-[11px] text-[#4ADE80] flex items-center gap-1 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Code {totals.appliedPromo} applied — saved{' '}
                    {formatCurrency(totals.promoDiscount, currency)}!
                  </p>
                )}
              </div>

              {/* Delivery Email + Price Summary */}
              <form
                id="checkout-step1-form"
                onSubmit={handleProceedToPayment}
                className="space-y-4"
              >
                {user && (
                  <div>
                    <label
                      htmlFor="delivery-email"
                      className="block text-xs font-semibold text-[#CFC9EB] mb-1.5"
                    >
                      Delivery Email
                    </label>
                    <input
                      id="delivery-email"
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (emailError) setEmailError('');
                      }}
                      placeholder="you@example.com"
                      className="w-full h-11 rounded-xl bg-[#0E0B1B] border border-white/12 px-3.5 text-sm text-white placeholder:text-[#787296] focus:outline-none focus:border-[#A855F7]"
                    />
                    {emailError && (
                      <p className="mt-1 text-[11px] text-[#FF6B7B]">{emailError}</p>
                    )}
                  </div>
                )}

                <div className="rounded-2xl bg-[#18142C] border border-white/10 p-4 space-y-2 text-xs">
                  <div className="flex justify-between text-[#B3ADD1]">
                    <span>Subtotal</span>
                    <span className="tabular-nums font-medium text-white">
                      {formatCurrency(totals.subtotal, currency)}
                    </span>
                  </div>
                  {totals.promoDiscount > 0 && (
                    <div className="flex justify-between text-[#4ADE80]">
                      <span>Promo ({totals.appliedPromo})</span>
                      <span className="tabular-nums font-bold">
                        -{formatCurrency(totals.promoDiscount, currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#C4B5FD]">
                    <span>Total Savings vs MRP</span>
                    <span className="tabular-nums font-semibold">
                      {formatCurrency(totals.totalSavings, currency)}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-white/10 flex justify-between items-baseline text-sm font-bold text-white">
                    <span>Grand Total</span>
                    <span
                      data-testid="cart-grand-total"
                      className="font-display font-extrabold text-xl tabular-nums"
                    >
                      {formatCurrency(totals.grandTotal, currency)}
                    </span>
                  </div>
                </div>
              </form>
            </>
          ) : (
            /* ==================== STEP 2: PAYMENT SELECTION ==================== */
            <form
              id="checkout-step2-form"
              onSubmit={handleFinalSubmit}
              className="space-y-4"
            >
              {/* Option 1: My Balance */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#A9A2C8]">
                  Pay with Wallet
                </div>
                <button
                  type="button"
                  disabled={!canPayWithBalance}
                  onClick={() => {
                    setPaymentMethod('balance');
                    setPaymentError('');
                  }}
                  className={`w-full text-left rounded-2xl border p-3.5 flex items-center justify-between gap-3 transition-all ${
                    paymentMethod === 'balance' && canPayWithBalance
                      ? 'bg-[#211942] border-[#A855F7] shadow-[0_0_20px_rgba(168,85,247,0.28)]'
                      : canPayWithBalance
                        ? 'bg-[#18142C] border-white/12 hover:border-white/25'
                        : 'bg-[#151226] border-white/8 opacity-75 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center text-emerald-300 shrink-0">
                      <Wallet className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white flex items-center gap-2">
                        <span>My Balance</span>
                        {canPayWithBalance && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                            Instant
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#A9A2C8] mt-0.5">
                        {!user ? (
                          'Sign in with Google to check wallet balance'
                        ) : canPayWithBalance ? (
                          <>
                            Available:{' '}
                            <strong className="text-emerald-300 tabular-nums">
                              {formatCurrency(user.walletCredits, currency)}
                            </strong>
                          </>
                        ) : (
                          <>
                            Available:{' '}
                            <span className="text-amber-300 tabular-nums font-semibold">
                              {formatCurrency(user.walletCredits, currency)}
                            </span>{' '}
                            · Insufficient balance
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      paymentMethod === 'balance' && canPayWithBalance
                        ? 'border-[#C084FC] bg-[#7C3AED]'
                        : 'border-white/25'
                    }`}
                  >
                    {paymentMethod === 'balance' && canPayWithBalance && (
                      <Check className="w-3 h-3 text-white stroke-[3]" />
                    )}
                  </div>
                </button>
              </div>

              {/* Option 2: Payment Gateways */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#A9A2C8]">
                    Payment Gateways
                  </span>
                  <span className="text-[10px] text-[#9A93BA]">
                    EasyPaisa · JazzCash · Crypto · UPI
                  </span>
                </div>

                {activeGateways.length === 0 ? (
                  <div className="rounded-2xl bg-[#18142C] border border-white/10 p-4 text-xs text-[#A59EC4]">
                    No payment gateways are active right now. Please contact support or pay with My Balance.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {activeGateways.map((gw) => {
                      const active =
                        paymentMethod === 'gateway' &&
                        selectedGateway?.id === gw.id;
                      return (
                        <button
                          key={gw.id}
                          type="button"
                          onClick={() => {
                            setPaymentMethod('gateway');
                            setSelectedGatewayId(gw.id);
                            setPaymentError('');
                          }}
                          className={`text-left rounded-2xl border p-3 transition-all ${
                            active
                              ? 'bg-[#211942] border-[#A855F7] shadow-[0_0_18px_rgba(168,85,247,0.28)]'
                              : 'bg-[#18142C] border-white/10 hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <CreditCard
                              className={`w-4 h-4 ${
                                active ? 'text-[#C084FC]' : 'text-[#8F88B2]'
                              }`}
                            />
                            <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-white/8 text-[#DDD6FE]">
                              {gw.currency}
                            </span>
                          </div>
                          <div className="mt-2 font-display font-bold text-xs sm:text-sm text-white truncate">
                            {gw.name}
                          </div>
                          <div className="text-[11px] text-[#A9A2C8] tabular-nums mt-0.5">
                            {formatCurrency(totals.grandTotal, gw.currency)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Selected Gateway Details + Proof Upload */}
              {paymentMethod === 'gateway' && selectedGateway && (
                <div className="rounded-2xl bg-[#17132B] border border-[#A855F7]/35 p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
                    <div>
                      <div className="text-xs font-bold text-[#D8B4FE]">
                        Send Payment to {selectedGateway.name}
                      </div>
                      <div className="text-[11px] text-[#9E97BE]">
                        Account Title: {selectedGateway.accountTitle}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] uppercase text-[#9E97BE]">
                        Amount Due
                      </div>
                      <div className="font-display font-extrabold text-base text-emerald-300 tabular-nums">
                        {formatCurrency(
                          totals.grandTotal,
                          selectedGateway.currency
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Account Number + Copy Button */}
                  <div className="rounded-xl bg-[#0E0B1B] border border-white/10 p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wide text-[#9A93BA]">
                        Account Number / Wallet Address
                      </div>
                      <div className="font-mono font-bold text-xs sm:text-sm text-white break-all mt-0.5">
                        {selectedGateway.accountNumber}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyAccountNumber(selectedGateway.accountNumber)
                      }
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#7C3AED] hover:bg-[#8B5CF6] text-[11px] font-bold text-white shrink-0"
                    >
                      {copiedAccount ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>

                  {/* QR Code Preview if Admin uploaded one */}
                  {safeQrUrl && (
                    <div className="flex flex-col items-center rounded-xl bg-[#0E0B1B] border border-white/10 p-3">
                      <div className="w-36 h-36 rounded-xl bg-white p-2">
                        <img
                          src={safeQrUrl}
                          alt={`${selectedGateway.name} scan to pay QR code`}
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <span className="mt-1.5 text-[11px] text-[#B3ADD1]">
                        Scan QR code to pay via {selectedGateway.name}
                      </span>
                    </div>
                  )}

                  {selectedGateway.instructions && (
                    <p className="text-xs text-[#CFC9EB] leading-relaxed">
                      {selectedGateway.instructions}
                    </p>
                  )}

                  {/* Transaction ID Input */}
                  <div>
                    <label
                      htmlFor="payment-trx-input"
                      className="block text-xs font-semibold text-[#CFC9EB] mb-1.5"
                    >
                      Transaction ID / Reference Number *
                    </label>
                    <input
                      id="payment-trx-input"
                      type="text"
                      required
                      value={trxId}
                      onChange={(e) => {
                        setTrxId(e.target.value);
                        if (paymentError) setPaymentError('');
                      }}
                      placeholder="e.g. TRX-98451234 or Hash"
                      className="w-full h-10 rounded-xl bg-[#0E0B1B] border border-white/14 px-3 text-xs font-mono text-white placeholder:text-[#787296] focus:outline-none focus:border-[#A855F7]"
                    />
                  </div>

                  {/* Payment Proof Screenshot Upload */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#CFC9EB]">
                        Payment Proof Screenshot
                      </span>
                      <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white/10 hover:bg-white/18 border border-white/14 text-[11px] font-bold text-white cursor-pointer">
                        {uploadingProof ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {uploadingProof
                            ? 'Uploading...'
                            : safeProofPreview
                              ? 'Change Screenshot'
                              : 'Upload Screenshot'}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          disabled={uploadingProof}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            void handleUploadProofFile(file);
                          }}
                        />
                      </label>
                    </div>

                    {safeProofPreview && (
                      <div className="flex items-center gap-3 rounded-xl bg-[#0E0B1B] border border-emerald-400/35 p-2">
                        <img
                          src={safeProofPreview}
                          alt="Uploaded payment proof preview"
                          className="w-12 h-12 rounded-lg object-cover border border-white/12 shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold text-emerald-300">
                            Screenshot attached
                          </div>
                          <div className="text-[11px] text-[#9A93BA]">
                            Ready for admin verification
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setProofUrl('')}
                          aria-label="Remove uploaded payment proof"
                          className="w-8 h-8 rounded-lg bg-white/8 hover:bg-rose-500/25 flex items-center justify-center text-[#CFC9EA]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {!user && (
                <div className="rounded-2xl bg-[#1B1536] border border-[#A78BFA]/35 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#E9D5FF]">
                    <Lock className="w-3.5 h-3.5 text-[#C084FC] shrink-0" />
                    <span>Sign in required to complete payment</span>
                  </div>
                  <p className="text-[11px] text-[#BEB8DC] leading-relaxed">
                    Continue with Google so your payment proof &amp; delivered account are linked to your Orders page.
                  </p>
                  {authError && (
                    <p role="alert" className="text-[11px] text-[#FF8593]">
                      {authError}
                    </p>
                  )}
                </div>
              )}

              {paymentError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                  <span>{paymentError}</span>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Sticky Footer */}
        {cart.length > 0 && (
          <div className="p-4 border-t border-white/10 bg-[#151127]">
            {step === 1 ? (
              <button
                type="submit"
                form="checkout-step1-form"
                className="w-full h-12 rounded-2xl text-white font-extrabold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
                style={{
                  background:
                    'linear-gradient(135deg, #A35BFF 0%, #7C3AED 55%, #5B21B6 100%)',
                  boxShadow: '0 8px 26px rgba(139, 92, 246, 0.5)',
                }}
              >
                <span>
                  Next: Choose Payment · {formatCurrency(totals.grandTotal, currency)}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : !user ? (
              <GoogleSignInButton
                loading={authLoading}
                onClick={onContinueWithGoogle}
              />
            ) : (
              <button
                type="submit"
                form="checkout-step2-form"
                disabled={submitting || uploadingProof}
                className="w-full h-12 rounded-2xl text-white font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-60 transition-all active:scale-[0.98]"
                style={{
                  background:
                    paymentMethod === 'balance'
                      ? 'linear-gradient(135deg, #10B981 0%, #059669 100%)'
                      : 'linear-gradient(135deg, #A35BFF 0%, #7C3AED 55%, #5B21B6 100%)',
                  boxShadow:
                    paymentMethod === 'balance'
                      ? '0 8px 24px rgba(16, 185, 129, 0.42)'
                      : '0 8px 26px rgba(139, 92, 246, 0.5)',
                }}
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Processing Order...</span>
                  </>
                ) : paymentMethod === 'balance' ? (
                  <>
                    <Zap className="w-4 h-4" />
                    <span>
                      Pay with My Balance ·{' '}
                      {formatCurrency(totals.grandTotal, currency)}
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      Submit Payment for Verification ·{' '}
                      {formatCurrency(
                        totals.grandTotal,
                        selectedGateway?.currency || currency
                      )}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
