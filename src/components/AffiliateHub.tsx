import { useEffect, useState } from 'react';
import { Check, Copy, Link2 } from 'lucide-react';
import {
  formatMoney,
  formatNgn,
  PRODUCT_TYPE_LABELS,
  type AffiliateLink,
  type Order,
  type Product,
  type SupportedCurrency,
  type UserProfile,
} from '../lib/types';
import {
  createAffiliateLink,
  fetchAffiliateOrders,
  fetchCreatorAffiliates,
  fetchMyAffiliateLinks,
  updateAffiliateApproval,
} from '../lib/data';

interface AffiliateHubProps {
  user: UserProfile;
  products: Product[];
  currency: SupportedCurrency;
  rates: Record<string, number>;
  embedded?: boolean;
  onGoToWithdrawals: () => void;
}

export function AffiliateHub({
  user,
  products,
  currency,
  rates,
  embedded = false,
  onGoToWithdrawals,
}: AffiliateHubProps) {
  const [subTab, setSubTab] = useState<'my_links' | 'marketplace' | 'approvals'>('my_links');
  const [links, setLinks] = useState<AffiliateLink[]>([]);
  const [creatorLinks, setCreatorLinks] = useState<AffiliateLink[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  async function load() {
    setLoading(true);
    try {
      const [l, o, cl] = await Promise.all([
        fetchMyAffiliateLinks(user.uid),
        fetchAffiliateOrders(user.uid),
        fetchCreatorAffiliates(user.uid),
      ]);
      setLinks(l);
      setOrders(o.filter((x) => x.paymentStatus === 'paid'));
      setCreatorLinks(cl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load affiliate metrics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [user.uid]);

  const affiliateProducts = products.filter(
    (p) => p.affiliateEnabled && p.priceNgn > 0 && p.ownerId !== user.uid
  );

  const totalEarned = orders.reduce((acc, o) => acc + (o.affiliateCommissionNgn || 0), 0);
  const totalClicks = links.reduce((acc, l) => acc + (l.clicksCount || 0), 0);
  const totalSales = orders.length;
  const conversionPct = totalClicks > 0 ? Math.round((totalSales / totalClicks) * 100) : 0;

  async function handleGenerateLink(product: Product) {
    setBusyId(product.id);
    setErrorMsg('');
    try {
      const created = await createAffiliateLink(user, product);
      const url = `${window.location.origin}/?product=${encodeURIComponent(
        product.id
      )}&ref=${encodeURIComponent(created.referralCode)}`;
      await navigator.clipboard.writeText(url);
      setCopiedId(product.id);
      setTimeout(() => setCopiedId(''), 2500);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create affiliate link.');
    } finally {
      setBusyId('');
    }
  }

  async function handleCopyExisting(link: AffiliateLink) {
    const url = `${window.location.origin}/?product=${encodeURIComponent(
      link.productId
    )}&ref=${encodeURIComponent(link.referralCode)}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(link.id);
    setTimeout(() => setCopiedId(''), 2500);
  }

  async function handleApprovalChange(
    linkId: string,
    next: 'approved' | 'pending' | 'paused'
  ) {
    setBusyId(linkId);
    setErrorMsg('');
    try {
      await updateAffiliateApproval(linkId, next);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update affiliate status.');
    } finally {
      setBusyId('');
    }
  }

  const cardCls =
    'bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 rounded-2xl';

  return (
    <div
      className={
        embedded
          ? 'space-y-6'
          : 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-24 space-y-8'
      }
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight">
            Affiliate network
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Referral code:{' '}
            <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
              {user.affiliateCode}
            </span>
          </p>
        </div>
        <button
          onClick={onGoToWithdrawals}
          className="min-h-[42px] px-4 py-2 bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium rounded-xl transition-colors cursor-pointer self-start sm:self-auto"
        >
          Withdraw commissions
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`${cardCls} p-5`}>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Commissions earned</div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold text-violet-700 dark:text-violet-400 tabular-nums">
            {formatMoney(totalEarned, currency, rates)}
          </div>
          {currency !== 'NGN' && (
            <div className="mt-1 font-mono text-[11px] text-zinc-400 tabular-nums">
              {formatNgn(totalEarned)}
            </div>
          )}
        </div>
        <div className={`${cardCls} p-5`}>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Referred sales</div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold text-zinc-950 dark:text-white tabular-nums">
            {totalSales}
          </div>
        </div>
        <div className={`${cardCls} p-5`}>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Tracked clicks</div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold text-zinc-950 dark:text-white tabular-nums">
            {totalClicks}
          </div>
        </div>
        <div className={`${cardCls} p-5`}>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Conversion rate</div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold text-zinc-950 dark:text-white tabular-nums">
            {conversionPct}%
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-zinc-200 dark:border-zinc-800 pb-3">
        {(
          [
            ['my_links', `My Links & Earnings (${links.length})`],
            ['marketplace', `Affiliate Marketplace (${affiliateProducts.length})`],
            ['approvals', `Creator Approvals (${creatorLinks.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setSubTab(id)}
            className={`min-h-[38px] px-4 py-1.5 text-xs sm:text-sm font-medium rounded-xl whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              subTab === id
                ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'my_links' && (
        <div className="space-y-6">
          {loading ? (
            <div className={`${cardCls} h-28 animate-pulse`} />
          ) : links.length === 0 ? (
            <div className={`${cardCls} p-8 text-center text-sm text-zinc-500 dark:text-zinc-400`}>
              Generate your first referral link from the Affiliate Marketplace tab.
            </div>
          ) : (
            <div className={`${cardCls} overflow-x-auto`}>
              <table className="w-full text-left text-sm min-w-[640px]">
                <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                  <tr>
                    <th className="py-3 px-5 font-medium">Product</th>
                    <th className="py-3 px-5 font-medium">Status</th>
                    <th className="py-3 px-5 font-medium text-right">Rate</th>
                    <th className="py-3 px-5 font-medium text-right">Clicks</th>
                    <th className="py-3 px-5 font-medium text-right">Sales</th>
                    <th className="py-3 px-5 font-medium text-right">Earned</th>
                    <th className="py-3 px-5 font-medium text-right">Link</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {links.map((link) => (
                    <tr key={link.id}>
                      <td className="py-3.5 px-5 font-medium text-zinc-900 dark:text-zinc-100">
                        {link.productTitle}
                      </td>
                      <td className="py-3.5 px-5 text-xs capitalize text-zinc-600 dark:text-zinc-400">
                        {link.approvalStatus || 'approved'}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300">
                        {link.commissionPct}%
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300">
                        {link.clicksCount}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300">
                        {link.salesCount}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono text-xs font-semibold tabular-nums text-violet-700 dark:text-violet-400">
                        {formatMoney(link.totalEarnedNgn, currency, rates)}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          onClick={() => handleCopyExisting(link)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-violet-700 dark:hover:text-violet-400 cursor-pointer"
                        >
                          {copiedId === link.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-violet-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {orders.length > 0 && (
            <div className={`${cardCls} overflow-x-auto`}>
              <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 text-sm font-semibold text-zinc-950 dark:text-white">
                Commission history
              </div>
              <table className="w-full text-left text-sm min-w-[540px]">
                <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                  <tr>
                    <th className="py-3 px-5 font-medium">Reference</th>
                    <th className="py-3 px-5 font-medium">Product</th>
                    <th className="py-3 px-5 font-medium text-right">Sale</th>
                    <th className="py-3 px-5 font-medium text-right">Commission</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-3 px-5 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                        {o.txRef}
                      </td>
                      <td className="py-3 px-5 text-zinc-900 dark:text-zinc-100">{o.productTitle}</td>
                      <td className="py-3 px-5 text-right font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                        {formatMoney(o.finalAmountNgn, currency, rates)}
                      </td>
                      <td className="py-3 px-5 text-right font-mono text-xs font-semibold tabular-nums text-violet-700 dark:text-violet-400">
                        {formatMoney(o.affiliateCommissionNgn, currency, rates)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'marketplace' && (
        <div>
          {affiliateProducts.length === 0 ? (
            <div className={`${cardCls} p-8 text-center text-sm text-zinc-500 dark:text-zinc-400`}>
              No paid products with affiliate commissions are listed yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {affiliateProducts.map((p) => {
                const estEarn = Math.round((p.priceNgn * p.affiliateCommissionPct) / 100);
                return (
                  <div key={p.id} className={`${cardCls} p-5 flex flex-col justify-between gap-4`}>
                    <div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">
                        {PRODUCT_TYPE_LABELS[p.type]} · {p.storeName}
                      </div>
                      <h3 className="mt-1.5 font-display text-base font-semibold text-zinc-950 dark:text-white">
                        {p.title}
                      </h3>
                      <div className="mt-2 text-xs text-zinc-600 dark:text-zinc-400 font-mono tabular-nums">
                        {formatMoney(p.priceNgn, currency, rates)} · {p.affiliateCommissionPct}% (
                        {formatMoney(estEarn, currency, rates)}/sale)
                      </div>
                    </div>
                    <button
                      onClick={() => handleGenerateLink(p)}
                      disabled={busyId === p.id}
                      className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                    >
                      {copiedId === p.id ? (
                        <>
                          <Check className="w-4 h-4" />
                          Referral link copied
                        </>
                      ) : (
                        <>
                          <Link2 className="w-4 h-4" />
                          {busyId === p.id ? 'Creating...' : 'Get affiliate link'}
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'approvals' && (
        <div className={`${cardCls} overflow-x-auto`}>
          {creatorLinks.length === 0 ? (
            <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
              No affiliates are promoting your products yet. Enable affiliates on any paid product
              in your dashboard.
            </div>
          ) : (
            <table className="w-full text-left text-sm min-w-[660px]">
              <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                <tr>
                  <th className="py-3 px-5 font-medium">Promoter</th>
                  <th className="py-3 px-5 font-medium">Product</th>
                  <th className="py-3 px-5 font-medium text-right">Clicks / Sales</th>
                  <th className="py-3 px-5 font-medium text-right">Earned</th>
                  <th className="py-3 px-5 font-medium">Status</th>
                  <th className="py-3 px-5 font-medium text-right">Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {creatorLinks.map((cl) => (
                  <tr key={cl.id}>
                    <td className="py-3.5 px-5 font-medium text-zinc-900 dark:text-zinc-100">
                      {cl.affiliateName}
                      <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                        {cl.referralCode}
                      </div>
                    </td>
                    <td className="py-3.5 px-5 text-zinc-700 dark:text-zinc-300">
                      {cl.productTitle}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                      {cl.clicksCount} / {cl.salesCount}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-violet-700 dark:text-violet-400">
                      {formatMoney(cl.totalEarnedNgn, currency, rates)}
                    </td>
                    <td className="py-3.5 px-5 text-xs capitalize text-zinc-700 dark:text-zinc-300">
                      {cl.approvalStatus || 'approved'}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <select
                        disabled={busyId === cl.id}
                        value={cl.approvalStatus || 'approved'}
                        onChange={(e) =>
                          handleApprovalChange(
                            cl.id,
                            e.target.value as 'approved' | 'pending' | 'paused'
                          )
                        }
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer"
                      >
                        <option value="approved">Approved</option>
                        <option value="pending">Pending</option>
                        <option value="paused">Paused</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
