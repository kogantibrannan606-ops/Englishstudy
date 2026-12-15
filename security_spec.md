# Security Specification — Enjoy Web Firestore Rules

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}` and its subcollections (`vocabulary`, `crafts`, `mediaProgress`) can only be read, listed, created, updated, or deleted by the authenticated owner (`request.auth.uid == userId`).
2. **Parent Existence (Master Gate)**: Subcollection documents (`vocabulary`, `crafts`, `mediaProgress`) cannot be created or updated unless the parent `/users/{userId}` document exists.
3. **Verified Identity**: All writes require `request.auth.token.email_verified == true`.
4. **Immutable Ownership & Creation Time**: `uid`, `ownerId`, and `createdAt` can never be mutated after document creation.
5. **Server Timestamps**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
6. **Bounded Payloads**: Every string enforces `maxLength` matching `firebase-blueprint.json`; `collocations` list is bounded to `<= 10` strings; document IDs must match `^[a-zA-Z0-9_\-]+$` with `<= 128` characters.
7. **Zero Shadow Fields**: Create checks `hasAll` + `hasOnly`; update uses explicit action-based `affectedKeys().hasOnly(...)` combined with full `isValid[Entity]` schema validation.

## 2. The Dirty Dozen Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read** on `/users/u1/vocabulary/v1` (`auth == null`).
2. **Cross-user read (PII leak)** by `u2` on `/users/u1`.
3. **Unverified email write** (`email_verified == false`) on `/users/u1`.
4. **Identity spoofing** creating `/users/u1/vocabulary/v1` with `ownerId: "u2"`.
5. **Shadow field injection** creating `/users/u1` with extra field `isAdmin: true`.
6. **ID poisoning** creating `/users/u1/vocabulary/../../evil` or 200-char ID.
7. **Client-forged timestamp** creating `/users/u1/crafts/c1` with backdated `createdAt`.
8. **Immutable field mutation** updating `/users/u1/vocabulary/v1` to change `createdAt` or `ownerId`.
9. **Value poisoning** updating `/users/u1` with `goalMinutes: -50` or `displayName` exceeding 100 chars.
10. **Unbounded array abuse** writing 25 items into `collocations` on `/users/u1/vocabulary/v1`.
11. **Invalid enum value** writing `selectedStyle: "pirate"` on `/users/u1/crafts/c1`.
12. **Orphaned subcollection write** creating `/users/u1/vocabulary/v1` before `/users/u1` exists.
