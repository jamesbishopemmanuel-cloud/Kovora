import { useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  PlayCircle,
  Receipt,
  Repeat,
  X,
} from 'lucide-react';
import {
  BILLING_INTERVAL_LABELS,
  formatMoney,
  IS_COURSE_TYPE,
  isSafeHttpUrl,
  PRODUCT_TYPE_LABELS,
  type CourseModule,
  type Order,
  type SubscriptionRecord,
  type SupportedCurrency,
} from '../lib/types';
import {
  cancelSubscription,
  fetchBuyerOrders,
  fetchBuyerSubscriptions,
  fetchCourseModules,
} from '../lib/data';
import { downloadProtectedFile, requestFreeDownloadTicket } from '../lib/api';

interface CustomerLibraryProps {
  userId: string;
  currency: SupportedCurrency;
  rates: Record<string, number>;
  onExplore: () => void;
}

export function CustomerLibrary({
  userId,
  currency,
  rates,
  onExplore,
}: CustomerLibraryProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [subs, setSubs] = useState<SubscriptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [activeCourseOrder, setActiveCourseOrder] = useState<Order | null>(null);
  const [courseModules, setCourseModules] = useState<CourseModule[]>([]);
  const [selectedModule, setSelectedModule] = useState<CourseModule | null>(null);

  async function load() {
    setLoading(true);
    try {
      const [o, s] = await Promise.all([
        fetchBuyerOrders(userId),
        fetchBuyerSubscriptions(userId),
      ]);
      setOrders(
        o.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))
      );
      setSubs(s);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load your library.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [userId]);

  const paidOrders = orders.filter((o) => o.paymentStatus === 'paid');

  async function handleDownload(order: Order) {
    if (!order.fileId) return;
    setErrorMsg('');
    setBusyId(order.id);
    try {
      let token = order.downloadToken || '';
      if (!token && order.finalAmountNgn === 0) {
        token = await requestFreeDownloadTicket(order.fileId);
      }
      await downloadProtectedFile(order.fileId, order.fileName || 'download', token);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setBusyId('');
    }
  }

  async function handleOpenCourse(order: Order) {
    setActiveCourseOrder(order);
    const list = await fetchCourseModules(order.productId, true);
    setCourseModules(list);
    setSelectedModule(list[0] || null);
  }

  async function handleCancelSub(sub: SubscriptionRecord) {
    setBusyId(sub.id);
    setErrorMsg('');
    try {
      await cancelSubscription(sub.id);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not cancel subscription.');
    } finally {
      setBusyId('');
    }
  }

  const cardCls =
    'bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 rounded-2xl';

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-4">
        <div className="h-8 w-48 bg-zinc-200 dark:bg-zinc-800 rounded-lg animate-pulse" />
        <div className={`${cardCls} h-40 animate-pulse`} />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-24 space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight">
          Customer library
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Access your purchased downloads, courses, active memberships, and receipts.
        </p>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Owned Items */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">
          Purchased items ({paidOrders.length})
        </h2>

        {paidOrders.length === 0 ? (
          <div className={`${cardCls} p-10 text-center space-y-4`}>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              You have not purchased or claimed any digital products yet.
            </p>
            <button
              onClick={onExplore}
              className="min-h-[44px] px-5 py-2.5 bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
            >
              Browse marketplace
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {paidOrders.map((order) => (
              <div key={order.id} className={`${cardCls} p-5 flex flex-col justify-between gap-4`}>
                <div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {PRODUCT_TYPE_LABELS[order.productType]} · /{order.storeSlug} ·{' '}
                    <span className="font-mono tabular-nums">
                      {order.finalAmountNgn === 0
                        ? 'Free'
                        : formatMoney(order.finalAmountNgn, currency, rates)}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-display text-base font-semibold text-zinc-950 dark:text-white">
                    {order.productTitle}
                  </h3>
                  {order.deliveryInstructions && (
                    <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400 whitespace-pre-line">
                      {order.deliveryInstructions}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                  {order.fileId && (
                    <button
                      onClick={() => handleDownload(order)}
                      disabled={busyId === order.id}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-xs font-medium rounded-xl transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {busyId === order.id ? 'Preparing...' : 'Download file'}
                    </button>
                  )}
                  {IS_COURSE_TYPE(order.productType) && (
                    <button
                      onClick={() => handleOpenCourse(order)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-medium rounded-xl transition-colors cursor-pointer"
                    >
                      <PlayCircle className="w-3.5 h-3.5" />
                      Open course
                    </button>
                  )}
                  {order.externalDeliveryUrl && isSafeHttpUrl(order.externalDeliveryUrl) && (
                    <a
                      href={order.externalDeliveryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600 text-zinc-800 dark:text-zinc-200 text-xs font-medium rounded-xl transition-colors"
                    >
                      Access link
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Subscriptions */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white flex items-center gap-2">
          <Repeat className="w-4 h-4 text-violet-600" />
          Subscriptions ({subs.length})
        </h2>
        {subs.length === 0 ? (
          <div className={`${cardCls} p-6 text-sm text-zinc-500 dark:text-zinc-400`}>
            No active subscriptions yet.
          </div>
        ) : (
          <div className={`${cardCls} divide-y divide-zinc-100 dark:divide-zinc-800`}>
            {subs.map((sub) => (
              <div
                key={sub.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="font-medium text-sm text-zinc-950 dark:text-white">
                    {sub.productTitle}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums font-mono">
                    {formatMoney(sub.priceNgn, currency, rates)} ·{' '}
                    {BILLING_INTERVAL_LABELS[sub.billingInterval]} · {sub.status} · Ends{' '}
                    {new Date(sub.currentPeriodEnd).toLocaleDateString('en-NG')}
                  </div>
                </div>
                {sub.status === 'active' && (
                  <button
                    onClick={() => handleCancelSub(sub)}
                    disabled={busyId === sub.id}
                    className="min-h-[38px] px-4 py-1.5 border border-zinc-200 dark:border-zinc-700 hover:border-red-300 dark:hover:border-red-800 text-red-600 dark:text-red-400 text-xs font-medium rounded-xl cursor-pointer self-start sm:self-center"
                  >
                    Cancel subscription
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Order Receipts Table */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white flex items-center gap-2">
          <Receipt className="w-4 h-4 text-zinc-500" />
          Order history ({orders.length})
        </h2>
        {orders.length === 0 ? (
          <div className={`${cardCls} p-6 text-sm text-zinc-500 dark:text-zinc-400`}>
            No orders recorded yet.
          </div>
        ) : (
          <div className={`${cardCls} overflow-x-auto`}>
            <table className="w-full text-left text-sm min-w-[600px]">
              <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                <tr>
                  <th className="py-3 px-5 font-medium">Reference</th>
                  <th className="py-3 px-5 font-medium">Product</th>
                  <th className="py-3 px-5 font-medium">Status</th>
                  <th className="py-3 px-5 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="py-3.5 px-5 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                      {o.txRef}
                    </td>
                    <td className="py-3.5 px-5 text-zinc-900 dark:text-zinc-100 font-medium">
                      {o.productTitle}
                    </td>
                    <td className="py-3.5 px-5 text-xs text-zinc-600 dark:text-zinc-400 capitalize">
                      {o.paymentStatus}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono text-xs font-semibold tabular-nums text-zinc-950 dark:text-white">
                      {o.finalAmountNgn === 0
                        ? 'Free'
                        : formatMoney(o.finalAmountNgn, currency, rates)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Course Player Modal */}
      {activeCourseOrder && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111113] rounded-2xl border border-zinc-200 dark:border-zinc-800 w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Course player</div>
                <h3 className="font-display text-lg font-semibold text-zinc-950 dark:text-white truncate">
                  {activeCourseOrder.productTitle}
                </h3>
              </div>
              <button
                onClick={() => {
                  setActiveCourseOrder(null);
                  setSelectedModule(null);
                }}
                aria-label="Close course player"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12">
              <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-zinc-200 dark:border-zinc-800 p-4 space-y-1">
                {courseModules.length === 0 ? (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 p-2">
                    The creator has not published lessons inside this course yet.
                  </p>
                ) : (
                  courseModules.map((mod, idx) => (
                    <button
                      key={mod.id}
                      onClick={() => setSelectedModule(mod)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition-colors cursor-pointer ${
                        selectedModule?.id === mod.id
                          ? 'bg-violet-50 dark:bg-violet-950/40 text-violet-900 dark:text-violet-200 font-medium'
                          : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <div>
                        {idx + 1}. {mod.title}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
                        {mod.contentType} · {mod.durationMinutes} min
                      </div>
                    </button>
                  ))
                )}
              </div>
              <div className="md:col-span-8 p-6 space-y-4">
                {selectedModule ? (
                  <>
                    <h4 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">
                      {selectedModule.title}
                    </h4>
                    {selectedModule.videoUrl && isSafeHttpUrl(selectedModule.videoUrl) && (
                      <a
                        href={selectedModule.videoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2.5 bg-violet-700 text-white text-sm font-medium rounded-xl hover:bg-violet-800"
                      >
                        Watch lesson video
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    {selectedModule.bodyText && (
                      <div className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                        {selectedModule.bodyText}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    Select a lesson to begin learning.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
