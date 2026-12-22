import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { supabase, onAuthStateChanged, signOut, doc, getDoc } from './lib/supabase-data';
import {
  Compass,
  LayoutDashboard,
  Library,
  Link2,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { db, testConnection } from './lib/supabase-data';
import {
  checkIsAdmin,
  ensureUserProfile,
  fetchPlatformSettings,
  fetchPublishedProducts,
  fetchPublishedStores,
  fetchStoreBySlug,
  fetchStoreProducts,
  finalizePaidOrder,
  lookupAffiliateLink,
  markOrderFailed,
  recordAffiliateClick,
} from './lib/data';
import {
  fetchExchangeRates,
  fetchPaymentStatus,
  verifyFlutterwaveTransaction,
  type PaymentGatewayStatus,
} from './lib/api';
import {
  DEFAULT_MIN_WITHDRAWAL_NGN,
  DEFAULT_PLATFORM_FEE_PCT,
  DEFAULT_WITHDRAWAL_FEE_NGN,
  type Order,
  type PlatformSettings,
  type Product,
  type Storefront,
  type SupportedCurrency,
  type UserProfile,
} from './lib/types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MarketplaceView } from './components/MarketplaceView';
import { StorefrontView } from './components/StorefrontView';
import { ProductDetailView } from './components/ProductDetailView';
import { CreatorStudio, type DashboardSection } from './components/CreatorStudio';
import { CustomerLibrary } from './components/CustomerLibrary';
import { AffiliateHub } from './components/AffiliateHub';
import { AdminDashboard } from './components/AdminDashboard';

type AppRoute =
  | 'explore'
  | 'storefront'
  | 'product'
  | 'studio'
  | 'library'
  | 'affiliates'
  | 'admin';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authBusy, setAuthBusy] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('kavora_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  const [currency, setCurrency] = useState<SupportedCurrency>('NGN');
  const [rates, setRates] = useState<Record<string, number>>({ NGN: 1 });

  const [route, setRoute] = useState<AppRoute>('explore');
  const [studioSection, setStudioSection] = useState<DashboardSection>('overview');

  const [products, setProducts] = useState<Product[]>([]);
  const [stores, setStores] = useState<Storefront[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedStore, setSelectedStore] = useState<Storefront | null>(null);
  const [selectedStoreProducts, setSelectedStoreProducts] = useState<Product[]>([]);
  const [referralCode, setReferralCode] = useState('');

  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>({
    platformFeePct: DEFAULT_PLATFORM_FEE_PCT,
    minWithdrawalNgn: DEFAULT_MIN_WITHDRAWAL_NGN,
    withdrawalFeeNgn: DEFAULT_WITHDRAWAL_FEE_NGN,
    payoutScheduleNote:
      'Verified payouts are reviewed and settled within 24 hours on business days.',
    currency: 'NGN',
    allowNewCreators: true,
  });
  const [paymentStatus, setPaymentStatus] = useState<PaymentGatewayStatus>({
    flutterwaveConfigured: false,
    hasPublicKey: false,
    webhookConfigured: false,
    payoutsEnabled: false,
    currency: 'NGN',
    supportedCurrencies: ['NGN'],
  });

  const [bannerNotice, setBannerNotice] = useState<{
    kind: 'info' | 'error' | 'success';
    text: string;
  } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('kavora_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const [prods, sts, cfg] = await Promise.all([
        fetchPublishedProducts(),
        fetchPublishedStores(),
        fetchPlatformSettings(),
      ]);
      setProducts(prods);
      setStores(sts);
      setPlatformSettings(cfg);
    } catch {
      // non-fatal initial load
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    testConnection();
    loadCatalog();
    fetchPaymentStatus().then(setPaymentStatus);
    fetchExchangeRates().then((fx) => {
      if (fx?.rates) setRates(fx.rates);
    });

    const { data: authListener } = onAuthStateChanged(async (authUser) => {
      if (authUser) {
        try {
          const { error: profileError } = await supabase.from('profiles').upsert({
            id: authUser.id,
            email: authUser.email || '',
            full_name: authUser.user_metadata?.full_name || authUser.user_metadata?.name || authUser.email?.split('@')[0] || 'Creator',
            display_name: authUser.user_metadata?.full_name || authUser.user_metadata?.name || authUser.email?.split('@')[0] || 'Creator',
            avatar_url: authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || null,
            role: authUser.email?.toLowerCase() === 'jamesbishopemmanuel299@gmail.com' ? 'admin' : 'customer'
          }, { onConflict: 'id', ignoreDuplicates: true });
          if (profileError) throw profileError;
          if (authUser.email?.toLowerCase() === 'jamesbishopemmanuel299@gmail.com') {
            const { error: adminRoleError } = await supabase.from('profiles').update({ role: 'admin' }).eq('id', authUser.id);
            if (adminRoleError) throw adminRoleError;
          }
          const profile = await ensureUserProfile({
            uid: authUser.id,
            email: authUser.email || null,
            displayName: authUser.user_metadata?.full_name || authUser.user_metadata?.name || null,
            photoURL: authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || null,
          });
          setUserProfile(profile);
          if (profile.preferredCurrency) setCurrency(profile.preferredCurrency);
          setIsAdmin(await checkIsAdmin(authUser.id, authUser.email));
        } catch (err) {
          setBannerNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Unable to load your profile.' });
        }
      } else {
        setUserProfile(null);
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return () => authListener.subscription.unsubscribe();
  }, [loadCatalog]);

  // Handle deep links (?product=, ?store=, ?ref=) and Flutterwave redirect callback
  useEffect(() => {
    if (!authReady) return;
    const params = new URLSearchParams(window.location.search);
    const refParam = params.get('ref');
    const productParam = params.get('product');
    const storeParam = params.get('store');
    const paymentParam = params.get('payment');
    const txRefParam = params.get('tx_ref');
    const txIdParam = params.get('transaction_id');
    const flwStatus = params.get('status');

    if (refParam) setReferralCode(refParam.toUpperCase());

    if (productParam && products.length > 0 && route === 'explore') {
      const target = products.find((p) => p.id === productParam);
      if (target) {
        setSelectedProduct(target);
        setRoute('product');
        if (refParam) {
          lookupAffiliateLink(target.id, refParam).then((link) => {
            if (link) recordAffiliateClick(link.id);
          });
        }
      }
    } else if (storeParam && route === 'explore') {
      handleOpenStore(storeParam);
    }

    if (paymentParam === 'callback' && txRefParam && userProfile) {
      window.history.replaceState({}, '', window.location.pathname);
      if (flwStatus && flwStatus !== 'successful' && flwStatus !== 'completed') {
        markOrderFailed(txRefParam);
        setBannerNotice({
          kind: 'error',
          text: 'Payment was cancelled or did not complete on Flutterwave.',
        });
        return;
      }
      if (!txIdParam) return;

      const rawCtx = sessionStorage.getItem(`kavora_pending_${txRefParam}`);
      const ctx = rawCtx
        ? (JSON.parse(rawCtx) as {
            txRef: string;
            couponId?: string;
            affiliateLinkId?: string;
          })
        : { txRef: txRefParam };

      setBannerNotice({ kind: 'info', text: 'Verifying your Flutterwave payment...' });
      (async () => {
        try {
          const orderSnap = await getDoc(doc(db, 'orders', txRefParam));
          if (!orderSnap.exists()) {
            throw new Error('Pending order record was not found.');
          }
          const order = orderSnap.data() as Order;
          const verified = await verifyFlutterwaveTransaction({
            transactionId: txIdParam,
            txRef: txRefParam,
            expectedAmountNgn: order.finalAmountNgn,
            fileId: order.fileId || undefined,
          });
          await finalizePaidOrder({
            order,
            isNewOrder: false,
            flutterwaveTxId: verified.flutterwaveTxId,
            verificationSignature: verified.verificationSignature,
            downloadToken: verified.downloadToken,
            couponId: ctx.couponId || undefined,
            affiliateLinkId: ctx.affiliateLinkId || undefined,
          });
          sessionStorage.removeItem(`kavora_pending_${txRefParam}`);
          setBannerNotice({
            kind: 'success',
            text: `Payment verified for ${order.productTitle}. Your item is ready in your library.`,
          });
          setRoute('library');
          loadCatalog();
        } catch (err) {
          setBannerNotice({
            kind: 'error',
            text: err instanceof Error ? err.message : 'Payment verification failed.',
          });
        }
      })();
    }
  }, [authReady, products, userProfile]);

  function handleSignIn() {
    setBannerNotice(null);
    setShowAuthDialog(true);
  }

  async function handleEmailSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = authEmail.trim().toLowerCase();
    if (!email || !authPassword) return;
    setAuthBusy(true);
    setBannerNotice(null);
    try {
      if (authMode === 'signup') {
        const { error } = await supabase.auth.signUp({
          email,
          password: authPassword,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        setShowAuthDialog(false);
        setAuthPassword('');
        setBannerNotice({
          kind: 'success',
          text: 'Your account has been created. If email confirmation is enabled, check your inbox to confirm your address before signing in.',
        });
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password: authPassword });
        if (error) throw error;
        setShowAuthDialog(false);
        setAuthPassword('');
        setBannerNotice({ kind: 'success', text: 'You are signed in to Kavora.' });
      }
    } catch (err) {
      setBannerNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to authenticate with email and password.',
      });
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    setRoute('explore');
  }

  async function handleOpenStore(slug: string) {
    try {
      const [s, sp] = await Promise.all([fetchStoreBySlug(slug), fetchStoreProducts(slug)]);
      if (!s) {
        setBannerNotice({ kind: 'error', text: 'Storefront not found.' });
        return;
      }
      setSelectedStore(s);
      setSelectedStoreProducts(sp);
      setRoute('storefront');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setBannerNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not open storefront.',
      });
    }
  }

  function handleSelectProduct(p: Product) {
    setSelectedProduct(p);
    setRoute('product');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function requireAuthAndGo(target: AppRoute, section?: DashboardSection) {
    if (!userProfile) {
      handleSignIn();
      return;
    }
    if (section) setStudioSection(section);
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#FAFAFB] text-[#09090B] dark:bg-[#09090B] dark:text-[#FAFAFA] flex flex-col transition-colors">
        {/* Clean 3-Zone Top Bar Contract */}
        <header className="sticky top-0 z-30 h-14 bg-white/90 dark:bg-[#09090B]/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800/90">
          <div className="max-w-[1440px] mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
            {/* Zone 1: Single-line Wordmark */}
            <button
              onClick={() => setRoute('explore')}
              className="font-display text-xl font-bold tracking-tight text-zinc-950 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              Kavora
            </button>

            {/* Zone 2: Concise single-line nav links (desktop) */}
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600 dark:text-zinc-400">
              <button
                onClick={() => setRoute('explore')}
                className={`hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  route === 'explore' ? 'text-violet-700 dark:text-violet-400 font-semibold' : ''
                }`}
              >
                Explore
              </button>
              <button
                onClick={() => requireAuthAndGo('studio', 'overview')}
                className={`hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  route === 'studio' ? 'text-violet-700 dark:text-violet-400 font-semibold' : ''
                }`}
              >
                Dashboard
              </button>
              <button
                onClick={() => requireAuthAndGo('library')}
                className={`hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  route === 'library' ? 'text-violet-700 dark:text-violet-400 font-semibold' : ''
                }`}
              >
                Library
              </button>
              <button
                onClick={() => requireAuthAndGo('affiliates')}
                className={`hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  route === 'affiliates' ? 'text-violet-700 dark:text-violet-400 font-semibold' : ''
                }`}
              >
                Affiliates
              </button>
              {isAdmin && (
                <button
                  onClick={() => setRoute('admin')}
                  className={`hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    route === 'admin' ? 'text-violet-700 dark:text-violet-400 font-semibold' : ''
                  }`}
                >
                  Admin
                </button>
              )}
            </nav>

            {/* Zone 3: Theme toggle + Primary Action */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setDarkMode((d) => !d)}
                aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              {userProfile ? (
                <button
                  onClick={handleSignOut}
                  title={`Signed in as ${userProfile.email}`}
                  className="min-h-[36px] inline-flex items-center gap-2 px-3.5 py-1.5 bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span className="max-w-[100px] truncate">{userProfile.displayName}</span>
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                </button>
              ) : (
                <button
                  onClick={handleSignIn}
                  disabled={!authReady}
                  className="min-h-[36px] px-4 py-1.5 bg-zinc-950 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-50 text-white dark:text-zinc-950 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign in
                </button>
              )}
            </div>
          </div>
        </header>

        {showAuthDialog && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="auth-dialog-title">
            <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
              <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                  <h2 id="auth-dialog-title" className="text-xl font-semibold">{authMode === 'signin' ? 'Sign in to Kavora' : 'Create your Kavora account'}</h2>
                  <p className="mt-1 text-sm text-zinc-500">Use your email address and password.</p>
                </div>
                <button type="button" onClick={() => setShowAuthDialog(false)} aria-label="Close sign-in" className="rounded-lg px-2 py-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900">✕</button>
              </div>
              <form onSubmit={handleEmailSignIn} className="space-y-4">
                <div>
                  <label htmlFor="kavora-auth-email" className="mb-1 block text-sm font-medium">Email address</label>
                  <input id="kavora-auth-email" type="email" autoComplete="email" required value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="you@example.com" className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm outline-none focus:border-violet-500 dark:border-zinc-700 dark:bg-zinc-900" />
                </div>
                <div>
                  <label htmlFor="kavora-auth-password" className="mb-1 block text-sm font-medium">Password</label>
                  <input id="kavora-auth-password" type="password" autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'} minLength={8} required value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} placeholder="At least 8 characters" className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm outline-none focus:border-violet-500 dark:border-zinc-700 dark:bg-zinc-900" />
                </div>
                <button type="submit" disabled={authBusy || !authEmail.trim() || authPassword.length < 8} className="w-full rounded-xl bg-zinc-950 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-zinc-950">
                  {authBusy ? 'Please wait…' : authMode === 'signin' ? 'Sign in' : 'Create account'}
                </button>
                <p className="text-center text-sm text-zinc-500">
                  {authMode === 'signin' ? 'New to Kavora?' : 'Already have an account?'}{' '}
                  <button type="button" onClick={() => setAuthMode(authMode === 'signin' ? 'signup' : 'signin')} className="font-semibold text-violet-600 hover:underline">
                    {authMode === 'signin' ? 'Create an account' : 'Sign in'}
                  </button>
                </p>
              </form>
            </div>
          </div>
        )}

        {/* Inline Notice Banner */}
        {bannerNotice && (
          <div className="max-w-[1440px] mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4">
            <div
              className={`px-4 py-3 rounded-xl text-sm flex items-center justify-between gap-4 border ${
                bannerNotice.kind === 'error'
                  ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-900 dark:text-red-200'
                  : bannerNotice.kind === 'success'
                    ? 'bg-violet-50 dark:bg-violet-950/40 border-violet-200 dark:border-violet-800 text-violet-900 dark:text-violet-200'
                    : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200'
              }`}
            >
              <span>{bannerNotice.text}</span>
              <button
                onClick={() => setBannerNotice(null)}
                className="text-xs font-medium underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1">
          {route === 'explore' && (
            <MarketplaceView
              products={products}
              stores={stores}
              loading={catalogLoading}
              currency={currency}
              rates={rates}
              onSelectProduct={handleSelectProduct}
              onSelectStore={handleOpenStore}
              onOpenDashboard={(sec) =>
                requireAuthAndGo('studio', (sec as DashboardSection) || 'overview')
              }
            />
          )}

          {route === 'storefront' && selectedStore && (
            <StorefrontView
              store={selectedStore}
              products={selectedStoreProducts}
              currency={currency}
              rates={rates}
              onBack={() => setRoute('explore')}
              onSelectProduct={handleSelectProduct}
            />
          )}

          {route === 'product' && selectedProduct && (
            <ProductDetailView
              product={selectedProduct}
              user={userProfile}
              isSignedIn={Boolean(userProfile)}
              platformSettings={platformSettings}
              paymentStatus={paymentStatus}
              currency={currency}
              rates={rates}
              initialReferralCode={referralCode}
              onBack={() => setRoute('explore')}
              onOpenStore={handleOpenStore}
              onRequireSignIn={handleSignIn}
              onOrderComplete={(order) => {
                setBannerNotice({
                  kind: 'success',
                  text: `Access unlocked for ${order.productTitle}. Download it anytime from your Library.`,
                });
                setRoute('library');
                loadCatalog();
              }}
            />
          )}

          {route === 'studio' && userProfile && (
            <CreatorStudio
              user={userProfile}
              allPublishedProducts={products}
              platformSettings={platformSettings}
              paymentStatus={paymentStatus}
              currency={currency}
              rates={rates}
              darkMode={darkMode}
              initialSection={studioSection}
              onToggleTheme={() => setDarkMode((d) => !d)}
              onCurrencyChange={setCurrency}
              onCatalogChanged={loadCatalog}
              onOpenStorefront={handleOpenStore}
              onGoToLibrary={() => setRoute('library')}
              onUserUpdated={setUserProfile}
            />
          )}

          {route === 'library' && userProfile && (
            <CustomerLibrary
              userId={userProfile.uid}
              currency={currency}
              rates={rates}
              onExplore={() => setRoute('explore')}
            />
          )}

          {route === 'affiliates' && userProfile && (
            <AffiliateHub
              user={userProfile}
              products={products}
              currency={currency}
              rates={rates}
              onGoToWithdrawals={() => {
                setStudioSection('withdraw');
                setRoute('studio');
              }}
            />
          )}

          {route === 'admin' && isAdmin && (
            <AdminDashboard
              platformSettings={platformSettings}
              currency={currency}
              rates={rates}
              onSettingsUpdated={setPlatformSettings}
            />
          )}
        </main>

        {/* Quiet Footer */}
        <footer className="border-t border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-[#09090B] pb-20 md:pb-8">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="font-display font-semibold text-zinc-950 dark:text-white">Kavora</span>
            <span>Digital commerce platform for creators · Settled in NGN</span>
          </div>
        </footer>

        {/* Mobile Fixed Bottom Tab Bar */}
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#09090B]/95 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800 pb-safe">
          <div className={`grid ${isAdmin ? 'grid-cols-5' : 'grid-cols-4'} h-16 items-center`}>
            <button
              onClick={() => setRoute('explore')}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                route === 'explore'
                  ? 'text-violet-700 dark:text-violet-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Compass className="w-5 h-5" />
              <span>Explore</span>
            </button>
            <button
              onClick={() => requireAuthAndGo('studio', 'overview')}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                route === 'studio'
                  ? 'text-violet-700 dark:text-violet-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <LayoutDashboard className="w-5 h-5" />
              <span>Dashboard</span>
            </button>
            <button
              onClick={() => requireAuthAndGo('library')}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                route === 'library'
                  ? 'text-violet-700 dark:text-violet-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Library className="w-5 h-5" />
              <span>Library</span>
            </button>
            <button
              onClick={() => requireAuthAndGo('affiliates')}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                route === 'affiliates'
                  ? 'text-violet-700 dark:text-violet-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Link2 className="w-5 h-5" />
              <span>Affiliates</span>
            </button>
            {isAdmin && (
              <button
                onClick={() => setRoute('admin')}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                  route === 'admin'
                    ? 'text-violet-700 dark:text-violet-400'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <ShieldCheck className="w-5 h-5" />
                <span>Admin</span>
              </button>
            )}
          </div>
        </nav>
      </div>
    </ErrorBoundary>
  );
}
