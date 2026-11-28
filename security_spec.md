# Mockup Studio — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Zero Public Data & Verified Identity**: All collections (`/users/{userId}`, `/projects/{projectId}`, `/projects/{projectId}/assets/{assetId}`) are strictly private to their authenticated, email-verified owner (`request.auth != null && request.auth.token.email_verified == true`). A catch-all `match /{document=**} { allow read, write: if false; }` enforces default deny.
2. **Master Gate Relational Integrity**: Every `/projects/{projectId}/assets/{assetId}` document cannot exist without an existing parent `/projects/{projectId}` document whose `ownerId == request.auth.uid`.
3. **Immutable Ownership & Identity**: `uid`, `ownerId`, `id`, `projectId`, and `createdAt` can never be mutated after creation.
4. **No Raw Media Blobs in Firestore**: All screenshots, mockups, videos, PDFs, and ZIPs live in Google Drive; Firestore stores only bounded metadata and Drive file IDs with strict `.size()` caps on every string and map payload.
5. **Server Timestamp Integrity**: Every `create` requires `createdAt == request.time && updatedAt == request.time`; every `update` requires `updatedAt == request.time` and immutable `createdAt`.
6. **Secure List Queries**: `allow list` on `/projects/{projectId}` and `/projects/{projectId}/assets/{assetId}` explicitly validates `resource.data.ownerId == request.auth.uid` without calling `get()`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)

1. **Unauthenticated Read/Write**: Reading `/projects/proj-1` with `auth == null`.
2. **Unverified Email Write**: Creating `/projects/proj-1` where `auth.token.email_verified == false`.
3. **Cross-User Project Read**: User B (`uid-b`) attempting `get` on User A's project (`ownerId: "uid-a"`).
4. **Identity Spoofing on Create**: User A (`uid-a`) creating `/projects/proj-spoof` with `ownerId: "uid-b"`.
5. **Shadow / Ghost Field Injection**: Creating `/projects/proj-ghost` with an extra undeclared field `{ isAdmin: true }` or `{ role: "superadmin" }`.
6. **ID Poisoning on Path Variable**: Creating `/projects/../../../etc/passwd` or a 200-character document ID violating `^[a-zA-Z0-9_\-]+$`.
7. **Immutable Ownership Hijack on Update**: Updating an existing project to change `ownerId` or `createdAt` or `id`.
8. **Client-Forged Timestamp**: Creating or updating a project with a client-supplied timestamp (`createdAt != request.time` or `updatedAt != request.time`).
9. **Resource Exhaustion / String Overflow**: Setting `name` > 160 chars, `websiteUrl` > 1024 chars, or `driveFileId` > 200 chars.
10. **Orphaned Asset Write (Master Gate Bypass)**: Creating `/projects/nonexistent-proj/assets/asset-1` where the parent `/projects/nonexistent-proj` does not exist or belongs to another user.
11. **Value Poisoning on Whitelisted Update Key**: Updating `cloudVideoStorageEnabled` to a string `"yes"` or `sizeBytes` to `-500` or `category` to `"executable"`.
12. **Blanket Collection Scrape (`list` without ownership match)**: User B attempting `list` on `/users` (forbidden entirely) or listing `/projects` belonging to User A.
