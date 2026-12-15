import type {
  CraftStyle,
  LookupResult,
  PronunciationAssessment,
  SentenceBreakdown,
  SentenceSegment,
} from '../types/enjoy';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `请求失败 (${res.status})`);
  }
  return data as T;
}

export interface CraftApiResponse {
  natural: {
    english: string;
    pronunciationNotes: string;
    keyPhrases: { phrase: string; meaning: string }[];
  };
  casual: {
    english: string;
    pronunciationNotes: string;
    keyPhrases: { phrase: string; meaning: string }[];
  };
  formal: {
    english: string;
    pronunciationNotes: string;
    keyPhrases: { phrase: string; meaning: string }[];
  };
}

export async function requestCraftRewrite(sourceText: string): Promise<CraftApiResponse> {
  return postJson<CraftApiResponse>('/api/ai/craft', { sourceText });
}

export type AssessmentApiResponse = Omit<
  PronunciationAssessment,
  'id' | 'segmentId' | 'attemptNumber' | 'createdAt' | 'referenceText' | 'audioDataUrl' | 'durationSec'
>;

export async function requestPronunciationAssessment(
  referenceText: string,
  audioBase64: string,
  mimeType: string
): Promise<AssessmentApiResponse> {
  return postJson<AssessmentApiResponse>('/api/ai/assess', {
    referenceText,
    audioBase64,
    mimeType,
  });
}

export async function requestSentenceBreakdown(
  sentence: string,
  context?: string
): Promise<SentenceBreakdown> {
  return postJson<SentenceBreakdown>('/api/ai/explain', { sentence, context });
}

export async function requestWordLookup(
  word: string,
  contextSentence?: string,
  targetLang = 'zh-CN'
): Promise<LookupResult> {
  return postJson<LookupResult>('/api/ai/lookup', {
    word,
    contextSentence,
    targetLang,
  });
}

export async function requestSpeechToText(
  audioBase64: string,
  mimeType: string,
  languageHint: 'en' | 'zh' = 'en'
): Promise<{ text: string }> {
  return postJson<{ text: string }>('/api/ai/speech-to-text', {
    audioBase64,
    mimeType,
    languageHint,
  });
}

export async function requestAudioTranscription(
  audioBase64: string,
  mimeType: string,
  durationSec: number
): Promise<{ transcript: string; segments: SentenceSegment[] }> {
  return postJson<{ transcript: string; segments: SentenceSegment[] }>('/api/ai/transcribe', {
    audioBase64,
    mimeType,
    durationSec,
  });
}

export interface SpeakChatResponse {
  reply: string;
  translation: string;
  betterExpression: string;
  feedback: string;
  suggestedReplies: string[];
}

export async function requestSpeakReply(payload: {
  systemPrompt: string;
  messages: { role: 'user' | 'assistant'; text: string }[];
  userMessage: string;
}): Promise<SpeakChatResponse> {
  return postJson<SpeakChatResponse>('/api/ai/chat', payload);
}

// Client-side in-memory cache for Gemini TTS WAV clips so repeated shadowing loops are instant
const ttsCache = new Map<string, string>();

export async function fetchTtsAudioUrl(
  text: string,
  voiceName = 'Kore',
  style = 'Natural, clear American English speaker'
): Promise<string> {
  const key = `${voiceName}::${text.trim()}`;
  const cached = ttsCache.get(key);
  if (cached) return cached;

  const data = await postJson<{ audioDataUrl: string }>('/api/ai/tts', {
    text,
    voiceName,
    style,
  });
  ttsCache.set(key, data.audioDataUrl);
  return data.audioDataUrl;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('读取音频数据失败'));
    reader.readAsDataURL(blob);
  });
}

export function craftStyleLabel(style: CraftStyle): string {
  if (style === 'natural') return '自然';
  if (style === 'casual') return '口语';
  return '正式';
}
