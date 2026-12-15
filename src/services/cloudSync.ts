import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CraftHistoryItem,
  DailyStats,
  MediaItem,
  UserPreferences,
  VocabularyCard,
} from '../types/enjoy';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function clampStr(val: string | undefined, maxLen: number): string {
  return (val || '').slice(0, maxLen);
}

function clampNum(val: number | undefined, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

export interface CloudUserSnapshot {
  stats?: Partial<DailyStats>;
  preferences?: Partial<UserPreferences>;
  vocabulary: VocabularyCard[];
  crafts: CraftHistoryItem[];
  mediaProgress: Record<
    string,
    { lastSegmentIndex: number; lastMode: MediaItem['lastMode'] }
  >;
}

/**
 * Ensures /users/{uid} exists (required by Master Gate in firestore.rules)
 * and updates stats + preferences using serverTimestamp().
 */
export async function syncUserProfileToCloud(
  user: User,
  stats: DailyStats,
  prefs: UserPreferences
): Promise<void> {
  const uid = sanitizeId(user.uid);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  const mutableFields = {
    displayName: clampStr(user.displayName || user.email || 'Enjoy Learner', 100),
    photoUrl: clampStr(user.photoURL || '', 500),
    goalMinutes: clampNum(stats.goalMinutes, 1, 600, 20),
    practicedMinutes: clampNum(stats.practicedMinutes, 0, 10000, 0),
    streakDays: clampNum(stats.streakDays, 0, 10000, 0),
    totalRecordings: clampNum(stats.totalRecordings, 0, 100000, 0),
    totalHours: clampNum(stats.totalHours, 0, 100000, 0),
    reviewedWordsToday: clampNum(stats.reviewedWordsToday, 0, 10000, 0),
    preferredVoice: clampStr(prefs.preferredVoice || 'Kore', 32),
    defaultPlaybackRate: clampNum(prefs.defaultPlaybackRate, 0.5, 2.0, 1.0),
    lookupLanguage: clampStr(prefs.lookupLanguage || 'zh-CN', 16),
    uiLocale: clampStr(prefs.uiLocale || 'zh-CN', 16),
    showIpaByDefault: Boolean(prefs.showIpaByDefault),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutableFields);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncVocabCardToCloud(
  user: User,
  card: VocabularyCard
): Promise<void> {
  const uid = sanitizeId(user.uid);
  const cardId = sanitizeId(card.id);
  const path = `users/${uid}/vocabulary/${cardId}`;
  const ref = doc(db, 'users', uid, 'vocabulary', cardId);

  const safeCollocations = (card.collocations || [])
    .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    .slice(0, 10)
    .map((c) => c.slice(0, 120));

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        word: clampStr(card.word || 'word', 120),
        ipa: clampStr(card.ipa, 120),
        partOfSpeech: clampStr(card.partOfSpeech, 40),
        meaningZh: clampStr(card.meaningZh, 400),
        meaningEn: clampStr(card.meaningEn, 400),
        contextSentence: clampStr(card.contextSentence, 600),
        contextTranslation: clampStr(card.contextTranslation, 600),
        sourceTitle: clampStr(card.sourceTitle, 160),
        sourceMediaId: clampStr(card.sourceMediaId, 128),
        sourceSegmentIndex: clampNum(card.sourceSegmentIndex, 0, 10000, 0),
        collocations: safeCollocations,
        contextsCount: clampNum(card.contexts?.length || 1, 0, 50, 1),
        repetitions: clampNum(card.repetitions, 0, 1000, 0),
        intervalDays: clampNum(card.intervalDays, 0, 3650, 0),
        easeFactor: clampNum(card.easeFactor, 1.3, 5.0, 2.5),
        nextReviewAt: clampStr(card.nextReviewAt, 64),
        lastReviewedAt: clampStr(card.lastReviewedAt || '', 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        repetitions: clampNum(card.repetitions, 0, 1000, 0),
        intervalDays: clampNum(card.intervalDays, 0, 3650, 0),
        easeFactor: clampNum(card.easeFactor, 1.3, 5.0, 2.5),
        nextReviewAt: clampStr(card.nextReviewAt, 64),
        lastReviewedAt: clampStr(card.lastReviewedAt || '', 64),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteVocabCardFromCloud(
  user: User,
  cardId: string
): Promise<void> {
  const uid = sanitizeId(user.uid);
  const safeId = sanitizeId(cardId);
  const path = `users/${uid}/vocabulary/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'vocabulary', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncCraftEntryToCloud(
  user: User,
  item: CraftHistoryItem
): Promise<void> {
  const uid = sanitizeId(user.uid);
  const craftId = sanitizeId(item.id);
  const path = `users/${uid}/crafts/${craftId}`;
  const ref = doc(db, 'users', uid, 'crafts', craftId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        sourceText: clampStr(item.sourceText || 'expression', 1000),
        selectedStyle: item.selectedStyle,
        naturalEnglish: clampStr(item.variants.natural?.english, 1500),
        casualEnglish: clampStr(item.variants.casual?.english, 1500),
        formalEnglish: clampStr(item.variants.formal?.english, 1500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        selectedStyle: item.selectedStyle,
        naturalEnglish: clampStr(item.variants.natural?.english, 1500),
        casualEnglish: clampStr(item.variants.casual?.english, 1500),
        formalEnglish: clampStr(item.variants.formal?.english, 1500),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncMediaProgressToCloud(
  user: User,
  media: MediaItem
): Promise<void> {
  const uid = sanitizeId(user.uid);
  const mediaId = sanitizeId(media.id);
  const path = `users/${uid}/mediaProgress/${mediaId}`;
  const ref = doc(db, 'users', uid, 'mediaProgress', mediaId);

  const scores = media.segments.flatMap(
    (s) => s.assessments?.map((a) => a.pronunciationScore) || []
  );
  const bestScore = scores.length > 0 ? Math.max(...scores) : 0;
  const assessedCount = media.segments.filter((s) => (s.assessments?.length || 0) > 0).length;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        title: clampStr(media.title || 'Media', 200),
        sourceLabel: clampStr(media.sourceLabel, 64),
        kind: media.kind,
        lastSegmentIndex: clampNum(media.lastSegmentIndex, 0, 10000, 0),
        lastMode: media.lastMode || 'shadowing',
        bestScore: clampNum(bestScore, 0, 100, 0),
        assessedCount: clampNum(assessedCount, 0, 10000, 0),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: clampStr(media.title || 'Media', 200),
        lastSegmentIndex: clampNum(media.lastSegmentIndex, 0, 10000, 0),
        lastMode: media.lastMode || 'shadowing',
        bestScore: clampNum(bestScore, 0, 100, 0),
        assessedCount: clampNum(assessedCount, 0, 10000, 0),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Pulls the authenticated user's profile, vocabulary, craft entries, and media progress from Firestore.
 * Uses bounded queries (limit <= 100) and explicit ownerId filter matching firestore.rules allow list.
 */
export async function pullUserCloudSnapshot(user: User): Promise<CloudUserSnapshot> {
  const uid = sanitizeId(user.uid);
  const result: CloudUserSnapshot = {
    vocabulary: [],
    crafts: [],
    mediaProgress: {},
  };

  try {
    const profileSnap = await getDoc(doc(db, 'users', uid));
    if (profileSnap.exists()) {
      const d = profileSnap.data();
      result.stats = {
        goalMinutes: typeof d.goalMinutes === 'number' ? d.goalMinutes : undefined,
        practicedMinutes: typeof d.practicedMinutes === 'number' ? d.practicedMinutes : undefined,
        streakDays: typeof d.streakDays === 'number' ? d.streakDays : undefined,
        totalRecordings: typeof d.totalRecordings === 'number' ? d.totalRecordings : undefined,
        totalHours: typeof d.totalHours === 'number' ? d.totalHours : undefined,
        reviewedWordsToday:
          typeof d.reviewedWordsToday === 'number' ? d.reviewedWordsToday : undefined,
      };
      result.preferences = {
        preferredVoice: d.preferredVoice,
        defaultPlaybackRate: d.defaultPlaybackRate,
        lookupLanguage: d.lookupLanguage,
        uiLocale: d.uiLocale,
        showIpaByDefault: d.showIpaByDefault,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  try {
    const vocabQ = query(
      collection(db, 'users', uid, 'vocabulary'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const vocabSnap = await getDocs(vocabQ);
    vocabSnap.forEach((docSnap) => {
      const d = docSnap.data();
      result.vocabulary.push({
        id: docSnap.id,
        word: String(d.word || ''),
        ipa: String(d.ipa || ''),
        partOfSpeech: String(d.partOfSpeech || ''),
        meaningZh: String(d.meaningZh || ''),
        meaningEn: String(d.meaningEn || ''),
        contextSentence: String(d.contextSentence || ''),
        contextTranslation: d.contextTranslation ? String(d.contextTranslation) : undefined,
        sourceTitle: String(d.sourceTitle || 'Enjoy Cloud'),
        sourceMediaId: d.sourceMediaId ? String(d.sourceMediaId) : undefined,
        sourceSegmentIndex:
          typeof d.sourceSegmentIndex === 'number' ? d.sourceSegmentIndex : undefined,
        collocations: Array.isArray(d.collocations) ? d.collocations.map(String) : [],
        createdAt: new Date().toISOString(),
        repetitions: Number(d.repetitions || 0),
        intervalDays: Number(d.intervalDays || 0),
        easeFactor: Number(d.easeFactor || 2.5),
        nextReviewAt: String(d.nextReviewAt || new Date().toISOString()),
        lastReviewedAt: d.lastReviewedAt ? String(d.lastReviewedAt) : undefined,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/vocabulary`);
  }

  try {
    const progressQ = query(
      collection(db, 'users', uid, 'mediaProgress'),
      where('ownerId', '==', uid),
      limit(60)
    );
    const progressSnap = await getDocs(progressQ);
    progressSnap.forEach((docSnap) => {
      const d = docSnap.data();
      result.mediaProgress[docSnap.id] = {
        lastSegmentIndex: Number(d.lastSegmentIndex || 0),
        lastMode:
          d.lastMode === 'listen' || d.lastMode === 'dictation' ? d.lastMode : 'shadowing',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/mediaProgress`);
  }

  return result;
}
