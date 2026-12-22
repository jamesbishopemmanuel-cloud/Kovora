import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  FolderOpen,
  Megaphone,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import {
  BILLING_INTERVAL_LABELS,
  formatBytes,
  formatMoney,
  formatNgn,
  IS_COURSE_TYPE,
  IS_RECURRING_TYPE,
  PRODUCT_TYPE_LABELS,
  type CourseModule,
  type Order,
  type Product,
  type SalesCampaign,
  type Storefront,
  type SubscriptionRecord,
  type SupportedCurrency,
  type UserProfile,
} from '../lib/types';
import {
  createCampaign,
  deleteCourseModule,
  fetchCourseModules,
  fetchSellerCampaigns,
  fetchSellerSubscriptions,
  removeCampaign,
  saveCourseModule,
  toggleCampaign,
} from '../lib/data';
import {
  downloadProtectedFile,
  listMyUploadedFiles,
  requestFreeDownloadTicket,
  uploadProductFile,
} from '../lib/api';

export type GrowthContentTab =
  | 'marketing'
  | 'campaigns'
  | 'analytics'
  | 'courses'
  | 'memberships'
  | 'downloads';

interface GrowthAndContentProps {
  activeTab: GrowthContentTab;
  user: UserProfile;
  store: Storefront | null;
  products: Product[];
  sellerOrders: Order[];
  currency: SupportedCurrency;
  rates: Record<string, number>;
  onGoToLibrary: () => void;
  onGoToProducts: () => void;
}

type DateRange = 'daily' | 'weekly' | 'monthly' | 'yearly';

interface UploadedFileItem {
  fileId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export function GrowthAndContent({
  activeTab,
  user,
  store,
  products,
  sellerOrders,
  currency,
  rates,
  onGoToLibrary,
  onGoToProducts,
}: GrowthAndContentProps) {
  const [range, setRange] = useState<DateRange>('monthly');
  const [copiedId, setCopiedId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Campaigns
  const [campaigns, setCampaigns] = useState<SalesCampaign[]>([]);
  const [cmpTitle, setCmpTitle] = useState('');
  const [cmpNote, setCmpNote] = useState('');
  const [cmpProductId, setCmpProductId] = useState('');
  const [cmpCoupon, setCmpCoupon] = useState('');
  const [cmpStart, setCmpStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [cmpEnd, setCmpEnd] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [cmpBusy, setCmpBusy] = useState(false);

  // Courses modal
  const [selectedCourse, setSelectedCourse] = useState<Product | null>(null);
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [modTitle, setModTitle] = useState('');
  const [modType, setModType] = useState<'video_url' | 'article' | 'file'>('video_url');
  const [modVideoUrl, setModVideoUrl] = useState('');
  const [modBody, setModBody] = useState('');
  const [modDuration, setModDuration] = useState(10);
  const [modPreview, setModPreview] = useState(false);
  const [modBusy, setModBusy] = useState(false);

  // Memberships
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);

  // Downloads vault
  const [files, setFiles] = useState<UploadedFileItem[]>([]);
  const [fileLoading, setFileLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [downloadingId, setDownloadingId] = useState('');

  useEffect(() => {
    setErrorMsg('');
    setStatusMsg('');
    if (activeTab === 'campaigns') {
      fetchSellerCampaigns(user.uid)
        .then(setCampaigns)
        .catch(() => setCampaigns([]));
    }
    if (activeTab === 'memberships') {
      fetchSellerSubscriptions(user.uid)
        .then(setSubscriptions)
        .catch(() => setSubscriptions([]));
    }
    if (activeTab === 'downloads') {
      setFileLoading(true);
      listMyUploadedFiles()
        .then(setFiles)
        .finally(() => setFileLoading(false));
    }
  }, [activeTab, user.uid]);

  function copyLink(id: string, url: string) {
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 2200);
  }

  // Analytics filtering
  const analyticsData = useMemo(() => {
    const now = Date.now();
    const days = range === 'daily' ? 1 : range === 'weekly' ? 7 : range === 'monthly' ? 30 : 365;
    const cutoff = now - days * 24 * 3600 * 1000;

    const inRange = sellerOrders.filter((o) => {
      const ts = o.createdAt?.seconds ? o.createdAt.seconds * 1000 : now;
      return ts >= cutoff;
    });
    const paid = inRange.filter((o) => o.paymentStatus === 'paid');
    const failed = inRange.filter((o) => o.paymentStatus === 'failed');
    const revenue = paid.reduce((s, o) => s + (o.finalAmountNgn || 0), 0);
    const net = paid.reduce((s, o) => s + (o.sellerNetNgn || 0), 0);
    const uniqueBuyers = new Set(paid.map((o) => o.buyerEmail || o.buyerId)).size;
    const conversionPct =
      inRange.length > 0 ? Math.round((paid.length / inRange.length) * 100) : 0;

    // Bucket timeline
    const buckets = new Map<string, { label: string; revenue: number; orders: number }>();
    for (const o of paid) {
      const d = o.createdAt?.seconds ? new Date(o.createdAt.seconds * 1000) : new Date();
      let label = '';
      if (range === 'daily') {
        label = `${String(d.getHours()).padStart(2, '0')}:00`;
      } else if (range === 'yearly') {
        label = d.toLocaleDateString('en-US', { month: 'short' });
      } else {
        label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      }
      const prev = buckets.get(label) || { label, revenue: 0, orders: 0 };
      prev.revenue += o.finalAmountNgn || 0;
      prev.orders += 1;
      buckets.set(label, prev);
    }

    // By product type
    const byTypeMap = new Map<string, { type: string; revenue: number; count: number }>();
    for (const o of paid) {
      const key = PRODUCT_TYPE_LABELS[o.productType] || o.productType;
      const prev = byTypeMap.get(key) || { type: key, revenue: 0, count: 0 };
      prev.revenue += o.finalAmountNgn || 0;
      prev.count += 1;
      byTypeMap.set(key, prev);
    }

    // Top products
    const prodMap = new Map<string, { id: string; title: string; sales: number; revenue: number }>();
    for (const o of paid) {
      const prev = prodMap.get(o.productId) || {
        id: o.productId,
        title: o.productTitle,
        sales: 0,
        revenue: 0,
      };
      prev.sales += 1;
      prev.revenue += o.finalAmountNgn || 0;
      prodMap.set(o.productId, prev);
    }

    return {
      totalOrders: inRange.length,
      paidCount: paid.length,
      failedCount: failed.length,
      revenue,
      net,
      uniqueBuyers,
      conversionPct,
      timeline: Array.from(buckets.values()),
      byType: Array.from(byTypeMap.values()).sort((a, b) => b.revenue - a.revenue),
      topProducts: Array.from(prodMap.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 6),
    };
  }, [sellerOrders, range]);

  async function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!store) {
      setErrorMsg('Create your storefront first before launching a campaign.');
      return;
    }
    if (!cmpTitle.trim()) return;
    setCmpBusy(true);
    setErrorMsg('');
    try {
      await createCampaign({
        ownerId: user.uid,
        storeSlug: store.slug,
        title: cmpTitle,
        discountNote: cmpNote,
        productId: cmpProductId,
        couponCode: cmpCoupon,
        startDate: cmpStart,
        endDate: cmpEnd,
      });
      setCmpTitle('');
      setCmpNote('');
      setCmpCoupon('');
      setStatusMsg('Sales campaign created.');
      const fresh = await fetchSellerCampaigns(user.uid);
      setCampaigns(fresh);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create campaign.');
    } finally {
      setCmpBusy(false);
    }
  }

  async function handleToggleCampaign(c: SalesCampaign) {
    try {
      await toggleCampaign(c.id, !c.isActive);
      const fresh = await fetchSellerCampaigns(user.uid);
      setCampaigns(fresh);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update campaign.');
    }
  }

  async function handleDeleteCampaign(id: string) {
    try {
      await removeCampaign(id);
      setCampaigns((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete campaign.');
    }
  }

  async function openCourseManager(p: Product) {
    setSelectedCourse(p);
    setErrorMsg('');
    const list = await fetchCourseModules(p.id, true);
    setModules(list);
  }

  async function handleAddModule(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCourse || !modTitle.trim()) return;
    setModBusy(true);
    setErrorMsg('');
    try {
      await saveCourseModule(selectedCourse.id, user.uid, {
        title: modTitle,
        contentType: modType,
        videoUrl: modVideoUrl,
        bodyText: modBody,
        durationMinutes: modDuration,
        orderIndex: modules.length,
        isFreePreview: modPreview,
      });
      setModTitle('');
      setModVideoUrl('');
      setModBody('');
      setModPreview(false);
      const fresh = await fetchCourseModules(selectedCourse.id, true);
      setModules(fresh);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save lesson.');
    } finally {
      setModBusy(false);
    }
  }

  async function handleDeleteModule(modId: string) {
    if (!selectedCourse) return;
    try {
      await deleteCourseModule(selectedCourse.id, modId);
      setModules((prev) => prev.filter((m) => m.id !== modId));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete lesson.');
    }
  }

  async function handleQuickUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await uploadProductFile(file);
      const list = await listMyUploadedFiles();
      setFiles(list);
      setStatusMsg(`Uploaded ${file.name} to your secure vault.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleVaultDownload(item: UploadedFileItem) {
    setDownloadingId(item.fileId);
    setErrorMsg('');
    try {
      const token = await requestFreeDownloadTicket(item.fileId).catch(() => undefined);
      await downloadProtectedFile(item.fileId, item.originalName, token);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingId('');
    }
  }

  const cardCls =
    'bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 rounded-2xl';
  const inputCls =
    'w-full min-h-[42px] px-3.5 py-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-violet-600/30 focus:border-violet-600';

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 text-sm text-violet-900 dark:text-violet-200">
          {statusMsg}
        </div>
      )}

      {/* ---------------- ANALYTICS ---------------- */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                Revenue & conversion analytics
              </h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                Calculated live from verified order records across your storefront.
              </p>
            </div>
            <div className="inline-flex bg-zinc-100 dark:bg-zinc-900 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 self-start">
              {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setRange(r)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                    range === r
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className={`${cardCls} p-5`}>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Gross revenue</div>
              <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
                {formatMoney(analyticsData.revenue, currency, rates)}
              </div>
              {currency !== 'NGN' && (
                <div className="mt-1 font-mono text-[11px] text-zinc-400 tabular-nums">
                  {formatNgn(analyticsData.revenue)}
                </div>
              )}
            </div>
            <div className={`${cardCls} p-5`}>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Creator net</div>
              <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold tabular-nums text-violet-700 dark:text-violet-400">
                {formatMoney(analyticsData.net, currency, rates)}
              </div>
            </div>
            <div className={`${cardCls} p-5`}>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Checkout conversion</div>
              <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
                {analyticsData.conversionPct}%
              </div>
              <div className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                {analyticsData.paidCount} paid / {analyticsData.totalOrders} initiated
              </div>
            </div>
            <div className={`${cardCls} p-5`}>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Unique buyers</div>
              <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
                {analyticsData.uniqueBuyers}
              </div>
              <div className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                {analyticsData.failedCount} failed attempts
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className={`${cardCls} p-5 lg:col-span-7`}>
              <div className="text-sm font-semibold text-zinc-950 dark:text-white mb-4">
                Sales trend ({range})
              </div>
              {analyticsData.timeline.length === 0 ? (
                <div className="h-60 flex items-center justify-center text-sm text-zinc-500 dark:text-zinc-400">
                  No verified sales recorded in this period yet.
                </div>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={analyticsData.timeline}>
                      <defs>
                        <linearGradient id="kavoraViolet" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#7C3AED" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#7C3AED" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#52525b" opacity={0.2} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#71717a' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#71717a' }} />
                      <Tooltip
                        formatter={(value: unknown) => [formatNgn(Number(value || 0)), 'Revenue']}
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
                        fill="url(#kavoraViolet)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className={`${cardCls} p-5 lg:col-span-5`}>
              <div className="text-sm font-semibold text-zinc-950 dark:text-white mb-4">
                Revenue by format
              </div>
              {analyticsData.byType.length === 0 ? (
                <div className="h-60 flex items-center justify-center text-sm text-zinc-500 dark:text-zinc-400">
                  Format breakdown appears after your first sale.
                </div>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analyticsData.byType} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="#52525b" opacity={0.2} />
                      <XAxis type="number" tick={{ fontSize: 11, fill: '#71717a' }} />
                      <YAxis
                        dataKey="type"
                        type="category"
                        width={95}
                        tick={{ fontSize: 11, fill: '#71717a' }}
                      />
                      <Tooltip
                        formatter={(value: unknown) => [formatNgn(Number(value || 0)), 'Revenue']}
                        contentStyle={{
                          borderRadius: '12px',
                          border: '1px solid #27272a',
                          backgroundColor: '#09090b',
                          color: '#fafafa',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="revenue" fill="#6D28D9" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          <div className={`${cardCls} overflow-x-auto`}>
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 text-sm font-semibold text-zinc-950 dark:text-white">
              Top performing products
            </div>
            {analyticsData.topProducts.length === 0 ? (
              <div className="p-6 text-sm text-zinc-500 dark:text-zinc-400">
                Top-selling products will rank here as verified orders settle.
              </div>
            ) : (
              <table className="w-full text-left text-sm min-w-[500px]">
                <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                  <tr>
                    <th className="py-3 px-5 font-medium">Product</th>
                    <th className="py-3 px-5 font-medium text-right">Sales</th>
                    <th className="py-3 px-5 font-medium text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {analyticsData.topProducts.map((tp) => (
                    <tr key={tp.id}>
                      <td className="py-3.5 px-5 font-medium text-zinc-900 dark:text-zinc-100">
                        {tp.title}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                        {tp.sales}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono text-xs font-semibold tabular-nums text-violet-700 dark:text-violet-400">
                        {formatMoney(tp.revenue, currency, rates)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ---------------- MARKETING ---------------- */}
      {activeTab === 'marketing' && (() => {
        const bumpProducts = products.filter((p) => p.orderBumpText && p.orderBumpText.trim().length > 0);
        const recoveryOrders = sellerOrders.filter(
          (o) => o.paymentStatus === 'pending' || o.paymentStatus === 'failed'
        );
        return (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                Marketing toolkit
              </h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                Shareable checkout links, active order bumps, and incomplete order recovery.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className={`${cardCls} p-5 space-y-4`}>
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-sm text-zinc-950 dark:text-white">
                    Direct checkout links
                  </h3>
                  {store && (
                    <button
                      onClick={() =>
                        copyLink('store', `${window.location.origin}/?store=${encodeURIComponent(store.slug)}`)
                      }
                      className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === 'store' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedId === 'store' ? 'Copied store URL' : 'Copy store URL'}
                    </button>
                  )}
                </div>
                {products.length === 0 ? (
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    Publish a product to generate direct promotional checkout links.
                  </p>
                ) : (
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {products.slice(0, 8).map((p) => {
                      const url = `${window.location.origin}/?product=${encodeURIComponent(p.id)}`;
                      return (
                        <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {p.title}
                            </div>
                            <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono truncate">
                              {formatMoney(p.priceNgn, currency, rates)}
                            </div>
                          </div>
                          <button
                            onClick={() => copyLink(p.id, url)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                          >
                            {copiedId === p.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-violet-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Copy link
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className={`${cardCls} p-5 space-y-4`}>
                <h3 className="font-semibold text-sm text-zinc-950 dark:text-white">
                  Order bump highlights ({bumpProducts.length})
                </h3>
                {bumpProducts.length === 0 ? (
                  <div className="space-y-3 text-sm text-zinc-500 dark:text-zinc-400">
                    <p>
                      No products have an order bump note configured yet. Edit any product to add a
                      high-converting bonus callout on checkout.
                    </p>
                    <button
                      onClick={onGoToProducts}
                      className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                    >
                      Go to Products
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {bumpProducts.map((p) => (
                      <div key={p.id} className="py-3 space-y-1">
                        <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                          {p.title}
                        </div>
                        <p className="text-xs text-zinc-600 dark:text-zinc-400">{p.orderBumpText}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className={`${cardCls} overflow-x-auto`}>
              <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                <h3 className="font-semibold text-sm text-zinc-950 dark:text-white">
                  Pending & failed checkouts ({recoveryOrders.length})
                </h3>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  Follow up with buyers whose payment stopped
                </span>
              </div>
              {recoveryOrders.length === 0 ? (
                <div className="p-6 text-sm text-zinc-500 dark:text-zinc-400">
                  No incomplete checkouts found.
                </div>
              ) : (
                <table className="w-full text-left text-sm min-w-[580px]">
                  <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                    <tr>
                      <th className="py-3 px-5 font-medium">Buyer</th>
                      <th className="py-3 px-5 font-medium">Product</th>
                      <th className="py-3 px-5 font-medium">Status</th>
                      <th className="py-3 px-5 font-medium text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {recoveryOrders.slice(0, 20).map((o) => (
                      <tr key={o.id}>
                        <td className="py-3 px-5">
                          <div className="font-medium text-zinc-900 dark:text-zinc-100">
                            {o.buyerName}
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-zinc-400">{o.buyerEmail}</div>
                        </td>
                        <td className="py-3 px-5 text-zinc-700 dark:text-zinc-300">{o.productTitle}</td>
                        <td className="py-3 px-5 text-xs capitalize text-zinc-600 dark:text-zinc-400">
                          {o.paymentStatus}
                        </td>
                        <td className="py-3 px-5 text-right font-mono text-xs tabular-nums text-zinc-900 dark:text-zinc-100">
                          {formatMoney(o.finalAmountNgn, currency, rates)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        );
      })()}

      {/* ---------------- CAMPAIGNS ---------------- */}
      {activeTab === 'campaigns' && (
        <div className="space-y-6">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              Sales campaigns
            </h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
              Schedule launch windows, flash promos, and bundle pushes linked to your coupons.
            </p>
          </div>

          <form onSubmit={handleCreateCampaign} className={`${cardCls} p-5 sm:p-6 space-y-4`}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Campaign title
                </label>
                <input
                  required
                  value={cmpTitle}
                  onChange={(e) => setCmpTitle(e.target.value)}
                  placeholder="Year-End Creator Launch"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Linked coupon code (optional)
                </label>
                <input
                  value={cmpCoupon}
                  onChange={(e) => setCmpCoupon(e.target.value.toUpperCase())}
                  placeholder="LAUNCH20"
                  className={`${inputCls} font-mono uppercase`}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Target product (optional)
                </label>
                <select
                  value={cmpProductId}
                  onChange={(e) => setCmpProductId(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Entire storefront</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Start date
                </label>
                <input
                  type="date"
                  value={cmpStart}
                  onChange={(e) => setCmpStart(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  End date
                </label>
                <input
                  type="date"
                  value={cmpEnd}
                  onChange={(e) => setCmpEnd(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Offer summary
              </label>
              <input
                value={cmpNote}
                onChange={(e) => setCmpNote(e.target.value)}
                placeholder="20% off all templates through Sunday midnight"
                className={inputCls}
              />
            </div>
            <button
              type="submit"
              disabled={cmpBusy}
              className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
            >
              <Megaphone className="w-4 h-4" />
              {cmpBusy ? 'Launching...' : 'Create campaign'}
            </button>
          </form>

          {campaigns.length === 0 ? (
            <div className={`${cardCls} p-8 text-center text-sm text-zinc-500 dark:text-zinc-400`}>
              No sales campaigns created yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {campaigns.map((c) => (
                <div key={c.id} className={`${cardCls} p-5 flex flex-col justify-between gap-4`}>
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-semibold text-zinc-950 dark:text-white">{c.title}</h3>
                      <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                        {c.isActive ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    {c.discountNote && (
                      <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1.5">
                        {c.discountNote}
                      </p>
                    )}
                    <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400 mt-2">
                      {c.startDate} → {c.endDate}
                      {c.couponCode ? ` · Code: ${c.couponCode}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                    <button
                      onClick={() => handleToggleCampaign(c)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      {c.isActive ? 'Pause' : 'Resume'}
                    </button>
                    <button
                      onClick={() => handleDeleteCampaign(c.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------------- COURSES ---------------- */}
      {activeTab === 'courses' && (() => {
        const courseProducts = products.filter((p) => IS_COURSE_TYPE(p.type));
        return (
          <div className="space-y-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                  Courses & curriculum
                </h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                  Manage video lessons, articles, and free preview modules for enrolled buyers.
                </p>
              </div>
              <button
                onClick={onGoToProducts}
                className="min-h-[40px] px-4 py-2 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-semibold rounded-xl cursor-pointer shrink-0"
              >
                New course
              </button>
            </div>

            {courseProducts.length === 0 ? (
              <div className={`${cardCls} p-10 text-center space-y-3`}>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  No online courses or video courses yet. Create one in Products to start building
                  lessons.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {courseProducts.map((p) => (
                  <div key={p.id} className={`${cardCls} p-5 flex flex-col justify-between gap-4`}>
                    <div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">
                        {PRODUCT_TYPE_LABELS[p.type]} · {p.status}
                      </div>
                      <h3 className="mt-1 font-display font-semibold text-zinc-950 dark:text-white">
                        {p.title}
                      </h3>
                      <div className="mt-1.5 text-xs font-mono text-zinc-600 dark:text-zinc-400 tabular-nums">
                        {formatMoney(p.priceNgn, currency, rates)} · {p.salesCount} enrolled
                      </div>
                    </div>
                    <button
                      onClick={() => openCourseManager(p)}
                      className="min-h-[40px] px-4 py-2 bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold rounded-xl cursor-pointer self-start"
                    >
                      Manage lessons
                    </button>
                  </div>
                ))}
              </div>
            )}

            {selectedCourse && (
              <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
                <div className="bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">Curriculum</div>
                      <h3 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">
                        {selectedCourse.title}
                      </h3>
                    </div>
                    <button
                      onClick={() => setSelectedCourse(null)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400 cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <form
                    onSubmit={handleAddModule}
                    className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-3"
                  >
                    <input
                      required
                      value={modTitle}
                      onChange={(e) => setModTitle(e.target.value)}
                      placeholder="Lesson title"
                      className={inputCls}
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <select
                        value={modType}
                        onChange={(e) =>
                          setModType(e.target.value as 'video_url' | 'article' | 'file')
                        }
                        className={inputCls}
                      >
                        <option value="video_url">Video URL</option>
                        <option value="article">Article</option>
                        <option value="file">File reference</option>
                      </select>
                      <input
                        type="number"
                        min={1}
                        value={modDuration}
                        onChange={(e) => setModDuration(Number(e.target.value))}
                        placeholder="Minutes"
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                    {modType === 'video_url' && (
                      <input
                        type="url"
                        value={modVideoUrl}
                        onChange={(e) => setModVideoUrl(e.target.value)}
                        placeholder="https://vimeo.com/..."
                        className={inputCls}
                      />
                    )}
                    <textarea
                      rows={3}
                      value={modBody}
                      onChange={(e) => setModBody(e.target.value)}
                      placeholder="Lesson notes or article text..."
                      className={inputCls}
                    />
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={modPreview}
                          onChange={(e) => setModPreview(e.target.checked)}
                          className="accent-violet-700"
                        />
                        Free preview lesson
                      </label>
                      <button
                        type="submit"
                        disabled={modBusy}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {modBusy ? 'Saving...' : 'Add lesson'}
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    {modules.length === 0 ? (
                      <p className="text-sm text-zinc-500 dark:text-zinc-400">No lessons yet.</p>
                    ) : (
                      modules.map((m, idx) => (
                        <div
                          key={m.id}
                          className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3"
                        >
                          <div>
                            <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                              {idx + 1}. {m.title}
                            </div>
                            <div className="text-xs text-zinc-500 dark:text-zinc-400">
                              {m.contentType} · {m.durationMinutes} min
                              {m.isFreePreview ? ' · Preview' : ''}
                            </div>
                          </div>
                          <button
                            onClick={() => handleDeleteModule(m.id)}
                            className="p-2 text-zinc-400 hover:text-red-600 cursor-pointer"
                            aria-label="Delete lesson"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* ---------------- MEMBERSHIPS ---------------- */}
      {activeTab === 'memberships' && (() => {
        const recurringProducts = products.filter((p) => IS_RECURRING_TYPE(p.type));
        return (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                Memberships & subscriptions
              </h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                Recurring plans and verified active members billed via Flutterwave.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className={`${cardCls} p-5`}>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Membership plans</div>
                <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
                  {recurringProducts.length}
                </div>
              </div>
              <div className={`${cardCls} p-5`}>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Active members</div>
                <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-violet-700 dark:text-violet-400">
                  {subscriptions.filter((s) => s.status === 'active').length}
                </div>
              </div>
              <div className={`${cardCls} p-5`}>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Total billed value</div>
                <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
                  {formatMoney(
                    subscriptions.reduce((acc, s) => acc + (s.priceNgn || 0), 0),
                    currency,
                    rates
                  )}
                </div>
              </div>
            </div>

            <div className={`${cardCls} overflow-x-auto`}>
              <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
                <Repeat className="w-4 h-4 text-violet-600" />
                Subscribers ({subscriptions.length})
              </div>
              {subscriptions.length === 0 ? (
                <div className="p-6 text-sm text-zinc-500 dark:text-zinc-400">
                  No recurring subscribers yet. Create a Membership or Subscription product to begin.
                </div>
              ) : (
                <table className="w-full text-left text-sm min-w-[580px]">
                  <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                    <tr>
                      <th className="py-3 px-5 font-medium">Plan</th>
                      <th className="py-3 px-5 font-medium">Cycle</th>
                      <th className="py-3 px-5 font-medium">Status</th>
                      <th className="py-3 px-5 font-medium">Renews</th>
                      <th className="py-3 px-5 font-medium text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {subscriptions.map((s) => (
                      <tr key={s.id}>
                        <td className="py-3 px-5 font-medium text-zinc-900 dark:text-zinc-100">
                          {s.productTitle}
                        </td>
                        <td className="py-3 px-5 text-xs text-zinc-600 dark:text-zinc-400">
                          {BILLING_INTERVAL_LABELS[s.billingInterval]}
                        </td>
                        <td className="py-3 px-5 text-xs capitalize text-zinc-700 dark:text-zinc-300">
                          {s.status}
                        </td>
                        <td className="py-3 px-5 text-xs font-mono text-zinc-500 dark:text-zinc-400">
                          {new Date(s.currentPeriodEnd).toLocaleDateString('en-NG')}
                        </td>
                        <td className="py-3 px-5 text-right font-mono text-xs tabular-nums text-zinc-900 dark:text-zinc-100">
                          {formatMoney(s.priceNgn, currency, rates)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        );
      })()}

      {/* ---------------- DIGITAL DOWNLOADS ---------------- */}
      {activeTab === 'downloads' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                Digital downloads vault
              </h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                Private files delivered automatically via signed access tickets after payment.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={onGoToLibrary}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                My Purchases
              </button>
              <label className="min-h-[40px] px-4 py-2 bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer">
                <FileUp className="w-3.5 h-3.5" />
                {uploading ? 'Uploading...' : 'Upload file'}
                <input
                  type="file"
                  className="hidden"
                  onChange={handleQuickUpload}
                  disabled={uploading}
                />
              </label>
            </div>
          </div>

          <div className={`${cardCls} overflow-x-auto`}>
            {fileLoading ? (
              <div className="p-8 text-sm text-zinc-500 dark:text-zinc-400">
                Loading your vault...
              </div>
            ) : files.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <FolderOpen className="w-8 h-8 text-zinc-400 mx-auto" />
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  No digital assets uploaded yet. Upload a PDF, archive, audio, or template file.
                </p>
              </div>
            ) : (
              <table className="w-full text-left text-sm min-w-[560px]">
                <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                  <tr>
                    <th className="py-3 px-5 font-medium">File name</th>
                    <th className="py-3 px-5 font-medium">Size</th>
                    <th className="py-3 px-5 font-medium">Uploaded</th>
                    <th className="py-3 px-5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {files.map((f) => (
                    <tr key={f.fileId}>
                      <td className="py-3.5 px-5 font-medium text-zinc-900 dark:text-zinc-100">
                        {f.originalName}
                      </td>
                      <td className="py-3.5 px-5 font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {formatBytes(f.sizeBytes)}
                      </td>
                      <td className="py-3.5 px-5 text-xs text-zinc-500 dark:text-zinc-400">
                        {new Date(f.createdAt).toLocaleDateString('en-NG')}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          onClick={() => handleVaultDownload(f)}
                          disabled={downloadingId === f.fileId}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {downloadingId === f.fileId ? 'Preparing...' : 'Download'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
