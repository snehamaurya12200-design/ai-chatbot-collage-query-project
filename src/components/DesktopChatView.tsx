import React, { useEffect, useRef, useState } from 'react';
import { ArobixRobotAvatar } from './ArobixIcons';
import { AcademicAnswerRenderer } from './AcademicAnswerRenderer';
import { MessageRecord } from '../lib/collegeDb';
import { downloadAnswerAsPdf } from '../lib/pdfExport';
import {
  ACADEMIC_SUBJECTS,
  AcademicContext,
  ChatMode,
  COURSE_OPTIONS,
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

interface DesktopChatViewProps {
  activeConversationId: string | null;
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
  attachedImage: { base64: string; mimeType: string; name: string } | null;
  onAttachImage: (file: File) => void;
  onClearAttachedImage: () => void;
  onSendMessage: (text: string) => void;
  onTransformAnswer: (
    msg: MessageRecord,
    action: 'regenerate' | 'shorter' | 'simple'
  ) => void;
  onSaveToNotes: (msg: MessageRecord, questionText: string) => Promise<void>;
  onUploadStudyPdf: (input: {
    file: File;
    title: string;
    subject: string;
    docType: string;
  }) => Promise<void>;
  onRetryLast?: () => void;
  onNewChat: () => void;
  onRenameChat: (convId: string, newTitle: string) => Promise<void>;
  onDeleteChat: (convId?: string) => Promise<void>;
}

const STARTER_SUGGESTIONS: Array<{
  id: string;
  title: string;
  subtitle: string;
  mode: ChatMode;
  prompt: string;
  cardTone: string;
  dotTone: string;
}> = [
  {
    id: 'concept',
    title: 'Explain a concept',
    subtitle: 'Clear steps, key points, and examples',
    mode: 'auto',
    prompt: 'Explain the concept of ',
    cardTone: 'bg-[#F5F7EA] hover:bg-[#ECF1DA] border-[#DAE3BE]',
    dotTone: 'bg-[#7BA63F]',
  },
  {
    id: 'exam',
    title: 'Prepare a university exam answer',
    subtitle: '2, 5, 10 & 15-mark structured answers',
    mode: 'exam',
    prompt: 'Write a structured university exam answer on ',
    cardTone: 'bg-[#FEF9DE] hover:bg-[#FCF1BE] border-[#ECDD95]',
    dotTone: 'bg-[#D69B19]',
  },
  {
    id: 'college',
    title: 'Ask about college',
    subtitle: 'Fees, bonafide certificates, rules & admissions',
    mode: 'normal',
    prompt: 'What is the college procedure for ',
    cardTone: 'bg-[#FDF1E0] hover:bg-[#FAE4C6] border-[#EED0A7]',
    dotTone: 'bg-[#E56A35]',
  },
  {
    id: 'notices',
    title: 'Ask about exams or notices',
    subtitle: 'Timetables, hall tickets & circulars',
    mode: 'normal',
    prompt: 'When are the semester exams scheduled and how do I get my hall ticket?',
    cardTone: 'bg-[#EFF6E1] hover:bg-[#E4EFCB] border-[#CCE0AA]',
    dotTone: 'bg-[#4E842E]',
  },
];

export const DesktopChatView: React.FC<DesktopChatViewProps> = ({
  activeConversationId,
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
  onAttachImage,
  onClearAttachedImage,
  onSendMessage,
  onTransformAnswer,
  onSaveToNotes,
  onUploadStudyPdf,
  onRetryLast,
  onNewChat,
  onRenameChat,
  onDeleteChat,
}) => {
  const [draft, setDraft] = useState('');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [renamingActive, setRenamingActive] = useState(false);
  const [renameValue, setRenameValue] = useState(conversationTitle);
  const [confirmDeleteActive, setConfirmDeleteActive] = useState(false);
  const [customSubject, setCustomSubject] = useState('');

  // Quick PDF & image upload
  const [pdfUploading, setPdfUploading] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const studyPdfRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const composerInputRef = useRef<HTMLInputElement | null>(null);

  // Per-message feedback
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  // Web Speech API STT
  const [isListening, setIsListening] = useState(false);
  const [recognizedText, setRecognizedText] = useState('');
  const [speechError, setSpeechError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // SpeechSynthesis TTS
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [isSpeechPaused, setIsSpeechPaused] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setRenameValue(conversationTitle);
    setRenamingActive(false);
    setConfirmDeleteActive(false);
  }, [activeConversationId, conversationTitle]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, isGenerating]);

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
        'Speech recognition is unavailable in this browser. Try Chrome, Edge, or Safari, or type your question below.'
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

  const handleStarterClick = (item: (typeof STARTER_SUGGESTIONS)[number]) => {
    onChatModeChange(item.mode);
    setDraft(item.prompt);
    requestAnimationFrame(() => {
      composerInputRef.current?.focus();
    });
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

  const findPrecedingQuestion = (idx: number, list: MessageRecord[]): string => {
    if (list[idx]?.questionText) return list[idx].questionText!;
    for (let i = idx - 1; i >= 0; i--) {
      if (list[i].sender === 'user') return list[i].text;
    }
    return conversationTitle || 'Academic Study Question';
  };

  const handleSave = async (msg: MessageRecord, idx: number, list: MessageRecord[]) => {
    try {
      const q = findPrecedingQuestion(idx, list);
      await onSaveToNotes(msg, q);
      setSavedId(msg.id);
      setTimeout(() => setSavedId((prev) => (prev === msg.id ? null : prev)), 2200);
    } catch {
      setSpeechError('Could not save this study note right now. Please try again.');
    }
  };

  const handleQuickPdfUpload = async (file: File) => {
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
      setPdfNotice(`Indexed "${file.name}" for grounded Q&A.`);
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

  const realMessages = messages.filter((m) => m.id !== 'welcome-ai');
  const isEmptyChat = realMessages.length === 0 && !isGenerating;

  const subtitleParts = [
    activeCategory || null,
    academicContext.course !== 'All Courses' ? academicContext.course : null,
    academicContext.subject !== 'General Academic' ? academicContext.subject : null,
    searchMode !== 'auto'
      ? searchMode === 'college'
        ? 'College Docs'
        : searchMode === 'web'
        ? 'Live Web'
        : 'AI Direct'
      : null,
  ].filter(Boolean);

  return (
    <section
      aria-label="Desktop AI Chatbot Workspace"
      className="relative h-full min-h-0 w-full rounded-[26px] bg-[#FFFEFA]/95 border border-[#E6DEC8] shadow-[0_22px_54px_-26px_rgba(110,88,36,0.16)] flex flex-col overflow-hidden"
    >
      {/* Clean Minimal Chat Header */}
      <header className="relative shrink-0 h-[58px] px-6 border-b border-[#EAE2CD] flex items-center justify-between gap-4 bg-[#FAF6E8]/75">
        <div className="min-w-0 flex-1">
          {renamingActive && activeConversationId ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (renameValue.trim()) {
                  await onRenameChat(activeConversationId, renameValue.trim());
                }
                setRenamingActive(false);
              }}
              className="flex items-center gap-2 max-w-[460px]"
            >
              <input
                type="text"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                className="flex-1 h-[34px] rounded-xl bg-white border border-[#E2D8BE] px-3 text-[13.5px] font-medium text-[#141414] focus:outline-none focus:ring-1 focus:ring-[#C9B789]"
                autoFocus
              />
              <button
                type="submit"
                className="h-[34px] px-3.5 rounded-xl bg-[#141414] text-white text-[12px] font-medium cursor-pointer"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setRenamingActive(false)}
                className="h-[34px] px-3 rounded-xl bg-white border border-[#E2D8BE] text-[#555558] text-[12px] font-medium cursor-pointer"
              >
                Cancel
              </button>
            </form>
          ) : (
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-[#141414] truncate">
                {activeConversationId ? conversationTitle : 'Arobix Assistant'}
              </h2>
              {subtitleParts.length > 0 && (
                <p className="text-[11.5px] text-[#5E5C54] truncate">
                  {subtitleParts.join(' · ')}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Compact Options Popover Trigger (Voice, Source Strategy, Syllabus) */}
          <button
            type="button"
            onClick={() => {
              setOptionsOpen((prev) => !prev);
              setMenuOpen(false);
            }}
            aria-expanded={optionsOpen}
            className={`h-[36px] px-3.5 rounded-full text-[12px] font-medium whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer border ${
              optionsOpen || hasAcademicSelection || voiceOutputEnabled || searchMode !== 'auto'
                ? 'bg-[#FDF6D7] text-[#141414] border-[#E3CC78]'
                : 'bg-[#FFFEFA] text-[#45454A] border-[#E4DABF] hover:bg-[#F7F1DF]'
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M4 6H16M4 10H16M4 14H16"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <circle cx="7" cy="6" r="1.5" fill="currentColor" />
              <circle cx="13" cy="10" r="1.5" fill="currentColor" />
              <circle cx="9" cy="14" r="1.5" fill="currentColor" />
            </svg>
            <span>Options</span>
          </button>

          {/* Three-dot Overflow Menu (New Chat, Rename, Delete Chat) */}
          <button
            type="button"
            onClick={() => {
              setMenuOpen((prev) => !prev);
              setOptionsOpen(false);
            }}
            aria-label="Conversation actions"
            aria-expanded={menuOpen}
            className="w-[36px] h-[36px] rounded-full bg-[#FFFEFA] border border-[#E4DABF] hover:bg-[#F7F1DF] flex items-center justify-center text-[#141414] transition-colors cursor-pointer"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="3.5" r="1.25" fill="currentColor" />
              <circle cx="8" cy="8" r="1.25" fill="currentColor" />
              <circle cx="8" cy="12.5" r="1.25" fill="currentColor" />
            </svg>
          </button>
        </div>

        {/* Overflow Menu Popover */}
        {menuOpen && (
          <>
            <div
              className="fixed inset-0 z-20"
              aria-hidden="true"
              onClick={() => setMenuOpen(false)}
            />
            <div className="absolute top-[56px] right-6 z-30 w-52 rounded-2xl bg-white p-1.5 shadow-xl border border-black/[0.08]">
              <button
                type="button"
                onClick={() => {
                  onNewChat();
                  setMenuOpen(false);
                }}
                className="w-full px-3 py-2.5 text-[12.5px] font-medium text-[#141414] rounded-xl hover:bg-[#FAF8EE] text-left cursor-pointer"
              >
                New Chat
              </button>
              {activeConversationId && (
                <button
                  type="button"
                  onClick={() => {
                    setRenamingActive(true);
                    setMenuOpen(false);
                  }}
                  className="w-full px-3 py-2.5 text-[12.5px] font-medium text-[#141414] rounded-xl hover:bg-[#FAF8EE] text-left cursor-pointer"
                >
                  Rename Conversation
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  if (activeConversationId) {
                    setConfirmDeleteActive(true);
                  } else {
                    onNewChat();
                  }
                }}
                className="w-full px-3 py-2.5 text-[12.5px] font-medium text-[#B91C1C] rounded-xl hover:bg-red-50 text-left cursor-pointer"
              >
                {activeConversationId ? 'Delete Chat' : 'Reset Draft'}
              </button>
            </div>
          </>
        )}

        {/* Secondary Options Popover (Voice, Source Strategy, Syllabus Context) */}
        {optionsOpen && (
          <>
            <div
              className="fixed inset-0 z-20"
              aria-hidden="true"
              onClick={() => setOptionsOpen(false)}
            />
            <div className="absolute top-[56px] right-6 z-30 w-[420px] max-w-[calc(100vw-3rem)] rounded-2xl bg-white p-4 shadow-xl border border-black/[0.08] space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-[13px] font-bold text-[#141414]">Assistant Options</h3>
                <button
                  type="button"
                  onClick={() => setOptionsOpen(false)}
                  className="text-[11.5px] font-medium text-[#555558] hover:text-[#141414] cursor-pointer"
                >
                  Done
                </button>
              </div>

              {/* Source Strategy */}
              <div className="space-y-1.5">
                <span className="text-[11.5px] font-semibold text-[#555558] block">
                  Source Strategy
                </span>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#FAF8EE]">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'college', label: 'College' },
                      { id: 'web', label: 'Live Web' },
                      { id: 'ai', label: 'AI Direct' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onSearchModeChange(s.id)}
                      className={`h-[30px] rounded-lg text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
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

              {/* Voice Language & Auto-Speak */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="desktop-voice-lang"
                    className="text-[11.5px] font-semibold text-[#555558] block"
                  >
                    Voice Language
                  </label>
                  <select
                    id="desktop-voice-lang"
                    value={voiceLang}
                    onChange={(e) => onVoiceLangChange(e.target.value as VoiceLanguage)}
                    className="w-full h-[36px] rounded-xl bg-[#FAF8EE] px-2.5 text-[12px] font-medium text-[#141414] focus:outline-none cursor-pointer"
                  >
                    {VOICE_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <span className="text-[11.5px] font-semibold text-[#555558] block">
                    Voice Readout
                  </span>
                  <button
                    type="button"
                    onClick={onToggleVoiceOutput}
                    className={`w-full h-[36px] rounded-xl px-3 text-[12px] font-medium flex items-center justify-between transition-colors cursor-pointer ${
                      voiceOutputEnabled
                        ? 'bg-[#0B0B0D] text-white'
                        : 'bg-[#FAF8EE] text-[#141414] hover:bg-[#F3EFE0]'
                    }`}
                  >
                    <span>Auto-Speak</span>
                    <span>{voiceOutputEnabled ? 'On' : 'Off'}</span>
                  </button>
                </div>
              </div>

              {/* Syllabus & Academic Context */}
              <div className="space-y-2 pt-2 border-t border-black/[0.06]">
                <span className="text-[11.5px] font-semibold text-[#555558] block">
                  Syllabus &amp; Subject Context
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Course"
                    value={academicContext.course}
                    onChange={(e) =>
                      onAcademicContextChange({ ...academicContext, course: e.target.value })
                    }
                    className="h-[34px] rounded-xl bg-[#FAF8EE] px-2.5 text-[11.5px] text-[#141414] focus:outline-none"
                  >
                    {COURSE_OPTIONS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>

                  <select
                    aria-label="Semester"
                    value={academicContext.semester}
                    onChange={(e) =>
                      onAcademicContextChange({ ...academicContext, semester: e.target.value })
                    }
                    className="h-[34px] rounded-xl bg-[#FAF8EE] px-2.5 text-[11.5px] text-[#141414] focus:outline-none"
                  >
                    {SEMESTER_OPTIONS.map((s) => (
                      <option key={s} value={s}>{s}</option>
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
                    className="h-[34px] rounded-xl bg-[#FAF8EE] px-2.5 text-[11.5px] text-[#141414] focus:outline-none"
                  >
                    {ACADEMIC_SUBJECTS.map((subj) => (
                      <option key={subj} value={subj}>{subj}</option>
                    ))}
                    <option value="Custom">Custom Subject...</option>
                  </select>

                  <select
                    aria-label="Unit"
                    value={academicContext.unit}
                    onChange={(e) =>
                      onAcademicContextChange({ ...academicContext, unit: e.target.value })
                    }
                    className="h-[34px] rounded-xl bg-[#FAF8EE] px-2.5 text-[11.5px] text-[#141414] focus:outline-none"
                  >
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>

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
                  placeholder="Custom subject (e.g. Cloud Computing)"
                  className="w-full h-[34px] rounded-xl bg-[#FAF8EE] px-3 text-[11.5px] text-[#141414] focus:outline-none"
                />
              </div>
            </div>
          </>
        )}
      </header>

      {/* Delete Active Conversation Confirmation Banner */}
      {confirmDeleteActive && activeConversationId && (
        <div className="shrink-0 mx-6 mt-3 rounded-2xl bg-red-50 border border-red-200 px-4 py-2.5 flex items-center justify-between gap-3">
          <span className="text-[12.5px] font-medium text-[#B91C1C]">
            Delete &ldquo;{conversationTitle}&rdquo;? This cannot be undone.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmDeleteActive(false)}
              className="px-3 py-1 rounded-full bg-white text-[11.5px] font-medium text-[#555558] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                await onDeleteChat(activeConversationId);
                setConfirmDeleteActive(false);
              }}
              className="px-3 py-1 rounded-full bg-[#B91C1C] text-white text-[11.5px] font-medium cursor-pointer"
            >
              Confirm Delete
            </button>
          </div>
        </div>
      )}

      {/* Main Conversation Canvas (Empty Welcome State OR Conversation Stream) */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 bg-gradient-to-b from-[#FFFEFA] via-[#FFFEFA] to-[#FCF8EB]/65">
        {isEmptyChat ? (
          <div className="h-full max-w-[660px] mx-auto flex flex-col items-center justify-center py-4">
            <div className="text-center space-y-3 max-w-[500px]">
              <div className="flex justify-center">
                <ArobixRobotAvatar variant="welcome-desktop" alt="Arobix mini robot" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-[28px] font-bold tracking-[-0.025em] text-[#141414]">
                  Hi, I&rsquo;m Arobix.
                </h1>
                <p className="text-[14px] leading-relaxed text-[#555558]">
                  Your campus companion for academics, exams and college-related questions.
                </p>
              </div>
            </div>

            {/* 4 Compact Starter Prompts */}
            <div className="mt-7 w-full grid grid-cols-2 gap-3">
              {STARTER_SUGGESTIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleStarterClick(item)}
                  className={`text-left rounded-2xl border px-4 py-3 transition-colors cursor-pointer space-y-1 ${item.cardTone}`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 ${item.dotTone}`}
                    />
                    <p className="text-[13px] font-semibold text-[#141414] leading-snug">
                      {item.title}
                    </p>
                  </div>
                  <p className="text-[12px] text-[#555558] leading-snug pl-4">{item.subtitle}</p>
                </button>
              ))}
            </div>

            {errorMessage && (
              <div className="mt-5 w-full rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-[12.5px] text-[#B91C1C] flex items-center justify-between gap-3">
                <span>{errorMessage}</span>
                {onRetryLast && (
                  <button
                    type="button"
                    onClick={onRetryLast}
                    className="px-3.5 py-1.5 rounded-full bg-[#B91C1C] text-white text-[11.5px] font-medium shrink-0 cursor-pointer"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="max-w-[780px] mx-auto flex flex-col gap-5">
            {realMessages.map((msg, idx) => {
              const ts = formatMsgTime(msg);
              if (msg.sender === 'ai') {
                const isSpeakingThis = speakingMsgId === msg.id;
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
                    : 'AI Explanation';

                const metaLine = [
                  msg.mode === 'exam' ? 'Exam Prep' : msg.mode === 'normal' ? 'College Query' : null,
                  msg.marksFormat && msg.marksFormat !== 'College Query' ? msg.marksFormat : null,
                  msg.subject && msg.subject !== 'General Academic' ? msg.subject : null,
                  derivedStrategyLabel,
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <div key={msg.id} className="flex items-start gap-3">
                    <div className="mt-0.5 shrink-0">
                      <ArobixRobotAvatar variant="md" alt="Arobix assistant" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="bg-[#F7F6EC] rounded-[20px] rounded-tl-[6px] px-5 py-4 border border-[#E6DFCA]">
                        {metaLine && (
                          <div className="mb-2 text-[11px] font-medium text-[#4B5542]">
                            {metaLine}
                          </div>
                        )}

                        {msg.searchUnavailableReason && (
                          <div className="mb-2.5 rounded-xl bg-[#FCE573]/60 border border-black/[0.08] px-3 py-2 text-[11.5px] text-[#3F3A16]">
                            {msg.searchUnavailableReason}
                          </div>
                        )}

                        <AcademicAnswerRenderer text={msg.text} />

                        {parsedSources.length > 0 && (
                          <div className="mt-3.5 pt-3 border-t border-black/[0.07] space-y-2">
                            <p className="text-[11px] font-semibold text-[#283B14]">
                              Source References ({parsedSources.length})
                            </p>
                            <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
                              {parsedSources.map((src, sIdx) => (
                                <div
                                  key={`${msg.id}-src-${sIdx}`}
                                  className="rounded-xl bg-white px-3 py-2 text-[11.5px] border border-black/[0.05] flex flex-col gap-0.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-[#141414] truncate">
                                      {src.title}
                                    </span>
                                    <span className="shrink-0 text-[10px] font-medium text-[#4B5542]">
                                      {src.sourceType === 'web' ? src.siteName : 'College Doc'}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-x-2 text-[10.5px] text-[#555558]">
                                    {src.domain && src.domain !== 'college-kb' && (
                                      <span>{src.domain}</span>
                                    )}
                                    {src.publishedDate && <span>Updated {src.publishedDate}</span>}
                                    {src.url && (
                                      <a
                                        href={src.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[#1D4ED8] hover:underline font-medium"
                                      >
                                        Open source ↗
                                      </a>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="mt-3 pt-2.5 border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#555558]">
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
                                className="px-2.5 py-1 rounded-full bg-white text-[#141414] font-medium hover:bg-[#FAF8EE] cursor-pointer"
                              >
                                Listen
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.text)}
                              className="px-2.5 py-1 rounded-full bg-white text-[#141414] font-medium hover:bg-[#FAF8EE] cursor-pointer"
                            >
                              {copiedId === msg.id ? 'Copied' : 'Copy'}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                downloadAnswerAsPdf({
                                  title: findPrecedingQuestion(idx, realMessages).slice(0, 90),
                                  question: findPrecedingQuestion(idx, realMessages),
                                  answer: msg.text,
                                  subject: msg.subject || academicContext.subject,
                                  course: academicContext.course,
                                  semester: academicContext.semester,
                                  marksFormat: msg.marksFormat,
                                  sources: msg.sources,
                                })
                              }
                              className="px-2.5 py-1 rounded-full bg-white text-[#141414] font-medium hover:bg-[#FAF8EE] cursor-pointer"
                            >
                              Export PDF
                            </button>

                            <button
                              type="button"
                              onClick={() => handleSave(msg, idx, realMessages)}
                              className="px-2.5 py-1 rounded-full bg-white text-[#141414] font-medium hover:bg-[#FAF8EE] cursor-pointer"
                            >
                              {savedId === msg.id ? 'Saved!' : 'Save Note'}
                            </button>

                            <button
                              type="button"
                              disabled={isGenerating}
                              onClick={() => onTransformAnswer(msg, 'regenerate')}
                              className="px-2.5 py-1 rounded-full bg-white text-[#141414] font-medium hover:bg-[#FAF8EE] disabled:opacity-50 cursor-pointer"
                            >
                              Regenerate
                            </button>

                            <button
                              type="button"
                              disabled={isGenerating}
                              onClick={() => onTransformAnswer(msg, 'shorter')}
                              className="px-2.5 py-1 rounded-full bg-white text-[#141414] font-medium hover:bg-[#FAF8EE] disabled:opacity-50 cursor-pointer"
                            >
                              Shorter
                            </button>

                            <button
                              type="button"
                              disabled={isGenerating}
                              onClick={() => onTransformAnswer(msg, 'simple')}
                              className="px-2.5 py-1 rounded-full bg-white text-[#141414] font-medium hover:bg-[#FAF8EE] disabled:opacity-50 cursor-pointer"
                            >
                              Simple
                            </button>
                          </div>
                          {ts && (
                            <span className="tabular-nums text-[10.5px] text-[#78787D] ml-auto">
                              {ts}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex flex-col items-end pl-12">
                  <div className="bg-[#FCE573] border border-[#EBD04E]/65 rounded-[20px] rounded-br-[6px] px-4 py-3 max-w-[78%]">
                    <p className="text-[13.5px] leading-[1.52] text-[#1A1A1C] whitespace-pre-wrap select-text">
                      {msg.text}
                    </p>
                  </div>
                  {ts && (
                    <span className="mt-1 pr-1 text-[10.5px] text-[#78787D] tabular-nums">{ts}</span>
                  )}
                </div>
              );
            })}

            {isGenerating && (
              <div className="flex items-center gap-3">
                <ArobixRobotAvatar variant="md" alt="Arobix thinking" />
                <div className="bg-[#F7F6EC] rounded-[20px] rounded-bl-[6px] px-4 py-3 border border-[#E6DFCA]">
                  <p className="text-[13px] text-[#555558]">
                    {searchMode === 'web' || searchMode === 'auto'
                      ? 'Searching sources and preparing structured answer...'
                      : 'Preparing structured answer...'}
                  </p>
                </div>
              </div>
            )}

            {errorMessage && (
              <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-[12.5px] text-[#B91C1C] flex items-center justify-between gap-3">
                <span>{errorMessage}</span>
                {onRetryLast && (
                  <button
                    type="button"
                    onClick={onRetryLast}
                    className="px-3.5 py-1.5 rounded-full bg-[#B91C1C] text-white text-[11.5px] font-medium shrink-0 cursor-pointer"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {speechError && (
              <div className="rounded-2xl bg-[#FAF8EE] border border-black/10 px-4 py-2.5 text-[12px] text-[#555558] flex items-center justify-between gap-3">
                <span>{speechError}</span>
                <button
                  type="button"
                  onClick={() => setSpeechError(null)}
                  className="text-[11.5px] font-semibold text-[#141414] cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Pinned Bottom Composer & Essential Mode Controls */}
      <div className="shrink-0 px-6 pb-5 pt-2.5 bg-[#FFFEFA]/95 border-t border-[#EEE6D3]">
        <div className="max-w-[780px] mx-auto space-y-2.5">
          {/* Essential Mode Selector + Conditional Marks Format (shown ONLY in Exam Prep) */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div
              className="inline-flex items-center p-0.5 rounded-full bg-[#F7F2E2] border border-[#E4DABF]"
              role="group"
              aria-label="Assistant mode"
            >
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'normal', label: 'College Queries' },
                  { id: 'exam', label: 'Exam Preparation' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChatModeChange(m.id)}
                  className={`px-3 py-1 rounded-full text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    chatMode === m.id
                      ? 'bg-[#141414] text-white'
                      : 'text-[#555558] hover:text-[#141414]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {chatMode === 'exam' && (
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="desktop-marks-select"
                  className="text-[11.5px] text-[#5E5C54] whitespace-nowrap"
                >
                  Format:
                </label>
                <select
                  id="desktop-marks-select"
                  value={marksFormat}
                  onChange={(e) => onMarksFormatChange(e.target.value as MarksFormat)}
                  className="h-[30px] rounded-full bg-[#EEF4DE] border border-[#CBD9AA] px-3 text-[11.5px] font-semibold text-[#283B14] focus:outline-none cursor-pointer"
                >
                  {MARKS_FORMAT_OPTIONS.map((fmt) => (
                    <option key={fmt} value={fmt}>
                      {fmt === 'Auto' ? 'Auto Marks' : fmt}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {(isListening || recognizedText) && (
            <div className="rounded-2xl bg-[#FAF8EE] p-3 space-y-2 border border-black/[0.06]">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-[#141414]">
                  {isListening ? `Listening (${voiceLang})...` : 'Recognized speech'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCancelRecognized}
                    className="px-3 py-1 rounded-full bg-white text-[#555558] text-[11.5px] font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!recognizedText.trim() || isGenerating}
                    onClick={handleSendRecognized}
                    className="px-3.5 py-1 rounded-full bg-[#0B0B0D] text-white text-[11.5px] font-medium disabled:opacity-40 cursor-pointer"
                  >
                    Send
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={recognizedText}
                onChange={(e) => setRecognizedText(e.target.value)}
                placeholder="Speak clearly into microphone..."
                className="w-full bg-white rounded-xl px-3.5 py-2 text-[13px] text-[#141414] focus:outline-none select-text"
              />
            </div>
          )}

          {attachedImage && (
            <div className="flex items-center justify-between rounded-xl bg-[#FAF8EE] px-3.5 py-2 text-[12px] text-[#141414]">
              <span className="truncate">Attached image: {attachedImage.name}</span>
              <button
                type="button"
                onClick={onClearAttachedImage}
                className="ml-3 font-semibold text-[#B91C1C] cursor-pointer"
              >
                Remove
              </button>
            </div>
          )}

          {pdfNotice && (
            <div className="flex items-center justify-between rounded-xl bg-[#EFF3E4] px-3.5 py-2 text-[12px] text-[#283B14]">
              <span className="truncate">{pdfNotice}</span>
              <button
                type="button"
                onClick={() => setPdfNotice(null)}
                className="ml-3 font-semibold text-[#283B14] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Hidden File Inputs */}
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

          {/* Prominent Cohesive Input Bar */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-1.5 rounded-[24px] bg-[#FAF6E8] border border-[#E2D8BC] px-2.5 py-1.5 focus-within:border-[#C5B386] transition-colors"
          >
            <button
              type="button"
              disabled={pdfUploading}
              onClick={() => studyPdfRef.current?.click()}
              title="Upload study PDF or syllabus"
              aria-label="Upload study PDF"
              className="w-[40px] h-[40px] rounded-full hover:bg-[#EFE7CF] flex items-center justify-center text-[#45454A] hover:text-[#141414] shrink-0 transition-colors cursor-pointer disabled:opacity-50"
            >
              <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path
                  d="M11.5 5.5L6.5 10.5C5.39543 11.6046 5.39543 13.3954 6.5 14.5C7.60457 15.6046 9.39543 15.6046 10.5 14.5L15.8 9.2C17.4569 7.54315 17.4569 4.85685 15.8 3.2C14.1431 1.54315 11.4569 1.54315 9.8 3.2L4.2 8.8"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              title="Attach notice or timetable image"
              aria-label="Attach image"
              className="w-[40px] h-[40px] rounded-full hover:bg-[#EFE7CF] flex items-center justify-center text-[#45454A] hover:text-[#141414] shrink-0 transition-colors cursor-pointer"
            >
              <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path
                  d="M3.5 7.5C3.5 6.39543 4.39543 5.5 5.5 5.5H7.2L8.3 4H11.7L12.8 5.5H14.5C15.6046 5.5 16.5 6.39543 16.5 7.5V14.5C16.5 15.6046 15.6046 16.5 14.5 16.5H5.5C4.39543 16.5 3.5 15.6046 3.5 14.5V7.5Z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
                <circle cx="10" cy="10.8" r="2.5" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            </button>

            <input
              ref={composerInputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                chatMode === 'exam'
                  ? 'Ask a 2, 5, 10, or 15-mark university exam question...'
                  : 'Ask Arobix anything about college, exams, or subjects...'
              }
              className="flex-1 min-w-0 h-[40px] bg-transparent px-2 text-[14px] text-[#141414] placeholder:text-[#726E64] focus:outline-none select-text"
            />

            <button
              type="button"
              onClick={startVoiceRecognition}
              aria-label={isListening ? 'Stop microphone' : 'Speak question'}
              title={isListening ? 'Stop microphone' : 'Voice input'}
              className={`w-[40px] h-[40px] rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                isListening
                  ? 'bg-[#DC2626] text-white'
                  : 'bg-[#FCE573]/80 hover:bg-[#FCE573] text-[#141414]'
              }`}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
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
              disabled={!draft.trim() || isGenerating}
              aria-label="Send message"
              className="h-[40px] px-4 rounded-full bg-[#141414] text-white text-[13px] font-medium flex items-center gap-1.5 shrink-0 hover:bg-[#27272B] disabled:opacity-35 active:scale-[0.98] transition-all cursor-pointer"
            >
              <span>Send</span>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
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
      </div>
    </section>
  );
};
