# Order Workflow Architecture

End-to-end architectural diagram of the **Unwind & Doodle** order workflow, mapped to the application's routes and services.

```mermaid
flowchart TD
    %% 1. Storefront & Cart
    subgraph S1["1. Storefront & Cart"]
        A["Customer browses products & bundles"] --> B["Optional: Upload custom photos & select theme (/api/customizations/upload)"]
        B --> C["Cart & discount check (/api/cart, /api/discounts/validate)"]
    end

    %% 2. Server-Authoritative Checkout
    subgraph S2["2. Checkout Orchestration (POST /api/checkout)"]
        C --> D["Resolve customer & shipping address (resolveOrCreateCustomer)"]
        D --> E["Expand bundles & match single capable warehouse (warehouse.service)"]
        E --> F["Calculate server-side subtotal, discounts & delivery fee (pricing.service)"]
        F --> G["Create order (status: created), line items, bundle & customization snapshots"]
        G --> H["Reserve warehouse stock for 45 mins (reserveOrderInventory)"]
        H --> I{"Payment Method"}
        I -- "Paystack / Flutterwave" --> J["Create pending payment & return gateway checkout URL"]
        I -- "Manual Bank Transfer" --> K["Create pending payment & return store bank details"]
    end

    %% 3. Payment Verification & Atomic Fulfillment
    subgraph S3["3. Payment Verification & Fulfillment (fulfillSuccessfulPayment)"]
        J --> L["Webhook (/api/webhooks/paystack | flutterwave), Return Verify (/api/orders/verify), or Revalidation"]
        K --> M["Admin manual payment confirmation"]
        L --> N["Verify signature, deduplicate in payment_events, & cross-check provider API"]
        N --> O["Atomic CAS payment transition: pending -> successful (payment-state-machine)"]
        M --> O
        O --> P["Commit inventory reservations & increment discount usage"]
        P --> Q["Advance order: created -> pending (payment_status: successful)"]
        Q --> R["Write order_status_history & audit_logs; emit payment.completed & Meta CAPI"]
    end

    %% 4. Back-Office Fulfillment & Lifecycle
    subgraph S4["4. Back-Office Operations & Order State Machine"]
        Q --> S["Customizations queue: pending -> in-progress -> completed (/api/admin/customizations)"]
        S --> T["Order lifecycle: pending -> confirmed -> shipped -> received (order-state-machine)"]
        T -. "Cancel / Refund" .-> U["Release reservations & log refund/cancellation audit"]
        T --> V["Inngest background journeys: abandoned checkout & post-delivery follow-ups"]
    end
```

## Key Architectural Guarantees

- **Single-Warehouse & Bundle Expansion** (`src/services/checkout.service.ts`): Bundles are unpacked into their physical component SKUs before matching a single warehouse that can fulfill the entire cart for the customer's delivery zone.
- **45-Minute Stock Hold** (`src/services/checkout.service.ts`): Inventory is reserved atomically at checkout creation and only permanently deducted once payment succeeds.
- **Race-Safe Payment Confirmation** (`src/services/webhook.service.ts`, `src/services/payment-fulfillment.service.ts`): Webhooks, return-URL callbacks, and revalidation jobs all funnel through `fulfillSuccessfulPayment`, which uses database deduplication (`payment_events`) and compare-and-swap (`transitionPaymentStatus`) so concurrent signals never double-commit stock or double-notify customers.
- **Guarded Order Transitions** (`src/services/order-state-machine.service.ts`): Every status change (`created` → `pending` → `confirmed` → `shipped` → `received`, plus `cancelled` / `refunded`) is validated against `ALLOWED_STATUS_TRANSITIONS` and recorded in `order_status_history` and `audit_logs`.
