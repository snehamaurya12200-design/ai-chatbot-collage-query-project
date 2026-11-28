import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  CategoryKey,
  COLLEGE_CATEGORIES,
  CollegeFaq,
  CollegeNotice,
  INITIAL_VERIFIED_FAQS,
  INITIAL_VERIFIED_NOTICES,
  KnowledgeChunk,
  KnowledgeDoc,
  SourceStrategy,
} from './seedData';

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  role: 'student' | 'admin';
  department?: string;
  semester?: string;
}

export interface ConversationRecord {
  id: string;
  userId: string;
  title: string;
  category?: string;
  messageCount: number;
  lastMessagePreview?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  userId: string;
  sender: 'user' | 'ai';
  text: string;
  sources?: string[];
  sourceStrategy?: SourceStrategy;
  searchPerformed?: boolean;
  searchProvider?: string;
  searchUnavailableReason?: string;
  voiceLang?: string;
  mode?: 'normal' | 'exam';
  marksFormat?: string;
  subject?: string;
  questionText?: string;
  createdAt?: Timestamp | null;
  createdAtMs?: number;
  localTimestamp?: string;
}

export interface StudyNoteRecord {
  id: string;
  userId: string;
  title: string;
  question: string;
  answer: string;
  subject?: string;
  course?: string;
  semester?: string;
  marksFormat?: string;
  sources?: string[];
  createdAt?: Timestamp | null;
  localCreatedAt?: string;
}

export interface StudentMaterialRecord {
  id: string;
  userId: string;
  title: string;
  subject?: string;
  docType: string;
  fileName: string;
  fileSize: number;
  summary: string;
  chunkCount: number;
  createdAt?: Timestamp | null;
}

export interface StudentMaterialChunkRecord {
  id: string;
  userId: string;
  materialId: string;
  docTitle: string;
  subject?: string;
  chunkIndex: number;
  content: string;
}

export interface StudentQueryRecord {
  id: string;
  userId: string;
  userEmail?: string;
  category: string;
  question: string;
  grounded: boolean;
  sourceCount: number;
  createdAt?: Timestamp | null;
}

export async function ensureUserProfile(user: User): Promise<{
  profile: UserProfileRecord;
  isAdmin: boolean;
}> {
  const userPath = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);

    const isBootstrappedAdmin =
      Boolean(user.emailVerified) && user.email === BOOTSTRAPPED_ADMIN_EMAIL;

    let isAdmin = isBootstrappedAdmin;
    if (!isAdmin) {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      isAdmin = adminSnap.exists();
    }

    if (isBootstrappedAdmin) {
      const adminMarkerRef = doc(db, 'admins', user.uid);
      const adminMarkerSnap = await getDoc(adminMarkerRef);
      if (!adminMarkerSnap.exists()) {
        await setDoc(adminMarkerRef, {
          uid: user.uid,
          email: (user.email || BOOTSTRAPPED_ADMIN_EMAIL).slice(0, 160),
          createdAt: serverTimestamp(),
        });
      }
    }

    if (!snap.exists()) {
      const displayName = (user.displayName || user.email?.split('@')[0] || 'Student').slice(0, 100);
      const email = (user.email || 'student@college.edu').slice(0, 160);
      const role: 'student' | 'admin' = isAdmin ? 'admin' : 'student';
      const payload: Record<string, unknown> = {
        uid: user.uid,
        displayName,
        email,
        role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (user.photoURL) {
        payload.photoURL = user.photoURL.slice(0, 500);
      }
      await setDoc(userRef, payload);
      return {
        profile: {
          uid: user.uid,
          displayName,
          email,
          photoURL: user.photoURL || undefined,
          role,
        },
        isAdmin,
      };
    }

    const data = snap.data() as UserProfileRecord;
    return {
      profile: {
        uid: data.uid,
        displayName: data.displayName,
        email: data.email,
        photoURL: data.photoURL,
        role: isAdmin ? 'admin' : data.role,
        department: data.department,
        semester: data.semester,
      },
      isAdmin: isAdmin || data.role === 'admin',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

export async function seedKnowledgeBaseIfEmpty(adminUid: string): Promise<void> {
  try {
    const faqsSnap = await getDocs(query(collection(db, 'faqs'), where('isPublished', '==', true)));
    if (faqsSnap.empty) {
      const batch = writeBatch(db);
      for (const cat of COLLEGE_CATEGORIES) {
        const ref = doc(db, 'categories', cat.id);
        batch.set(ref, {
          key: cat.key,
          title: cat.title,
          description: cat.description,
          bgColor: cat.bgColor,
          subtopics: cat.subtopics,
          sampleQuestions: cat.sampleQuestions,
          isPublished: true,
          updatedAt: serverTimestamp(),
        });
      }
      for (const faq of INITIAL_VERIFIED_FAQS) {
        const ref = doc(collection(db, 'faqs'));
        batch.set(ref, {
          ...faq,
          createdBy: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const notice of INITIAL_VERIFIED_NOTICES) {
        const ref = doc(collection(db, 'notices'));
        batch.set(ref, {
          ...notice,
          createdBy: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'faqs');
  }
}

export function subscribeFaqs(
  onData: (items: CollegeFaq[]) => void,
  onError?: (err: Error) => void
) {
  const q = query(collection(db, 'faqs'), where('isPublished', '==', true));
  return onSnapshot(
    q,
    (snap) => {
      const list: CollegeFaq[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          category: data.category as CategoryKey,
          question: String(data.question || ''),
          answer: String(data.answer || ''),
          sourceTitle: String(data.sourceTitle || ''),
          isPublished: Boolean(data.isPublished),
        };
      });
      onData(list);
    },
    (error) => {
      onError?.(error);
    }
  );
}

export function subscribeNotices(
  onData: (items: CollegeNotice[]) => void,
  onError?: (err: Error) => void
) {
  const q = query(collection(db, 'notices'), where('isPublished', '==', true));
  return onSnapshot(
    q,
    (snap) => {
      const list: CollegeNotice[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          category: data.category as CategoryKey,
          noticeType: data.noticeType,
          body: String(data.body || ''),
          effectiveDate: data.effectiveDate ? String(data.effectiveDate) : undefined,
          sourceRef: String(data.sourceRef || ''),
          isPublished: Boolean(data.isPublished),
        };
      });
      onData(list);
    },
    (error) => {
      onError?.(error);
    }
  );
}

export function subscribeDocumentsAndChunks(
  onData: (docs: KnowledgeDoc[], chunks: KnowledgeChunk[]) => void,
  onError?: (err: Error) => void
) {
  const q = query(collection(db, 'documents'), where('isPublished', '==', true));
  return onSnapshot(
    q,
    async (snap) => {
      const docs: KnowledgeDoc[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          category: data.category as CategoryKey,
          docType: String(data.docType || 'PDF Document'),
          fileName: String(data.fileName || ''),
          fileSize: Number(data.fileSize || 0),
          summary: String(data.summary || ''),
          chunkCount: Number(data.chunkCount || 0),
          isPublished: Boolean(data.isPublished),
        };
      });

      const allChunks: KnowledgeChunk[] = [];
      await Promise.all(
        docs.map(async (docItem) => {
          try {
            const chunkSnap = await getDocs(
              query(
                collection(db, 'documents', docItem.id, 'chunks'),
                where('isPublished', '==', true)
              )
            );
            chunkSnap.docs.forEach((cd) => {
              const c = cd.data();
              allChunks.push({
                id: cd.id,
                docId: docItem.id,
                docTitle: String(c.docTitle || docItem.title),
                category: (c.category || docItem.category) as CategoryKey,
                chunkIndex: Number(c.chunkIndex || 0),
                content: String(c.content || ''),
                isPublished: Boolean(c.isPublished),
              });
            });
          } catch (chunkErr) {
            console.warn(`Could not read chunks for ${docItem.id}`, chunkErr);
          }
        })
      );

      onData(docs, allChunks);
    },
    (error) => {
      onError?.(error);
    }
  );
}

export async function addFaqRecord(
  adminUid: string,
  payload: Omit<CollegeFaq, 'id' | 'isPublished'>
): Promise<string> {
  try {
    const ref = await addDoc(collection(db, 'faqs'), {
      category: payload.category,
      question: payload.question.trim().slice(0, 400),
      answer: payload.answer.trim().slice(0, 4000),
      sourceTitle: payload.sourceTitle.trim().slice(0, 160),
      isPublished: true,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'faqs');
  }
}

export async function updateFaqRecord(
  faqId: string,
  payload: Partial<Omit<CollegeFaq, 'id'>>
): Promise<void> {
  try {
    const updateData: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (payload.category !== undefined) updateData.category = payload.category;
    if (payload.question !== undefined) updateData.question = payload.question.trim().slice(0, 400);
    if (payload.answer !== undefined) updateData.answer = payload.answer.trim().slice(0, 4000);
    if (payload.sourceTitle !== undefined)
      updateData.sourceTitle = payload.sourceTitle.trim().slice(0, 160);
    if (payload.isPublished !== undefined) updateData.isPublished = payload.isPublished;

    await updateDoc(doc(db, 'faqs', faqId), updateData);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `faqs/${faqId}`);
  }
}

export async function deleteFaqRecord(faqId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'faqs', faqId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `faqs/${faqId}`);
  }
}

export async function addNoticeRecord(
  adminUid: string,
  payload: Omit<CollegeNotice, 'id' | 'isPublished'>
): Promise<string> {
  try {
    const data: Record<string, unknown> = {
      title: payload.title.trim().slice(0, 200),
      category: payload.category,
      noticeType: payload.noticeType,
      body: payload.body.trim().slice(0, 8000),
      sourceRef: payload.sourceRef.trim().slice(0, 120),
      isPublished: true,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (payload.effectiveDate?.trim()) {
      data.effectiveDate = payload.effectiveDate.trim().slice(0, 40);
    }
    const ref = await addDoc(collection(db, 'notices'), data);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'notices');
  }
}

export async function deleteNoticeRecord(noticeId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'notices', noticeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `notices/${noticeId}`);
  }
}

export async function savePdfDocumentRecord(
  adminUid: string,
  input: {
    title: string;
    category: CategoryKey;
    docType: string;
    fileName: string;
    fileSize: number;
    summary: string;
    chunks: string[];
  }
): Promise<string> {
  try {
    const docRef = doc(collection(db, 'documents'));
    const safeChunks = input.chunks.slice(0, 80);

    await setDoc(docRef, {
      title: input.title.trim().slice(0, 200),
      category: input.category,
      docType: input.docType.trim().slice(0, 60),
      fileName: input.fileName.trim().slice(0, 200),
      fileSize: input.fileSize,
      summary: input.summary.trim().slice(0, 2000),
      chunkCount: safeChunks.length,
      isPublished: true,
      uploadedBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Write chunks in batches of 400
    try {
      const batch = writeBatch(db);
      safeChunks.forEach((content, idx) => {
        const chunkRef = doc(collection(db, 'documents', docRef.id, 'chunks'));
        batch.set(chunkRef, {
          docId: docRef.id,
          docTitle: input.title.trim().slice(0, 200),
          category: input.category,
          chunkIndex: idx,
          content: content.slice(0, 6000),
          isPublished: true,
          createdAt: serverTimestamp(),
        });
      });
      await batch.commit();
    } catch (batchErr) {
      await deleteDoc(docRef).catch(() => {});
      throw batchErr;
    }
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'documents');
  }
}

export async function deleteDocumentRecord(docId: string): Promise<void> {
  try {
    const chunkSnap = await getDocs(collection(db, 'documents', docId, 'chunks'));
    const batch = writeBatch(db);
    chunkSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'documents', docId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `documents/${docId}`);
  }
}

export function subscribeUserConversations(
  uid: string,
  onData: (conversations: ConversationRecord[]) => void,
  onError?: (err: Error) => void
) {
  const q = query(
    collection(db, 'conversations'),
    where('userId', '==', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: ConversationRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId),
            title: String(data.title || 'New Conversation'),
            category: data.category ? String(data.category) : undefined,
            messageCount: Number(data.messageCount || 0),
            lastMessagePreview: data.lastMessagePreview ? String(data.lastMessagePreview) : undefined,
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        })
        .sort((a, b) => {
          const aTime = a.updatedAt && typeof a.updatedAt.toMillis === 'function' ? a.updatedAt.toMillis() : 0;
          const bTime = b.updatedAt && typeof b.updatedAt.toMillis === 'function' ? b.updatedAt.toMillis() : 0;
          return bTime - aTime;
        });
      onData(items);
    },
    (error) => {
      console.error('Firestore conversations listener error:', error);
      onError?.(error);
    }
  );
}

export function subscribeConversationMessages(
  conversationId: string,
  uid: string,
  onData: (messages: MessageRecord[]) => void,
  onError?: (err: Error) => void
) {
  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    where('userId', '==', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: MessageRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            conversationId: String(data.conversationId),
            userId: String(data.userId),
            sender: data.sender === 'user' ? ('user' as const) : ('ai' as const),
            text: String(data.text || ''),
            sources: Array.isArray(data.sources) ? data.sources.map(String) : undefined,
            voiceLang: data.voiceLang ? String(data.voiceLang) : undefined,
            mode: data.mode === 'exam' || data.mode === 'normal' ? data.mode : undefined,
            marksFormat: data.marksFormat ? String(data.marksFormat) : undefined,
            subject: data.subject ? String(data.subject) : undefined,
            questionText: data.questionText ? String(data.questionText) : undefined,
            createdAt: data.createdAt ?? null,
          };
        })
        .sort((a, b) => {
          const aTime =
            a.createdAt && typeof a.createdAt.toMillis === 'function'
              ? a.createdAt.toMillis()
              : Number.MAX_SAFE_INTEGER;
          const bTime =
            b.createdAt && typeof b.createdAt.toMillis === 'function'
              ? b.createdAt.toMillis()
              : Number.MAX_SAFE_INTEGER;
          return aTime - bTime;
        });
      onData(items);
    },
    (error) => {
      console.error('Firestore messages listener error:', error);
      onError?.(error);
    }
  );
}

export async function createConversationRecord(
  uid: string,
  title: string,
  category?: string
): Promise<string> {
  try {
    const payload: Record<string, unknown> = {
      userId: uid,
      title: title.trim().slice(0, 160) || 'New Chat',
      messageCount: 0,
      lastMessagePreview: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (category) {
      payload.category = category.slice(0, 40);
    }
    const ref = await addDoc(collection(db, 'conversations'), payload);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'conversations');
  }
}

export async function renameConversationRecord(
  conversationId: string,
  title: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', conversationId), {
      title: title.trim().slice(0, 160) || 'Untitled Conversation',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}`);
  }
}

export async function deleteConversationRecord(
  conversationId: string,
  uid?: string
): Promise<void> {
  try {
    const msgsQuery = uid
      ? query(
          collection(db, 'conversations', conversationId, 'messages'),
          where('userId', '==', uid)
        )
      : collection(db, 'conversations', conversationId, 'messages');
    const msgsSnap = await getDocs(msgsQuery);
    const batch = writeBatch(db);
    msgsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'conversations', conversationId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `conversations/${conversationId}`);
  }
}

export async function appendMessageRecord(
  conversationId: string,
  uid: string,
  sender: 'user' | 'ai',
  text: string,
  options?: {
    sources?: string[];
    voiceLang?: string;
    mode?: 'normal' | 'exam';
    marksFormat?: string;
    subject?: string;
    questionText?: string;
  }
): Promise<string> {
  try {
    const msgPayload: Record<string, unknown> = {
      conversationId,
      userId: uid,
      sender,
      text: text.trim().slice(0, 24000),
      createdAt: serverTimestamp(),
    };
    if (options?.sources && options.sources.length > 0) {
      msgPayload.sources = options.sources.slice(0, 10);
    }
    if (options?.voiceLang) {
      msgPayload.voiceLang = options.voiceLang.slice(0, 20);
    }
    if (options?.mode) {
      msgPayload.mode = options.mode;
    }
    if (options?.marksFormat) {
      msgPayload.marksFormat = options.marksFormat.slice(0, 40);
    }
    if (options?.subject) {
      msgPayload.subject = options.subject.slice(0, 80);
    }
    if (options?.questionText) {
      msgPayload.questionText = options.questionText.trim().slice(0, 600);
    }

    const msgRef = await addDoc(
      collection(db, 'conversations', conversationId, 'messages'),
      msgPayload
    );

    await updateDoc(doc(db, 'conversations', conversationId), {
      messageCount: increment(1),
      lastMessagePreview: text.trim().slice(0, 280),
      updatedAt: serverTimestamp(),
    });

    return msgRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `conversations/${conversationId}/messages`);
  }
}

export async function logStudentQueryRecord(
  uid: string,
  email: string | undefined,
  category: string,
  question: string,
  grounded: boolean,
  sourceCount: number
): Promise<void> {
  try {
    const payload: Record<string, unknown> = {
      userId: uid,
      category: category.slice(0, 40),
      question: question.trim().slice(0, 600),
      grounded,
      sourceCount,
      createdAt: serverTimestamp(),
    };
    if (email) {
      payload.userEmail = email.slice(0, 160);
    }
    await addDoc(collection(db, 'studentQueries'), payload);
  } catch (err) {
    // Query analytics logging should not interrupt active chat UX
    console.warn('Could not log student query:', err);
  }
}

export function subscribeStudentQueries(
  onData: (items: StudentQueryRecord[]) => void,
  onError?: (err: Error) => void
) {
  const q = query(collection(db, 'studentQueries'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const items: StudentQueryRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId || ''),
          userEmail: data.userEmail ? String(data.userEmail) : undefined,
          category: String(data.category || 'General'),
          question: String(data.question || ''),
          grounded: Boolean(data.grounded),
          sourceCount: Number(data.sourceCount || 0),
          createdAt: data.createdAt ?? null,
        };
      });
      onData(items);
    },
    (error) => {
      onError?.(error);
    }
  );
}

// --- Saved Study Notes (Owner-Isolated) ---

export function subscribeUserStudyNotes(
  uid: string,
  onData: (notes: StudyNoteRecord[]) => void,
  onError?: (err: Error) => void
) {
  const q = query(collection(db, 'users', uid, 'notes'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const notes: StudyNoteRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId || uid),
            title: String(data.title || 'Saved Note'),
            question: String(data.question || ''),
            answer: String(data.answer || ''),
            subject: data.subject ? String(data.subject) : undefined,
            course: data.course ? String(data.course) : undefined,
            semester: data.semester ? String(data.semester) : undefined,
            marksFormat: data.marksFormat ? String(data.marksFormat) : undefined,
            sources: Array.isArray(data.sources) ? data.sources.map(String) : undefined,
            createdAt: data.createdAt ?? null,
          };
        })
        .sort((a, b) => {
          const aTime = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
          const bTime = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
          return bTime - aTime;
        });
      onData(notes);
    },
    (error) => {
      console.error('Firestore study notes listener error:', error);
      onError?.(error);
    }
  );
}

export async function saveStudyNoteRecord(
  uid: string,
  input: {
    title: string;
    question: string;
    answer: string;
    subject?: string;
    course?: string;
    semester?: string;
    marksFormat?: string;
    sources?: string[];
  }
): Promise<string> {
  try {
    const payload: Record<string, unknown> = {
      userId: uid,
      title: input.title.trim().slice(0, 200) || 'Saved Study Note',
      question: input.question.trim().slice(0, 600) || 'Study Query',
      answer: input.answer.trim().slice(0, 24000),
      createdAt: serverTimestamp(),
    };
    if (input.subject?.trim()) payload.subject = input.subject.trim().slice(0, 80);
    if (input.course?.trim()) payload.course = input.course.trim().slice(0, 60);
    if (input.semester?.trim()) payload.semester = input.semester.trim().slice(0, 40);
    if (input.marksFormat?.trim()) payload.marksFormat = input.marksFormat.trim().slice(0, 40);
    if (input.sources && input.sources.length > 0) {
      payload.sources = input.sources.slice(0, 10);
    }

    const ref = await addDoc(collection(db, 'users', uid, 'notes'), payload);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/notes`);
  }
}

export async function deleteStudyNoteRecord(uid: string, noteId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'notes', noteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/notes/${noteId}`);
  }
}

// --- Student Uploaded Study Materials (Syllabus, Notes, Question Papers) ---

export function subscribeUserStudyMaterials(
  uid: string,
  onData: (materials: StudentMaterialRecord[], chunks: StudentMaterialChunkRecord[]) => void,
  onError?: (err: Error) => void
) {
  const q = query(collection(db, 'users', uid, 'studyMaterials'), where('userId', '==', uid));
  return onSnapshot(
    q,
    async (snap) => {
      const materials: StudentMaterialRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId || uid),
            title: String(data.title || ''),
            subject: data.subject ? String(data.subject) : undefined,
            docType: String(data.docType || 'Study Notes'),
            fileName: String(data.fileName || ''),
            fileSize: Number(data.fileSize || 0),
            summary: String(data.summary || ''),
            chunkCount: Number(data.chunkCount || 0),
            createdAt: data.createdAt ?? null,
          };
        })
        .sort((a, b) => {
          const aTime = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
          const bTime = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
          return bTime - aTime;
        });

      const chunks: StudentMaterialChunkRecord[] = [];
      await Promise.all(
        materials.map(async (m) => {
          try {
            const cSnap = await getDocs(
              query(
                collection(db, 'users', uid, 'studyMaterials', m.id, 'chunks'),
                where('userId', '==', uid)
              )
            );
            cSnap.docs.forEach((cd) => {
              const c = cd.data();
              chunks.push({
                id: cd.id,
                userId: uid,
                materialId: m.id,
                docTitle: String(c.docTitle || m.title),
                subject: c.subject ? String(c.subject) : m.subject,
                chunkIndex: Number(c.chunkIndex || 0),
                content: String(c.content || ''),
              });
            });
          } catch (chunkErr) {
            console.warn(`Could not read study material chunks for ${m.id}`, chunkErr);
          }
        })
      );

      onData(materials, chunks);
    },
    (error) => {
      console.error('Firestore study materials listener error:', error);
      onError?.(error);
    }
  );
}

export async function saveStudentMaterialRecord(
  uid: string,
  input: {
    title: string;
    subject?: string;
    docType: string;
    fileName: string;
    fileSize: number;
    summary: string;
    chunks: string[];
  }
): Promise<string> {
  try {
    const matRef = doc(collection(db, 'users', uid, 'studyMaterials'));
    const safeChunks = input.chunks.slice(0, 80);

    const payload: Record<string, unknown> = {
      userId: uid,
      title: input.title.trim().slice(0, 200),
      docType: input.docType.trim().slice(0, 60),
      fileName: input.fileName.trim().slice(0, 200),
      fileSize: input.fileSize,
      summary: input.summary.trim().slice(0, 2000),
      chunkCount: safeChunks.length,
      createdAt: serverTimestamp(),
    };
    if (input.subject?.trim()) {
      payload.subject = input.subject.trim().slice(0, 80);
    }

    await setDoc(matRef, payload);

    try {
      const batch = writeBatch(db);
      safeChunks.forEach((content, idx) => {
        const chunkRef = doc(collection(db, 'users', uid, 'studyMaterials', matRef.id, 'chunks'));
        const chunkData: Record<string, unknown> = {
          userId: uid,
          materialId: matRef.id,
          docTitle: input.title.trim().slice(0, 200),
          chunkIndex: idx,
          content: content.slice(0, 6000),
          createdAt: serverTimestamp(),
        };
        if (input.subject?.trim()) {
          chunkData.subject = input.subject.trim().slice(0, 80);
        }
        batch.set(chunkRef, chunkData);
      });
      await batch.commit();
    } catch (batchErr) {
      await deleteDoc(matRef).catch(() => {});
      throw batchErr;
    }
    return matRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/studyMaterials`);
  }
}

export async function deleteStudentMaterialRecord(uid: string, materialId: string): Promise<void> {
  try {
    const cSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'studyMaterials', materialId, 'chunks'),
        where('userId', '==', uid)
      )
    );
    const batch = writeBatch(db);
    cSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'users', uid, 'studyMaterials', materialId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/studyMaterials/${materialId}`);
  }
}
