import React, { useEffect, useMemo, useRef, useState } from 'react';
import defaultAvatarImg from '../assets/images/arobix_user_avatar_1795844325963.jpg';
import { ArobixLogo } from './ArobixIcons';
import { AcademicAnswerRenderer } from './AcademicAnswerRenderer';
import { DesktopChatView } from './DesktopChatView';
import {
  ConversationRecord,
  MessageRecord,
  StudentMaterialRecord,
  StudentQueryRecord,
  StudyNoteRecord,
} from '../lib/collegeDb';
import { conversationMatchesSearch } from '../lib/conversationDb';
import { downloadAnswerAsPdf } from '../lib/pdfExport';
import {
  ACADEMIC_SUBJECTS,
  AcademicContext,
  CategoryKey,
  ChatMode,
  CollegeFaq,
  CollegeNotice,
  COURSE_OPTIONS,
  EXAM_SAMPLE_PROMPTS,
  KnowledgeDoc,
  MARKS_FORMAT_OPTIONS,
  MarksFormat,
  SearchSourceMode,
  SEMESTER_OPTIONS,
  UNIT_OPTIONS,
} from '../lib/seedData';
import { VOICE_LANGUAGES, VoiceLanguage } from '../lib/speech';

export type DesktopSection = 'chat' | 'exam' | 'college' | 'settings';

const CATEGORY_OPTIONS: CategoryKey[] = [
  'Academic',
  'Examination',
  'Admission',
  'Administrative',
  'Attendance',
  'Placement',
];

interface DesktopWorkspaceProps {
  activeSection: DesktopSection;
  onSelectSection: (section: DesktopSection) => void;
  userName?: string | null;
  userEmail?: string | null;
  userPhotoUrl?: string | null;
  isAdmin: boolean;

  // Knowledge Base & Student Data
  faqs: CollegeFaq[];
  notices: CollegeNotice[];
  documents: KnowledgeDoc[];
  studyMaterials: StudentMaterialRecord[];
  studyNotes: StudyNoteRecord[];
  conversations: ConversationRecord[];
  activeConversationId: string | null;
  conversationTitle: string;
  activeCategory?: string;
  messages: MessageRecord[];
  studentQueries: StudentQueryRecord[];

  // AI & Voice Controls
  isGenerating: boolean;
  chatError: string | null;
  voiceLang: VoiceLanguage;
  onVoiceLangChange: (lang: VoiceLanguage) => void;
  voiceOutputEnabled: boolean;
  onToggleVoiceOutput: () => void;
  chatMode: ChatMode;
  onChatModeChange: (mode: ChatMode) => void;
  searchMode: SearchSourceMode;
  onSearchModeChange: (mode: SearchSourceMode) => void;
  marksFormat: MarksFormat;
  onMarksFormatChange: (fmt: MarksFormat) => void;
  academicContext: AcademicContext;
  onAcademicContextChange: (ctx: AcademicContext) => void;
  attachedImage: { base64: string; mimeType: string; name: string } | null;
  onAttachImage: (file: File) => void;
  onClearAttachedImage: () => void;

  // Handlers
  onStartNewChat: (category?: CategoryKey) => void;
  onSendMessage: (question: string, category?: CategoryKey) => void;
  onTransformAnswer: (
    msg: MessageRecord,
    action: 'regenerate' | 'shorter' | 'simple'
  ) => void;
  onSaveToNotes: (msg: MessageRecord, questionText: string) => Promise<void>;
  onRetryLast?: () => void;
  onSelectConversation: (convId: string) => void;
  onRenameConversation: (convId: string, title: string) => Promise<void>;
  onDeleteConversation: (convId?: string) => Promise<void>;
  messagesByConv?: Record<string, MessageRecord[]>;
  onClearAllHistory?: () => Promise<void> | void;
  onDeleteStudyNote: (noteId: string) => Promise<void>;
  onUploadStudyMaterial: (input: {
    file: File;
    title: string;
    subject: string;
    docType: string;
  }) => Promise<void>;
  onDeleteStudyMaterial: (materialId: string) => Promise<void>;

  // Admin Handlers
  onAdminAddFaq: (payload: Omit<CollegeFaq, 'id' | 'isPublished'>) => Promise<void>;
  onAdminUpdateFaq: (id: string, payload: Partial<Omit<CollegeFaq, 'id'>>) => Promise<void>;
  onAdminDeleteFaq: (id: string) => Promise<void>;
  onAdminAddNotice: (payload: Omit<CollegeNotice, 'id' | 'isPublished'>) => Promise<void>;
  onAdminDeleteNotice: (id: string) => Promise<void>;
  onAdminUploadPdf: (input: {
    file: File;
    title: string;
    category: CategoryKey;
    docType: string;
  }) => Promise<void>;
  onAdminDeleteDoc: (docId: string) => Promise<void>;
}

const SECTION_META: Record<DesktopSection, { title: string; subtitle: string }> = {
  chat: {
    title: 'AI Assistant',
    subtitle: 'Conversational campus guide, live research, and marks-structured answers',
  },
  exam: {
    title: 'Exam Preparation',
    subtitle: '2, 5, 10 & 15-mark answer builder, study PDFs, and saved revision notes',
  },
  college: {
    title: 'College Information',
    subtitle: 'Official FAQs, examination circulars, and institutional PDFs',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Voice language, default answer formatting, search strategy, and workspace info',
  },
};

export const DesktopWorkspace: React.FC<DesktopWorkspaceProps> = ({
  activeSection,
  onSelectSection,
  userName,
  userEmail,
  userPhotoUrl,
  isAdmin,
  faqs,
  notices,
  documents,
  studyMaterials,
  studyNotes,
  conversations,
  activeConversationId,
  conversationTitle,
  activeCategory,
  messages,
  studentQueries,
  isGenerating,
  chatError,
  voiceLang,
  onVoiceLangChange,
  voiceOutputEnabled,
  onToggleVoiceOutput,
  chatMode,
  onChatModeChange,
  searchMode,
  onSearchModeChange,
  marksFormat,
  onMarksFormatChange,
  academicContext,
  onAcademicContextChange,
  attachedImage,
  onAttachImage,
  onClearAttachedImage,
  onStartNewChat,
  onSendMessage,
  onTransformAnswer,
  onSaveToNotes,
  onRetryLast,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  messagesByConv,
  onClearAllHistory,
  onDeleteStudyNote,
  onUploadStudyMaterial,
  onDeleteStudyMaterial,
  onAdminAddFaq,
  onAdminUpdateFaq,
  onAdminDeleteFaq,
  onAdminAddNotice,
  onAdminDeleteNotice,
  onAdminUploadPdf,
  onAdminDeleteDoc,
}) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  // Exam studio state
  const [examQuestion, setExamQuestion] = useState('');
  const [notesSearch, setNotesSearch] = useState('');
  const [expandedNoteId, setExpandedNoteId] = useState<string | null>(null);
  const [studyFile, setStudyFile] = useState<File | null>(null);
  const [studyTitle, setStudyTitle] = useState('');
  const [studySubject, setStudySubject] = useState<string>('Web Technology');
  const [studyDocType, setStudyDocType] = useState<string>('Syllabus');
  const [studyBusy, setStudyBusy] = useState(false);
  const [studyStatus, setStudyStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const studyPdfInputRef = useRef<HTMLInputElement | null>(null);

  // College Info & Admin state
  const [kbQuery, setKbQuery] = useState('');
  const [collegeTab, setCollegeTab] = useState<
    'all' | 'faqs' | 'notices' | 'docs' | 'study' | 'admin'
  >('all');
  const [adminSubTab, setAdminSubTab] = useState<'pdfs' | 'faqs' | 'notices' | 'queries'>('pdfs');
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminStatus, setAdminStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfTitle, setPdfTitle] = useState('');
  const [pdfCategory, setPdfCategory] = useState<CategoryKey>('Academic');
  const [pdfDocType, setPdfDocType] = useState('Syllabus');
  const adminPdfInputRef = useRef<HTMLInputElement | null>(null);

  const [editingFaqId, setEditingFaqId] = useState<string | null>(null);
  const [faqCategory, setFaqCategory] = useState<CategoryKey>('Academic');
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqAnswer, setFaqAnswer] = useState('');
  const [faqSource, setFaqSource] = useState('');

  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeCategory, setNoticeCategory] = useState<CategoryKey>('Examination');
  const [noticeType, setNoticeType] = useState<CollegeNotice['noticeType']>('Notice');
  const [noticeDate, setNoticeDate] = useState('');
  const [noticeSource, setNoticeSource] = useState('');
  const [noticeBody, setNoticeBody] = useState('');

  // Sidebar search, inline rename, and delete confirmation
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [sidebarEditingId, setSidebarEditingId] = useState<string | null>(null);
  const [sidebarEditingTitle, setSidebarEditingTitle] = useState('');
  const [sidebarConfirmDeleteId, setSidebarConfirmDeleteId] = useState<string | null>(null);
  const [sidebarConfirmClearAll, setSidebarConfirmClearAll] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [userPhotoUrl]);

  const userInitials = useMemo(() => {
    const base = userName || userEmail || 'Student';
    return base
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('');
  }, [userName, userEmail]);

  const filteredFaqs = useMemo(() => {
    const q = kbQuery.trim().toLowerCase();
    if (!q) return faqs;
    return faqs.filter(
      (f) =>
        f.question.toLowerCase().includes(q) ||
        f.answer.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.sourceTitle.toLowerCase().includes(q)
    );
  }, [faqs, kbQuery]);

  const filteredNotices = useMemo(() => {
    const q = kbQuery.trim().toLowerCase();
    if (!q) return notices;
    return notices.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.body.toLowerCase().includes(q) ||
        n.category.toLowerCase().includes(q) ||
        n.sourceRef.toLowerCase().includes(q)
    );
  }, [notices, kbQuery]);

  const filteredDocs = useMemo(() => {
    const q = kbQuery.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.summary.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q)
    );
  }, [documents, kbQuery]);

  const filteredStudyMaterials = useMemo(() => {
    const q = kbQuery.trim().toLowerCase();
    if (!q) return studyMaterials;
    return studyMaterials.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        (m.subject || '').toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q)
    );
  }, [studyMaterials, kbQuery]);

  const filteredNotes = useMemo(() => {
    const q = notesSearch.trim().toLowerCase();
    if (!q) return studyNotes;
    return studyNotes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.question.toLowerCase().includes(q) ||
        n.answer.toLowerCase().includes(q) ||
        (n.subject || '').toLowerCase().includes(q)
    );
  }, [studyNotes, notesSearch]);

  const filteredSidebarConversations = useMemo(
    () =>
      conversations.filter((c) =>
        conversationMatchesSearch(c, sidebarSearch, messagesByConv?.[c.id])
      ),
    [conversations, sidebarSearch, messagesByConv]
  );

  const handleExamAsk = (e: React.FormEvent) => {
    e.preventDefault();
    const q = examQuestion.trim();
    if (!q || isGenerating) return;
    onChatModeChange('exam');
    setExamQuestion('');
    onSelectSection('chat');
    onSendMessage(q, 'Academic');
  };

  const handleStudyMaterialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studyFile) {
      setStudyStatus({ type: 'err', msg: 'Please choose a PDF file to upload.' });
      return;
    }
    if (studyFile.size > 15 * 1024 * 1024) {
      setStudyStatus({ type: 'err', msg: 'PDF must be 15 MB or smaller.' });
      return;
    }
    setStudyBusy(true);
    setStudyStatus(null);
    try {
      await onUploadStudyMaterial({
        file: studyFile,
        title: studyTitle.trim() || studyFile.name.replace(/\.pdf$/i, ''),
        subject: studySubject,
        docType: studyDocType,
      });
      setStudyFile(null);
      setStudyTitle('');
      if (studyPdfInputRef.current) studyPdfInputRef.current.value = '';
      setStudyStatus({
        type: 'ok',
        msg: 'Study PDF indexed and ready for AI exam questions.',
      });
    } catch (err) {
      setStudyStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to parse study PDF.',
      });
    } finally {
      setStudyBusy(false);
    }
  };

  const handleAdminPdfSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile) {
      setAdminStatus({ type: 'err', msg: 'Select a PDF document first.' });
      return;
    }
    if (pdfFile.size > 15 * 1024 * 1024) {
      setAdminStatus({ type: 'err', msg: 'PDF must be 15 MB or smaller.' });
      return;
    }
    setAdminBusy(true);
    setAdminStatus(null);
    try {
      await onAdminUploadPdf({
        file: pdfFile,
        title: pdfTitle.trim() || pdfFile.name.replace(/\.pdf$/i, ''),
        category: pdfCategory,
        docType: pdfDocType,
      });
      setPdfFile(null);
      setPdfTitle('');
      if (adminPdfInputRef.current) adminPdfInputRef.current.value = '';
      setAdminStatus({ type: 'ok', msg: 'Official PDF indexed into College Knowledge Base.' });
    } catch (err) {
      setAdminStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to upload college PDF.',
      });
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAdminFaqSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!faqQuestion.trim() || !faqAnswer.trim() || !faqSource.trim()) {
      setAdminStatus({ type: 'err', msg: 'Please fill question, answer, and source reference.' });
      return;
    }
    setAdminBusy(true);
    setAdminStatus(null);
    try {
      if (editingFaqId) {
        await onAdminUpdateFaq(editingFaqId, {
          category: faqCategory,
          question: faqQuestion,
          answer: faqAnswer,
          sourceTitle: faqSource,
        });
        setAdminStatus({ type: 'ok', msg: 'FAQ updated in knowledge base.' });
      } else {
        await onAdminAddFaq({
          category: faqCategory,
          question: faqQuestion,
          answer: faqAnswer,
          sourceTitle: faqSource,
        });
        setAdminStatus({ type: 'ok', msg: 'FAQ published to knowledge base.' });
      }
      setEditingFaqId(null);
      setFaqQuestion('');
      setFaqAnswer('');
      setFaqSource('');
    } catch (err) {
      setAdminStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Could not save FAQ.',
      });
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAdminNoticeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeTitle.trim() || !noticeBody.trim() || !noticeSource.trim()) {
      setAdminStatus({ type: 'err', msg: 'Please fill title, body, and circular reference.' });
      return;
    }
    setAdminBusy(true);
    setAdminStatus(null);
    try {
      await onAdminAddNotice({
        title: noticeTitle,
        category: noticeCategory,
        noticeType,
        effectiveDate: noticeDate || undefined,
        sourceRef: noticeSource,
        body: noticeBody,
      });
      setNoticeTitle('');
      setNoticeDate('');
      setNoticeSource('');
      setNoticeBody('');
      setAdminStatus({ type: 'ok', msg: 'Notice published to College Knowledge Base.' });
    } catch (err) {
      setAdminStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Could not publish notice.',
      });
    } finally {
      setAdminBusy(false);
    }
  };

  const navItems: Array<{
    id: DesktopSection;
    label: string;
    badge?: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'chat',
      label: 'AI Assistant',
      icon: (
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
          <path
            d="M4 5.5C4 4.39543 4.89543 3.5 6 3.5H14C15.1046 3.5 16 4.39543 16 5.5V11.5C16 12.6046 15.1046 13.5 14 13.5H8.5L5 16.5V13.5H6C4.89543 13.5 4 12.6046 4 11.5V5.5Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      ),
    },
    {
      id: 'exam',
      label: 'Exam Preparation',
      badge: studyNotes.length > 0 ? studyNotes.length : undefined,
      icon: (
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
          <path
            d="M4.5 4.5C4.5 3.67157 5.17157 3 6 3H14.5C15.0523 3 15.5 3.44772 15.5 4V16C15.5 16.5523 15.0523 17 14.5 17H6C5.17157 17 4.5 16.3284 4.5 15.5V4.5Z"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path d="M7.5 7H12.5M7.5 10.5H12.5M7.5 14H10.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: 'college',
      label: 'College Information',
      icon: (
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
          <path d="M3 7.5L10 3.5L17 7.5L10 11.5L3 7.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M5.5 9.5V14C5.5 15.2 7.5 16.5 10 16.5C12.5 16.5 14.5 15.2 14.5 14V9.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: (
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
          <circle cx="10" cy="10" r="2.6" stroke="currentColor" strokeWidth="1.6" />
          <path
            d="M10 3.2V4.8M10 15.2V16.8M3.2 10H4.8M15.2 10H16.8M5.2 5.2L6.3 6.3M13.7 13.7L14.8 14.8M14.8 5.2L13.7 6.3M6.3 13.7L5.2 14.8"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      ),
    },
  ];

  const meta = SECTION_META[activeSection];

  return (
    <div className="h-[100dvh] w-full flex overflow-hidden arobix-canvas-bg text-[#141414]">
      {/* SINGLE UNIFIED DESKTOP SIDEBAR */}
      <aside
        aria-label="Desktop primary navigation"
        className={`${
          sidebarCollapsed ? 'w-[76px]' : 'w-[272px]'
        } shrink-0 h-full bg-[#FAF5E4]/95 backdrop-blur-md border-r border-[#E6DEC8] flex flex-col justify-between transition-[width] duration-200`}
      >
        <div className="p-3.5 flex-1 min-h-0 flex flex-col gap-3.5">
          {/* Brand Logo + Collapse Toggle */}
          <div className="flex items-center justify-between gap-2 px-1 shrink-0">
            <button
              type="button"
              onClick={() => onSelectSection('chat')}
              className="flex items-center gap-2.5 min-w-0 cursor-pointer"
            >
              <div className="w-9 h-9 rounded-full bg-[#FFFEFA] border border-[#E5DCC4] flex items-center justify-center shrink-0">
                <ArobixLogo size={18} />
              </div>
              {!sidebarCollapsed && (
                <div className="text-left min-w-0">
                  <p className="text-[15px] font-bold tracking-[-0.02em] text-[#141414] whitespace-nowrap">
                    Arobix
                  </p>
                  <p className="text-[11px] text-[#5E5C54] whitespace-nowrap">
                    Student Query AI
                  </p>
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="w-8 h-8 rounded-full bg-[#FFFEFA]/90 hover:bg-[#FFFEFA] border border-[#E5DCC4] flex items-center justify-center text-[#555558] hover:text-[#141414] shrink-0 transition-colors cursor-pointer"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                {sidebarCollapsed ? (
                  <path
                    d="M6 3.5L10.5 8L6 12.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : (
                  <path
                    d="M10 3.5L5.5 8L10 12.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </svg>
            </button>
          </div>

          {/* Single Prominent New Chat Action */}
          <button
            type="button"
            onClick={() => {
              onStartNewChat();
              onSelectSection('chat');
            }}
            title="New Chat"
            className={`shrink-0 h-[40px] rounded-2xl bg-[#141414] text-white text-[13px] font-medium hover:bg-[#26262B] transition-colors flex items-center justify-center gap-2 cursor-pointer ${
              sidebarCollapsed ? 'w-full px-0' : 'w-full px-3.5'
            }`}
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M8 3.2V12.8M3.2 8H12.8"
                stroke="#FCE573"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
            </svg>
            {!sidebarCollapsed && <span className="whitespace-nowrap">New Chat</span>}
          </button>

          {/* Simplified Primary Nav Links */}
          <nav className="space-y-1 shrink-0">
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  title={sidebarCollapsed ? item.label : undefined}
                  className={`w-full h-[40px] px-3 rounded-xl flex items-center justify-between gap-2 text-[13px] font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#FFFEFA] text-[#141414] border border-[#E2D8BE] font-semibold shadow-[0_2px_8px_-4px_rgba(110,88,36,0.18)]'
                      : 'text-[#424246] hover:bg-[#FFFEFA]/70 hover:text-[#141414]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={`shrink-0 ${isActive ? 'text-[#EE3D1D]' : ''}`}>
                      {item.icon}
                    </span>
                    {!sidebarCollapsed && (
                      <span className="whitespace-nowrap truncate">{item.label}</span>
                    )}
                  </span>
                  {!sidebarCollapsed && item.badge !== undefined && (
                    <span className="text-[11px] tabular-nums px-2 py-0.5 rounded-full bg-[#FCE573]/70 text-[#2C2814]">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Single Source of Truth for Conversation Search & Previous Conversations */}
          {!sidebarCollapsed && (
            <div className="pt-3 border-t border-[#E6DEC8] flex-1 min-h-0 flex flex-col gap-2">
              <div className="flex items-center justify-between px-1 shrink-0">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#5E5C54]">
                  Previous Chats ({conversations.length})
                </span>
                {conversations.length > 0 && onClearAllHistory && !sidebarConfirmClearAll && (
                  <button
                    type="button"
                    onClick={() => setSidebarConfirmClearAll(true)}
                    className="text-[11px] font-medium text-[#B91C1C] hover:underline cursor-pointer"
                  >
                    Clear History
                  </button>
                )}
              </div>

              <input
                type="search"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Search conversations..."
                className="shrink-0 w-full h-[34px] rounded-xl bg-[#FFFEFA] px-3 text-[12px] text-[#141414] placeholder:text-[#78746A] border border-[#E5DCC4] focus:outline-none focus:ring-1 focus:ring-[#C9B789]"
              />

              {sidebarConfirmClearAll && conversations.length > 0 && onClearAllHistory && (
                <div className="shrink-0 rounded-xl bg-red-50 border border-red-200 p-2.5 space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#B91C1C]">
                    Clear all {conversations.length} saved chats?
                  </p>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSidebarConfirmClearAll(false)}
                      className="px-2.5 py-1 rounded-lg bg-white text-[11px] font-medium text-[#555558] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onClearAllHistory();
                        setSidebarConfirmClearAll(false);
                        setSidebarConfirmDeleteId(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#B91C1C] text-white text-[11px] font-medium cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-1 pr-0.5">
                {filteredSidebarConversations.length === 0 ? (
                  <p className="px-1 py-4 text-[12px] text-[#66666A] text-center leading-snug">
                    {sidebarSearch.trim()
                      ? 'No matching conversations.'
                      : 'No saved conversations yet.'}
                  </p>
                ) : (
                  filteredSidebarConversations.map((c) => {
                    const selected = activeSection === 'chat' && c.id === activeConversationId;
                    return (
                      <div
                        key={c.id}
                        className={`rounded-xl px-2.5 py-2 transition-colors ${
                          selected
                            ? 'bg-[#EEF4DE] border border-[#CBD9AA]'
                            : 'hover:bg-[#FFFEFA]/80'
                        }`}
                      >
                        {sidebarEditingId === c.id ? (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (sidebarEditingTitle.trim()) {
                                await onRenameConversation(c.id, sidebarEditingTitle.trim());
                              }
                              setSidebarEditingId(null);
                            }}
                            className="flex items-center gap-1"
                          >
                            <input
                              type="text"
                              value={sidebarEditingTitle}
                              onChange={(e) => setSidebarEditingTitle(e.target.value)}
                              className="flex-1 min-w-0 bg-white border border-[#E2D8BE] rounded-lg px-2 py-1 text-[11.5px] focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="submit"
                              className="px-2 py-1 rounded-lg bg-[#141414] text-white text-[10.5px] font-medium cursor-pointer"
                            >
                              Save
                            </button>
                          </form>
                        ) : sidebarConfirmDeleteId === c.id ? (
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-semibold text-[#B91C1C] truncate">
                              Delete &ldquo;{c.title}&rdquo;?
                            </p>
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSidebarConfirmDeleteId(null)}
                                className="px-2 py-0.5 rounded-lg bg-white text-[10.5px] font-medium text-[#555558] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteConversation(c.id);
                                  setSidebarConfirmDeleteId(null);
                                }}
                                className="px-2 py-0.5 rounded-lg bg-[#B91C1C] text-white text-[10.5px] font-medium cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="group space-y-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSidebarConfirmDeleteId(null);
                                onSelectConversation(c.id);
                                onSelectSection('chat');
                              }}
                              className="w-full text-left cursor-pointer"
                            >
                              <p className="text-[12.5px] font-medium text-[#141414] truncate">
                                {c.title}
                              </p>
                              <p className="text-[10.5px] text-[#5E5C54] tabular-nums">
                                {c.messageCount} messages
                              </p>
                            </button>
                            <div className="flex items-center justify-end gap-2.5 text-[10.5px]">
                              <button
                                type="button"
                                onClick={() => {
                                  setSidebarConfirmDeleteId(null);
                                  setSidebarEditingId(c.id);
                                  setSidebarEditingTitle(c.title);
                                }}
                                className="font-medium text-[#555558] hover:text-[#141414] cursor-pointer"
                              >
                                Rename
                              </button>
                              <button
                                type="button"
                                onClick={() => setSidebarConfirmDeleteId(c.id)}
                                className="font-medium text-[#B91C1C] hover:underline cursor-pointer"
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
          )}
        </div>

        {/* Bottom Student Profile Shortcut */}
        <div className="p-3 border-t border-[#E6DEC8] shrink-0">
          <button
            type="button"
            onClick={() => onSelectSection('settings')}
            title="Student Profile & Settings"
            className="w-full rounded-xl bg-[#FFFEFA]/90 hover:bg-[#FFFEFA] border border-[#E5DCC4] p-2 flex items-center gap-2.5 transition-colors text-left cursor-pointer"
          >
            {userPhotoUrl && !avatarFailed ? (
              <img
                src={userPhotoUrl}
                alt={userName || 'Student profile'}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-8 h-8 rounded-full object-cover shrink-0 border border-[#E2D7BA]"
              />
            ) : !avatarFailed ? (
              <img
                src={defaultAvatarImg}
                alt="Student profile"
                onError={() => setAvatarFailed(true)}
                className="w-8 h-8 rounded-full object-cover shrink-0 border border-[#E2D7BA]"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#FCE573] text-[#141414] text-[11px] font-bold flex items-center justify-center shrink-0">
                {userInitials || 'ST'}
              </div>
            )}

            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-semibold text-[#141414] truncate">
                  {userName || 'Student Workspace'}
                </p>
                <p className="text-[11px] text-[#5E5C54] truncate">
                  Preferences &amp; Defaults
                </p>
              </div>
            )}
          </button>
        </div>
      </aside>

      {/* MAIN DESKTOP AREA */}
      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {activeSection !== 'chat' && (
          <header className="h-[60px] shrink-0 px-6 xl:px-8 bg-[#FAF5E4]/85 backdrop-blur-md border-b border-[#E6DEC8] flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-[17px] font-bold tracking-[-0.02em] text-[#141414] truncate">
                {meta.title}
              </h1>
              <p className="text-[12px] text-[#555558] truncate">{meta.subtitle}</p>
            </div>

            <button
              type="button"
              onClick={() => onSelectSection('chat')}
              className="h-[36px] px-4 rounded-full bg-[#FFFEFA] border border-[#E2D8BE] text-[#141414] text-[12.5px] font-medium hover:bg-[#FDF6D7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Back to AI Assistant
            </button>
          </header>
        )}

        {/* Workspace Canvas */}
        {activeSection === 'chat' ? (
          <div className="flex-1 min-h-0 p-3 xl:p-4 overflow-hidden">
            <div className="h-full max-w-[1320px] mx-auto">
              <DesktopChatView
                activeConversationId={activeConversationId}
                conversationTitle={conversationTitle}
                activeCategory={activeCategory}
                messages={messages}
                isGenerating={isGenerating}
                errorMessage={chatError}
                voiceLang={voiceLang}
                onVoiceLangChange={onVoiceLangChange}
                voiceOutputEnabled={voiceOutputEnabled}
                onToggleVoiceOutput={onToggleVoiceOutput}
                chatMode={chatMode}
                onChatModeChange={onChatModeChange}
                searchMode={searchMode}
                onSearchModeChange={onSearchModeChange}
                marksFormat={marksFormat}
                onMarksFormatChange={onMarksFormatChange}
                academicContext={academicContext}
                onAcademicContextChange={onAcademicContextChange}
                attachedImage={attachedImage}
                onAttachImage={onAttachImage}
                onClearAttachedImage={onClearAttachedImage}
                onSendMessage={(q) => onSendMessage(q)}
                onTransformAnswer={onTransformAnswer}
                onSaveToNotes={onSaveToNotes}
                onUploadStudyPdf={onUploadStudyMaterial}
                onRetryLast={onRetryLast}
                onNewChat={() => onStartNewChat()}
                onRenameChat={onRenameConversation}
                onDeleteChat={onDeleteConversation}
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto px-6 xl:px-8 py-6">
            <div className="max-w-[1320px] mx-auto space-y-6">



              {/* 2. EXAM PREPARATION STUDIO */}
              {activeSection === 'exam' && (
                <section className="grid grid-cols-12 gap-5 items-start">
                  {/* Left Column: Answer Builder + Upload Study PDF + Sample Prompts */}
                  <div className="col-span-5 space-y-5">
                    <div className="rounded-[26px] bg-white border border-black/[0.06] arobix-panel-shadow p-5 space-y-4">
                      <div>
                        <h2 className="text-[16px] font-bold text-[#141414]">
                          Structured University Answer Builder
                        </h2>
                        <p className="text-[12px] text-[#555558] mt-0.5">
                          Select your syllabus context and marks target (2, 5, 10, or 15 marks).
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <select
                          aria-label="Course"
                          value={academicContext.course}
                          onChange={(e) =>
                            onAcademicContextChange({ ...academicContext, course: e.target.value })
                          }
                          className="h-[38px] rounded-xl bg-[#FAF8EE] px-3 text-[12.5px] text-[#141414] focus:outline-none"
                        >
                          {COURSE_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="Semester"
                          value={academicContext.semester}
                          onChange={(e) =>
                            onAcademicContextChange({
                              ...academicContext,
                              semester: e.target.value,
                            })
                          }
                          className="h-[38px] rounded-xl bg-[#FAF8EE] px-3 text-[12.5px] text-[#141414] focus:outline-none"
                        >
                          {SEMESTER_OPTIONS.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="Subject"
                          value={academicContext.subject}
                          onChange={(e) =>
                            onAcademicContextChange({ ...academicContext, subject: e.target.value })
                          }
                          className="h-[38px] rounded-xl bg-[#FAF8EE] px-3 text-[12.5px] text-[#141414] focus:outline-none"
                        >
                          {ACADEMIC_SUBJECTS.map((subj) => (
                            <option key={subj} value={subj}>
                              {subj}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="Unit"
                          value={academicContext.unit}
                          onChange={(e) =>
                            onAcademicContextChange({ ...academicContext, unit: e.target.value })
                          }
                          className="h-[38px] rounded-xl bg-[#FAF8EE] px-3 text-[12.5px] text-[#141414] focus:outline-none"
                        >
                          {UNIT_OPTIONS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <span className="text-[11.5px] font-semibold text-[#555558]">
                          Marks Format
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {MARKS_FORMAT_OPTIONS.map((fmt) => (
                            <button
                              key={fmt}
                              type="button"
                              onClick={() => onMarksFormatChange(fmt)}
                              className={`px-3 py-1.5 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer ${
                                marksFormat === fmt
                                  ? 'bg-[#0B0B0D] text-white'
                                  : 'bg-[#FAF8EE] text-[#45454A] hover:bg-[#F3EFE0]'
                              }`}
                            >
                              {fmt}
                            </button>
                          ))}
                        </div>
                      </div>

                      <form onSubmit={handleExamAsk} className="space-y-2.5 pt-1">
                        <textarea
                          rows={3}
                          value={examQuestion}
                          onChange={(e) => setExamQuestion(e.target.value)}
                          placeholder="Enter an exam question (e.g. Explain normalization forms 1NF, 2NF, 3NF with examples for 10 marks)..."
                          className="w-full rounded-2xl bg-[#FAF8EE] p-3.5 text-[13px] text-[#141414] placeholder:text-[#78787D] focus:outline-none focus:ring-1 focus:ring-black/15"
                        />
                        <button
                          type="submit"
                          disabled={!examQuestion.trim() || isGenerating}
                          className="w-full h-[42px] rounded-full bg-[#0B0B0D] text-white text-[13px] font-medium hover:bg-[#1E1E22] disabled:opacity-50 cursor-pointer"
                        >
                          Generate Exam Answer in AI Assistant
                        </button>
                      </form>
                    </div>

                    {/* Upload Study PDF */}
                    <div className="rounded-[26px] bg-white border border-black/[0.06] arobix-panel-shadow p-5 space-y-3.5">
                      <div>
                        <h3 className="text-[15px] font-bold text-[#141414]">
                          Upload Syllabus or Study PDF
                        </h3>
                        <p className="text-[12px] text-[#555558]">
                          Index notes or question banks so the AI cites your course material.
                        </p>
                      </div>

                      <form onSubmit={handleStudyMaterialSubmit} className="space-y-2.5">
                        <input
                          type="text"
                          value={studyTitle}
                          onChange={(e) => setStudyTitle(e.target.value)}
                          placeholder="Document title (e.g. Web Tech Unit 1–3 Notes)"
                          className="w-full h-[38px] rounded-xl bg-[#FAF8EE] px-3.5 text-[12.5px] focus:outline-none"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            aria-label="Study PDF subject"
                            value={studySubject}
                            onChange={(e) => setStudySubject(e.target.value)}
                            className="h-[38px] rounded-xl bg-[#FAF8EE] px-3 text-[12px] focus:outline-none"
                          >
                            {ACADEMIC_SUBJECTS.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="Study PDF type"
                            value={studyDocType}
                            onChange={(e) => setStudyDocType(e.target.value)}
                            className="h-[38px] rounded-xl bg-[#FAF8EE] px-3 text-[12px] focus:outline-none"
                          >
                            <option value="Syllabus">Syllabus</option>
                            <option value="Study Notes">Study Notes</option>
                            <option value="Question Bank">Question Bank</option>
                            <option value="Lab Manual">Lab Manual</option>
                          </select>
                        </div>
                        <input
                          ref={studyPdfInputRef}
                          type="file"
                          accept="application/pdf,.pdf"
                          onChange={(e) => setStudyFile(e.target.files?.[0] || null)}
                          className="w-full text-[12px] text-[#555558] file:mr-3 file:py-1.5 file:px-3.5 file:rounded-full file:border-0 file:bg-[#FAF8EE] file:text-[#141414] file:font-medium file:cursor-pointer"
                        />
                        {studyStatus && (
                          <p
                            className={`text-[12px] font-medium ${
                              studyStatus.type === 'ok' ? 'text-[#283B14]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {studyStatus.msg}
                          </p>
                        )}
                        <button
                          type="submit"
                          disabled={studyBusy}
                          className="w-full h-[40px] rounded-full bg-[#0B0B0D] text-white text-[12.5px] font-medium hover:bg-[#1E1E22] disabled:opacity-50 cursor-pointer"
                        >
                          {studyBusy ? 'Parsing & Indexing PDF...' : 'Upload & Index Study PDF'}
                        </button>
                      </form>

                      {studyMaterials.length > 0 && (
                        <div className="pt-2 border-t border-black/[0.06] space-y-2">
                          <p className="text-[11.5px] font-semibold text-[#555558]">
                            Your Indexed PDFs ({studyMaterials.length})
                          </p>
                          {studyMaterials.map((mat) => (
                            <div
                              key={mat.id}
                              className="rounded-xl bg-[#FAF8EE] p-3 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-[12.5px] font-semibold text-[#141414] truncate">
                                  {mat.title}
                                </p>
                                <p className="text-[11px] text-[#66666A] truncate">
                                  {mat.subject} · {mat.chunkCount} sections
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onChatModeChange('exam');
                                    onSelectSection('chat');
                                    onSendMessage(
                                      `Summarize key exam topics from "${mat.title}"`,
                                      'Academic'
                                    );
                                  }}
                                  className="px-2.5 py-1 rounded-full bg-white text-[11px] font-medium text-[#141414] cursor-pointer"
                                >
                                  Ask
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteStudyMaterial(mat.id)}
                                  className="text-[11px] font-medium text-[#B91C1C] hover:underline cursor-pointer"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Sample Exam Prompts + Saved Study Notes */}
                  <div className="col-span-7 space-y-5">
                    <div className="rounded-[26px] bg-white border border-black/[0.06] arobix-panel-shadow p-5 space-y-3">
                      <h3 className="text-[15px] font-bold text-[#141414]">
                        Popular University Exam Questions
                      </h3>
                      <div className="grid grid-cols-2 gap-2.5">
                        {EXAM_SAMPLE_PROMPTS.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            onClick={() => {
                              onChatModeChange('exam');
                              onSelectSection('chat');
                              onSendMessage(prompt, 'Academic');
                            }}
                            className="rounded-xl bg-[#FAF8EE] hover:bg-[#EFF3E4] px-3.5 py-2.5 text-left text-[12px] text-[#141414] transition-colors cursor-pointer"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-[26px] bg-white border border-black/[0.06] arobix-panel-shadow p-5 space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h3 className="text-[16px] font-bold text-[#141414]">
                            Saved Study Notes ({studyNotes.length})
                          </h3>
                          <p className="text-[12px] text-[#555558]">
                            Bookmark any answer in AI Assistant to revise or export as PDF.
                          </p>
                        </div>
                        <input
                          type="search"
                          value={notesSearch}
                          onChange={(e) => setNotesSearch(e.target.value)}
                          placeholder="Filter notes..."
                          className="w-[220px] h-[36px] rounded-full bg-[#FAF8EE] px-3.5 text-[12px] focus:outline-none"
                        />
                      </div>

                      {filteredNotes.length === 0 ? (
                        <div className="rounded-2xl bg-[#FAF8EE] p-6 text-center space-y-2">
                          <p className="text-[13px] font-medium text-[#141414]">
                            {studyNotes.length === 0
                              ? 'No saved study notes yet.'
                              : 'No notes match your search.'}
                          </p>
                          <p className="text-[12px] text-[#555558]">
                            Click &ldquo;Save Note&rdquo; below any AI answer to keep it here for quick revision.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {filteredNotes.map((note) => {
                            const expanded = expandedNoteId === note.id;
                            return (
                              <div
                                key={note.id}
                                className="rounded-2xl bg-[#FAF8EE] border border-black/[0.05] p-4 space-y-2.5"
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <p className="text-[11px] font-semibold text-[#4B5542]">
                                      {[note.subject, note.marksFormat, note.localCreatedAt]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </p>
                                    <h4 className="text-[14px] font-bold text-[#141414] mt-0.5">
                                      {note.title}
                                    </h4>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedNoteId(expanded ? null : note.id)
                                      }
                                      className="px-3 py-1 rounded-full bg-white text-[11.5px] font-medium text-[#141414] cursor-pointer"
                                    >
                                      {expanded ? 'Collapse' : 'Read Note'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        downloadAnswerAsPdf({
                                          title: note.title,
                                          question: note.question,
                                          answer: note.answer,
                                          subject: note.subject,
                                          course: note.course,
                                          semester: note.semester,
                                          marksFormat: note.marksFormat,
                                          sources: note.sources,
                                        })
                                      }
                                      className="px-3 py-1 rounded-full bg-white text-[11.5px] font-medium text-[#141414] cursor-pointer"
                                    >
                                      Export PDF
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteStudyNote(note.id)}
                                      className="text-[11.5px] font-medium text-[#B91C1C] hover:underline cursor-pointer"
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </div>

                                {expanded && (
                                  <div className="pt-2.5 border-t border-black/[0.06] bg-white rounded-xl p-4">
                                    <AcademicAnswerRenderer text={note.answer} />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {/* 3. COLLEGE INFORMATION & ADMIN KNOWLEDGE BASE */}
              {activeSection === 'college' && (
                <section className="space-y-5">
                  <div className="rounded-[26px] bg-white border border-black/[0.06] arobix-panel-shadow p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'all', label: 'All Resources' },
                          { id: 'faqs', label: `Verified FAQs (${faqs.length})` },
                          { id: 'notices', label: `Official Notices (${notices.length})` },
                          { id: 'docs', label: `College PDFs (${documents.length})` },
                          { id: 'study', label: `Student PDFs (${studyMaterials.length})` },
                          {
                            id: 'admin',
                            label: isAdmin ? 'Admin Management' : 'Admin Access',
                          },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setCollegeTab(tab.id)}
                          className={`px-3.5 py-1.5 rounded-full text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                            collegeTab === tab.id
                              ? 'bg-[#0B0B0D] text-white'
                              : 'bg-[#FAF8EE] text-[#45454A] hover:bg-[#F3EFE0]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {collegeTab !== 'admin' && (
                      <input
                        type="search"
                        value={kbQuery}
                        onChange={(e) => setKbQuery(e.target.value)}
                        placeholder="Search circulars, FAQs, fees, exams..."
                        className="w-[280px] h-[38px] rounded-full bg-[#FAF8EE] px-4 text-[12.5px] focus:outline-none focus:ring-1 focus:ring-black/15"
                      />
                    )}
                  </div>

                  {collegeTab !== 'admin' && (
                    <div className="space-y-6">
                      {(collegeTab === 'all' || collegeTab === 'faqs') && (
                        <div className="space-y-3">
                          <h2 className="text-[16px] font-bold text-[#141414]">
                            Verified Campus FAQs ({filteredFaqs.length})
                          </h2>
                          <div className="grid grid-cols-2 gap-4">
                            {filteredFaqs.map((faq) => (
                              <div
                                key={faq.id}
                                className="rounded-[22px] bg-white border border-black/[0.06] p-4.5 flex flex-col justify-between gap-3 arobix-panel-shadow"
                              >
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#555558]">
                                    <span className="font-semibold text-[#283B14]">
                                      {faq.category}
                                    </span>
                                    <span className="truncate">{faq.sourceTitle}</span>
                                  </div>
                                  <h3 className="text-[14px] font-bold text-[#141414]">
                                    {faq.question}
                                  </h3>
                                  <p className="text-[12.5px] text-[#45454A] leading-relaxed">
                                    {faq.answer}
                                  </p>
                                </div>
                                <div className="pt-1 flex justify-end">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectSection('chat');
                                      onSendMessage(faq.question, faq.category);
                                    }}
                                    className="px-3.5 py-1.5 rounded-full bg-[#FAF8EE] hover:bg-[#EFF3E4] text-[11.5px] font-medium text-[#141414] cursor-pointer"
                                  >
                                    Ask AI Follow-Up →
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {(collegeTab === 'all' || collegeTab === 'notices') && (
                        <div className="space-y-3">
                          <h2 className="text-[16px] font-bold text-[#141414]">
                            Official Notices &amp; Exam Circulars ({filteredNotices.length})
                          </h2>
                          <div className="grid grid-cols-2 gap-4">
                            {filteredNotices.map((notice) => (
                              <div
                                key={notice.id}
                                className="rounded-[22px] bg-[#FAF8EE] border border-black/[0.06] p-4.5 flex flex-col justify-between gap-3"
                              >
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#555558]">
                                    <span className="font-semibold text-[#141414]">
                                      {notice.noticeType} · {notice.category}
                                    </span>
                                    {notice.effectiveDate && (
                                      <span className="tabular-nums">{notice.effectiveDate}</span>
                                    )}
                                  </div>
                                  <h3 className="text-[14px] font-bold text-[#141414]">
                                    {notice.title}
                                  </h3>
                                  <p className="text-[12.5px] text-[#45454A] leading-relaxed">
                                    {notice.body}
                                  </p>
                                </div>
                                <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-[#66666A]">
                                  <span>{notice.sourceRef}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectSection('chat');
                                      onSendMessage(
                                        `Explain details of "${notice.title}"`,
                                        notice.category
                                      );
                                    }}
                                    className="px-3 py-1 rounded-full bg-white text-[11.5px] font-medium text-[#141414] cursor-pointer"
                                  >
                                    Discuss in Chat
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {(collegeTab === 'all' || collegeTab === 'docs') && (
                        <div className="space-y-3">
                          <h2 className="text-[16px] font-bold text-[#141414]">
                            Official College PDFs ({filteredDocs.length})
                          </h2>
                          {filteredDocs.length === 0 ? (
                            <div className="rounded-2xl bg-white border border-black/[0.06] p-5 text-[12.5px] text-[#555558]">
                              No institutional PDF documents uploaded yet. Administrators can upload handbooks, syllabi, and exam timetables under Admin Management.
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-4">
                              {filteredDocs.map((doc) => (
                                <div
                                  key={doc.id}
                                  className="rounded-2xl bg-white border border-black/[0.06] p-4 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between text-[11px] text-[#66666A]">
                                    <span className="font-semibold text-[#283B14]">
                                      {doc.category} · {doc.docType}
                                    </span>
                                    <span className="tabular-nums">{doc.chunkCount} sections</span>
                                  </div>
                                  <h3 className="text-[14px] font-bold text-[#141414]">
                                    {doc.title}
                                  </h3>
                                  <p className="text-[12px] text-[#555558] line-clamp-2">
                                    {doc.summary}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {(collegeTab === 'all' || collegeTab === 'study') &&
                        filteredStudyMaterials.length > 0 && (
                          <div className="space-y-3">
                            <h2 className="text-[16px] font-bold text-[#141414]">
                              My Uploaded Study PDFs ({filteredStudyMaterials.length})
                            </h2>
                            <div className="grid grid-cols-2 gap-4">
                              {filteredStudyMaterials.map((mat) => (
                                <div
                                  key={mat.id}
                                  className="rounded-2xl bg-white border border-black/[0.06] p-4 flex items-center justify-between gap-3"
                                >
                                  <div className="min-w-0">
                                    <p className="text-[11px] font-semibold text-[#283B14]">
                                      {mat.subject} · {mat.docType}
                                    </p>
                                    <p className="text-[13.5px] font-bold text-[#141414] truncate">
                                      {mat.title}
                                    </p>
                                    <p className="text-[11px] text-[#66666A] tabular-nums">
                                      {mat.chunkCount} indexed sections
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectSection('chat');
                                      onSendMessage(
                                        `Summarize key exam points from "${mat.title}"`,
                                        'Academic'
                                      );
                                    }}
                                    className="px-3.5 py-1.5 rounded-full bg-[#0B0B0D] text-white text-[11.5px] font-medium shrink-0 cursor-pointer"
                                  >
                                    Ask AI
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                    </div>
                  )}

                  {/* Admin Knowledge Management Panel */}
                  {collegeTab === 'admin' && (
                    <div className="rounded-[26px] bg-white border border-black/[0.06] arobix-panel-shadow p-6 space-y-5">
                      {!isAdmin ? (
                        <div className="py-6 text-center space-y-2">
                          <h2 className="text-[16px] font-bold text-[#141414]">
                            College Knowledge Overview
                          </h2>
                          <p className="text-[12.5px] text-[#555558] max-w-[460px] mx-auto">
                            Verified college FAQs, notices, and circulars are available in the Knowledge Base. You can upload your own study PDFs and syllabus notes under Exam Preparation.
                          </p>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] pb-3.5">
                            <div className="flex items-center gap-1.5">
                              {(
                                [
                                  { id: 'pdfs', label: `Upload PDFs (${documents.length})` },
                                  { id: 'faqs', label: `Manage FAQs (${faqs.length})` },
                                  { id: 'notices', label: `Publish Notices (${notices.length})` },
                                  { id: 'queries', label: `Query Logs (${studentQueries.length})` },
                                ] as const
                              ).map((sub) => (
                                <button
                                  key={sub.id}
                                  type="button"
                                  onClick={() => setAdminSubTab(sub.id)}
                                  className={`px-3.5 py-1.5 rounded-full text-[12px] font-medium cursor-pointer ${
                                    adminSubTab === sub.id
                                      ? 'bg-[#0B0B0D] text-white'
                                      : 'bg-[#FAF8EE] text-[#45454A]'
                                  }`}
                                >
                                  {sub.label}
                                </button>
                              ))}
                            </div>

                            {adminStatus && (
                              <span
                                className={`text-[12px] font-medium ${
                                  adminStatus.type === 'ok' ? 'text-[#283B14]' : 'text-[#B91C1C]'
                                }`}
                              >
                                {adminStatus.msg}
                              </span>
                            )}
                          </div>

                          {adminSubTab === 'pdfs' && (
                            <div className="grid grid-cols-12 gap-5">
                              <form
                                onSubmit={handleAdminPdfSubmit}
                                className="col-span-5 space-y-3 rounded-2xl bg-[#FAF8EE] p-4"
                              >
                                <h3 className="text-[14px] font-bold text-[#141414]">
                                  Upload Official College PDF
                                </h3>
                                <input
                                  type="text"
                                  value={pdfTitle}
                                  onChange={(e) => setPdfTitle(e.target.value)}
                                  placeholder="Document title"
                                  className="w-full h-[38px] rounded-xl bg-white px-3 text-[12.5px] focus:outline-none"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <select
                                    value={pdfCategory}
                                    onChange={(e) => setPdfCategory(e.target.value as CategoryKey)}
                                    className="h-[38px] rounded-xl bg-white px-3 text-[12px] focus:outline-none"
                                  >
                                    {CATEGORY_OPTIONS.map((c) => (
                                      <option key={c} value={c}>
                                        {c}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="text"
                                    value={pdfDocType}
                                    onChange={(e) => setPdfDocType(e.target.value)}
                                    placeholder="Doc type (Syllabus, Handbook)"
                                    className="h-[38px] rounded-xl bg-white px-3 text-[12px] focus:outline-none"
                                  />
                                </div>
                                <input
                                  ref={adminPdfInputRef}
                                  type="file"
                                  accept="application/pdf,.pdf"
                                  onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                                  className="w-full text-[12px] text-[#555558]"
                                />
                                <button
                                  type="submit"
                                  disabled={adminBusy}
                                  className="w-full h-[38px] rounded-full bg-[#0B0B0D] text-white text-[12.5px] font-medium disabled:opacity-50 cursor-pointer"
                                >
                                  {adminBusy ? 'Indexing...' : 'Upload & Publish PDF'}
                                </button>
                              </form>

                              <div className="col-span-7 space-y-2.5">
                                <h3 className="text-[14px] font-bold text-[#141414]">
                                  Published PDFs ({documents.length})
                                </h3>
                                {documents.map((doc) => (
                                  <div
                                    key={doc.id}
                                    className="rounded-xl bg-[#FAF8EE] p-3 flex items-center justify-between gap-3"
                                  >
                                    <div className="min-w-0">
                                      <p className="text-[13px] font-semibold text-[#141414] truncate">
                                        {doc.title}
                                      </p>
                                      <p className="text-[11px] text-[#555558]">
                                        {doc.category} · {doc.docType} · {doc.chunkCount} sections
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => onAdminDeleteDoc(doc.id)}
                                      className="text-[11.5px] font-medium text-[#B91C1C] hover:underline cursor-pointer shrink-0"
                                    >
                                      Delete
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {adminSubTab === 'faqs' && (
                            <div className="grid grid-cols-12 gap-5">
                              <form
                                onSubmit={handleAdminFaqSubmit}
                                className="col-span-5 space-y-2.5 rounded-2xl bg-[#FAF8EE] p-4"
                              >
                                <h3 className="text-[14px] font-bold text-[#141414]">
                                  {editingFaqId ? 'Edit FAQ' : 'Add Verified FAQ'}
                                </h3>
                                <select
                                  value={faqCategory}
                                  onChange={(e) => setFaqCategory(e.target.value as CategoryKey)}
                                  className="w-full h-[38px] rounded-xl bg-white px-3 text-[12px] focus:outline-none"
                                >
                                  {CATEGORY_OPTIONS.map((c) => (
                                    <option key={c} value={c}>
                                      {c}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="text"
                                  value={faqQuestion}
                                  onChange={(e) => setFaqQuestion(e.target.value)}
                                  placeholder="Student question"
                                  className="w-full h-[38px] rounded-xl bg-white px-3 text-[12.5px] focus:outline-none"
                                />
                                <textarea
                                  rows={3}
                                  value={faqAnswer}
                                  onChange={(e) => setFaqAnswer(e.target.value)}
                                  placeholder="Verified official answer"
                                  className="w-full rounded-xl bg-white p-3 text-[12.5px] focus:outline-none"
                                />
                                <input
                                  type="text"
                                  value={faqSource}
                                  onChange={(e) => setFaqSource(e.target.value)}
                                  placeholder="Source reference (e.g. Student Handbook Sec 4.2)"
                                  className="w-full h-[38px] rounded-xl bg-white px-3 text-[12.5px] focus:outline-none"
                                />
                                <div className="flex items-center gap-2">
                                  <button
                                    type="submit"
                                    disabled={adminBusy}
                                    className="flex-1 h-[38px] rounded-full bg-[#0B0B0D] text-white text-[12.5px] font-medium disabled:opacity-50 cursor-pointer"
                                  >
                                    {editingFaqId ? 'Update FAQ' : 'Publish FAQ'}
                                  </button>
                                  {editingFaqId && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingFaqId(null);
                                        setFaqQuestion('');
                                        setFaqAnswer('');
                                        setFaqSource('');
                                      }}
                                      className="h-[38px] px-3.5 rounded-full bg-white text-[12px] cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  )}
                                </div>
                              </form>

                              <div className="col-span-7 space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                                {faqs.map((f) => (
                                  <div
                                    key={f.id}
                                    className="rounded-xl bg-[#FAF8EE] p-3.5 space-y-1.5"
                                  >
                                    <div className="flex items-start justify-between gap-3">
                                      <div>
                                        <p className="text-[11px] font-semibold text-[#283B14]">
                                          {f.category} · {f.sourceTitle}
                                        </p>
                                        <p className="text-[13px] font-bold text-[#141414]">
                                          {f.question}
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-2 shrink-0 text-[11.5px]">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingFaqId(f.id);
                                            setFaqCategory(f.category);
                                            setFaqQuestion(f.question);
                                            setFaqAnswer(f.answer);
                                            setFaqSource(f.sourceTitle);
                                          }}
                                          className="font-medium text-[#141414] hover:underline cursor-pointer"
                                        >
                                          Edit
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onAdminDeleteFaq(f.id)}
                                          className="font-medium text-[#B91C1C] hover:underline cursor-pointer"
                                        >
                                          Delete
                                        </button>
                                      </div>
                                    </div>
                                    <p className="text-[12px] text-[#555558]">{f.answer}</p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {adminSubTab === 'notices' && (
                            <div className="grid grid-cols-12 gap-5">
                              <form
                                onSubmit={handleAdminNoticeSubmit}
                                className="col-span-5 space-y-2.5 rounded-2xl bg-[#FAF8EE] p-4"
                              >
                                <h3 className="text-[14px] font-bold text-[#141414]">
                                  Publish Notice or Circular
                                </h3>
                                <input
                                  type="text"
                                  value={noticeTitle}
                                  onChange={(e) => setNoticeTitle(e.target.value)}
                                  placeholder="Notice title"
                                  className="w-full h-[38px] rounded-xl bg-white px-3 text-[12.5px] focus:outline-none"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <select
                                    value={noticeCategory}
                                    onChange={(e) =>
                                      setNoticeCategory(e.target.value as CategoryKey)
                                    }
                                    className="h-[38px] rounded-xl bg-white px-3 text-[12px] focus:outline-none"
                                  >
                                    {CATEGORY_OPTIONS.map((c) => (
                                      <option key={c} value={c}>
                                        {c}
                                      </option>
                                    ))}
                                  </select>
                                  <select
                                    value={noticeType}
                                    onChange={(e) =>
                                      setNoticeType(e.target.value as CollegeNotice['noticeType'])
                                    }
                                    className="h-[38px] rounded-xl bg-white px-3 text-[12px] focus:outline-none"
                                  >
                                    <option value="Notice">Notice</option>
                                    <option value="Exam Circular">Exam Circular</option>
                                    <option value="Academic Calendar">Academic Calendar</option>
                                    <option value="Syllabus">Syllabus</option>
                                    <option value="Department Info">Department Info</option>
                                  </select>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="date"
                                    value={noticeDate}
                                    onChange={(e) => setNoticeDate(e.target.value)}
                                    className="h-[38px] rounded-xl bg-white px-3 text-[12px] focus:outline-none"
                                  />
                                  <input
                                    type="text"
                                    value={noticeSource}
                                    onChange={(e) => setNoticeSource(e.target.value)}
                                    placeholder="Circular # (e.g. EXAM/2026)"
                                    className="h-[38px] rounded-xl bg-white px-3 text-[12px] focus:outline-none"
                                  />
                                </div>
                                <textarea
                                  rows={3}
                                  value={noticeBody}
                                  onChange={(e) => setNoticeBody(e.target.value)}
                                  placeholder="Notice details"
                                  className="w-full rounded-xl bg-white p-3 text-[12.5px] focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  disabled={adminBusy}
                                  className="w-full h-[38px] rounded-full bg-[#0B0B0D] text-white text-[12.5px] font-medium disabled:opacity-50 cursor-pointer"
                                >
                                  Publish Notice
                                </button>
                              </form>

                              <div className="col-span-7 space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                                {notices.map((n) => (
                                  <div
                                    key={n.id}
                                    className="rounded-xl bg-[#FAF8EE] p-3.5 space-y-1"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div>
                                        <p className="text-[11px] font-semibold text-[#283B14]">
                                          {n.noticeType} · {n.category} · {n.sourceRef}
                                        </p>
                                        <p className="text-[13px] font-bold text-[#141414]">
                                          {n.title}
                                        </p>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => onAdminDeleteNotice(n.id)}
                                        className="text-[11.5px] font-medium text-[#B91C1C] hover:underline cursor-pointer shrink-0"
                                      >
                                        Delete
                                      </button>
                                    </div>
                                    <p className="text-[12px] text-[#555558]">{n.body}</p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {adminSubTab === 'queries' && (
                            <div className="space-y-2.5">
                              {studentQueries.length === 0 ? (
                                <p className="text-[12.5px] text-[#555558]">
                                  No logged student queries yet.
                                </p>
                              ) : (
                                <div className="grid grid-cols-2 gap-3">
                                  {studentQueries.slice(0, 20).map((sq) => (
                                    <div
                                      key={sq.id}
                                      className="rounded-xl bg-[#FAF8EE] p-3.5 space-y-1"
                                    >
                                      <div className="flex items-center justify-between text-[11px] text-[#66666A]">
                                        <span className="font-semibold text-[#141414]">
                                          {sq.category}
                                        </span>
                                        <span className="tabular-nums">
                                          {sq.sourceCount} sources
                                        </span>
                                      </div>
                                      <p className="text-[12.5px] font-medium text-[#141414]">
                                        {sq.question}
                                      </p>
                                      {sq.userEmail && (
                                        <p className="text-[11px] text-[#66666A]">{sq.userEmail}</p>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </section>
              )}



              {/* 5. SETTINGS & STUDENT PROFILE */}
              {activeSection === 'settings' && (
                <section className="grid grid-cols-12 gap-5 items-start">
                  {/* Left: Assistant & Voice Preferences */}
                  <div className="col-span-7 rounded-[28px] bg-white border border-black/[0.06] arobix-panel-shadow p-6 space-y-5">
                    <div>
                      <h2 className="text-[17px] font-bold text-[#141414]">
                        Assistant &amp; Voice Settings
                      </h2>
                      <p className="text-[12.5px] text-[#555558]">
                        Preferences apply immediately across AI Assistant and Exam Studio.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="settings-voice-lang"
                          className="text-[12px] font-semibold text-[#141414]"
                        >
                          Voice Input &amp; Speech Language
                        </label>
                        <select
                          id="settings-voice-lang"
                          value={voiceLang}
                          onChange={(e) => onVoiceLangChange(e.target.value as VoiceLanguage)}
                          className="w-full h-[40px] rounded-xl bg-[#FAF8EE] px-3.5 text-[13px] text-[#141414] focus:outline-none"
                        >
                          {VOICE_LANGUAGES.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <span className="text-[12px] font-semibold text-[#141414] block">
                          Voice Auto-Speak Responses
                        </span>
                        <button
                          type="button"
                          onClick={onToggleVoiceOutput}
                          className={`w-full h-[40px] rounded-xl px-4 text-[13px] font-medium flex items-center justify-between transition-colors cursor-pointer ${
                            voiceOutputEnabled
                              ? 'bg-[#0B0B0D] text-white'
                              : 'bg-[#FAF8EE] text-[#141414]'
                          }`}
                        >
                          <span>{voiceOutputEnabled ? 'Auto-Speak Enabled' : 'Auto-Speak Off'}</span>
                          <span>{voiceOutputEnabled ? 'ON' : 'OFF'}</span>
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="settings-chat-mode"
                          className="text-[12px] font-semibold text-[#141414]"
                        >
                          Default Assistant Mode
                        </label>
                        <select
                          id="settings-chat-mode"
                          value={chatMode}
                          onChange={(e) => onChatModeChange(e.target.value as ChatMode)}
                          className="w-full h-[40px] rounded-xl bg-[#FAF8EE] px-3.5 text-[13px] text-[#141414] focus:outline-none"
                        >
                          <option value="auto">Auto (Smart Routing)</option>
                          <option value="normal">College Queries</option>
                          <option value="exam">Exam Preparation</option>
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="settings-marks-format"
                          className="text-[12px] font-semibold text-[#141414]"
                        >
                          Default Marks Format
                        </label>
                        <select
                          id="settings-marks-format"
                          value={marksFormat}
                          onChange={(e) => onMarksFormatChange(e.target.value as MarksFormat)}
                          className="w-full h-[40px] rounded-xl bg-[#FAF8EE] px-3.5 text-[13px] text-[#141414] focus:outline-none"
                        >
                          {MARKS_FORMAT_OPTIONS.map((fmt) => (
                            <option key={fmt} value={fmt}>
                              {fmt}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="settings-search-mode"
                          className="text-[12px] font-semibold text-[#141414]"
                        >
                          Default Search Strategy
                        </label>
                        <select
                          id="settings-search-mode"
                          value={searchMode}
                          onChange={(e) => onSearchModeChange(e.target.value as SearchSourceMode)}
                          className="w-full h-[40px] rounded-xl bg-[#FAF8EE] px-3.5 text-[13px] text-[#141414] focus:outline-none"
                        >
                          <option value="auto">Auto (College + Live Web + AI)</option>
                          <option value="college">College Docs Only</option>
                          <option value="web">Prioritize Live Web Search</option>
                          <option value="ai">Direct AI Answer</option>
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="settings-course"
                          className="text-[12px] font-semibold text-[#141414]"
                        >
                          Default Course
                        </label>
                        <select
                          id="settings-course"
                          value={academicContext.course}
                          onChange={(e) =>
                            onAcademicContextChange({ ...academicContext, course: e.target.value })
                          }
                          className="w-full h-[40px] rounded-xl bg-[#FAF8EE] px-3.5 text-[13px] text-[#141414] focus:outline-none"
                        >
                          {COURSE_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Right: Student Profile Card */}
                  <div className="col-span-5 rounded-[28px] bg-white border border-black/[0.06] arobix-panel-shadow p-6 space-y-5">
                    <div className="flex items-center gap-4">
                      {userPhotoUrl && !avatarFailed ? (
                        <img
                          src={userPhotoUrl}
                          alt={userName || 'Student profile'}
                          referrerPolicy="no-referrer"
                          onError={() => setAvatarFailed(true)}
                          className="w-16 h-16 rounded-full object-cover border border-black/10 shrink-0"
                        />
                      ) : !avatarFailed ? (
                        <img
                          src={defaultAvatarImg}
                          alt="Student profile"
                          onError={() => setAvatarFailed(true)}
                          className="w-16 h-16 rounded-full object-cover border border-black/10 shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-full bg-[#FCE573] text-[#141414] text-[18px] font-bold flex items-center justify-center shrink-0">
                          {userInitials || 'ST'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="text-[17px] font-bold text-[#141414] truncate">
                          {userName || 'Student Workspace'}
                        </h3>
                        <p className="text-[12.5px] text-[#555558] truncate">
                          {userEmail || 'Saved automatically in your browser session'}
                        </p>
                        <p className="text-[11.5px] font-semibold text-[#283B14] mt-0.5">
                          Ready to Ask · No Sign-In Required
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3 pt-3 border-t border-black/[0.06]">
                      <div className="rounded-2xl bg-[#FAF8EE] p-3">
                        <p className="text-[18px] font-bold text-[#141414] tabular-nums">
                          {conversations.length}
                        </p>
                        <p className="text-[11px] text-[#555558]">Chats</p>
                      </div>
                      <div className="rounded-2xl bg-[#FAF8EE] p-3">
                        <p className="text-[18px] font-bold text-[#141414] tabular-nums">
                          {studyNotes.length}
                        </p>
                        <p className="text-[11px] text-[#555558]">Notes</p>
                      </div>
                      <div className="rounded-2xl bg-[#FAF8EE] p-3">
                        <p className="text-[18px] font-bold text-[#141414] tabular-nums">
                          {studyMaterials.length}
                        </p>
                        <p className="text-[11px] text-[#555558]">Study PDFs</p>
                      </div>
                    </div>
                  </div>
                </section>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
