import { useState } from 'react';
import {
  BookOpen,
  FileBox,
  FileText,
  Headphones,
  Image as ImageIcon,
  Layers,
  Package,
  PlayCircle,
  Repeat,
  Terminal,
  UserCheck,
  Video,
} from 'lucide-react';
import type { ProductType } from '../lib/types';

export const BRAND_IMAGES = {
  heroCreator: '/src/assets/images/kavora_hero_creator_1797899693924.jpg',
  studioBooks: '/src/assets/images/kavora_studio_books_1797899694527.jpg',
  courseWorkspace: '/src/assets/images/kavora_course_workspace_1797899694573.jpg',
  storefrontBanner: '/src/assets/images/kavora_storefront_banner_1797899694661.jpg',
} as const;

export function ProductTypeIcon({ type, className = 'w-5 h-5' }: { type: ProductType; className?: string }) {
  switch (type) {
    case 'course':
      return <PlayCircle className={className} />;
    case 'video_course':
      return <Video className={className} />;
    case 'ebook':
      return <BookOpen className={className} />;
    case 'pdf':
      return <FileText className={className} />;
    case 'audio':
      return <Headphones className={className} />;
    case 'graphics':
      return <ImageIcon className={className} />;
    case 'software':
      return <Terminal className={className} />;
    case 'template':
      return <Layers className={className} />;
    case 'membership':
    case 'subscription':
      return <Repeat className={className} />;
    case 'coaching':
      return <UserCheck className={className} />;
    case 'physical':
      return <Package className={className} />;
    default:
      return <FileBox className={className} />;
  }
}

export function MediaFrame({
  src,
  alt,
  type = 'digital',
  className = '',
  fallbackTitle,
}: {
  src?: string;
  alt: string;
  type?: ProductType;
  className?: string;
  fallbackTitle?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  return (
    <div
      className={`w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-zinc-100 via-zinc-50 to-violet-50/70 dark:from-zinc-900 dark:via-zinc-900 dark:to-violet-950/50 text-zinc-500 dark:text-zinc-400 p-6 text-center ${className}`}
    >
      <div className="w-11 h-11 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-violet-700 dark:text-violet-400 mb-3">
        <ProductTypeIcon type={type} className="w-5 h-5" />
      </div>
      {fallbackTitle && (
        <span className="font-display text-sm font-semibold text-zinc-800 dark:text-zinc-200 line-clamp-2 max-w-[200px]">
          {fallbackTitle}
        </span>
      )}
    </div>
  );
}
