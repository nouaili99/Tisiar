# Qit'a TN Security Specification (Phase 0)

## 1. Data Invariants
1. **Admin Identity**: Only verified Google/Firebase Auth accounts matching `nouailikamel99@gmail.com` (`email_verified == true`) or listed in `/admins/{uid}` satisfy `isAdmin()`.
2. **PII Isolation**: Buyer WhatsApp phone numbers are never stored in public `/part_requests/{requestId}`; they are atomically written to `/part_requests/{requestId}/private/contact` using `existsAfter()` and readable solely by Admin.
3. **Referential Integrity**: A `PartQuote` cannot be created unless both its target `part_requests/{requestId}` and `merchants/{merchantId}` exist. Accepting a quote transitions `status` from `'open'` to `'awarded'` only when `acceptedQuoteId` references an existing quote.
4. **Temporal & Structural Integrity**: Document IDs must match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), every string and array has bounded `.size()`, and `createdAt`/`updatedAt` strictly equal `request.time`.
5. **Ad Placement Visibility**: Paused ad campaigns (`placement == 'paused'`) cannot be read or listed by non-admin clients. Non-admin updates on active ads are restricted strictly to incrementing `clicks` by `+1`.
6. **Mechanics Approval Gate**: Public self-registration to `/mechanics/{mechanicId}` is strictly constrained to `verificationStatus == 'pending'` and `completedInstallations == 0`. Unverified or revoked workshops cannot be read or listed by non-admin clients (`existing().verificationStatus == 'verified' || isAdmin()`).

## 2. Dirty Dozen Adversarial Payloads
1. **Ghost Field Injection on Request**: Creating `part_requests/req-1` with `{ ..., isAdminApproved: true }` -> Rejected by `keys().hasOnly(...)`.
2. **Pre-Awarded Request Spoof**: Creating `part_requests/req-1` with `status: 'awarded'` -> Rejected by `incoming().status == 'open'`.
3. **Orphan Quote Creation**: Creating `part_quotes/q-9` referencing non-existent `requestId` -> Rejected by `exists(...)`.
4. **Fake Merchant Quote**: Creating `part_quotes/q-9` referencing non-existent `merchantId` -> Rejected by `exists(...)`.
5. **Buyer Phone PII Snooping**: Public `get` on `/part_requests/req-1/private/contact` -> Rejected by `isAdmin()`.
6. **Admin Spoof Unverified Email**: Auth token with `email == 'nouailikamel99@gmail.com'` and `email_verified == false` -> Rejected by `isVerifiedUser()`.
7. **ID Poisoning**: Document ID exceeding 128 characters or containing `/` or spaces -> Rejected by `isValidId()`.
8. **Shadow Array Bloat**: Merchant `specialties` list exceeding 25 items -> Rejected by `data.specialties.size() <= 25`.
9. **Paused Ad Scraping**: Public `list` query on `ad_campaigns` without `placement != 'paused'` filter -> Rejected by `allow list: if existing().placement != 'paused' || isAdmin()`.
10. **Monetization Tampering**: Non-admin write to `/platform_settings/monetization` -> Rejected by `isAdmin()`.
11. **Backdated Timestamp**: Request with client-forged `createdAt` not matching `request.time` -> Rejected by `incoming().createdAt == request.time`.
12. **Terminal State Bypass**: Updating an already `'awarded'` request back to `'open'` without Admin privileges -> Rejected by `existing().status == 'open'`.
13. **Self-Verified Mechanic Bypass**: Non-admin creating `/mechanics/mech-1` with `verificationStatus: 'verified'` -> Rejected by `incoming().verificationStatus == 'pending' || isAdmin()`.
14. **Pending Mechanic Listing Leak**: Public `list` query on `/mechanics` without `where('verificationStatus', '==', 'verified')` -> Rejected by `allow list: if existing().verificationStatus == 'verified' || isAdmin()`.
15. **Outreach CRM PII Leak**: Non-admin `get`, `list`, `create`, `update`, or `delete` on `/outreach_prospects/{prospectId}` -> Rejected strictly by `isAdmin()`.

