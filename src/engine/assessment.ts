import type { PronunciationAssessment, SentenceSegment } from '../types/enjoy';

export interface ScoreBand {
  tier: 'excellent' | 'good' | 'fair' | 'needs_work';
  labelZh: string;
  labelEn: string;
  textClass: string;
  bgClass: string;
  ringColor: string;
}

/**
 * Maps a numeric 0–100 pronunciation score to dual-coded semantic tier + explicit label.
 * Never relies on hue alone.
 */
export function getScoreBand(score: number): ScoreBand {
  if (score >= 85) {
    return {
      tier: 'excellent',
      labelZh: '优秀',
      labelEn: 'Excellent',
      textClass: 'text-emerald-700 dark:text-emerald-300',
      bgClass: 'bg-emerald-500/12 border-emerald-500/30',
      ringColor: '#059669',
    };
  }
  if (score >= 70) {
    return {
      tier: 'good',
      labelZh: '良好',
      labelEn: 'Good',
      textClass: 'text-sky-700 dark:text-sky-300',
      bgClass: 'bg-sky-500/12 border-sky-500/30',
      ringColor: '#0284C7',
    };
  }
  if (score >= 55) {
    return {
      tier: 'fair',
      labelZh: '一般',
      labelEn: 'Fair',
      textClass: 'text-amber-700 dark:text-amber-300',
      bgClass: 'bg-amber-500/12 border-amber-500/30',
      ringColor: '#D97706',
    };
  }
  return {
    tier: 'needs_work',
    labelZh: '待加强',
    labelEn: 'Needs Work',
    textClass: 'text-rose-700 dark:text-rose-300',
    bgClass: 'bg-rose-500/12 border-rose-500/30',
    ringColor: '#E11D48',
  };
}

/**
 * Computes score delta compared to the previous attempt on the same segment.
 */
export function computeAttemptDelta(
  assessments: PronunciationAssessment[],
  currentIndex: number
): number | null {
  if (currentIndex <= 0 || currentIndex >= assessments.length) return null;
  const current = assessments[currentIndex];
  const previous = assessments[currentIndex - 1];
  return Math.round(current.pronunciationScore - previous.pronunciationScore);
}

/**
 * Enjoy Echo signature feature: merge consecutive sentences (`+` / `−`) into a combined loop range.
 */
export function mergeSentenceRange(
  segments: SentenceSegment[],
  startIndex: number,
  spanCount: number
): {
  startIndex: number;
  endIndex: number;
  count: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  combinedText: string;
  combinedTranslation: string;
  includedSegments: SentenceSegment[];
} {
  if (segments.length === 0) {
    return {
      startIndex: 0,
      endIndex: 0,
      count: 0,
      startSec: 0,
      endSec: 0,
      durationSec: 0,
      combinedText: '',
      combinedTranslation: '',
      includedSegments: [],
    };
  }

  const clampedStart = Math.max(0, Math.min(startIndex, segments.length - 1));
  const clampedSpan = Math.max(1, Math.min(spanCount, segments.length - clampedStart));
  const endIndex = clampedStart + clampedSpan - 1;
  const includedSegments = segments.slice(clampedStart, endIndex + 1);

  const startSec = includedSegments[0].startSec;
  const endSec = includedSegments[includedSegments.length - 1].endSec;

  return {
    startIndex: clampedStart,
    endIndex,
    count: includedSegments.length,
    startSec,
    endSec,
    durationSec: Number(Math.max(0.1, endSec - startSec).toFixed(1)),
    combinedText: includedSegments.map((s) => s.text).join(' '),
    combinedTranslation: includedSegments
      .map((s) => s.translation)
      .filter(Boolean)
      .join(' '),
    includedSegments,
  };
}

export function formatTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function parseSrtTimeToSeconds(timecode: string): number {
  const match = timecode.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
  if (!match) return 0;
  const [, h, m, s, ms] = match;
  return Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms.padEnd(3, '0')) / 1000;
}

/**
 * Parses standard .srt or .vtt subtitle text into timed Enjoy SentenceSegments.
 */
export function parseSrtToSegments(srtContent: string, idPrefix = 'seg'): SentenceSegment[] {
  const normalized = srtContent.replace(/\r\n/g, '\n').replace(/^WEBVTT\s*\n+/, '').trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const segments: SentenceSegment[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const timeLineIdx = lines.findIndex((line) => line.includes('-->'));
    if (timeLineIdx === -1) continue;

    const [rawStart, rawEnd] = lines[timeLineIdx].split('-->').map((part) => part.trim());
    const startSec = parseSrtTimeToSeconds(rawStart);
    const endSec = parseSrtTimeToSeconds(rawEnd.split(/\s+/)[0]);
    const textLines = lines
      .slice(timeLineIdx + 1)
      .map((line) => line.replace(/<[^>]+>/g, '').trim())
      .filter(Boolean);

    if (textLines.length === 0) continue;

    // Support bilingual SRT blocks (line 1 EN, line 2 ZH if CJK detected)
    const hasCjkSecondLine =
      textLines.length >= 2 && /[\u4e00-\u9fff]/.test(textLines[textLines.length - 1]);
    const text = hasCjkSecondLine ? textLines.slice(0, -1).join(' ') : textLines.join(' ');
    const translation = hasCjkSecondLine ? textLines[textLines.length - 1] : '';

    segments.push({
      id: `${idPrefix}-${segments.length + 1}`,
      index: segments.length,
      startSec: Number(startSec.toFixed(2)),
      endSec: Number(Math.max(startSec + 0.5, endSec).toFixed(2)),
      text,
      translation,
    });
  }

  return segments;
}

/**
 * Splits plain English text (e.g. from Craft or Paste Import) into timed SentenceSegments.
 */
export function splitTextIntoSegments(
  englishText: string,
  chineseTranslation = '',
  idPrefix = 'seg'
): SentenceSegment[] {
  const sentences = englishText
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const zhParts = chineseTranslation
    .trim()
    .split(/(?<=[。！？])\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  let cursor = 0;
  return sentences.map((text, index) => {
    const wordCount = text.split(/\s+/).length;
    const estDuration = Number(Math.max(2.2, wordCount * 0.42).toFixed(1));
    const startSec = Number(cursor.toFixed(1));
    const endSec = Number((cursor + estDuration).toFixed(1));
    cursor = endSec + 0.3;

    return {
      id: `${idPrefix}-${index + 1}`,
      index,
      startSec,
      endSec,
      text,
      translation: zhParts[index] || (sentences.length === 1 ? chineseTranslation : ''),
    };
  });
}
