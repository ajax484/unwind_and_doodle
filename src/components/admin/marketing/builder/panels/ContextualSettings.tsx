"use client";

import React, { useState } from "react";
import {
  V1CampaignBlock,
  V1TextBlock,
  V1ImageBlock,
  V1ProductBlock,
  V1ProductGridBlock,
  V1ButtonBlock,
  V1CalloutBlock,
  V1DividerBlock,
  CatalogProductSummary,
  MediaAsset,
  ProductPresentationConfig,
  normalizeProductPresentation,
} from "@/types/marketing-builder";
import { MarketingSegment } from "@/types/marketing";
import TextInput from "@/components/TextInput";
import Select from "@/components/Select";
import Button from "@/components/Button";
import Spinner from "@/components/Spinner";
import { PersonalizationChipInserter } from "../modals/PersonalizationChipInserter";
import { ProductPickerModal } from "../modals/ProductPickerModal";
import { MediaLibraryModal } from "../modals/MediaLibraryModal";
import { ReviewPickerModal } from "../modals/ReviewPickerModal";
import { ProductPresentationInspector } from "./ProductPresentationInspector";
import { formatPrice } from "@/lib/format-utils";
import { stripHtml } from "@/lib/rich-text";

export interface ContextualSettingsProps {
  selectedBlock: V1CampaignBlock | null;
  // Campaign metadata
  name: string;
  subject: string;
  previewText: string;
  senderName: string;
  senderEmail: string;
  replyToEmail?: string;
  defaultReplyToEmail?: string;
  segmentId: string;
  segments: MarketingSegment[];
  loadingSegments: boolean;
  audienceCount: number | null;
  loadingAudience: boolean;
  onUpdateMetadata: (field: string, value: any) => void;
  onUpdateBlock: (
    id: string,
    updates: Partial<V1CampaignBlock["data"]>,
  ) => void;
  onDeselectBlock: () => void;
  onDeleteBlock: (id: string) => void;
}

export function ContextualSettings({
  selectedBlock,
  name,
  subject,
  previewText,
  senderName,
  senderEmail,
  replyToEmail,
  defaultReplyToEmail,
  segmentId,
  segments,
  loadingSegments,
  audienceCount,
  loadingAudience,
  onUpdateMetadata,
  onUpdateBlock,
  onDeselectBlock,
  onDeleteBlock,
}: ContextualSettingsProps) {
  const [isMediaModalOpen, setIsMediaModalOpen] = useState(false);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
  const [activeGridIndex, setActiveGridIndex] = useState<number | null>(null);
  const [productPickerState, setProductPickerState] = useState<{
    isOpen: boolean;
    mode: "single" | "multiple";
  }>({ isOpen: false, mode: "single" });

  // Reset active grid item index if block selection changes
  React.useEffect(() => {
    setActiveGridIndex(null);
  }, [selectedBlock?.id]);

  // --------------------------------------------------------------------------
  // 1. CAMPAIGN / EMAIL SETTINGS (When no block is selected)
  // --------------------------------------------------------------------------
  if (!selectedBlock) {
    return (
      <aside className="w-80 border-l border-border-default bg-bg-surface flex flex-col h-full overflow-hidden shrink-0">
        <div className="p-4 border-b border-border-default flex items-center justify-between shrink-0">
          <h3 className="text-xs font-bold text-text-primary uppercase tracking-wider">
            ⚙️ Campaign Settings
          </h3>
          <span className="text-[11px] text-text-tertiary">Global Setup</span>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Campaign Name */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-text-primary">
              Campaign Name
            </label>
            <TextInput
              placeholder="e.g. For the Girls Launch"
              value={name}
              onChange={(e) => onUpdateMetadata("name", e.target.value)}
            />
            <p className="text-[11px] text-text-tertiary">
              Internal name for your admin dashboard
            </p>
          </div>

          {/* Subject Line */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-text-primary">
              Subject Line
            </label>
            <TextInput
              placeholder="e.g. I made something for the girls 🎀"
              value={subject}
              onChange={(e) => onUpdateMetadata("subject", e.target.value)}
            />
            <PersonalizationChipInserter
              onInsert={(token) =>
                onUpdateMetadata("subject", `${subject} ${token}`.trim())
              }
            />
          </div>

          {/* Preview Text */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-text-primary">
              Preview Snippet
            </label>
            <TextInput
              placeholder="e.g. And yes, your name goes on it."
              value={previewText}
              onChange={(e) => onUpdateMetadata("previewText", e.target.value)}
            />
            <p className="text-[11px] text-text-tertiary">
              Secondary line visible in the recipient&apos;s inbox preview.
            </p>
          </div>

          {/* Target Audience Segment */}
          <div className="space-y-1.5 pt-2 border-t border-border-default/70">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-text-primary">
                Target Audience
              </label>
              {loadingAudience ? (
                <span className="text-[11px] text-text-tertiary flex items-center gap-1">
                  <Spinner size="sm" /> calculating...
                </span>
              ) : audienceCount !== null ? (
                <span className="text-[11px] font-bold text-brand-rose px-1.5 py-0.5 rounded bg-brand-rose/10">
                  {audienceCount.toLocaleString()}{" "}
                  {audienceCount === 1 ? "recipient" : "recipients"}
                </span>
              ) : null}
            </div>

            <Select
              value={segmentId}
              onChange={(e) => onUpdateMetadata("segmentId", e.target.value)}
              disabled={loadingSegments}
            >
              <option value="">Select Audience Segment...</option>
              {segments.map((seg) => (
                <option key={seg.id} value={seg.id}>
                  {seg.name}
                </option>
              ))}
            </Select>
            <p className="text-[11px] text-text-tertiary">
              Only subscribers with confirmed email marketing consent will be
              reached.
            </p>
          </div>

          {/* Sender Identity */}
          <div className="space-y-3 pt-2 border-t border-border-default/70">
            <label className="text-xs font-semibold text-text-primary block">
              Sender Identity
            </label>
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-text-secondary">
                From Name
              </span>
              <TextInput
                placeholder="Unwind & Doodle"
                value={senderName}
                onChange={(e) => onUpdateMetadata("senderName", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-text-secondary">
                From Email
              </span>
              <TextInput
                placeholder="no-reply@unwindanddoodle.com"
                value={senderEmail}
                onChange={(e) =>
                  onUpdateMetadata("senderEmail", e.target.value)
                }
              />
            </div>
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-text-secondary">
                Reply-To Email
              </span>
              <TextInput
                type="email"
                placeholder={defaultReplyToEmail || "Store default (Email Settings)"}
                value={replyToEmail || ""}
                onChange={(e) =>
                  onUpdateMetadata("replyToEmail", e.target.value)
                }
              />
              {defaultReplyToEmail && !replyToEmail && (
                <p className="text-[11px] text-emerald-700">
                  Using store default: {defaultReplyToEmail}
                </p>
              )}
            </div>
          </div>
        </div>
      </aside>
    );
  }

  // --------------------------------------------------------------------------
  // 2. BLOCK-SPECIFIC SETTINGS
  // --------------------------------------------------------------------------
  const blockType = selectedBlock.type;
  const blockData = selectedBlock.data as any;

  return (
    <aside className="w-80 border-l border-border-default bg-bg-surface flex flex-col h-full overflow-hidden shrink-0">
      {/* Header */}
      <div className="p-3.5 border-b border-border-default flex items-center justify-between bg-bg-subtle/30 shrink-0">
        <div>
          <span className="text-[10px] uppercase font-bold text-brand-rose tracking-wider">
            Block Inspector
          </span>
          <h3 className="text-xs font-bold text-text-primary capitalize">
            {blockType} Block
          </h3>
        </div>
        <button
          type="button"
          onClick={onDeselectBlock}
          className="text-xs text-text-tertiary hover:text-text-primary px-2 py-1 rounded hover:bg-bg-subtle"
          title="Done editing block"
        >
          ✕ Close
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* TEXT BLOCK SETTINGS */}
        {blockType === "text" && (
          <>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Text Style
              </label>
              <Select
                value={blockData.style || "body"}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { style: e.target.value as any })
                }
              >
                <option value="heading">Heading (22px Bold)</option>
                <option value="body">Body (15px Standard)</option>
                <option value="small">Small Note (13px Slate)</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Alignment
              </label>
              <div className="grid grid-cols-3 gap-1">
                {(["left", "center", "right"] as const).map((align) => (
                  <button
                    key={align}
                    type="button"
                    onClick={() => onUpdateBlock(selectedBlock.id, { align })}
                    className={`py-1.5 text-xs font-medium rounded-lg border capitalize ${
                      (blockData.align || "left") === align
                        ? "bg-brand-rose text-white border-brand-rose"
                        : "border-border-default bg-white text-text-secondary hover:bg-bg-subtle"
                    }`}
                  >
                    {align}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Content
              </label>
              <textarea
                rows={6}
                value={blockData.content || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { content: e.target.value })
                }
                placeholder="Write your email text here..."
                className="w-full text-xs p-2.5 rounded-xl border border-border-default focus:border-brand-rose focus:ring-1 focus:ring-brand-rose outline-none font-sans leading-relaxed resize-y"
              />
            </div>

            <PersonalizationChipInserter
              onInsert={(token) => {
                const current = blockData.content || "";
                onUpdateBlock(selectedBlock.id, {
                  content: `${current} ${token}`.trim(),
                });
              }}
            />
          </>
        )}

        {/* IMAGE BLOCK SETTINGS */}
        {blockType === "image" && (
          <>
            {/* Image Preview & Media Picker Trigger */}
            <div className="p-3 rounded-xl bg-bg-subtle border border-border-default space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-text-primary">
                  Media Asset
                </span>
                {blockData.url ? (
                  <span className="text-[10px] text-status-success-accent font-semibold">
                    Attached ✓
                  </span>
                ) : (
                  <span className="text-[10px] text-text-tertiary">
                    No image selected
                  </span>
                )}
              </div>

              {blockData.url && (
                <div className="w-full h-32 rounded-lg bg-white border border-border-default overflow-hidden flex items-center justify-center p-1">
                  <img
                    src={blockData.url}
                    alt={blockData.altText || blockData.alt || "Preview"}
                    className="w-full h-full object-contain"
                  />
                </div>
              )}

              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsMediaModalOpen(true)}
                className="w-full text-xs font-bold"
              >
                {blockData.url
                  ? "🔄 Replace Image from Media Library"
                  : "🖼️ Choose from Media Library / Upload"}
              </Button>
            </div>

            {/* Width Toggle: Full vs Constrained */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Image Width
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBlock(selectedBlock.id, { width: "full" })
                  }
                  className={`py-1.5 text-xs font-medium rounded-lg border ${
                    (blockData.width || "full") === "full"
                      ? "bg-brand-rose text-white border-brand-rose font-bold"
                      : "border-border-default bg-white text-text-secondary hover:bg-bg-subtle"
                  }`}
                >
                  Full Width (100%)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBlock(selectedBlock.id, { width: "constrained" })
                  }
                  className={`py-1.5 text-xs font-medium rounded-lg border ${
                    blockData.width === "constrained"
                      ? "bg-brand-rose text-white border-brand-rose font-bold"
                      : "border-border-default bg-white text-text-secondary hover:bg-bg-subtle"
                  }`}
                >
                  Constrained (360px)
                </button>
              </div>
            </div>

            {/* Alignment */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Alignment
              </label>
              <div className="grid grid-cols-3 gap-1">
                {(["left", "center", "right"] as const).map((align) => (
                  <button
                    key={align}
                    type="button"
                    onClick={() => onUpdateBlock(selectedBlock.id, { align })}
                    className={`py-1.5 text-xs font-medium rounded-lg border capitalize ${
                      (blockData.align || "center") === align
                        ? "bg-brand-rose text-white border-brand-rose"
                        : "border-border-default bg-white text-text-secondary hover:bg-bg-subtle"
                    }`}
                  >
                    {align}
                  </button>
                ))}
              </div>
            </div>

            {/* Alt Text */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Alt Text (Accessibility)
              </label>
              <TextInput
                placeholder="Descriptive text for email readers"
                value={blockData.altText || blockData.alt || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, {
                    altText: e.target.value,
                    alt: e.target.value,
                  })
                }
              />
            </div>

            {/* Link URL */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Link Destination (Optional)
              </label>
              <TextInput
                placeholder="https://... when clicked"
                value={blockData.linkUrl || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { linkUrl: e.target.value })
                }
              />
            </div>

            {/* Caption */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Caption (Optional)
              </label>
              <TextInput
                placeholder="Photo caption underneath"
                value={blockData.caption || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { caption: e.target.value })
                }
              />
            </div>

            {/* Direct Image URL fallback */}
            <div className="space-y-1.5 pt-1">
              <label className="text-[11px] font-medium text-text-tertiary">
                Direct Image URL
              </label>
              <TextInput
                placeholder="https://... direct image link"
                value={blockData.url || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { url: e.target.value })
                }
              />
            </div>
          </>
        )}

        {/* PRODUCT BLOCK SETTINGS */}
        {blockType === "product" && (
          <ProductPresentationInspector
            presentation={blockData}
            onChange={(updated) => onUpdateBlock(selectedBlock.id, updated)}
            onChangeProductClick={() =>
              setProductPickerState({ isOpen: true, mode: "single" })
            }
            isGridItem={false}
          />
        )}

        {/* PRODUCT GRID SETTINGS */}
        {blockType === "product_grid" && (
          <>
            {activeGridIndex !== null && blockData.products?.[activeGridIndex] ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-border-default">
                  <button
                    type="button"
                    onClick={() => setActiveGridIndex(null)}
                    className="text-xs text-brand-rose font-bold hover:underline flex items-center gap-1"
                  >
                    ← Back to Products List
                  </button>
                  <span className="text-[11px] text-text-tertiary">
                    Item {activeGridIndex + 1} of {(blockData.products || []).length}
                  </span>
                </div>

                <ProductPresentationInspector
                  presentation={blockData.products[activeGridIndex]}
                  onChange={(updatedItem) => {
                    const next = [...(blockData.products || [])];
                    next[activeGridIndex] = updatedItem;
                    onUpdateBlock(selectedBlock.id, { products: next });
                  }}
                  isGridItem={true}
                />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-text-primary">
                    Grid Heading
                  </label>
                  <TextInput
                    placeholder="e.g. Community Favorites"
                    value={blockData.heading || ""}
                    onChange={(e) =>
                      onUpdateBlock(selectedBlock.id, { heading: e.target.value })
                    }
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-text-primary">
                      Grid Products ({(blockData.products || []).length})
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setProductPickerState({ isOpen: true, mode: "multiple" })
                      }
                      className="text-xs text-brand-rose font-bold hover:underline"
                    >
                      + Add Products
                    </button>
                  </div>

                  {(blockData.products || []).length === 0 ? (
                    <div className="p-4 border border-dashed border-border-default rounded-xl text-center text-xs text-text-tertiary bg-bg-subtle/30 space-y-2">
                      <p>No products in grid yet.</p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setProductPickerState({ isOpen: true, mode: "multiple" })
                        }
                        className="text-xs"
                      >
                        🎨 Select from Catalog
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {(blockData.products || []).map((rawItem: any, idx: number) => {
                        const item = normalizeProductPresentation(rawItem);
                        const itemImg = item.image?.url || item._catalogSnapshot?.imageUrl;
                        const itemTitle = item.title?.text || item._catalogSnapshot?.title || "Product";
                        const itemPrice = item._catalogSnapshot?.price ?? 0;

                        return (
                          <div
                            key={item.productId || idx}
                            className="p-2.5 rounded-xl border border-border-default bg-bg-surface hover:bg-bg-subtle/40 transition-colors flex items-center justify-between gap-2.5"
                          >
                            {/* Thumbnail */}
                            <div className="w-10 h-10 rounded-lg bg-bg-subtle border border-border-default overflow-hidden flex-shrink-0 flex items-center justify-center">
                              {itemImg ? (
                                <img
                                  src={itemImg}
                                  alt={itemTitle}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <span className="text-xs opacity-40">🎨</span>
                              )}
                            </div>

                            {/* Info */}
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-semibold text-text-primary truncate">
                                {itemTitle}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-text-secondary">
                                <span className="font-bold text-brand-rose">
                                  {formatPrice(itemPrice)}
                                </span>
                                {item.badge?.visible && item.badge?.text && (
                                  <span className="px-1 py-0.2 rounded bg-brand-rose/10 text-brand-rose text-[9px] font-bold">
                                    {item.badge.text}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Actions */}
                            <div className="flex items-center gap-1">
                              {/* Move Up */}
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => {
                                  if (idx === 0) return;
                                  const next = [...(blockData.products || [])];
                                  const temp = next[idx - 1];
                                  next[idx - 1] = next[idx];
                                  next[idx] = temp;
                                  onUpdateBlock(selectedBlock.id, { products: next });
                                }}
                                className="p-1 text-text-tertiary hover:text-text-primary disabled:opacity-20 text-xs rounded hover:bg-bg-subtle"
                                title="Move up"
                              >
                                ↑
                              </button>

                              {/* Move Down */}
                              <button
                                type="button"
                                disabled={idx === (blockData.products || []).length - 1}
                                onClick={() => {
                                  if (idx === (blockData.products || []).length - 1) return;
                                  const next = [...(blockData.products || [])];
                                  const temp = next[idx + 1];
                                  next[idx + 1] = next[idx];
                                  next[idx] = temp;
                                  onUpdateBlock(selectedBlock.id, { products: next });
                                }}
                                className="p-1 text-text-tertiary hover:text-text-primary disabled:opacity-20 text-xs rounded hover:bg-bg-subtle"
                                title="Move down"
                              >
                                ↓
                              </button>

                              {/* Configure / Edit Presentation */}
                              <button
                                type="button"
                                onClick={() => setActiveGridIndex(idx)}
                                className="p-1 px-1.5 text-xs font-bold text-brand-rose bg-brand-rose/10 hover:bg-brand-rose/20 rounded-md"
                                title="Customize presentation"
                              >
                                ✎ Edit
                              </button>

                              {/* Remove */}
                              <button
                                type="button"
                                onClick={() => {
                                  const next = [...(blockData.products || [])];
                                  next.splice(idx, 1);
                                  onUpdateBlock(selectedBlock.id, { products: next });
                                  if (activeGridIndex === idx) {
                                    setActiveGridIndex(null);
                                  }
                                }}
                                className="p-1 text-text-tertiary hover:text-status-danger-accent text-xs rounded hover:bg-bg-subtle"
                                title="Remove item"
                              >
                                ✕
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* BUTTON BLOCK SETTINGS */}
        {blockType === "button" && (
          <>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Button Text
              </label>
              <TextInput
                placeholder="e.g. Shop Now 🎀"
                value={blockData.text || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { text: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Destination URL
              </label>
              <TextInput
                placeholder="https://... or /products/..."
                value={blockData.url || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { url: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Style Variant
              </label>
              <Select
                value={blockData.style || "rose"}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { style: e.target.value as any })
                }
              >
                <option value="rose">Brand Rose (Primary Action)</option>
                <option value="blue">Brand Blue (Secondary Action)</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Alignment
              </label>
              <div className="grid grid-cols-3 gap-1">
                {(["left", "center", "right"] as const).map((align) => (
                  <button
                    key={align}
                    type="button"
                    onClick={() => onUpdateBlock(selectedBlock.id, { align })}
                    className={`py-1.5 text-xs font-medium rounded-lg border capitalize ${
                      (blockData.align || "center") === align
                        ? "bg-brand-rose text-white border-brand-rose"
                        : "border-border-default bg-white text-text-secondary hover:bg-bg-subtle"
                    }`}
                  >
                    {align}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* CALLOUT BLOCK SETTINGS */}
        {blockType === "callout" && (
          <>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Theme Variant
              </label>
              <Select
                value={blockData.variant || "rose"}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { variant: e.target.value as any })
                }
              >
                <option value="rose">Rose (Highlight / Announcement)</option>
                <option value="blue">Blue (Reflection / Story)</option>
                <option value="cream">Cream (Minimal / Neutral)</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Title (Optional)
              </label>
              <TextInput
                placeholder="e.g. Personalized Cover Edition ♡"
                value={blockData.title || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { title: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Message
              </label>
              <textarea
                rows={4}
                value={blockData.message || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { message: e.target.value })
                }
                placeholder="Callout note or quote..."
                className="w-full text-xs p-2.5 rounded-xl border border-border-default focus:border-brand-rose outline-none leading-relaxed"
              />
            </div>

            <PersonalizationChipInserter
              onInsert={(token) => {
                const current = blockData.message || "";
                onUpdateBlock(selectedBlock.id, {
                  message: `${current} ${token}`.trim(),
                });
              }}
            />
          </>
        )}

        {/* REVIEW BLOCK SETTINGS */}
        {blockType === "review" && (
          <div className="space-y-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsReviewModalOpen(true)}
              className="w-full"
            >
              ⭐ Pick Approved Review
            </Button>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Star Rating
              </label>
              <Select
                value={String(blockData.rating ?? 5)}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { rating: Number(e.target.value) } as any)
                }
              >
                <option value="5">★★★★★ (5 Stars)</option>
                <option value="4">★★★★☆ (4 Stars)</option>
                <option value="3">★★★☆☆ (3 Stars)</option>
                <option value="2">★★☆☆☆ (2 Stars)</option>
                <option value="1">★☆☆☆☆ (1 Star)</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Headline (Optional)
              </label>
              <TextInput
                placeholder="e.g. Best way to unwind after work"
                value={blockData.title || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { title: e.target.value } as any)
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Review Quote
              </label>
              <textarea
                rows={4}
                className="w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand-rose"
                placeholder="Customer review text..."
                value={blockData.quote || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { quote: e.target.value } as any)
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Customer Name
              </label>
              <TextInput
                placeholder="e.g. Amina B."
                value={blockData.authorName || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { authorName: e.target.value } as any)
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Product Name (Optional)
              </label>
              <TextInput
                placeholder="e.g. The Unwind Kit"
                value={blockData.productName || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { productName: e.target.value } as any)
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Card Style
              </label>
              <Select
                value={blockData.style || "card"}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { style: e.target.value } as any)
                }
              >
                <option value="card">Warm Cream Card</option>
                <option value="rose">Soft Rose Highlight</option>
                <option value="minimal">Clean White</option>
              </Select>
            </div>

            <label className="flex items-center gap-2 text-xs text-text-primary cursor-pointer">
              <input
                type="checkbox"
                checked={blockData.verifiedBuyer !== false}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { verifiedBuyer: e.target.checked } as any)
                }
                className="rounded border-border-default"
              />
              <span>Show Verified Buyer badge</span>
            </label>
          </div>
        )}

        {/* REVIEW REQUEST BLOCK SETTINGS */}
        {blockType === "review_request" && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Heading
              </label>
              <TextInput
                placeholder="How was your order, {{first_name}}?"
                value={blockData.heading || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { heading: e.target.value } as any)
                }
              />
              <PersonalizationChipInserter
                onInsert={(token) =>
                  onUpdateBlock(selectedBlock.id, {
                    heading: `${blockData.heading || ""}${token}`,
                  } as any)
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Message
              </label>
              <textarea
                rows={4}
                className="w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand-rose"
                placeholder="We would love to hear how you are enjoying your Unwind & Doodle pieces..."
                value={blockData.body || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { body: e.target.value } as any)
                }
              />
              <PersonalizationChipInserter
                onInsert={(token) =>
                  onUpdateBlock(selectedBlock.id, {
                    body: `${blockData.body || ""}${token}`,
                  } as any)
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                CTA Button Text
              </label>
              <TextInput
                placeholder="Leave a Review"
                value={blockData.ctaText || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { ctaText: e.target.value } as any)
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Card Style
              </label>
              <Select
                value={blockData.style || "rose"}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { style: e.target.value } as any)
                }
              >
                <option value="rose">Soft Rose Highlight</option>
                <option value="card">Warm Cream Card</option>
                <option value="minimal">Clean White</option>
              </Select>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-xs text-text-primary cursor-pointer">
                <input
                  type="checkbox"
                  checked={blockData.showInteractiveStars !== false}
                  onChange={(e) =>
                    onUpdateBlock(selectedBlock.id, {
                      showInteractiveStars: e.target.checked,
                    } as any)
                  }
                  className="rounded border-border-default"
                />
                <span>Show clickable 5-star rating row</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-text-primary cursor-pointer">
                <input
                  type="checkbox"
                  checked={blockData.showOrderItem !== false}
                  onChange={(e) =>
                    onUpdateBlock(selectedBlock.id, {
                      showOrderItem: e.target.checked,
                    } as any)
                  }
                  className="rounded border-border-default"
                />
                <span>Show purchased item preview</span>
              </label>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-border-default">
              <label className="text-xs font-semibold text-text-primary">
                When No Order Context Exists
              </label>
              <Select
                value={blockData.noOrderBehavior || "fallback_orders_page"}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, {
                    noOrderBehavior: e.target.value,
                  } as any)
                }
              >
                <option value="fallback_orders_page">
                  Show generic fallback link
                </option>
                <option value="hide">Hide block</option>
              </Select>
              <p className="text-[11px] text-text-tertiary">
                Used for broadcast campaigns without a specific order trigger.
              </p>
            </div>

            {(blockData.noOrderBehavior || "fallback_orders_page") !== "hide" && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text-primary">
                  Fallback URL
                </label>
                <TextInput
                  placeholder="/account/orders"
                  value={blockData.fallbackUrl || ""}
                  onChange={(e) =>
                    onUpdateBlock(selectedBlock.id, {
                      fallbackUrl: e.target.value,
                    } as any)
                  }
                />
              </div>
            )}
          </div>
        )}

        {/* DYNAMIC CART / ORDER ITEMS BLOCK SETTINGS */}
        {blockType === "dynamic_items" && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Data Source
              </label>
              <Select
                value={blockData.source || "abandoned_cart"}
                onChange={(e) => {
                  const nextSource = e.target.value as "abandoned_cart" | "order_items";
                  onUpdateBlock(selectedBlock.id, {
                    source: nextSource,
                    heading:
                      nextSource === "abandoned_cart"
                        ? "Items you left behind"
                        : "What you ordered",
                    ctaText:
                      nextSource === "abandoned_cart"
                        ? "Return to your cart"
                        : "View your order",
                  } as any);
                }}
              >
                <option value="abandoned_cart">Abandoned Cart Items</option>
                <option value="order_items">Order Items (Post-Purchase)</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Section Heading
              </label>
              <TextInput
                placeholder="Items you left behind"
                value={blockData.heading || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { heading: e.target.value } as any)
                }
              />
            </div>

            <div className="space-y-2 pt-1">
              <span className="text-xs font-semibold text-text-primary block">
                Visible Fields
              </span>
              {[
                { key: "showImage", label: "Product photos" },
                { key: "showQuantity", label: "Quantities" },
                { key: "showPrice", label: "Prices" },
                { key: "showSubtotal", label: "Subtotal row" },
                { key: "showCta", label: "Action button" },
              ].map((opt) => (
                <label key={opt.key} className="flex items-center gap-2 text-xs text-text-primary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={blockData[opt.key] !== false}
                    onChange={(e) =>
                      onUpdateBlock(selectedBlock.id, { [opt.key]: e.target.checked } as any)
                    }
                    className="rounded border-border-default"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>

            {blockData.showCta !== false && (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-text-primary">
                    Button Label
                  </label>
                  <TextInput
                    placeholder="Return to your cart"
                    value={blockData.ctaText || ""}
                    onChange={(e) =>
                      onUpdateBlock(selectedBlock.id, { ctaText: e.target.value } as any)
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-text-primary">
                    Custom Button URL (Optional)
                  </label>
                  <TextInput
                    placeholder="Leave blank for automatic cart/order link"
                    value={blockData.ctaUrl || ""}
                    onChange={(e) =>
                      onUpdateBlock(selectedBlock.id, { ctaUrl: e.target.value } as any)
                    }
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary">
                Empty Fallback Text (Optional)
              </label>
              <TextInput
                placeholder="Hide block if customer has no items"
                value={blockData.emptyFallbackText || ""}
                onChange={(e) =>
                  onUpdateBlock(selectedBlock.id, { emptyFallbackText: e.target.value } as any)
                }
              />
            </div>
          </div>
        )}

        {/* DIVIDER BLOCK SETTINGS */}
        {blockType === "divider" && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-text-primary">
              Vertical Spacing
            </label>
            <Select
              value={blockData.spacing || "md"}
              onChange={(e) =>
                onUpdateBlock(selectedBlock.id, { spacing: e.target.value as any })
              }
            >
              <option value="sm">Small (16px)</option>
              <option value="md">Medium (24px)</option>
              <option value="lg">Large (36px)</option>
            </Select>
          </div>
        )}

        {/* DELETE BLOCK CTA */}
        <div className="pt-4 border-t border-border-default">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onDeleteBlock(selectedBlock.id)}
            className="w-full text-status-danger-accent border-status-danger-accent/30 hover:bg-status-danger-bg"
          >
            🗑️ Delete Block
          </Button>
        </div>
      </div>

      {/* Product Picker Modal */}
      {productPickerState.isOpen && (
        <ProductPickerModal
          isOpen={productPickerState.isOpen}
          mode={productPickerState.mode}
          initialSelectedIds={
            productPickerState.mode === "single"
              ? blockData.productId
                ? [blockData.productId]
                : []
              : (blockData.products || []).map((p: any) => p.productId)
          }
          onSelect={(selected: CatalogProductSummary[]) => {
            if (productPickerState.mode === "single" && selected[0]) {
              const p = selected[0];
              const primaryImg =
                p.images?.find((img) => img.isPrimary) || p.images?.[0];
              onUpdateBlock(selectedBlock.id, {
                productId: p.id,
                image: {
                  imageId: primaryImg?.id,
                  url: primaryImg?.url || p.imageUrl || "",
                },
                badge: {
                  visible: Boolean(p.badge),
                  text: p.badge || "",
                },
                title: {
                  visible: true,
                  text: p.title,
                },
                description: {
                  visible: true,
                  text: stripHtml(p.description || ""),
                },
                price: {
                  visible: true,
                },
                cta: {
                  visible: true,
                  text: "Shop now",
                  destination: { type: "product" },
                },
                _catalogSnapshot: {
                  title: p.title,
                  price: p.price,
                  slug: p.slug,
                  imageUrl: p.imageUrl,
                  images: p.images,
                  description: stripHtml(p.description || ""),
                },
              });
            } else if (productPickerState.mode === "multiple") {
              const currentProducts = blockData.products || [];
              const existingMap = new Map(
                currentProducts.map((item: any) => [item.productId, item])
              );
              const updatedProducts = selected.map((p) => {
                const existing = existingMap.get(p.id) as any;
                if (existing) {
                  return {
                    ...existing,
                    _catalogSnapshot: {
                      title: p.title,
                      price: p.price,
                      slug: p.slug,
                      imageUrl: p.imageUrl,
                      images: p.images,
                      description: stripHtml(p.description || ""),
                    },
                  };
                }
                const primaryImg =
                  p.images?.find((img) => img.isPrimary) || p.images?.[0];
                return {
                  productId: p.id,
                  image: {
                    imageId: primaryImg?.id,
                    url: primaryImg?.url || p.imageUrl || "",
                  },
                  badge: {
                    visible: Boolean(p.badge),
                    text: p.badge || "",
                  },
                  title: {
                    visible: true,
                    text: p.title,
                  },
                  description: {
                    visible: false,
                    text: stripHtml(p.description || ""),
                  },
                  price: {
                    visible: true,
                  },
                  cta: {
                    visible: true,
                    text: "Shop now",
                    destination: { type: "product" },
                  },
                  _catalogSnapshot: {
                    title: p.title,
                    price: p.price,
                    slug: p.slug,
                    imageUrl: p.imageUrl,
                    images: p.images,
                    description: stripHtml(p.description || ""),
                  },
                };
              });
              onUpdateBlock(selectedBlock.id, {
                products: updatedProducts,
              });
            }
          }}
          onClose={() =>
            setProductPickerState({ isOpen: false, mode: "single" })
          }
        />
      )}

      {/* Media Library Modal */}
      {isMediaModalOpen && (
        <MediaLibraryModal
          isOpen={isMediaModalOpen}
          onSelectMedia={(asset: MediaAsset) => {
            if (selectedBlock) {
              onUpdateBlock(selectedBlock.id, {
                mediaId: asset.id,
                url: asset.url,
                altText: blockData.altText || asset.altText,
                alt: blockData.alt || asset.altText,
              });
            }
          }}
          onClose={() => setIsMediaModalOpen(false)}
        />
      )}

      {/* Approved Review Picker Modal */}
      {isReviewModalOpen && (
        <ReviewPickerModal
          isOpen={isReviewModalOpen}
          onSelect={(review) => {
            if (selectedBlock) {
              onUpdateBlock(selectedBlock.id, {
                reviewId: review.id,
                rating: review.rating,
                title: review.title || "",
                quote: review.body || "",
                authorName: review.authorName,
                productName: review.productName || "",
                productUrl: review.productSlug ? `/products/${review.productSlug}` : "",
                verifiedBuyer: review.verifiedBuyer,
              } as any);
            }
          }}
          onClose={() => setIsReviewModalOpen(false)}
        />
      )}
    </aside>
  );
}
