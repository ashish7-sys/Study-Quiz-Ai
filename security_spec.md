# StudyQuiz AI — Firestore Security Specification (Phase 0 TDD)

## 1. Master Source of Truth & Relationship Mapping
- **Master Parent**: `/users/{userId}` holds the authenticated student's private profile (`uid`, `userName`, `studentClass`, `streakDays`, `lastStudyDate`, `theme`, `autoShareQuizzes`, `createdAt`, `updatedAt`).
- **Private Subcollection**: `/users/{userId}/quizzes/{quizId}` belongs strictly to `/users/{userId}`. Single-document operations verify the parent `/users/{userId}` document exists (Master Gate) and `ownerId == request.auth.uid == userId`. List queries strictly enforce `isOwner(userId)` and `resource.data.ownerId == request.auth.uid` with zero `get()` calls.
- **Public Community Hub**: `/sharedQuizzes/{fingerprintId}` stores deduplicated public quizzes (zero PII: no email, no phone, no private wrongCount/attempts). Keyed by deterministic `fp_<sha256_prefix>` ID so the same quiz cannot be published twice. Readable by verified signed-in students when `resource.data.visibility == 'public'`, writable only by the authenticated `authorId` (verified email) or bootstrapped admin (`ashishkumar29032011@gmail.com` with `email_verified == true`).
- **Admin Registry**: `/admins/{adminId}` is never writable from client SDKs; readable only by self or admin.

## 2. Data Invariants
1. No unauthenticated user may read or write any document.
2. No user may read or write another user's `/users/{otherUid}` or `/users/{otherUid}/quizzes/{quizId}`.
3. Every write must pass `request.auth.token.email_verified == true`.
4. Every single-document ID (`userId`, `quizId`, `fingerprintId`, `adminId`) must match `^[a-zA-Z0-9_-]+$` and `size() <= 128`.
5. Every `createdAt` must equal `request.time` on create and remain immutable on update; every `updatedAt` must equal `request.time` on both create and update.
6. `uid`, `ownerId`, `authorId`, `id`, `sourceQuizId`, and `contentFingerprint` are immutable after creation.
7. Every string has an explicit `.size()` bound; every array (`questions`, `attemptHistory`) has an explicit `.size()` bound and first-element type check when non-empty.
8. Every update uses an explicit Action-Based `affectedKeys().hasOnly([...])` gate wrapped inside `isValid[Entity](incoming())`.
9. No shadow/ghost fields (e.g., `role`, `isAdmin`, `isVerified`) may ever be injected on create or update.

## 3. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Identity Spoofing (User Profile)**: User A attempts to create `/users/userB` with `{ uid: "userB", ... }`.
2. **Shadow Field / Privilege Escalation**: User A creates `/users/userA` with an extra `{ isAdmin: true, role: "superadmin" }` field.
3. **Timestamp Forgery (Create)**: User A creates `/users/userA/quizzes/q1` with a backdated `createdAt` not equal to `request.time`.
4. **Immutable Field Tampering (Update)**: User A updates `/users/userA/quizzes/q1` trying to change `ownerId` or `createdAt`.
5. **Orphaned Subcollection Write (Master Gate)**: User A creates `/users/userA/quizzes/q1` before `/users/userA` parent profile exists.
6. **ID Poisoning (1.5KB Document ID)**: User A attempts to create `/sharedQuizzes/<1500-char-id>` or `/sharedQuizzes/bad$id!`.
7. **Unverified Email Spoofing**: Attacker with `email: "ashishkumar29032011@gmail.com"` and `email_verified: false` tries to delete another user's shared quiz.
8. **Cross-User PII / Private Read**: User B attempts `get` or `list` on `/users/userA` or `/users/userA/quizzes`.
9. **Cross-User Shared Quiz Hijack**: User B attempts to `update` or `delete` `/sharedQuizzes/fp_abc12345` owned by `authorId: "userA"`.
10. **Value Poisoning on Whitelisted Key**: User A updates `title` on their quiz with a 500-character string (exceeds `maxLength: 140`) or boolean `true`.
11. **Array Exhaustion (Denial of Wallet)**: User A submits `questions` array with 300 items (exceeds max 220) or non-map element `[123]`.
12. **Client-Side Admin Escalation**: User A attempts to write `/admins/userA` to grant themselves admin privileges.
