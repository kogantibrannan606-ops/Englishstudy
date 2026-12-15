export type PracticeMode = 'listen' | 'shadowing' | 'dictation';

export type SubtitleMode = 'bilingual' | 'en' | 'hidden';

export type MediaKind = 'audio' | 'video' | 'craft' | 'course';

export type CraftStyle = 'natural' | 'casual' | 'formal';

export type LookupLanguage = 'zh-CN' | 'en' | 'ja' | 'ko' | 'es' | 'fr';

export type UiLocale = 'zh-CN' | 'en';

export type VoiceOption = 'Kore' | 'Puck' | 'Zephyr' | 'Charon' | 'Fenrir';

export type ActiveTab =
  | 'home'
  | 'studio'
  | 'library'
  | 'craft'
  | 'courses'
  | 'vocabulary'
  | 'speak'
  | 'settings';

export type HotkeyActionId =
  | 'studio.playPause'
  | 'studio.prevLine'
  | 'studio.nextLine'
  | 'studio.record'
  | 'studio.mergeMore'
  | 'studio.mergeLess'
  | 'studio.toggleHide'
  | 'nav.studio'
  | 'nav.craft'
  | 'nav.search'
  | 'global.help';

export interface UserPreferences {
  defaultPlaybackRate: number;
  preferredVoice: VoiceOption;
  lookupLanguage: LookupLanguage;
  uiLocale: UiLocale;
  showIpaByDefault: boolean;
  customHotkeys: Partial<Record<HotkeyActionId, string>>;
}

export interface PhonemeScore {
  phoneme: string;
  score: number;
}

export interface WordAssessment {
  word: string;
  ipa: string;
  score: number;
  errorType: 'None' | 'Mispronunciation' | 'Omission' | 'Insertion' | 'Monotone';
  tip?: string;
  phonemes: PhonemeScore[];
}

export interface PronunciationAssessment {
  id: string;
  segmentId: string;
  attemptNumber: number;
  createdAt: string;
  referenceText: string;
  pronunciationScore: number;
  accuracyScore: number;
  fluencyScore: number;
  completenessScore: number;
  prosodyScore: number;
  words: WordAssessment[];
  nativePitch: number[]; // Normalized 0-100 pitch curve (16 points)
  userPitch: number[];   // Normalized 0-100 pitch curve (16 points)
  intonationTip: string;
  summaryTip: string;
  audioDataUrl?: string;     // Runtime object URL or data URL for playback
  recordingBlobKey?: string; // IndexedDB persistence key
  durationSec?: number;
}

export interface SentenceBreakdown {
  sentence: string;
  translation: string;
  phrasing: string;
  grammarPoints: {
    label: string;
    explanation: string;
  }[];
  keyExpressions: {
    phrase: string;
    ipa?: string;
    meaning: string;
    usage: string;
  }[];
  culturalNote?: string;
}

export interface SentenceSegment {
  id: string;
  index: number;
  startSec: number;
  endSec: number;
  text: string;
  translation: string;
  speaker?: string;
  assessments?: PronunciationAssessment[];
  breakdown?: SentenceBreakdown;
}

export interface MediaItem {
  id: string;
  title: string;
  subtitle?: string;
  sourceLabel: string;
  kind: MediaKind;
  language: string;
  durationSec: number;
  coverUrl?: string;
  audioUrl?: string;
  videoUrl?: string;
  mediaBlobKey?: string; // IndexedDB key for local uploaded audio/video
  voiceName?: string;
  lastSegmentIndex: number;
  lastMode: PracticeMode;
  updatedAt: string;
  segments: SentenceSegment[];
}

export interface CraftResultVariant {
  style: CraftStyle;
  label: string;
  english: string;
  pronunciationNotes: string;
  keyPhrases: {
    phrase: string;
    meaning: string;
  }[];
}

export interface CraftHistoryItem {
  id: string;
  sourceText: string;
  createdAt: string;
  selectedStyle: CraftStyle;
  variants: Record<CraftStyle, CraftResultVariant>;
}

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

export interface VocabularyContext {
  sentence: string;
  translation?: string;
  sourceTitle: string;
  mediaId?: string;
  segmentIndex?: number;
  addedAt: string;
}

export interface VocabularyCard {
  id: string;
  word: string;
  ipa: string;
  partOfSpeech: string;
  meaningZh: string;
  meaningEn: string;
  contextSentence: string;
  contextTranslation?: string;
  sourceTitle: string;
  sourceMediaId?: string;
  sourceSegmentIndex?: number;
  contexts?: VocabularyContext[];
  collocations: string[];
  createdAt: string;
  // SM-2 Spaced Repetition state
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  nextReviewAt: string;
  lastReviewedAt?: string;
}

export interface LookupResult {
  word: string;
  ipa: string;
  partOfSpeech: string;
  meaningZh: string;
  meaningEn: string;
  contextualNote: string;
  collocations: string[];
  examples: {
    en: string;
    zh: string;
  }[];
}

export interface CourseLesson {
  id: string;
  title: string;
  subtitle: string;
  completedCount: number;
  segments: SentenceSegment[];
}

export interface Course {
  id: string;
  title: string;
  category: string;
  level: string;
  description: string;
  coverUrl?: string;
  lessons: CourseLesson[];
}

export interface EbookParagraph {
  id: string;
  en: string;
  zh: string;
  note?: string;
}

export interface Ebook {
  id: string;
  title: string;
  author: string;
  chapterTitle: string;
  progressPercent: number;
  coverUrl?: string;
  isChineseMethodology?: boolean;
  paragraphs: EbookParagraph[];
}

export interface SpeakScenario {
  id: string;
  title: string;
  role: string;
  level: string;
  openingMessage: string;
  openingTranslation: string;
  systemPrompt: string;
  suggestedReplies: string[];
}

export interface SpeakMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  translation?: string;
  betterExpression?: string;
  feedback?: string;
  createdAt: string;
}

export interface DailyStats {
  goalMinutes: number;
  practicedMinutes: number;
  streakDays: number;
  totalRecordings: number;
  totalHours: number;
  reviewedWordsToday: number;
}
