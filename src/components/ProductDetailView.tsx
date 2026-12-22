import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  Lock,
  Play,
  Share2,
  Star,
  Tag,
} from 'lucide-react';
import {
  BILLING_INTERVAL_LABELS,
  computeOrderSplit,
  formatBytes,
  formatMoney,
  formatNgn,
  IS_COURSE_TYPE,
  PRODUCT_TYPE_LABELS,
  type AffiliateLink,
  type Coupon,
  type CourseModule,
  type Order,
  type PlatformSettings,
  type Product,
  type ProductReview,
  type SupportedCurrency,
  type UserProfile,
} from '../lib/types';
import {
  checkUserEnrolled,
  createAffiliateLink,
  createPendingOrder,
  fetchCourseModules,
  fetchProductReviews,
  finalizePaidOrder,
  lookupActiveCoupon,
  lookupAffiliateLink,
  submitProductReview,
} from '../lib/data';
import {
  initializeFlutterwavePayment,
  requestFreeDownloadTicket,
  type PaymentGatewayStatus,
} from '../lib/api';
import { MediaFrame } from './BrandAssets';

interface ProductDetailViewProps {
  product: Product;
  user: UserProfile | null;
  isSignedIn: boolean;
  platformSettings: PlatformSettings;
  paymentStatus: PaymentGatewayStatus;
  currency: SupportedCurrency;
  rates: Record<string, number>;
  initialReferralCode?: string;
  onBack: () => void;
  onOpenStore: (storeSlug: string) => void;
  onRequireSignIn: () => void;
  onOrderComplete: (order: Order) => void;
}

export function ProductDetailView({
  product,
  user,
  isSignedIn,
  platformSettings,
  paymentStatus,
  currency,
  rates,
  initialReferralCode = '',
  onBack,
  onOpenStore,
  onRequireSignIn,
  onOrderComplete,
}: ProductDetailViewProps) {
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponMessage, setCouponMessage] = useState('');
  const [referralCode, setReferralCode] = useState(initialReferralCode.toUpperCase());
  const [affiliateLink, setAffiliateLink] = useState<AffiliateLink | null>(null);
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const isOwner = Boolean(user && user.uid === product.ownerId);

  useEffect(() => {
    let active = true;
    async function loadMeta() {
      const [enrolled, revs] = await Promise.all([
        user && !isOwner ? checkUserEnrolled(user.uid, product.id) : Promise.resolve(false),
        fetchProductReviews(product.id),
      ]);
      if (active) {
        setIsEnrolled(enrolled);
        setReviews(revs);
      }
      if (IS_COURSE_TYPE(product.type)) {
        const list = await fetchCourseModules(product.id, isOwner || enrolled);
        if (active) setModules(list);
      }
      if (initialReferralCode) {
        const found = await lookupAffiliateLink(product.id, initialReferralCode);
        if (active && found) setAffiliateLink(found);
      }
    }
    loadMeta();
    return () => {
      active = false;
    };
  }, [product.id, product.type, user, isOwner, initialReferralCode]);

  const discountNgn = (() => {
    if (!appliedCoupon) return 0;
    if (product.priceNgn < appliedCoupon.minOrderNgn) return 0;
    if (appliedCoupon.productId && appliedCoupon.productId !== product.id) return 0;
    if (appliedCoupon.discountType === 'percentage') {
      return Math.round((product.priceNgn * appliedCoupon.discountValue) / 100);
    }
    return Math.min(product.priceNgn, Math.round(appliedCoupon.discountValue));
  })();

  const split = computeOrderSplit({
    amountNgn: product.priceNgn,
    discountNgn,
    platformFeePct: platformSettings.platformFeePct,
    affiliateCommissionPct: product.affiliateCommissionPct,
    hasAffiliate: Boolean(
      product.affiliateEnabled && affiliateLink && affiliateLink.affiliateId !== user?.uid
    ),
  });

  async function handleApplyCoupon() {
    setCouponMessage('');
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    const found = await lookupActiveCoupon(product.storeSlug, code);
    if (!found) {
      setAppliedCoupon(null);
      setCouponMessage('Coupon not found, expired, or inactive.');
      return;
    }
    if (found.productId && found.productId !== product.id) {
      setAppliedCoupon(null);
      setCouponMessage('This coupon does not apply to this product.');
      return;
    }
    if (product.priceNgn < found.minOrderNgn) {
      setAppliedCoupon(null);
      setCouponMessage(`Minimum order is ${formatNgn(found.minOrderNgn)}.`);
      return;
    }
    setAppliedCoupon(found);
    setCouponMessage(
      found.discountType === 'percentage'
        ? `${found.code} applied (${found.discountValue}% off).`
        : `${found.code} applied (${formatNgn(found.discountValue)} off).`
    );
  }

  async function handleCopyAffiliateLink() {
    if (!isSignedIn || !user) {
      onRequireSignIn();
      return;
    }
    setErrorMsg('');
    try {
      const link = await createAffiliateLink(user, product);
      const url = `${window.location.origin}/?product=${encodeURIComponent(
        product.id
      )}&ref=${encodeURIComponent(link.referralCode)}`;
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create affiliate link.');
    }
  }

  async function handleAddReview(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireSignIn();
      return;
    }
    if (reviewComment.trim().length < 3) return;
    try {
      await submitProductReview({
        productId: product.id,
        userId: user.uid,
        userName: user.displayName,
        rating: reviewRating,
        comment: reviewComment,
      });
      setReviewComment('');
      setReviews(await fetchProductReviews(product.id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not post review.');
    }
  }

  async function handleCheckout() {
    setErrorMsg('');
    if (!isSignedIn || !user) {
      onRequireSignIn();
      return;
    }

    setBusy(true);
    try {
      const txRef = `KAV_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`.replace(/[^a-zA-Z0-9_\-]/g, '');

      let activeAff = affiliateLink;
      if (referralCode && !activeAff && product.affiliateEnabled) {
        activeAff = await lookupAffiliateLink(product.id, referralCode);
        setAffiliateLink(activeAff);
      }

      const validAff =
        activeAff && activeAff.affiliateId !== user.uid && product.affiliateEnabled ? activeAff : null;

      const finalSplit = computeOrderSplit({
        amountNgn: product.priceNgn,
        discountNgn,
        platformFeePct: platformSettings.platformFeePct,
        affiliateCommissionPct: product.affiliateCommissionPct,
        hasAffiliate: Boolean(validAff),
      });

      const baseOrder: Order = {
        id: txRef,
        txRef,
        buyerId: user.uid,
        buyerEmail: user.email,
        buyerName: user.displayName,
        sellerId: product.ownerId,
        productId: product.id,
        productTitle: product.title,
        productType: product.type,
        storeSlug: product.storeSlug,
        fileId: product.fileId || '',
        fileName: product.fileName || '',
        externalDeliveryUrl: product.externalDeliveryUrl || '',
        deliveryInstructions: product.deliveryInstructions || '',
        amountNgn: finalSplit.amountNgn,
        discountNgn: finalSplit.discountNgn,
        couponCode: appliedCoupon?.code || '',
        finalAmountNgn: finalSplit.finalAmountNgn,
        platformFeeNgn: finalSplit.platformFeeNgn,
        affiliateId: validAff?.affiliateId || '',
        affiliateCommissionPct: finalSplit.affiliateCommissionPct,
        affiliateCommissionNgn: finalSplit.affiliateCommissionNgn,
        sellerNetNgn: finalSplit.sellerNetNgn,
        currency: 'NGN',
        paymentStatus: finalSplit.finalAmountNgn === 0 ? 'paid' : 'pending',
        billingInterval: product.billingInterval,
      };

      if (finalSplit.finalAmountNgn === 0) {
        let downloadToken = '';
        if (product.fileId) {
          downloadToken = await requestFreeDownloadTicket(product.fileId);
        }
        await finalizePaidOrder({
          order: { ...baseOrder, downloadToken },
          isNewOrder: true,
          downloadToken,
          couponId: appliedCoupon?.id,
          affiliateLinkId: validAff?.id,
        });
        onOrderComplete({ ...baseOrder, paymentStatus: 'paid', downloadToken });
        return;
      }

      if (!paymentStatus.flutterwaveConfigured) {
        setErrorMsg(
          'Live payments require FLW_SECRET_KEY in server Secrets. No payment was simulated or charged.'
        );
        return;
      }

      await createPendingOrder(baseOrder);
      sessionStorage.setItem(
        `kavora_pending_${txRef}`,
        JSON.stringify({
          txRef,
          couponId: appliedCoupon?.id || '',
          affiliateLinkId: validAff?.id || '',
          productId: product.id,
        })
      );

      const redirectUrl = `${window.location.origin}/?payment=callback&tx_ref=${encodeURIComponent(txRef)}`;
      const { paymentLink } = await initializeFlutterwavePayment({
        txRef,
        amountNgn: finalSplit.finalAmountNgn,
        customerEmail: user.email,
        customerName: user.displayName,
        productTitle: product.title,
        productId: product.id,
        storeSlug: product.storeSlug,
        redirectUrl,
      });

      window.location.href = paymentLink;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Checkout could not start.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 lg:pb-20 space-y-6">
      <button
        onClick={onBack}
        className="min-h-[40px] inline-flex items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to marketplace
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-6">
          <div className="aspect-[4/3] bg-zinc-100 dark:bg-zinc-800 rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800">
            <MediaFrame
              src={product.coverImageUrl}
              alt={product.title}
              type={product.type}
              fallbackTitle={product.title}
            />
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 space-y-4">
            <div className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-2">
              <span>{PRODUCT_TYPE_LABELS[product.type]}</span>
              <span aria-hidden="true">·</span>
              <span>{product.category}</span>
              <span aria-hidden="true">·</span>
              <button
                onClick={() => onOpenStore(product.storeSlug)}
                className="text-violet-700 dark:text-violet-400 hover:underline font-medium cursor-pointer"
              >
                {product.storeName}
              </button>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight">
              {product.title}
            </h1>
            <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
              {product.description}
            </p>
            {product.variationsSummary && (
              <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400">
                Options: {product.variationsSummary}
              </div>
            )}
            {(product.fileName || product.externalDeliveryUrl) && (
              <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                <Download className="w-4 h-4 text-violet-700 dark:text-violet-400 shrink-0" />
                <span>
                  Automatic delivery after verified payment
                  {product.fileName
                    ? ` · ${product.fileName} (${formatBytes(product.fileSizeBytes)})`
                    : ' · External resource access'}
                </span>
              </div>
            )}
          </div>

          {IS_COURSE_TYPE(product.type) && (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 space-y-4">
              <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">
                Course curriculum ({modules.length})
              </h2>
              {modules.length === 0 ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  Full syllabus unlocks after enrollment.
                </p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {modules.map((mod, idx) => (
                    <div key={mod.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                      <div className="flex items-center gap-3 min-w-0">
                        {mod.isFreePreview || isOwner || isEnrolled ? (
                          <Play className="w-4 h-4 text-violet-700 dark:text-violet-400 shrink-0" />
                        ) : (
                          <Lock className="w-4 h-4 text-zinc-400 shrink-0" />
                        )}
                        <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                          {idx + 1}. {mod.title}
                        </span>
                      </div>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap shrink-0 tabular-nums">
                        {mod.durationMinutes > 0 ? `${mod.durationMinutes} min` : mod.contentType}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Customer Reviews */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 space-y-5">
            <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">
              Reviews ({reviews.length})
            </h2>
            {reviews.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                No reviews yet. Be the first to share feedback.
              </p>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {reviews.map((r) => (
                  <div key={r.id} className="py-3.5 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-zinc-900 dark:text-white">{r.userName}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-violet-700 dark:text-violet-400 tabular-nums">
                        <Star className="w-3.5 h-3.5 fill-current" />
                        {r.rating}/5
                      </span>
                    </div>
                    <p className="text-sm text-zinc-600 dark:text-zinc-300">{r.comment}</p>
                  </div>
                ))}
              </div>
            )}
            <form onSubmit={handleAddReview} className="pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
              <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <span>Rating:</span>
                <select
                  value={reviewRating}
                  onChange={(e) => setReviewRating(Number(e.target.value))}
                  className="px-2 py-1 border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 rounded-lg text-xs"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} stars
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={2}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Write a review for this product..."
                className="w-full px-3 py-2 border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 rounded-xl text-sm"
              />
              <button
                type="submit"
                className="min-h-[40px] px-4 py-2 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-medium rounded-lg cursor-pointer"
              >
                Post review
              </button>
            </form>
          </div>
        </div>

        {/* Right: Contiguous Purchase Module */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-5">
            <div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {BILLING_INTERVAL_LABELS[product.billingInterval]} ·{' '}
                <span className="tabular-nums">{product.salesCount} sold</span>
              </div>
              <div className="mt-1 flex items-baseline gap-2.5">
                <span className="font-mono text-3xl font-semibold text-zinc-950 dark:text-white tabular-nums">
                  {split.finalAmountNgn === 0
                    ? 'Free'
                    : formatMoney(split.finalAmountNgn, currency, rates)}
                </span>
                {currency !== 'NGN' && split.finalAmountNgn > 0 && (
                  <span className="font-mono text-xs text-zinc-500 tabular-nums">
                    ({formatNgn(split.finalAmountNgn)})
                  </span>
                )}
              </div>
            </div>

            {product.orderBumpText && (
              <div className="p-3.5 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/70 text-xs text-violet-950 dark:text-violet-200">
                {product.orderBumpText}
              </div>
            )}

            {product.priceNgn > 0 && (
              <div className="space-y-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-zinc-400" />
                  Discount coupon
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="SAVE15"
                    className="flex-1 min-h-[42px] px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-lg font-mono text-xs uppercase text-zinc-900 dark:text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    className="min-h-[42px] px-4 py-2 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-medium rounded-lg cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
                {couponMessage && <p className="text-xs text-zinc-500 dark:text-zinc-400">{couponMessage}</p>}
              </div>
            )}

            {product.affiliateEnabled && product.priceNgn > 0 && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Referral code (optional)
                </label>
                <input
                  type="text"
                  value={referralCode}
                  onChange={(e) => {
                    setReferralCode(e.target.value.toUpperCase());
                    setAffiliateLink(null);
                  }}
                  placeholder="Affiliate code"
                  className="w-full min-h-[42px] px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-lg font-mono text-xs uppercase text-zinc-900 dark:text-zinc-100"
                />
              </div>
            )}

            {product.priceNgn > 0 && (
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800 space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                <div className="flex justify-between">
                  <span>List price</span>
                  <span className="font-mono tabular-nums">{formatNgn(split.amountNgn)}</span>
                </div>
                {split.discountNgn > 0 && (
                  <div className="flex justify-between text-violet-700 dark:text-violet-400">
                    <span>Discount</span>
                    <span className="font-mono tabular-nums">-{formatNgn(split.discountNgn)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Platform fee ({platformSettings.platformFeePct}%)</span>
                  <span className="font-mono tabular-nums">{formatNgn(split.platformFeeNgn)}</span>
                </div>
                {split.affiliateCommissionNgn > 0 && (
                  <div className="flex justify-between">
                    <span>Affiliate ({split.affiliateCommissionPct}%)</span>
                    <span className="font-mono tabular-nums">
                      {formatNgn(split.affiliateCommissionNgn)}
                    </span>
                  </div>
                )}
                <div className="pt-1.5 border-t border-zinc-200 dark:border-zinc-800 flex justify-between font-medium text-zinc-950 dark:text-white">
                  <span>Settled in NGN</span>
                  <span className="font-mono tabular-nums">{formatNgn(split.finalAmountNgn)}</span>
                </div>
              </div>
            )}

            {split.finalAmountNgn > 0 && !paymentStatus.flutterwaveConfigured && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                <span>
                  Paid checkout requires <strong>FLW_SECRET_KEY</strong> configured in server Secrets.
                </span>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200">
                {errorMsg}
              </div>
            )}

            <button
              onClick={handleCheckout}
              disabled={busy}
              className="w-full min-h-[48px] px-5 py-3 bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
            >
              {busy
                ? 'Processing...'
                : split.finalAmountNgn === 0
                  ? 'Claim free access'
                  : `Pay ${formatNgn(split.finalAmountNgn)} via Flutterwave`}
            </button>

            {product.affiliateEnabled && (
              <button
                onClick={handleCopyAffiliateLink}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600 text-zinc-700 dark:text-zinc-200 text-xs font-medium rounded-xl transition-colors cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-4 h-4 text-violet-700 dark:text-violet-400" />
                    Affiliate link copied ({product.affiliateCommissionPct}%)
                  </>
                ) : (
                  <>
                    {isSignedIn ? <Copy className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
                    Promote & earn {product.affiliateCommissionPct}%
                  </>
                )}
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
