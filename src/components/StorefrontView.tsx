import { ArrowLeft, ExternalLink } from 'lucide-react';
import {
  formatMoney,
  PRODUCT_TYPE_LABELS,
  type Product,
  type Storefront,
  type SupportedCurrency,
} from '../lib/types';
import { BRAND_IMAGES, MediaFrame } from './BrandAssets';

interface StorefrontViewProps {
  store: Storefront;
  products: Product[];
  currency: SupportedCurrency;
  rates: Record<string, number>;
  onBack: () => void;
  onSelectProduct: (product: Product) => void;
}

export function StorefrontView({
  store,
  products,
  currency,
  rates,
  onBack,
  onSelectProduct,
}: StorefrontViewProps) {
  const featured = products.filter((p) => p.featured);
  const regular = featured.length > 0 ? products.filter((p) => !p.featured) : products;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-20 space-y-8">
      <button
        onClick={onBack}
        className="min-h-[40px] inline-flex items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to marketplace
      </button>

      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
        <div className="h-44 sm:h-60 bg-zinc-100 dark:bg-zinc-800 overflow-hidden border-b border-zinc-100 dark:border-zinc-800">
          <MediaFrame
            src={store.bannerUrl || BRAND_IMAGES.storefrontBanner}
            alt={`${store.name} banner`}
          />
        </div>
        <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              {store.category} · /{store.slug} ·{' '}
              <span className="tabular-nums">{store.totalSalesCount} sales</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-950 dark:text-white tracking-tight">
              {store.name}
            </h1>
            {store.tagline && (
              <p className="text-base font-medium text-zinc-700 dark:text-zinc-300">
                {store.tagline}
              </p>
            )}
            {store.bio && (
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed pt-1">
                {store.bio}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            {store.socialTwitter && (
              <a
                href={
                  store.socialTwitter.startsWith('http')
                    ? store.socialTwitter
                    : `https://x.com/${store.socialTwitter.replace('@', '')}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300 hover:text-violet-700 dark:hover:text-violet-400"
              >
                X / Twitter
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            {store.socialInstagram && (
              <a
                href={
                  store.socialInstagram.startsWith('http')
                    ? store.socialInstagram
                    : `https://instagram.com/${store.socialInstagram.replace('@', '')}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300 hover:text-violet-700 dark:hover:text-violet-400"
              >
                Instagram
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>

      {featured.length > 0 && (
        <div className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">
            Featured
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {featured.map((product) => (
              <button
                key={product.id}
                onClick={() => onSelectProduct(product)}
                className="group text-left bg-white dark:bg-zinc-900 border border-violet-300 dark:border-violet-700/70 rounded-2xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5 cursor-pointer"
              >
                <div className="aspect-[4/3] bg-zinc-100 dark:bg-zinc-800 border-b border-zinc-100 dark:border-zinc-800 overflow-hidden">
                  <MediaFrame
                    src={product.coverImageUrl}
                    alt={product.title}
                    type={product.type}
                    fallbackTitle={product.title}
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {PRODUCT_TYPE_LABELS[product.type]} · Featured
                  </div>
                  <h3 className="mt-2 font-display text-base font-semibold text-zinc-950 dark:text-white group-hover:text-violet-700 dark:group-hover:text-violet-400">
                    {product.title}
                  </h3>
                  <div className="mt-auto pt-4 font-mono text-sm font-semibold text-zinc-950 dark:text-white tabular-nums">
                    {product.priceNgn === 0 ? 'Free' : formatMoney(product.priceNgn, currency, rates)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-5">
        <h2 className="font-display text-xl sm:text-2xl font-semibold text-zinc-950 dark:text-white">
          Catalog ({products.length})
        </h2>
        {products.length === 0 ? (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
            This creator has not published any products yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {regular.map((product) => (
              <button
                key={product.id}
                onClick={() => onSelectProduct(product)}
                className="group text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-violet-400 dark:hover:border-violet-600 rounded-2xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5 cursor-pointer"
              >
                <div className="aspect-[4/3] bg-zinc-100 dark:bg-zinc-800 border-b border-zinc-100 dark:border-zinc-800 overflow-hidden">
                  <MediaFrame
                    src={product.coverImageUrl}
                    alt={product.title}
                    type={product.type}
                    fallbackTitle={product.title}
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {PRODUCT_TYPE_LABELS[product.type]} · {product.category}
                  </div>
                  <h3 className="mt-2 font-display text-base font-semibold text-zinc-950 dark:text-white line-clamp-2 group-hover:text-violet-700 dark:group-hover:text-violet-400">
                    {product.title}
                  </h3>
                  <div className="mt-auto pt-4 font-mono text-sm font-semibold text-zinc-950 dark:text-white tabular-nums">
                    {product.priceNgn === 0 ? 'Free' : formatMoney(product.priceNgn, currency, rates)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
