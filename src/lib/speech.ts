export type VoiceLanguage = 'en-IN' | 'hi-IN' | 'mr-IN';

export const VOICE_LANGUAGES: { code: VoiceLanguage; label: string; nativeLabel: string }[] = [
  { code: 'en-IN', label: 'English', nativeLabel: 'English' },
  { code: 'hi-IN', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'mr-IN', label: 'Marathi', nativeLabel: 'मराठी' },
];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

export interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return typeof window !== 'undefined' && getSpeechRecognitionCtor() !== null;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function mapSpeechError(errorCode: string): string {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission was denied. Please allow microphone access in your browser.';
    case 'no-speech':
      return 'No speech was detected. Please speak clearly near your microphone and try again.';
    case 'audio-capture':
      return 'No microphone was found on this device.';
    case 'network':
      return 'Speech recognition network service is unavailable right now.';
    case 'language-not-supported':
      return 'This browser does not support voice recognition for the selected language.';
    default:
      return `Voice recognition stopped (${errorCode}). You can type your question directly.`;
  }
}

let activeSpeechSequence = 0;

function splitTextForSpeech(text: string, maxChunkLength = 220): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const sentences = normalized.split(/(?<=[.!?।])\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    if (!sentence) continue;
    if (sentence.length > maxChunkLength) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      for (let i = 0; i < sentence.length; i += maxChunkLength) {
        chunks.push(sentence.slice(i, i + maxChunkLength).trim());
      }
      continue;
    }
    if ((current + ' ' + sentence).trim().length > maxChunkLength) {
      if (current) chunks.push(current.trim());
      current = sentence;
    } else {
      current = (current + ' ' + sentence).trim();
    }
  }
  if (current) chunks.push(current.trim());
  return chunks;
}

export function speakAnswer(
  text: string,
  lang: VoiceLanguage,
  callbacks: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: () => void;
  }
): void {
  if (!isSpeechSynthesisSupported()) {
    callbacks.onError?.();
    return;
  }

  activeSpeechSequence += 1;
  const sequenceId = activeSpeechSequence;
  window.speechSynthesis.cancel();

  const cleanText = text.replace(/Sources?:\s*.*$/gim, '').trim();
  const chunks = splitTextForSpeech(cleanText);
  if (chunks.length === 0) {
    callbacks.onEnd?.();
    return;
  }

  const voices = window.speechSynthesis.getVoices();
  const exactVoice =
    voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(lang.split('-')[0].toLowerCase()));

  let index = 0;
  let started = false;

  const speakNext = () => {
    if (sequenceId !== activeSpeechSequence) return;
    if (index >= chunks.length) {
      callbacks.onEnd?.();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(chunks[index]);
    utterance.lang = lang;
    utterance.rate = 1.0;
    if (exactVoice) {
      utterance.voice = exactVoice;
    }

    utterance.onstart = () => {
      if (sequenceId !== activeSpeechSequence) return;
      if (!started) {
        started = true;
        callbacks.onStart?.();
      }
    };
    utterance.onend = () => {
      if (sequenceId !== activeSpeechSequence) return;
      index += 1;
      speakNext();
    };
    utterance.onerror = () => {
      if (sequenceId !== activeSpeechSequence) return;
      callbacks.onError?.();
    };

    window.speechSynthesis.speak(utterance);
  };

  speakNext();
}

export function pauseSpeech(): void {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.pause();
  }
}

export function resumeSpeech(): void {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.resume();
  }
}

export function stopSpeech(): void {
  activeSpeechSequence += 1;
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}
