import { useMemo, useState } from 'react';
import { ArrowRight, Search, Store } from 'lucide-react';
import {
  formatMoney,
  PRODUCT_CATEGORIES,
  PRODUCT_TYPE_LABELS,
  type Product,
  type ProductType,
  type Storefront,
  type SupportedCurrency,
} from '../lib/types';
import { BRAND_IMAGES, MediaFrame } from './BrandAssets';

interface MarketplaceViewProps {
  products: Product[];
  stores: Storefront[];
  loading: boolean;
  currency: SupportedCurrency;
  rates: Record<string, number>;
  onSelectProduct: (product: Product) => void;
  onSelectStore: (storeSlug: string) => void;
  onOpenDashboard: (section?: string) => void;
}

const TYPE_FILTERS: { id: 'all' | ProductType; label: string }[] = [
  { id: 'all', label: 'All formats' },
  { id: 'course', label: 'Courses' },
  { id: 'ebook', label: 'Ebooks' },
  { id: 'template', label: 'Templates' },
  { id: 'software', label: 'Software' },
  { id: 'audio', label: 'Audio' },
  { id: 'membership', label: 'Memberships' },
  { id: 'digital', label: 'Downloads' },
];

export function MarketplaceView({
  products,
  stores,
  loading,
  currency,
  rates,
  onSelectProduct,
  onSelectStore,
  onOpenDashboard,
}: MarketplaceViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<'all' | ProductType>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedType !== 'all' && p.type !== selectedType) return false;
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (q) {
        return (
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.storeName.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, searchQuery, selectedType, selectedCategory]);

  return (
    <div className="space-y-14 pb-20">
      {/* Luxury Editorial Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 lg:pt-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center py-2 lg:py-8">
            <h1 className="font-display text-[clamp(2.35rem,4.6vw,3.9rem)] font-bold leading-[1.04] tracking-[-0.03em] text-zinc-950 dark:text-white [text-wrap:balance]">
              Digital commerce built for ambitious creators.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-[54ch]">
              Launch a storefront, sell ebooks, courses, software, memberships, and coaching worldwide, track affiliate commissions, and withdraw verified earnings straight to your bank account.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                onClick={() => onOpenDashboard('store')}
                className="min-h-[46px] inline-flex items-center gap-2 px-6 py-2.5 bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Creator Dashboard
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => onOpenDashboard('affiliates')}
                className="min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 text-zinc-900 dark:text-zinc-100 text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Explore affiliate program
              </button>
            </div>
            <div className="mt-9 pt-6 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span>NGN & global display</span>
              <span aria-hidden="true">·</span>
              <span>Automated file delivery</span>
              <span aria-hidden="true">·</span>
              <span>Real wallet ledger & payouts</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-64 sm:h-80 lg:h-full lg:min-h-[430px] rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900">
              <MediaFrame
                src={BRAND_IMAGES.heroCreator}
                alt="Creator managing their digital business from a modern architectural studio"
                fallbackTitle="Kavora Commerce"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Catalog Discovery */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-5">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-zinc-950 dark:text-white tracking-tight">
              Marketplace catalog
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Verified digital products published directly by creators.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products or stores"
                aria-label="Search products"
                className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-violet-600/25 focus:border-violet-600"
              />
            </div>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter by category"
              className="min-h-[44px] px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-violet-600/25 focus:border-violet-600"
            >
              <option value="all">All categories</option>
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {TYPE_FILTERS.map((t) => {
            const active = selectedType === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setSelectedType(t.id)}
                className={`min-h-[40px] px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                    : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-zinc-100 dark:bg-zinc-800" />
                <div className="p-5 space-y-3">
                  <div className="h-3 w-24 bg-zinc-100 dark:bg-zinc-800 rounded" />
                  <div className="h-5 w-3/4 bg-zinc-100 dark:bg-zinc-800 rounded" />
                  <div className="h-4 w-20 bg-zinc-100 dark:bg-zinc-800 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredProducts.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProducts.map((product) => (
              <button
                key={product.id}
                onClick={() => onSelectProduct(product)}
                className="group text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-violet-400 dark:hover:border-violet-600 rounded-2xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 cursor-pointer"
              >
                <div className="aspect-[4/3] bg-zinc-100 dark:bg-zinc-800 overflow-hidden border-b border-zinc-100 dark:border-zinc-800">
                  <MediaFrame
                    src={product.coverImageUrl}
                    alt={product.title}
                    type={product.type}
                    fallbackTitle={product.title}
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                    <span>{PRODUCT_TYPE_LABELS[product.type]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{product.storeName}</span>
                  </div>
                  <h3 className="mt-2 font-display text-base font-semibold text-zinc-950 dark:text-white line-clamp-2 group-hover:text-violet-700 dark:group-hover:text-violet-400 transition-colors">
                    {product.title}
                  </h3>
                  <div className="mt-auto pt-4 flex items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-sm font-semibold text-zinc-950 dark:text-white tabular-nums">
                        {product.priceNgn === 0 ? 'Free' : formatMoney(product.priceNgn, currency, rates)}
                      </span>
                      {product.compareAtPriceNgn && product.compareAtPriceNgn > product.priceNgn && (
                        <span className="font-mono text-xs text-zinc-400 line-through tabular-nums">
                          {formatMoney(product.compareAtPriceNgn, currency, rates)}
                        </span>
                      )}
                    </div>
                    {product.affiliateEnabled && product.affiliateCommissionPct > 0 && (
                      <span className="text-xs text-violet-700 dark:text-violet-400 font-medium tabular-nums">
                        {product.affiliateCommissionPct}% affiliate
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-5 grid grid-cols-2">
              <div className="aspect-[4/3] lg:aspect-auto">
                <MediaFrame src={BRAND_IMAGES.studioBooks} alt="Digital books and templates" />
              </div>
              <div className="aspect-[4/3] lg:aspect-auto">
                <MediaFrame src={BRAND_IMAGES.courseWorkspace} alt="Creator course desk" />
              </div>
            </div>
            <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center">
              <h3 className="font-display text-xl sm:text-2xl font-semibold text-zinc-950 dark:text-white">
                {products.length === 0 ? 'No published products yet' : 'No matching products'}
              </h3>
              <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 max-w-lg leading-relaxed">
                {products.length === 0
                  ? 'Every listing, sale, and wallet balance on Kavora comes from real creator records. Launch your storefront and publish your first product to get started.'
                  : 'Try adjusting your search query, category, or format filter.'}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                {products.length === 0 ? (
                  <button
                    onClick={() => onOpenDashboard('products')}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    Publish first product
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedType('all');
                      setSelectedCategory('all');
                    }}
                    className="min-h-[44px] px-5 py-2.5 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-sm font-medium rounded-xl cursor-pointer"
                  >
                    Reset filters
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Creator Storefronts */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="border-b border-zinc-200 dark:border-zinc-800 pb-4">
          <h2 className="font-display text-2xl font-semibold text-zinc-950 dark:text-white tracking-tight">
            Creator storefronts
          </h2>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Independent digital commerce stores powered by Kavora.
          </p>
        </div>

        {stores.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {stores.map((store) => (
              <button
                key={store.slug}
                onClick={() => onSelectStore(store.slug)}
                className="text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-violet-400 dark:hover:border-violet-600 rounded-2xl overflow-hidden transition-all duration-200 hover:-translate-y-0.5 cursor-pointer"
              >
                <div className="h-28 bg-zinc-100 dark:bg-zinc-800 overflow-hidden border-b border-zinc-100 dark:border-zinc-800">
                  <MediaFrame
                    src={store.bannerUrl || BRAND_IMAGES.storefrontBanner}
                    alt={`${store.name} banner`}
                  />
                </div>
                <div className="p-5">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-white truncate">
                      {store.name}
                    </h3>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
                      {store.totalSalesCount} sales
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400 line-clamp-2">
                    {store.tagline || store.bio}
                  </p>
                  <div className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                    {store.category} · /{store.slug}
                  </div>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-400 flex items-center justify-center shrink-0">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-white">
                  Claim your custom creator storefront
                </h3>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  Customize your brand banner, bio, social links, featured collections, and shareable checkout URLs.
                </p>
              </div>
            </div>
            <button
              onClick={() => onOpenDashboard('store')}
              className="min-h-[44px] px-5 py-2.5 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-sm font-medium rounded-xl hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              Launch store
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
