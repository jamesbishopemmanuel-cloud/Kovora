import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Check,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderDown,
  HelpCircle,
  History,
  LayoutDashboard,
  Link2,
  Megaphone,
  Menu,
  Package,
  Plus,
  Repeat,
  Search,
  Settings,
  ShoppingBag,
  Store,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  BILLING_INTERVAL_LABELS,
  downloadCsv,
  formatBytes,
  formatMoney,
  formatNgn,
  IS_RECURRING_TYPE,
  PRODUCT_CATEGORIES,
  PRODUCT_TYPE_LABELS,
  slugify,
  type AffiliateLink,
  type AppNotification,
  type BankAccount,
  type BillingInterval,
  type Coupon,
  type Order,
  type PlatformSettings,
  type Product,
  type ProductStatus,
  type ProductType,
  type Storefront,
  type SupportedCurrency,
  type UserProfile,
  type Withdrawal,
} from '../lib/types';
import {
  createCoupon,
  fetchAffiliateOrders,
  fetchCreatorAffiliates,
  fetchSellerCoupons,
  fetchSellerOrders,
  fetchSellerProducts,
  fetchUserBankAccounts,
  fetchUserNotifications,
  fetchUserStore,
  fetchUserWithdrawals,
  removeCoupon,
  removeProduct,
  saveProduct,
  saveStorefront,
  toggleCouponStatus,
} from '../lib/data';
import { uploadProductFile, type PaymentGatewayStatus } from '../lib/api';
import { WalletSection, type WalletTab } from './WalletSection';
import { GrowthAndContent, type GrowthContentTab } from './GrowthAndContent';
import { AccountAndCustomers, type AccountTab } from './AccountAndCustomers';
import { AffiliateHub } from './AffiliateHub';

export type DashboardSection =
  | 'overview'
  | 'products'
  | 'orders'
  | 'customers'
  | 'store'
  | WalletTab
  | 'affiliates'
  | 'coupons'
  | GrowthContentTab
  | AccountTab;

interface CreatorStudioProps {
  user: UserProfile;
  allPublishedProducts: Product[];
  platformSettings: PlatformSettings;
  paymentStatus: PaymentGatewayStatus;
  currency: SupportedCurrency;
  rates: Record<string, number>;
  darkMode: boolean;
  initialSection?: DashboardSection;
  onToggleTheme: () => void;
  onCurrencyChange: (c: SupportedCurrency) => void;
  onCatalogChanged: () => Promise<void>;
  onOpenStorefront: (slug: string) => void;
  onGoToLibrary: () => void;
  onUserUpdated: (u: UserProfile) => void;
}

interface NavGroup {
  label: string;
  items: { id: DashboardSection; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'MAIN',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'products', label: 'Products', icon: Package },
      { id: 'orders', label: 'Orders', icon: ShoppingBag },
      { id: 'customers', label: 'Customers', icon: Users },
      { id: 'store', label: 'Store', icon: Store },
    ],
  },
  {
    label: 'FINANCES',
    items: [
      { id: 'wallet', label: 'Wallet', icon: Wallet },
      { id: 'withdraw', label: 'Withdraw Money', icon: ArrowUpRight },
      { id: 'banks', label: 'Bank Accounts', icon: Building2 },
      { id: 'transactions', label: 'Transactions', icon: CreditCard },
      { id: 'payouts', label: 'Payout History', icon: History },
      { id: 'reports', label: 'Financial Reports', icon: FileSpreadsheet },
    ],
  },
  {
    label: 'GROWTH',
    items: [
      { id: 'affiliates', label: 'Affiliates', icon: Link2 },
      { id: 'marketing', label: 'Marketing', icon: TrendingUp },
      { id: 'coupons', label: 'Coupons', icon: Tag },
      { id: 'campaigns', label: 'Sales Campaigns', icon: Megaphone },
      { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'CONTENT',
    items: [
      { id: 'courses', label: 'Courses', icon: BookOpen },
      { id: 'memberships', label: 'Memberships', icon: Repeat },
      { id: 'downloads', label: 'Digital Downloads', icon: FolderDown },
    ],
  },
  {
    label: 'ACCOUNT',
    items: [
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'profile', label: 'Profile', icon: User },
      { id: 'settings', label: 'Settings', icon: Settings },
      { id: 'support', label: 'Help and Support', icon: HelpCircle },
    ],
  },
];

const PRODUCT_FORMAT_LIST: ProductType[] = [
  'ebook',
  'pdf',
  'course',
  'video_course',
  'audio',
  'template',
  'graphics',
  'software',
  'digital',
  'membership',
  'subscription',
  'coaching',
  'physical',
];

export function CreatorStudio({
  user,
  allPublishedProducts,
  platformSettings,
  paymentStatus,
  currency,
  rates,
  darkMode,
  initialSection = 'overview',
  onToggleTheme,
  onCurrencyChange,
  onCatalogChanged,
  onOpenStorefront,
  onGoToLibrary,
  onUserUpdated,
}: CreatorStudioProps) {
  const [section, setSection] = useState<DashboardSection>(initialSection);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [store, setStore] = useState<Storefront | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [sellerOrders, setSellerOrders] = useState<Order[]>([]);
  const [affiliateOrders, setAffiliateOrders] = useState<Order[]>([]);
  const [creatorAffiliates, setCreatorAffiliates] = useState<AffiliateLink[]>([]);
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [copiedId, setCopiedId] = useState('');

  // Overview date filter
  const [overviewRange, setOverviewRange] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>(
    'monthly'
  );

  // Storefront form
  const [storeName, setStoreName] = useState('');
  const [storeSlug, setStoreSlug] = useState('');
  const [storeTagline, setStoreTagline] = useState('');
  const [storeBio, setStoreBio] = useState('');
  const [storeCategory, setStoreCategory] = useState<string>(PRODUCT_CATEGORIES[0]);
  const [storeAccent, setStoreAccent] = useState('#6D28D9');
  const [storeLogo, setStoreLogo] = useState('');
  const [storeBanner, setStoreBanner] = useState('');
  const [storeTwitter, setStoreTwitter] = useState('');
  const [storeInstagram, setStoreInstagram] = useState('');
  const [storeThemeStyle, setStoreThemeStyle] = useState('editorial');
  const [storePublished, setStorePublished] = useState(true);
  const [storeSaving, setStoreSaving] = useState(false);

  // Product modal form
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pType, setPType] = useState<ProductType>('ebook');
  const [pCategory, setPCategory] = useState<string>(PRODUCT_CATEGORIES[0]);
  const [pPrice, setPPrice] = useState(5000);
  const [pCompareAt, setPCompareAt] = useState(0);
  const [pInterval, setPInterval] = useState<BillingInterval>('one_time');
  const [pCoverUrl, setPCoverUrl] = useState('');
  const [pFileId, setPFileId] = useState('');
  const [pFileName, setPFileName] = useState('');
  const [pFileSize, setPFileSize] = useState(0);
  const [pFileMime, setPFileMime] = useState('');
  const [pExtUrl, setPExtUrl] = useState('');
  const [pDeliveryNotes, setPDeliveryNotes] = useState('');
  const [pOrderBump, setPOrderBump] = useState('');
  const [pVariations, setPVariations] = useState('');
  const [pFeatured, setPFeatured] = useState(false);
  const [pAffEnabled, setPAffEnabled] = useState(true);
  const [pAffPct, setPAffPct] = useState(20);
  const [pStatus, setPStatus] = useState<ProductStatus>('published');
  const [pUploading, setPUploading] = useState(false);
  const [pSaving, setPSaving] = useState(false);

  // Orders filter
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');

  // Coupons form
  const [cCode, setCCode] = useState('');
  const [cType, setCType] = useState<'percentage' | 'fixed'>('percentage');
  const [cVal, setCVal] = useState(15);
  const [cMinOrder, setCMinOrder] = useState(0);
  const [cMaxUses, setCMaxUses] = useState(0);
  const [cProductId, setCProductId] = useState('');
  const [cExpiresAt, setCExpiresAt] = useState('');
  const [cSaving, setCSaving] = useState(false);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  async function loadAll() {
    setLoading(true);
    setErrorMsg('');
    try {
      const [st, prods, cpns, sOrders, aOrders, cAffs, wds, banks, notifs] = await Promise.all([
        fetchUserStore(user.uid),
        fetchSellerProducts(user.uid),
        fetchSellerCoupons(user.uid),
        fetchSellerOrders(user.uid),
        fetchAffiliateOrders(user.uid),
        fetchCreatorAffiliates(user.uid),
        fetchUserWithdrawals(user.uid),
        fetchUserBankAccounts(user.uid),
        fetchUserNotifications(user.uid),
      ]);
      setStore(st);
      if (st) {
        setStoreName(st.name);
        setStoreSlug(st.slug);
        setStoreTagline(st.tagline);
        setStoreBio(st.bio);
        setStoreCategory(st.category);
        setStoreAccent(st.accentColor || '#6D28D9');
        setStoreLogo(st.logoUrl || '');
        setStoreBanner(st.bannerUrl || '');
        setStoreTwitter(st.socialTwitter || '');
        setStoreInstagram(st.socialInstagram || '');
        setStoreThemeStyle(st.themeStyle || 'editorial');
        setStorePublished(st.isPublished);
      }
      setProducts(prods);
      setCoupons(cpns);
      setSellerOrders(
        sOrders.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))
      );
      setAffiliateOrders(aOrders);
      setCreatorAffiliates(cAffs);
      setWithdrawals(wds);
      setBankAccounts(banks);
      setNotifications(notifs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load creator dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [user.uid]);

  async function refreshNotifications() {
    const fresh = await fetchUserNotifications(user.uid);
    setNotifications(fresh);
  }

  function openNewProductModal() {
    if (!store) {
      setSection('store');
      setErrorMsg('Create your storefront first before adding products.');
      return;
    }
    setEditingProductId(null);
    setPTitle('');
    setPDesc('');
    setPType('ebook');
    setPCategory(PRODUCT_CATEGORIES[0]);
    setPPrice(5000);
    setPCompareAt(0);
    setPInterval('one_time');
    setPCoverUrl('');
    setPFileId('');
    setPFileName('');
    setPFileSize(0);
    setPFileMime('');
    setPExtUrl('');
    setPDeliveryNotes('');
    setPOrderBump('');
    setPVariations('');
    setPFeatured(false);
    setPAffEnabled(true);
    setPAffPct(20);
    setPStatus('published');
    setProductModalOpen(true);
  }

  function openEditProductModal(p: Product) {
    setEditingProductId(p.id);
    setPTitle(p.title);
    setPDesc(p.description);
    setPType(p.type);
    setPCategory(p.category);
    setPPrice(p.priceNgn);
    setPCompareAt(p.compareAtPriceNgn || 0);
    setPInterval(p.billingInterval);
    setPCoverUrl(p.coverImageUrl || '');
    setPFileId(p.fileId || '');
    setPFileName(p.fileName || '');
    setPFileSize(p.fileSizeBytes || 0);
    setPFileMime(p.fileMimeType || '');
    setPExtUrl(p.externalDeliveryUrl || '');
    setPDeliveryNotes(p.deliveryInstructions || '');
    setPOrderBump(p.orderBumpText || '');
    setPVariations(p.variationsSummary || '');
    setPFeatured(Boolean(p.featured));
    setPAffEnabled(p.affiliateEnabled);
    setPAffPct(p.affiliateCommissionPct);
    setPStatus(p.status);
    setProductModalOpen(true);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPUploading(true);
    setErrorMsg('');
    try {
      const res = await uploadProductFile(file);
      setPFileId(res.fileId);
      setPFileName(res.fileName);
      setPFileSize(res.fileSizeBytes);
      setPFileMime(res.fileMimeType);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setPUploading(false);
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!store) return;
    setPSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await saveProduct(editingProductId, {
        ownerId: user.uid,
        storeSlug: store.slug,
        storeName: store.name,
        title: pTitle,
        description: pDesc,
        type: pType,
        category: pCategory,
        priceNgn: pPrice,
        compareAtPriceNgn: pCompareAt,
        billingInterval: IS_RECURRING_TYPE(pType)
          ? pInterval === 'one_time'
            ? 'monthly'
            : pInterval
          : 'one_time',
        coverImageUrl: pCoverUrl,
        fileId: pFileId,
        fileName: pFileName,
        fileSizeBytes: pFileSize,
        fileMimeType: pFileMime,
        externalDeliveryUrl: pExtUrl,
        deliveryInstructions: pDeliveryNotes,
        orderBumpText: pOrderBump,
        variationsSummary: pVariations,
        featured: pFeatured,
        affiliateEnabled: pAffEnabled,
        affiliateCommissionPct: pAffPct,
        status: pStatus,
      });
      setProductModalOpen(false);
      setStatusMsg(editingProductId ? 'Product updated.' : 'Product created.');
      await loadAll();
      await onCatalogChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save product.');
    } finally {
      setPSaving(false);
    }
  }

  async function handleDeleteProduct(id: string) {
    try {
      await removeProduct(id);
      await loadAll();
      await onCatalogChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete product.');
    }
  }

  async function handleSaveStore(e: React.FormEvent) {
    e.preventDefault();
    const cleanSlug = store ? store.slug : slugify(storeSlug || storeName);
    if (cleanSlug.length < 3) {
      setErrorMsg('Store handle must be at least 3 characters.');
      return;
    }
    setStoreSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const saved = await saveStorefront(store, {
        slug: cleanSlug,
        ownerId: user.uid,
        name: storeName,
        tagline: storeTagline,
        bio: storeBio,
        category: storeCategory,
        accentColor: storeAccent,
        logoUrl: storeLogo,
        bannerUrl: storeBanner,
        socialTwitter: storeTwitter,
        socialInstagram: storeInstagram,
        themeStyle: storeThemeStyle,
        isPublished: storePublished,
      });
      setStore(saved);
      setStatusMsg('Storefront saved successfully.');
      await onCatalogChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save storefront.');
    } finally {
      setStoreSaving(false);
    }
  }

  async function handleCreateCoupon(e: React.FormEvent) {
    e.preventDefault();
    if (!store) {
      setErrorMsg('Create your storefront first before adding coupons.');
      return;
    }
    setCSaving(true);
    setErrorMsg('');
    try {
      await createCoupon({
        ownerId: user.uid,
        storeSlug: store.slug,
        code: cCode,
        discountType: cType,
        discountValue: cVal,
        minOrderNgn: cMinOrder,
        maxUses: cMaxUses,
        productId: cProductId,
        expiresAt: cExpiresAt,
      });
      setCCode('');
      setStatusMsg('Coupon created.');
      const fresh = await fetchSellerCoupons(user.uid);
      setCoupons(fresh);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create coupon.');
    } finally {
      setCSaving(false);
    }
  }

  // Real metrics derived strictly from Firestore
  const metrics = useMemo(() => {
    const now = Date.now();
    const days =
      overviewRange === 'daily'
        ? 1
        : overviewRange === 'weekly'
          ? 7
          : overviewRange === 'monthly'
            ? 30
            : 365;
    const cutoff = now - days * 24 * 3600 * 1000;

    const paidSeller = sellerOrders.filter((o) => o.paymentStatus === 'paid');
    const pendingSeller = sellerOrders.filter((o) => o.paymentStatus === 'pending');
    const paidAffiliate = affiliateOrders.filter((o) => o.paymentStatus === 'paid');

    const totalRevenue = paidSeller.reduce((s, o) => s + (o.finalAmountNgn || 0), 0);
    const totalSellerNet = paidSeller.reduce((s, o) => s + (o.sellerNetNgn || 0), 0);
    const totalAffEarned = paidAffiliate.reduce((s, o) => s + (o.affiliateCommissionNgn || 0), 0);
    const pendingBalance = pendingSeller.reduce((s, o) => s + (o.sellerNetNgn || 0), 0);
    const withdrawnCommitted = withdrawals
      .filter((w) => w.status !== 'rejected' && w.status !== 'failed')
      .reduce((s, w) => s + (w.amountNgn || 0), 0);
    const availableBalance = Math.max(0, totalSellerNet + totalAffEarned - withdrawnCommitted);
    const uniqueCustomers = new Set(paidSeller.map((o) => o.buyerEmail || o.buyerId)).size;

    const rangeOrders = paidSeller.filter((o) => {
      const ts = o.createdAt?.seconds ? o.createdAt.seconds * 1000 : now;
      return ts >= cutoff;
    });
    const buckets = new Map<string, { label: string; revenue: number }>();
    for (const o of rangeOrders) {
      const d = o.createdAt?.seconds ? new Date(o.createdAt.seconds * 1000) : new Date();
      const label =
        overviewRange === 'daily'
          ? `${String(d.getHours()).padStart(2, '0')}:00`
          : overviewRange === 'yearly'
            ? d.toLocaleDateString('en-US', { month: 'short' })
            : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const prev = buckets.get(label) || { label, revenue: 0 };
      prev.revenue += o.finalAmountNgn || 0;
      buckets.set(label, prev);
    }

    const conversionPct =
      sellerOrders.length > 0 ? Math.round((paidSeller.length / sellerOrders.length) * 100) : 0;

    const topProducts = [...products]
      .sort((a, b) => (b.salesCount || 0) - (a.salesCount || 0))
      .slice(0, 5);

    return {
      totalRevenue,
      availableBalance,
      pendingBalance,
      totalSales: paidSeller.length,
      totalOrders: sellerOrders.length,
      uniqueCustomers,
      conversionPct,
      chart: Array.from(buckets.values()),
      topProducts,
      affRevenue: totalAffEarned,
      unreadCount: notifications.filter((n) => !n.isRead).length,
    };
  }, [sellerOrders, affiliateOrders, withdrawals, products, notifications, overviewRange]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return sellerOrders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.paymentStatus !== orderStatusFilter) return false;
      if (!q) return true;
      return (
        o.txRef.toLowerCase().includes(q) ||
        o.productTitle.toLowerCase().includes(q) ||
        o.buyerEmail.toLowerCase().includes(q) ||
        o.buyerName.toLowerCase().includes(q)
      );
    });
  }, [sellerOrders, orderSearch, orderStatusFilter]);

  function copyText(id: string, val: string) {
    navigator.clipboard.writeText(val);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 2000);
  }

  function handleExportOrdersCsv() {
    downloadCsv(
      'kavora-orders.csv',
      ['Reference', 'Product', 'Buyer', 'Email', 'Status', 'Gross NGN', 'Net NGN', 'Coupon'],
      filteredOrders.map((o) => [
        o.txRef,
        o.productTitle,
        o.buyerName,
        o.buyerEmail,
        o.paymentStatus,
        o.finalAmountNgn,
        o.sellerNetNgn,
        o.couponCode || '',
      ])
    );
  }

  const cardCls =
    'bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 rounded-2xl';
  const inputCls =
    'w-full min-h-[42px] px-3.5 py-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-violet-600/30 focus:border-violet-600';

  const isWalletTab = (
    ['wallet', 'withdraw', 'banks', 'transactions', 'payouts', 'reports'] as const
  ).includes(section as WalletTab);
  const isGrowthTab = (
    ['marketing', 'campaigns', 'analytics', 'courses', 'memberships', 'downloads'] as const
  ).includes(section as GrowthContentTab);
  const isAccountTab = (
    ['customers', 'notifications', 'profile', 'settings', 'support'] as const
  ).includes(section as AccountTab);

  const sidebarContent = (
    <div className="flex flex-col h-full py-5 px-3 space-y-6 overflow-y-auto no-scrollbar">
      {NAV_GROUPS.map((group) => (
        <div key={group.label} className="space-y-1">
          <div className="px-3 text-[10px] font-semibold tracking-wider text-zinc-400 dark:text-zinc-500 uppercase mb-1.5">
            {group.label}
          </div>
          {group.items.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setSection(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full min-h-[38px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-violet-600/10 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300 font-semibold'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'notifications' && metrics.unreadCount > 0 && (
                  <span className="text-[10px] font-mono font-semibold text-violet-700 dark:text-violet-300">
                    {metrics.unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24">
      {/* Mobile Sidebar Trigger */}
      <div className="lg:hidden flex items-center justify-between gap-3 mb-4 pb-3 border-b border-zinc-200 dark:border-zinc-800">
        <button
          onClick={() => setMobileNavOpen(true)}
          className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-xs font-semibold text-zinc-900 dark:text-white cursor-pointer"
        >
          <Menu className="w-4 h-4" />
          Dashboard Menu
        </button>
        <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400 capitalize">
          {section.replace('_', ' ')}
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-[#0B0B0E] border-r border-zinc-200 dark:border-zinc-800 h-full flex flex-col z-10">
            <div className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <span className="font-display font-bold text-zinc-950 dark:text-white">
                Creator Studio
              </span>
              <button
                onClick={() => setMobileNavOpen(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{sidebarContent}</div>
          </aside>
        </div>
      )}

      <div className="flex gap-8 items-start">
        {/* Desktop Persistent Sidebar */}
        <aside className="hidden lg:block w-60 shrink-0 sticky top-[76px] max-h-[calc(100vh-96px)] bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
          {sidebarContent}
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 space-y-6">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200 flex items-center justify-between gap-3">
              <span>{errorMsg}</span>
              <button
                onClick={() => setErrorMsg('')}
                className="text-xs underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
          {statusMsg && (
            <div className="p-3.5 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 text-sm text-violet-900 dark:text-violet-200 flex items-center justify-between gap-3">
              <span>{statusMsg}</span>
              <button
                onClick={() => setStatusMsg('')}
                className="text-xs underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <div className={`${cardCls} h-28 animate-pulse`} />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className={`${cardCls} h-24 animate-pulse`} />
                ))}
              </div>
            </div>
          ) : section === 'overview' ? (
            /* ---------------- OVERVIEW ---------------- */
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
                    Welcome back, {user.displayName.split(' ')[0]}
                  </h1>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                    Live commerce performance across your storefront, wallet, and affiliate links.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex bg-zinc-100 dark:bg-zinc-900 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800">
                    {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((r) => (
                      <button
                        key={r}
                        onClick={() => setOverviewRange(r)}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                          overviewRange === r
                            ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => setSection('withdraw')}
                    className="min-h-[40px] px-4 py-2 bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    Withdraw
                  </button>
                  <button
                    onClick={openNewProductModal}
                    className="min-h-[40px] px-4 py-2 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    New Product
                  </button>
                </div>
              </div>

              {/* Hero Balance + KPI Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-zinc-950 text-white border border-zinc-800 rounded-2xl p-5 flex flex-col justify-between">
                  <div className="text-xs text-zinc-400">Available balance</div>
                  <div className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                    {formatMoney(metrics.availableBalance, currency, rates)}
                  </div>
                  {currency !== 'NGN' && (
                    <div className="mt-1 font-mono text-[11px] text-zinc-400 tabular-nums">
                      {formatNgn(metrics.availableBalance)}
                    </div>
                  )}
                  <button
                    onClick={() => setSection('wallet')}
                    className="mt-3 text-xs font-medium text-violet-400 hover:text-violet-300 text-left cursor-pointer"
                  >
                    Open wallet →
                  </button>
                </div>

                <div className={`${cardCls} p-5`}>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Total revenue</div>
                  <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
                    {formatMoney(metrics.totalRevenue, currency, rates)}
                  </div>
                  <div className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    Pending: {formatMoney(metrics.pendingBalance, currency, rates)}
                  </div>
                </div>

                <div className={`${cardCls} p-5`}>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Sales / Orders</div>
                  <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
                    {metrics.totalSales} / {metrics.totalOrders}
                  </div>
                  <div className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    Conversion: {metrics.conversionPct}%
                  </div>
                </div>

                <div className={`${cardCls} p-5`}>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Customers / Products</div>
                  <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
                    {metrics.uniqueCustomers} / {products.length}
                  </div>
                  <div className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    Affiliate earnings: {formatMoney(metrics.affRevenue, currency, rates)}
                  </div>
                </div>
              </div>

              {/* Chart + Top Products */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <div className={`${cardCls} p-5 xl:col-span-8`}>
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                      Revenue trend ({overviewRange})
                    </h2>
                    <button
                      onClick={() => setSection('analytics')}
                      className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                    >
                      Full analytics
                    </button>
                  </div>
                  {metrics.chart.length === 0 ? (
                    <div className="h-56 flex items-center justify-center text-sm text-zinc-500 dark:text-zinc-400">
                      Publish products to start seeing live revenue trends here.
                    </div>
                  ) : (
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={metrics.chart}>
                          <defs>
                            <linearGradient id="ovViolet" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#7C3AED" stopOpacity={0.35} />
                              <stop offset="95%" stopColor="#7C3AED" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#52525b" opacity={0.2} />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#71717a' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#71717a' }} />
                          <Tooltip
                            formatter={(val: unknown) => [formatNgn(Number(val || 0)), 'Revenue']}
                            contentStyle={{
                              borderRadius: '12px',
                              border: '1px solid #27272a',
                              backgroundColor: '#09090b',
                              color: '#fafafa',
                              fontSize: '12px',
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="revenue"
                            stroke="#7C3AED"
                            strokeWidth={2}
                            fill="url(#ovViolet)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className={`${cardCls} p-5 xl:col-span-4 space-y-4`}>
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                      Top products
                    </h2>
                    <button
                      onClick={() => setSection('products')}
                      className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                    >
                      Manage
                    </button>
                  </div>
                  {metrics.topProducts.length === 0 ? (
                    <p className="text-sm text-zinc-500 dark:text-zinc-400">
                      No products listed yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {metrics.topProducts.map((p) => (
                        <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {p.title}
                            </div>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {p.salesCount} sales
                            </div>
                          </div>
                          <div className="font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300 shrink-0">
                            {p.priceNgn === 0 ? 'Free' : formatMoney(p.priceNgn, currency, rates)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Recent Transactions + Notifications + Affiliate snapshot */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <div className={`${cardCls} xl:col-span-7 overflow-x-auto`}>
                  <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                      Recent transactions
                    </h2>
                    <button
                      onClick={() => setSection('transactions')}
                      className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                    >
                      View all
                    </button>
                  </div>
                  {sellerOrders.length === 0 ? (
                    <div className="p-6 text-sm text-zinc-500 dark:text-zinc-400">
                      No transactions yet. Share your storefront link to accept live payments.
                    </div>
                  ) : (
                    <table className="w-full text-left text-xs min-w-[460px]">
                      <thead className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                        <tr>
                          <th className="py-2.5 px-5 font-medium">Product</th>
                          <th className="py-2.5 px-5 font-medium">Status</th>
                          <th className="py-2.5 px-5 font-medium text-right">Net</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {sellerOrders.slice(0, 6).map((o) => (
                          <tr key={o.id}>
                            <td className="py-3 px-5 font-medium text-zinc-900 dark:text-zinc-100">
                              {o.productTitle}
                            </td>
                            <td className="py-3 px-5 capitalize text-zinc-500 dark:text-zinc-400">
                              {o.paymentStatus}
                            </td>
                            <td className="py-3 px-5 text-right font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                              {formatMoney(o.sellerNetNgn, currency, rates)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div className={`${cardCls} xl:col-span-5 p-5 space-y-4`}>
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                      Activity & alerts
                    </h2>
                    <button
                      onClick={() => setSection('notifications')}
                      className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                    >
                      All alerts
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <div className="text-sm text-zinc-500 dark:text-zinc-400 space-y-2">
                      <p>You are all caught up. Sales, payouts, and affiliate updates appear here.</p>
                      <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs">
                        Active creator affiliates:{' '}
                        <span className="font-mono font-semibold text-zinc-900 dark:text-white">
                          {creatorAffiliates.length}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {notifications.slice(0, 4).map((n) => (
                        <div key={n.id} className="py-2.5">
                          <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                            {n.title}
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                            {n.body}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : section === 'products' ? (
            /* ---------------- PRODUCTS ---------------- */
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                    Products ({products.length})
                  </h1>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                    Ebooks, courses, templates, software, audio, memberships, coaching, and more.
                  </p>
                </div>
                <button
                  onClick={openNewProductModal}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-violet-700 hover:bg-violet-800 text-white text-sm font-semibold rounded-xl cursor-pointer self-start sm:self-auto"
                >
                  <Plus className="w-4 h-4" />
                  Add product
                </button>
              </div>

              {products.length === 0 ? (
                <div className={`${cardCls} p-12 text-center space-y-3`}>
                  <Package className="w-8 h-8 text-zinc-400 mx-auto" />
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    No products uploaded yet. Create your first digital product to start selling.
                  </p>
                </div>
              ) : (
                <div className={`${cardCls} overflow-x-auto`}>
                  <table className="w-full text-left text-sm min-w-[740px]">
                    <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                      <tr>
                        <th className="py-3 px-5 font-medium">Product</th>
                        <th className="py-3 px-5 font-medium">Format</th>
                        <th className="py-3 px-5 font-medium">Status</th>
                        <th className="py-3 px-5 font-medium text-right">Price</th>
                        <th className="py-3 px-5 font-medium text-right">Sales</th>
                        <th className="py-3 px-5 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {products.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3.5 px-5">
                            <div className="font-medium text-zinc-900 dark:text-zinc-100">
                              {p.title}
                              {p.featured && (
                                <span className="ml-2 text-[10px] font-semibold text-violet-700 dark:text-violet-400">
                                  Featured
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-zinc-500 dark:text-zinc-400">
                              {p.fileName ? `File: ${p.fileName}` : p.category}
                            </div>
                          </td>
                          <td className="py-3.5 px-5 text-xs text-zinc-600 dark:text-zinc-400">
                            {PRODUCT_TYPE_LABELS[p.type]}
                          </td>
                          <td className="py-3.5 px-5 text-xs capitalize text-zinc-700 dark:text-zinc-300">
                            {p.status}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-900 dark:text-zinc-100">
                            {p.priceNgn === 0 ? 'Free' : formatMoney(p.priceNgn, currency, rates)}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                            {p.salesCount}
                          </td>
                          <td className="py-3.5 px-5 text-right space-x-3 whitespace-nowrap">
                            <button
                              onClick={() =>
                                copyText(
                                  p.id,
                                  `${window.location.origin}/?product=${encodeURIComponent(p.id)}`
                                )
                              }
                              className="text-xs text-zinc-600 dark:text-zinc-400 hover:text-violet-700 dark:hover:text-violet-400 cursor-pointer"
                            >
                              {copiedId === p.id ? 'Copied' : 'Share'}
                            </button>
                            <button
                              onClick={() => openEditProductModal(p)}
                              className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => handleDeleteProduct(p.id)}
                              className="text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : section === 'orders' ? (
            /* ---------------- ORDERS ---------------- */
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                    Orders ({filteredOrders.length})
                  </h1>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                    Verified customer purchases, coupons, affiliate splits, and net earnings.
                  </p>
                </div>
                <button
                  onClick={handleExportOrdersCsv}
                  className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 cursor-pointer self-start"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search reference, buyer, or product..."
                    className={`${inputCls} pl-10`}
                  />
                </div>
                <select
                  value={orderStatusFilter}
                  onChange={(e) => setOrderStatusFilter(e.target.value)}
                  className={`${inputCls} sm:w-44`}
                >
                  <option value="all">All statuses</option>
                  <option value="paid">Paid</option>
                  <option value="pending">Pending</option>
                  <option value="failed">Failed</option>
                  <option value="refunded">Refunded</option>
                </select>
              </div>

              <div className={`${cardCls} overflow-x-auto`}>
                {filteredOrders.length === 0 ? (
                  <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                    No matching orders found.
                  </div>
                ) : (
                  <table className="w-full text-left text-sm min-w-[700px]">
                    <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                      <tr>
                        <th className="py-3 px-5 font-medium">Reference</th>
                        <th className="py-3 px-5 font-medium">Buyer</th>
                        <th className="py-3 px-5 font-medium">Product</th>
                        <th className="py-3 px-5 font-medium">Status</th>
                        <th className="py-3 px-5 font-medium text-right">Gross</th>
                        <th className="py-3 px-5 font-medium text-right">Seller Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {filteredOrders.map((o) => (
                        <tr key={o.id}>
                          <td className="py-3.5 px-5 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                            {o.txRef}
                          </td>
                          <td className="py-3.5 px-5">
                            <div className="font-medium text-zinc-900 dark:text-zinc-100">
                              {o.buyerName}
                            </div>
                            <div className="text-xs text-zinc-500 dark:text-zinc-400">
                              {o.buyerEmail}
                            </div>
                          </td>
                          <td className="py-3.5 px-5 text-zinc-700 dark:text-zinc-300">
                            {o.productTitle}
                          </td>
                          <td className="py-3.5 px-5 text-xs capitalize text-zinc-600 dark:text-zinc-400">
                            {o.paymentStatus}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300">
                            {formatMoney(o.finalAmountNgn, currency, rates)}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono text-xs font-semibold tabular-nums text-violet-700 dark:text-violet-400">
                            {formatMoney(o.sellerNetNgn, currency, rates)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          ) : section === 'store' ? (
            /* ---------------- STOREFRONT ---------------- */
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                    Storefront setup
                  </h1>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                    Customize your public creator storefront, branding, theme, and social links.
                  </p>
                </div>
                {store && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        copyText(
                          'store_url',
                          `${window.location.origin}/?store=${encodeURIComponent(store.slug)}`
                        )
                      }
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer"
                    >
                      {copiedId === 'store_url' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-violet-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy URL
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => onOpenStorefront(store.slug)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      View store
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <form onSubmit={handleSaveStore} className={`${cardCls} p-6 space-y-5`}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Store name
                    </label>
                    <input
                      required
                      value={storeName}
                      onChange={(e) => {
                        setStoreName(e.target.value);
                        if (!store) setStoreSlug(slugify(e.target.value));
                      }}
                      placeholder="Atelier Lagos"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Custom URL handle
                    </label>
                    <input
                      required
                      disabled={Boolean(store)}
                      value={storeSlug}
                      onChange={(e) => setStoreSlug(slugify(e.target.value))}
                      placeholder="atelier-lagos"
                      className={`${inputCls} font-mono disabled:opacity-60`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Tagline
                  </label>
                  <input
                    value={storeTagline}
                    onChange={(e) => setStoreTagline(e.target.value)}
                    placeholder="Design systems, UI kits, and strategy playbooks."
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Store description
                  </label>
                  <textarea
                    rows={3}
                    value={storeBio}
                    onChange={(e) => setStoreBio(e.target.value)}
                    placeholder="Tell buyers what you publish and who it helps..."
                    className={inputCls}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Primary category
                    </label>
                    <select
                      value={storeCategory}
                      onChange={(e) => setStoreCategory(e.target.value)}
                      className={inputCls}
                    >
                      {PRODUCT_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Store theme
                    </label>
                    <select
                      value={storeThemeStyle}
                      onChange={(e) => setStoreThemeStyle(e.target.value)}
                      className={inputCls}
                    >
                      <option value="editorial">Editorial Minimal</option>
                      <option value="obsidian">Obsidian Luxury</option>
                      <option value="violet">Deep Violet Studio</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Accent color
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={storeAccent}
                        onChange={(e) => setStoreAccent(e.target.value)}
                        className="h-[42px] w-12 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer"
                      />
                      <input
                        value={storeAccent}
                        onChange={(e) => setStoreAccent(e.target.value)}
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Logo image URL (optional)
                    </label>
                    <input
                      type="url"
                      value={storeLogo}
                      onChange={(e) => setStoreLogo(e.target.value)}
                      placeholder="https://..."
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Banner image URL (optional)
                    </label>
                    <input
                      type="url"
                      value={storeBanner}
                      onChange={(e) => setStoreBanner(e.target.value)}
                      placeholder="https://..."
                      className={inputCls}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      X / Twitter handle
                    </label>
                    <input
                      value={storeTwitter}
                      onChange={(e) => setStoreTwitter(e.target.value)}
                      placeholder="@yourhandle"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Instagram handle
                    </label>
                    <input
                      value={storeInstagram}
                      onChange={(e) => setStoreInstagram(e.target.value)}
                      placeholder="@yourhandle"
                      className={inputCls}
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={storePublished}
                    onChange={(e) => setStorePublished(e.target.checked)}
                    className="w-4 h-4 accent-violet-700"
                  />
                  Publish storefront to the Kavora marketplace directory
                </label>

                <button
                  type="submit"
                  disabled={storeSaving}
                  className="min-h-[44px] px-6 py-2.5 bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  {storeSaving ? 'Saving...' : store ? 'Save storefront changes' : 'Create storefront'}
                </button>
              </form>
            </div>
          ) : section === 'coupons' ? (
            /* ---------------- COUPONS ---------------- */
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                  Discount coupons
                </h1>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                  Create percentage or fixed NGN promo codes with usage limits and expiration dates.
                </p>
              </div>

              <form onSubmit={handleCreateCoupon} className={`${cardCls} p-6 space-y-4`}>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Coupon code
                    </label>
                    <input
                      required
                      value={cCode}
                      onChange={(e) => setCCode(e.target.value.toUpperCase())}
                      placeholder="SAVE20"
                      className={`${inputCls} font-mono uppercase`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Discount type
                    </label>
                    <select
                      value={cType}
                      onChange={(e) => setCType(e.target.value as 'percentage' | 'fixed')}
                      className={inputCls}
                    >
                      <option value="percentage">Percentage (%)</option>
                      <option value="fixed">Fixed amount (NGN)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Discount value
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={cVal}
                      onChange={(e) => setCVal(Number(e.target.value))}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Applies to
                    </label>
                    <select
                      value={cProductId}
                      onChange={(e) => setCProductId(e.target.value)}
                      className={inputCls}
                    >
                      <option value="">All products</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Min order (NGN)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={cMinOrder}
                      onChange={(e) => setCMinOrder(Number(e.target.value))}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Max uses (0 = unlimited)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={cMaxUses}
                      onChange={(e) => setCMaxUses(Number(e.target.value))}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Expires on (optional)
                    </label>
                    <input
                      type="date"
                      value={cExpiresAt}
                      onChange={(e) => setCExpiresAt(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={cSaving}
                  className="min-h-[42px] px-5 py-2 bg-violet-700 hover:bg-violet-800 text-white text-sm font-semibold rounded-xl cursor-pointer"
                >
                  {cSaving ? 'Creating...' : 'Create coupon'}
                </button>
              </form>

              <div className={`${cardCls} overflow-x-auto`}>
                {coupons.length === 0 ? (
                  <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                    No discount coupons yet.
                  </div>
                ) : (
                  <table className="w-full text-left text-sm min-w-[600px]">
                    <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                      <tr>
                        <th className="py-3 px-5 font-medium">Code</th>
                        <th className="py-3 px-5 font-medium">Discount</th>
                        <th className="py-3 px-5 font-medium text-right">Uses</th>
                        <th className="py-3 px-5 font-medium">Status</th>
                        <th className="py-3 px-5 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {coupons.map((c) => (
                        <tr key={c.id}>
                          <td className="py-3.5 px-5 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                            {c.code}
                          </td>
                          <td className="py-3.5 px-5 text-xs text-zinc-700 dark:text-zinc-300 font-mono">
                            {c.discountType === 'percentage'
                              ? `${c.discountValue}% off`
                              : `${formatNgn(c.discountValue)} off`}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                            {c.usedCount} / {c.maxUses || '∞'}
                          </td>
                          <td className="py-3.5 px-5 text-xs text-zinc-600 dark:text-zinc-400">
                            {c.isActive ? 'Active' : 'Paused'}
                          </td>
                          <td className="py-3.5 px-5 text-right space-x-3">
                            <button
                              onClick={async () => {
                                await toggleCouponStatus(c.id, !c.isActive);
                                const fresh = await fetchSellerCoupons(user.uid);
                                setCoupons(fresh);
                              }}
                              className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                            >
                              {c.isActive ? 'Pause' : 'Enable'}
                            </button>
                            <button
                              onClick={async () => {
                                await removeCoupon(c.id);
                                setCoupons((prev) => prev.filter((x) => x.id !== c.id));
                              }}
                              className="text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          ) : isWalletTab ? (
            <WalletSection
              activeTab={section as WalletTab}
              onNavigateTab={(t) => setSection(t)}
              user={user}
              sellerOrders={sellerOrders}
              affiliateOrders={affiliateOrders}
              withdrawals={withdrawals}
              bankAccounts={bankAccounts}
              platformSettings={platformSettings}
              paymentStatus={paymentStatus}
              currency={currency}
              rates={rates}
              onRefresh={loadAll}
            />
          ) : section === 'affiliates' ? (
            <AffiliateHub
              user={user}
              products={allPublishedProducts}
              currency={currency}
              rates={rates}
              embedded
              onGoToWithdrawals={() => setSection('withdraw')}
            />
          ) : isGrowthTab ? (
            <GrowthAndContent
              activeTab={section as GrowthContentTab}
              user={user}
              store={store}
              products={products}
              sellerOrders={sellerOrders}
              currency={currency}
              rates={rates}
              onGoToLibrary={onGoToLibrary}
              onGoToProducts={() => setSection('products')}
            />
          ) : isAccountTab ? (
            <AccountAndCustomers
              activeTab={section as AccountTab}
              user={user}
              sellerOrders={sellerOrders}
              notifications={notifications}
              platformSettings={platformSettings}
              currency={currency}
              rates={rates}
              darkMode={darkMode}
              onToggleTheme={onToggleTheme}
              onCurrencyChange={onCurrencyChange}
              onUserUpdated={onUserUpdated}
              onRefreshNotifications={refreshNotifications}
            />
          ) : null}
        </div>
      </div>

      {/* Product Create / Edit Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white dark:bg-[#111113] px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">
                {editingProductId ? 'Edit product' : 'Create product'}
              </h3>
              <button
                onClick={() => setProductModalOpen(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Product title
                </label>
                <input
                  required
                  value={pTitle}
                  onChange={(e) => setPTitle(e.target.value)}
                  placeholder="Modern Product Design System"
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Format
                  </label>
                  <select
                    value={pType}
                    onChange={(e) => setPType(e.target.value as ProductType)}
                    className={inputCls}
                  >
                    {PRODUCT_FORMAT_LIST.map((t) => (
                      <option key={t} value={t}>
                        {PRODUCT_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Category
                  </label>
                  <select
                    value={pCategory}
                    onChange={(e) => setPCategory(e.target.value)}
                    className={inputCls}
                  >
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Price (NGN)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={pPrice}
                    onChange={(e) => setPPrice(Number(e.target.value))}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Compare-at price
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={pCompareAt}
                    onChange={(e) => setPCompareAt(Number(e.target.value))}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Status
                  </label>
                  <select
                    value={pStatus}
                    onChange={(e) => setPStatus(e.target.value as ProductStatus)}
                    className={inputCls}
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              {IS_RECURRING_TYPE(pType) && (
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Billing cycle
                  </label>
                  <select
                    value={pInterval === 'one_time' ? 'monthly' : pInterval}
                    onChange={(e) => setPInterval(e.target.value as BillingInterval)}
                    className={inputCls}
                  >
                    {(['monthly', 'quarterly', 'yearly'] as const).map((i) => (
                      <option key={i} value={i}>
                        {BILLING_INTERVAL_LABELS[i]}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Description
                </label>
                <textarea
                  required
                  rows={4}
                  value={pDesc}
                  onChange={(e) => setPDesc(e.target.value)}
                  placeholder="Describe what buyers get, format details, and outcomes..."
                  className={inputCls}
                />
              </div>

              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-violet-600" />
                    Digital delivery file
                  </div>
                  <label className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-medium rounded-lg cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {pUploading ? 'Uploading...' : 'Upload file'}
                    <input
                      type="file"
                      className="hidden"
                      onChange={handleFileUpload}
                      disabled={pUploading}
                    />
                  </label>
                </div>
                {pFileName && (
                  <div className="text-xs font-mono text-violet-700 dark:text-violet-400">
                    Attached: {pFileName} ({formatBytes(pFileSize)})
                  </div>
                )}
                <input
                  type="url"
                  value={pExtUrl}
                  onChange={(e) => setPExtUrl(e.target.value)}
                  placeholder="Or external delivery URL (Notion, Drive, Figma...)"
                  className={inputCls}
                />
                <input
                  type="url"
                  value={pCoverUrl}
                  onChange={(e) => setPCoverUrl(e.target.value)}
                  placeholder="Cover image URL (optional)"
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Order bump highlight (optional)
                  </label>
                  <input
                    value={pOrderBump}
                    onChange={(e) => setPOrderBump(e.target.value)}
                    placeholder="Includes bonus checklist & updates"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Variations / tiers summary
                  </label>
                  <input
                    value={pVariations}
                    onChange={(e) => setPVariations(e.target.value)}
                    placeholder="Standard PDF · Pro Bundle"
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Delivery instructions (optional)
                </label>
                <textarea
                  rows={2}
                  value={pDeliveryNotes}
                  onChange={(e) => setPDeliveryNotes(e.target.value)}
                  placeholder="Instructions displayed inside the buyer's library..."
                  className={inputCls}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pFeatured}
                    onChange={(e) => setPFeatured(e.target.checked)}
                    className="accent-violet-700"
                  />
                  Feature on storefront
                </label>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pAffEnabled}
                      onChange={(e) => setPAffEnabled(e.target.checked)}
                      className="accent-violet-700"
                    />
                    Enable affiliates
                  </label>
                  {pAffEnabled && (
                    <input
                      type="number"
                      min={1}
                      max={70}
                      value={pAffPct}
                      onChange={(e) => setPAffPct(Number(e.target.value))}
                      className="w-16 min-h-[34px] px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                    />
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pSaving || pUploading}
                  className="min-h-[42px] px-5 py-2 bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl cursor-pointer"
                >
                  {pSaving ? 'Saving...' : editingProductId ? 'Update product' : 'Publish product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
