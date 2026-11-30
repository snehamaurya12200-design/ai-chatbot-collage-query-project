/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArobixHubPanel, HubTab } from './components/ArobixHubPanel';
import { ArobixChatPanel } from './components/ArobixChatPanel';
import { ArobixLogo } from './components/ArobixIcons';
import { DesktopSection, DesktopWorkspace } from './components/DesktopWorkspace';
import { testFirestoreConnection } from './lib/firebase';
import { ApiClientError, fetchApiJson } from './lib/apiClient';
import {
  ConversationRecord,
  MessageRecord,
  StudentMaterialChunkRecord,
  StudentMaterialRecord,
  StudentQueryRecord,
  StudyNoteRecord,
  subscribeDocumentsAndChunks,
  subscribeFaqs,
  subscribeNotices,
} from './lib/collegeDb';
import {
  clearAllConversationsFromDb,
  conversationMatchesSearch,
  deleteConversationFromDb,
  generateConversationId,
  generateMessageId,
  loadAllConversationsAndMessages,
  saveConversationAndMessagesToDb,
  updateConversationInDb,
} from './lib/conversationDb';
import {
  AcademicContext,
  CategoryKey,
  ChatMode,
  CollegeFaq,
  CollegeNotice,
  COURSE_OPTIONS,
  INITIAL_VERIFIED_FAQS,
  INITIAL_VERIFIED_NOTICES,
  KnowledgeChunk,
  KnowledgeDoc,
  MARKS_FORMAT_OPTIONS,
  MarksFormat,
  SearchSourceMode,
  SourceStrategy,
} from './lib/seedData';
import { VOICE_LANGUAGES, VoiceLanguage } from './lib/speech';

type MobileView = 'chat' | 'hub' | 'settings';

const STORAGE_KEYS = {
  notes: 'arobix_notes_v1',
  materials: 'arobix_materials_v1',
  chunks: 'arobix_chunks_v1',
} as const;

function loadStoredJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveStoredJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false
  );

  useEffect(() => {
    const mql = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

const WELCOME_MESSAGE: MessageRecord = {
  id: 'welcome-ai',
  conversationId: 'default',
  userId: 'system',
  sender: 'ai',
  text: 'Hello! I am **Arobix**, your AI College Student Query & Exam Assistant.\n\nAsk me anything about **college & administration** (fees, bonafide certificates, scholarships, office rules), **academics & syllabus** (study PDFs, assignments, practicals), **exams** (timetables, hall tickets, 2/5/10/15-mark answers, diagrams, comparison tables), or **placements** & internships.',
  localTimestamp: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
};

export default function App() {
  // Knowledge base state (live Firestore + initial verified baseline)
  const [firestoreFaqs, setFirestoreFaqs] = useState<CollegeFaq[]>([]);
  const [firestoreNotices, setFirestoreNotices] = useState<CollegeNotice[]>([]);
  const [documents, setDocuments] = useState<KnowledgeDoc[]>([]);
  const [docChunks, setDocChunks] = useState<KnowledgeChunk[]>([]);
  const studentQueries: StudentQueryRecord[] = [];
  const isAdmin = false;

  // Student study materials & saved notes (persisted locally in browser)
  const [studyMaterials, setStudyMaterials] = useState<StudentMaterialRecord[]>(() =>
    loadStoredJson<StudentMaterialRecord[]>(STORAGE_KEYS.materials, [])
  );
  const [studyChunks, setStudyChunks] = useState<StudentMaterialChunkRecord[]>(() =>
    loadStoredJson<StudentMaterialChunkRecord[]>(STORAGE_KEYS.chunks, [])
  );
  const [studyNotes, setStudyNotes] = useState<StudyNoteRecord[]>(() =>
    loadStoredJson<StudyNoteRecord[]>(STORAGE_KEYS.notes, [])
  );

  // Viewport-aware Navigation State (Mobile/Tablet <1024px vs Desktop >=1024px)
  // Default homepage '/' opens directly into the AI Chat Assistant on both desktop and mobile
  const isDesktop = useIsDesktop();
  const [desktopSection, setDesktopSection] = useState<DesktopSection>('chat');
  const [mobileView, setMobileView] = useState<MobileView>('chat');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [drawerSearch, setDrawerSearch] = useState('');
  const [drawerEditingId, setDrawerEditingId] = useState<string | null>(null);
  const [drawerEditingTitle, setDrawerEditingTitle] = useState('');
  const [drawerConfirmDeleteId, setDrawerConfirmDeleteId] = useState<string | null>(null);
  const [drawerConfirmClearAll, setDrawerConfirmClearAll] = useState(false);

  // Hub & Chat state (multi-thread chat history persisted in IndexedDB)
  const [hubTab, setHubTab] = useState<HubTab>('kb');
  const [activeCategory, setActiveCategory] = useState<CategoryKey | undefined>(undefined);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [messagesByConv, setMessagesByConv] = useState<Record<string, MessageRecord[]>>({});
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [draftConversationId, setDraftConversationId] = useState<string>(() =>
    generateConversationId()
  );
  const [pendingUserMsgByConv, setPendingUserMsgByConv] = useState<
    Record<string, MessageRecord>
  >({});

  // Exam-Oriented AI & Live Search Controls
  const [chatMode, setChatMode] = useState<ChatMode>('auto');
  const [searchMode, setSearchMode] = useState<SearchSourceMode>('auto');
  const [marksFormat, setMarksFormat] = useState<MarksFormat>('Auto');
  const [academicContext, setAcademicContext] = useState<AcademicContext>({
    course: 'All Courses',
    semester: 'All Semesters',
    subject: 'General Academic',
    unit: 'All Units',
  });

  const [isGenerating, setIsGenerating] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);

  // Voice & attachment state
  const [voiceLang, setVoiceLang] = useState<VoiceLanguage>('en-IN');
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(false);
  const [attachedImage, setAttachedImage] = useState<{
    base64: string;
    mimeType: string;
    name: string;
  } | null>(null);

  const hubRef = useRef<HTMLDivElement | null>(null);
  const chatRef = useRef<HTMLDivElement | null>(null);

  // Load persisted IndexedDB conversations + connect Knowledge Base subscriptions
  useEffect(() => {
    let active = true;

    loadAllConversationsAndMessages()
      .then(({ conversations: loadedConvs, messagesByConv: loadedMsgs, storageWarning }) => {
        if (!active) return;
        setConversations(loadedConvs);
        setMessagesByConv(loadedMsgs);
        if (storageWarning) {
          console.warn(storageWarning);
        }
      })
      .catch((err) => {
        console.error('Failed loading saved conversations:', err);
      });

    testFirestoreConnection();

    const unsubFaqs = subscribeFaqs(
      (items) => setFirestoreFaqs(items),
      (err) => console.warn('FAQs subscription warning:', err.message)
    );
    const unsubNotices = subscribeNotices(
      (items) => setFirestoreNotices(items),
      (err) => console.warn('Notices subscription warning:', err.message)
    );
    const unsubDocs = subscribeDocumentsAndChunks(
      (docs, chunks) => {
        setDocuments(docs);
        setDocChunks(chunks);
      },
      (err) => console.warn('Documents subscription warning:', err.message)
    );

    return () => {
      active = false;
      unsubFaqs();
      unsubNotices();
      unsubDocs();
    };
  }, []);

  // Persist local notes and study PDFs across browser reloads
  useEffect(() => {
    saveStoredJson(STORAGE_KEYS.notes, studyNotes);
  }, [studyNotes]);

  useEffect(() => {
    saveStoredJson(STORAGE_KEYS.materials, studyMaterials);
  }, [studyMaterials]);

  useEffect(() => {
    saveStoredJson(STORAGE_KEYS.chunks, studyChunks);
  }, [studyChunks]);

  const activeFaqs: CollegeFaq[] = useMemo(() => {
    if (firestoreFaqs.length > 0) return firestoreFaqs;
    return INITIAL_VERIFIED_FAQS.map((f, idx) => ({ ...f, id: `seed-faq-${idx}` }));
  }, [firestoreFaqs]);

  const activeNotices: CollegeNotice[] = useMemo(() => {
    if (firestoreNotices.length > 0) return firestoreNotices;
    return INITIAL_VERIFIED_NOTICES.map((n, idx) => ({ ...n, id: `seed-notice-${idx}` }));
  }, [firestoreNotices]);

  const knowledgeBaseItems = useMemo(() => {
    const faqItems = activeFaqs.map((f) => ({
      id: f.id,
      title: f.question,
      sourceRef: f.sourceTitle,
      type: 'faq' as const,
      category: f.category,
      content: `Question: ${f.question}\nAnswer: ${f.answer}`,
    }));
    const noticeItems = activeNotices.map((n) => ({
      id: n.id,
      title: n.title,
      sourceRef: n.sourceRef,
      type: 'notice' as const,
      category: n.category,
      content: `${n.noticeType}${n.effectiveDate ? ` (Effective: ${n.effectiveDate})` : ''}: ${n.body}`,
    }));
    const chunkItems = docChunks.map((c) => ({
      id: c.id,
      title: c.docTitle,
      sourceRef: `${c.docTitle} (Section ${c.chunkIndex + 1})`,
      type: 'document' as const,
      category: c.category,
      content: c.content,
    }));
    const studentItems = studyChunks.map((c) => ({
      id: `study-${c.id}`,
      title: c.docTitle,
      sourceRef: `${c.docTitle} (Study Material Sec ${c.chunkIndex + 1})`,
      type: 'document' as const,
      category: c.subject || 'Academic',
      content: c.content,
    }));
    return [...studentItems, ...faqItems, ...noticeItems, ...chunkItems];
  }, [activeFaqs, activeNotices, docChunks, studyChunks]);

  const effectiveConversationId = activeConversationId ?? draftConversationId;

  const displayedMessages: MessageRecord[] = useMemo(() => {
    const savedMsgs = activeConversationId ? messagesByConv[activeConversationId] || [] : [];
    const pendingMsg = pendingUserMsgByConv[effectiveConversationId];
    const combined = pendingMsg ? [...savedMsgs, pendingMsg] : savedMsgs;
    return combined.length > 0 ? combined : [WELCOME_MESSAGE];
  }, [activeConversationId, effectiveConversationId, messagesByConv, pendingUserMsgByConv]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const filteredDrawerConversations = useMemo(
    () =>
      conversations.filter((c) =>
        conversationMatchesSearch(c, drawerSearch, messagesByConv[c.id])
      ),
    [conversations, drawerSearch, messagesByConv]
  );

  const navigateToChat = () => {
    if (isDesktop) {
      setDesktopSection('chat');
      return;
    }
    setMobileView('chat');
    setMobileDrawerOpen(false);
    setTimeout(() => {
      chatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const navigateToHubTab = (tab: HubTab) => {
    if (isDesktop) {
      if (tab === 'notes') setDesktopSection('exam');
      else if (tab === 'kb' || tab === 'admin') setDesktopSection('college');
      else setDesktopSection('chat');
      return;
    }
    setHubTab(tab);
    setMobileView('hub');
    setMobileDrawerOpen(false);
    setTimeout(() => {
      hubRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleStartNewChat = (category?: CategoryKey) => {
    const freshId = generateConversationId();
    setActiveConversationId(null);
    setDraftConversationId(freshId);
    setActiveCategory(category);
    setChatError(null);
    setLastFailedQuestion(null);
    setPendingUserMsgByConv((prev) => {
      const next = { ...prev };
      delete next[freshId];
      return next;
    });
    navigateToChat();
  };

  const handleSelectConversation = (convId: string) => {
    setActiveConversationId(convId);
    setChatError(null);
    setLastFailedQuestion(null);
    const conv = conversations.find((c) => c.id === convId);
    if (conv?.category) {
      setActiveCategory(conv.category as CategoryKey);
    }
  };

  const handleSendMessage = async (
    question: string,
    categoryOverride?: CategoryKey,
    isRetry = false
  ) => {
    const cleanQ = question.trim();
    if (!cleanQ || isGenerating) return;

    const categoryUsed = categoryOverride ?? activeCategory;
    if (categoryOverride) setActiveCategory(categoryOverride);

    setChatError(null);
    setLastFailedQuestion(null);
    setIsGenerating(true);
    if (isDesktop) {
      setDesktopSection('chat');
    } else {
      setMobileView('chat');
    }

    // Bind strictly to either the opened conversation or the isolated draft conversation
    const targetConvId = activeConversationId ?? draftConversationId;
    const existingConv = conversations.find((c) => c.id === targetConvId) ?? null;
    const priorSavedMessages = existingConv ? messagesByConv[targetConvId] || [] : [];

    // Context sent to Gemini is strictly scoped to this conversation's prior saved messages
    const historyPayload = priorSavedMessages
      .filter((m) => m.id !== 'welcome-ai')
      .slice(-12)
      .map((m) => ({ sender: m.sender, text: m.text }));

    const nowMs = Date.now();
    const nowTime = new Date(nowMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

    const existingPending = pendingUserMsgByConv[targetConvId];
    const userMsg: MessageRecord =
      isRetry && existingPending && existingPending.text === cleanQ
        ? existingPending
        : {
            id: generateMessageId('u'),
            conversationId: targetConvId,
            userId: 'student',
            sender: 'user',
            text: cleanQ,
            voiceLang,
            mode: chatMode === 'normal' ? 'normal' : chatMode === 'exam' ? 'exam' : undefined,
            marksFormat,
            subject: academicContext.subject,
            createdAtMs: nowMs,
            localTimestamp: nowTime,
          };

    setPendingUserMsgByConv((prev) => ({
      ...prev,
      [targetConvId]: userMsg,
    }));

    try {
      const data = await fetchApiJson<{
        success?: boolean;
        answer?: string;
        grounded?: boolean;
        sources?: string[];
        sourceStrategy?: SourceStrategy;
        searchPerformed?: boolean;
        searchProvider?: string;
        searchUnavailableReason?: string;
        resolvedMode?: 'normal' | 'exam';
        resolvedMarksFormat?: string;
        error?: string;
        errorCode?: string;
      }>(
        '/api/chat',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: cleanQ,
            history: historyPayload,
            category: categoryUsed,
            knowledgeBaseItems,
            voiceLang,
            imageBase64: attachedImage?.base64,
            imageMimeType: attachedImage?.mimeType,
            mode: chatMode,
            searchMode,
            marksFormat,
            academicContext,
          }),
        },
        60000
      );

      if (!data.answer) {
        throw new ApiClientError(data.error || 'AI service returned an empty answer.', {
          category: 'provider',
          errorCode: 'AI_EMPTY_RESPONSE',
        });
      }

      setAttachedImage(null);

      const aiMs = Math.max(Date.now(), userMsg.createdAtMs ? userMsg.createdAtMs + 1 : Date.now());
      const aiMsg: MessageRecord = {
        id: generateMessageId('a'),
        conversationId: targetConvId,
        userId: 'ai',
        sender: 'ai',
        text: data.answer,
        sources: data.sources,
        sourceStrategy: data.sourceStrategy,
        searchPerformed: data.searchPerformed,
        searchProvider: data.searchProvider,
        searchUnavailableReason: data.searchUnavailableReason,
        mode: data.resolvedMode,
        marksFormat: data.resolvedMarksFormat,
        subject: academicContext.subject,
        questionText: cleanQ,
        createdAtMs: aiMs,
        localTimestamp: new Date(aiMs).toLocaleTimeString([], {
          hour: 'numeric',
          minute: '2-digit',
        }),
      };

      const nextConvMessages = [...priorSavedMessages, userMsg, aiMsg];
      const nextConvRecord: ConversationRecord = existingConv
        ? {
            ...existingConv,
            messageCount: nextConvMessages.length,
            lastMessagePreview: data.answer.slice(0, 80),
            updatedAtMs: aiMs,
          }
        : {
            id: targetConvId,
            userId: 'student',
            title: cleanQ.slice(0, 60),
            category: categoryUsed,
            messageCount: nextConvMessages.length,
            lastMessagePreview: data.answer.slice(0, 80),
            createdAtMs: userMsg.createdAtMs ?? nowMs,
            updatedAtMs: aiMs,
          };

      const nextConversations = [
        nextConvRecord,
        ...conversations.filter((c) => c.id !== targetConvId),
      ];
      const nextMessagesByConv = {
        ...messagesByConv,
        [targetConvId]: nextConvMessages,
      };

      try {
        await saveConversationAndMessagesToDb(nextConvRecord, [userMsg, aiMsg], {
          conversations: nextConversations,
          messagesByConv: nextMessagesByConv,
        });
      } catch (storageErr) {
        console.warn('Conversation storage warning:', storageErr);
        setChatError('Answer received, but browser storage could not persist it permanently.');
      }

      setConversations(nextConversations);
      setMessagesByConv(nextMessagesByConv);
      setActiveConversationId(targetConvId);
      setPendingUserMsgByConv((prev) => {
        const next = { ...prev };
        delete next[targetConvId];
        return next;
      });
      if (!existingConv) {
        setDraftConversationId(generateConversationId());
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        console.error('[Chat API Error]', {
          category: err.category,
          status: err.status ?? null,
          errorCode: err.errorCode ?? null,
          message: err.message,
        });
      }
      const msg = err instanceof Error ? err.message : 'Unable to get AI response.';
      setChatError(msg);
      setLastFailedQuestion(cleanQ);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleTransformAnswer = async (
    msg: MessageRecord,
    action: 'regenerate' | 'shorter' | 'simple'
  ) => {
    if (isGenerating) return;
    const msgIdx = displayedMessages.findIndex((m) => m.id === msg.id);
    let sourceQuestion = msg.questionText || '';
    if (!sourceQuestion && msgIdx > 0) {
      for (let i = msgIdx - 1; i >= 0; i--) {
        if (displayedMessages[i].sender === 'user') {
          sourceQuestion = displayedMessages[i].text;
          break;
        }
      }
    }
    if (!sourceQuestion) sourceQuestion = activeConversation?.title || 'Academic Study Query';

    if (action === 'regenerate') {
      await handleSendMessage(sourceQuestion);
      return;
    }

    setChatError(null);
    setIsGenerating(true);

    try {
      const data = await fetchApiJson<{
        success?: boolean;
        answer?: string;
        sources?: string[];
        resolvedMode?: 'normal' | 'exam';
        error?: string;
        errorCode?: string;
      }>(
        '/api/chat',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: sourceQuestion,
            history: [],
            category: activeCategory,
            knowledgeBaseItems,
            voiceLang,
            mode: msg.mode || chatMode,
            searchMode: 'ai',
            marksFormat,
            academicContext,
            transformAction: action,
            previousAnswer: msg.text,
          }),
        },
        45000
      );

      if (!data.answer) {
        throw new ApiClientError(data.error || 'Could not transform the answer.', {
          category: 'provider',
          errorCode: 'AI_EMPTY_RESPONSE',
        });
      }

      const tagLabel = action === 'shorter' ? 'Quick Revision' : 'Simple Language';
      const sources = msg.sources && msg.sources.length > 0 ? msg.sources : data.sources;
      const targetConvId = activeConversationId ?? draftConversationId;
      const existingConv = conversations.find((c) => c.id === targetConvId) ?? null;
      const priorMessages = existingConv ? messagesByConv[targetConvId] || [] : [];
      const nowMs = Date.now();

      const aiMsg: MessageRecord = {
        id: generateMessageId('a'),
        conversationId: targetConvId,
        userId: 'ai',
        sender: 'ai',
        text: data.answer,
        sources,
        mode: data.resolvedMode || msg.mode,
        marksFormat: tagLabel,
        subject: msg.subject || academicContext.subject,
        questionText: sourceQuestion,
        createdAtMs: nowMs,
        localTimestamp: new Date(nowMs).toLocaleTimeString([], {
          hour: 'numeric',
          minute: '2-digit',
        }),
      };

      const nextMessages = [...priorMessages, aiMsg];
      const nextConvRecord: ConversationRecord = existingConv
        ? {
            ...existingConv,
            messageCount: nextMessages.length,
            lastMessagePreview: data.answer.slice(0, 80),
            updatedAtMs: nowMs,
          }
        : {
            id: targetConvId,
            userId: 'student',
            title: sourceQuestion.slice(0, 60),
            category: activeCategory,
            messageCount: nextMessages.length,
            lastMessagePreview: data.answer.slice(0, 80),
            createdAtMs: nowMs,
            updatedAtMs: nowMs,
          };

      const nextConversations = [
        nextConvRecord,
        ...conversations.filter((c) => c.id !== targetConvId),
      ];
      const nextMessagesByConv = {
        ...messagesByConv,
        [targetConvId]: nextMessages,
      };

      try {
        await saveConversationAndMessagesToDb(nextConvRecord, [aiMsg], {
          conversations: nextConversations,
          messagesByConv: nextMessagesByConv,
        });
      } catch (storageErr) {
        console.warn('Transform storage warning:', storageErr);
      }

      setConversations(nextConversations);
      setMessagesByConv(nextMessagesByConv);
      setActiveConversationId(targetConvId);
      if (!existingConv) {
        setDraftConversationId(generateConversationId());
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to update answer format.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveToNotes = async (msg: MessageRecord, questionText: string) => {
    const noteTitle = questionText.slice(0, 120) || 'Saved Study Note';
    setStudyNotes((prev) => [
      {
        id: `sn-${Date.now()}`,
        userId: 'student',
        title: noteTitle,
        question: questionText,
        answer: msg.text,
        subject: msg.subject || academicContext.subject,
        course: academicContext.course,
        semester: academicContext.semester,
        marksFormat: msg.marksFormat || marksFormat,
        sources: msg.sources,
        localCreatedAt: new Date().toLocaleDateString(),
      },
      ...prev,
    ]);
  };

  const handleDeleteStudyNote = async (noteId: string) => {
    setStudyNotes((prev) => prev.filter((n) => n.id !== noteId));
  };

  const handleUploadStudyMaterial = async (input: {
    file: File;
    title: string;
    subject: string;
    docType: string;
  }) => {
    const base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Could not read PDF file.'));
      };
      reader.onerror = () => reject(new Error('Failed to read PDF file.'));
      reader.readAsDataURL(input.file);
    });

    const parsed = await fetchApiJson<{
      success?: boolean;
      summary?: string;
      chunks?: string[];
      error?: string;
      errorCode?: string;
    }>(
      '/api/parse-pdf',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: input.file.name,
          base64Data,
        }),
      },
      50000
    );

    if (!parsed.chunks) {
      throw new ApiClientError(parsed.error || 'Failed to parse study PDF.', {
        category: 'provider',
        errorCode: 'PDF_PARSE_EMPTY',
      });
    }

    const matId = `sm-${Date.now()}`;
    setStudyMaterials((prev) => [
      {
        id: matId,
        userId: 'student',
        title: input.title,
        subject: input.subject,
        docType: input.docType,
        fileName: input.file.name,
        fileSize: input.file.size,
        summary: parsed.summary || input.title,
        chunkCount: parsed.chunks!.length,
      },
      ...prev,
    ]);
    setStudyChunks((prev) => [
      ...parsed.chunks!.map((content, idx) => ({
        id: `${matId}-${idx}`,
        userId: 'student',
        materialId: matId,
        docTitle: input.title,
        subject: input.subject,
        chunkIndex: idx,
        content,
      })),
      ...prev,
    ]);
  };

  const handleDeleteStudyMaterial = async (materialId: string) => {
    setStudyMaterials((prev) => prev.filter((m) => m.id !== materialId));
    setStudyChunks((prev) => prev.filter((c) => c.materialId !== materialId));
  };

  const handleAttachImage = (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      setChatError('Please choose an image smaller than 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachedImage({
          base64: reader.result,
          mimeType: file.type || 'image/jpeg',
          name: file.name,
        });
        navigateToChat();
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRenameConversation = async (id: string, title: string) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    const existing = conversations.find((c) => c.id === id);
    if (!existing) return;

    const updated: ConversationRecord = {
      ...existing,
      title: cleanTitle,
    };
    const nextConversations = conversations.map((c) => (c.id === id ? updated : c));
    setConversations(nextConversations);

    try {
      await updateConversationInDb(updated, nextConversations, messagesByConv);
    } catch {
      setChatError('Could not save the renamed conversation title.');
    }
  };

  const handleDeleteConversation = async (id?: string | null) => {
    const targetId = id || activeConversationId;
    if (!targetId) {
      setPendingUserMsgByConv((prev) => {
        const next = { ...prev };
        delete next[draftConversationId];
        return next;
      });
      setDraftConversationId(generateConversationId());
      setChatError(null);
      return;
    }

    const nextConversations = conversations.filter((c) => c.id !== targetId);
    const nextMessagesByConv = { ...messagesByConv };
    delete nextMessagesByConv[targetId];

    setConversations(nextConversations);
    setMessagesByConv(nextMessagesByConv);
    setPendingUserMsgByConv((prev) => {
      const next = { ...prev };
      delete next[targetId];
      return next;
    });

    if (activeConversationId === targetId) {
      setActiveConversationId(null);
      setDraftConversationId(generateConversationId());
      setChatError(null);
      setLastFailedQuestion(null);
    }

    try {
      await deleteConversationFromDb(targetId, nextConversations, nextMessagesByConv);
    } catch {
      setChatError('Could not delete conversation from browser storage.');
    }
  };

  const handleClearAllHistory = async () => {
    setConversations([]);
    setMessagesByConv({});
    setPendingUserMsgByConv({});
    setActiveConversationId(null);
    setDraftConversationId(generateConversationId());
    setChatError(null);
    setLastFailedQuestion(null);
    try {
      await clearAllConversationsFromDb();
    } catch {
      setChatError('Could not clear all conversation history from browser storage.');
    }
  };

  const disabledAdminAction = async () => {
    throw new Error('College knowledge base management is read-only in public mode.');
  };

  if (isDesktop) {
    return (
      <DesktopWorkspace
        activeSection={desktopSection}
        onSelectSection={setDesktopSection}
        userName="Student"
        userEmail={null}
        userPhotoUrl={null}
        isAdmin={isAdmin}
        faqs={activeFaqs}
        notices={activeNotices}
        documents={documents}
        studyMaterials={studyMaterials}
        studyNotes={studyNotes}
        conversations={conversations}
        activeConversationId={activeConversationId}
        conversationTitle={activeConversation?.title || 'New Student Query'}
        activeCategory={activeCategory || activeConversation?.category}
        messages={displayedMessages}
        messagesByConv={messagesByConv}
        studentQueries={studentQueries}
        isGenerating={isGenerating}
        chatError={chatError}
        voiceLang={voiceLang}
        onVoiceLangChange={setVoiceLang}
        voiceOutputEnabled={voiceOutputEnabled}
        onToggleVoiceOutput={() => setVoiceOutputEnabled((prev) => !prev)}
        chatMode={chatMode}
        onChatModeChange={setChatMode}
        searchMode={searchMode}
        onSearchModeChange={setSearchMode}
        marksFormat={marksFormat}
        onMarksFormatChange={setMarksFormat}
        academicContext={academicContext}
        onAcademicContextChange={setAcademicContext}
        attachedImage={attachedImage}
        onAttachImage={handleAttachImage}
        onClearAttachedImage={() => setAttachedImage(null)}
        onStartNewChat={handleStartNewChat}
        onSendMessage={(q, cat) => handleSendMessage(q, cat)}
        onTransformAnswer={handleTransformAnswer}
        onSaveToNotes={handleSaveToNotes}
        onRetryLast={
          lastFailedQuestion ? () => handleSendMessage(lastFailedQuestion, undefined, true) : undefined
        }
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onDeleteConversation={handleDeleteConversation}
        onClearAllHistory={handleClearAllHistory}
        onDeleteStudyNote={handleDeleteStudyNote}
        onUploadStudyMaterial={handleUploadStudyMaterial}
        onDeleteStudyMaterial={handleDeleteStudyMaterial}
        onAdminAddFaq={disabledAdminAction}
        onAdminUpdateFaq={disabledAdminAction}
        onAdminDeleteFaq={disabledAdminAction}
        onAdminAddNotice={disabledAdminAction}
        onAdminDeleteNotice={disabledAdminAction}
        onAdminUploadPdf={disabledAdminAction}
        onAdminDeleteDoc={disabledAdminAction}
      />
    );
  }

  return (
    <main
      className={`relative w-full arobix-canvas-bg flex flex-col ${
        mobileView === 'chat' ? 'h-[100dvh] overflow-hidden' : 'min-h-[100dvh] overflow-x-hidden'
      }`}
    >
      {/* MOBILE & TABLET TOP HEADER (< lg) — single clean bar */}
      <header className="lg:hidden sticky top-0 z-30 h-[48px] w-full px-3 bg-[#FAF5E4]/95 backdrop-blur-md border-b border-[#E6DEC8] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Open navigation menu"
            className="w-[36px] h-[36px] rounded-full bg-[#FFFEFA] border border-[#E5DCC4] flex items-center justify-center text-[#141414] shrink-0 cursor-pointer"
          >
            <svg width="16" height="13" viewBox="0 0 15 12" fill="none" aria-hidden="true">
              <path d="M1.5 1.5H13.5" stroke="#18181B" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M1.5 6H13.5" stroke="#18181B" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M1.5 10.5H13.5" stroke="#18181B" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>

          <button
            type="button"
            onClick={navigateToChat}
            className="flex items-center gap-2 min-w-0 cursor-pointer"
            aria-label="Arobix AI Chat Home"
          >
            <span className="w-[30px] h-[30px] rounded-full bg-[#FFFEFA] border border-[#E5DCC4] flex items-center justify-center shrink-0">
              <ArobixLogo size={15} />
            </span>
            <span className="text-[14px] font-bold tracking-[-0.02em] text-[#141414] truncate">
              Arobix
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {mobileView !== 'chat' ? (
            <button
              type="button"
              onClick={navigateToChat}
              className="h-[32px] px-3 rounded-full bg-[#FFFEFA] border border-[#E2D8BE] text-[#141414] text-[11.5px] font-medium whitespace-nowrap cursor-pointer"
            >
              Back to Chat
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleStartNewChat()}
              className="h-[32px] px-3 rounded-full bg-[#141414] text-white text-[11.5px] font-medium whitespace-nowrap cursor-pointer"
            >
              + New Chat
            </button>
          )}
        </div>
      </header>

      {/* MOBILE / TABLET UNIFIED SIDEBAR DRAWER */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <nav
            aria-label="Mobile navigation menu"
            className="relative z-10 w-[300px] max-w-[86vw] h-full bg-[#FAF5E4] p-4 flex flex-col gap-3 shadow-2xl border-r border-[#E6DEC8]"
          >
            <div className="flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-[#FFFEFA] border border-[#E5DCC4] flex items-center justify-center">
                  <ArobixLogo size={16} />
                </div>
                <span className="text-[15px] font-bold text-[#141414]">Arobix</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="w-9 h-9 rounded-full bg-[#FFFEFA] border border-[#E5DCC4] flex items-center justify-center text-[#141414] cursor-pointer"
              >
                ✕
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleStartNewChat()}
              className="shrink-0 w-full h-[40px] rounded-2xl bg-[#141414] text-white text-[13px] font-medium flex items-center justify-center gap-2 cursor-pointer"
            >
              <span className="text-[#FCE573] font-bold">+</span>
              <span>New Chat</span>
            </button>

            <div className="space-y-1 shrink-0">
              {[
                {
                  label: 'AI Assistant',
                  active: mobileView === 'chat',
                  onClick: navigateToChat,
                },
                {
                  label: 'Exam Preparation',
                  active: mobileView === 'hub' && hubTab === 'notes',
                  onClick: () => navigateToHubTab('notes'),
                },
                {
                  label: 'College Information',
                  active: mobileView === 'hub' && hubTab === 'kb',
                  onClick: () => navigateToHubTab('kb'),
                },
                {
                  label: 'Settings',
                  active: mobileView === 'settings',
                  onClick: () => {
                    setMobileView('settings');
                    setMobileDrawerOpen(false);
                  },
                },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  className={`w-full min-h-[42px] px-3.5 rounded-xl text-left text-[13px] font-medium transition-colors cursor-pointer flex items-center gap-2.5 ${
                    item.active
                      ? 'bg-[#FFFEFA] text-[#141414] border border-[#E2D8BE] font-semibold'
                      : 'text-[#424246] hover:bg-[#FFFEFA]/70'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      item.active ? 'bg-[#EE3D1D]' : 'bg-[#C9B789]'
                    }`}
                  />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>

            {/* Search & Previous Conversations inside Mobile Drawer */}
            <div className="pt-3 border-t border-[#E6DEC8] flex-1 min-h-0 flex flex-col gap-2">
              <div className="flex items-center justify-between px-1 shrink-0">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#5E5C54]">
                  Previous Chats ({conversations.length})
                </span>
                {conversations.length > 0 && !drawerConfirmClearAll && (
                  <button
                    type="button"
                    onClick={() => setDrawerConfirmClearAll(true)}
                    className="text-[11px] font-medium text-[#B91C1C] hover:underline cursor-pointer"
                  >
                    Clear History
                  </button>
                )}
              </div>

              <input
                type="search"
                value={drawerSearch}
                onChange={(e) => setDrawerSearch(e.target.value)}
                placeholder="Search conversations..."
                className="shrink-0 w-full h-[36px] rounded-xl bg-[#FFFEFA] px-3 text-[12px] text-[#141414] placeholder:text-[#78746A] border border-[#E5DCC4] focus:outline-none"
              />

              {drawerConfirmClearAll && conversations.length > 0 && (
                <div className="shrink-0 rounded-xl bg-red-50 border border-red-200 p-2.5 space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#B91C1C]">
                    Clear all {conversations.length} saved chats?
                  </p>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDrawerConfirmClearAll(false)}
                      className="px-2.5 py-1 rounded-lg bg-white text-[11px] font-medium text-[#555558] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await handleClearAllHistory();
                        setDrawerConfirmClearAll(false);
                        setDrawerConfirmDeleteId(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#B91C1C] text-white text-[11px] font-medium cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-1.5">
                {filteredDrawerConversations.length === 0 ? (
                  <p className="px-1 py-4 text-[12px] text-[#66666A] text-center">
                    {drawerSearch.trim() ? 'No matching conversations.' : 'No saved conversations yet.'}
                  </p>
                ) : (
                  filteredDrawerConversations.map((c) => {
                    const selected = c.id === activeConversationId;
                    return (
                      <div
                        key={c.id}
                        className={`rounded-xl px-2.5 py-2 transition-colors ${
                          selected ? 'bg-[#EEF4DE] border border-[#CBD9AA]' : 'bg-[#FFFEFA]/80 border border-[#EDE6D2]'
                        }`}
                      >
                        {drawerEditingId === c.id ? (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (drawerEditingTitle.trim()) {
                                await handleRenameConversation(c.id, drawerEditingTitle.trim());
                              }
                              setDrawerEditingId(null);
                            }}
                            className="flex items-center gap-1"
                          >
                            <input
                              type="text"
                              value={drawerEditingTitle}
                              onChange={(e) => setDrawerEditingTitle(e.target.value)}
                              className="flex-1 min-w-0 bg-white rounded-lg px-2 py-1 text-[12px] focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="submit"
                              className="px-2 py-1 rounded-lg bg-[#0B0B0D] text-white text-[11px] font-medium cursor-pointer"
                            >
                              Save
                            </button>
                          </form>
                        ) : drawerConfirmDeleteId === c.id ? (
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-semibold text-[#B91C1C] truncate">
                              Delete &ldquo;{c.title}&rdquo;?
                            </p>
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDrawerConfirmDeleteId(null)}
                                className="px-2 py-0.5 rounded-lg bg-white text-[10.5px] font-medium text-[#555558] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await handleDeleteConversation(c.id);
                                  setDrawerConfirmDeleteId(null);
                                }}
                                className="px-2 py-0.5 rounded-lg bg-[#B91C1C] text-white text-[10.5px] font-medium cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <button
                              type="button"
                              onClick={() => {
                                setDrawerConfirmDeleteId(null);
                                handleSelectConversation(c.id);
                                navigateToChat();
                              }}
                              className="w-full text-left cursor-pointer"
                            >
                              <p className="text-[12.5px] font-medium text-[#141414] truncate">
                                {c.title}
                              </p>
                              <p className="text-[10.5px] text-[#66666A] tabular-nums">
                                {c.messageCount} messages
                              </p>
                            </button>
                            <div className="flex items-center justify-end gap-3 text-[10.5px]">
                              <button
                                type="button"
                                onClick={() => {
                                  setDrawerConfirmDeleteId(null);
                                  setDrawerEditingId(c.id);
                                  setDrawerEditingTitle(c.title);
                                }}
                                className="font-medium text-[#555558] cursor-pointer"
                              >
                                Rename
                              </button>
                              <button
                                type="button"
                                onClick={() => setDrawerConfirmDeleteId(c.id)}
                                className="font-medium text-[#B91C1C] cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </nav>
        </div>
      )}

      {/* MOBILE WORKSPACE CONTAINER */}
      <div
        className={`relative z-10 w-full flex-1 min-h-0 ${
          mobileView === 'chat'
            ? 'h-[calc(100dvh-48px)]'
            : 'px-3 py-4 overflow-y-auto'
        }`}
      >
        {mobileView === 'chat' && (
          <div ref={chatRef} className="w-full h-full min-h-0">
            <ArobixChatPanel
              conversationTitle={activeConversation?.title || 'New Conversation'}
              activeConversationId={activeConversationId}
              activeCategory={activeCategory || activeConversation?.category}
              messages={displayedMessages}
              isGenerating={isGenerating}
              errorMessage={chatError}
              voiceLang={voiceLang}
              onVoiceLangChange={setVoiceLang}
              voiceOutputEnabled={voiceOutputEnabled}
              onToggleVoiceOutput={() => setVoiceOutputEnabled((prev) => !prev)}
              chatMode={chatMode}
              onChatModeChange={setChatMode}
              searchMode={searchMode}
              onSearchModeChange={setSearchMode}
              marksFormat={marksFormat}
              onMarksFormatChange={setMarksFormat}
              academicContext={academicContext}
              onAcademicContextChange={setAcademicContext}
              attachedImage={attachedImage}
              onAttachImage={handleAttachImage}
              onClearAttachedImage={() => setAttachedImage(null)}
              onSendMessage={(q) => handleSendMessage(q)}
              onTransformAnswer={handleTransformAnswer}
              onSaveToNotes={handleSaveToNotes}
              onUploadStudyPdf={handleUploadStudyMaterial}
              onRetryLast={
                lastFailedQuestion
                  ? () => handleSendMessage(lastFailedQuestion, undefined, true)
                  : undefined
              }
              onNewChat={() => handleStartNewChat()}
              onRenameChat={(title) => {
                if (activeConversationId) {
                  handleRenameConversation(activeConversationId, title);
                }
              }}
              onDeleteChat={() => handleDeleteConversation(activeConversationId)}
              onOpenHistory={() => setMobileDrawerOpen(true)}
            />
          </div>
        )}

        {mobileView === 'hub' && (
          <div ref={hubRef} className="w-full max-w-[560px] mx-auto">
            <ArobixHubPanel
              userName="Student"
              userPhotoUrl={null}
              isAdmin={isAdmin}
              activeTab={hubTab}
              onTabChange={setHubTab}
              faqs={activeFaqs}
              notices={activeNotices}
              documents={documents}
              studyMaterials={studyMaterials}
              studyNotes={studyNotes}
              conversations={conversations}
              activeConversationId={activeConversationId}
              messagesByConv={messagesByConv}
              studentQueries={studentQueries}
              onStartNewChat={handleStartNewChat}
              onAskQuestion={(q, cat) => {
                handleSendMessage(q, cat);
              }}
              onAttachImage={handleAttachImage}
              onFocusVoiceInput={navigateToChat}
              onSelectConversation={(id) => {
                handleSelectConversation(id);
                navigateToChat();
              }}
              onRenameConversation={handleRenameConversation}
              onDeleteConversation={(id) => handleDeleteConversation(id)}
              onClearAllHistory={handleClearAllHistory}
              onDeleteStudyNote={handleDeleteStudyNote}
              onUploadStudyMaterial={handleUploadStudyMaterial}
              onDeleteStudyMaterial={handleDeleteStudyMaterial}
              onAdminAddFaq={disabledAdminAction}
              onAdminUpdateFaq={disabledAdminAction}
              onAdminDeleteFaq={disabledAdminAction}
              onAdminAddNotice={disabledAdminAction}
              onAdminDeleteNotice={disabledAdminAction}
              onAdminUploadPdf={disabledAdminAction}
              onAdminDeleteDoc={disabledAdminAction}
            />
          </div>
        )}

        {mobileView === 'settings' && (
          <section className="w-full max-w-[560px] mx-auto rounded-2xl bg-white border border-black/[0.06] p-4 space-y-4">
            <div>
              <h1 className="text-[17px] font-bold text-[#141414]">Assistant Settings</h1>
              <p className="text-[12px] text-[#555558]">
                Preferences apply across AI Assistant and Exam Preparation.
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="mobile-settings-voice"
                  className="text-[12px] font-semibold text-[#141414] block"
                >
                  Voice Language
                </label>
                <select
                  id="mobile-settings-voice"
                  value={voiceLang}
                  onChange={(e) => setVoiceLang(e.target.value as VoiceLanguage)}
                  className="w-full h-[40px] rounded-xl bg-[#FAF8EE] px-3 text-[13px] text-[#141414] focus:outline-none"
                >
                  {VOICE_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <span className="text-[12px] font-semibold text-[#141414] block">
                  Voice Auto-Speak Responses
                </span>
                <button
                  type="button"
                  onClick={() => setVoiceOutputEnabled((prev) => !prev)}
                  className={`w-full h-[40px] rounded-xl px-4 text-[13px] font-medium flex items-center justify-between cursor-pointer ${
                    voiceOutputEnabled ? 'bg-[#0B0B0D] text-white' : 'bg-[#FAF8EE] text-[#141414]'
                  }`}
                >
                  <span>{voiceOutputEnabled ? 'Auto-Speak Enabled' : 'Auto-Speak Off'}</span>
                  <span>{voiceOutputEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="mobile-settings-mode"
                  className="text-[12px] font-semibold text-[#141414] block"
                >
                  Default Assistant Mode
                </label>
                <select
                  id="mobile-settings-mode"
                  value={chatMode}
                  onChange={(e) => setChatMode(e.target.value as ChatMode)}
                  className="w-full h-[40px] rounded-xl bg-[#FAF8EE] px-3 text-[13px] text-[#141414] focus:outline-none"
                >
                  <option value="auto">Auto (Smart Routing)</option>
                  <option value="normal">College Queries</option>
                  <option value="exam">Exam Preparation</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="mobile-settings-marks"
                  className="text-[12px] font-semibold text-[#141414] block"
                >
                  Default Marks Format
                </label>
                <select
                  id="mobile-settings-marks"
                  value={marksFormat}
                  onChange={(e) => setMarksFormat(e.target.value as MarksFormat)}
                  className="w-full h-[40px] rounded-xl bg-[#FAF8EE] px-3 text-[13px] text-[#141414] focus:outline-none"
                >
                  {MARKS_FORMAT_OPTIONS.map((fmt) => (
                    <option key={fmt} value={fmt}>{fmt}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="mobile-settings-source"
                  className="text-[12px] font-semibold text-[#141414] block"
                >
                  Default Search Strategy
                </label>
                <select
                  id="mobile-settings-source"
                  value={searchMode}
                  onChange={(e) => setSearchMode(e.target.value as SearchSourceMode)}
                  className="w-full h-[40px] rounded-xl bg-[#FAF8EE] px-3 text-[13px] text-[#141414] focus:outline-none"
                >
                  <option value="auto">Auto (College + Live Web + AI)</option>
                  <option value="college">College Docs Only</option>
                  <option value="web">Prioritize Live Web Search</option>
                  <option value="ai">Direct AI Answer</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="mobile-settings-course"
                  className="text-[12px] font-semibold text-[#141414] block"
                >
                  Default Course
                </label>
                <select
                  id="mobile-settings-course"
                  value={academicContext.course}
                  onChange={(e) =>
                    setAcademicContext({ ...academicContext, course: e.target.value })
                  }
                  className="w-full h-[40px] rounded-xl bg-[#FAF8EE] px-3 text-[13px] text-[#141414] focus:outline-none"
                >
                  {COURSE_OPTIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
