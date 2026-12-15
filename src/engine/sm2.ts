import type { ReviewRating, VocabularyCard } from '../types/enjoy';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface Sm2ScheduleResult {
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  nextReviewAt: string;
  lastReviewedAt: string;
}

/**
 * Pure SM-2 Spaced Repetition scheduler aligned with Enjoy's 4-level review ratings:
 * - again (不认识): resets repetitions to 0, schedules 10 minutes / same-day re-review (intervalDays = 0)
 * - hard (模糊): slow growth, slight ease penalty
 * - good (认识): standard SM-2 progression (1d -> 6d -> interval * EF)
 * - easy (很熟): accelerated interval with ease boost
 */
export function calculateNextReview(
  card: Pick<VocabularyCard, 'repetitions' | 'intervalDays' | 'easeFactor'>,
  rating: ReviewRating,
  now: Date = new Date()
): Sm2ScheduleResult {
  const qualityMap: Record<ReviewRating, number> = {
    again: 1,
    hard: 3,
    good: 4,
    easy: 5,
  };
  const q = qualityMap[rating];

  let repetitions = card.repetitions;
  let intervalDays = card.intervalDays;
  let easeFactor = card.easeFactor || 2.5;

  if (rating === 'again') {
    repetitions = 0;
    intervalDays = 0;
    easeFactor = Math.max(1.3, Number((easeFactor - 0.2).toFixed(2)));
  } else {
    const updatedEf = easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
    easeFactor = Math.max(1.3, Number(updatedEf.toFixed(2)));

    if (repetitions === 0) {
      intervalDays = rating === 'easy' ? 4 : rating === 'hard' ? 1 : 1;
    } else if (repetitions === 1) {
      intervalDays = rating === 'easy' ? 8 : rating === 'hard' ? 3 : 6;
    } else {
      const multiplier = rating === 'hard' ? 1.2 : rating === 'easy' ? easeFactor * 1.3 : easeFactor;
      intervalDays = Math.max(1, Math.round(intervalDays * multiplier));
    }
    repetitions += 1;
  }

  const nextMs =
    intervalDays === 0
      ? now.getTime() + 10 * 60 * 1000
      : now.getTime() + intervalDays * DAY_MS;

  return {
    repetitions,
    intervalDays,
    easeFactor,
    nextReviewAt: new Date(nextMs).toISOString(),
    lastReviewedAt: now.toISOString(),
  };
}

export function isDueForReview(
  card: Pick<VocabularyCard, 'nextReviewAt'>,
  now: Date = new Date()
): boolean {
  const dueTs = Date.parse(card.nextReviewAt);
  if (Number.isNaN(dueTs)) return true;
  return dueTs <= now.getTime();
}

export function previewIntervalLabel(
  card: Pick<VocabularyCard, 'repetitions' | 'intervalDays' | 'easeFactor'>,
  rating: ReviewRating
): string {
  const next = calculateNextReview(card, rating);
  if (next.intervalDays === 0) return '10 分钟后';
  if (next.intervalDays === 1) return '1 天后';
  if (next.intervalDays < 30) return `${next.intervalDays} 天后`;
  const months = Math.round(next.intervalDays / 30);
  return `${months} 个月后`;
}

function escapeTsvField(value: string): string {
  return value.replace(/\t/g, ' ').replace(/\r?\n/g, ' <br> ').trim();
}

/**
 * Exports Enjoy vocabulary deck to Anki-compatible UTF-8 TSV format.
 */
export function exportVocabularyToAnkiTsv(cards: VocabularyCard[]): string {
  const header = '#separator:tab\n#html:true\n#columns:Front\tBack\tTags';
  const rows = cards.map((card) => {
    const front = `${card.word}${card.ipa ? ` [${card.ipa}]` : ''}`;
    const back = [
      `${card.partOfSpeech ? `(${card.partOfSpeech}) ` : ''}${card.meaningZh}`,
      card.meaningEn ? `EN: ${card.meaningEn}` : '',
      card.contextSentence ? `Example: "${card.contextSentence}"` : '',
    ]
      .filter(Boolean)
      .join(' <br> ');
    const tag = `enjoy ${card.sourceTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`.trim();
    return `${escapeTsvField(front)}\t${escapeTsvField(back)}\t${escapeTsvField(tag)}`;
  });

  return [header, ...rows].join('\n');
}

function escapeCsvCell(value: string): string {
  const cleaned = value.replace(/\r?\n/g, ' ').trim();
  if (/[",]/.test(cleaned)) {
    return `"${cleaned.replace(/"/g, '""')}"`;
  }
  return cleaned;
}

/**
 * Exports Enjoy vocabulary deck to standard Anki CSV (matching Enjoy Player).
 */
export function exportVocabularyToAnkiCsv(cards: VocabularyCard[]): string {
  const header = 'Front,Back,Context,Tags';
  const rows = cards.map((card) => {
    const front = `${card.word}${card.ipa ? ` ${card.ipa}` : ''}`;
    const back = [
      card.partOfSpeech ? `(${card.partOfSpeech})` : '',
      card.meaningZh,
      card.meaningEn ? `— ${card.meaningEn}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const contexts =
      card.contexts && card.contexts.length > 0
        ? card.contexts.map((c) => c.sentence).join(' | ')
        : card.contextSentence;
    const tag = `enjoy_${card.sourceTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`.replace(
      /_+$/,
      ''
    );
    return [front, back, contexts, tag].map(escapeCsvCell).join(',');
  });
  return [header, ...rows].join('\n');
}

/**
 * Merges a new contextual occurrence onto an existing vocabulary card without duplicates.
 */
export function mergeVocabularyContext(
  card: VocabularyCard,
  newCtx: {
    sentence: string;
    translation?: string;
    sourceTitle: string;
    mediaId?: string;
    segmentIndex?: number;
  }
): VocabularyCard {
  const existingContexts =
    card.contexts && card.contexts.length > 0
      ? card.contexts
      : card.contextSentence
      ? [
          {
            sentence: card.contextSentence,
            translation: card.contextTranslation,
            sourceTitle: card.sourceTitle,
            mediaId: card.sourceMediaId,
            segmentIndex: card.sourceSegmentIndex,
            addedAt: card.createdAt,
          },
        ]
      : [];

  const normalizedIncoming = newCtx.sentence.trim().toLowerCase();
  const alreadyPresent =
    !normalizedIncoming ||
    existingContexts.some((c) => c.sentence.trim().toLowerCase() === normalizedIncoming);

  if (alreadyPresent) {
    return {
      ...card,
      contexts: existingContexts,
    };
  }

  return {
    ...card,
    contextSentence: card.contextSentence || newCtx.sentence,
    sourceMediaId: card.sourceMediaId || newCtx.mediaId,
    sourceSegmentIndex:
      typeof card.sourceSegmentIndex === 'number'
        ? card.sourceSegmentIndex
        : newCtx.segmentIndex,
    contexts: [
      ...existingContexts,
      {
        ...newCtx,
        addedAt: new Date().toISOString(),
      },
    ],
  };
}

export function getVocabMasteryStats(
  cards: VocabularyCard[],
  now: Date = new Date()
): {
  total: number;
  due: number;
  fresh: number;
  learning: number;
  mastered: number;
} {
  let due = 0;
  let fresh = 0;
  let learning = 0;
  let mastered = 0;

  for (const card of cards) {
    if (isDueForReview(card, now)) due += 1;
    if (card.repetitions === 0) {
      fresh += 1;
    } else if (card.intervalDays >= 14) {
      mastered += 1;
    } else {
      learning += 1;
    }
  }

  return {
    total: cards.length,
    due,
    fresh,
    learning,
    mastered,
  };
}

