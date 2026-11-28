/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArobixOnboardingPanel } from './components/ArobixOnboardingPanel';
import { ArobixHubPanel, HubTab } from './components/ArobixHubPanel';
import { ArobixChatPanel } from './components/ArobixChatPanel';
import { ArobixLogo } from './components/ArobixIcons';
import { DesktopSection, DesktopWorkspace } from './components/DesktopWorkspace';
import { testFirestoreConnection } from './lib/firebase';
import { parseApiJsonResponse } from './lib/apiClient';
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
  INITIAL_VERIFIED_FAQS,
  INITIAL_VERIFIED_NOTICES,
  KnowledgeChunk,
  KnowledgeDoc,
  MarksFormat,
  SearchSourceMode,
  SourceStrategy,
} from './lib/seedData';
import { VoiceLanguage } from './lib/speech';

type MobileView = 'hub' | 'chat' | 'overview';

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
  text: 'Hello! I am your **AI-Powered College Student Query & Exam Assistant**.\n\n- **College Query Mode:** Ask about exam timetables, hall tickets, fees, bonafide certificates, attendance rules, or placements.\n- **Exam Preparation Mode:** Ask for **2, 5, 10, or 15-mark** university answers, definitions, comparison tables, diagrams, or short notes (e.g. PHP, JavaScript, MVC, DBMS, AI, Python, Java).',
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
  const isDesktop = useIsDesktop();
  const [desktopSection, setDesktopSection] = useState<DesktopSection>('dashboard');
  const [mobileView, setMobileView] = useState<MobileView>('hub');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'chats' | 'notes'>('chats');

  // Hub & Chat state (multi-thread chat history persisted in IndexedDB)
  const [hubTab, setHubTab] = useState<HubTab>('home');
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
      if (tab === 'history') setDesktopSection('history');
      else if (tab === 'notes') setDesktopSection('exam');
      else if (tab === 'kb' || tab === 'admin') setDesktopSection('college');
      else setDesktopSection('dashboard');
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
      const res = await fetch('/api/chat', {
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
      });

      const data = await parseApiJsonResponse<{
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
      }>(res, '/api/chat');

      if (!data.answer) {
        throw new Error(data.error || 'AI service returned an empty answer.');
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
      const res = await fetch('/api/chat', {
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
      });

      const data = await parseApiJsonResponse<{
        success?: boolean;
        answer?: string;
        sources?: string[];
        resolvedMode?: 'normal' | 'exam';
        error?: string;
      }>(res, '/api/chat');

      if (!data.answer) {
        throw new Error(data.error || 'Could not transform the answer.');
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

    const parseRes = await fetch('/api/parse-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: input.file.name,
        base64Data,
      }),
    });

    const parsed = await parseApiJsonResponse<{
      success?: boolean;
      summary?: string;
      chunks?: string[];
      error?: string;
    }>(parseRes, '/api/parse-pdf');

    if (!parsed.chunks) {
      throw new Error(parsed.error || 'Failed to parse study PDF.');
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
      className={`relative w-full arobix-canvas-bg flex flex-col lg:flex-row lg:items-center lg:justify-center ${
        mobileView === 'chat'
          ? 'h-[100dvh] overflow-hidden lg:min-h-[100dvh] lg:h-auto lg:overflow-x-hidden'
          : 'min-h-[100dvh] overflow-x-hidden'
      }`}
    >
      {/* Subtle orbital ring behind center composition */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] sm:w-[760px] sm:h-[760px] xl:w-[920px] xl:h-[920px] rounded-full border border-white/55"
      />

      {/* MOBILE & TABLET TOP HEADER (< lg) — compact sticky bar */}
      <header
        className={`lg:hidden sticky top-0 z-30 w-full px-3 bg-[#EFEBD6]/95 backdrop-blur-md border-b border-black/[0.06] flex items-center justify-between gap-2 shrink-0 ${
          mobileView === 'chat' ? 'h-[48px]' : 'h-[54px] px-3.5'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => navigateToHubTab('home')}
            className={`${
              mobileView === 'chat' ? 'w-[34px] h-[34px]' : 'w-[38px] h-[38px]'
            } rounded-full bg-white flex items-center justify-center shadow-xs shrink-0 cursor-pointer`}
            aria-label="Arobix Home"
          >
            <ArobixLogo size={mobileView === 'chat' ? 16 : 18} />
          </button>
          <div className="min-w-0">
            <p className="text-[13.5px] font-bold text-[#141414] leading-tight truncate">
              Arobix Assistant
            </p>
            <p className="text-[10px] text-[#555558] leading-tight truncate">
              {mobileView === 'chat'
                ? chatMode === 'exam'
                  ? 'Exam Prep Mode'
                  : chatMode === 'normal'
                  ? 'College Query Mode'
                  : 'Smart Auto Mode'
                : 'College & Exam Hub'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setMobileView(mobileView === 'chat' ? 'hub' : 'chat')}
            className="h-[32px] px-3 rounded-full bg-[#0B0B0D] text-white text-[11px] font-medium whitespace-nowrap cursor-pointer"
          >
            {mobileView === 'chat' ? 'Dashboard' : 'Open Chat'}
          </button>

          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Open navigation menu"
            className={`${
              mobileView === 'chat' ? 'w-[38px] h-[38px]' : 'w-[44px] h-[44px]'
            } rounded-full bg-white flex items-center justify-center text-[#141414] shadow-xs cursor-pointer`}
          >
            <svg width="16" height="13" viewBox="0 0 15 12" fill="none">
              <path d="M1.5 1.5H13.5" stroke="#18181B" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M1.5 6H13.5" stroke="#18181B" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M1.5 10.5H13.5" stroke="#18181B" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </header>

      {/* MOBILE / TABLET HAMBURGER NAVIGATION DRAWER */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <nav
            aria-label="Mobile navigation menu"
            className="relative z-10 w-[285px] max-w-[84vw] h-full bg-[#FAF7EB] p-5 flex flex-col justify-between shadow-2xl overflow-y-auto"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-full bg-white flex items-center justify-center shadow-xs">
                    <ArobixLogo size={18} />
                  </div>
                  <span className="text-[15px] font-bold text-[#141414]">Arobix Menu</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="w-10 h-10 rounded-full bg-white flex items-center justify-center text-[#141414] cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-1.5">
                {[
                  {
                    label: '+ New Chat',
                    active: false,
                    onClick: () => handleStartNewChat(),
                  },
                  {
                    label: 'Student Dashboard',
                    active: mobileView === 'hub' && hubTab === 'home',
                    onClick: () => navigateToHubTab('home'),
                  },
                  {
                    label: 'AI Chatbot & Exam Prep',
                    active: mobileView === 'chat',
                    onClick: navigateToChat,
                  },
                  {
                    label: `Chat History (${conversations.length})`,
                    active: mobileView === 'hub' && hubTab === 'history',
                    onClick: () => navigateToHubTab('history'),
                  },
                  {
                    label: `Saved Study Notes (${studyNotes.length})`,
                    active: mobileView === 'hub' && hubTab === 'notes',
                    onClick: () => navigateToHubTab('notes'),
                  },
                  {
                    label: 'Knowledge Base & Syllabus PDFs',
                    active: mobileView === 'hub' && hubTab === 'kb',
                    onClick: () => navigateToHubTab('kb'),
                  },
                  {
                    label: 'Assistant Overview',
                    active: mobileView === 'overview',
                    onClick: () => {
                      setMobileView('overview');
                      setMobileDrawerOpen(false);
                    },
                  },
                  {
                    label: 'College Overview',
                    active: mobileView === 'hub' && hubTab === 'admin',
                    onClick: () => navigateToHubTab('admin'),
                  },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    className={`w-full min-h-[44px] px-3.5 rounded-2xl text-left text-[13px] font-medium transition-colors cursor-pointer ${
                      item.active
                        ? 'bg-[#0B0B0D] text-white'
                        : 'bg-white/80 text-[#141414] hover:bg-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </nav>
        </div>
      )}

      {/* RESPONSIVE WORKSPACE CONTAINER (360px Mobile -> 768px Tablet -> 1024-1440px Laptop -> 1441px+ Desktop) */}
      <div
        className={`relative z-10 w-full mx-auto ${
          mobileView === 'chat'
            ? 'flex-1 min-h-0 h-[calc(100dvh-48px)] lg:h-auto max-w-none lg:max-w-[1440px] p-0 lg:py-5 lg:px-6 xl:px-8'
            : 'max-w-[1440px] px-3 sm:px-5 pt-3 pb-20 lg:py-5 lg:px-6 xl:px-8'
        } flex flex-col lg:flex-row lg:items-stretch justify-center gap-5 xl:gap-6`}
      >
        {/* LEFT COLUMN: Onboarding Hero + Desktop Sidebar (Chat History & Saved Notes) */}
        <aside
          aria-label="Assistant Overview and Sidebar"
          className={`${
            mobileView === 'overview' ? 'flex' : 'hidden lg:flex'
          } flex-col gap-4 w-full max-w-[440px] mx-auto lg:mx-0 lg:w-[290px] xl:w-[310px] shrink-0`}
        >
          <ArobixOnboardingPanel
            kbCounts={{
              faqs: activeFaqs.length,
              notices: activeNotices.length,
              docs: documents.length + studyMaterials.length,
            }}
            onGetStarted={() => {
              navigateToChat();
            }}
            onOpenKnowledgeBase={() => {
              navigateToHubTab('kb');
            }}
          />

          {/* Desktop Sidebar: Quick Chat History & Saved Notes */}
          <div className="hidden lg:flex flex-col flex-1 min-h-[240px] max-h-[324px] rounded-[28px] bg-white arobix-panel-shadow p-4 overflow-hidden">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-black/[0.05]">
              <div className="flex items-center gap-1 p-0.5 rounded-full bg-[#FAF8EE]">
                <button
                  type="button"
                  onClick={() => setSidebarTab('chats')}
                  className={`px-3 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                    sidebarTab === 'chats' ? 'bg-[#0B0B0D] text-white' : 'text-[#555558]'
                  }`}
                >
                  Chats ({conversations.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('notes')}
                  className={`px-3 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                    sidebarTab === 'notes' ? 'bg-[#0B0B0D] text-white' : 'text-[#555558]'
                  }`}
                >
                  Notes ({studyNotes.length})
                </button>
              </div>

              <button
                type="button"
                onClick={() => handleStartNewChat()}
                className="text-[11px] font-semibold text-[#141414] hover:underline cursor-pointer"
              >
                + New
              </button>
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar pt-2 space-y-1.5">
              {sidebarTab === 'chats' ? (
                conversations.length === 0 ? (
                  <p className="text-[11.5px] text-[#66666A] py-4 text-center">
                    No saved chats yet. Start asking questions!
                  </p>
                ) : (
                  conversations.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSelectConversation(c.id)}
                      className={`w-full rounded-2xl px-3 py-2 text-left transition-colors cursor-pointer ${
                        c.id === activeConversationId
                          ? 'bg-[#EFF3E4]'
                          : 'bg-[#FAF8EE] hover:bg-[#F3EFE0]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-semibold text-[#141414] truncate">
                          {c.title}
                        </span>
                        <span className="text-[10px] text-[#66666A] tabular-nums shrink-0">
                          {c.messageCount}
                        </span>
                      </div>
                      {c.lastMessagePreview && (
                        <p className="text-[10.5px] text-[#555558] truncate mt-0.5">
                          {c.lastMessagePreview}
                        </p>
                      )}
                    </button>
                  ))
                )
              ) : studyNotes.length === 0 ? (
                <p className="text-[11.5px] text-[#66666A] py-4 text-center">
                  Click &ldquo;Save Note&rdquo; on any AI answer to bookmark it here.
                </p>
              ) : (
                studyNotes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => navigateToHubTab('notes')}
                    className="w-full rounded-2xl px-3 py-2 bg-[#FAF8EE] hover:bg-[#EFF3E4] text-left transition-colors cursor-pointer"
                  >
                    <p className="text-[10px] text-[#555558] truncate">
                      {[n.subject, n.marksFormat].filter(Boolean).join(' · ') || 'Saved Note'}
                    </p>
                    <p className="text-[12px] font-semibold text-[#141414] truncate">{n.title}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        </aside>

        {/* CENTER COLUMN: Student Dashboard, 6 Categories, KB & Study PDFs, History, Saved Notes */}
        <div
          ref={hubRef}
          className={`${
            mobileView === 'hub' ? 'flex' : 'hidden lg:flex'
          } w-full max-w-[540px] mx-auto lg:mx-0 lg:w-[360px] xl:w-[384px] shrink-0 justify-center`}
        >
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

        {/* RIGHT COLUMN: Spacious Responsive College & Exam-Prep Chatbot */}
        <div
          ref={chatRef}
          className={`${
            mobileView === 'chat' ? 'flex h-full min-h-0' : 'hidden lg:flex'
          } flex-1 w-full max-w-none mx-auto lg:mx-0 lg:min-w-[380px] lg:max-w-[580px] justify-center`}
        >
          <ArobixChatPanel
            conversationTitle={activeConversation?.title || 'New Student Query'}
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
            onOpenHistory={() => {
              navigateToHubTab('history');
            }}
          />
        </div>
      </div>

      {/* MOBILE & TABLET BOTTOM THUMB BAR (hidden in Chat view so keyboard never collides with chat composer) */}
      {mobileView !== 'chat' && (
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-[56px] pb-[env(safe-area-inset-bottom)] bg-white/95 backdrop-blur-md border-t border-black/[0.06] grid grid-cols-4 items-center px-2"
        >
          <button
            type="button"
            onClick={() => navigateToHubTab('home')}
            className={`h-full flex flex-col items-center justify-center text-[11px] font-medium cursor-pointer ${
              mobileView === 'hub' && hubTab === 'home' ? 'text-[#141414] font-bold' : 'text-[#66666A]'
            }`}
          >
            <span>Hub</span>
          </button>
          <button
            type="button"
            onClick={navigateToChat}
            className="h-full flex flex-col items-center justify-center text-[11px] font-semibold text-[#141414] cursor-pointer"
          >
            <span>AI Chat</span>
          </button>
          <button
            type="button"
            onClick={() => navigateToHubTab('history')}
            className={`h-full flex flex-col items-center justify-center text-[11px] font-medium cursor-pointer ${
              mobileView === 'hub' && hubTab === 'history' ? 'text-[#141414] font-bold' : 'text-[#66666A]'
            }`}
          >
            <span>History</span>
          </button>
          <button
            type="button"
            onClick={() => navigateToHubTab('notes')}
            className={`h-full flex flex-col items-center justify-center text-[11px] font-medium cursor-pointer ${
              mobileView === 'hub' && hubTab === 'notes' ? 'text-[#141414] font-bold' : 'text-[#66666A]'
            }`}
          >
            <span>Notes</span>
          </button>
        </nav>
      )}
    </main>
  );
}
