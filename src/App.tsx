/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import type {
  ActiveTab,
  CraftHistoryItem,
  DailyStats,
  LookupResult,
  MediaItem,
  UserPreferences,
  VocabularyCard,
} from './types/enjoy';
import {
  SEED_COURSES,
  SEED_CRAFT_HISTORY,
  SEED_DAILY_STATS,
  SEED_EBOOKS,
  SEED_MEDIA_LIBRARY,
  SEED_SPEAK_SCENARIOS,
  SEED_VOCABULARY,
} from './data/seedData';
import {
  loadCraftHistory,
  loadDailyStats,
  loadMediaLibrary,
  loadPreferences,
  loadTheme,
  loadVocabulary,
  saveCraftHistory,
  saveDailyStats,
  saveMediaLibrary,
  savePreferences,
  saveTheme,
  saveVocabulary,
} from './services/storage';
import { fetchTtsAudioUrl, requestWordLookup } from './services/api';
import { auth, googleProvider } from './firebase';
import {
  deleteVocabCardFromCloud,
  pullUserCloudSnapshot,
  syncCraftEntryToCloud,
  syncMediaProgressToCloud,
  syncUserProfileToCloud,
  syncVocabCardToCloud,
} from './services/cloudSync';
import { isDueForReview, mergeVocabularyContext } from './engine/sm2';
import { matchesHotkeyEvent, resolveHotkey } from './engine/hotkeys';
import { Sidebar } from './components/layout/Sidebar';
import { HomeView } from './components/home/HomeView';
import { StudioView } from './components/studio/StudioView';
import { LibraryView } from './components/library/LibraryView';
import { CraftView } from './components/craft/CraftView';
import { CoursesReadingView } from './components/courses/CoursesReadingView';
import { VocabularyView } from './components/vocabulary/VocabularyView';
import { SpeakView } from './components/speak/SpeakView';
import { SettingsView } from './components/settings/SettingsView';
import { WordLookupModal } from './components/studio/WordLookupModal';
import { HotkeysModal } from './components/common/HotkeysModal';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [hotkeysModalOpen, setHotkeysModalOpen] = useState(false);

  const [mediaLibrary, setMediaLibrary] = useState<MediaItem[]>(() =>
    loadMediaLibrary(SEED_MEDIA_LIBRARY)
  );
  const [activeMediaId, setActiveMediaId] = useState<string>(
    () => loadMediaLibrary(SEED_MEDIA_LIBRARY)[0]?.id || SEED_MEDIA_LIBRARY[0].id
  );
  const [studioJump, setStudioJump] = useState<{
    mediaId: string;
    segmentIndex: number;
    nonce: number;
  } | null>(null);

  const [vocabulary, setVocabulary] = useState<VocabularyCard[]>(() =>
    loadVocabulary(SEED_VOCABULARY)
  );
  const [craftHistory, setCraftHistory] = useState<CraftHistoryItem[]>(() =>
    loadCraftHistory(SEED_CRAFT_HISTORY)
  );
  const [stats, setStats] = useState<DailyStats>(() =>
    loadDailyStats(SEED_DAILY_STATS)
  );
  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    loadPreferences()
  );
  const [importModalOpen, setImportModalOpen] = useState(false);

  // Firebase Auth & Cloud Sync state
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const cloudProfileReadyRef = useRef<boolean>(false);
  const statsRef = useRef(stats);
  const prefsRef = useRef(preferences);
  const mediaSyncTimerRef = useRef<number | null>(null);

  statsRef.current = stats;
  prefsRef.current = preferences;

  // Global Contextual Word Lookup Modal state
  const [lookupState, setLookupState] = useState<{
    word: string | null;
    contextSentence: string;
    sourceTitle: string;
    mediaId?: string;
    segmentIndex?: number;
    loading: boolean;
    error: string | null;
    result: LookupResult | null;
  }>({
    word: null,
    contextSentence: '',
    sourceTitle: '',
    loading: false,
    error: null,
    result: null,
  });

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  // Persist user data locally
  useEffect(() => {
    saveMediaLibrary(mediaLibrary);
  }, [mediaLibrary]);

  useEffect(() => {
    saveVocabulary(vocabulary);
  }, [vocabulary]);

  useEffect(() => {
    saveCraftHistory(craftHistory);
  }, [craftHistory]);

  useEffect(() => {
    saveDailyStats(stats);
  }, [stats]);

  useEffect(() => {
    savePreferences(preferences);
  }, [preferences]);

  // Firebase Auth observer: establish /users/{uid} profile (Master Gate) & merge cloud snapshot
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setSyncError(null);

      if (!nextUser) {
        cloudProfileReadyRef.current = false;
        setSyncStatus('idle');
        return;
      }

      setSyncStatus('syncing');
      try {
        await syncUserProfileToCloud(nextUser, statsRef.current, prefsRef.current);
        cloudProfileReadyRef.current = true;

        const snapshot = await pullUserCloudSnapshot(nextUser);
        if (snapshot.stats) {
          setStats((prev) => ({
            ...prev,
            goalMinutes: snapshot.stats?.goalMinutes ?? prev.goalMinutes,
            practicedMinutes: Math.max(
              prev.practicedMinutes,
              snapshot.stats?.practicedMinutes ?? 0
            ),
            streakDays: Math.max(prev.streakDays, snapshot.stats?.streakDays ?? 0),
            totalRecordings: Math.max(
              prev.totalRecordings,
              snapshot.stats?.totalRecordings ?? 0
            ),
            totalHours: Math.max(prev.totalHours, snapshot.stats?.totalHours ?? 0),
            reviewedWordsToday: Math.max(
              prev.reviewedWordsToday,
              snapshot.stats?.reviewedWordsToday ?? 0
            ),
          }));
        }

        if (snapshot.preferences) {
          setPreferences((prev) => ({
            ...prev,
            preferredVoice: snapshot.preferences?.preferredVoice || prev.preferredVoice,
            defaultPlaybackRate:
              snapshot.preferences?.defaultPlaybackRate || prev.defaultPlaybackRate,
            lookupLanguage: snapshot.preferences?.lookupLanguage || prev.lookupLanguage,
            uiLocale: snapshot.preferences?.uiLocale || prev.uiLocale,
            showIpaByDefault:
              typeof snapshot.preferences?.showIpaByDefault === 'boolean'
                ? snapshot.preferences.showIpaByDefault
                : prev.showIpaByDefault,
          }));
        }

        if (snapshot.vocabulary.length > 0) {
          setVocabulary((prev) => {
            const byWord = new Map<string, VocabularyCard>();
            for (const c of prev) byWord.set(c.word.toLowerCase(), c);
            for (const cloudCard of snapshot.vocabulary) {
              const key = cloudCard.word.toLowerCase();
              const existing = byWord.get(key);
              if (!existing || cloudCard.repetitions > existing.repetitions) {
                byWord.set(key, cloudCard);
              }
            }
            return Array.from(byWord.values());
          });
        }

        if (Object.keys(snapshot.mediaProgress).length > 0) {
          setMediaLibrary((prev) =>
            prev.map((m) => {
              const cloudProg = snapshot.mediaProgress[m.id];
              if (!cloudProg) return m;
              return {
                ...m,
                lastSegmentIndex: Math.min(
                  cloudProg.lastSegmentIndex,
                  Math.max(0, m.segments.length - 1)
                ),
                lastMode: cloudProg.lastMode,
              };
            })
          );
        }

        setSyncStatus('synced');
        setLastSyncedAt(new Date().toISOString());
      } catch (err) {
        setSyncStatus('error');
        setSyncError(
          err instanceof Error ? err.message : '云端同步初始化失败，当前继续使用本地数据。'
        );
      }
    });

    return () => unsubscribe();
  }, []);

  // Debounced profile & preferences sync to Firestore when signed in
  useEffect(() => {
    if (!user || !cloudProfileReadyRef.current) return;
    const timer = window.setTimeout(() => {
      syncUserProfileToCloud(user, stats, preferences)
        .then(() => {
          setSyncStatus('synced');
          setLastSyncedAt(new Date().toISOString());
        })
        .catch(() => {
          // Non-blocking background sync failure
        });
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [user, stats, preferences]);

  const handleSignInGoogle = async () => {
    setAuthLoading(true);
    setSyncError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code !== 'auth/popup-closed-by-user') {
        setSyncError(
          err instanceof Error ? err.message : 'Google 登录失败，请稍后重试。'
        );
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setSyncError(null);
    try {
      await signOut(auth);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : '退出登录失败');
    }
  };

  const handleManualSync = async () => {
    if (!user) return;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      await syncUserProfileToCloud(user, stats, preferences);
      cloudProfileReadyRef.current = true;
      await Promise.all(vocabulary.slice(0, 40).map((c) => syncVocabCardToCloud(user, c)));
      await Promise.all(craftHistory.slice(0, 15).map((c) => syncCraftEntryToCloud(user, c)));
      await Promise.all(mediaLibrary.slice(0, 15).map((m) => syncMediaProgressToCloud(user, m)));
      setSyncStatus('synced');
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      setSyncStatus('error');
      setSyncError(err instanceof Error ? err.message : '手动同步失败，请稍后重试。');
    }
  };

  // Global keyboard shortcuts (respecting custom hotkey bindings + ? Help modal)
  useEffect(() => {
    const navStudioKey = resolveHotkey('nav.studio', preferences.customHotkeys);
    const navCraftKey = resolveHotkey('nav.craft', preferences.customHotkeys);
    const navSearchKey = resolveHotkey('nav.search', preferences.customHotkeys);
    const helpKey = resolveHotkey('global.help', preferences.customHotkeys);

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditing || e.metaKey || e.ctrlKey || e.altKey) return;

      if (matchesHotkeyEvent(e, helpKey)) {
        e.preventDefault();
        setHotkeysModalOpen((v) => !v);
      } else if (matchesHotkeyEvent(e, navStudioKey)) {
        setActiveTab('studio');
      } else if (matchesHotkeyEvent(e, navCraftKey)) {
        setActiveTab('craft');
      } else if (matchesHotkeyEvent(e, navSearchKey)) {
        e.preventDefault();
        setActiveTab('library');
        window.setTimeout(() => {
          document.getElementById('library-search')?.focus();
        }, 40);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preferences.customHotkeys]);

  const dueVocabCount = useMemo(
    () => vocabulary.filter((c) => isDueForReview(c)).length,
    [vocabulary]
  );

  const activeMedia =
    mediaLibrary.find((m) => m.id === activeMediaId) || mediaLibrary[0];

  const handleOpenStudio = (mediaId: string) => {
    setActiveMediaId(mediaId);
    setStudioJump(null);
    setActiveTab('studio');
  };

  const handleJumpToSource = useCallback(
    (mediaId: string, segmentIndex: number) => {
      const target = mediaLibrary.find((m) => m.id === mediaId);
      if (!target) return;
      setActiveMediaId(target.id);
      setStudioJump({ mediaId: target.id, segmentIndex, nonce: Date.now() });
      setActiveTab('studio');
    },
    [mediaLibrary]
  );

  const handleUpdateMedia = (updated: MediaItem) => {
    setMediaLibrary((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    if (user && cloudProfileReadyRef.current) {
      if (mediaSyncTimerRef.current) window.clearTimeout(mediaSyncTimerRef.current);
      mediaSyncTimerRef.current = window.setTimeout(() => {
        void syncMediaProgressToCloud(user, updated).catch(() => {});
      }, 1500);
    }
  };

  const handleAddMedia = (newItem: MediaItem) => {
    setMediaLibrary((prev) => [newItem, ...prev]);
    setActiveMediaId(newItem.id);
    if (user && cloudProfileReadyRef.current) {
      void syncMediaProgressToCloud(user, newItem).catch(() => {});
    }
  };

  const handleSendToStudio = (newItem: MediaItem) => {
    setMediaLibrary((prev) => [newItem, ...prev]);
    setActiveMediaId(newItem.id);
    setStudioJump(null);
    setActiveTab('studio');
    if (user && cloudProfileReadyRef.current) {
      void syncMediaProgressToCloud(user, newItem).catch(() => {});
    }
  };

  const handleDeleteMedia = (mediaId: string) => {
    setMediaLibrary((prev) => {
      const remaining = prev.filter((m) => m.id !== mediaId);
      if (activeMediaId === mediaId && remaining[0]) {
        setActiveMediaId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleRecordPractice = (minutesDelta: number, recordingDelta: number) => {
    setStats((prev) => ({
      ...prev,
      practicedMinutes: prev.practicedMinutes + minutesDelta,
      totalRecordings: prev.totalRecordings + recordingDelta,
      totalHours: Number((prev.totalHours + minutesDelta / 60).toFixed(2)),
    }));
  };

  const handleLookupWord = async (
    word: string,
    contextSentence: string,
    sourceTitle: string,
    mediaId?: string,
    segmentIndex?: number
  ) => {
    setLookupState({
      word,
      contextSentence,
      sourceTitle,
      mediaId,
      segmentIndex,
      loading: true,
      error: null,
      result: null,
    });

    try {
      const result = await requestWordLookup(
        word,
        contextSentence,
        preferences.lookupLanguage
      );
      setLookupState((prev) => ({
        ...prev,
        loading: false,
        result,
      }));
    } catch (err) {
      setLookupState((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : '语境查词请求失败',
      }));
    }
  };

  const handlePlayLookupPronunciation = async (word: string) => {
    try {
      const url = await fetchTtsAudioUrl(word, preferences.preferredVoice || 'Kore');
      const audio = new Audio(url);
      await audio.play();
    } catch {
      if ('speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(word);
        utter.lang = 'en-US';
        window.speechSynthesis.speak(utter);
      }
    }
  };

  const handleSaveWordToVocab = (result: LookupResult, contextSentence: string) => {
    const existing = vocabulary.find(
      (v) => v.word.toLowerCase() === result.word.toLowerCase()
    );

    if (existing) {
      const merged = mergeVocabularyContext(existing, {
        sentence: contextSentence,
        sourceTitle: lookupState.sourceTitle || 'Enjoy 工作室',
        mediaId: lookupState.mediaId,
        segmentIndex: lookupState.segmentIndex,
      });
      setVocabulary((prev) => prev.map((c) => (c.id === existing.id ? merged : c)));
      if (user && cloudProfileReadyRef.current) {
        void syncVocabCardToCloud(user, merged).catch(() => {});
      }
      return;
    }

    const now = new Date().toISOString();
    const newCard: VocabularyCard = {
      id: `voc-${Date.now()}`,
      word: result.word,
      ipa: result.ipa,
      partOfSpeech: result.partOfSpeech,
      meaningZh: result.meaningZh,
      meaningEn: result.meaningEn,
      contextSentence,
      sourceTitle: lookupState.sourceTitle || 'Enjoy 工作室',
      sourceMediaId: lookupState.mediaId,
      sourceSegmentIndex: lookupState.segmentIndex,
      contexts: [
        {
          sentence: contextSentence,
          sourceTitle: lookupState.sourceTitle || 'Enjoy 工作室',
          mediaId: lookupState.mediaId,
          segmentIndex: lookupState.segmentIndex,
          addedAt: now,
        },
      ],
      collocations: result.collocations || [],
      createdAt: now,
      repetitions: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      nextReviewAt: now,
    };
    setVocabulary((prev) => [newCard, ...prev]);
    if (user && cloudProfileReadyRef.current) {
      void syncVocabCardToCloud(user, newCard).catch(() => {});
    }
  };

  const handleAddManualCard = (card: VocabularyCard) => {
    const existing = vocabulary.find(
      (v) => v.word.toLowerCase() === card.word.toLowerCase()
    );
    if (existing) {
      const merged = mergeVocabularyContext(existing, {
        sentence: card.contextSentence,
        sourceTitle: card.sourceTitle,
      });
      setVocabulary((prev) => prev.map((c) => (c.id === existing.id ? merged : c)));
      if (user && cloudProfileReadyRef.current) {
        void syncVocabCardToCloud(user, merged).catch(() => {});
      }
      return;
    }

    setVocabulary((prev) => [card, ...prev]);
    if (user && cloudProfileReadyRef.current) {
      void syncVocabCardToCloud(user, card).catch(() => {});
    }
  };

  const existingLookupCard = useMemo(() => {
    if (!lookupState.result) return null;
    return (
      vocabulary.find(
        (v) => v.word.toLowerCase() === lookupState.result!.word.toLowerCase()
      ) || null
    );
  }, [lookupState.result, vocabulary]);

  const isLookupAlreadySaved = Boolean(existingLookupCard);
  const canAppendLookupContext = useMemo(() => {
    if (!existingLookupCard || !lookupState.contextSentence.trim()) return false;
    const incoming = lookupState.contextSentence.trim().toLowerCase();
    const existingList = existingLookupCard.contexts?.length
      ? existingLookupCard.contexts.map((c) => c.sentence.trim().toLowerCase())
      : [existingLookupCard.contextSentence.trim().toLowerCase()];
    return !existingList.includes(incoming);
  }, [existingLookupCard, lookupState.contextSentence]);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#FAFAFC] dark:bg-[#0B0D14] text-slate-900 dark:text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        dueVocabCount={dueVocabCount}
        stats={stats}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        mobileOpen={mobileNavOpen}
        onSetMobileOpen={setMobileNavOpen}
        user={user}
        onOpenHotkeys={() => setHotkeysModalOpen(true)}
        customHotkeys={preferences.customHotkeys}
      />

      <main className="flex-1 min-w-0">
        {activeTab === 'home' && (
          <HomeView
            mediaLibrary={mediaLibrary}
            stats={stats}
            dueVocabCount={dueVocabCount}
            onOpenStudio={handleOpenStudio}
            onNavigate={setActiveTab}
            onOpenImport={() => {
              setActiveTab('library');
              setImportModalOpen(true);
            }}
          />
        )}

        {activeTab === 'studio' && activeMedia && (
          <StudioView
            key={`${activeMedia.id}-${studioJump?.nonce ?? 0}`}
            media={activeMedia}
            preferences={preferences}
            initialSegmentIndex={
              studioJump && studioJump.mediaId === activeMedia.id
                ? studioJump.segmentIndex
                : undefined
            }
            onUpdateMedia={handleUpdateMedia}
            onBackToLibrary={() => setActiveTab('library')}
            onLookupWord={handleLookupWord}
            onRecordPractice={handleRecordPractice}
          />
        )}

        {activeTab === 'library' && (
          <LibraryView
            mediaLibrary={mediaLibrary}
            onOpenStudio={handleOpenStudio}
            onAddMedia={handleAddMedia}
            onDeleteMedia={handleDeleteMedia}
            importModalOpen={importModalOpen}
            onSetImportModalOpen={setImportModalOpen}
          />
        )}

        {activeTab === 'craft' && (
          <CraftView
            history={craftHistory}
            preferences={preferences}
            onAddHistory={(item) => {
              setCraftHistory((prev) => [item, ...prev]);
              if (user && cloudProfileReadyRef.current) {
                void syncCraftEntryToCloud(user, item).catch(() => {});
              }
            }}
            onSendToStudio={handleSendToStudio}
            onLookupWord={handleLookupWord}
          />
        )}

        {activeTab === 'courses' && (
          <CoursesReadingView
            courses={SEED_COURSES}
            ebooks={SEED_EBOOKS}
            onSendToStudio={handleSendToStudio}
            onLookupWord={handleLookupWord}
          />
        )}

        {activeTab === 'vocabulary' && (
          <VocabularyView
            cards={vocabulary}
            lookupLanguage={preferences.lookupLanguage}
            preferredVoice={preferences.preferredVoice}
            onReviewCard={(id, updated) => {
              setVocabulary((prev) => prev.map((c) => (c.id === id ? updated : c)));
              setStats((prev) => ({
                ...prev,
                reviewedWordsToday: prev.reviewedWordsToday + 1,
              }));
              if (user && cloudProfileReadyRef.current) {
                void syncVocabCardToCloud(user, updated).catch(() => {});
              }
            }}
            onDeleteCard={(id) => {
              setVocabulary((prev) => prev.filter((c) => c.id !== id));
              if (user && cloudProfileReadyRef.current) {
                void deleteVocabCardFromCloud(user, id).catch(() => {});
              }
            }}
            onAddManualCard={handleAddManualCard}
            onJumpToSource={handleJumpToSource}
          />
        )}

        {activeTab === 'speak' && (
          <SpeakView
            scenarios={SEED_SPEAK_SCENARIOS}
            onSendToStudio={handleSendToStudio}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            user={user}
            authLoading={authLoading}
            syncStatus={syncStatus}
            lastSyncedAt={lastSyncedAt}
            syncError={syncError}
            onSignInGoogle={handleSignInGoogle}
            onSignOut={handleSignOut}
            onManualSync={handleManualSync}
            stats={stats}
            onUpdateGoalMinutes={(minutes) =>
              setStats((prev) => ({ ...prev, goalMinutes: minutes }))
            }
            preferences={preferences}
            onUpdatePreferences={setPreferences}
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          />
        )}
      </main>

      <WordLookupModal
        word={lookupState.word}
        contextSentence={lookupState.contextSentence}
        loading={lookupState.loading}
        error={lookupState.error}
        result={lookupState.result}
        alreadySaved={isLookupAlreadySaved}
        canAppendContext={canAppendLookupContext}
        onClose={() =>
          setLookupState((prev) => ({ ...prev, word: null, result: null, error: null }))
        }
        onPlayPronunciation={handlePlayLookupPronunciation}
        onSaveWord={handleSaveWordToVocab}
      />

      <HotkeysModal
        open={hotkeysModalOpen}
        onClose={() => setHotkeysModalOpen(false)}
        customHotkeys={preferences.customHotkeys}
        onOpenSettings={() => setActiveTab('settings')}
      />
    </div>
  );
}
