# Security Specification & Hardened Rules Verification

## 1. Data Invariants
1. **User Profiles (`/users/{userId}`)**: Only the verified owner or an administrator may read or write a user profile. Non-admin users may only create a profile with `role == 'student'` and cannot mutate `role`, `uid`, `email`, or `createdAt`.
2. **Admin Registry (`/admins/{adminId}`)**: Only verified administrators (bootstrapped admin email or existing `/admins/{uid}` document holders) may read or modify admin markers.
3. **Knowledge Base (`/categories`, `/faqs`, `/notices`, `/documents`, `/documents/{docId}/chunks`)**: Only documents with `isPublished == true` are readable in student queries (`where('isPublished', '==', true)`). All writes, updates, and deletions require `isAdmin()`.
4. **Conversations (`/conversations/{conversationId}`)**: Strictly owned by `userId == request.auth.uid`. List queries enforce `resource.data.userId == request.auth.uid || isAdmin()`.
5. **Conversation Messages (`/conversations/{conversationId}/messages/{messageId}`)**: Derived ownership via `get(/databases/$(database)/documents/conversations/$(conversationId)).data.userId == request.auth.uid` on single-document operations and `resource.data.userId == request.auth.uid` on list queries.
6. **Student Query Logs (`/studentQueries/{queryId}`)**: Students can create logs only with `userId == request.auth.uid` and read their own logs; administrators can list and review all logs.
7. **Saved Study Notes (`/users/{userId}/notes/{noteId}`)**: Strictly owner-isolated (`isOwner(userId)` + `existing().userId == request.auth.uid`) with parent `/users/{userId}` existence check.
8. **Student Study Materials (`/users/{userId}/studyMaterials/{materialId}` & `chunks/{chunkId}`)**: Strictly owner-isolated (`isOwner(userId)`) with parent existence checks on material and chunk creation.

## 2. The Dirty Dozen Adversarial Payloads
1. **Privilege Escalation**: Creating `/users/attacker` with `role: "admin"` as a standard student -> `PERMISSION_DENIED`.
2. **Shadow Field Injection**: Creating `/conversations/c1` with extra field `isAdminApproved: true` -> `PERMISSION_DENIED`.
3. **Unverified Email Spoofing**: Request with `email: "snehamaurya12200@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
4. **Cross-Tenant Chat Read**: Reading `/conversations/otherUserChat` where `userId != request.auth.uid` -> `PERMISSION_DENIED`.
5. **Orphan Message Write**: Writing to `/conversations/nonExistent/messages/m1` -> `PERMISSION_DENIED`.
6. **Document ID Poisoning**: Creating `/faqs/aaa...200chars` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: Creating `/faqs/f1` with backdated `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
8. **Immutable Field Mutation**: Updating `/conversations/c1` to change `userId` or `createdAt` -> `PERMISSION_DENIED`.
9. **Unpublished Draft Scraping**: Listing `/notices` where `isPublished == false` as a non-admin student -> `PERMISSION_DENIED`.
10. **PII Leak**: Reading `/users/otherUid` as another student -> `PERMISSION_DENIED`.
11. **Oversized Payload DoS**: Sending a 50KB `text` field inside `/conversations/c1/messages/m1` -> `PERMISSION_DENIED`.
12. **Non-Admin KB Tampering**: Creating or deleting `/documents/doc1` as a student -> `PERMISSION_DENIED`.
