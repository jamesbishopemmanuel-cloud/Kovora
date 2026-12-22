import { useEffect, useState } from 'react';
import {
  Bell,
  HelpCircle,
  Moon,
  Search,
  Sun,
  Users,
} from 'lucide-react';
import {
  formatMoney,
  formatNgn,
  type AppNotification,
  type HelpTicket,
  type Order,
  type PlatformSettings,
  type SupportedCurrency,
  type UserProfile,
} from '../lib/types';
import {
  createHelpTicket,
  fetchUserHelpTickets,
  markNotificationRead,
  updateUserProfile,
} from '../lib/data';

export type AccountTab = 'customers' | 'notifications' | 'profile' | 'settings' | 'support';

interface AccountAndCustomersProps {
  activeTab: AccountTab;
  user: UserProfile;
  sellerOrders: Order[];
  notifications: AppNotification[];
  platformSettings: PlatformSettings;
  currency: SupportedCurrency;
  rates: Record<string, number>;
  darkMode: boolean;
  onToggleTheme: () => void;
  onCurrencyChange: (c: SupportedCurrency) => void;
  onUserUpdated: (u: UserProfile) => void;
  onRefreshNotifications: () => Promise<void>;
}

export function AccountAndCustomers({
  activeTab,
  user,
  sellerOrders,
  notifications,
  platformSettings,
  currency,
  rates,
  darkMode,
  onToggleTheme,
  onCurrencyChange,
  onUserUpdated,
  onRefreshNotifications,
}: AccountAndCustomersProps) {
  const [custSearch, setCustSearch] = useState('');
  const [segment, setSegment] = useState<'all' | 'repeat' | 'high_value'>('all');

  // Profile state
  const [displayName, setDisplayName] = useState(user.displayName);
  const [affiliateCode, setAffiliateCode] = useState(user.affiliateCode);
  const [statusMsg, setStatusMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  // Support tickets
  const [tickets, setTickets] = useState<HelpTicket[]>([]);
  const [tSubject, setTSubject] = useState('');
  const [tMessage, setTMessage] = useState('');

  useEffect(() => {
    if (activeTab === 'support') {
      fetchUserHelpTickets(user.uid).then(setTickets);
    }
  }, [activeTab, user.uid]);

  // Aggregate real customers from verified seller orders
  const customers = (() => {
    const map = new Map<
      string,
      { email: string; name: string; ordersCount: number; totalSpentNgn: number; lastProduct: string }
    >();
    for (const o of sellerOrders.filter((x) => x.paymentStatus === 'paid')) {
      const existing = map.get(o.buyerEmail) || {
        email: o.buyerEmail,
        name: o.buyerName,
        ordersCount: 0,
        totalSpentNgn: 0,
        lastProduct: o.productTitle,
      };
      existing.ordersCount += 1;
      existing.totalSpentNgn += o.finalAmountNgn;
      map.set(o.buyerEmail, existing);
    }
    return Array.from(map.values()).filter((c) => {
      if (segment === 'repeat' && c.ordersCount < 2) return false;
      if (segment === 'high_value' && c.totalSpentNgn < 25000) return false;
      const q = custSearch.trim().toLowerCase();
      if (q) return c.email.toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
      return true;
    });
  })();

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg('');
    setErrMsg('');
    try {
      await updateUserProfile(user.uid, {
        displayName,
        affiliateCode,
        preferredCurrency: currency,
      });
      onUserUpdated({
        ...user,
        displayName,
        affiliateCode: affiliateCode.toUpperCase(),
        preferredCurrency: currency,
      });
      setStatusMsg('Profile updated.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Update failed.');
    }
  }

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg('');
    setErrMsg('');
    try {
      await createHelpTicket({
        userId: user.uid,
        userEmail: user.email,
        subject: tSubject,
        message: tMessage,
      });
      setTSubject('');
      setTMessage('');
      setStatusMsg('Support ticket submitted.');
      setTickets(await fetchUserHelpTickets(user.uid));
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Could not send ticket.');
    }
  }

  return (
    <div className="space-y-6">
      {errMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-sm text-red-800 dark:text-red-200">
          {errMsg}
        </div>
      )}
      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 text-sm text-violet-900 dark:text-violet-200">
          {statusMsg}
        </div>
      )}

      {/* ---------- CUSTOMERS ---------- */}
      {activeTab === 'customers' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={custSearch}
                onChange={(e) => setCustSearch(e.target.value)}
                placeholder="Search customer email or name"
                className="w-full min-h-[42px] pl-9 pr-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm"
              />
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  ['all', 'All buyers'],
                  ['repeat', 'Repeat'],
                  ['high_value', 'High value'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setSegment(id)}
                  className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                    segment === id
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                      : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-x-auto">
            {customers.length === 0 ? (
              <div className="p-10 text-center text-sm text-zinc-500 dark:text-zinc-400 flex flex-col items-center gap-2">
                <Users className="w-6 h-6 text-zinc-400" />
                No customer records yet. Buyers appear here automatically after verified orders.
              </div>
            ) : (
              <table className="w-full text-left text-sm min-w-[600px]">
                <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 bg-zinc-50 dark:bg-zinc-950">
                  <tr>
                    <th className="py-3 px-4 font-medium">Customer</th>
                    <th className="py-3 px-4 font-medium">Email</th>
                    <th className="py-3 px-4 font-medium">Latest Item</th>
                    <th className="py-3 px-4 font-medium text-right">Orders</th>
                    <th className="py-3 px-4 font-medium text-right">Total Spent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {customers.map((c) => (
                    <tr key={c.email}>
                      <td className="py-3 px-4 font-medium text-zinc-950 dark:text-white">{c.name}</td>
                      <td className="py-3 px-4 text-xs text-zinc-500">{c.email}</td>
                      <td className="py-3 px-4 text-xs text-zinc-600 dark:text-zinc-400 truncate max-w-[200px]">
                        {c.lastProduct}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {c.ordersCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-violet-700 dark:text-violet-400">
                        {formatMoney(c.totalSpentNgn, currency, rates)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ---------- NOTIFICATIONS ---------- */}
      {activeTab === 'notifications' && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center gap-2 font-display font-semibold text-zinc-950 dark:text-white">
            <Bell className="w-4 h-4 text-violet-700 dark:text-violet-400" />
            Notifications ({notifications.length})
          </div>
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
              You are all caught up.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-5 flex items-start justify-between gap-4 ${
                    n.isRead ? 'opacity-70' : 'bg-violet-50/40 dark:bg-violet-950/20'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold text-zinc-950 dark:text-white">
                      {n.title}
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">{n.body}</p>
                  </div>
                  {!n.isRead && (
                    <button
                      onClick={() => markNotificationRead(n.id).then(onRefreshNotifications)}
                      className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline shrink-0 cursor-pointer"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------- PROFILE ---------- */}
      {activeTab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 max-w-xl space-y-5"
        >
          <h2 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">
            Account profile
          </h2>
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
              Email (verified)
            </label>
            <input
              type="text"
              disabled
              value={user.email}
              className="w-full min-h-[42px] px-3 py-2 bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm text-zinc-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Display name
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Unique affiliate referral code
            </label>
            <input
              type="text"
              required
              value={affiliateCode}
              onChange={(e) => setAffiliateCode(e.target.value.toUpperCase())}
              className="w-full min-h-[42px] px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl font-mono text-sm uppercase"
            />
          </div>
          <button
            type="submit"
            className="min-h-[44px] px-6 py-2.5 bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 text-white text-sm font-semibold rounded-xl cursor-pointer"
          >
            Save profile
          </button>
        </form>
      )}

      {/* ---------- SETTINGS ---------- */}
      {activeTab === 'settings' && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 max-w-2xl space-y-6">
          <h2 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">
            Preferences & platform settings
          </h2>

          <div className="flex items-center justify-between gap-4 pb-5 border-b border-zinc-100 dark:border-zinc-800">
            <div>
              <div className="text-sm font-medium text-zinc-950 dark:text-white">Appearance</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Switch between light editorial mode and obsidian dark mode.
              </div>
            </div>
            <button
              onClick={onToggleTheme}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-medium rounded-xl cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              {darkMode ? 'Light mode' : 'Dark mode'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 pb-5 border-b border-zinc-100 dark:border-zinc-800">
            <div>
              <div className="text-sm font-medium text-zinc-950 dark:text-white">
                Display currency
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Prices convert for display; all settlements execute in NGN.
              </div>
            </div>
            <select
              value={currency}
              onChange={(e) => onCurrencyChange(e.target.value as SupportedCurrency)}
              className="min-h-[42px] px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl font-mono text-xs"
            >
              <option value="NGN">NGN (₦)</option>
              <option value="USD">USD ($)</option>
              <option value="GBP">GBP (£)</option>
              <option value="EUR">EUR (€)</option>
            </select>
          </div>

          <div className="space-y-2 text-xs text-zinc-600 dark:text-zinc-400">
            <div>Platform fee: {platformSettings.platformFeePct}% per paid order</div>
            <div>Minimum withdrawal: {formatNgn(platformSettings.minWithdrawalNgn)}</div>
            <div>Withdrawal fee: {formatNgn(platformSettings.withdrawalFeeNgn ?? 50)}</div>
          </div>
        </div>
      )}

      {/* ---------- HELP & SUPPORT ---------- */}
      {activeTab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateTicket}
            className="lg:col-span-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-4 h-fit"
          >
            <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-violet-700 dark:text-violet-400" />
              Open support ticket
            </h2>
            <input
              type="text"
              required
              minLength={3}
              value={tSubject}
              onChange={(e) => setTSubject(e.target.value)}
              placeholder="Subject"
              className="w-full min-h-[42px] px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm"
            />
            <textarea
              rows={4}
              required
              minLength={10}
              value={tMessage}
              onChange={(e) => setTMessage(e.target.value)}
              placeholder="Describe how we can help with payouts, products, or orders."
              className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              Submit ticket
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {tickets.length === 0 ? (
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                No support requests submitted yet.
              </div>
            ) : (
              tickets.map((t) => (
                <div
                  key={t.id}
                  className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-2"
                >
                  <div className="flex justify-between items-center text-sm font-semibold text-zinc-950 dark:text-white">
                    <span>{t.subject}</span>
                    <span className="text-xs font-normal capitalize text-zinc-500">{t.status}</span>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">{t.message}</p>
                  {t.adminReply && (
                    <div className="mt-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs text-violet-700 dark:text-violet-300">
                      Reply: {t.adminReply}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
