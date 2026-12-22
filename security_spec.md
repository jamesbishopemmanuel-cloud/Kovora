# Kavora Security Specification

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be read or modified by `userId` or an admin; non-admins can never set or modify `role` beyond `'user'`.
2. A `Storefront` at `/stores/{storeId}` must have `slug == storeId` and `ownerId == request.auth.uid`; private PII (`email`, `accountNumber`) is never stored in `/stores`.
3. A `Product` at `/products/{productId}` must belong to an existing storefront owned by `request.auth.uid`, with `priceNgn >= 0` and `affiliateCommissionPct` between `0` and `70`.
4. A `CourseModule` at `/products/{productId}/modules/{moduleId}` must inherit ownership from its parent `/products/{productId}` document (`Master Gate`).
5. A `Coupon` at `/coupons/{couponId}` can only be created, updated, or deleted by its `ownerId` (or admin), with `discountValue > 0` (`<= 100` when `discountType == 'percentage'`).
6. An `AffiliateLink` at `/affiliateLinks/{linkId}` can only be created by `affiliateId == request.auth.uid` for an existing published product with `affiliateEnabled == true`.
7. An `Order` at `/orders/{orderId}` can only be read by its `buyerId`, `sellerId`, `affiliateId`, or admin. Buyers cannot forge `paymentStatus: 'paid'` without a server-verified payment signature for paid items (`finalAmountNgn > 0`), and financial fee/commission splits must satisfy `finalAmountNgn >= 0` and `platformFeeNgn + affiliateCommissionNgn + sellerNetNgn == finalAmountNgn`.
8. A `Withdrawal` at `/withdrawals/{withdrawalId}` must be created with `status: 'pending'` and `userId == request.auth.uid`. Only admins can transition status to `'approved'`, `'paid'`, or `'rejected'`, and terminal states (`'paid'`, `'rejected'`) are locked against non-admin updates.
9. `PlatformSettings` at `/platformSettings/{configId}` is readable by all users and writable only by admins.
10. All write operations require `request.auth != null && request.auth.token.email_verified == true`.
11. All timestamps (`createdAt`, `updatedAt`) strictly match `request.time`.
12. All document IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` characters.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Assigned Admin Role**: `POST /users/{uid}` with `{ role: "admin" }`.
2. **PII Cross-User Read**: `GET /users/{otherUid}` as a non-admin signed-in user.
3. **Storefront Hijack**: `POST /stores/rival-store` with `{ ownerId: victimUid }`.
4. **Shadow Field Injection**: `POST /products/{id}` including `{ isFeatured: true, verified: true }`.
5. **Negative Price Exploit**: `POST /products/{id}` with `{ priceNgn: -5000 }`.
6. **Excessive Commission Poisoning**: `POST /products/{id}` with `{ affiliateCommissionPct: 95 }`.
7. **ID Poisoning**: `POST /products/{1500_char_string}` attempting oversized document ID.
8. **Forged Withdrawal Approval**: `POST /withdrawals/{id}` with `{ status: "paid" }` as creator.
9. **Unauthorized Status Transition**: `PATCH /withdrawals/{id}` changing `status: "pending"` -> `"approved"` as non-admin.
10. **Forged Paid Order Split**: `POST /orders/{id}` with `{ finalAmountNgn: 10000, sellerNetNgn: 50000, platformFeeNgn: 0 }`.
11. **Unverified Admin Email Spoof**: Request with `email: "jamesbishopemmanuel299@gmail.com"` and `email_verified: false`.
12. **Blanket Order List Scrape**: `LIST /orders` without `where('buyerId', '==', uid)` / `where('sellerId', '==', uid)`.
