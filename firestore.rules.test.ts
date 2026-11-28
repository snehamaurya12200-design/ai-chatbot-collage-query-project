/**
 * Security Rules Verification Suite (Dirty Dozen Adversarial Payloads)
 * Maps each adversarial payload from security_spec.md to the expected Firestore rule rejection.
 */

export interface RuleTestCase {
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  reason: string;
}

export const DIRTY_DOZEN_TESTS: RuleTestCase[] = [
  {
    name: '1. Privilege Escalation via role=admin on student signup',
    collection: '/users/student_123',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'Non-admin users are constrained to incoming().role == "student".',
  },
  {
    name: '2. Shadow Field Injection (isAdminApproved: true)',
    collection: '/conversations/conv_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidConversation enforces strict keys().hasOnly() allowlist.',
  },
  {
    name: '3. Unverified Email Spoofing for Admin Email',
    collection: '/faqs/faq_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isAdmin() requires request.auth.token.email_verified == true.',
  },
  {
    name: '4. Cross-Tenant Conversation Read',
    collection: '/conversations/other_user_conv',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'existing().userId == request.auth.uid || isAdmin() enforced.',
  },
  {
    name: '5. Orphan Message Write under Non-Existent Conversation',
    collection: '/conversations/missing_conv/messages/msg_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'exists(/conversations/$(conversationId)) Master Gate fails.',
  },
  {
    name: '6. Document ID Poisoning (200-char ID)',
    collection: '/faqs/' + 'a'.repeat(200),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId() limits IDs to <= 128 alphanumeric/dash/underscore chars.',
  },
  {
    name: '7. Backdated Timestamp Forgery',
    collection: '/faqs/faq_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().createdAt == request.time strictly enforced.',
  },
  {
    name: '8. Immutable Field Mutation (userId change)',
    collection: '/conversations/conv_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().userId == existing().userId and affectedKeys().hasOnly() block it.',
  },
  {
    name: '9. Unpublished Notice Scraping',
    collection: '/notices',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    reason: 'allow list requires existing().isPublished == true || isAdmin().',
  },
  {
    name: '10. Cross-Student PII Read',
    collection: '/users/other_student',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'isOwner(userId) || isAdmin() prevents PII reads by other users.',
  },
  {
    name: '11. Oversized Message Payload (50KB)',
    collection: '/conversations/conv_1/messages/msg_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'data.text.size() <= 24000 rejects oversized strings.',
  },
  {
    name: '12. Student Knowledge Base Tampering',
    collection: '/documents/doc_1',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
    reason: 'Only isAdmin() can create, update, or delete KB documents.',
  },
  {
    name: '13. Cross-Student Study Note Access',
    collection: '/users/other_student/notes/note_1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'isOwner(userId) strictly isolates saved study notes and study materials.',
  },
];
