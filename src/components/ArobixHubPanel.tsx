import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArobixStatusBar } from './ArobixStatusBar';
import {
  ArobixLogo,
  EmailMailboxIcon,
  FlameTranslateIcon,
  FolderArchiveIcon,
  SmartRobotIcon,
  StudyBooksIcon,
  TaskCheckIcon,
} from './ArobixIcons';
import {
  ACADEMIC_SUBJECTS,
  CategoryKey,
  COLLEGE_CATEGORIES,
  CollegeCategory,
  CollegeFaq,
  CollegeNotice,
  KnowledgeDoc,
} from '../lib/seedData';
import {
  ConversationRecord,
  MessageRecord,
  StudentMaterialRecord,
  StudentQueryRecord,
  StudyNoteRecord,
} from '../lib/collegeDb';
import { conversationMatchesSearch } from '../lib/conversationDb';
import { AcademicAnswerRenderer } from './AcademicAnswerRenderer';
import { downloadAnswerAsPdf } from '../lib/pdfExport';

export type HubTab = 'home' | 'kb' | 'history' | 'notes' | 'admin';

interface ArobixHubPanelProps {
  userName?: string | null;
  userPhotoUrl?: string | null;
  isAdmin: boolean;
  activeTab: HubTab;
  onTabChange: (tab: HubTab) => void;
  faqs: CollegeFaq[];
  notices: CollegeNotice[];
  documents: KnowledgeDoc[];
  studyMaterials: StudentMaterialRecord[];
  studyNotes: StudyNoteRecord[];
  conversations: ConversationRecord[];
  activeConversationId: string | null;
  studentQueries: StudentQueryRecord[];
  onStartNewChat: (category?: CategoryKey) => void;
  onAskQuestion: (question: string, category?: CategoryKey) => void;
  onAttachImage: (file: File) => void;
  onFocusVoiceInput: () => void;
  onSelectConversation: (convId: string) => void;
  onRenameConversation: (convId: string, title: string) => void;
  onDeleteConversation: (convId: string) => void;
  messagesByConv?: Record<string, MessageRecord[]>;
  onClearAllHistory?: () => Promise<void> | void;
  onDeleteStudyNote: (noteId: string) => void;
  onUploadStudyMaterial: (input: {
    file: File;
    title: string;
    subject: string;
    docType: string;
  }) => Promise<void>;
  onDeleteStudyMaterial: (materialId: string) => Promise<void>;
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

const CATEGORY_OPTIONS: CategoryKey[] = [
  'Academic',
  'Examination',
  'Admission',
  'Administrative',
  'Attendance',
  'Placement',
];

export const ArobixHubPanel: React.FC<ArobixHubPanelProps> = ({
  userName,
  userPhotoUrl,
  isAdmin,
  activeTab,
  onTabChange,
  faqs,
  notices,
  documents,
  studyMaterials,
  studyNotes,
  conversations,
  activeConversationId,
  studentQueries,
  onStartNewChat,
  onAskQuestion,
  onAttachImage,
  onFocusVoiceInput,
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
  const [selectedCategory, setSelectedCategory] = useState<CollegeCategory | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  // Knowledge Base search & filter
  const [kbQuery, setKbQuery] = useState('');
  const [kbFilter, setKbFilter] = useState<'all' | 'faqs' | 'notices' | 'docs' | 'study'>('all');

  // Student Study PDF Upload state
  const [studyFile, setStudyFile] = useState<File | null>(null);
  const [studyTitle, setStudyTitle] = useState('');
  const [studySubject, setStudySubject] = useState<string>('Web Technology');
  const [studyDocType, setStudyDocType] = useState<string>('Syllabus');
  const [studyBusy, setStudyBusy] = useState(false);
  const [studyStatus, setStudyStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Saved Notes search & expand
  const [notesSearch, setNotesSearch] = useState('');
  const [expandedNoteId, setExpandedNoteId] = useState<string | null>(null);

  // Chat history search, rename & delete confirmations
  const [historySearch, setHistorySearch] = useState('');
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Admin panel sub-tabs & forms
  const [adminSubTab, setAdminSubTab] = useState<'pdfs' | 'faqs' | 'notices' | 'queries'>('pdfs');
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminStatus, setAdminStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // PDF upload form
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfTitle, setPdfTitle] = useState('');
  const [pdfCategory, setPdfCategory] = useState<CategoryKey>('Academic');
  const [pdfDocType, setPdfDocType] = useState('Syllabus');

  // FAQ form
  const [editingFaqId, setEditingFaqId] = useState<string | null>(null);
  const [faqCategory, setFaqCategory] = useState<CategoryKey>('Academic');
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqAnswer, setFaqAnswer] = useState('');
  const [faqSource, setFaqSource] = useState('');

  // Notice form
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeCategory, setNoticeCategory] = useState<CategoryKey>('Examination');
  const [noticeType, setNoticeType] = useState<CollegeNotice['noticeType']>('Notice');
  const [noticeDate, setNoticeDate] = useState('');
  const [noticeSource, setNoticeSource] = useState('');
  const [noticeBody, setNoticeBody] = useState('');

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const studyPdfInputRef = useRef<HTMLInputElement | null>(null);
  const adminPdfInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [userPhotoUrl]);

  const firstName = useMemo(() => {
    if (!userName) return 'Student';
    return userName.split(' ')[0] || 'Student';
  }, [userName]);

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

  const filteredConversations = useMemo(
    () =>
      conversations.filter((c) =>
        conversationMatchesSearch(c, historySearch, messagesByConv?.[c.id])
      ),
    [conversations, historySearch, messagesByConv]
  );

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

  const handleSaveFaq = async (e: React.FormEvent) => {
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
        msg: err instanceof Error ? err.message : 'Failed to save FAQ.',
      });
    } finally {
      setAdminBusy(false);
    }
  };

  const handleSaveNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeTitle.trim() || !noticeBody.trim() || !noticeSource.trim()) {
      setAdminStatus({ type: 'err', msg: 'Please fill title, notice body, and source reference.' });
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
      setNoticeBody('');
      setNoticeDate('');
      setNoticeSource('');
      setAdminStatus({ type: 'ok', msg: 'Notice published and indexed for AI queries.' });
    } catch (err) {
      setAdminStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to publish notice.',
      });
    } finally {
      setAdminBusy(false);
    }
  };

  const handleUploadPdfSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile || !pdfTitle.trim()) {
      setAdminStatus({ type: 'err', msg: 'Please select a PDF file and enter a document title.' });
      return;
    }
    if (pdfFile.size > 15 * 1024 * 1024) {
      setAdminStatus({ type: 'err', msg: 'PDF file must be 15 MB or smaller.' });
      return;
    }
    setAdminBusy(true);
    setAdminStatus(null);
    try {
      await onAdminUploadPdf({
        file: pdfFile,
        title: pdfTitle,
        category: pdfCategory,
        docType: pdfDocType,
      });
      setPdfFile(null);
      setPdfTitle('');
      if (adminPdfInputRef.current) adminPdfInputRef.current.value = '';
      setAdminStatus({ type: 'ok', msg: 'PDF parsed, chunked, and added to AI knowledge base.' });
    } catch (err) {
      setAdminStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to upload and parse PDF.',
      });
    } finally {
      setAdminBusy(false);
    }
  };

  const handleUploadStudySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studyFile || !studyTitle.trim()) {
      setStudyStatus({ type: 'err', msg: 'Select a PDF and enter a title.' });
      return;
    }
    if (studyFile.size > 15 * 1024 * 1024) {
      setStudyStatus({ type: 'err', msg: 'Study PDF must be 15 MB or smaller.' });
      return;
    }
    setStudyBusy(true);
    setStudyStatus(null);
    try {
      await onUploadStudyMaterial({
        file: studyFile,
        title: studyTitle,
        subject: studySubject,
        docType: studyDocType,
      });
      setStudyFile(null);
      setStudyTitle('');
      if (studyPdfInputRef.current) studyPdfInputRef.current.value = '';
      setStudyStatus({ type: 'ok', msg: 'Study PDF indexed! Ask any question from it in chat.' });
    } catch (err) {
      setStudyStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to parse study PDF.',
      });
    } finally {
      setStudyBusy(false);
    }
  };

  return (
    <section
      aria-label="Student Dashboard and Knowledge Hub"
      className="relative w-full min-h-[540px] lg:h-[min(780px,calc(100dvh-2.5rem))] rounded-[24px] lg:rounded-[36px] bg-white arobix-panel-shadow overflow-hidden flex flex-col select-none"
    >
      <div className="hidden lg:block">
        <ArobixStatusBar />
      </div>

      {/* Top Header: Arobix Logo + Avatar + Menu */}
      <header className="flex items-center justify-between px-5 pt-2 pb-1.5">
        <button
          type="button"
          onClick={() => {
            setSelectedCategory(null);
            onTabChange('home');
          }}
          aria-label="Arobix Home"
          className="w-[40px] h-[40px] rounded-full bg-[#FAF8EE] flex items-center justify-center hover:bg-[#F3EFE0] transition-colors cursor-pointer"
        >
          <ArobixLogo size={20} />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onTabChange('history')}
            title="Chat History"
            className="w-[40px] h-[40px] rounded-full overflow-hidden bg-[#E2E8F0] shadow-xs cursor-pointer"
          >
            {!avatarFailed ? (
              <img
                src={
                  userPhotoUrl ||
                  '/src/assets/images/arobix_user_avatar_1795844325963.jpg'
                }
                alt={userName || 'Student profile'}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[13px] font-bold text-[#141414]">
                {firstName.slice(0, 1).toUpperCase()}
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Toggle dashboard menu"
            aria-expanded={menuOpen}
            className="w-[40px] h-[40px] rounded-full bg-[#FAF8EE] flex items-center justify-center text-[#141414] hover:bg-[#F3EFE0] transition-colors cursor-pointer"
          >
            <svg width="15" height="12" viewBox="0 0 15 12" fill="none">
              <path d="M1.5 1.5H13.5" stroke="#18181B" strokeWidth="1.4" strokeLinecap="round" />
              <path d="M1.5 6H13.5" stroke="#18181B" strokeWidth="1.4" strokeLinecap="round" />
              <path d="M1.5 10.5H13.5" stroke="#18181B" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </header>

      {menuOpen && (
        <>
          <div
            className="fixed inset-0 z-20"
            aria-hidden="true"
            onClick={() => setMenuOpen(false)}
          />
          <div className="absolute top-[60px] lg:top-[88px] right-4 z-30 w-52 rounded-2xl bg-white p-2 shadow-xl border border-black/5">
          <button
            type="button"
            onClick={() => {
              setSelectedCategory(null);
              onTabChange('home');
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 text-[12px] font-medium text-[#141414] rounded-xl hover:bg-[#FAF8EE] text-left cursor-pointer"
          >
            Query Categories
          </button>
          <button
            type="button"
            onClick={() => {
              onTabChange('kb');
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 text-[12px] font-medium text-[#141414] rounded-xl hover:bg-[#FAF8EE] text-left cursor-pointer"
          >
            FAQs, Notices &amp; Syllabus PDFs
          </button>
          <button
            type="button"
            onClick={() => {
              onTabChange('history');
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 text-[12px] font-medium text-[#141414] rounded-xl hover:bg-[#FAF8EE] text-left cursor-pointer"
          >
            Saved Chat History
          </button>
          <button
            type="button"
            onClick={() => {
              onTabChange('notes');
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 text-[12px] font-medium text-[#141414] rounded-xl hover:bg-[#FAF8EE] text-left cursor-pointer"
          >
            Saved Study Notes ({studyNotes.length})
          </button>
          <button
            type="button"
            onClick={() => {
              onTabChange('admin');
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 text-[12px] font-medium text-[#141414] rounded-xl hover:bg-[#FAF8EE] text-left cursor-pointer"
          >
            {isAdmin ? 'Admin Knowledge Panel' : 'Admin & Analytics'}
          </button>
          </div>
        </>
      )}

      {/* Greeting */}
      <div className="px-5 pt-2">
        <h2 className="text-[24px] font-bold tracking-[-0.025em] text-[#141414] leading-tight truncate">
          Hi, {firstName} !
        </h2>
        <p className="text-[12px] text-[#66666A] mt-0.5">How can I assist you today?</p>
      </div>

      {/* Action Buttons Row */}
      <div className="px-5 pt-3.5 pb-3.5 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onStartNewChat(selectedCategory?.key)}
          className="flex-1 h-[42px] rounded-full bg-[#0B0B0D] text-white text-[12px] font-medium hover:bg-[#1E1E22] active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
        >
          Start New Chat
        </button>

        <input
          ref={imageInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onAttachImage(file);
              e.target.value = '';
            }
          }}
        />
        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          title="Scan notice or timetable image"
          aria-label="Upload notice image"
          className="w-[42px] h-[42px] rounded-[15px] bg-[#F7F3E6] flex items-center justify-center text-[#18181B] hover:bg-[#EFE9D5] transition-colors shrink-0 cursor-pointer"
        >
          <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
            <path
              d="M3.5 7.5C3.5 6.39543 4.39543 5.5 5.5 5.5H7.2L8.3 4H11.7L12.8 5.5H14.5C15.6046 5.5 16.5 6.39543 16.5 7.5V14.5C16.5 15.6046 15.6046 16.5 14.5 16.5H5.5C4.39543 16.5 3.5 15.6046 3.5 14.5V7.5Z"
              stroke="#18181B"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <circle cx="10" cy="10.8" r="2.5" stroke="#18181B" strokeWidth="1.4" />
          </svg>
        </button>

        <button
          type="button"
          onClick={() => onTabChange('kb')}
          title="Search Knowledge Base & FAQs"
          aria-label="Browse knowledge base"
          className="w-[42px] h-[42px] rounded-[15px] bg-[#F0F4E8] flex items-center justify-center text-[#18181B] hover:bg-[#E4EBD6] transition-colors shrink-0 cursor-pointer"
        >
          <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
            <path
              d="M12.8 6.4L7.4 11.8C6.62 12.58 6.62 13.84 7.4 14.62C8.18 15.4 9.44 15.4 10.22 14.62L15.6 9.24C16.97 7.87 16.97 5.65 15.6 4.28C14.23 2.91 12.01 2.91 10.64 4.28L5.26 9.66C3.31 11.61 3.31 14.77 5.26 16.72"
              stroke="#18181B"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
        </button>

        <button
          type="button"
          onClick={onFocusVoiceInput}
          title="Ask with Voice Assistant"
          aria-label="Activate voice assistant"
          className="w-[42px] h-[42px] rounded-[15px] bg-[#FAF1E0] flex items-center justify-center text-[#18181B] hover:bg-[#F3E5CA] transition-colors shrink-0 cursor-pointer"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
            <rect x="9" y="3.5" width="6" height="10.5" rx="3" stroke="#18181B" strokeWidth="1.7" />
            <path
              d="M6.2 10.5C6.2 13.7033 8.79675 16.3 12 16.3C15.2033 16.3 17.8 13.7033 17.8 10.5"
              stroke="#18181B"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            <path d="M12 16.5V20" stroke="#18181B" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {/* Main Content Switcher */}
      <div className="flex-1 px-5 pb-24 overflow-y-auto no-scrollbar">
        {/* TAB 1: HOME — 6 College Query Categories OR Selected Category Subtopics */}
        {activeTab === 'home' && !selectedCategory && (
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
            {COLLEGE_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                style={{ backgroundColor: cat.bgColor }}
                className="rounded-[22px] p-3.5 text-left flex flex-col justify-between min-h-[132px] sm:min-h-[142px] hover:brightness-[0.98] active:scale-[0.98] transition-all cursor-pointer"
              >
                <div className="w-[34px] h-[34px] rounded-[11px] bg-white/45 flex items-center justify-center">
                  {renderCategoryIcon(cat.key)}
                </div>

                <div className="mt-2.5">
                  <h3 className="text-[13px] font-semibold text-[#141414] leading-tight">
                    {cat.title}
                  </h3>
                  <p className="text-[11px] leading-[1.35] text-[#45454A] mt-1">
                    {cat.description}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}

        {activeTab === 'home' && selectedCategory && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                className="text-[12px] font-semibold text-[#141414] hover:underline cursor-pointer"
              >
                ← All Categories
              </button>
              <button
                type="button"
                onClick={() => onStartNewChat(selectedCategory.key)}
                className="px-3 py-1 rounded-full bg-[#0B0B0D] text-white text-[11px] font-medium cursor-pointer"
              >
                Ask {selectedCategory.key} AI
              </button>
            </div>

            <div
              style={{ backgroundColor: selectedCategory.bgColor }}
              className="rounded-[22px] p-4"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-[34px] h-[34px] rounded-[11px] bg-white/45 flex items-center justify-center">
                  {renderCategoryIcon(selectedCategory.key)}
                </div>
                <div>
                  <h3 className="text-[14px] font-bold text-[#141414]">
                    {selectedCategory.title}
                  </h3>
                  <p className="text-[11px] text-[#3E3E42]">
                    {selectedCategory.subtopics.join(' · ')}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11.5px] font-semibold text-[#555558]">Suggested Questions</p>
              {selectedCategory.sampleQuestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onAskQuestion(q, selectedCategory.key)}
                  className="w-full rounded-2xl bg-[#FAF8EE] hover:bg-[#F3EFE0] px-3.5 py-2.5 text-left text-[12px] text-[#141414] leading-snug transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            {faqs.filter((f) => f.category === selectedCategory.key).length > 0 && (
              <div className="space-y-2 pt-1">
                <p className="text-[11.5px] font-semibold text-[#555558]">Verified FAQs</p>
                {faqs
                  .filter((f) => f.category === selectedCategory.key)
                  .map((faq) => (
                    <button
                      key={faq.id}
                      type="button"
                      onClick={() => onAskQuestion(faq.question, selectedCategory.key)}
                      className="w-full rounded-2xl bg-[#EFF3E4] hover:bg-[#E4ECD2] px-3.5 py-2.5 text-left transition-colors cursor-pointer"
                    >
                      <p className="text-[12px] font-medium text-[#141414]">{faq.question}</p>
                      <p className="text-[10px] text-[#555558] mt-1">{faq.sourceTitle}</p>
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: KNOWLEDGE BASE — Searchable FAQs, Notices, Circulars & PDFs */}
        {activeTab === 'kb' && (
          <div className="space-y-3">
            <input
              type="search"
              value={kbQuery}
              onChange={(e) => setKbQuery(e.target.value)}
              placeholder="Search FAQs, exam circulars, syllabus PDFs..."
              className="w-full h-[38px] rounded-full bg-[#FAF8EE] px-4 text-[12px] text-[#141414] placeholder:text-[#78787D] focus:outline-none select-text"
            />

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'study', label: `My Study (${filteredStudyMaterials.length})` },
                  { id: 'faqs', label: `FAQs (${filteredFaqs.length})` },
                  { id: 'notices', label: `Notices (${filteredNotices.length})` },
                  { id: 'docs', label: `College PDFs (${filteredDocs.length})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setKbFilter(t.id)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                    kbFilter === t.id
                      ? 'bg-[#0B0B0D] text-white'
                      : 'bg-[#FAF8EE] text-[#45454A] hover:bg-[#F3EFE0]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {(kbFilter === 'all' || kbFilter === 'study') && (
              <div className="space-y-2">
                <form
                  onSubmit={handleUploadStudySubmit}
                  className="rounded-2xl bg-[#FAF8EE] p-3 space-y-2 border border-black/[0.04]"
                >
                  <p className="text-[12px] font-semibold text-[#141414]">
                    Upload Syllabus, Notes, or Question Paper PDF
                  </p>
                  <input
                    type="text"
                    value={studyTitle}
                    onChange={(e) => setStudyTitle(e.target.value)}
                    placeholder="Document title (e.g. Web Tech Unit 3 Notes)"
                    className="w-full h-[34px] rounded-xl bg-white px-3 text-[11.5px] focus:outline-none select-text"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={studySubject}
                      onChange={(e) => setStudySubject(e.target.value)}
                      className="h-[34px] rounded-xl bg-white px-2.5 text-[11.5px] focus:outline-none"
                    >
                      {ACADEMIC_SUBJECTS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <select
                      value={studyDocType}
                      onChange={(e) => setStudyDocType(e.target.value)}
                      className="h-[34px] rounded-xl bg-white px-2.5 text-[11.5px] focus:outline-none"
                    >
                      <option value="Syllabus">Syllabus</option>
                      <option value="Study Notes">Study Notes</option>
                      <option value="Question Paper">Question Paper</option>
                    </select>
                  </div>
                  <input
                    ref={studyPdfInputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      if (file && file.size > 15 * 1024 * 1024) {
                        setStudyStatus({ type: 'err', msg: 'PDF must be 15 MB or smaller.' });
                        e.target.value = '';
                        setStudyFile(null);
                        return;
                      }
                      setStudyStatus(null);
                      setStudyFile(file);
                      if (file && !studyTitle) setStudyTitle(file.name.replace(/\.pdf$/i, ''));
                    }}
                    className="w-full text-[11px] text-[#45454A]"
                  />
                  <button
                    type="submit"
                    disabled={studyBusy}
                    className="w-full h-[36px] rounded-full bg-[#0B0B0D] text-white text-[11.5px] font-medium disabled:opacity-50 cursor-pointer"
                  >
                    {studyBusy ? 'Parsing & Indexing...' : 'Add Study PDF to AI'}
                  </button>
                  {studyStatus && (
                    <p
                      className={`text-[11px] font-medium ${
                        studyStatus.type === 'ok' ? 'text-[#283B14]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {studyStatus.msg}
                    </p>
                  )}
                </form>

                {filteredStudyMaterials.map((mat) => (
                  <div key={mat.id} className="rounded-2xl bg-[#EFF3E4] p-3 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[10px] font-medium text-[#4B5542]">
                          {mat.docType} {mat.subject ? `· ${mat.subject}` : ''} · {mat.chunkCount} chunks
                        </p>
                        <h4 className="text-[12.5px] font-semibold text-[#141414] truncate">
                          {mat.title}
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteStudyMaterial(mat.id)}
                        className="text-[10.5px] font-medium text-[#B91C1C] shrink-0 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                    <p className="text-[11px] text-[#3E3E42]">{mat.summary}</p>
                    <button
                      type="button"
                      onClick={() =>
                        onAskQuestion(
                          `Summarize key exam topics from "${mat.title}" in my uploaded study materials.`
                        )
                      }
                      className="mt-1 px-2.5 py-1 rounded-full bg-[#0B0B0D] text-white text-[10.5px] font-medium cursor-pointer"
                    >
                      Ask from Study PDF
                    </button>
                  </div>
                ))}
              </div>
            )}

            {(kbFilter === 'all' || kbFilter === 'notices') && filteredNotices.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-[#555558]">
                  Official Notices &amp; Circulars
                </p>
                {filteredNotices.map((n) => (
                  <div key={n.id} className="rounded-2xl bg-[#FDE473]/45 p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[10px] text-[#555558]">
                      <span>{n.noticeType} · {n.category}</span>
                      {n.effectiveDate && <span className="tabular-nums">{n.effectiveDate}</span>}
                    </div>
                    <h4 className="text-[12.5px] font-semibold text-[#141414]">{n.title}</h4>
                    <p className="text-[11px] text-[#3E3E42] leading-relaxed">{n.body}</p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[10px] text-[#555558]">{n.sourceRef}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onAskQuestion(`Explain details from ${n.title} (${n.sourceRef})`, n.category)
                        }
                        className="px-2.5 py-1 rounded-full bg-[#0B0B0D] text-white text-[10.5px] font-medium cursor-pointer"
                      >
                        Ask AI
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {(kbFilter === 'all' || kbFilter === 'faqs') && filteredFaqs.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-[#555558]">Verified College FAQs</p>
                {filteredFaqs.map((f) => (
                  <div key={f.id} className="rounded-2xl bg-[#EFF3E4] p-3 space-y-1">
                    <span className="text-[10px] font-medium text-[#555558]">
                      {f.category} · {f.sourceTitle}
                    </span>
                    <h4 className="text-[12px] font-semibold text-[#141414]">{f.question}</h4>
                    <p className="text-[11px] text-[#3E3E42] leading-relaxed">{f.answer}</p>
                    <button
                      type="button"
                      onClick={() => onAskQuestion(f.question, f.category)}
                      className="mt-1 text-[11px] font-semibold text-[#141414] hover:underline cursor-pointer"
                    >
                      Ask follow-up in chat →
                    </button>
                  </div>
                ))}
              </div>
            )}

            {(kbFilter === 'all' || kbFilter === 'docs') && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-[#555558]">
                  Uploaded PDF Documents
                </p>
                {filteredDocs.length === 0 ? (
                  <p className="text-[11.5px] text-[#66666A] bg-[#FAF8EE] rounded-2xl p-3">
                    No uploaded PDFs match this search yet. Admins can upload PDFs from the Admin tab.
                  </p>
                ) : (
                  filteredDocs.map((d) => (
                    <div key={d.id} className="rounded-2xl bg-[#FAF8EE] p-3 space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-[#555558]">
                        <span>{d.docType} · {d.category}</span>
                        <span className="tabular-nums">{d.chunkCount} chunks</span>
                      </div>
                      <h4 className="text-[12.5px] font-semibold text-[#141414]">{d.title}</h4>
                      <p className="text-[11px] text-[#3E3E42]">{d.summary}</p>
                      <button
                        type="button"
                        onClick={() =>
                          onAskQuestion(`Summarize the key policies in "${d.title}"`, d.category)
                        }
                        className="mt-1 px-2.5 py-1 rounded-full bg-[#0B0B0D] text-white text-[10.5px] font-medium cursor-pointer"
                      >
                        Query PDF
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: CHAT HISTORY — Save, Open, Rename, Delete Conversations */}
        {activeTab === 'history' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14px] font-bold text-[#141414]">
                Recent Conversations ({conversations.length})
              </h3>
              <div className="flex items-center gap-1.5">
                {conversations.length > 0 && onClearAllHistory && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="px-2.5 py-1 rounded-full bg-[#FAF8EE] hover:bg-red-50 text-[#B91C1C] text-[11px] font-medium cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onStartNewChat()}
                  className="px-3 py-1 rounded-full bg-[#0B0B0D] text-white text-[11px] font-medium cursor-pointer"
                >
                  + New Chat
                </button>
              </div>
            </div>

            {confirmClearAll && onClearAllHistory && (
              <div className="rounded-2xl bg-red-50 border border-red-200 p-3 space-y-2">
                <p className="text-[11.5px] font-semibold text-[#B91C1C]">
                  Clear all {conversations.length} saved conversations? This cannot be undone.
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="px-3 py-1 rounded-full bg-white text-[11px] font-medium text-[#555558] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onClearAllHistory();
                      setConfirmClearAll(false);
                      setConfirmDeleteId(null);
                    }}
                    className="px-3 py-1 rounded-full bg-[#B91C1C] text-white text-[11px] font-medium cursor-pointer"
                  >
                    Confirm Clear All
                  </button>
                </div>
              </div>
            )}

            <input
              type="search"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search titles & message content..."
              className="w-full h-[36px] rounded-full bg-[#FAF8EE] px-4 text-[12px] text-[#141414] placeholder:text-[#78787D] focus:outline-none select-text"
            />

            {filteredConversations.length === 0 ? (
              <div className="rounded-2xl bg-[#FAF8EE] p-4 text-center">
                <p className="text-[12px] text-[#555558]">
                  {historySearch.trim()
                    ? 'No conversations match your search.'
                    : 'No conversations yet. Click "+ New Chat" to ask your first question.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredConversations.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  return (
                    <div
                      key={conv.id}
                      className={`rounded-2xl p-3 transition-colors ${
                        isActive ? 'bg-[#EFF3E4]' : 'bg-[#FAF8EE] hover:bg-[#F3EFE0]'
                      }`}
                    >
                      {editingConvId === conv.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (editingTitle.trim()) {
                              onRenameConversation(conv.id, editingTitle.trim());
                            }
                            setEditingConvId(null);
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            className="flex-1 bg-white rounded-xl px-2.5 py-1 text-[12px] focus:outline-none"
                            autoFocus
                          />
                          <button
                            type="submit"
                            className="px-2.5 py-1 rounded-xl bg-[#0B0B0D] text-white text-[11px] font-medium cursor-pointer"
                          >
                            Save
                          </button>
                        </form>
                      ) : confirmDeleteId === conv.id ? (
                        <div className="space-y-2">
                          <p className="text-[11.5px] font-semibold text-[#B91C1C]">
                            Delete &ldquo;{conv.title.slice(0, 40)}&rdquo;?
                          </p>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-3 py-1 rounded-full bg-white text-[11px] font-medium text-[#555558] cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteConversation(conv.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-3 py-1 rounded-full bg-[#B91C1C] text-white text-[11px] font-medium cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onSelectConversation(conv.id);
                            }}
                            className="w-full text-left cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="text-[12.5px] font-semibold text-[#141414] truncate">
                                {conv.title}
                              </h4>
                              <span className="text-[10px] text-[#66666A] tabular-nums shrink-0">
                                {conv.messageCount} msgs
                              </span>
                            </div>
                            {conv.lastMessagePreview && (
                              <p className="text-[11px] text-[#555558] truncate mt-0.5">
                                {conv.lastMessagePreview}
                              </p>
                            )}
                          </button>

                          <div className="flex items-center justify-end gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                setEditingConvId(conv.id);
                                setEditingTitle(conv.title);
                              }}
                              className="text-[10.5px] font-medium text-[#555558] hover:text-[#141414] cursor-pointer"
                            >
                              Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(conv.id)}
                              className="text-[10.5px] font-medium text-[#B91C1C] hover:underline cursor-pointer"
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

        {/* TAB 4: SAVED STUDY NOTES — Review, PDF Export & Re-Ask */}
        {activeTab === 'notes' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-bold text-[#141414]">Saved Study Notes</h3>
              <span className="text-[11px] text-[#555558] tabular-nums">
                {studyNotes.length} saved
              </span>
            </div>

            <input
              type="search"
              value={notesSearch}
              onChange={(e) => setNotesSearch(e.target.value)}
              placeholder="Search saved exam answers & notes..."
              className="w-full h-[36px] rounded-full bg-[#FAF8EE] px-4 text-[12px] text-[#141414] placeholder:text-[#78787D] focus:outline-none select-text"
            />

            {filteredNotes.length === 0 ? (
              <div className="rounded-2xl bg-[#FAF8EE] p-4 text-center space-y-1">
                <p className="text-[12px] text-[#555558]">
                  No saved notes yet. Click &ldquo;Save Note&rdquo; on any AI answer in chat to save it here.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredNotes.map((note) => {
                  const isOpen = expandedNoteId === note.id;
                  return (
                    <div key={note.id} className="rounded-2xl bg-[#EFF3E4] p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedNoteId(isOpen ? null : note.id)}
                          className="text-left flex-1 min-w-0 cursor-pointer"
                        >
                          <div className="text-[10px] font-medium text-[#4B5542]">
                            {[note.subject, note.marksFormat].filter(Boolean).join(' · ') || 'Study Note'}
                          </div>
                          <h4 className="text-[12.5px] font-semibold text-[#141414] truncate">
                            {note.title}
                          </h4>
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedNoteId(isOpen ? null : note.id)}
                          className="text-[11px] font-medium text-[#141414] shrink-0 cursor-pointer"
                        >
                          {isOpen ? 'Hide' : 'Read'}
                        </button>
                      </div>

                      {isOpen && (
                        <div className="pt-2 border-t border-black/[0.06] max-h-[260px] overflow-y-auto no-scrollbar">
                          <AcademicAnswerRenderer text={note.answer} />
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2">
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
                            className="px-2.5 py-1 rounded-full bg-white text-[10.5px] font-medium text-[#141414] cursor-pointer"
                          >
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => onAskQuestion(note.question)}
                            className="px-2.5 py-1 rounded-full bg-[#0B0B0D] text-white text-[10.5px] font-medium cursor-pointer"
                          >
                            Re-Ask
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onDeleteStudyNote(note.id)}
                          className="text-[10.5px] font-medium text-[#B91C1C] cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: ADMIN PANEL — Upload PDFs, Manage FAQs/Notices, View Student Queries */}
        {activeTab === 'admin' && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-[#E5E1A7] p-2.5">
                <p className="text-[10px] text-[#3F3D29]">FAQs</p>
                <p className="text-[18px] font-bold text-[#141414] tabular-nums">{faqs.length}</p>
              </div>
              <div className="rounded-2xl bg-[#FDE473] p-2.5">
                <p className="text-[10px] text-[#453A14]">Notices</p>
                <p className="text-[18px] font-bold text-[#141414] tabular-nums">{notices.length}</p>
              </div>
              <div className="rounded-2xl bg-[#BCE47B] p-2.5">
                <p className="text-[10px] text-[#283B14]">PDF Docs</p>
                <p className="text-[18px] font-bold text-[#141414] tabular-nums">{documents.length}</p>
              </div>
            </div>

            {!isAdmin ? (
              <div className="rounded-2xl bg-[#FAF8EE] p-4 space-y-2">
                <h3 className="text-[13.5px] font-bold text-[#141414]">College Knowledge Overview</h3>
                <p className="text-[11.5px] text-[#555558] leading-relaxed">
                  Official college FAQs, notices, and circulars are preloaded in the Knowledge Base. You can upload your own study PDFs and syllabus notes directly in the Knowledge Base tab.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(
                    [
                      { id: 'pdfs', label: 'Upload PDF' },
                      { id: 'faqs', label: 'FAQs' },
                      { id: 'notices', label: 'Notices' },
                      { id: 'queries', label: `Queries (${studentQueries.length})` },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        setAdminSubTab(st.id);
                        setAdminStatus(null);
                      }}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                        adminSubTab === st.id
                          ? 'bg-[#0B0B0D] text-white'
                          : 'bg-[#FAF8EE] text-[#45454A]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                {adminStatus && (
                  <div
                    className={`rounded-2xl px-3 py-2 text-[11px] font-medium ${
                      adminStatus.type === 'ok'
                        ? 'bg-[#EFF3E4] text-[#283B14]'
                        : 'bg-red-50 text-[#B91C1C]'
                    }`}
                  >
                    {adminStatus.msg}
                  </div>
                )}

                {adminSubTab === 'pdfs' && (
                  <div className="space-y-3">
                    <form
                      onSubmit={handleUploadPdfSubmit}
                      className="rounded-2xl bg-[#FAF8EE] p-3 space-y-2"
                    >
                      <p className="text-[12px] font-semibold text-[#141414]">
                        Upload Searchable College PDF
                      </p>
                      <input
                        type="text"
                        value={pdfTitle}
                        onChange={(e) => setPdfTitle(e.target.value)}
                        placeholder="Document title (e.g. Sem 5 Syllabus 2026)"
                        className="w-full h-[34px] rounded-xl bg-white px-3 text-[11.5px] focus:outline-none select-text"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={pdfCategory}
                          onChange={(e) => setPdfCategory(e.target.value as CategoryKey)}
                          className="h-[34px] rounded-xl bg-white px-2.5 text-[11.5px] focus:outline-none"
                        >
                          {CATEGORY_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        <select
                          value={pdfDocType}
                          onChange={(e) => setPdfDocType(e.target.value)}
                          className="h-[34px] rounded-xl bg-white px-2.5 text-[11.5px] focus:outline-none"
                        >
                          <option value="Syllabus">Syllabus</option>
                          <option value="Exam Circular">Exam Circular</option>
                          <option value="Academic Calendar">Academic Calendar</option>
                          <option value="Rules & Regulations">Rules &amp; Regulations</option>
                          <option value="Department Info">Department Info</option>
                        </select>
                      </div>
                      <input
                        ref={adminPdfInputRef}
                        type="file"
                        accept="application/pdf,.pdf"
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          if (file && file.size > 15 * 1024 * 1024) {
                            setAdminStatus({ type: 'err', msg: 'PDF must be 15 MB or smaller.' });
                            e.target.value = '';
                            setPdfFile(null);
                            return;
                          }
                          setAdminStatus(null);
                          setPdfFile(file);
                          if (file && !pdfTitle) {
                            setPdfTitle(file.name.replace(/\.pdf$/i, ''));
                          }
                        }}
                        className="w-full text-[11px] text-[#45454A]"
                      />
                      <button
                        type="submit"
                        disabled={adminBusy}
                        className="w-full h-[36px] rounded-full bg-[#0B0B0D] text-white text-[11.5px] font-medium disabled:opacity-50 cursor-pointer"
                      >
                        {adminBusy ? 'Parsing & Indexing PDF...' : 'Upload & Index PDF'}
                      </button>
                    </form>

                    <div className="space-y-2">
                      {documents.map((docItem) => (
                        <div
                          key={docItem.id}
                          className="rounded-2xl bg-[#EFF3E4] p-3 flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-[12px] font-semibold text-[#141414] truncate">
                              {docItem.title}
                            </p>
                            <p className="text-[10.5px] text-[#555558]">
                              {docItem.docType} · {docItem.category} · {docItem.chunkCount} chunks
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onAdminDeleteDoc(docItem.id)}
                            className="text-[10.5px] font-medium text-[#B91C1C] shrink-0 cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {adminSubTab === 'faqs' && (
                  <div className="space-y-3">
                    <form
                      onSubmit={handleSaveFaq}
                      className="rounded-2xl bg-[#FAF8EE] p-3 space-y-2"
                    >
                      <p className="text-[12px] font-semibold text-[#141414]">
                        {editingFaqId ? 'Edit Verified FAQ' : 'Add Verified FAQ'}
                      </p>
                      <select
                        value={faqCategory}
                        onChange={(e) => setFaqCategory(e.target.value as CategoryKey)}
                        className="w-full h-[34px] rounded-xl bg-white px-2.5 text-[11.5px] focus:outline-none"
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
                        placeholder="Question"
                        className="w-full h-[34px] rounded-xl bg-white px-3 text-[11.5px] focus:outline-none select-text"
                      />
                      <textarea
                        rows={3}
                        value={faqAnswer}
                        onChange={(e) => setFaqAnswer(e.target.value)}
                        placeholder="Verified answer..."
                        className="w-full rounded-xl bg-white p-2.5 text-[11.5px] focus:outline-none select-text"
                      />
                      <input
                        type="text"
                        value={faqSource}
                        onChange={(e) => setFaqSource(e.target.value)}
                        placeholder="Source reference (e.g. Student Handbook Sec 2)"
                        className="w-full h-[34px] rounded-xl bg-white px-3 text-[11.5px] focus:outline-none select-text"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={adminBusy}
                          className="flex-1 h-[34px] rounded-full bg-[#0B0B0D] text-white text-[11.5px] font-medium disabled:opacity-50 cursor-pointer"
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
                            className="px-3 h-[34px] rounded-full bg-white text-[11px] font-medium cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </form>

                    <div className="space-y-2">
                      {faqs.map((f) => (
                        <div key={f.id} className="rounded-2xl bg-[#FAF8EE] p-3 space-y-1">
                          <p className="text-[12px] font-semibold text-[#141414]">{f.question}</p>
                          <p className="text-[10.5px] text-[#555558]">{f.category} · {f.sourceTitle}</p>
                          <div className="flex items-center gap-3 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingFaqId(f.id);
                                setFaqCategory(f.category);
                                setFaqQuestion(f.question);
                                setFaqAnswer(f.answer);
                                setFaqSource(f.sourceTitle);
                              }}
                              className="text-[10.5px] font-medium text-[#141414] cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => onAdminDeleteFaq(f.id)}
                              className="text-[10.5px] font-medium text-[#B91C1C] cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {adminSubTab === 'notices' && (
                  <div className="space-y-3">
                    <form
                      onSubmit={handleSaveNotice}
                      className="rounded-2xl bg-[#FAF8EE] p-3 space-y-2"
                    >
                      <p className="text-[12px] font-semibold text-[#141414]">
                        Publish Notice / Circular / Calendar
                      </p>
                      <input
                        type="text"
                        value={noticeTitle}
                        onChange={(e) => setNoticeTitle(e.target.value)}
                        placeholder="Notice title"
                        className="w-full h-[34px] rounded-xl bg-white px-3 text-[11.5px] focus:outline-none select-text"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={noticeCategory}
                          onChange={(e) => setNoticeCategory(e.target.value as CategoryKey)}
                          className="h-[34px] rounded-xl bg-white px-2.5 text-[11.5px] focus:outline-none"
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
                          className="h-[34px] rounded-xl bg-white px-2.5 text-[11.5px] focus:outline-none"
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
                          className="h-[34px] rounded-xl bg-white px-2.5 text-[11.5px] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={noticeSource}
                          onChange={(e) => setNoticeSource(e.target.value)}
                          placeholder="Circular #Ref"
                          className="h-[34px] rounded-xl bg-white px-2.5 text-[11.5px] focus:outline-none select-text"
                        />
                      </div>
                      <textarea
                        rows={3}
                        value={noticeBody}
                        onChange={(e) => setNoticeBody(e.target.value)}
                        placeholder="Official notice details..."
                        className="w-full rounded-xl bg-white p-2.5 text-[11.5px] focus:outline-none select-text"
                      />
                      <button
                        type="submit"
                        disabled={adminBusy}
                        className="w-full h-[34px] rounded-full bg-[#0B0B0D] text-white text-[11.5px] font-medium disabled:opacity-50 cursor-pointer"
                      >
                        {adminBusy ? 'Publishing...' : 'Publish Notice'}
                      </button>
                    </form>

                    <div className="space-y-2">
                      {notices.map((n) => (
                        <div key={n.id} className="rounded-2xl bg-[#FDE473]/45 p-3 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[12px] font-semibold text-[#141414]">{n.title}</p>
                            <button
                              type="button"
                              onClick={() => onAdminDeleteNotice(n.id)}
                              className="text-[10.5px] font-medium text-[#B91C1C] shrink-0 cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                          <p className="text-[10.5px] text-[#555558]">
                            {n.noticeType} · {n.sourceRef}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {adminSubTab === 'queries' && (
                  <div className="space-y-2">
                    {studentQueries.length === 0 ? (
                      <p className="text-[11.5px] text-[#66666A] bg-[#FAF8EE] rounded-2xl p-3">
                        No student queries logged yet.
                      </p>
                    ) : (
                      studentQueries.map((sq) => (
                        <div key={sq.id} className="rounded-2xl bg-[#FAF8EE] p-3 space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-[#555558]">
                            <span>{sq.category} · {sq.userEmail || 'Student'}</span>
                            <span>{sq.grounded ? `${sq.sourceCount} sources` : 'Unmatched'}</span>
                          </div>
                          <p className="text-[12px] font-medium text-[#141414]">{sq.question}</p>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Subtle Bottom Fade behind Floating Dock */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-white via-white/90 to-transparent"
        aria-hidden="true"
      />

      {/* Floating Frosted Bottom Pill Dock */}
      <div className="absolute inset-x-0 bottom-4 flex flex-col items-center gap-2 z-20">
        <nav
          aria-label="Hub navigation dock"
          className="rounded-full bg-white/95 backdrop-blur-md p-1.5 shadow-[0_12px_30px_rgba(0,0,0,0.12)] border border-black/[0.04] flex items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => {
              setSelectedCategory(null);
              onTabChange('home');
            }}
            title="Categories Dashboard"
            aria-label="Categories Dashboard"
            className={`w-[42px] h-[42px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              activeTab === 'home'
                ? 'bg-[#0B0B0D] text-white'
                : 'bg-[#FAFAFA] text-[#18181B] hover:bg-[#F2F2F2]'
            }`}
          >
            <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
              <path
                d="M3.5 9L10 3.8L16.5 9V16C16.5 16.5523 16.0523 17 15.5 17H12V12.5C12 11.9477 11.5523 11.5 11 11.5H9C8.44772 11.5 8 11.9477 8 12.5V17H4.5C3.94772 17 3.5 16.5523 3.5 16V9Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('kb')}
            title="Knowledge Base & FAQs"
            aria-label="Knowledge Base & FAQs"
            className={`w-[42px] h-[42px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              activeTab === 'kb'
                ? 'bg-[#0B0B0D] text-white'
                : 'bg-[#FAFAFA] text-[#18181B] hover:bg-[#F2F2F2]'
            }`}
          >
            <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
              <path
                d="M11 3C11 3 15.2 6.8 15.2 11C15.2 13.8719 12.8719 16.2 10 16.2C7.12812 16.2 4.8 13.8719 4.8 11C4.8 8.9 6.1 7.2 7.3 6.2C7.3 7.8 8.3 8.9 9.3 9.2C8.9 7.1 9.7 4.7 11 3Z"
                stroke="currentColor"
                strokeWidth="1.45"
                strokeLinejoin="round"
              />
              <path
                d="M10 10.5C10 10.5 11.8 11.8 11.8 13.2C11.8 14.1941 10.9941 15 10 15C9.00589 15 8.2 14.1941 8.2 13.2C8.2 12.3 8.9 11.5 9.4 11.1"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinecap="round"
              />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('history')}
            title="Chat History"
            aria-label="Chat History"
            className={`w-[42px] h-[42px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              activeTab === 'history'
                ? 'bg-[#0B0B0D] text-white'
                : 'bg-[#FAFAFA] text-[#18181B] hover:bg-[#F2F2F2]'
            }`}
          >
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
              <path
                d="M4.5 4.2H15.5C16.3284 4.2 17 4.87157 17 5.7V13.3C17 14.1284 16.3284 14.8 15.5 14.8H8.4L5.2 17.2V14.8H4.5C3.67157 14.8 3 14.1284 3 13.3V5.7C3 4.87157 3.67157 4.2 4.5 4.2Z"
                stroke="currentColor"
                strokeWidth="1.35"
                strokeLinejoin="round"
              />
              <text
                x="10"
                y="11.3"
                textAnchor="middle"
                fill="currentColor"
                fontSize="6.2"
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                AI
              </text>
            </svg>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('notes')}
            title="Saved Study Notes"
            aria-label="Saved Study Notes"
            className={`w-[40px] h-[40px] sm:w-[42px] sm:h-[42px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              activeTab === 'notes'
                ? 'bg-[#0B0B0D] text-white'
                : 'bg-[#FAFAFA] text-[#18181B] hover:bg-[#F2F2F2]'
            }`}
          >
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none">
              <path
                d="M5.5 3.5H14.5C15.0523 3.5 15.5 3.94772 15.5 4.5V16.8L10 13.5L4.5 16.8V4.5C4.5 3.94772 4.94772 3.5 5.5 3.5Z"
                stroke="currentColor"
                strokeWidth="1.45"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('admin')}
            title="Admin & Knowledge Management"
            aria-label="Admin & Knowledge Management"
            className={`w-[40px] h-[40px] sm:w-[42px] sm:h-[42px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              activeTab === 'admin'
                ? 'bg-[#0B0B0D] text-white'
                : 'bg-[#FAFAFA] text-[#18181B] hover:bg-[#F2F2F2]'
            }`}
          >
            <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
              <path d="M3.5 3.5V16.5H16.5" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
              <path
                d="M6 12.5L9 9.5L11.8 11.5L15.5 6.8"
                stroke="currentColor"
                strokeWidth="1.45"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </nav>

        <div className="w-[106px] h-[3.5px] rounded-full bg-[#141414]/85" aria-hidden="true" />
      </div>
    </section>
  );
};
