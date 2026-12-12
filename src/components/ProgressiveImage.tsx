import React, { useState, useEffect } from 'react';
import { ImageIcon } from 'lucide-react';
import { cn } from './ui/shadcn';

export interface ProgressiveImageProps {
  src?: string;
  alt: string;
  className?: string;
  containerClassName?: string;
  eager?: boolean;
  fallback?: React.ReactNode;
}

/**
 * ProgressiveImage
 * Renders an image inside a layout-stable container with direct browser loading
 * and a clean fallback UI when the image URL is missing or fails to load.
 */
export const ProgressiveImage: React.FC<ProgressiveImageProps> = ({
  src,
  alt,
  className,
  containerClassName,
  eager = false,
  fallback,
}) => {
  const normalizedSrc = src?.trim() || '';
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [normalizedSrc]);

  const showFallback = !normalizedSrc || hasError;

  return (
    <div
      className={cn(
        'relative overflow-hidden bg-slate-100 dark:bg-slate-800/80',
        containerClassName
      )}
    >
      {showFallback ? (
        fallback ? (
          <div className="w-full h-full">{fallback}</div>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-900">
            <ImageIcon className="h-6 w-6 opacity-50" />
          </div>
        )
      ) : (
        <img
          key={normalizedSrc}
          src={normalizedSrc}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setHasError(true)}
          className={className}
        />
      )}
    </div>
  );
};
