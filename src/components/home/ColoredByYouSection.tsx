'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { GallerySubmissionItem } from '@/types/gallery';
import { ColoredByYouCopy, DEFAULT_HOMEPAGE_CONFIG } from '@/types/homepage-settings';

export interface ColoredByYouSectionProps {
  submissions: GallerySubmissionItem[];
  copy?: Partial<ColoredByYouCopy>;
}

export default function ColoredByYouSection({
  submissions,
  copy,
}: ColoredByYouSectionProps) {
  const c = { ...DEFAULT_HOMEPAGE_CONFIG.copy.colored_by_you, ...copy };
  const [selectedItem, setSelectedItem] = useState<GallerySubmissionItem | null>(null);

  useEffect(() => {
    if (!selectedItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedItem]);

  return (
    <section className="w-full bg-white py-16 sm:py-24 lg:py-28 border-b border-border-default">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10 pb-4 border-b border-border-default">
          <div>
            {c.eyebrow && (
              <span className="text-xs font-heading font-semibold uppercase tracking-wider text-brand-rose block mb-1">
                {c.eyebrow}
              </span>
            )}
            <h2 className="font-heading text-3xl sm:text-4xl font-bold text-text-primary">
              {c.title}
            </h2>
          </div>

          <Link
            href={c.ctaHref || '/gallery'}
            className="text-xs sm:text-sm font-heading font-semibold text-action-primary hover:text-action-primary-hover transition-colors flex items-center gap-1 self-start sm:self-auto"
          >
            <span>{c.ctaLabel}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>

        {submissions.length === 0 ? (
          <div className="p-10 sm:p-12 text-center bg-bg-subtle border border-border-default rounded-3xl max-w-md mx-auto space-y-4">
            <span className="text-3xl block" aria-hidden="true">
              🎨
            </span>
            <h3 className="font-heading font-bold text-lg text-text-primary">
              {c.emptyPromptTitle}
            </h3>
            <Link
              href={c.ctaHref || '/gallery'}
              className="btn-rose text-xs inline-block !px-5 !py-2.5"
            >
              {c.emptyCtaLabel}
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
            {submissions.map((item) => (
              <article
                key={item.id}
                className="group bg-white rounded-3xl border border-border-default overflow-hidden shadow-xs hover:shadow-md transition-shadow flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setSelectedItem(item)}
                  className="aspect-[4/5] w-full bg-bg-subtle overflow-hidden cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-rose"
                  aria-label={`Preview artwork colored by ${item.firstName}`}
                >
                  <img
                    src={item.imageUrl}
                    alt={item.caption || `Colored by ${item.firstName}`}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    loading="lazy"
                  />
                </button>

                <div className="p-4 sm:p-5 space-y-2 flex-1 flex flex-col justify-between">
                  {item.caption && (
                    <p className="text-xs sm:text-sm text-text-primary leading-relaxed line-clamp-2">
                      &ldquo;{item.caption}&rdquo;
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-default/60 text-xs">
                    <span className="font-heading font-bold text-text-primary truncate">
                      Colored by {item.firstName}
                    </span>
                    {item.productName && item.productSlug && (
                      <Link
                        href={`/products/${item.productSlug}`}
                        className="text-brand-rose font-semibold hover:underline truncate max-w-[55%]"
                      >
                        {item.productName}
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        <div className="text-center mt-10 sm:hidden">
          <Link href={c.ctaHref || '/gallery'} className="btn-outline w-full text-xs">
            {c.ctaLabel} →
          </Link>
        </div>
      </div>

      {/* Quick Preview Modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Artwork colored by ${selectedItem.firstName}`}
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="bg-white rounded-3xl border border-border-default max-w-2xl w-full overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-bg-subtle flex items-center justify-center max-h-[65vh] overflow-hidden">
              <img
                src={selectedItem.imageUrl}
                alt={selectedItem.caption || `Colored by ${selectedItem.firstName}`}
                className="w-full max-h-[65vh] object-contain"
              />
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Close preview"
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-text-primary border border-border-default flex items-center justify-center text-sm font-bold shadow-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-3">
              {selectedItem.caption && (
                <p className="text-sm text-text-primary leading-relaxed">
                  &ldquo;{selectedItem.caption}&rdquo;
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border-default/60 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-heading font-bold text-text-primary">
                    Colored by {selectedItem.firstName}
                  </span>
                  {selectedItem.productName && selectedItem.productSlug && (
                    <>
                      <span className="text-text-secondary" aria-hidden="true">
                        ·
                      </span>
                      <Link
                        href={`/products/${selectedItem.productSlug}`}
                        className="text-brand-rose font-semibold hover:underline"
                      >
                        {selectedItem.productName}
                      </Link>
                    </>
                  )}
                </div>

                <Link
                  href={c.ctaHref || '/gallery'}
                  className="font-heading font-semibold text-action-primary hover:text-action-primary-hover transition-colors"
                >
                  {c.ctaLabel} →
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
