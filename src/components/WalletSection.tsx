import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Download,
  Plus,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  downloadCsv,
  formatMoney,
  formatNgn,
  type BankAccount,
  type Order,
  type PlatformSettings,
  type SupportedCurrency,
  type UserProfile,
  type Withdrawal,
  type WithdrawalStatus,
} from '../lib/types';
import {
  createWithdrawalRequest,
  pushNotification,
  removeBankAccount,
  saveBankAccount,
} from '../lib/data';
import {
  fetchNigerianBanks,
  resolveBankAccount,
  type PaymentGatewayStatus,
} from '../lib/api';

export type WalletTab =
  | 'wallet'
  | 'withdraw'
  | 'banks'
  | 'transactions'
  | 'payouts'
  | 'reports';

interface WalletSectionProps {
  activeTab: WalletTab;
  onNavigateTab: (tab: WalletTab) => void;
  user: UserProfile;
  sellerOrders: Order[];
  affiliateOrders: Order[];
  withdrawals: Withdrawal[];
  bankAccounts: BankAccount[];
  platformSettings: PlatformSettings;
  paymentStatus: PaymentGatewayStatus;
  currency: SupportedCurrency;
  rates: Record<string, number>;
  onRefresh: () => Promise<void>;
}

const STATUS_FILTERS: ('all' | WithdrawalStatus)[] = [
  'all',
  'pending',
  'processing',
  'approved',
  'paid',
  'successful',
  'failed',
  'rejected',
];

export function WalletSection({
  activeTab,
  onNavigateTab,
  user,
  sellerOrders,
  affiliateOrders,
  withdrawals,
  bankAccounts,
  platformSettings,
  paymentStatus,
  currency,
  rates,
  onRefresh,
}: WalletSectionProps) {
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [txSearch, setTxSearch] = useState('');
  const [txStatusFilter, setTxStatusFilter] = useState('all');
  const [payoutFilter, setPayoutFilter] = useState<'all' | WithdrawalStatus>('all');
  const [selectedWithdrawal, setSelectedWithdrawal] = useState<Withdrawal | null>(null);

  // Withdraw flow state
  const [wSource, setWSource] = useState<'seller' | 'affiliate'>('seller');
  const [wAmount, setWAmount] = useState('');
  const [selectedBankId, setSelectedBankId] = useState('');
  const [reviewStep, setReviewStep] = useState(false);
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false);

  // Bank Account form state
  const [banks, setBanks] = useState<{ id: number; code: string; name: string }[]>([]);
  const [editingBankId, setEditingBankId] = useState<string | null>(null);
  const [bCode, setBCode] = useState('');
  const [bName, setBName] = useState('');
  const [bNumber, setBNumber] = useState('');
  const [bAccountName, setBAccountName] = useState('');
  const [bLabel, setBLabel] = useState('');
  const [bDefault, setBDefault] = useState(true);
  const [bVerified, setBVerified] = useState(false);
  const [resolving, setResolving] = useState(false);

  useEffect(() => {
    const def = bankAccounts.find((b) => b.isDefault) || bankAccounts[0];
    if (def && !selectedBankId) setSelectedBankId(def.id);
  }, [bankAccounts, selectedBankId]);

  useEffect(() => {
    if (
      (activeTab === 'banks' || activeTab === 'withdraw') &&
      paymentStatus.flutterwaveConfigured &&
      banks.length === 0
    ) {
      fetchNigerianBanks().then(setBanks).catch(() => {});
    }
  }, [activeTab, paymentStatus.flutterwaveConfigured, banks.length]);

  // Real financial ledger calculations (never editable directly by user)
  const paidSellerOrders = useMemo(
    () => sellerOrders.filter((o) => o.paymentStatus === 'paid'),
    [sellerOrders]
  );
  const pendingSellerOrders = useMemo(
    () => sellerOrders.filter((o) => o.paymentStatus === 'pending'),
    [sellerOrders]
  );
  const paidAffiliateOrders = useMemo(
    () => affiliateOrders.filter((o) => o.paymentStatus === 'paid'),
    [affiliateOrders]
  );

  const lifetimeGrossNgn = paidSellerOrders.reduce((s, o) => s + o.finalAmountNgn, 0);
  const totalSellerNetNgn = paidSellerOrders.reduce((s, o) => s + o.sellerNetNgn, 0);
  const totalAffiliateNetNgn = paidAffiliateOrders.reduce(
    (s, o) => s + o.affiliateCommissionNgn,
    0
  );
  const totalEarningsNgn = totalSellerNetNgn + totalAffiliateNetNgn;
  const pendingBalanceNgn = pendingSellerOrders.reduce((s, o) => s + o.sellerNetNgn, 0);

  const withdrawnCompletedNgn = withdrawals
    .filter((w) => w.status === 'paid' || w.status === 'successful')
    .reduce((s, w) => s + w.amountNgn, 0);
  const sellerReservedNgn = withdrawals
    .filter((w) => w.source === 'seller' && w.status !== 'rejected' && w.status !== 'failed')
    .reduce((s, w) => s + w.amountNgn, 0);
  const affReservedNgn = withdrawals
    .filter((w) => w.source === 'affiliate' && w.status !== 'rejected' && w.status !== 'failed')
    .reduce((s, w) => s + w.amountNgn, 0);

  const availSellerNgn = Math.max(0, totalSellerNetNgn - sellerReservedNgn);
  const availAffiliateNgn = Math.max(0, totalAffiliateNetNgn - affReservedNgn);
  const totalAvailableNgn = availSellerNgn + availAffiliateNgn;

  const withdrawalFeeNgn = platformSettings.withdrawalFeeNgn ?? 50;
  const parsedAmount = Math.round(Number(wAmount) || 0);
  const netPayoutNgn = Math.max(0, parsedAmount - withdrawalFeeNgn);

  // Unified transaction ledger
  const ledgerRows = useMemo(() => {
    const rows: {
      id: string;
      ref: string;
      date: string;
      ts: number;
      kind: string;
      description: string;
      status: string;
      amountNgn: number;
      direction: 'in' | 'out';
    }[] = [];

    for (const o of sellerOrders) {
      rows.push({
        id: `ord_${o.id}`,
        ref: o.txRef,
        date: o.createdAt?.seconds
          ? new Date(o.createdAt.seconds * 1000).toLocaleDateString('en-NG')
          : 'Recent',
        ts: o.createdAt?.seconds || 0,
        kind: o.paymentStatus === 'refunded' ? 'Refund' : 'Product Sale',
        description: `${o.productTitle} (${o.buyerEmail})`,
        status: o.paymentStatus,
        amountNgn: o.sellerNetNgn || o.finalAmountNgn,
        direction: o.paymentStatus === 'refunded' ? 'out' : 'in',
      });
    }
    for (const o of affiliateOrders) {
      rows.push({
        id: `aff_${o.id}`,
        ref: o.txRef,
        date: o.createdAt?.seconds
          ? new Date(o.createdAt.seconds * 1000).toLocaleDateString('en-NG')
          : 'Recent',
        ts: o.createdAt?.seconds || 0,
        kind: 'Affiliate Commission',
        description: o.productTitle,
        status: o.paymentStatus,
        amountNgn: o.affiliateCommissionNgn,
        direction: 'in',
      });
    }
    for (const w of withdrawals) {
      rows.push({
        id: `wd_${w.id}`,
        ref: w.transferReference || w.id,
        date: w.createdAt?.seconds
          ? new Date(w.createdAt.seconds * 1000).toLocaleDateString('en-NG')
          : 'Recent',
        ts: w.createdAt?.seconds || 0,
        kind: `Withdrawal (${w.source})`,
        description: `${w.bankName} · ${w.accountNumber}`,
        status: w.status,
        amountNgn: w.amountNgn,
        direction: 'out',
      });
    }
    return rows.sort((a, b) => b.ts - a.ts);
  }, [sellerOrders, affiliateOrders, withdrawals]);

  const filteredLedger = ledgerRows.filter((r) => {
    if (txStatusFilter !== 'all' && r.status !== txStatusFilter) return false;
    const q = txSearch.trim().toLowerCase();
    if (q) {
      return (
        r.ref.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.kind.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredWithdrawals = withdrawals.filter(
    (w) => payoutFilter === 'all' || w.status === payoutFilter
  );

  const reportChartData = useMemo(() => {
    const gross = paidSellerOrders.reduce((s, o) => s + o.finalAmountNgn, 0);
    const fees = paidSellerOrders.reduce((s, o) => s + o.platformFeeNgn, 0);
    const aff = paidSellerOrders.reduce((s, o) => s + o.affiliateCommissionNgn, 0);
    const net = paidSellerOrders.reduce((s, o) => s + o.sellerNetNgn, 0);
    return [
      { label: 'Gross Sales', value: gross },
      { label: 'Net Earnings', value: net },
      { label: 'Platform Fees', value: fees },
      { label: 'Affiliate Paid', value: aff },
      { label: 'Withdrawn', value: withdrawnCompletedNgn },
    ];
  }, [paidSellerOrders, withdrawnCompletedNgn]);

  async function handleResolveAccount() {
    setErrorMsg('');
    if (!bCode || !/^\d{10}$/.test(bNumber)) {
      setErrorMsg('Select a Nigerian bank and enter a valid 10-digit NUBAN account number.');
      return;
    }
    setResolving(true);
    try {
      const res = await resolveBankAccount(bNumber, bCode);
      setBAccountName(res.accountName);
      setBVerified(true);
      setSuccessMsg(`Verified account: ${res.accountName}`);
    } catch (err) {
      setBVerified(false);
      setErrorMsg(err instanceof Error ? err.message : 'Bank verification failed.');
    } finally {
      setResolving(false);
    }
  }

  async function handleSaveBank(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!bCode || !bName || !/^\d{10}$/.test(bNumber) || bAccountName.trim().length < 2) {
      setErrorMsg('Complete bank name, bank code, 10-digit account number, and account name.');
      return;
    }
    try {
      await saveBankAccount(editingBankId, {
        userId: user.uid,
        bankCode: bCode,
        bankName: bName,
        accountNumber: bNumber,
        accountName: bAccountName,
        label: bLabel,
        isDefault: bDefault || bankAccounts.length === 0,
        isVerified: bVerified,
      });
      setEditingBankId(null);
      setBCode('');
      setBName('');
      setBNumber('');
      setBAccountName('');
      setBLabel('');
      setBVerified(false);
      setSuccessMsg('Bank account saved securely.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save bank account.');
    }
  }

  async function handleConfirmWithdrawal() {
    setErrorMsg('');
    setSuccessMsg('');
    const maxAvail = wSource === 'seller' ? availSellerNgn : availAffiliateNgn;
    const targetBank = bankAccounts.find((b) => b.id === selectedBankId);
    if (!targetBank) {
      setErrorMsg('Select or add a payout bank account first.');
      return;
    }
    if (parsedAmount < platformSettings.minWithdrawalNgn) {
      setErrorMsg(`Minimum withdrawal is ${formatNgn(platformSettings.minWithdrawalNgn)}.`);
      return;
    }
    if (parsedAmount > maxAvail) {
      setErrorMsg(`Requested amount exceeds available ${wSource} balance (${formatNgn(maxAvail)}).`);
      return;
    }
    setSubmittingWithdraw(true);
    try {
      const wd = await createWithdrawalRequest({
        userId: user.uid,
        userName: user.displayName,
        source: wSource,
        amountNgn: parsedAmount,
        feeNgn: withdrawalFeeNgn,
        bankAccountId: targetBank.id,
        bankCode: targetBank.bankCode,
        bankName: targetBank.bankName,
        accountNumber: targetBank.accountNumber,
        accountName: targetBank.accountName,
      });
      await pushNotification({
        userId: user.uid,
        title: 'Withdrawal request submitted',
        body: `${formatNgn(parsedAmount)} queued for payout to ${targetBank.bankName} (${targetBank.accountNumber}). Ref: ${wd.id}.`,
        category: 'payout',
      });
      setWAmount('');
      setReviewStep(false);
      setSuccessMsg(`Withdrawal request ${wd.id} submitted and awaiting payout processing.`);
      await onRefresh();
      onNavigateTab('payouts');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not submit withdrawal.');
    } finally {
      setSubmittingWithdraw(false);
    }
  }

  function handleExportCsv() {
    downloadCsv(
      `kavora-financial-statement-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Reference', 'Date', 'Type', 'Description', 'Status', 'Direction', 'Amount (NGN)'],
      filteredLedger.map((r) => [
        r.ref,
        r.date,
        r.kind,
        r.description,
        r.status,
        r.direction,
        r.amountNgn,
      ])
    );
  }

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-sm text-red-800 dark:text-red-200">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 text-sm text-violet-900 dark:text-violet-200">
          {successMsg}
        </div>
      )}

      {/* Sub-navigation bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-zinc-200 dark:border-zinc-800 pb-3">
        {(
          [
            ['wallet', 'Wallet'],
            ['withdraw', 'Withdraw Money'],
            ['banks', 'Bank Accounts'],
            ['transactions', 'Transactions'],
            ['payouts', 'Payout History'],
            ['reports', 'Financial Reports'],
          ] as [WalletTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => {
              onNavigateTab(id);
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === id
                ? 'bg-violet-700 text-white dark:bg-violet-600'
                : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ---------- WALLET OVERVIEW ---------- */}
      {activeTab === 'wallet' && (
        <div className="space-y-6">
          {/* Hero Luxury Obsidian + Violet Wallet Card */}
          <div className="rounded-2xl bg-gradient-to-br from-zinc-950 via-zinc-900 to-violet-950 text-white p-6 sm:p-8 border border-zinc-800">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div>
                <div className="text-xs text-zinc-400 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-violet-400" />
                  Available balance
                </div>
                <div className="mt-2 font-mono text-3xl sm:text-5xl font-semibold tracking-tight tabular-nums">
                  {formatMoney(totalAvailableNgn, currency, rates)}
                </div>
                {currency !== 'NGN' && (
                  <div className="mt-1 font-mono text-xs text-zinc-400 tabular-nums">
                    Settled wallet balance: {formatNgn(totalAvailableNgn)}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => onNavigateTab('withdraw')}
                  className="min-h-[48px] inline-flex items-center gap-2 px-6 py-3 bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  Withdraw money
                  <ArrowUpRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => onNavigateTab('banks')}
                  className="min-h-[48px] inline-flex items-center gap-2 px-5 py-3 bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
                >
                  <Building2 className="w-4 h-4" />
                  Bank accounts
                </button>
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-white/10 grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-zinc-400">Total earnings</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                  {formatMoney(totalEarningsNgn, currency, rates)}
                </div>
              </div>
              <div>
                <div className="text-xs text-zinc-400">Pending balance</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-amber-300">
                  {formatMoney(pendingBalanceNgn, currency, rates)}
                </div>
              </div>
              <div>
                <div className="text-xs text-zinc-400">Withdrawn amount</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                  {formatMoney(withdrawnCompletedNgn, currency, rates)}
                </div>
              </div>
              <div>
                <div className="text-xs text-zinc-400">Lifetime revenue</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-violet-300">
                  {formatMoney(lifetimeGrossNgn, currency, rates)}
                </div>
              </div>
            </div>
          </div>

          {/* Payout split metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex items-center justify-between">
              <div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Seller store balance</div>
                <div className="mt-1 font-mono text-xl font-semibold text-zinc-950 dark:text-white tabular-nums">
                  {formatNgn(availSellerNgn)}
                </div>
              </div>
              <button
                onClick={() => {
                  setWSource('seller');
                  onNavigateTab('withdraw');
                }}
                className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                Withdraw
              </button>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex items-center justify-between">
              <div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Affiliate balance</div>
                <div className="mt-1 font-mono text-xl font-semibold text-zinc-950 dark:text-white tabular-nums">
                  {formatNgn(availAffiliateNgn)}
                </div>
              </div>
              <button
                onClick={() => {
                  setWSource('affiliate');
                  onNavigateTab('withdraw');
                }}
                className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                Withdraw
              </button>
            </div>
          </div>

          {/* Recent Wallet Activity */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="font-display font-semibold text-zinc-950 dark:text-white">
                Recent wallet activity
              </h3>
              <button
                onClick={() => onNavigateTab('transactions')}
                className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                View ledger
              </button>
            </div>
            {ledgerRows.length === 0 ? (
              <div className="p-8 text-sm text-zinc-500 dark:text-zinc-400 text-center">
                No wallet ledger entries yet. Real balances update automatically from verified sales and payouts.
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {ledgerRows.slice(0, 8).map((row) => (
                  <div
                    key={row.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {row.kind}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {row.description} · {row.date} · {row.status}
                      </div>
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                        row.direction === 'in'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {row.direction === 'in' ? '+' : '-'}
                      {formatNgn(row.amountNgn)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------- WITHDRAW MONEY FLOW ---------- */}
      {activeTab === 'withdraw' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 space-y-5">
            <h2 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">
              Withdraw money
            </h2>
            {!reviewStep ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Balance source
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setWSource('seller')}
                      className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                        wSource === 'seller'
                          ? 'border-violet-600 bg-violet-50/70 dark:bg-violet-950/40'
                          : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">Seller wallet</div>
                      <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-zinc-950 dark:text-white">
                        {formatNgn(availSellerNgn)}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWSource('affiliate')}
                      className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                        wSource === 'affiliate'
                          ? 'border-violet-600 bg-violet-50/70 dark:bg-violet-950/40'
                          : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">Affiliate wallet</div>
                      <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-zinc-950 dark:text-white">
                        {formatNgn(availAffiliateNgn)}
                      </div>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Withdrawal amount (NGN)
                  </label>
                  <input
                    type="number"
                    min={platformSettings.minWithdrawalNgn}
                    value={wAmount}
                    onChange={(e) => setWAmount(e.target.value)}
                    placeholder={`Minimum ${platformSettings.minWithdrawalNgn}`}
                    className="w-full min-h-[48px] px-4 py-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl font-mono text-base text-zinc-950 dark:text-white"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Destination bank account
                    </label>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('banks')}
                      className="text-xs text-violet-700 dark:text-violet-400 hover:underline font-medium cursor-pointer"
                    >
                      + Add bank account
                    </button>
                  </div>
                  {bankAccounts.length === 0 ? (
                    <div className="p-4 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 text-xs text-zinc-500 dark:text-zinc-400">
                      No saved bank account yet. Add a Nigerian bank account to withdraw.
                    </div>
                  ) : (
                    <select
                      value={selectedBankId}
                      onChange={(e) => setSelectedBankId(e.target.value)}
                      className="w-full min-h-[46px] px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm"
                    >
                      {bankAccounts.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bankName} · {b.accountNumber} · {b.accountName}
                          {b.isDefault ? ' (Default)' : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    const max = wSource === 'seller' ? availSellerNgn : availAffiliateNgn;
                    if (!selectedBankId) {
                      setErrorMsg('Please select or add a bank account first.');
                      return;
                    }
                    if (parsedAmount < platformSettings.minWithdrawalNgn) {
                      setErrorMsg(
                        `Minimum withdrawal is ${formatNgn(platformSettings.minWithdrawalNgn)}.`
                      );
                      return;
                    }
                    if (parsedAmount > max) {
                      setErrorMsg(`Insufficient ${wSource} balance (${formatNgn(max)}).`);
                      return;
                    }
                    setReviewStep(true);
                  }}
                  className="w-full min-h-[48px] bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 text-white text-sm font-semibold rounded-xl cursor-pointer"
                >
                  Review withdrawal
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Source</span>
                    <span className="capitalize font-medium">{wSource} wallet</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Amount requested</span>
                    <span className="font-mono tabular-nums">{formatNgn(parsedAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Withdrawal fee</span>
                    <span className="font-mono tabular-nums">-{formatNgn(withdrawalFeeNgn)}</span>
                  </div>
                  <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex justify-between font-semibold text-zinc-950 dark:text-white">
                    <span>Net payout</span>
                    <span className="font-mono tabular-nums text-violet-700 dark:text-violet-400">
                      {formatNgn(netPayoutNgn)}
                    </span>
                  </div>
                </div>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setReviewStep(false)}
                    className="flex-1 min-h-[46px] bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-sm font-medium rounded-xl cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={submittingWithdraw}
                    onClick={handleConfirmWithdrawal}
                    className="flex-1 min-h-[46px] bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 text-white text-sm font-semibold rounded-xl cursor-pointer disabled:opacity-60"
                  >
                    {submittingWithdraw ? 'Submitting...' : 'Confirm withdrawal'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-4 h-fit">
            <h3 className="font-display font-semibold text-zinc-950 dark:text-white">
              Payout settings & policy
            </h3>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-zinc-500 dark:text-zinc-400">Minimum withdrawal</dt>
                <dd className="font-mono font-medium tabular-nums">
                  {formatNgn(platformSettings.minWithdrawalNgn)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500 dark:text-zinc-400">Processing fee</dt>
                <dd className="font-mono font-medium tabular-nums">
                  {formatNgn(withdrawalFeeNgn)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500 dark:text-zinc-400">Settlement currency</dt>
                <dd className="font-mono font-medium">NGN</dd>
              </div>
            </dl>
            <p className="pt-3 border-t border-zinc-100 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              {platformSettings.payoutScheduleNote ||
                'Requests remain Pending until verified and settled by the payment provider or platform administrator.'}
            </p>
          </div>
        </div>
      )}

      {/* ---------- BANK ACCOUNTS ---------- */}
      {activeTab === 'banks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveBank}
            className="lg:col-span-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-4 h-fit"
          >
            <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">
              {editingBankId ? 'Edit bank account' : 'Add Nigerian bank account'}
            </h2>
            {!paymentStatus.flutterwaveConfigured && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Set FLW_SECRET_KEY in Secrets to enable live Nigerian bank list and automatic account name verification.
                </span>
              </div>
            )}
            <input
              type="text"
              value={bLabel}
              onChange={(e) => setBLabel(e.target.value)}
              placeholder="Label (e.g. Primary Business)"
              className="w-full min-h-[42px] px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm"
            />
            {banks.length > 0 ? (
              <select
                value={bCode}
                onChange={(e) => {
                  const code = e.target.value;
                  setBCode(code);
                  setBName(banks.find((b) => b.code === code)?.name || '');
                  setBVerified(false);
                }}
                className="w-full min-h-[42px] px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm"
              >
                <option value="">Select Nigerian bank</option>
                {banks.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.name}
                  </option>
                ))}
              </select>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={bName}
                  onChange={(e) => setBName(e.target.value)}
                  placeholder="Bank name (e.g. GTBank)"
                  className="min-h-[42px] px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm"
                />
                <input
                  type="text"
                  value={bCode}
                  onChange={(e) => setBCode(e.target.value)}
                  placeholder="Code (e.g. 058)"
                  className="min-h-[42px] px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl font-mono text-sm"
                />
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={10}
                value={bNumber}
                onChange={(e) => {
                  setBNumber(e.target.value.replace(/\D/g, ''));
                  setBVerified(false);
                }}
                placeholder="10-digit NUBAN account number"
                className="flex-1 min-h-[42px] px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl font-mono text-sm"
              />
              {paymentStatus.flutterwaveConfigured && (
                <button
                  type="button"
                  onClick={handleResolveAccount}
                  disabled={resolving}
                  className="min-h-[42px] px-4 py-2 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-medium rounded-xl cursor-pointer whitespace-nowrap"
                >
                  {resolving ? 'Checking...' : 'Verify'}
                </button>
              )}
            </div>
            <input
              type="text"
              value={bAccountName}
              onChange={(e) => setBAccountName(e.target.value)}
              placeholder="Account holder name"
              className="w-full min-h-[42px] px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm"
            />
            <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={bDefault}
                onChange={(e) => setBDefault(e.target.checked)}
                className="w-4 h-4 accent-violet-700"
              />
              Set as default withdrawal account
            </label>
            <div className="flex gap-2">
              {editingBankId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingBankId(null);
                    setBCode('');
                    setBName('');
                    setBNumber('');
                    setBAccountName('');
                    setBLabel('');
                  }}
                  className="min-h-[44px] px-4 py-2 bg-zinc-100 dark:bg-zinc-800 text-xs font-medium rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 text-white text-sm font-semibold rounded-xl cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {editingBankId ? 'Update account' : 'Save bank account'}
              </button>
            </div>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {bankAccounts.length === 0 ? (
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
                No bank accounts saved yet.
              </div>
            ) : (
              bankAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
                      {acc.bankName}
                      {acc.isDefault && (
                        <span className="text-xs font-normal text-violet-700 dark:text-violet-400">
                          · Default
                        </span>
                      )}
                      {acc.isVerified && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-label="Verified" />
                      )}
                    </div>
                    <div className="mt-1 font-mono text-xs text-zinc-600 dark:text-zinc-400">
                      {acc.accountNumber} · {acc.accountName}
                      {acc.label ? ` · ${acc.label}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-medium">
                    {!acc.isDefault && (
                      <button
                        onClick={() =>
                          saveBankAccount(acc.id, {
                            userId: user.uid,
                            bankCode: acc.bankCode,
                            bankName: acc.bankName,
                            accountNumber: acc.accountNumber,
                            accountName: acc.accountName,
                            label: acc.label,
                            isDefault: true,
                            isVerified: acc.isVerified,
                          }).then(onRefresh)
                        }
                        className="text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                      >
                        Make default
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setEditingBankId(acc.id);
                        setBCode(acc.bankCode);
                        setBName(acc.bankName);
                        setBNumber(acc.accountNumber);
                        setBAccountName(acc.accountName);
                        setBLabel(acc.label || '');
                        setBDefault(acc.isDefault);
                        setBVerified(acc.isVerified);
                      }}
                      className="text-zinc-700 dark:text-zinc-300 hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => removeBankAccount(acc.id).then(onRefresh)}
                      className="text-red-600 hover:text-red-700 cursor-pointer"
                      aria-label="Remove bank account"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ---------- TRANSACTIONS LEDGER ---------- */}
      {activeTab === 'transactions' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                placeholder="Search reference or description"
                className="w-full min-h-[42px] pl-9 pr-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={txStatusFilter}
                onChange={(e) => setTxStatusFilter(e.target.value)}
                className="min-h-[42px] px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs"
              >
                <option value="all">All statuses</option>
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
                <option value="failed">Failed</option>
                <option value="refunded">Refunded</option>
                <option value="processing">Processing</option>
                <option value="rejected">Rejected</option>
              </select>
              <button
                onClick={handleExportCsv}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-medium rounded-xl cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-x-auto">
            {filteredLedger.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                No transactions found.
              </div>
            ) : (
              <table className="w-full text-left text-sm min-w-[680px]">
                <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 bg-zinc-50 dark:bg-zinc-950">
                  <tr>
                    <th className="py-3 px-4 font-medium">Reference</th>
                    <th className="py-3 px-4 font-medium">Date</th>
                    <th className="py-3 px-4 font-medium">Type</th>
                    <th className="py-3 px-4 font-medium">Details</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {filteredLedger.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 px-4 font-mono text-xs text-zinc-500">{r.ref}</td>
                      <td className="py-3 px-4 text-xs text-zinc-500">{r.date}</td>
                      <td className="py-3 px-4 text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        {r.kind}
                      </td>
                      <td className="py-3 px-4 text-xs text-zinc-600 dark:text-zinc-400 max-w-[220px] truncate">
                        {r.description}
                      </td>
                      <td className="py-3 px-4 text-xs capitalize">{r.status}</td>
                      <td
                        className={`py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums ${
                          r.direction === 'in'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-zinc-800 dark:text-zinc-200'
                        }`}
                      >
                        {r.direction === 'in' ? '+' : '-'}
                        {formatMoney(r.amountNgn, currency, rates)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ---------- PAYOUT HISTORY ---------- */}
      {activeTab === 'payouts' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {STATUS_FILTERS.map((s) => (
              <button
                key={s}
                onClick={() => setPayoutFilter(s)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium capitalize rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                  payoutFilter === s
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                    : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-x-auto">
            {filteredWithdrawals.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                No payouts match this status.
              </div>
            ) : (
              <table className="w-full text-left text-sm min-w-[680px]">
                <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 bg-zinc-50 dark:bg-zinc-950">
                  <tr>
                    <th className="py-3 px-4 font-medium">Reference</th>
                    <th className="py-3 px-4 font-medium">Bank Destination</th>
                    <th className="py-3 px-4 font-medium">Source</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Amount</th>
                    <th className="py-3 px-4 font-medium text-right">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {filteredWithdrawals.map((w) => (
                    <tr
                      key={w.id}
                      onClick={() => setSelectedWithdrawal(w)}
                      className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-zinc-500">
                        {w.transferReference || w.id}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {w.bankName} · {w.accountNumber}
                      </td>
                      <td className="py-3 px-4 text-xs capitalize">{w.source}</td>
                      <td className="py-3 px-4 text-xs capitalize font-medium">{w.status}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {formatNgn(w.amountNgn)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-violet-700 dark:text-violet-400">
                        {formatNgn(w.netAmountNgn ?? w.amountNgn)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {selectedWithdrawal && (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 text-xs space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="font-display text-sm font-semibold text-zinc-950 dark:text-white">
                  Withdrawal detail · {selectedWithdrawal.id}
                </span>
                <button
                  onClick={() => setSelectedWithdrawal(null)}
                  className="text-zinc-500 hover:underline cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div>Account: {selectedWithdrawal.accountName} ({selectedWithdrawal.bankName} · {selectedWithdrawal.accountNumber})</div>
              <div>Status: <span className="capitalize font-medium">{selectedWithdrawal.status}</span></div>
              {selectedWithdrawal.transferReference && (
                <div>Transfer Ref: <span className="font-mono">{selectedWithdrawal.transferReference}</span></div>
              )}
              {selectedWithdrawal.adminNote && <div>Note: {selectedWithdrawal.adminNote}</div>}
            </div>
          )}
        </div>
      )}

      {/* ---------- FINANCIAL REPORTS ---------- */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h3 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">
                  Financial breakdown (NGN)
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Real totals calculated from verified order and payout ledger records.
                </p>
              </div>
              <button
                onClick={handleExportCsv}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 bg-violet-700 hover:bg-violet-800 text-white text-xs font-medium rounded-xl cursor-pointer self-start"
              >
                <Download className="w-3.5 h-3.5" />
                Download statement CSV
              </button>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={reportChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#71717A" strokeOpacity={0.2} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#71717A' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#71717A' }} />
                  <Tooltip formatter={(val: unknown) => [formatNgn(Number(val) || 0), 'Amount']} />
                  <Bar dataKey="value" fill="#6D28D9" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
