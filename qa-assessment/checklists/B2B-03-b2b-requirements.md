# B2B-03 Wholesale / B2B: requirement checklist

**Source document:** `docs/WHOLESALE_B2B_DISCOVERY.md` (Wholesale / B2B discovery and gap audit, 2026-09-16, phases W-1 to W-7). Each line below is a requirement from that document, checked against the code on `lane/qa` (2026-12-26). The lead pipeline and B2B order screens came later than the discovery document and are listed at the end.

**How to use:** tick a box to approve that requirement as written. Status is what exists today: **built** (works and has a test), **partly** (some of it works, the gap is named) or **missing**.

## Customer (discovery §5, phase W-1)

- [ ] Business name, GSTIN, billing and shipping addresses, active flag. **built**. Evidence: `Customer` and `Address` in `prisma/schema.prisma`, `src/test-integration/address.test.ts`, `gstinUniqueness.test.ts`.
- [ ] Customer type: retail, wholesale or distributor. **built**. Evidence: `Customer.customerType`, `wholesaleCustomer.test.ts`, `customersList.test.ts`.
- [ ] Credit limit and payment terms, stored as settings only (no credit accounting). **built**. Evidence: `server/wholesale/customerCommercial.ts`, `wholesaleCustomer.test.ts`.
- [ ] Commercial terms only when the WHOLESALE capability is on, and only the owner may change them. **built**. Evidence: `customerCommercial.ts` (`requireCapability(WHOLESALE)`), `wholesaleCustomer.test.ts`.
- [ ] WHOLESALE is off by default; retail features keep working without it. **built**. Evidence: `server/capability/capabilities.ts`, `wholesaleCustomer.test.ts`.
- [ ] Several named contact people per business customer. **missing**. Evidence: no contact model in `prisma/schema.prisma`.
- [ ] A decision on two businesses sharing one phone number (phone is the retail identity key). **missing** (open question, §5 and risk 5). Evidence: `Customer` phone uniqueness in `prisma/schema.prisma`.

## Pricing (§6, phase W-2)

- [ ] Customer-specific prices with quantity breaks, units and validity dates, resolved by the one existing price engine. **built**. Evidence: `server/pricing/pricingService.ts`, `src/test-integration/pricing.test.ts`.
- [ ] Customer groups, and a group price as one more step in the price chain. **missing**. Evidence: no group model in `prisma/schema.prisma`.
- [ ] Minimum order quantity. **missing**. Evidence: no such field on product, variant or price list.

## Orders (§7, phases W-3 and W-4)

- [ ] Wholesale uses the existing order (draft, confirmed, part fulfilled, fulfilled, closed, cancelled), not a second order type. **built**. Evidence: `server/orders/orderService.ts`, `src/test-integration/orders.test.ts`.
- [ ] Order source or channel (counter, wholesale, marketplace). **partly**: B2B orders are told apart only by `-B2B-` in the order number; there is no source field. Evidence: `server/b2b/leads.ts`, `app/(app)/b2b/orders/page.tsx`, `src/test-integration/b2bOrders.test.ts`.
- [ ] Buyer's PO number on the order. **missing**. Evidence: no such field on `Order`.
- [ ] Expected delivery date. **missing**. Evidence: no such field on `Order`.
- [ ] Order-level tax and discount. **missing**: an order carries a subtotal only; tax and discount are deliberately left out. Evidence: `server/orders/orderTotals.ts` (header note), `src/test/orderTotals.test.ts`.
- [ ] Payment status on the order, separate from fulfilment. **missing**. Evidence: no payment status on `Order`.

## Credit (§8, phase W-7)

- [ ] Credit limit and terms as policy, with a credit check when an order or bill is made. **partly**: udhar (khata) credit modes (blocked, unlimited, limited) and per-customer overrides exist for bills; a wholesale order is not checked against the limit. Evidence: `server/khata/creditMode.ts`, `customerCreditOverride.ts`, `creditMode.test.ts`, `customerCreditOverride.test.ts`, `wholesaleCustomer.test.ts` ("does not refuse a sale over the credit limit").
- [ ] Outstanding balance and ageing. **partly**: what a customer owes is read from the khata ledger; there are no ageing buckets. ERPNext was meant to own this (§8, §11). Evidence: `server/khata/khataBook.ts`, `khataFlow.test.ts`.

## Reservation (§9, phase W-5)

- [ ] Reserved stock per store and variant, with available = on hand minus reserved. **built**. Evidence: `server/inventory/reservations.ts`, `orders.test.ts`.
- [ ] A confirmed order reserves all its lines or none; a 7-day review date instead of silent expiry; checkout holds expire after 15 minutes. **built**. Evidence: `reservations.ts`, `orderService.ts` `transitionOrder`, `orders.test.ts`.
- [ ] Release on cancellation, and reservations used up as the order is delivered. **built**. Evidence: `reservations.ts` `releaseSource`, `consumeForOrder`.
- [ ] Two orders can't both take the last unit. **built**, with a fix in progress on lane MKT (INV-03: lock before counting). Evidence: `reservations.ts` `reserveLines`.
- [ ] Every stock reader uses available stock, not on hand. **partly**: the POS sale check and the Flipkart push (fixed 2026-12-26) subtract reservations; the other readers were not all audited. Evidence: `reservations.ts` `assertSellable`, `server/commerce/flipkart.ts`, `src/test-integration/flipkartConnector.test.ts`.
- [ ] A reconciliation sweep proving reserved quantities match live reservations. **missing**.

## Fulfilment (§10, phase W-6)

- [ ] When stock leaves: at dispatch or at invoice. **decided** (Owner answer D-02: a sale at dispatch), **not built** (KI-3). Evidence: `docs/KNOWN_ISSUES.md`.
- [ ] Allocation, pick, pack, dispatch (vehicle, e-way bill) and proof of delivery. **missing**: fulfilment records quantities only and moves no stock. Evidence: `orderService.ts` (fulfilment note), `app/(app)/b2b/orders/[id]/page.tsx` (a printable packing slip only).

## Capability and tenant rules (§12, §14)

- [ ] Shared foundations (product, customer, pricing, inventory, order) stay usable without WHOLESALE. **built**. Evidence: `wholesaleCustomer.test.ts`.
- [ ] Every new table carries the tenant and composite keys; another tenant's rows are refused. **built**. Evidence: `src/test-integration/tenantInvariants.test.ts`.

## Added after the discovery: lead pipeline and B2B orders

- [ ] B2B lead pipeline: add, edit, search and move leads by stage; owner or store manager only; tenant-scoped. **built**. Evidence: `server/b2b/leads.ts`, `src/test-integration/leads.test.ts`.
- [ ] Convert a lead into a trade customer (reusing one with the same phone) and a draft wholesale order. **built** (fixed 2026-12-26: every conversion failed for a tenant with products). Evidence: `leads.ts` `convertLeadToOrder`, `b2bOrders.test.ts`.
- [ ] The converted order holds the lines the buyer actually wants. **missing**: it gets a placeholder line (the first active product, quantity 10) and a placeholder billing state and PIN code ("State", 560001). Evidence: `leads.ts` `convertLeadToOrder`.
- [ ] Converting the same lead twice is refused clearly. **partly**: no second order is made, but the second attempt shows a generic error rather than "already converted". Evidence: `b2bOrders.test.ts`.
- [ ] B2B orders screen lists the business's wholesale orders with customer, units, amount and status, and opens a packing slip. **built** (latest 50, no paging or filters). Evidence: `app/(app)/b2b/orders/page.tsx`, `src/test/b2bOrdersPage.test.tsx`, `b2bOrders.test.ts`.

## For the Owner to decide

1. What should a converted lead's order contain: an empty draft to fill in, or lines entered at conversion?
2. Should B2B orders get a real source field (and PO number and delivery date, W-3) instead of the order-number pattern?
3. Customer groups and group pricing (W-2), contacts, minimum order quantity: in scope now? They are not built; per the scope rules they need your OK first.
4. Should a wholesale order be checked against the customer's credit limit when it is confirmed?
