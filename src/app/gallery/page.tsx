'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { GallerySubmissionItem } from '@/types/gallery';
import { toast } from 'sonner';

interface ProductOption {
  id: string;
  name: string;
  slug: string;
}

export default function ColoredByYouGalleryPage() {
  const [submissions, setSubmissions] = useState<GallerySubmissionItem[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  // Submission Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [caption, setCaption] = useState('');
  const [productId, setProductId] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [storagePath, setStoragePath] = useState('');
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadGallery = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      params.set('includeProducts', 'true');
      if (selectedProductId !== 'all') {
        params.set('productId', selectedProductId);
      }
      const res = await fetch(`/api/gallery?${params.toString()}`);
      const json = await res.json();
      if (res.ok && json.success) {
        setSubmissions(json.data.submissions || []);
        if (json.data.products) {
          setProducts(json.data.products);
        }
      }
    } catch {
      // ignore load failure
    } finally {
      setLoading(false);
    }
  }, [selectedProductId]);

  useEffect(() => {
    loadGallery();
  }, [loadGallery]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploading(true);
      setFormError(null);
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/gallery/upload', {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to upload image');
      }
      setImageUrl(json.data.imageUrl);
      setStoragePath(json.data.storagePath || '');
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to upload image');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageUrl) {
      setFormError('Please upload a photo of your colored page.');
      return;
    }
    if (!firstName.trim()) {
      setFormError('Please enter your first name.');
      return;
    }
    if (!permissionGranted) {
      setFormError('Please confirm permission to display your photo.');
      return;
    }

    try {
      setSubmitting(true);
      setFormError(null);
      const res = await fetch('/api/gallery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: firstName.trim(),
          caption: caption.trim() || null,
          productId: productId || null,
          imageUrl,
          storagePath: storagePath || null,
          permissionGranted: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to submit artwork');
      }

      toast.success('Thank you! Your colored page has been submitted for review.');
      setIsModalOpen(false);
      setFirstName('');
      setCaption('');
      setProductId('');
      setImageUrl('');
      setStoragePath('');
      setPermissionGranted(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to submit artwork');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border-default pb-6">
        <h1 className="text-3xl sm:text-4xl font-bold font-heading text-text-primary">
          Colored by You
        </h1>

        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setIsModalOpen(true);
          }}
          className="btn-rose text-xs sm:text-sm !px-5 !py-2.5 cursor-pointer self-start sm:self-auto"
        >
          Share Your Page
        </button>
      </div>

      {/* Product Filter */}
      {products.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedProductId('all')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              selectedProductId === 'all'
                ? 'bg-brand-rose text-white'
                : 'bg-bg-subtle text-text-secondary hover:text-text-primary border border-border-default'
            }`}
          >
            All Books
          </button>
          {products.slice(0, 12).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedProductId(p.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                selectedProductId === p.id
                  ? 'bg-brand-rose text-white'
                  : 'bg-bg-subtle text-text-secondary hover:text-text-primary border border-border-default'
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>
      )}

      {/* Gallery Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="aspect-[4/5] rounded-3xl bg-bg-subtle animate-pulse border border-border-default"
            />
          ))}
        </div>
      ) : submissions.length === 0 ? (
        <div className="card-soft p-16 text-center bg-white border border-border-default space-y-4">
          <span className="text-4xl block">🎨</span>
          <h2 className="text-lg font-bold font-heading text-text-primary">
            No colored pages yet
          </h2>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="btn-rose text-xs !px-5 !py-2.5 cursor-pointer"
          >
            Share Your Page
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {submissions.map((item) => (
            <article
              key={item.id}
              className="bg-white rounded-3xl border border-border-default overflow-hidden shadow-xs hover:shadow-md transition-shadow flex flex-col"
            >
              <div className="aspect-[4/5] bg-bg-subtle overflow-hidden">
                <img
                  src={item.imageUrl}
                  alt={item.caption || `Colored by ${item.firstName}`}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="p-5 space-y-2 flex-1 flex flex-col justify-between">
                {item.caption && (
                  <p className="text-sm text-text-primary leading-relaxed">
                    &ldquo;{item.caption}&rdquo;
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-default/60 text-xs">
                  <span className="font-heading font-bold text-text-primary">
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

      {/* Submit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-border-default max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold font-heading text-text-primary">
                Share Your Colored Page
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-text-tertiary hover:text-text-primary p-1 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-text-primary mb-1">
                  Photo <span className="text-status-danger-accent">*</span>
                </label>
                {imageUrl ? (
                  <div className="relative rounded-2xl overflow-hidden border border-border-default aspect-[4/3] bg-bg-subtle">
                    <img
                      src={imageUrl}
                      alt="Uploaded preview"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setImageUrl('');
                        setStoragePath('');
                      }}
                      className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-slate-900/75 text-white text-xs font-semibold cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-border-default rounded-2xl p-6 text-center cursor-pointer hover:border-brand-rose transition-colors bg-bg-subtle/40">
                    <span className="text-2xl mb-1">📷</span>
                    <span className="text-xs font-semibold text-text-primary">
                      {uploading ? 'Uploading...' : 'Upload JPEG, PNG, or WebP (max 5MB)'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleFileChange}
                      disabled={uploading}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-text-primary mb-1">
                  First Name <span className="text-status-danger-accent">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  placeholder="First name only"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-border-default focus:outline-hidden focus:border-brand-rose bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-text-primary mb-1">
                  Book / Product (Optional)
                </label>
                <select
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-border-default focus:outline-hidden focus:border-brand-rose bg-white"
                >
                  <option value="">Select a product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-text-primary mb-1">
                  Caption (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  placeholder="Share a quick note about your page..."
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-border-default focus:outline-hidden focus:border-brand-rose bg-white resize-none"
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={permissionGranted}
                  onChange={(e) => setPermissionGranted(e.target.checked)}
                  className="mt-0.5 rounded border-border-default text-brand-rose focus:ring-brand-rose"
                />
                <span>
                  I confirm this is my photo and grant Unwind &amp; Doodle permission to display it in the{' '}
                  <strong className="text-text-primary">Colored by You</strong> gallery with my first name only.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-border-default text-text-secondary hover:bg-bg-subtle text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploading || !imageUrl || !permissionGranted}
                  className="btn-rose text-xs !px-4 !py-2 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Submitting...' : 'Submit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
