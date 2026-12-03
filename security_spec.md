# Security Specification for Readively Firestore Rules

## 1. Data Invariants
- Every document in `/learningRecords/{recordId}` must belong to a verified signed-in user (`studentUid == request.auth.uid` and `request.auth.token.email_verified == true`).
- `createdAt` must equal `request.time` at creation and remain immutable on update.
- `studentUid` must be immutable on update.
- `wordBank` (and legacy `wordsToPractice`) is strictly bounded to at most 50 string items. New learning records must include `wordBank` and must not write `wordsToPractice`.
- Only the verified teacher (`request.auth.token.email == 'nuribom@g.skku.edu'` and `email_verified == true`) can read/list all students' records.
- Students can only read/list records where `resource.data.studentUid == request.auth.uid`.
- Teacher View is strictly read-only: nobody can update another user's record, and no client can delete any learning record.
- On update of `/learningRecords/{recordId}`, only the owning student may update either `feelingSentence` (when adjusting emotion reflection on the Result screen) or `studentName` (when syncing their edited display name).
- Every document in `/userProfiles/{userId}` must have `userId == request.auth.uid` and `uid == request.auth.uid`, with `updatedAt == request.time`. Only the owning verified user may get, create, or update their own profile; listing or deleting profiles is forbidden.

## 2. Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated read/write on `/learningRecords/{recordId}` or `/userProfiles/{userId}` -> `PERMISSION_DENIED`.
2. Unverified email (`email_verified: false`) read/write even with `nuribom@g.skku.edu` -> `PERMISSION_DENIED`.
3. Student spoofing `studentUid` or `uid` of another user on create -> `PERMISSION_DENIED`.
4. Student reading another student's document via `get` -> `PERMISSION_DENIED`.
5. Student executing unfiltered `list` on `/learningRecords` or any `list` on `/userProfiles` -> `PERMISSION_DENIED`.
6. Ghost/shadow field injection (`{ ..., isTeacher: true }`) on create -> `PERMISSION_DENIED`.
7. Client-forged `createdAt` or `updatedAt` timestamp not equal to `request.time` -> `PERMISSION_DENIED`.
8. Oversized document ID (>128 chars) or invalid characters in `recordId` / `userId` -> `PERMISSION_DENIED`.
9. Oversized string (`studentName` > 100 chars, `displayName` > 100 chars, or `feelingSentence` > 300 chars) -> `PERMISSION_DENIED`.
10. Unbounded array (`wordBank` > 50 elements) or non-string first item -> `PERMISSION_DENIED`.
11. Student updating `inferenceScore`, `readingFirstTryCount`, or `wordBank` after creation -> `PERMISSION_DENIED`.
12. Any user (including teacher) deleting a learning record or user profile -> `PERMISSION_DENIED`.
