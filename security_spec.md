# Security Specification & Payload-First TDD — Turbo Academy 4WD

## 1. Data Invariants
1. **Identity Integrity**: Every user profile (`/users/{userId}`), race history record (`/users/{userId}/raceHistory/{raceId}`), daily leaderboard entry (`/dailyLeaderboards/{dateKey}/entries/{userId}`), and weekly tournament entry (`/weeklyTournaments/{weekKey}/entries/{userId}`) must have `uid == request.auth.uid` and `request.auth.token.email_verified == true`.
2. **PII Isolation**: User documents and leaderboard entries never store email addresses, phone numbers, or home addresses. Profile reads (`users/{userId}`) are strictly restricted to the owning user.
3. **Referential Integrity**: Subcollections (`raceHistory`) and leaderboard/tournament entries require the parent `/users/{userId}` document to exist and belong to the authenticated caller.
4. **Temporal & Immutability Integrity**: `createdAt` and `uid` cannot be mutated after document creation; `createdAt`/`updatedAt` must match `request.time` (server timestamp).
5. **Bounded Arrays & Strings**: All string fields enforce `size()` bounds and IDs match `^[a-zA-Z0-9_\\-]+$`; `ownedPartIds` is bounded to `<= 100` items with string element validation.
6. **Anti-Cheat Value Bounds**: Lap times must be `3000ms–600000ms`, grade levels `1–6`, and daily/tournament scores within bounded integer ranges.

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Profile Read**: Read `/users/userA` when `request.auth == null`.
2. **Cross-User Profile Hijack**: Write `/users/userB` while authenticated as `userA`.
3. **Shadow Field Injection**: Create `/users/userA` with extra ghost field `isAdmin: true`.
4. **Unverified Email Bypass**: Create `/users/userA` with `email_verified: false`.
5. **Timestamp Spoofing**: Create `/users/userA` with client-forged `createdAt` instead of `request.time`.
6. **Immutable Field Mutation**: Update `/users/userA` attempting to change `createdAt` or `uid`.
7. **Resource Exhaustion (1MB String)**: Create `/users/userA` with `displayName` > 40 chars or `userId` > 128 chars.
8. **Unbounded Array Attack**: Update `/users/userA` with `ownedPartIds` containing > 100 elements.
9. **Grade Level Out-of-Range**: Update `/users/userA` setting `mathLevel: 99`.
10. **Impossible Lap Time Cheat**: Write `/dailyLeaderboards/2026-11-25/entries/userA` with `bestLapMs: 10`.
11. **Malformed Date Partition Key**: Write `/dailyLeaderboards/invalid-date/entries/userA`.
12. **Race History Tampering**: Attempt to `update` or `delete` an immutable `/users/userA/raceHistory/{raceId}` document.
