import React, { useEffect, useRef, useState } from 'react';
import { ArobixStatusBar } from './ArobixStatusBar';
import { ArobixLogo } from './ArobixIcons';
import { MessageRecord } from '../lib/collegeDb';
import { AcademicAnswerRenderer } from './AcademicAnswerRenderer';
import { downloadAnswerAsPdf } from '../lib/pdfExport';
import {
  ACADEMIC_SUBJECTS,
  AcademicContext,
  ChatMode,
  COURSE_OPTIONS,
  EXAM_SAMPLE_PROMPTS,
  MARKS_FORMAT_OPTIONS,
  MarksFormat,
  parseSourceCitation,
  SearchSourceMode,
  SEMESTER_OPTIONS,
  UNIT_OPTIONS,
} from '../lib/seedData';
import {
  getSpeechRecognitionCtor,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  mapSpeechError,
  pauseSpeech,
  resumeSpeech,
  speakAnswer,
  SpeechRecognitionInstance,
  stopSpeech,
  VOICE_LANGUAGES,
  VoiceLanguage,
} from '../lib/speech';

interface ArobixChatPanelProps {
  conversationTitle: string;
  activeCategory?: string;
  messages: MessageRecord[];
  isGenerating: boolean;
  errorMessage: string | null;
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
  attachedImage?: { base64: string; mimeType: string; name: string } | null;
  onClearAttachedImage?: () => void;
  onSendMessage: (text: string) => void;
  onTransformAnswer: (
    msg: MessageRecord,
    action: 'regenerate' | 'shorter' | 'simple'
  ) => void;
  onSaveToNotes: (msg: MessageRecord, questionText: string) => Promise<void>;
  onUploadStudyPdf?: (input: {
    file: File;
    title: string;
    subject: string;
    docType: string;
  }) => Promise<void>;
  onRetryLast?: () => void;
  onNewChat: () => void;
  onRenameChat: (newTitle: string) => void;
  onDeleteChat: () => void;
  onOpenHistory: () => void;
}

export const ArobixChatPanel: React.FC<ArobixChatPanelProps> = ({
  conversationTitle,
  activeCategory,
  messages,
  isGenerating,
  errorMessage,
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
  onClearAttachedImage,
  onSendMessage,
  onTransformAnswer,
  onSaveToNotes,
  onUploadStudyPdf,
  onRetryLast,
  onNewChat,
  onRenameChat,
  onDeleteChat,
  onOpenHistory,
}) => {
  const [draft, setDraft] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(conversationTitle);
  const [contextOpen, setContextOpen] = useState(false);
  const [mobileOptionsOpen, setMobileOptionsOpen] = useState(false);
  const [customSubject, setCustomSubject] = useState('');

  // Quick study PDF upload inside chat context drawer
  const [pdfUploading, setPdfUploading] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const studyPdfRef = useRef<HTMLInputElement | null>(null);

  // Per-message UI feedback
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  // Real Web Speech API input state
  const [isListening, setIsListening] = useState(false);
  const [recognizedText, setRecognizedText] = useState('');
  const [speechError, setSpeechError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // Real SpeechSynthesis TTS state
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [isSpeechPaused, setIsSpeechPaused] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setRenameValue(conversationTitle);
  }, [conversationTitle]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, isGenerating]);

  // Auto-speak latest AI message if voiceOutputEnabled is on
  const lastSpokenIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!voiceOutputEnabled || messages.length === 0) return;
    const latest = messages[messages.length - 1];
    if (
      latest.sender === 'ai' &&
      latest.id !== 'welcome-ai' &&
      latest.id !== lastSpokenIdRef.current
    ) {
      lastSpokenIdRef.current = latest.id;
      handleSpeak(latest.id, latest.text);
    }
  }, [messages, voiceOutputEnabled]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      stopSpeech();
    };
  }, []);

  const handleSpeak = (msgId: string, text: string) => {
    if (!isSpeechSynthesisSupported()) {
      setSpeechError('Text-to-speech is not supported in this browser.');
      return;
    }
    setSpeechError(null);
    setIsSpeechPaused(false);
    const cleanSpeech = text.replace(/[*`#|]/g, ' ').replace(/\s+/g, ' ').trim();
    speakAnswer(cleanSpeech, voiceLang, {
      onStart: () => setSpeakingMsgId(msgId),
      onEnd: () => {
        setSpeakingMsgId(null);
        setIsSpeechPaused(false);
      },
      onError: () => {
        setSpeakingMsgId(null);
        setIsSpeechPaused(false);
      },
    });
  };

  const handlePauseResumeSpeech = () => {
    if (isSpeechPaused) {
      resumeSpeech();
      setIsSpeechPaused(false);
    } else {
      pauseSpeech();
      setIsSpeechPaused(true);
    }
  };

  const handleStopSpeech = () => {
    stopSpeech();
    setSpeakingMsgId(null);
    setIsSpeechPaused(false);
  };

  const startVoiceRecognition = () => {
    setSpeechError(null);
    if (!isSpeechRecognitionSupported()) {
      setSpeechError(
        'Speech recognition is not available in this browser. Try Chrome, Edge, or Safari, or type your question below.'
      );
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.lang = voiceLang;
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i++) {
        combined += event.results[i][0].transcript;
      }
      setRecognizedText(combined.trim());
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      setSpeechError(mapSpeechError(event.error));
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setRecognizedText('');
    setIsListening(true);
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setSpeechError('Could not start microphone recognition. Please try again.');
    }
  };

  const handleSendRecognized = () => {
    const clean = recognizedText.trim();
    if (!clean || isGenerating) return;
    setRecognizedText('');
    onSendMessage(clean);
  };

  const handleCancelRecognized = () => {
    recognitionRef.current?.abort();
    setIsListening(false);
    setRecognizedText('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isGenerating) return;
    setDraft('');
    onSendMessage(trimmed);
  };

  const handleCopy = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(msgId);
      setTimeout(() => setCopiedId((prev) => (prev === msgId ? null : prev)), 2000);
    } catch {
      setSpeechError('Could not copy to clipboard on this browser.');
    }
  };

  const findPrecedingQuestion = (idx: number): string => {
    if (messages[idx]?.questionText) return messages[idx].questionText!;
    for (let i = idx - 1; i >= 0; i--) {
      if (messages[i].sender === 'user') return messages[i].text;
    }
    return conversationTitle || 'Academic Study Question';
  };

  const handleSave = async (msg: MessageRecord, idx: number) => {
    try {
      const q = findPrecedingQuestion(idx);
      await onSaveToNotes(msg, q);
      setSavedId(msg.id);
      setTimeout(() => setSavedId((prev) => (prev === msg.id ? null : prev)), 2200);
    } catch {
      setSpeechError('Could not save this study note right now. Please try again.');
    }
  };

  const handleQuickPdfUpload = async (file: File) => {
    if (!onUploadStudyPdf) return;
    if (file.size > 15 * 1024 * 1024) {
      setPdfNotice('PDF must be 15 MB or smaller.');
      return;
    }
    setPdfUploading(true);
    setPdfNotice(null);
    try {
      await onUploadStudyPdf({
        file,
        title: file.name.replace(/\.pdf$/i, ''),
        subject: academicContext.subject,
        docType: 'Syllabus / Study Notes',
      });
      setPdfNotice(`Indexed "${file.name}" for Q&A.`);
    } catch (err) {
      setPdfNotice(err instanceof Error ? err.message : 'Failed to parse study PDF.');
    } finally {
      setPdfUploading(false);
    }
  };

  const formatMsgTime = (msg: MessageRecord) => {
    if (msg.localTimestamp) return msg.localTimestamp;
    if (msg.createdAt && typeof msg.createdAt.toDate === 'function') {
      return msg.createdAt.toDate().toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      });
    }
    return '';
  };

  const hasAcademicSelection =
    academicContext.course !== 'All Courses' ||
    academicContext.semester !== 'All Semesters' ||
    academicContext.subject !== 'General Academic' ||
    academicContext.unit !== 'All Units';

  return (
    <section
      aria-label="Chatbot Conversation"
      className="relative w-full h-full lg:h-[min(780px,calc(100dvh-2.5rem))] rounded-none lg:rounded-[34px] bg-white lg:arobix-panel-shadow overflow-hidden flex flex-col justify-between"
    >
      {/* Top Status + Header + Exam Controls */}
      <div className="shrink-0">
        <div className="hidden lg:block">
          <ArobixStatusBar />
        </div>

        <header className="flex items-center justify-between gap-1.5 sm:gap-2 px-3 sm:px-5 pt-2 pb-1.5 border-b border-black/[0.05] lg:border-b-0">
          <button
            type="button"
            onClick={onOpenHistory}
            title="View Chat History"
            aria-label="Open chat history"
            className="w-[36px] h-[36px] lg:w-[40px] lg:h-[40px] rounded-full bg-[#FAF8EE] flex items-center justify-center text-[#141414] hover:bg-[#F3EFE0] transition-colors cursor-pointer shrink-0"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M10 3.5L5.5 8L10 12.5"
                stroke="#18181B"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          {/* Mobile Compact Conversation Title + Options Toggle (< lg) */}
          <div className="flex lg:hidden items-center justify-between gap-1.5 flex-1 min-w-0">
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-[#141414] truncate leading-tight">
                {conversationTitle}
              </p>
              <p className="text-[10px] text-[#66666A] truncate leading-tight">
                {chatMode === 'exam' ? 'Exam Prep' : chatMode === 'normal' ? 'College' : 'Auto'}
                {marksFormat !== 'Auto' ? ` · ${marksFormat}` : ''}
                {hasAcademicSelection ? ` · ${academicContext.subject}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMobileOptionsOpen((prev) => !prev)}
              aria-expanded={mobileOptionsOpen}
              className={`h-[30px] px-2.5 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                mobileOptionsOpen || hasAcademicSelection
                  ? 'bg-[#FCE573] text-[#141414]'
                  : 'bg-[#FAF8EE] text-[#141414]'
              }`}
            >
              {mobileOptionsOpen ? 'Hide Options' : 'Options ▾'}
            </button>
          </div>

          {/* Desktop Voice Language & Output (lg+) */}
          <div className="hidden lg:flex items-center gap-1.5 min-w-0">
            <select
              aria-label="Voice recognition language"
              value={voiceLang}
              onChange={(e) => onVoiceLangChange(e.target.value as VoiceLanguage)}
              className="h-[34px] rounded-full bg-[#FAF8EE] px-2.5 text-[11px] font-medium text-[#141414] focus:outline-none cursor-pointer"
            >
              {VOICE_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onToggleVoiceOutput}
              aria-label={voiceOutputEnabled ? 'Disable voice responses' : 'Enable voice responses'}
              className={`h-[34px] px-2.5 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                voiceOutputEnabled
                  ? 'bg-[#0B0B0D] text-white'
                  : 'bg-[#FAF8EE] text-[#555558] hover:bg-[#F3EFE0]'
              }`}
            >
              {voiceOutputEnabled ? 'Voice On' : 'Voice Off'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Conversation menu"
            aria-expanded={menuOpen}
            className="w-[36px] h-[36px] lg:w-[40px] lg:h-[40px] rounded-full bg-[#FAF8EE] flex items-center justify-center text-[#141414] hover:bg-[#F3EFE0] transition-colors cursor-pointer shrink-0"
          >
            <svg width="15" height="12" viewBox="0 0 15 12" fill="none">
              <path d="M1.5 1.5H13.5" stroke="#18181B" strokeWidth="1.4" strokeLinecap="round" />
              <path d="M1.5 6H13.5" stroke="#18181B" strokeWidth="1.4" strokeLinecap="round" />
              <path d="M1.5 10.5H13.5" stroke="#18181B" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        {menuOpen && (
          <>
            <div
              className="fixed inset-0 z-20"
              aria-hidden="true"
              onClick={() => setMenuOpen(false)}
            />
            <div className="absolute top-[50px] lg:top-[86px] right-3 lg:right-4 z-30 w-52 rounded-2xl bg-white p-2 shadow-xl border border-black/5">
              <button
                type="button"
                onClick={() => {
                  onNewChat();
                  setMenuOpen(false);
                }}
                className="w-full px-3 py-2.5 text-[12px] font-medium text-[#141414] rounded-xl hover:bg-[#FAF8EE] text-left cursor-pointer"
              >
                Start New Chat
              </button>
              <button
                type="button"
                onClick={() => {
                  setRenaming(true);
                  setMenuOpen(false);
                }}
                className="w-full px-3 py-2.5 text-[12px] font-medium text-[#141414] rounded-xl hover:bg-[#FAF8EE] text-left cursor-pointer"
              >
                Rename Conversation
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(true);
                  setMenuOpen(false);
                }}
                className="w-full px-3 py-2.5 text-[12px] font-medium text-[#B91C1C] rounded-xl hover:bg-red-50 text-left cursor-pointer"
              >
                Delete Conversation
              </button>
            </div>
          </>
        )}

        {confirmDelete && (
          <div className="mx-3 sm:mx-5 mt-1.5 rounded-2xl bg-red-50 border border-red-200 px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-medium text-[#B91C1C]">
              Delete this conversation?
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2.5 py-1 rounded-full bg-white text-[11px] font-medium text-[#555558] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(false);
                  onDeleteChat();
                }}
                className="px-2.5 py-1 rounded-full bg-[#B91C1C] text-white text-[11px] font-medium cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        )}

        {renaming && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (renameValue.trim()) onRenameChat(renameValue.trim());
              setRenaming(false);
            }}
            className="mx-3 sm:mx-5 mt-1.5 rounded-2xl bg-[#FAF8EE] px-3 py-2 flex items-center gap-1.5 border border-black/[0.05]"
          >
            <input
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="flex-1 text-[12px] bg-white rounded-lg px-2.5 py-1.5 focus:outline-none"
              autoFocus
            />
            <button
              type="button"
              onClick={() => setRenaming(false)}
              className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-white text-[#555558] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-[#0B0B0D] text-white cursor-pointer"
            >
              Save
            </button>
          </form>
        )}

        {/* Title & Mode / Marks / Syllabus Controls (always shown on lg+, collapsible on mobile so chat uses full height) */}
        <div
          className={`${
            mobileOptionsOpen ? 'block' : 'hidden'
          } lg:block px-3.5 sm:px-5 pt-2 lg:pt-1 pb-2.5 border-b border-black/[0.05] space-y-2 bg-[#FAF8EE]/55 lg:bg-transparent`}
        >
          {/* Mobile Voice Language & Output inside collapsible options */}
          <div className="flex lg:hidden items-center justify-between gap-2 pb-1">
            <select
              aria-label="Mobile voice recognition language"
              value={voiceLang}
              onChange={(e) => onVoiceLangChange(e.target.value as VoiceLanguage)}
              className="h-[32px] flex-1 rounded-full bg-white px-2.5 text-[11px] font-medium text-[#141414] border border-black/[0.06] focus:outline-none cursor-pointer"
            >
              {VOICE_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onToggleVoiceOutput}
              className={`h-[32px] px-3 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                voiceOutputEnabled
                  ? 'bg-[#0B0B0D] text-white'
                  : 'bg-white text-[#555558] border border-black/[0.06]'
              }`}
            >
              {voiceOutputEnabled ? 'Voice On' : 'Voice Off'}
            </button>
          </div>

          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="hidden lg:block text-[20px] sm:text-[22px] font-bold leading-[1.15] tracking-[-0.025em] text-[#141414] truncate">
                Chatbot Conversation
              </h2>
              <p className="text-[11.5px] text-[#66666A] mt-0.5 truncate">
                {conversationTitle}
                {activeCategory ? ` · ${activeCategory}` : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setContextOpen((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                contextOpen || hasAcademicSelection
                  ? 'bg-[#FCE573] text-[#141414]'
                  : 'bg-[#FAF8EE] text-[#45454A] hover:bg-[#F3EFE0]'
              }`}
            >
              {contextOpen ? 'Hide Syllabus' : hasAcademicSelection ? 'Subject Set' : 'Syllabus & PDF'}
            </button>
          </div>

          {/* Mode Switcher + Answer Length (Marks) Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="inline-flex items-center p-0.5 rounded-full bg-[#FAF8EE]"
              role="group"
              aria-label="Chatbot mode"
            >
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'normal', label: 'College' },
                  { id: 'exam', label: 'Exam Prep' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChatModeChange(m.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    chatMode === m.id
                      ? 'bg-[#0B0B0D] text-white'
                      : 'text-[#555558] hover:text-[#141414]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="marks-format-select" className="text-[11px] text-[#66666A] whitespace-nowrap">
                Length:
              </label>
              <select
                id="marks-format-select"
                value={marksFormat}
                onChange={(e) => onMarksFormatChange(e.target.value as MarksFormat)}
                className="h-[30px] rounded-full bg-[#EFF3E4] px-2.5 text-[11px] font-medium text-[#141414] focus:outline-none cursor-pointer"
              >
                {MARKS_FORMAT_OPTIONS.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {fmt === 'Auto' ? 'Auto Marks' : fmt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Search Source Mode Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10.5px] font-medium text-[#66666A] whitespace-nowrap">
              Source:
            </span>
            <div
              className="inline-flex flex-wrap items-center p-0.5 rounded-full bg-[#FAF8EE] gap-0.5"
              role="group"
              aria-label="Search source mode"
            >
              {(
                [
                  { id: 'auto', label: 'Auto Mode' },
                  { id: 'college', label: 'College Docs' },
                  { id: 'web', label: 'Web Search' },
                  { id: 'ai', label: 'AI Answer' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSearchModeChange(s.id)}
                  className={`px-2.5 py-1 rounded-full text-[10.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    searchMode === s.id
                      ? 'bg-[#283B14] text-white'
                      : 'text-[#555558] hover:text-[#141414]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Collapsible Course / Semester / Subject / Unit + Study PDF Upload */}
          {contextOpen && (
            <div className="rounded-2xl bg-[#FAF8EE] p-3 space-y-2 border border-black/[0.04]">
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Course"
                  value={academicContext.course}
                  onChange={(e) =>
                    onAcademicContextChange({ ...academicContext, course: e.target.value })
                  }
                  className="h-[34px] rounded-xl bg-white px-2.5 text-[11.5px] text-[#141414] focus:outline-none"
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
                    onAcademicContextChange({ ...academicContext, semester: e.target.value })
                  }
                  className="h-[34px] rounded-xl bg-white px-2.5 text-[11.5px] text-[#141414] focus:outline-none"
                >
                  {SEMESTER_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Subject"
                  value={
                    ACADEMIC_SUBJECTS.includes(
                      academicContext.subject as (typeof ACADEMIC_SUBJECTS)[number]
                    )
                      ? academicContext.subject
                      : 'Custom'
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== 'Custom') {
                      onAcademicContextChange({ ...academicContext, subject: val });
                    }
                  }}
                  className="h-[34px] rounded-xl bg-white px-2.5 text-[11.5px] text-[#141414] focus:outline-none"
                >
                  {ACADEMIC_SUBJECTS.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                  <option value="Custom">Custom Subject...</option>
                </select>

                <select
                  aria-label="Unit"
                  value={academicContext.unit}
                  onChange={(e) =>
                    onAcademicContextChange({ ...academicContext, unit: e.target.value })
                  }
                  className="h-[34px] rounded-xl bg-white px-2.5 text-[11.5px] text-[#141414] focus:outline-none"
                >
                  {UNIT_OPTIONS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={customSubject}
                  onChange={(e) => setCustomSubject(e.target.value)}
                  onBlur={() => {
                    if (customSubject.trim()) {
                      onAcademicContextChange({
                        ...academicContext,
                        subject: customSubject.trim(),
                      });
                    }
                  }}
                  placeholder="Or type custom subject (e.g. Cloud Computing)"
                  className="flex-1 min-w-[160px] h-[32px] rounded-xl bg-white px-2.5 text-[11.5px] focus:outline-none select-text"
                />

                {onUploadStudyPdf && (
                  <>
                    <input
                      ref={studyPdfRef}
                      type="file"
                      accept="application/pdf,.pdf"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          handleQuickPdfUpload(file);
                          e.target.value = '';
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={pdfUploading}
                      onClick={() => studyPdfRef.current?.click()}
                      className="h-[32px] px-3 rounded-full bg-[#0B0B0D] text-white text-[11px] font-medium whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {pdfUploading ? 'Indexing PDF...' : '+ Study PDF'}
                    </button>
                  </>
                )}
              </div>

              {pdfNotice && (
                <p className="text-[11px] text-[#283B14] font-medium">{pdfNotice}</p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Chat Messages Thread */}
      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-2.5 sm:px-5 py-2.5 sm:py-3 flex flex-col gap-3 sm:gap-3.5">
        {messages.map((msg, idx) => {
          const ts = formatMsgTime(msg);
          if (msg.sender === 'ai') {
            const isSpeakingThis = speakingMsgId === msg.id;
            const isWelcome = msg.id === 'welcome-ai';
            const parsedSources = (msg.sources || []).map(parseSourceCitation);
            const hasWebSources = parsedSources.some((s) => s.sourceType === 'web');
            const hasCollegeSources = parsedSources.some((s) => s.sourceType === 'college');
            const derivedStrategyLabel =
              msg.sourceStrategy === 'combined' || (hasWebSources && hasCollegeSources)
                ? 'College Docs + Live Web'
                : msg.sourceStrategy === 'web' || hasWebSources
                ? 'Live Web Research'
                : msg.sourceStrategy === 'college' || hasCollegeSources
                ? 'Verified College Docs'
                : !isWelcome
                ? 'AI Explanation'
                : null;

            const metaLine = [
              msg.mode === 'exam' ? 'Exam Prep' : msg.mode === 'normal' ? 'College Query' : null,
              msg.marksFormat && msg.marksFormat !== 'College Query' ? msg.marksFormat : null,
              msg.subject && msg.subject !== 'General Academic' ? msg.subject : null,
              derivedStrategyLabel,
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <div key={msg.id} className="flex items-start gap-2.5 w-full">
                <div className="hidden sm:flex w-[30px] h-[30px] rounded-full bg-[#FAF8EE] items-center justify-center shrink-0 mt-0.5">
                  <ArobixLogo size={15} />
                </div>

                <div className="flex-1 min-w-0 flex flex-col items-start w-full max-w-full sm:max-w-[94%]">
                  <div className="bg-[#EFF3E4] rounded-[16px] sm:rounded-[18px] sm:rounded-tl-[4px] px-3.5 sm:px-4 py-3 w-full">
                    {/* Compact inline AI badge on mobile so answer spans 100% full width */}
                    <div className="flex sm:hidden items-center gap-1.5 mb-1.5">
                      <span className="w-[20px] h-[20px] rounded-full bg-white flex items-center justify-center shrink-0">
                        <ArobixLogo size={11} />
                      </span>
                      <span className="text-[11px] font-semibold text-[#141414]">Arobix AI</span>
                      {metaLine && (
                        <span className="text-[10px] font-medium text-[#4B5542] truncate">
                          · {metaLine}
                        </span>
                      )}
                    </div>

                    {metaLine && (
                      <div className="hidden sm:block mb-1.5 text-[10.5px] font-medium text-[#4B5542]">
                        {metaLine}
                      </div>
                    )}

                    {msg.searchUnavailableReason && (
                      <div className="mb-2 rounded-xl bg-[#FCE573]/55 border border-black/[0.08] px-2.5 py-1.5 text-[11px] text-[#3F3A16]">
                        {msg.searchUnavailableReason}
                      </div>
                    )}

                    <AcademicAnswerRenderer text={msg.text} />

                    {parsedSources.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-black/[0.07] space-y-1.5">
                        <p className="text-[10.5px] font-semibold text-[#283B14] uppercase tracking-wide">
                          Sources ({parsedSources.length})
                        </p>
                        <div className="space-y-1">
                          {parsedSources.map((src, sIdx) => (
                            <div
                              key={`${msg.id}-src-${sIdx}`}
                              className="rounded-xl bg-white/80 px-2.5 py-1.5 text-[11px] border border-black/[0.04] flex flex-col gap-0.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[#141414] truncate">
                                  {src.title}
                                </span>
                                <span className="shrink-0 text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-[#FAF8EE] text-[#4B5542]">
                                  {src.sourceType === 'web' ? src.siteName : 'College Doc'}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[#555558]">
                                {src.domain && src.domain !== 'college-kb' && (
                                  <span>{src.domain}</span>
                                )}
                                {src.publishedDate && (
                                  <span>Updated: {src.publishedDate}</span>
                                )}
                                {src.url && (
                                  <a
                                    href={src.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[#1D4ED8] hover:underline font-medium break-all"
                                  >
                                    Visit source ↗
                                  </a>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Study & Voice Action Bar */}
                    <div className="mt-2.5 pt-2 border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-1.5 text-[10.5px] text-[#555558]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isSpeakingThis ? (
                          <>
                            <button
                              type="button"
                              onClick={handlePauseResumeSpeech}
                              className="px-2.5 py-1 rounded-full bg-white text-[#141414] font-medium hover:bg-[#FAF8EE] cursor-pointer"
                            >
                              {isSpeechPaused ? 'Resume' : 'Pause'}
                            </button>
                            <button
                              type="button"
                              onClick={handleStopSpeech}
                              className="px-2.5 py-1 rounded-full bg-white text-[#B91C1C] font-medium hover:bg-red-50 cursor-pointer"
                            >
                              Stop
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSpeak(msg.id, msg.text)}
                            className="px-2.5 py-1 rounded-full bg-white/95 text-[#141414] font-medium hover:bg-white cursor-pointer"
                          >
                            Listen
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.text)}
                          className="px-2.5 py-1 rounded-full bg-white/95 text-[#141414] font-medium hover:bg-white cursor-pointer"
                        >
                          {copiedId === msg.id ? 'Copied' : 'Copy'}
                        </button>

                        {!isWelcome && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                downloadAnswerAsPdf({
                                  title: findPrecedingQuestion(idx).slice(0, 90),
                                  question: findPrecedingQuestion(idx),
                                  answer: msg.text,
                                  subject: msg.subject || academicContext.subject,
                                  course: academicContext.course,
                                  semester: academicContext.semester,
                                  marksFormat: msg.marksFormat,
                                  sources: msg.sources,
                                })
                              }
                              className="px-2.5 py-1 rounded-full bg-white/95 text-[#141414] font-medium hover:bg-white cursor-pointer"
                            >
                              PDF
                            </button>

                            <button
                              type="button"
                              onClick={() => handleSave(msg, idx)}
                              className="px-2.5 py-1 rounded-full bg-white/95 text-[#141414] font-medium hover:bg-white cursor-pointer"
                            >
                              {savedId === msg.id ? 'Saved!' : 'Save Note'}
                            </button>

                            <button
                              type="button"
                              disabled={isGenerating}
                              onClick={() => onTransformAnswer(msg, 'regenerate')}
                              className="px-2.5 py-1 rounded-full bg-white/95 text-[#141414] font-medium hover:bg-white disabled:opacity-50 cursor-pointer"
                            >
                              Regenerate
                            </button>

                            <button
                              type="button"
                              disabled={isGenerating}
                              onClick={() => onTransformAnswer(msg, 'shorter')}
                              className="px-2.5 py-1 rounded-full bg-white/95 text-[#141414] font-medium hover:bg-white disabled:opacity-50 cursor-pointer"
                            >
                              Shorter
                            </button>

                            <button
                              type="button"
                              disabled={isGenerating}
                              onClick={() => onTransformAnswer(msg, 'simple')}
                              className="px-2.5 py-1 rounded-full bg-white/95 text-[#141414] font-medium hover:bg-white disabled:opacity-50 cursor-pointer"
                            >
                              Simple
                            </button>
                          </>
                        )}
                      </div>
                      {ts && <span className="tabular-nums text-[10px] text-[#78787D] ml-auto">{ts}</span>}
                    </div>
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div key={msg.id} className="flex flex-col items-end pl-4 sm:pl-6">
              <div className="bg-[#FCE573] rounded-[18px] rounded-br-[4px] px-3.5 py-2.5 max-w-[90%] sm:max-w-[85%]">
                <p className="text-[12.5px] sm:text-[13px] leading-[1.48] text-[#1A1A1C] whitespace-pre-wrap select-text">
                  {msg.text}
                </p>
              </div>
              {ts && (
                <span className="mt-1 pr-1 text-[10px] text-[#78787D] tabular-nums">{ts}</span>
              )}
            </div>
          );
        })}

        {/* Sample Exam & College Quick Prompts on fresh session */}
        {messages.length <= 1 && !isGenerating && (
          <div className="pt-1 space-y-2">
            <p className="text-[11px] font-semibold text-[#555558]">
              Try Exam Prep &amp; College Queries
            </p>
            <div className="flex flex-wrap gap-1.5">
              {EXAM_SAMPLE_PROMPTS.slice(0, 4).map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => onSendMessage(sample)}
                  className="text-left px-3 py-1.5 rounded-2xl bg-[#FAF8EE] hover:bg-[#F3EFE0] text-[11.5px] text-[#141414] transition-colors cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        )}

        {isGenerating && (
          <div className="flex items-end gap-2.5 w-full">
            <div className="hidden sm:flex w-[30px] h-[30px] rounded-full bg-[#FAF8EE] items-center justify-center shrink-0">
              <ArobixLogo size={15} />
            </div>
            <div className="w-full sm:w-auto bg-[#EFF3E4] rounded-[16px] sm:rounded-[18px] sm:rounded-bl-[4px] px-4 py-2.5">
              <p className="text-[12.5px] text-[#555558]">
                {searchMode === 'web' || searchMode === 'auto'
                  ? 'Searching sources & preparing structured answer...'
                  : 'Preparing structured answer...'}
              </p>
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="rounded-2xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-[12px] text-[#B91C1C] flex items-center justify-between gap-2">
            <span>{errorMessage}</span>
            {onRetryLast && (
              <button
                type="button"
                onClick={onRetryLast}
                className="px-3 py-1.5 rounded-full bg-[#B91C1C] text-white text-[11px] font-medium shrink-0 cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {speechError && (
          <div className="rounded-2xl bg-[#FAF8EE] border border-black/10 px-3 py-2 text-[11.5px] text-[#555558] flex items-center justify-between gap-2">
            <span>{speechError}</span>
            <button
              type="button"
              onClick={() => setSpeechError(null)}
              className="text-[11px] font-semibold text-[#141414] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Pinned Bottom Voice Preview + Attachment + Input Composer */}
      <div className="shrink-0 px-2.5 sm:px-4 py-2 sm:py-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] border-t border-black/[0.05] bg-white space-y-2">
        {(isListening || recognizedText) && (
          <div className="rounded-2xl bg-[#FAF8EE] p-2.5 space-y-2 border border-black/5">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] font-semibold text-[#141414]">
                {isListening ? `Listening (${voiceLang})...` : 'Recognized speech'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCancelRecognized}
                  className="px-3 py-1.5 rounded-full bg-white text-[#555558] text-[11px] font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!recognizedText.trim() || isGenerating}
                  onClick={handleSendRecognized}
                  className="px-3 py-1.5 rounded-full bg-[#0B0B0D] text-white text-[11px] font-medium disabled:opacity-40 cursor-pointer"
                >
                  Send
                </button>
              </div>
            </div>
            <input
              type="text"
              value={recognizedText}
              onChange={(e) => setRecognizedText(e.target.value)}
              placeholder="Speak into microphone..."
              className="w-full bg-white rounded-xl px-3 py-2 text-[12.5px] text-[#141414] focus:outline-none select-text"
            />
          </div>
        )}

        {attachedImage && (
          <div className="flex items-center justify-between rounded-xl bg-[#FAF8EE] px-3 py-1.5 text-[11.5px] text-[#141414]">
            <span className="truncate">Attached: {attachedImage.name}</span>
            <button
              type="button"
              onClick={onClearAttachedImage}
              className="ml-2 font-semibold text-[#B91C1C] cursor-pointer"
            >
              Remove
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <button
            type="button"
            onClick={startVoiceRecognition}
            aria-label={isListening ? 'Stop microphone' : 'Speak question'}
            className={`w-[44px] h-[44px] lg:w-[40px] lg:h-[40px] rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isListening
                ? 'bg-[#DC2626] text-white'
                : 'bg-[#FAF1E0] text-[#18181B] hover:bg-[#F3E5CA]'
            }`}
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

          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              chatMode === 'exam'
                ? 'Ask 2/5/10/15-mark question or topic...'
                : 'Ask about exams, fees, syllabus, PHP, MVC...'
            }
            className="flex-1 min-w-0 h-[44px] lg:h-[40px] rounded-full bg-[#FAF8EE] px-4 text-[13px] text-[#141414] placeholder:text-[#78787D] focus:outline-none focus:ring-1 focus:ring-[#141414]/20 select-text"
          />

          <button
            type="submit"
            disabled={!draft.trim() || isGenerating}
            aria-label="Send message"
            className="w-[44px] h-[44px] lg:w-[40px] lg:h-[40px] rounded-full bg-[#0B0B0D] text-white flex items-center justify-center shrink-0 hover:bg-[#1E1E22] disabled:opacity-45 active:scale-95 transition-all cursor-pointer"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
              <path
                d="M3 8H13M13 8L8.5 3.5M13 8L8.5 12.5"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </form>
      </div>
    </section>
  );
};
