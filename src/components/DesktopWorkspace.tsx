import React, { useEffect, useMemo, useRef, useState } from 'react';
import heroRobotImg from '../assets/images/arobix_hero_robot_1795844326363.jpg';
import defaultAvatarImg from '../assets/images/arobix_user_avatar_1795844325963.jpg';
import {
  ArobixLogo,
  EmailMailboxIcon,
  FlameTranslateIcon,
  FolderArchiveIcon,
  SmartRobotIcon,
  StudyBooksIcon,
  TaskCheckIcon,
} from './ArobixIcons';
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
  COLLEGE_CATEGORIES,
  CollegeCategory,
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

export type DesktopSection =
  | 'dashboard'
  | 'chat'
  | 'exam'
  | 'college'
  | 'history'
  | 'settings';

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
  dashboard: {
    title: 'Student Dashboard',
    subtitle: 'Campus queries, verified circulars, and university exam preparation',
  },
  chat: {
    title: 'AI Assistant',
    subtitle: 'Conversational campus guide, live research, and marks-structured answers',
  },
  exam: {
    title: 'Exam Preparation Studio',
    subtitle: '2, 5, 10 & 15-mark answer builder, study PDFs, and saved revision notes',
  },
  college: {
    title: 'College Information & Knowledge Base',
    subtitle: 'Official FAQs, examination circulars, institutional PDFs, and admin controls',
  },
  history: {
    title: 'Chat History',
    subtitle: 'Review, resume, rename, or organize your previous query sessions',
  },
  settings: {
    title: 'Settings & Student Profile',
    subtitle: 'Voice language, default answer formatting, search strategy, and account',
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
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Dashboard interactive state
  const [dashQuery, setDashQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CollegeCategory | null>(null);
  const dashImageInputRef = useRef<HTMLInputElement | null>(null);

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

  // History page & sidebar search, inline rename, and delete confirmation
  const [historySearch, setHistorySearch] = useState('');
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingConvTitle, setEditingConvTitle] = useState('');
  const [historyConfirmDeleteId, setHistoryConfirmDeleteId] = useState<string | null>(null);
  const [historyConfirmClearAll, setHistoryConfirmClearAll] = useState(false);

  const [sidebarSearch, setSidebarSearch] = useState('');
  const [sidebarEditingId, setSidebarEditingId] = useState<string | null>(null);
  const [sidebarEditingTitle, setSidebarEditingTitle] = useState('');
  const [sidebarConfirmDeleteId, setSidebarConfirmDeleteId] = useState<string | null>(null);
  const [sidebarConfirmClearAll, setSidebarConfirmClearAll] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [userPhotoUrl]);

  const firstName = useMemo(() => {
    if (!userName) return 'Student';
    return userName.split(' ')[0] || 'Student';
  }, [userName]);

  const userInitials = useMemo(() => {
    const base = userName || userEmail || 'Student';
    return base
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('');
  }, [userName, userEmail]);

  const renderCategoryIcon = (key: CategoryKey) => {
    switch (key) {
      case 'Academic':
        return <SmartRobotIcon />;
      case 'Examination':
        return <EmailMailboxIcon />;
      case 'Admission':
        return <StudyBooksIcon />;
      case 'Administrative':
        return <TaskCheckIcon />;
      case 'Attendance':
        return <FlameTranslateIcon />;
      case 'Placement':
        return <FolderArchiveIcon />;
    }
  };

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

  const filteredConversations = useMemo(
    () =>
      conversations.filter((c) =>
        conversationMatchesSearch(c, historySearch, messagesByConv?.[c.id])
      ),
    [conversations, historySearch, messagesByConv]
  );

  const filteredSidebarConversations = useMemo(
    () =>
      conversations.filter((c) =>
        conversationMatchesSearch(c, sidebarSearch, messagesByConv?.[c.id])
      ),
    [conversations, sidebarSearch, messagesByConv]
  );

  const handleDashboardAsk = (e: React.FormEvent) => {
    e.preventDefault();
    const q = dashQuery.trim();
    if (!q || isGenerating) return;
    setDashQuery('');
    onSelectSection('chat');
    onSendMessage(q);
  };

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
      id: 'dashboard',
      label: 'Dashboard',
      icon: (
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
          <rect x="3" y="3" width="6" height="6" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
          <rect x="11" y="3" width="6" height="6" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
          <rect x="3" y="11" width="6" height="6" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
          <rect x="11" y="11" width="6" height="6" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      ),
    },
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
      id: 'history',
      label: 'Chat History',
      badge: conversations.length > 0 ? conversations.length : undefined,
      icon: (
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
          <circle cx="10" cy="10" r="6.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M10 6.5V10L12.5 11.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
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
      {/* COLLAPSIBLE DESKTOP SIDEBAR */}
      <aside
        aria-label="Desktop primary navigation"
        className={`${
          sidebarCollapsed ? 'w-[78px]' : 'w-[252px]'
        } shrink-0 h-full bg-[#FAF7EB]/95 backdrop-blur-md border-r border-black/[0.07] flex flex-col justify-between transition-[width] duration-200`}
      >
        <div className="p-3.5 space-y-4 overflow-y-auto no-scrollbar">
          {/* Brand Logo + Collapse Toggle */}
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => onSelectSection('dashboard')}
              className="flex items-center gap-2.5 min-w-0 cursor-pointer"
            >
              <div className="w-10 h-10 rounded-full bg-white border border-black/[0.06] flex items-center justify-center shrink-0 shadow-xs">
                <ArobixLogo size={20} />
              </div>
              {!sidebarCollapsed && (
                <div className="text-left min-w-0">
                  <p className="text-[15px] font-bold tracking-[-0.02em] text-[#141414] whitespace-nowrap">
                    Arobix
                  </p>
                  <p className="text-[11px] text-[#555558] whitespace-nowrap">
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
              className="w-8 h-8 rounded-full bg-white/80 hover:bg-white border border-black/[0.06] flex items-center justify-center text-[#555558] hover:text-[#141414] shrink-0 transition-colors cursor-pointer"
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

          {/* Primary Nav Links */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  title={sidebarCollapsed ? item.label : undefined}
                  className={`w-full h-[42px] px-3 rounded-2xl flex items-center justify-between gap-2 text-[13px] font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#0B0B0D] text-white shadow-sm'
                      : 'text-[#424246] hover:bg-white/80 hover:text-[#141414]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="shrink-0">{item.icon}</span>
                    {!sidebarCollapsed && (
                      <span className="whitespace-nowrap truncate">{item.label}</span>
                    )}
                  </span>
                  {!sidebarCollapsed && item.badge !== undefined && (
                    <span
                      className={`text-[11px] tabular-nums px-2 py-0.5 rounded-full ${
                        isActive ? 'bg-white/20 text-white' : 'bg-[#EFE9D5] text-[#45454A]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Quick Recent Conversations inside Sidebar */}
          {!sidebarCollapsed && (
            <div className="pt-3 border-t border-black/[0.06] space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#66666A]">
                  Recent Chats
                </span>
                <button
                  type="button"
                  onClick={() => onStartNewChat()}
                  className="text-[11px] font-semibold text-[#141414] hover:underline cursor-pointer"
                >
                  + New
                </button>
              </div>
              <input
                type="search"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Search chats..."
                className="w-full h-[32px] rounded-full bg-white/85 px-3 text-[11.5px] text-[#141414] placeholder:text-[#78787D] border border-black/[0.05] focus:outline-none focus:ring-1 focus:ring-black/15"
              />
              {conversations.length > 0 && onClearAllHistory && (
                sidebarConfirmClearAll ? (
                  <div className="rounded-xl bg-red-50 border border-red-200 p-2 space-y-1.5">
                    <p className="text-[10.5px] font-semibold text-[#B91C1C]">
                      Clear all {conversations.length} chats?
                    </p>
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSidebarConfirmClearAll(false)}
                        className="px-2 py-0.5 rounded-full bg-white text-[10.5px] font-medium text-[#555558] cursor-pointer"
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
                        className="px-2 py-0.5 rounded-full bg-[#B91C1C] text-white text-[10.5px] font-medium cursor-pointer"
                      >
                        Clear All
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[10px] text-[#66666A] tabular-nums">
                      {filteredSidebarConversations.length} saved
                    </span>
                    <button
                      type="button"
                      onClick={() => setSidebarConfirmClearAll(true)}
                      className="text-[10px] font-medium text-[#B91C1C] hover:underline cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                )
              )}
              {filteredSidebarConversations.length === 0 ? (
                <p className="px-1 text-[11.5px] text-[#66666A] leading-snug">
                  {sidebarSearch.trim() ? 'No matching chats.' : 'No saved threads yet.'}
                </p>
              ) : (
                <div className="max-h-[250px] overflow-y-auto no-scrollbar space-y-1">
                  {filteredSidebarConversations.map((c) => {
                    const selected = activeSection === 'chat' && c.id === activeConversationId;
                    return (
                      <div
                        key={c.id}
                        className={`rounded-xl px-2.5 py-2 transition-colors ${
                          selected ? 'bg-[#EFF3E4]' : 'hover:bg-white/70'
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
                              className="flex-1 min-w-0 bg-white rounded-lg px-2 py-1 text-[11.5px] focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="submit"
                              className="px-2 py-1 rounded-lg bg-[#0B0B0D] text-white text-[10.5px] font-medium cursor-pointer"
                            >
                              Save
                            </button>
                          </form>
                        ) : sidebarConfirmDeleteId === c.id ? (
                          <div className="space-y-1.5">
                            <p className="text-[10.5px] font-semibold text-[#B91C1C] truncate">
                              Delete &ldquo;{c.title}&rdquo;?
                            </p>
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSidebarConfirmDeleteId(null)}
                                className="px-2 py-0.5 rounded-full bg-white text-[10px] font-medium text-[#555558] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteConversation(c.id);
                                  setSidebarConfirmDeleteId(null);
                                }}
                                className="px-2 py-0.5 rounded-full bg-[#B91C1C] text-white text-[10px] font-medium cursor-pointer"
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
                                setSidebarConfirmDeleteId(null);
                                onSelectConversation(c.id);
                                onSelectSection('chat');
                              }}
                              className="w-full text-left cursor-pointer"
                            >
                              <p className="text-[12px] font-medium text-[#141414] truncate">
                                {c.title}
                              </p>
                              <p className="text-[10.5px] text-[#66666A] tabular-nums">
                                {c.messageCount} messages
                              </p>
                            </button>
                            <div className="flex items-center justify-end gap-2.5 text-[10px]">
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
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Student Profile Card */}
        <div className="p-3 border-t border-black/[0.06]">
          <button
            type="button"
            onClick={() => onSelectSection('settings')}
            title="Student Profile & Settings"
            className="w-full rounded-2xl bg-white/85 hover:bg-white border border-black/[0.05] p-2.5 flex items-center gap-2.5 transition-colors text-left cursor-pointer"
          >
            {userPhotoUrl && !avatarFailed ? (
              <img
                src={userPhotoUrl}
                alt={userName || 'Student profile'}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-9 h-9 rounded-full object-cover shrink-0 border border-black/10"
              />
            ) : !avatarFailed ? (
              <img
                src={defaultAvatarImg}
                alt="Student profile"
                onError={() => setAvatarFailed(true)}
                className="w-9 h-9 rounded-full object-cover shrink-0 border border-black/10"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-[#FCE573] text-[#141414] text-[12px] font-bold flex items-center justify-center shrink-0">
                {userInitials || 'ST'}
              </div>
            )}

            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-semibold text-[#141414] truncate">
                  {userName || 'Student Workspace'}
                </p>
                <p className="text-[11px] text-[#66666A] truncate">
                  College &amp; Exam Prep
                </p>
              </div>
            )}
          </button>
        </div>
      </aside>

      {/* MAIN DESKTOP AREA (Top Horizontal Header + Section Canvas) */}
      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {/* Clean 3-Zone Top Desktop Navbar */}
        <header className="h-[64px] shrink-0 px-6 xl:px-8 bg-[#FAF7EB]/80 backdrop-blur-md border-b border-black/[0.06] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[18px] font-bold tracking-[-0.02em] text-[#141414] truncate">
              {meta.title}
            </h1>
            <p className="text-[12px] text-[#555558] truncate">{meta.subtitle}</p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onStartNewChat();
                onSelectSection('chat');
              }}
              className="h-[38px] px-4 rounded-full bg-[#0B0B0D] text-white text-[12.5px] font-medium hover:bg-[#1E1E22] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              + New Chat
            </button>
          </div>
        </header>

        {/* Workspace Canvas */}
        {activeSection === 'chat' ? (
          <div className="flex-1 min-h-0 p-4 xl:p-5 overflow-hidden">
            <div className="h-full max-w-[1440px] mx-auto">
              <DesktopChatView
                conversations={conversations}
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
                onSelectConversation={(id) => onSelectConversation(id)}
                onRenameChat={onRenameConversation}
                onDeleteChat={onDeleteConversation}
                messagesByConv={messagesByConv}
                onClearAllHistory={onClearAllHistory}
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto px-6 xl:px-8 py-6">
            <div className="max-w-[1440px] mx-auto space-y-6">

              {/* 1. DESKTOP DASHBOARD */}
              {activeSection === 'dashboard' && (
                <>
                  {/* Top 12-Col Asymmetric Split: Welcome & Quick Ask Composer + 3D Robot Card */}
                  <section className="grid grid-cols-12 gap-5 items-stretch">
                    <div className="col-span-8 rounded-[28px] arobix-onboarding-bg border border-black/[0.06] arobix-panel-shadow p-6 xl:p-7 flex flex-col justify-between gap-5">
                      <div className="space-y-2.5">
                        <p className="text-[12px] font-medium text-[#555558]">
                          Academic &amp; Campus Query Assistant · English, Hindi &amp; Marathi
                        </p>
                        <h2 className="text-[28px] xl:text-[32px] leading-[1.14] tracking-[-0.025em] font-bold text-[#141414]">
                          Hi, {firstName}! How can I assist your studies today?
                        </h2>
                        <p className="text-[13.5px] leading-[1.55] text-[#555558] max-w-[640px]">
                          Get instant verified answers on exam schedules, hall tickets, fees, and admissions—or generate structured 2, 5, 10 &amp; 15-mark university answers with live web research and source citations.
                        </p>
                      </div>

                      {/* Working Ask-AI Input Composer right on Desktop Dashboard */}
                      <form onSubmit={handleDashboardAsk} className="space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="inline-flex items-center p-0.5 rounded-full bg-white/85 border border-black/[0.05]">
                            {(
                              [
                                { id: 'auto', label: 'Auto Mode' },
                                { id: 'normal', label: 'College Queries' },
                                { id: 'exam', label: 'Exam Prep' },
                              ] as const
                            ).map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => onChatModeChange(m.id)}
                                className={`px-3 py-1 rounded-full text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                                  chatMode === m.id
                                    ? 'bg-[#0B0B0D] text-white'
                                    : 'text-[#555558] hover:text-[#141414]'
                                }`}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>

                          <select
                            aria-label="Quick answer marks format"
                            value={marksFormat}
                            onChange={(e) => onMarksFormatChange(e.target.value as MarksFormat)}
                            className="h-[30px] rounded-full bg-white/90 border border-black/[0.06] px-3 text-[11.5px] font-medium text-[#141414] focus:outline-none cursor-pointer"
                          >
                            {MARKS_FORMAT_OPTIONS.map((fmt) => (
                              <option key={fmt} value={fmt}>
                                {fmt === 'Auto' ? 'Auto Marks' : fmt}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center gap-2.5">
                          <input
                            ref={dashImageInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                onAttachImage(file);
                                onSelectSection('chat');
                                e.target.value = '';
                              }
                            }}
                          />
                          <input
                            type="text"
                            value={dashQuery}
                            onChange={(e) => setDashQuery(e.target.value)}
                            placeholder="Ask a college question or university exam topic (e.g. Explain MVC architecture for 10 marks)..."
                            className="flex-1 min-w-0 h-[46px] rounded-full bg-white border border-black/[0.08] px-5 text-[13.5px] text-[#141414] placeholder:text-[#78787D] focus:outline-none focus:ring-2 focus:ring-black/15"
                          />
                          <button
                            type="button"
                            onClick={() => dashImageInputRef.current?.click()}
                            title="Upload circular or timetable image"
                            aria-label="Upload notice image"
                            className="w-[46px] h-[46px] rounded-full bg-white border border-black/[0.08] hover:bg-[#FAF8EE] flex items-center justify-center text-[#141414] shrink-0 transition-colors cursor-pointer"
                          >
                            <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
                              <path
                                d="M3.5 7.5C3.5 6.39543 4.39543 5.5 5.5 5.5H7.2L8.3 4H11.7L12.8 5.5H14.5C15.6046 5.5 16.5 6.39543 16.5 7.5V14.5C16.5 15.6046 15.6046 16.5 14.5 16.5H5.5C4.39543 16.5 3.5 15.6046 3.5 14.5V7.5Z"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinejoin="round"
                              />
                              <circle cx="10" cy="10.8" r="2.4" stroke="currentColor" strokeWidth="1.5" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectSection('chat')}
                            title="Open Voice & AI Assistant"
                            aria-label="Open voice assistant"
                            className="w-[46px] h-[46px] rounded-full bg-[#FCE573] hover:bg-[#F7DC59] flex items-center justify-center text-[#141414] shrink-0 transition-colors cursor-pointer"
                          >
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
                              <rect x="9" y="3.5" width="6" height="10.5" rx="3" stroke="currentColor" strokeWidth="1.8" />
                              <path
                                d="M6.2 10.5C6.2 13.7033 8.79675 16.3 12 16.3C15.2033 16.3 17.8 13.7033 17.8 10.5"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                              />
                              <path d="M12 16.5V20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                            </svg>
                          </button>
                          <button
                            type="submit"
                            disabled={!dashQuery.trim() || isGenerating}
                            className="h-[46px] px-5 rounded-full bg-[#0B0B0D] text-white text-[13px] font-medium hover:bg-[#1E1E22] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                          >
                            Ask AI
                          </button>
                        </div>
                      </form>

                      {/* Unboxed KPI Strip */}
                      <div className="pt-3.5 border-t border-black/[0.07] grid grid-cols-4 gap-4">
                        <div>
                          <p className="text-[20px] font-bold text-[#141414] tabular-nums">
                            {faqs.length}
                          </p>
                          <p className="text-[11.5px] text-[#555558]">Verified FAQs</p>
                        </div>
                        <div>
                          <p className="text-[20px] font-bold text-[#141414] tabular-nums">
                            {notices.length}
                          </p>
                          <p className="text-[11.5px] text-[#555558]">Official Notices</p>
                        </div>
                        <div>
                          <p className="text-[20px] font-bold text-[#141414] tabular-nums">
                            {documents.length + studyMaterials.length}
                          </p>
                          <p className="text-[11.5px] text-[#555558]">Indexed PDFs</p>
                        </div>
                        <div>
                          <p className="text-[20px] font-bold text-[#141414] tabular-nums">
                            {studyNotes.length}
                          </p>
                          <p className="text-[11.5px] text-[#555558]">Saved Study Notes</p>
                        </div>
                      </div>
                    </div>

                    {/* Right Hero Robot Card */}
                    <div className="col-span-4 rounded-[28px] bg-[#F5EFE0] border border-black/[0.06] arobix-panel-shadow overflow-hidden relative min-h-[280px] flex flex-col justify-end">
                      {!heroImgFailed ? (
                        <img
                          src={heroRobotImg}
                          alt="Arobix 3D college student query assistant"
                          onError={() => setHeroImgFailed(true)}
                          className="absolute inset-0 w-full h-full object-cover object-top"
                        />
                      ) : (
                        <div className="absolute inset-0 bg-gradient-to-b from-[#FAF7EB] to-[#E6D8BA] flex items-center justify-center">
                          <span className="text-[14px] font-semibold text-[#3B3529]">
                            Arobix Assistant
                          </span>
                        </div>
                      )}
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#141414]/75 via-[#141414]/30 to-transparent"
                      />
                      <div className="relative z-10 p-5 flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => onSelectSection('chat')}
                          className="flex-1 h-[42px] rounded-full bg-[#0B0B0D] text-white text-[12.5px] font-medium hover:bg-[#1E1E22] whitespace-nowrap transition-colors cursor-pointer"
                        >
                          Open AI Assistant
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectSection('exam')}
                          className="h-[42px] px-4 rounded-full bg-white/95 text-[#141414] text-[12.5px] font-medium hover:bg-white whitespace-nowrap transition-colors cursor-pointer"
                        >
                          Exam Studio
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Middle Grid: 6 College Query Categories */}
                  <section className="space-y-3.5">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <h2 className="text-[17px] font-bold text-[#141414]">
                          College Query Categories
                        </h2>
                        <p className="text-[12.5px] text-[#555558]">
                          Click any department to preview verified FAQs and suggested student queries
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectSection('college')}
                        className="text-[12.5px] font-semibold text-[#141414] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Explore Knowledge Base →
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-4">
                      {COLLEGE_CATEGORIES.map((cat) => {
                        const isSelected = selectedCategory?.id === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() =>
                              setSelectedCategory((prev) => (prev?.id === cat.id ? null : cat))
                            }
                            style={{ backgroundColor: cat.bgColor }}
                            className={`rounded-[22px] p-5 min-h-[144px] text-left flex flex-col justify-between transition-all cursor-pointer border ${
                              isSelected
                                ? 'border-[#0B0B0D] ring-2 ring-[#0B0B0D]/15 -translate-y-0.5'
                                : 'border-black/[0.04] hover:-translate-y-0.5'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              {renderCategoryIcon(cat.key)}
                              <span className="text-[11px] font-medium text-[#3A3A3D] bg-white/55 px-2.5 py-0.5 rounded-full">
                                {cat.subtopics.length} topics
                              </span>
                            </div>
                            <div className="mt-3">
                              <h3 className="text-[15px] font-bold text-[#141414] leading-snug">
                                {cat.title}
                              </h3>
                              <p className="text-[12px] text-[#45454A] leading-relaxed mt-1 line-clamp-2">
                                {cat.description}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Expandable Category Detail Panel */}
                    {selectedCategory && (
                      <div className="rounded-[24px] bg-white border border-black/[0.06] arobix-panel-shadow p-5 space-y-4">
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <h3 className="text-[16px] font-bold text-[#141414]">
                              {selectedCategory.title}
                            </h3>
                            <p className="text-[12px] text-[#555558]">
                              {selectedCategory.subtopics.join(' · ')}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onStartNewChat(selectedCategory.key);
                                onSelectSection('chat');
                              }}
                              className="h-[36px] px-4 rounded-full bg-[#0B0B0D] text-white text-[12px] font-medium hover:bg-[#1E1E22] cursor-pointer"
                            >
                              Start {selectedCategory.key} Chat
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedCategory(null)}
                              className="h-[36px] px-3.5 rounded-full bg-[#FAF8EE] text-[#141414] text-[12px] font-medium cursor-pointer"
                            >
                              Close
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#66666A]">
                              Suggested Questions
                            </p>
                            <div className="space-y-1.5">
                              {selectedCategory.sampleQuestions.map((q) => (
                                <button
                                  key={q}
                                  type="button"
                                  onClick={() => {
                                    onSelectSection('chat');
                                    onSendMessage(q, selectedCategory.key);
                                  }}
                                  className="w-full rounded-xl bg-[#FAF8EE] hover:bg-[#EFE9D5] px-3.5 py-2.5 text-left text-[12.5px] text-[#141414] transition-colors cursor-pointer"
                                >
                                  {q}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-2">
                            <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#66666A]">
                              Verified {selectedCategory.key} FAQs
                            </p>
                            <div className="space-y-2">
                              {faqs
                                .filter((f) => f.category === selectedCategory.key)
                                .slice(0, 2)
                                .map((f) => (
                                  <div
                                    key={f.id}
                                    className="rounded-xl bg-[#EFF3E4] px-3.5 py-2.5 space-y-1"
                                  >
                                    <p className="text-[12.5px] font-semibold text-[#141414]">
                                      {f.question}
                                    </p>
                                    <p className="text-[11.5px] text-[#45454A] leading-relaxed">
                                      {f.answer}
                                    </p>
                                  </div>
                                ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Bottom 3-Column Row: Exam Prep Launcher + Recent Conversations + Top FAQs */}
                  <section className="grid grid-cols-3 gap-4 items-stretch">
                    {/* Card 1: Exam Preparation Launcher */}
                    <div className="rounded-[24px] bg-white border border-black/[0.06] arobix-panel-shadow p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-[15px] font-bold text-[#141414]">
                            Exam Preparation
                          </h3>
                          <button
                            type="button"
                            onClick={() => onSelectSection('exam')}
                            className="text-[12px] font-semibold text-[#283B14] hover:underline cursor-pointer"
                          >
                            Open Studio →
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <select
                            aria-label="Exam subject"
                            value={academicContext.subject}
                            onChange={(e) =>
                              onAcademicContextChange({
                                ...academicContext,
                                subject: e.target.value,
                              })
                            }
                            className="h-[34px] rounded-xl bg-[#FAF8EE] px-2.5 text-[12px] text-[#141414] focus:outline-none"
                          >
                            {ACADEMIC_SUBJECTS.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="Exam marks format"
                            value={marksFormat}
                            onChange={(e) => onMarksFormatChange(e.target.value as MarksFormat)}
                            className="h-[34px] rounded-xl bg-[#EFF3E4] px-2.5 text-[12px] font-semibold text-[#141414] focus:outline-none"
                          >
                            {MARKS_FORMAT_OPTIONS.map((fmt) => (
                              <option key={fmt} value={fmt}>
                                {fmt}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          {EXAM_SAMPLE_PROMPTS.slice(0, 3).map((prompt) => (
                            <button
                              key={prompt}
                              type="button"
                              onClick={() => {
                                onChatModeChange('exam');
                                onSelectSection('chat');
                                onSendMessage(prompt, 'Academic');
                              }}
                              className="w-full rounded-xl bg-[#FAF8EE] hover:bg-[#F3EFE0] px-3 py-2 text-left text-[12px] text-[#141414] transition-colors cursor-pointer"
                            >
                              {prompt}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Card 2: Recent Conversations */}
                    <div className="rounded-[24px] bg-white border border-black/[0.06] arobix-panel-shadow p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-[15px] font-bold text-[#141414]">
                            Recent Conversations
                          </h3>
                          <button
                            type="button"
                            onClick={() => onSelectSection('history')}
                            className="text-[12px] font-semibold text-[#141414] hover:underline cursor-pointer"
                          >
                            View All →
                          </button>
                        </div>

                        {conversations.length === 0 ? (
                          <div className="rounded-2xl bg-[#FAF8EE] p-4 space-y-2.5">
                            <p className="text-[12.5px] text-[#555558] leading-relaxed">
                              Start your first conversation and it will be saved automatically in your browser.
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {conversations.slice(0, 3).map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  onSelectConversation(c.id);
                                  onSelectSection('chat');
                                }}
                                className="w-full rounded-xl bg-[#FAF8EE] hover:bg-[#EFF3E4] px-3.5 py-2.5 text-left transition-colors cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[12.5px] font-semibold text-[#141414] truncate">
                                    {c.title}
                                  </span>
                                  <span className="text-[11px] text-[#66666A] tabular-nums shrink-0">
                                    {c.messageCount} msgs
                                  </span>
                                </div>
                                {c.lastMessagePreview && (
                                  <p className="text-[11.5px] text-[#555558] truncate mt-0.5">
                                    {c.lastMessagePreview}
                                  </p>
                                )}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Card 3: Frequently Asked Questions */}
                    <div className="rounded-[24px] bg-white border border-black/[0.06] arobix-panel-shadow p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-[15px] font-bold text-[#141414]">
                            Frequently Asked Questions
                          </h3>
                          <button
                            type="button"
                            onClick={() => {
                              setCollegeTab('faqs');
                              onSelectSection('college');
                            }}
                            className="text-[12px] font-semibold text-[#141414] hover:underline cursor-pointer"
                          >
                            All FAQs →
                          </button>
                        </div>

                        <div className="space-y-2">
                          {faqs.slice(0, 3).map((faq) => (
                            <button
                              key={faq.id}
                              type="button"
                              onClick={() => {
                                onSelectSection('chat');
                                onSendMessage(faq.question, faq.category);
                              }}
                              className="w-full rounded-xl bg-[#FAF8EE] hover:bg-[#EFF3E4] px-3.5 py-2.5 text-left transition-colors cursor-pointer"
                            >
                              <p className="text-[10.5px] font-semibold text-[#4B5542]">
                                {faq.category}
                              </p>
                              <p className="text-[12.5px] font-medium text-[#141414] line-clamp-2 mt-0.5">
                                {faq.question}
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </section>
                </>
              )}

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

              {/* 4. DESKTOP CHAT HISTORY */}
              {activeSection === 'history' && (
                <section className="rounded-[28px] bg-white border border-black/[0.06] arobix-panel-shadow p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <h2 className="text-[17px] font-bold text-[#141414]">
                        Saved Conversations ({conversations.length})
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        type="search"
                        value={historySearch}
                        onChange={(e) => setHistorySearch(e.target.value)}
                        placeholder="Search titles & message content..."
                        className="w-[260px] h-[38px] rounded-full bg-[#FAF8EE] px-4 text-[12.5px] focus:outline-none"
                      />
                      {conversations.length > 0 && onClearAllHistory && (
                        <button
                          type="button"
                          onClick={() => setHistoryConfirmClearAll(true)}
                          className="h-[38px] px-4 rounded-full bg-[#FAF8EE] hover:bg-red-50 text-[12.5px] font-medium text-[#B91C1C] cursor-pointer"
                        >
                          Clear All History
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onStartNewChat();
                          onSelectSection('chat');
                        }}
                        className="h-[38px] px-4 rounded-full bg-[#0B0B0D] text-white text-[12.5px] font-medium cursor-pointer"
                      >
                        + New Chat
                      </button>
                    </div>
                  </div>

                  {historyConfirmClearAll && onClearAllHistory && (
                    <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-[12.5px] font-medium text-[#B91C1C]">
                        Delete all {conversations.length} saved conversations and messages permanently?
                      </p>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setHistoryConfirmClearAll(false)}
                          className="px-3.5 py-1.5 rounded-full bg-white text-[12px] font-medium text-[#555558] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onClearAllHistory();
                            setHistoryConfirmClearAll(false);
                            setHistoryConfirmDeleteId(null);
                          }}
                          className="px-3.5 py-1.5 rounded-full bg-[#B91C1C] text-white text-[12px] font-medium cursor-pointer"
                        >
                          Confirm Clear All
                        </button>
                      </div>
                    </div>
                  )}

                  {filteredConversations.length === 0 ? (
                    <div className="rounded-2xl bg-[#FAF8EE] p-8 text-center text-[13px] text-[#555558]">
                      {historySearch.trim()
                        ? 'No conversations match your search.'
                        : 'No conversations yet. Click "+ New Chat" to start a conversation.'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 xl:grid-cols-3 gap-4">
                      {filteredConversations.map((conv) => {
                        const isActive = conv.id === activeConversationId;
                        return (
                          <div
                            key={conv.id}
                            className={`rounded-2xl p-4 border transition-colors flex flex-col justify-between gap-3 ${
                              isActive
                                ? 'bg-[#EFF3E4] border-[#283B14]/20'
                                : 'bg-[#FAF8EE] border-black/[0.04]'
                            }`}
                          >
                            {editingConvId === conv.id ? (
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  if (editingConvTitle.trim()) {
                                    await onRenameConversation(conv.id, editingConvTitle.trim());
                                  }
                                  setEditingConvId(null);
                                }}
                                className="flex items-center gap-2"
                              >
                                <input
                                  type="text"
                                  value={editingConvTitle}
                                  onChange={(e) => setEditingConvTitle(e.target.value)}
                                  className="flex-1 min-w-0 h-[34px] rounded-xl bg-white px-3 text-[12.5px] focus:outline-none"
                                  autoFocus
                                />
                                <button
                                  type="submit"
                                  className="h-[34px] px-3 rounded-xl bg-[#0B0B0D] text-white text-[11.5px] font-medium cursor-pointer"
                                >
                                  Save
                                </button>
                              </form>
                            ) : historyConfirmDeleteId === conv.id ? (
                              <div className="space-y-2.5 py-1">
                                <p className="text-[12.5px] font-semibold text-[#B91C1C]">
                                  Delete &ldquo;{conv.title}&rdquo;?
                                </p>
                                <p className="text-[11.5px] text-[#555558]">
                                  Other saved conversations will not be affected.
                                </p>
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setHistoryConfirmDeleteId(null)}
                                    className="px-3 py-1 rounded-full bg-white text-[11.5px] font-medium text-[#555558] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await onDeleteConversation(conv.id);
                                      setHistoryConfirmDeleteId(null);
                                    }}
                                    className="px-3 py-1 rounded-full bg-[#B91C1C] text-white text-[11.5px] font-medium cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onSelectConversation(conv.id);
                                    onSelectSection('chat');
                                  }}
                                  className="text-left space-y-1 cursor-pointer"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[13.5px] font-bold text-[#141414] truncate">
                                      {conv.title}
                                    </span>
                                    <span className="text-[11px] text-[#66666A] tabular-nums shrink-0">
                                      {conv.messageCount} msgs
                                    </span>
                                  </div>
                                  {conv.category && (
                                    <p className="text-[11px] font-semibold text-[#283B14]">
                                      {conv.category}
                                    </p>
                                  )}
                                  {conv.lastMessagePreview && (
                                    <p className="text-[12px] text-[#555558] line-clamp-2">
                                      {conv.lastMessagePreview}
                                    </p>
                                  )}
                                </button>

                                <div className="flex items-center justify-between pt-2 border-t border-black/[0.05] text-[11.5px]">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectConversation(conv.id);
                                      onSelectSection('chat');
                                    }}
                                    className="font-semibold text-[#141414] hover:underline cursor-pointer"
                                  >
                                    Open Chat →
                                  </button>
                                  <div className="flex items-center gap-3">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setHistoryConfirmDeleteId(null);
                                        setEditingConvId(conv.id);
                                        setEditingConvTitle(conv.title);
                                      }}
                                      className="font-medium text-[#555558] hover:text-[#141414] cursor-pointer"
                                    >
                                      Rename
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setHistoryConfirmDeleteId(conv.id)}
                                      className="font-medium text-[#B91C1C] hover:underline cursor-pointer"
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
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
