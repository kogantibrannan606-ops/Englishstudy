import type {
  CraftHistoryItem,
  DailyStats,
  MediaItem,
  UserPreferences,
  VocabularyCard,
} from '../types/enjoy';

const STORAGE_VERSION = 'v1';
const KEYS = {
  media: `enjoy_web_${STORAGE_VERSION}_media`,
  vocab: `enjoy_web_${STORAGE_VERSION}_vocab`,
  craft: `enjoy_web_${STORAGE_VERSION}_craft`,
  stats: `enjoy_web_${STORAGE_VERSION}_stats`,
  theme: `enjoy_web_${STORAGE_VERSION}_theme`,
  prefs: `enjoy_web_${STORAGE_VERSION}_prefs`,
};

export const DEFAULT_PREFERENCES: UserPreferences = {
  defaultPlaybackRate: 1.0,
  preferredVoice: 'Kore',
  lookupLanguage: 'zh-CN',
  uiLocale: 'zh-CN',
  showIpaByDefault: false,
  customHotkeys: {},
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors on large local sessions
  }
}

export function loadMediaLibrary(seed: MediaItem[]): MediaItem[] {
  const stored = safeRead<MediaItem[] | null>(KEYS.media, null);
  if (!stored || stored.length === 0) return seed;
  // Clear transient blob: URLs (IndexedDB blobKeys will rehydrate them on demand)
  return stored.map((item) => ({
    ...item,
    audioUrl: item.audioUrl?.startsWith('blob:') ? undefined : item.audioUrl,
    videoUrl: item.videoUrl?.startsWith('blob:') ? undefined : item.videoUrl,
    segments: item.segments.map((seg) => ({
      ...seg,
      assessments: seg.assessments?.map((a) => ({
        ...a,
        audioDataUrl: a.audioDataUrl?.startsWith('blob:') ? undefined : a.audioDataUrl,
      })),
    })),
  }));
}

export function saveMediaLibrary(items: MediaItem[]): void {
  // Never serialize transient blob: URLs; keep IndexedDB mediaBlobKey / recordingBlobKey intact
  const compact = items.map((item) => ({
    ...item,
    audioUrl: item.audioUrl?.startsWith('blob:') ? undefined : item.audioUrl,
    videoUrl: item.videoUrl?.startsWith('blob:') ? undefined : item.videoUrl,
    segments: item.segments.map((seg) => ({
      ...seg,
      assessments: seg.assessments?.map((a) => ({
        ...a,
        audioDataUrl: a.audioDataUrl?.startsWith('blob:') ? undefined : a.audioDataUrl,
      })),
    })),
  }));
  safeWrite(KEYS.media, compact);
}

export function loadVocabulary(seed: VocabularyCard[]): VocabularyCard[] {
  const stored = safeRead<VocabularyCard[] | null>(KEYS.vocab, null);
  return stored && stored.length > 0 ? stored : seed;
}

export function saveVocabulary(cards: VocabularyCard[]): void {
  safeWrite(KEYS.vocab, cards);
}

export function loadCraftHistory(seed: CraftHistoryItem[]): CraftHistoryItem[] {
  const stored = safeRead<CraftHistoryItem[] | null>(KEYS.craft, null);
  return stored && stored.length > 0 ? stored : seed;
}

export function saveCraftHistory(items: CraftHistoryItem[]): void {
  safeWrite(KEYS.craft, items.slice(0, 30));
}

export function loadDailyStats(seed: DailyStats): DailyStats {
  return safeRead<DailyStats>(KEYS.stats, seed);
}

export function saveDailyStats(stats: DailyStats): void {
  safeWrite(KEYS.stats, stats);
}

export function loadPreferences(): UserPreferences {
  const stored = safeRead<Partial<UserPreferences> | null>(KEYS.prefs, null);
  if (!stored) return DEFAULT_PREFERENCES;
  return {
    ...DEFAULT_PREFERENCES,
    ...stored,
    customHotkeys: {
      ...(stored.customHotkeys || {}),
    },
  };
}

export function savePreferences(prefs: UserPreferences): void {
  safeWrite(KEYS.prefs, prefs);
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const val = window.localStorage.getItem(KEYS.theme);
    return val === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    window.localStorage.setItem(KEYS.theme, theme);
  } catch {
    // noop
  }
}
