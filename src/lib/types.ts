import type { Timestamp } from 'firebase/firestore';

export type ProductType =
  | 'digital'
  | 'ebook'
  | 'pdf'
  | 'course'
  | 'video_course'
  | 'audio'
  | 'template'
  | 'graphics'
  | 'software'
  | 'membership'
  | 'subscription'
  | 'coaching'
  | 'physical';

export type BillingInterval = 'one_time' | 'monthly' | 'quarterly' | 'yearly';
export type ProductStatus = 'draft' | 'published' | 'archived';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';
export type WithdrawalStatus =
  | 'pending'
  | 'processing'
  | 'approved'
  | 'paid'
  | 'successful'
  | 'failed'
  | 'rejected';

export type SupportedCurrency = 'NGN' | 'USD' | 'GBP' | 'EUR';

export const ADMIN_EMAIL = 'jamesbishopemmanuel299@gmail.com';
export const DEFAULT_PLATFORM_FEE_PCT = 5;
export const DEFAULT_MIN_WITHDRAWAL_NGN = 5000;
export const DEFAULT_WITHDRAWAL_FEE_NGN = 50;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: 'user';
  affiliateCode: string;
  bankCode?: string;
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  preferredCurrency?: SupportedCurrency;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BankAccount {
  id: string;
  userId: string;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  label?: string;
  isDefault: boolean;
  isVerified: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Storefront {
  slug: string;
  ownerId: string;
  name: string;
  tagline: string;
  bio: string;
  category: string;
  accentColor: string;
  bannerUrl?: string;
  logoUrl?: string;
  socialTwitter?: string;
  socialInstagram?: string;
  themeStyle?: string;
  isPublished: boolean;
  totalSalesCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Product {
  id: string;
  ownerId: string;
  storeSlug: string;
  storeName: string;
  title: string;
  description: string;
  type: ProductType;
  category: string;
  priceNgn: number;
  compareAtPriceNgn?: number;
  billingInterval: BillingInterval;
  coverImageUrl?: string;
  fileId?: string;
  fileName?: string;
  fileSizeBytes?: number;
  fileMimeType?: string;
  externalDeliveryUrl?: string;
  deliveryInstructions?: string;
  orderBumpText?: string;
  featured?: boolean;
  variationsSummary?: string;
  affiliateEnabled: boolean;
  affiliateCommissionPct: number;
  status: ProductStatus;
  salesCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CourseModule {
  id: string;
  productId: string;
  ownerId: string;
  title: string;
  contentType: 'video_url' | 'article' | 'file';
  videoUrl?: string;
  bodyText?: string;
  fileId?: string;
  fileName?: string;
  durationMinutes: number;
  orderIndex: number;
  isFreePreview: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Coupon {
  id: string;
  ownerId: string;
  storeSlug: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderNgn: number;
  maxUses: number;
  usedCount: number;
  productId: string;
  isActive: boolean;
  expiresAt?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AffiliateLink {
  id: string;
  affiliateId: string;
  affiliateName: string;
  productId: string;
  productTitle: string;
  productOwnerId: string;
  storeSlug: string;
  commissionPct: number;
  referralCode: string;
  clicksCount: number;
  salesCount: number;
  totalEarnedNgn: number;
  approvalStatus?: 'approved' | 'pending' | 'paused';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Order {
  id: string;
  txRef: string;
  flutterwaveTxId?: string;
  buyerId: string;
  buyerEmail: string;
  buyerName: string;
  sellerId: string;
  productId: string;
  productTitle: string;
  productType: ProductType;
  storeSlug: string;
  fileId?: string;
  fileName?: string;
  externalDeliveryUrl?: string;
  deliveryInstructions?: string;
  downloadToken?: string;
  amountNgn: number;
  discountNgn: number;
  couponCode?: string;
  finalAmountNgn: number;
  platformFeeNgn: number;
  affiliateId?: string;
  affiliateCommissionPct: number;
  affiliateCommissionNgn: number;
  sellerNetNgn: number;
  currency: 'NGN';
  paymentStatus: PaymentStatus;
  billingInterval: BillingInterval;
  verificationSignature?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SubscriptionRecord {
  id: string;
  buyerId: string;
  sellerId: string;
  productId: string;
  productTitle: string;
  storeSlug: string;
  orderId: string;
  billingInterval: 'monthly' | 'quarterly' | 'yearly';
  priceNgn: number;
  status: 'active' | 'cancelled' | 'expired';
  currentPeriodStart: string;
  currentPeriodEnd: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Withdrawal {
  id: string;
  userId: string;
  userName: string;
  source: 'seller' | 'affiliate';
  amountNgn: number;
  feeNgn?: number;
  netAmountNgn?: number;
  bankAccountId?: string;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  status: WithdrawalStatus;
  adminNote?: string;
  transferReference?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SalesCampaign {
  id: string;
  ownerId: string;
  storeSlug: string;
  title: string;
  discountNote: string;
  productId?: string;
  couponCode?: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  category: 'order' | 'payout' | 'affiliate' | 'system' | 'support';
  isRead: boolean;
  createdAt?: Timestamp;
}

export interface ProductReview {
  id: string;
  productId: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  createdAt?: Timestamp;
}

export interface HelpTicket {
  id: string;
  userId: string;
  userEmail: string;
  subject: string;
  message: string;
  status: 'open' | 'resolved';
  adminReply?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PlatformSettings {
  platformFeePct: number;
  minWithdrawalNgn: number;
  withdrawalFeeNgn?: number;
  payoutScheduleNote?: string;
  currency: 'NGN';
  allowNewCreators: boolean;
  updatedAt?: Timestamp;
}

export const PRODUCT_CATEGORIES = [
  'Business & Finance',
  'Design & Creative',
  'Technology & Software',
  'Marketing & Sales',
  'Career & Productivity',
  'Audio & Media',
  'Education & Coaching',
  'Photography & Video',
] as const;

export const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  digital: 'Digital Download',
  ebook: 'Ebook',
  pdf: 'PDF Guide',
  course: 'Online Course',
  video_course: 'Video Course',
  audio: 'Audio Product',
  template: 'Template',
  graphics: 'Graphics & Assets',
  software: 'Software',
  membership: 'Membership',
  subscription: 'Subscription',
  coaching: 'Coaching',
  physical: 'Physical Product',
};

export const BILLING_INTERVAL_LABELS: Record<BillingInterval, string> = {
  one_time: 'One-time',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
};

export const IS_RECURRING_TYPE = (t: ProductType): boolean =>
  t === 'subscription' || t === 'membership';

export const IS_COURSE_TYPE = (t: ProductType): boolean =>
  t === 'course' || t === 'video_course';

export function formatNgn(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatMoney(
  amountNgn: number,
  currency: SupportedCurrency = 'NGN',
  rates?: Record<string, number>
): string {
  const safe = Number.isFinite(amountNgn) ? amountNgn : 0;
  if (currency === 'NGN' || !rates || !rates[currency]) {
    return formatNgn(safe);
  }
  const converted = safe * rates[currency];
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(converted);
}

export function slugify(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s\-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/\-+/g, '-')
    .replace(/^\-+|\-+$/g, '')
    .slice(0, 60);
}

export function computeOrderSplit(params: {
  amountNgn: number;
  discountNgn: number;
  platformFeePct: number;
  affiliateCommissionPct: number;
  hasAffiliate: boolean;
}) {
  const amount = Math.max(0, Math.round(params.amountNgn));
  const discount = Math.min(amount, Math.max(0, Math.round(params.discountNgn)));
  const finalAmountNgn = Math.max(0, amount - discount);

  if (finalAmountNgn === 0) {
    return {
      amountNgn: amount,
      discountNgn: discount,
      finalAmountNgn: 0,
      platformFeeNgn: 0,
      affiliateCommissionPct: 0,
      affiliateCommissionNgn: 0,
      sellerNetNgn: 0,
    };
  }

  const feePct = Math.max(0, Math.min(30, params.platformFeePct));
  const affPct = params.hasAffiliate ? Math.max(0, Math.min(70, params.affiliateCommissionPct)) : 0;

  const platformFeeNgn = Math.round((finalAmountNgn * feePct) / 100);
  const affiliateCommissionNgn = Math.round((finalAmountNgn * affPct) / 100);
  const sellerNetNgn = Math.max(0, finalAmountNgn - platformFeeNgn - affiliateCommissionNgn);

  return {
    amountNgn: amount,
    discountNgn: discount,
    finalAmountNgn,
    platformFeeNgn,
    affiliateCommissionPct: affPct,
    affiliateCommissionNgn,
    sellerNetNgn,
  };
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(val >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function isSafeHttpUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
