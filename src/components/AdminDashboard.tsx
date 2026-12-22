import { useEffect, useState } from 'react';
import {
  DEFAULT_WITHDRAWAL_FEE_NGN,
  formatMoney,
  formatNgn,
  PRODUCT_TYPE_LABELS,
  type AffiliateLink,
  type HelpTicket,
  type Order,
  type PlatformSettings,
  type Product,
  type Storefront,
  type SupportedCurrency,
  type UserProfile,
  type Withdrawal,
  type WithdrawalStatus,
} from '../lib/types';
import {
  adminMarkOrderRefunded,
  adminResolveTicket,
  adminToggleProductStatus,
  fetchAdminOverview,
  savePlatformSettings,
  updateWithdrawalStatus,
} from '../lib/data';
import { initiateAdminRefund, initiateAdminTransfer } from '../lib/api';

interface AdminDashboardProps {
  platformSettings: PlatformSettings;
  currency: SupportedCurrency;
  rates: Record<string, number>;
  onSettingsUpdated: (settings: PlatformSettings) => void;
}

type AdminTab =
  | 'overview'
  | 'withdrawals'
  | 'orders'
  | 'products'
  | 'affiliates'
  | 'tickets'
  | 'settings';

export function AdminDashboard({
  platformSettings,
  currency,
  rates,
  onSettingsUpdated,
}: AdminDashboardProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [stores, setStores] = useState<Storefront[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [tickets, setTickets] = useState<HelpTicket[]>([]);
  const [affiliates, setAffiliates] = useState<AffiliateLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [busyId, setBusyId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const [feePct, setFeePct] = useState(platformSettings.platformFeePct);
  const [minWithdraw, setMinWithdraw] = useState(platformSettings.minWithdrawalNgn);
  const [withdrawalFeeNgn, setWithdrawalFeeNgn] = useState(
    platformSettings.withdrawalFeeNgn ?? DEFAULT_WITHDRAWAL_FEE_NGN
  );
  const [payoutScheduleNote, setPayoutScheduleNote] = useState(
    platformSettings.payoutScheduleNote ||
      'Verified payouts are reviewed and settled within 24 hours on business days.'
  );
  const [allowNewCreators, setAllowNewCreators] = useState(platformSettings.allowNewCreators);

  const [transferRefs, setTransferRefs] = useState<Record<string, string>>({});
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});

  async function load() {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await fetchAdminOverview();
      setUsers(data.users);
      setStores(data.stores);
      setProducts(data.products);
      setOrders(data.orders);
      setWithdrawals(data.withdrawals);
      setTickets(data.tickets);
      setAffiliates(data.affiliates);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const paidOrders = orders.filter((o) => o.paymentStatus === 'paid');
  const totalGmv = paidOrders.reduce((s, o) => s + o.finalAmountNgn, 0);
  const totalFees = paidOrders.reduce((s, o) => s + o.platformFeeNgn, 0);
  const pendingWithdrawals = withdrawals.filter(
    (w) => w.status === 'pending' || w.status === 'processing'
  );
  const openTickets = tickets.filter((t) => t.status === 'open');

  async function handleWithdrawalAction(w: Withdrawal, status: WithdrawalStatus) {
    setErrorMsg('');
    setSavedMsg('');
    setBusyId(w.id);
    try {
      await updateWithdrawalStatus(
        w.id,
        status,
        adminNotes[w.id] ?? w.adminNote ?? '',
        transferRefs[w.id] ?? w.transferReference ?? ''
      );
      setSavedMsg(`Withdrawal ${w.id} updated to ${status}.`);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyId('');
    }
  }

  async function handleFlutterwavePayout(w: Withdrawal) {
    setErrorMsg('');
    setSavedMsg('');
    setBusyId(w.id);
    try {
      const payoutAmount = w.netAmountNgn && w.netAmountNgn > 0 ? w.netAmountNgn : w.amountNgn;
      const ref = `KAV_WD_${w.id}_${Date.now()}`;
      const res = await initiateAdminTransfer({
        withdrawalId: w.id,
        bankCode: w.bankCode,
        accountNumber: w.accountNumber,
        amountNgn: payoutAmount,
        narration: `Kavora ${w.source} payout (${w.id})`,
        reference: ref,
      });
      await updateWithdrawalStatus(
        w.id,
        res.status === 'successful' ? 'successful' : 'processing',
        adminNotes[w.id] || `Flutterwave transfer ${res.status}`,
        res.reference
      );
      setSavedMsg(`Transfer initiated via Flutterwave (${res.status}) · Ref: ${res.reference}`);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Flutterwave payout failed.');
    } finally {
      setBusyId('');
    }
  }

  async function handleRefundOrder(o: Order) {
    setErrorMsg('');
    setSavedMsg('');
    setBusyId(o.id);
    try {
      if (o.flutterwaveTxId && o.finalAmountNgn > 0) {
        await initiateAdminRefund(o.flutterwaveTxId, o.finalAmountNgn);
      }
      await adminMarkOrderRefunded(o.id);
      setSavedMsg(`Order ${o.txRef} marked refunded.`);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Refund failed.');
    } finally {
      setBusyId('');
    }
  }

  async function handleModerateProduct(p: Product) {
    setErrorMsg('');
    try {
      await adminToggleProductStatus(p.id, p.status === 'published' ? 'archived' : 'published');
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update product status.');
    }
  }

  async function handleResolveTicket(t: HelpTicket) {
    const reply = (ticketReplies[t.id] || '').trim();
    if (!reply) return;
    setBusyId(t.id);
    setErrorMsg('');
    try {
      await adminResolveTicket(t.id, reply);
      setSavedMsg(`Ticket "${t.subject}" resolved.`);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not resolve ticket.');
    } finally {
      setBusyId('');
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavedMsg('');
    setErrorMsg('');
    try {
      await savePlatformSettings({
        platformFeePct: feePct,
        minWithdrawalNgn: minWithdraw,
        withdrawalFeeNgn,
        payoutScheduleNote,
        allowNewCreators,
      });
      onSettingsUpdated({
        platformFeePct: feePct,
        minWithdrawalNgn: minWithdraw,
        withdrawalFeeNgn,
        payoutScheduleNote,
        currency: 'NGN',
        allowNewCreators,
      });
      setSavedMsg('Platform settings saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save settings.');
    }
  }

  const cardCls =
    'bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 rounded-2xl';
  const inputCls =
    'w-full min-h-[42px] px-3.5 py-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-violet-600/30 focus:border-violet-600';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-24 space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight">
          Admin console
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Live GMV, Flutterwave transfers & refunds, product moderation, affiliates, and support.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-zinc-200 dark:border-zinc-800 pb-3">
        {(
          [
            ['overview', 'Overview'],
            ['withdrawals', `Withdrawals (${pendingWithdrawals.length})`],
            ['orders', `Orders (${orders.length})`],
            ['products', `Products (${products.length})`],
            ['affiliates', `Affiliates (${affiliates.length})`],
            ['tickets', `Tickets (${openTickets.length})`],
            ['settings', 'Settings'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`min-h-[38px] px-4 py-1.5 text-xs sm:text-sm font-medium rounded-xl whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              tab === id
                ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200">
          {errorMsg}
        </div>
      )}
      {savedMsg && (
        <div className="p-3.5 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 text-sm text-violet-900 dark:text-violet-200">
          {savedMsg}
        </div>
      )}

      {loading ? (
        <div className={`${cardCls} h-44 animate-pulse`} />
      ) : tab === 'overview' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className={`${cardCls} p-5`}>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Gross sales (GMV)</div>
              <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
                {formatMoney(totalGmv, currency, rates)}
              </div>
            </div>
            <div className={`${cardCls} p-5`}>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Platform fees</div>
              <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold tabular-nums text-violet-700 dark:text-violet-400">
                {formatMoney(totalFees, currency, rates)}
              </div>
            </div>
            <div className={`${cardCls} p-5`}>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Registered users</div>
              <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
                {users.length}
              </div>
            </div>
            <div className={`${cardCls} p-5`}>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Storefronts</div>
              <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
                {stores.length}
              </div>
            </div>
          </div>

          <div className={`${cardCls} overflow-x-auto`}>
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 font-display font-semibold text-zinc-950 dark:text-white">
              Recent orders ({orders.length})
            </div>
            {orders.length === 0 ? (
              <div className="p-6 text-sm text-zinc-500 dark:text-zinc-400">
                No orders processed yet.
              </div>
            ) : (
              <table className="w-full text-left text-sm min-w-[680px]">
                <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                  <tr>
                    <th className="py-3 px-5 font-medium">Reference</th>
                    <th className="py-3 px-5 font-medium">Product</th>
                    <th className="py-3 px-5 font-medium">Buyer</th>
                    <th className="py-3 px-5 font-medium">Status</th>
                    <th className="py-3 px-5 font-medium text-right">Total</th>
                    <th className="py-3 px-5 font-medium text-right">Fee</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {orders.slice(0, 20).map((o) => (
                    <tr key={o.id}>
                      <td className="py-3.5 px-5 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                        {o.txRef}
                      </td>
                      <td className="py-3.5 px-5 text-zinc-900 dark:text-zinc-100 font-medium">
                        {o.productTitle}
                      </td>
                      <td className="py-3.5 px-5 text-xs text-zinc-500 dark:text-zinc-400">
                        {o.buyerEmail}
                      </td>
                      <td className="py-3.5 px-5 text-xs capitalize text-zinc-700 dark:text-zinc-300">
                        {o.paymentStatus}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-900 dark:text-zinc-100">
                        {formatMoney(o.finalAmountNgn, currency, rates)}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-violet-700 dark:text-violet-400">
                        {formatMoney(o.platformFeeNgn, currency, rates)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : tab === 'withdrawals' ? (
        <div className="space-y-4">
          {withdrawals.length === 0 ? (
            <div className={`${cardCls} p-8 text-sm text-zinc-500 dark:text-zinc-400`}>
              No withdrawal requests submitted yet.
            </div>
          ) : (
            withdrawals.map((w) => (
              <div key={w.id} className={`${cardCls} p-5 space-y-4`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="font-display font-semibold text-zinc-950 dark:text-white">
                      {w.userName} · {w.source} payout
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 font-mono">
                      {w.bankName} ({w.bankCode}) · {w.accountNumber} · {w.accountName}
                    </div>
                  </div>
                  <div className="text-left sm:text-right">
                    <div className="font-mono text-lg font-semibold text-zinc-950 dark:text-white tabular-nums">
                      {formatNgn(w.amountNgn)}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 capitalize font-mono">
                      Fee {formatNgn(w.feeNgn || 0)} · Net{' '}
                      {formatNgn(w.netAmountNgn ?? w.amountNgn)} · {w.status}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    placeholder="Bank transfer reference"
                    value={transferRefs[w.id] ?? w.transferReference ?? ''}
                    onChange={(e) =>
                      setTransferRefs((prev) => ({ ...prev, [w.id]: e.target.value }))
                    }
                    className={`${inputCls} text-xs font-mono`}
                  />
                  <input
                    type="text"
                    placeholder="Admin note"
                    value={adminNotes[w.id] ?? w.adminNote ?? ''}
                    onChange={(e) =>
                      setAdminNotes((prev) => ({ ...prev, [w.id]: e.target.value }))
                    }
                    className={`${inputCls} text-xs`}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    disabled={busyId === w.id}
                    onClick={() => handleFlutterwavePayout(w)}
                    className="min-h-[38px] px-4 py-1.5 bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    {busyId === w.id ? 'Processing...' : 'Send via Flutterwave'}
                  </button>
                  <button
                    disabled={busyId === w.id}
                    onClick={() => handleWithdrawalAction(w, 'approved')}
                    className="min-h-[38px] px-4 py-1.5 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-medium rounded-xl cursor-pointer"
                  >
                    Approve
                  </button>
                  <button
                    disabled={busyId === w.id}
                    onClick={() => handleWithdrawalAction(w, 'paid')}
                    className="min-h-[38px] px-4 py-1.5 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-medium rounded-xl cursor-pointer"
                  >
                    Mark settled
                  </button>
                  <button
                    disabled={busyId === w.id}
                    onClick={() => handleWithdrawalAction(w, 'failed')}
                    className="min-h-[38px] px-4 py-1.5 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-medium rounded-xl cursor-pointer"
                  >
                    Mark failed
                  </button>
                  <button
                    disabled={busyId === w.id}
                    onClick={() => handleWithdrawalAction(w, 'rejected')}
                    className="min-h-[38px] px-4 py-1.5 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-medium rounded-xl cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : tab === 'orders' ? (
        <div className={`${cardCls} overflow-x-auto`}>
          {orders.length === 0 ? (
            <div className="p-8 text-sm text-zinc-500 dark:text-zinc-400">No orders yet.</div>
          ) : (
            <table className="w-full text-left text-sm min-w-[740px]">
              <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                <tr>
                  <th className="py-3 px-5 font-medium">Reference</th>
                  <th className="py-3 px-5 font-medium">Product</th>
                  <th className="py-3 px-5 font-medium">Buyer</th>
                  <th className="py-3 px-5 font-medium">Status</th>
                  <th className="py-3 px-5 font-medium text-right">Amount</th>
                  <th className="py-3 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="py-3.5 px-5 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                      {o.txRef}
                    </td>
                    <td className="py-3.5 px-5 font-medium text-zinc-900 dark:text-zinc-100">
                      {o.productTitle}
                    </td>
                    <td className="py-3.5 px-5 text-xs text-zinc-500 dark:text-zinc-400">
                      {o.buyerEmail}
                    </td>
                    <td className="py-3.5 px-5 text-xs capitalize text-zinc-700 dark:text-zinc-300">
                      {o.paymentStatus}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-900 dark:text-zinc-100">
                      {formatMoney(o.finalAmountNgn, currency, rates)}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      {o.paymentStatus === 'paid' && o.finalAmountNgn > 0 ? (
                        <button
                          disabled={busyId === o.id}
                          onClick={() => handleRefundOrder(o)}
                          className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                        >
                          {busyId === o.id ? 'Refunding...' : 'Refund'}
                        </button>
                      ) : (
                        <span className="text-xs text-zinc-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : tab === 'products' ? (
        <div className={`${cardCls} overflow-x-auto`}>
          {products.length === 0 ? (
            <div className="p-8 text-sm text-zinc-500 dark:text-zinc-400">
              No products uploaded yet.
            </div>
          ) : (
            <table className="w-full text-left text-sm min-w-[680px]">
              <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                <tr>
                  <th className="py-3 px-5 font-medium">Title</th>
                  <th className="py-3 px-5 font-medium">Store</th>
                  <th className="py-3 px-5 font-medium">Type</th>
                  <th className="py-3 px-5 font-medium text-right">Price</th>
                  <th className="py-3 px-5 font-medium">Status</th>
                  <th className="py-3 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3.5 px-5 font-medium text-zinc-900 dark:text-zinc-100">
                      {p.title}
                    </td>
                    <td className="py-3.5 px-5 text-xs text-zinc-500 dark:text-zinc-400">
                      {p.storeName}
                    </td>
                    <td className="py-3.5 px-5 text-xs text-zinc-500 dark:text-zinc-400">
                      {PRODUCT_TYPE_LABELS[p.type]}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-900 dark:text-zinc-100">
                      {p.priceNgn === 0 ? 'Free' : formatMoney(p.priceNgn, currency, rates)}
                    </td>
                    <td className="py-3.5 px-5 text-xs capitalize text-zinc-700 dark:text-zinc-300">
                      {p.status}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        onClick={() => handleModerateProduct(p)}
                        className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                      >
                        {p.status === 'published' ? 'Archive' : 'Publish'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : tab === 'affiliates' ? (
        <div className={`${cardCls} overflow-x-auto`}>
          {affiliates.length === 0 ? (
            <div className="p-8 text-sm text-zinc-500 dark:text-zinc-400">
              No affiliate links created yet.
            </div>
          ) : (
            <table className="w-full text-left text-sm min-w-[660px]">
              <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                <tr>
                  <th className="py-3 px-5 font-medium">Affiliate</th>
                  <th className="py-3 px-5 font-medium">Product</th>
                  <th className="py-3 px-5 font-medium text-right">Clicks / Sales</th>
                  <th className="py-3 px-5 font-medium text-right">Earned</th>
                  <th className="py-3 px-5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {affiliates.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3.5 px-5 font-medium text-zinc-900 dark:text-zinc-100">
                      {a.affiliateName}
                      <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                        {a.referralCode}
                      </div>
                    </td>
                    <td className="py-3.5 px-5 text-zinc-700 dark:text-zinc-300">
                      {a.productTitle}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                      {a.clicksCount} / {a.salesCount}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-violet-700 dark:text-violet-400">
                      {formatMoney(a.totalEarnedNgn, currency, rates)}
                    </td>
                    <td className="py-3.5 px-5 text-xs capitalize text-zinc-600 dark:text-zinc-400">
                      {a.approvalStatus || 'approved'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : tab === 'tickets' ? (
        <div className="space-y-4">
          {tickets.length === 0 ? (
            <div className={`${cardCls} p-8 text-sm text-zinc-500 dark:text-zinc-400`}>
              No support tickets submitted.
            </div>
          ) : (
            tickets.map((t) => (
              <div key={t.id} className={`${cardCls} p-5 space-y-3`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-zinc-950 dark:text-white">{t.subject}</div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">{t.userEmail}</div>
                  </div>
                  <span className="text-xs font-medium capitalize text-zinc-600 dark:text-zinc-400">
                    {t.status}
                  </span>
                </div>
                <p className="text-sm text-zinc-700 dark:text-zinc-300 whitespace-pre-line">
                  {t.message}
                </p>
                {t.adminReply ? (
                  <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300">
                    Reply: {t.adminReply}
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      value={ticketReplies[t.id] || ''}
                      onChange={(e) =>
                        setTicketReplies((prev) => ({ ...prev, [t.id]: e.target.value }))
                      }
                      placeholder="Write admin response..."
                      className={inputCls}
                    />
                    <button
                      disabled={busyId === t.id}
                      onClick={() => handleResolveTicket(t)}
                      className="min-h-[42px] px-5 py-2 bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold rounded-xl cursor-pointer shrink-0"
                    >
                      Resolve
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <form onSubmit={handleSaveSettings} className={`${cardCls} p-6 max-w-xl space-y-5`}>
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Platform commission fee (%)
            </label>
            <input
              type="number"
              min={0}
              max={30}
              step={0.5}
              value={feePct}
              onChange={(e) => setFeePct(Number(e.target.value))}
              className={`${inputCls} font-mono`}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Minimum withdrawal (NGN)
              </label>
              <input
                type="number"
                min={500}
                max={1000000}
                step={500}
                value={minWithdraw}
                onChange={(e) => setMinWithdraw(Number(e.target.value))}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Withdrawal fee (NGN)
              </label>
              <input
                type="number"
                min={0}
                max={50000}
                step={10}
                value={withdrawalFeeNgn}
                onChange={(e) => setWithdrawalFeeNgn(Number(e.target.value))}
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Payout schedule note
            </label>
            <textarea
              rows={2}
              value={payoutScheduleNote}
              onChange={(e) => setPayoutScheduleNote(e.target.value)}
              className={inputCls}
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={allowNewCreators}
              onChange={(e) => setAllowNewCreators(e.target.checked)}
              className="w-4 h-4 accent-violet-700"
            />
            Allow new creators to register storefronts
          </label>
          <button
            type="submit"
            className="min-h-[44px] px-6 py-2.5 bg-violet-700 hover:bg-violet-800 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
          >
            Save settings
          </button>
        </form>
      )}
    </div>
  );
}
