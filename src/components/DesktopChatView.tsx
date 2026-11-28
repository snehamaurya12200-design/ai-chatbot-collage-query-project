import React, { useEffect, useRef, useState } from 'react';
import { ArobixLogo } from './ArobixIcons';
import { AcademicAnswerRenderer } from './AcademicAnswerRenderer';
import { ConversationRecord, MessageRecord } from '../lib/collegeDb';
import { conversationMatchesSearch } from '../lib/conversationDb';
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

interface DesktopChatViewProps {
  conversations: ConversationRecord[];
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
  onSelectConversation: (convId: string) => void;
  onRenameChat: (convId: string, newTitle: string) => Promise<void>;
  onDeleteChat: (convId?: string) => Promise<void>;
  messagesByConv?: Record<string, MessageRecord[]>;
  onClearAllHistory?: () => Promise<void> | void;
}

export const DesktopChatView: React.FC<DesktopChatViewProps> = ({
  conversations,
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
  onSelectConversation,
  onRenameChat,
  onDeleteChat,
  messagesByConv,
  onClearAllHistory,
}) => {
  const [draft, setDraft] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [showHistoryPane, setShowHistoryPane] = useState(true);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteActive, setConfirmDeleteActive] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [customSubject, setCustomSubject] = useState('');

  // Quick PDF upload
  const [pdfUploading, setPdfUploading] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const studyPdfRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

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

  const filteredConversations = conversations.filter((c) =>
    conversationMatchesSearch(c, historySearch, messagesByConv?.[c.id])
  );

  const hasAcademicSelection =
    academicContext.course !== 'All Courses' ||
    academicContext.semester !== 'All Semesters' ||
    academicContext.subject !== 'General Academic' ||
    academicContext.unit !== 'All Units';

  return (
    <div className="h-full min-h-0 w-full flex gap-4">
      {/* Desktop Chat History Sidebar */}
      {showHistoryPane && (
        <aside
          aria-label="Desktop chat history"
          className="w-[268px] xl:w-[290px] shrink-0 h-full rounded-[26px] bg-white border border-black/[0.06] arobix-panel-shadow flex flex-col overflow-hidden"
        >
          <div className="p-4 border-b border-black/[0.06] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-bold text-[#141414]">Conversations</h2>
              <button
                type="button"
                onClick={onNewChat}
                className="px-3 py-1.5 rounded-full bg-[#0B0B0D] text-white text-[11.5px] font-medium hover:bg-[#1E1E22] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                + New Chat
              </button>
            </div>
            <input
              type="search"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search titles & messages..."
              className="w-full h-[36px] rounded-full bg-[#FAF8EE] px-3.5 text-[12px] text-[#141414] placeholder:text-[#78787D] focus:outline-none focus:ring-1 focus:ring-black/15"
            />
            {conversations.length > 0 && onClearAllHistory && (
              confirmClearAll ? (
                <div className="rounded-2xl bg-red-50 border border-red-200 p-2.5 space-y-2">
                  <p className="text-[11px] font-semibold text-[#B91C1C]">
                    Clear all {conversations.length} saved conversations?
                  </p>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="px-2.5 py-1 rounded-full bg-white text-[11px] font-medium text-[#555558] cursor-pointer"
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
                      className="px-2.5 py-1 rounded-full bg-[#B91C1C] text-white text-[11px] font-medium cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10.5px] text-[#66666A] tabular-nums">
                    {filteredConversations.length} of {conversations.length} chats
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="text-[10.5px] font-medium text-[#B91C1C] hover:underline cursor-pointer"
                  >
                    Clear All History
                  </button>
                </div>
              )
            )}
          </div>

          <div className="flex-1 overflow-y-auto no-scrollbar p-3 space-y-1.5">
            {filteredConversations.length === 0 ? (
              <p className="text-[12px] text-[#66666A] text-center py-6 px-3">
                {historySearch.trim()
                  ? 'No matching conversations found.'
                  : 'No conversations yet. Ask a question to start a thread.'}
              </p>
            ) : (
              filteredConversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                return (
                  <div
                    key={conv.id}
                    className={`rounded-2xl p-3 transition-colors ${
                      isActive ? 'bg-[#EFF3E4]' : 'bg-[#FAF8EE] hover:bg-[#F3EFE0]'
                    }`}
                  >
                    {renamingId === conv.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (renameValue.trim()) {
                            onRenameChat(conv.id, renameValue.trim());
                          }
                          setRenamingId(null);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          className="flex-1 min-w-0 bg-white rounded-lg px-2 py-1 text-[12px] focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="submit"
                          className="px-2.5 py-1 rounded-lg bg-[#0B0B0D] text-white text-[11px] font-medium cursor-pointer"
                        >
                          Save
                        </button>
                      </form>
                    ) : confirmDeleteId === conv.id ? (
                      <div className="space-y-2">
                        <p className="text-[11.5px] font-semibold text-[#B91C1C]">
                          Delete &ldquo;{conv.title.slice(0, 32)}&rdquo;?
                        </p>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 rounded-full bg-white text-[11px] font-medium text-[#555558] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteChat(conv.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2.5 py-1 rounded-full bg-[#B91C1C] text-white text-[11px] font-medium cursor-pointer"
                          >
                            Confirm
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onSelectConversation(conv.id);
                          }}
                          className="w-full text-left cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12.5px] font-semibold text-[#141414] truncate">
                              {conv.title}
                            </span>
                            <span className="text-[10.5px] text-[#66666A] tabular-nums shrink-0">
                              {conv.messageCount}
                            </span>
                          </div>
                          {conv.lastMessagePreview && (
                            <p className="text-[11px] text-[#555558] truncate mt-0.5">
                              {conv.lastMessagePreview}
                            </p>
                          )}
                        </button>
                        <div className="flex items-center justify-end gap-3 pt-0.5 text-[10.5px]">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              setRenamingId(conv.id);
                              setRenameValue(conv.title);
                            }}
                            className="font-medium text-[#555558] hover:text-[#141414] cursor-pointer"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(conv.id)}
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
        </aside>
      )}

      {/* Main Spacious AI Conversation Workspace */}
      <section
        aria-label="Desktop AI Chatbot Workspace"
        className="flex-1 min-w-0 h-full rounded-[28px] bg-white border border-black/[0.06] arobix-panel-shadow flex flex-col overflow-hidden"
      >
        {/* Top Desktop Chat Controls Toolbar */}
        <header className="shrink-0 px-6 py-3.5 border-b border-black/[0.06] space-y-2.5 bg-white">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setShowHistoryPane((prev) => !prev)}
                className="h-[34px] px-3 rounded-full bg-[#FAF8EE] hover:bg-[#F3EFE0] text-[11.5px] font-medium text-[#141414] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {showHistoryPane ? 'Hide History' : 'Show History'}
              </button>
              <div className="min-w-0">
                <h2 className="text-[16px] font-bold text-[#141414] truncate">
                  {conversationTitle}
                </h2>
                <p className="text-[11.5px] text-[#66666A] truncate">
                  {[
                    activeCategory || 'General Assistant',
                    academicContext.course !== 'All Courses' ? academicContext.course : null,
                    academicContext.subject !== 'General Academic' ? academicContext.subject : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <select
                aria-label="Voice recognition language"
                value={voiceLang}
                onChange={(e) => onVoiceLangChange(e.target.value as VoiceLanguage)}
                className="h-[34px] rounded-full bg-[#FAF8EE] px-3 text-[11.5px] font-medium text-[#141414] focus:outline-none cursor-pointer"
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
                className={`h-[34px] px-3.5 rounded-full text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  voiceOutputEnabled
                    ? 'bg-[#0B0B0D] text-white'
                    : 'bg-[#FAF8EE] text-[#45454A] hover:bg-[#F3EFE0]'
                }`}
              >
                {voiceOutputEnabled ? 'Auto-Speak On' : 'Auto-Speak Off'}
              </button>

              <button
                type="button"
                onClick={() => setContextOpen((prev) => !prev)}
                className={`h-[34px] px-3.5 rounded-full text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  contextOpen || hasAcademicSelection
                    ? 'bg-[#FCE573] text-[#141414]'
                    : 'bg-[#FAF8EE] text-[#45454A] hover:bg-[#F3EFE0]'
                }`}
              >
                {contextOpen ? 'Hide Syllabus' : hasAcademicSelection ? 'Syllabus Active' : 'Syllabus & PDF'}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (activeConversationId) {
                    setConfirmDeleteActive(true);
                  } else {
                    onNewChat();
                  }
                }}
                className="h-[34px] px-3 rounded-full bg-[#FAF8EE] hover:bg-red-50 text-[11.5px] font-medium text-[#B91C1C] whitespace-nowrap cursor-pointer"
              >
                Delete Chat
              </button>
            </div>
          </div>

          {confirmDeleteActive && activeConversationId && (
            <div className="rounded-2xl bg-red-50 border border-red-200 px-3.5 py-2 flex items-center justify-between gap-3">
              <span className="text-[12px] font-medium text-[#B91C1C]">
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

          {/* Second Toolbar Row: Chat Mode + Marks Format + Source Strategy */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div
                className="inline-flex items-center p-0.5 rounded-full bg-[#FAF8EE]"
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
                        ? 'bg-[#0B0B0D] text-white'
                        : 'text-[#555558] hover:text-[#141414]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="desktop-marks-select" className="text-[11.5px] text-[#66666A] whitespace-nowrap">
                  Answer Format:
                </label>
                <select
                  id="desktop-marks-select"
                  value={marksFormat}
                  onChange={(e) => onMarksFormatChange(e.target.value as MarksFormat)}
                  className="h-[32px] rounded-full bg-[#EFF3E4] px-3 text-[11.5px] font-semibold text-[#141414] focus:outline-none cursor-pointer"
                >
                  {MARKS_FORMAT_OPTIONS.map((fmt) => (
                    <option key={fmt} value={fmt}>
                      {fmt === 'Auto' ? 'Auto Marks' : fmt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11.5px] text-[#66666A] whitespace-nowrap">Source:</span>
              <div
                className="inline-flex items-center p-0.5 rounded-full bg-[#FAF8EE] gap-0.5"
                role="group"
                aria-label="Search source mode"
              >
                {(
                  [
                    { id: 'auto', label: 'Auto' },
                    { id: 'college', label: 'College Docs' },
                    { id: 'web', label: 'Live Web' },
                    { id: 'ai', label: 'AI Answer' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onSearchModeChange(s.id)}
                    className={`px-3 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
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
          </div>

          {/* Collapsible Syllabus & Study PDF Context Drawer */}
          {contextOpen && (
            <div className="rounded-2xl bg-[#FAF8EE] p-3.5 space-y-2.5 border border-black/[0.05]">
              <div className="grid grid-cols-4 gap-2.5">
                <select
                  aria-label="Course"
                  value={academicContext.course}
                  onChange={(e) =>
                    onAcademicContextChange({ ...academicContext, course: e.target.value })
                  }
                  className="h-[36px] rounded-xl bg-white px-3 text-[12px] text-[#141414] focus:outline-none"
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
                  className="h-[36px] rounded-xl bg-white px-3 text-[12px] text-[#141414] focus:outline-none"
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
                  className="h-[36px] rounded-xl bg-white px-3 text-[12px] text-[#141414] focus:outline-none"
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
                  className="h-[36px] rounded-xl bg-white px-3 text-[12px] text-[#141414] focus:outline-none"
                >
                  {UNIT_OPTIONS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-3">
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
                  placeholder="Or type custom subject (e.g. Cloud Computing, Compiler Design)"
                  className="flex-1 h-[34px] rounded-xl bg-white px-3 text-[12px] focus:outline-none"
                />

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
                  className="h-[34px] px-4 rounded-full bg-[#0B0B0D] text-white text-[11.5px] font-medium whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {pdfUploading ? 'Indexing PDF...' : '+ Upload Study PDF'}
                </button>
              </div>
              {pdfNotice && <p className="text-[11.5px] text-[#283B14] font-medium">{pdfNotice}</p>}
            </div>
          )}
        </header>

        {/* Spacious Conversation Reading Stream (max-w-4xl centered reading lane) */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
          <div className="max-w-[860px] mx-auto flex flex-col gap-4">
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
                  <div key={msg.id} className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-full bg-[#FAF8EE] border border-black/[0.04] flex items-center justify-center shrink-0 mt-0.5">
                      <ArobixLogo size={17} />
                    </div>

                    <div className="flex-1 min-w-0 max-w-[90%]">
                      <div className="bg-[#EFF3E4] rounded-[22px] rounded-tl-[6px] px-5 py-4">
                        {metaLine && (
                          <div className="mb-2 text-[11px] font-semibold text-[#4B5542]">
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
                          <div className="mt-3.5 pt-3 border-t border-black/[0.08] space-y-2">
                            <p className="text-[11px] font-semibold text-[#283B14]">
                              Source References ({parsedSources.length})
                            </p>
                            <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
                              {parsedSources.map((src, sIdx) => (
                                <div
                                  key={`${msg.id}-src-${sIdx}`}
                                  className="rounded-xl bg-white/85 px-3 py-2 text-[11.5px] border border-black/[0.05] flex flex-col gap-0.5"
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
                                    {src.domain && src.domain !== 'college-kb' && <span>{src.domain}</span>}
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
                                  className="px-3 py-1 rounded-full bg-white text-[#141414] font-medium hover:bg-[#FAF8EE] cursor-pointer"
                                >
                                  {isSpeechPaused ? 'Resume' : 'Pause'}
                                </button>
                                <button
                                  type="button"
                                  onClick={handleStopSpeech}
                                  className="px-3 py-1 rounded-full bg-white text-[#B91C1C] font-medium hover:bg-red-50 cursor-pointer"
                                >
                                  Stop
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleSpeak(msg.id, msg.text)}
                                className="px-3 py-1 rounded-full bg-white/95 text-[#141414] font-medium hover:bg-white cursor-pointer"
                              >
                                Listen
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.text)}
                              className="px-3 py-1 rounded-full bg-white/95 text-[#141414] font-medium hover:bg-white cursor-pointer"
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
                                  className="px-3 py-1 rounded-full bg-white/95 text-[#141414] font-medium hover:bg-white cursor-pointer"
                                >
                                  Export PDF
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleSave(msg, idx)}
                                  className="px-3 py-1 rounded-full bg-white/95 text-[#141414] font-medium hover:bg-white cursor-pointer"
                                >
                                  {savedId === msg.id ? 'Saved!' : 'Save Note'}
                                </button>

                                <button
                                  type="button"
                                  disabled={isGenerating}
                                  onClick={() => onTransformAnswer(msg, 'regenerate')}
                                  className="px-3 py-1 rounded-full bg-white/95 text-[#141414] font-medium hover:bg-white disabled:opacity-50 cursor-pointer"
                                >
                                  Regenerate
                                </button>

                                <button
                                  type="button"
                                  disabled={isGenerating}
                                  onClick={() => onTransformAnswer(msg, 'shorter')}
                                  className="px-3 py-1 rounded-full bg-white/95 text-[#141414] font-medium hover:bg-white disabled:opacity-50 cursor-pointer"
                                >
                                  Shorter
                                </button>

                                <button
                                  type="button"
                                  disabled={isGenerating}
                                  onClick={() => onTransformAnswer(msg, 'simple')}
                                  className="px-3 py-1 rounded-full bg-white/95 text-[#141414] font-medium hover:bg-white disabled:opacity-50 cursor-pointer"
                                >
                                  Simple
                                </button>
                              </>
                            )}
                          </div>
                          {ts && <span className="tabular-nums text-[10.5px] text-[#78787D] ml-auto">{ts}</span>}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex flex-col items-end pl-12">
                  <div className="bg-[#FCE573] rounded-[20px] rounded-br-[6px] px-4 py-3 max-w-[78%]">
                    <p className="text-[13.5px] leading-[1.52] text-[#1A1A1C] whitespace-pre-wrap select-text">
                      {msg.text}
                    </p>
                  </div>
                  {ts && <span className="mt-1 pr-1 text-[10.5px] text-[#78787D] tabular-nums">{ts}</span>}
                </div>
              );
            })}

            {messages.length <= 1 && !isGenerating && (
              <div className="pt-2 space-y-2.5">
                <p className="text-[12px] font-semibold text-[#555558]">
                  Suggested Exam &amp; College Prompts
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {EXAM_SAMPLE_PROMPTS.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => onSendMessage(sample)}
                      className="text-left px-4 py-2.5 rounded-2xl bg-[#FAF8EE] hover:bg-[#F3EFE0] text-[12.5px] text-[#141414] transition-colors cursor-pointer"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isGenerating && (
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#FAF8EE] flex items-center justify-center shrink-0">
                  <ArobixLogo size={17} />
                </div>
                <div className="bg-[#EFF3E4] rounded-[20px] rounded-bl-[6px] px-4 py-3">
                  <p className="text-[13px] text-[#555558]">
                    {searchMode === 'web' || searchMode === 'auto'
                      ? 'Searching sources and preparing structured academic answer...'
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
        </div>

        {/* Accessible Pinned Desktop Input Composer */}
        <div className="shrink-0 px-6 py-4 border-t border-black/[0.06] bg-white">
          <div className="max-w-[860px] mx-auto space-y-2.5">
            {(isListening || recognizedText) && (
              <div className="rounded-2xl bg-[#FAF8EE] p-3 space-y-2 border border-black/5">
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

            <form onSubmit={handleSubmit} className="flex items-center gap-2.5">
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
                title="Attach notice or timetable image"
                aria-label="Attach image"
                className="w-[42px] h-[42px] rounded-full bg-[#F7F3E6] hover:bg-[#EFE9D5] flex items-center justify-center text-[#18181B] shrink-0 transition-colors cursor-pointer"
              >
                <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
                  <path
                    d="M3.5 7.5C3.5 6.39543 4.39543 5.5 5.5 5.5H7.2L8.3 4H11.7L12.8 5.5H14.5C15.6046 5.5 16.5 6.39543 16.5 7.5V14.5C16.5 15.6046 15.6046 16.5 14.5 16.5H5.5C4.39543 16.5 3.5 15.6046 3.5 14.5V7.5Z"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                  />
                  <circle cx="10" cy="10.8" r="2.5" stroke="currentColor" strokeWidth="1.4" />
                </svg>
              </button>

              <button
                type="button"
                onClick={startVoiceRecognition}
                aria-label={isListening ? 'Stop microphone' : 'Speak question'}
                className={`w-[42px] h-[42px] rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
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
                    ? 'Ask a 2, 5, 10, or 15-mark university exam question...'
                    : 'Ask about college exams, fees, syllabus, PHP, MVC, or upload a notice...'
                }
                className="flex-1 min-w-0 h-[44px] rounded-full bg-[#FAF8EE] px-5 text-[13.5px] text-[#141414] placeholder:text-[#78787D] focus:outline-none focus:ring-1 focus:ring-[#141414]/20 select-text"
              />

              <button
                type="submit"
                disabled={!draft.trim() || isGenerating}
                className="h-[44px] px-5 rounded-full bg-[#0B0B0D] text-white text-[13px] font-medium flex items-center gap-2 shrink-0 hover:bg-[#1E1E22] disabled:opacity-45 active:scale-[0.98] transition-all cursor-pointer"
              >
                <span>Send</span>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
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
    </div>
  );
};
