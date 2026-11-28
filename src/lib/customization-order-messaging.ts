export interface CustomizationSummaryInputItem {
  id?: string;
  productName?: string;
  product_name?: string;
  name?: string;
  quantity?: number;
  productType?: string | null;
  customization?: {
    id?: string;
    status?: string | null;
    notes?: string | null;
  } | null;
  themeCustomization?: {
    coverName?: string | null;
    themes?: Array<{ themeName: string }>;
  } | null;
}

export interface CustomizationProductionStage {
  status: string;
  label: string;
  tone: 'warning' | 'info' | 'success' | 'danger' | 'neutral';
  description: string;
}

export interface OrderCustomizationSummary {
  hasCustomItems: boolean;
  hasStandardItems: boolean;
  isMixedOrder: boolean;
  isCustomOnlyOrder: boolean;
  customItems: CustomizationSummaryInputItem[];
  standardItems: CustomizationSummaryInputItem[];
  unfinishedCustomItems: CustomizationSummaryInputItem[];
  completedCustomItems: CustomizationSummaryInputItem[];
  hasUnfinishedCustomizations: boolean;
  queuedCount: number;
  inProductionCount: number;
  completedCount: number;
}

export interface CustomerOrderMessagingOverride {
  bannerTitle: string;
  bannerDescription: string;
  confirmedStepLabel?: string;
  confirmedStepSubtitle?: string;
}

/**
 * Returns customer-friendly production stage metadata for a customization status.
 */
export function getCustomizationProductionStage(
  rawStatus?: string | null
): CustomizationProductionStage {
  const status = (rawStatus || 'pending').toLowerCase();
  switch (status) {
    case 'processing':
      return {
        status,
        label: 'In Production',
        tone: 'info',
        description: 'Our team is actively designing and producing your custom item.',
      };
    case 'completed':
      return {
        status,
        label: 'Ready for Dispatch',
        tone: 'success',
        description: 'Your custom item is finished and ready to be packed for delivery.',
      };
    case 'cancelled':
      return {
        status,
        label: 'Cancelled',
        tone: 'danger',
        description: 'This customization was cancelled.',
      };
    case 'pending':
    default:
      return {
        status: 'pending',
        label: 'Queued for Design',
        tone: 'warning',
        description: 'Your customization details have been received and are queued for production.',
      };
  }
}

/**
 * Determines whether an order line item is a customized item.
 */
export function isCustomizedOrderItem(item: CustomizationSummaryInputItem): boolean {
  return Boolean(
    item.customization ||
      item.themeCustomization ||
      item.productType === 'custom'
  );
}

/**
 * Summarizes standard vs. customized items and customization production progress for an order.
 */
export function summarizeOrderCustomizations(
  items: CustomizationSummaryInputItem[] = []
): OrderCustomizationSummary {
  const customItems: CustomizationSummaryInputItem[] = [];
  const standardItems: CustomizationSummaryInputItem[] = [];
  const unfinishedCustomItems: CustomizationSummaryInputItem[] = [];
  const completedCustomItems: CustomizationSummaryInputItem[] = [];

  let queuedCount = 0;
  let inProductionCount = 0;
  let completedCount = 0;

  for (const item of items) {
    if (isCustomizedOrderItem(item)) {
      customItems.push(item);
      const custStatus = (item.customization?.status || 'pending').toLowerCase();
      if (custStatus === 'completed') {
        completedCustomItems.push(item);
        completedCount += 1;
      } else if (custStatus === 'processing') {
        unfinishedCustomItems.push(item);
        inProductionCount += 1;
      } else if (custStatus !== 'cancelled') {
        unfinishedCustomItems.push(item);
        queuedCount += 1;
      }
    } else {
      standardItems.push(item);
    }
  }

  const hasCustomItems = customItems.length > 0;
  const hasStandardItems = standardItems.length > 0;

  return {
    hasCustomItems,
    hasStandardItems,
    isMixedOrder: hasCustomItems && hasStandardItems,
    isCustomOnlyOrder: hasCustomItems && !hasStandardItems,
    customItems,
    standardItems,
    unfinishedCustomItems,
    completedCustomItems,
    hasUnfinishedCustomizations: unfinishedCustomItems.length > 0,
    queuedCount,
    inProductionCount,
    completedCount,
  };
}

/**
 * Resolves customer-facing timeline banner and step copy overrides for customized or mixed orders.
 * Returns null for standard orders so default timeline copy is preserved.
 */
export function getCustomerOrderMessagingOverride(
  orderStatus: string,
  summary: OrderCustomizationSummary
): CustomerOrderMessagingOverride | null {
  if (!summary.hasCustomItems) {
    return null;
  }

  const normalized = (orderStatus || '').toLowerCase();

  if (normalized === 'cancelled' || normalized === 'refunded' || normalized === 'created') {
    return null;
  }

  if (normalized === 'pending' || normalized === 'confirmed') {
    if (summary.inProductionCount > 0) {
      return {
        bannerTitle: 'In Custom Production',
        bannerDescription: summary.isMixedOrder
          ? 'Your custom items are currently in production. Your ready-to-ship items will be packed alongside them or dispatched per your delivery plan.'
          : 'Our team is actively crafting your customized items. We will notify you as soon as they ship.',
        confirmedStepLabel: 'In Production',
        confirmedStepSubtitle: 'Crafting custom items',
      };
    }

    if (summary.queuedCount > 0) {
      return {
        bannerTitle: 'Queued for Custom Production',
        bannerDescription: summary.isMixedOrder
          ? 'Your order includes custom items queued for production alongside your ready-to-ship items. Production time applies before custom items ship.'
          : 'We have received your customization details and queued your items for production. We will email you once your order ships.',
        confirmedStepLabel: 'Custom Queue',
        confirmedStepSubtitle: 'Queued for design',
      };
    }

    return {
      bannerTitle: 'Custom Items Ready for Dispatch',
      bannerDescription:
        'Your customized items have finished production and are being packed for delivery.',
      confirmedStepLabel: 'Ready to Dispatch',
      confirmedStepSubtitle: 'Custom items finished',
    };
  }

  if (normalized === 'shipped' && summary.hasUnfinishedCustomizations) {
    return {
      bannerTitle: 'Partially Shipped — Custom Items in Production',
      bannerDescription:
        'Your ready-to-ship items are on the way! Your customized items are still in production and will ship separately once finished.',
      confirmedStepLabel: 'In Production',
      confirmedStepSubtitle: 'Custom items in progress',
    };
  }

  if (normalized === 'shipped') {
    return {
      bannerTitle: 'Your Customized Order Is on Its Way!',
      bannerDescription:
        'Your customized items have finished production and your order has been dispatched.',
      confirmedStepLabel: 'Custom Produced',
      confirmedStepSubtitle: 'Production complete',
    };
  }

  return null;
}

/**
 * Builds customization-aware HTML + text messaging for the `order_confirmation` email.
 */
export function buildOrderConfirmationCustomizationMessage(
  summary: OrderCustomizationSummary
): { html: string; text: string } | null {
  if (!summary.hasCustomItems) {
    return null;
  }

  const customNames = summary.customItems
    .map((i) => i.productName || i.product_name || i.name || 'Custom Item')
    .join(', ');

  if (summary.isMixedOrder) {
    return {
      html: `
        <div class="highlight-box" style="background: #fffbeb; border-color: #fde68a; color: #92400e;">
          <strong>Custom Production Notice (Mixed Order):</strong><br/>
          Your order includes customized items (<strong>${customNames}</strong>) alongside ready-to-ship items. Custom items require dedicated design and production time before dispatch. You can track each item's production status anytime on your order page.
        </div>
      `.trim(),
      text: `Custom Production Notice (Mixed Order): Your order includes customized items (${customNames}) alongside ready-to-ship items. Custom items require production time before dispatch. Track production progress on your order page.`,
    };
  }

  return {
    html: `
      <div class="highlight-box" style="background: #fffbeb; border-color: #fde68a; color: #92400e;">
        <strong>Custom Production Notice:</strong><br/>
        Your customized items (<strong>${customNames}</strong>) are now queued for design and production. Because each custom piece is made to order, production time applies before dispatch — we'll email you as soon as it ships.
      </div>
    `.trim(),
    text: `Custom Production Notice: Your customized items (${customNames}) are now queued for design and production. Production time applies before dispatch — we will email you as soon as it ships.`,
  };
}

/**
 * Builds customization-aware HTML + text messaging for the `order_shipped` email.
 */
export function buildOrderShippedCustomizationMessage(
  summary: OrderCustomizationSummary
): { html: string; text: string; isPartialShipment: boolean } | null {
  if (!summary.hasCustomItems) {
    return null;
  }

  if (summary.hasUnfinishedCustomizations) {
    const unfinishedNames = summary.unfinishedCustomItems
      .map((i) => i.productName || i.product_name || i.name || 'Custom Item')
      .join(', ');

    return {
      isPartialShipment: true,
      html: `
        <div class="highlight-box" style="background: #fffbeb; border-color: #fde68a; color: #92400e;">
          <strong>Split Shipment Update:</strong><br/>
          Your ready-to-ship items are on the way! Your customized items (<strong>${unfinishedNames}</strong>) are still in production and will be dispatched once completed.
        </div>
      `.trim(),
      text: `Split Shipment Update: Your ready-to-ship items are on the way! Your customized items (${unfinishedNames}) are still in production and will ship once completed.`,
    };
  }

  return {
    isPartialShipment: false,
    html: `
      <div class="highlight-box" style="background: #ecfdf5; border-color: #a7f3d0; color: #065f46;">
        <strong>Custom Production Complete:</strong><br/>
        All customized items in your order have completed production and are included in this shipment.
      </div>
    `.trim(),
    text: `Custom Production Complete: All customized items in your order have completed production and are included in this shipment.`,
  };
}
