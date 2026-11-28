import { describe, it, expect } from 'vitest';
import {
  getCustomizationProductionStage,
  summarizeOrderCustomizations,
  getCustomerOrderMessagingOverride,
  buildOrderConfirmationCustomizationMessage,
  buildOrderShippedCustomizationMessage,
} from '@/lib/customization-order-messaging';
import { renderDefaultEmail } from '@/services/service-email.service';

describe('Customized Order Customer Messaging (STK-3)', () => {
  it('maps customization statuses to customer-friendly production stages', () => {
    expect(getCustomizationProductionStage('pending').label).toBe('Queued for Design');
    expect(getCustomizationProductionStage('processing').label).toBe('In Production');
    expect(getCustomizationProductionStage('completed').label).toBe('Ready for Dispatch');
    expect(getCustomizationProductionStage('cancelled').label).toBe('Cancelled');
  });

  it('classifies standard, custom-only, and mixed orders accurately', () => {
    const standardOnly = summarizeOrderCustomizations([
      { productName: 'Calm Coloring Book', quantity: 1 },
    ]);
    expect(standardOnly.hasCustomItems).toBe(false);
    expect(standardOnly.isMixedOrder).toBe(false);
    expect(standardOnly.hasUnfinishedCustomizations).toBe(false);

    const mixed = summarizeOrderCustomizations([
      { productName: 'Calm Coloring Book', quantity: 1 },
      {
        productName: 'Custom Portrait Book',
        quantity: 1,
        customization: { status: 'processing', notes: 'Add birthday message' },
      },
    ]);
    expect(mixed.hasCustomItems).toBe(true);
    expect(mixed.hasStandardItems).toBe(true);
    expect(mixed.isMixedOrder).toBe(true);
    expect(mixed.hasUnfinishedCustomizations).toBe(true);
    expect(mixed.inProductionCount).toBe(1);
    expect(mixed.queuedCount).toBe(0);
  });

  it('returns timeline banner and step overrides for customized orders and null for standard orders', () => {
    const standardSummary = summarizeOrderCustomizations([{ productName: 'Journal' }]);
    expect(getCustomerOrderMessagingOverride('confirmed', standardSummary)).toBeNull();

    const processingSummary = summarizeOrderCustomizations([
      { productName: 'Custom Book', customization: { status: 'processing' } },
    ]);
    const inProd = getCustomerOrderMessagingOverride('confirmed', processingSummary);
    expect(inProd?.bannerTitle).toBe('In Custom Production');
    expect(inProd?.confirmedStepLabel).toBe('In Production');

    const partialShip = getCustomerOrderMessagingOverride('shipped', processingSummary);
    expect(partialShip?.bannerTitle).toContain('Partially Shipped');

    const completedSummary = summarizeOrderCustomizations([
      { productName: 'Custom Book', customization: { status: 'completed' } },
    ]);
    const fullShip = getCustomerOrderMessagingOverride('shipped', completedSummary);
    expect(fullShip?.bannerTitle).toBe('Your Customized Order Is on Its Way!');
  });

  it('builds customization notices for order_confirmation and order_shipped emails', () => {
    const mixedUnfinished = summarizeOrderCustomizations([
      { productName: 'Coloring Pencils' },
      { productName: 'Custom Portrait Book', customization: { status: 'pending' } },
    ]);

    const confirmMsg = buildOrderConfirmationCustomizationMessage(mixedUnfinished);
    expect(confirmMsg?.html).toContain('Mixed Order');
    expect(confirmMsg?.html).toContain('Custom Portrait Book');

    const partialShipMsg = buildOrderShippedCustomizationMessage(mixedUnfinished);
    expect(partialShipMsg?.isPartialShipment).toBe(true);
    expect(partialShipMsg?.html).toContain('Split Shipment Update');
    expect(partialShipMsg?.html).toContain('Custom Portrait Book');

    const renderedShipped = renderDefaultEmail('order_shipped', {
      orderNumber: 'ORD-555',
      trackingUrl: 'https://unwindanddoodle.com/order/ORD-555',
      isPartialShipment: true,
      customizationNoticeHtml: partialShipMsg?.html,
      customizationNoticeText: partialShipMsg?.text,
    });
    expect(renderedShipped.subject).toContain('Partial Shipment');
    expect(renderedShipped.html).toContain('Part of Your Order is on its Way');
    expect(renderedShipped.html).toContain('Split Shipment Update');
    expect(renderedShipped.text).toContain('Partial Shipment: Order #ORD-555');
  });

  it('preserves standard email copy when an order has no custom items', () => {
    const standardSummary = summarizeOrderCustomizations([{ productName: 'Journal' }]);
    expect(buildOrderConfirmationCustomizationMessage(standardSummary)).toBeNull();
    expect(buildOrderShippedCustomizationMessage(standardSummary)).toBeNull();

    const rendered = renderDefaultEmail('order_shipped', {
      orderNumber: 'ORD-100',
      trackingUrl: 'https://unwindanddoodle.com/order/ORD-100',
    });
    expect(rendered.subject).toContain('Your Order #ORD-100 Has Shipped!');
    expect(rendered.html).not.toContain('Split Shipment');
  });
});
