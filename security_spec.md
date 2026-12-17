# Security Specification — Lux Code

## 1. Data Invariants
1. `users/{userId}` can only be read or written by the authenticated, email-verified owner (`request.auth.uid == userId`). No list scraping is allowed on `users`.
2. New users must verify `ageVerified == true` and provide a valid `birthDate` (`YYYY-MM-DD`), starting with `1300` credits (or `1500` when created atomically alongside a valid `referrals/{uid}` document).
3. Credits can only decrease by `10` per message (`deductCredit`), reset to `300` at or after `nextResetAt` (`dailyReset`) when below `300`, or receive `+500` once when `inviteRewardClaimed` transitions from `false` to `true` backed by 3 distinct valid `referrals` documents owned by the user.
4. `users/{userId}/chatSessions/{chatId}`, `users/{userId}/chats/{chatId}/messages/{messageId}`, and legacy `users/{userId}/messages/{messageId}` require the parent `users/{userId}` document to exist, validate path IDs with `isValidId()`, enforce `ownerUid == request.auth.uid` in both writes and `allow list` queries, and restrict all reads/writes strictly to the verified owner.
5. `users/{userId}.memorySummary` is capped at 12,000 characters and can only be updated via `isUpdateMemorySummaryAction()`.
6. `inviteCodes/{code}` can only be created once by its `ownerUid`, cannot be mutated or deleted, and can only be listed by its owner (or fetched directly by exact `code` ID).
7. `referrals/{referralId}` is keyed by `inviteeUid == request.auth.uid`, forbids self-invites, verifies the invite code exists and matches `inviterUid`, and atomically pairs with `users/{uid}` creation via `existsAfter` / `getAfter`.

## 2. Dirty Dozen Payloads (Must All Be Denied)
1. Unauthenticated read/write to `users/u1`.
2. Unverified email (`email_verified: false`) attempting to create `users/u1`.
3. Creating `users/u1` with inflated `credits: 999999` or without a referral.
4. Creating `users/u1` with `credits: 1500` and `referredByUid: ""` (spoofing invite bonus).
5. Creating `users/u1` with a ghost field `isAdmin: true` (shadow update / extra key).
6. Updating `users/u1` to increase `credits` directly without `dailyReset` or `claimInviteReward`.
7. Triggering `dailyReset` before `request.time >= existing().nextResetAt`.
8. Claiming `+500` invite reward with duplicate UIDs `["a", "a", "b"]` or unverified referral docs.
9. Claiming `+500` invite reward a second time when `inviteRewardClaimed == true`.
10. Listing `users`, `chatSessions`, or `inviteCodes` belonging to other users without `ownerUid == request.auth.uid`.
11. Creating `referrals/u1` with `inviterUid == "u1"` (self-invite).
12. Creating a chat message under `users/otherUid/chats/c1/messages/m1` or with `text` > 24,000 chars.
