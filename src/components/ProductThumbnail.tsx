import { useState } from 'react';
import { Package } from 'lucide-react';

interface ProductThumbnailProps {
  src?: string;
  alt: string;
  size?: 'sm' | 'md' | 'lg';
}

export function ProductThumbnail({ src, alt, size = 'md' }: ProductThumbnailProps) {
  const [failed, setFailed] = useState(false);

  const dims =
    size === 'sm'
      ? 'w-10 h-10 rounded-md'
      : size === 'lg'
        ? 'w-16 h-16 rounded-lg'
        : 'w-12 h-12 rounded-lg';

  const pixelSize = size === 'sm' ? 40 : size === 'lg' ? 64 : 48;

  if (!src || failed) {
    return (
      <div
        className={`${dims} shrink-0 bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400`}
        aria-label={alt}
      >
        <Package className="w-5 h-5" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={pixelSize}
      height={pixelSize}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${dims} shrink-0 object-cover border border-slate-200 bg-slate-100`}
    />
  );
}
