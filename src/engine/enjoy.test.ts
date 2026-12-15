import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateNextReview,
  exportVocabularyToAnkiCsv,
  exportVocabularyToAnkiTsv,
  getVocabMasteryStats,
  isDueForReview,
  mergeVocabularyContext,
} from './sm2';
import {
  computeDictationProgress,
  diffVoiceRetell,
  evaluateDictationInput,
  revealNextHint,
  tokenizeSentence,
} from './dictation';
import {
  computeAttemptDelta,
  formatTimestamp,
  getScoreBand,
  mergeSentenceRange,
  parseSrtToSegments,
  splitTextIntoSegments,
} from './assessment';
import {
  formatHotkeyLabel,
  matchesHotkeyEvent,
  resolveHotkey,
} from './hotkeys';
import { lookupInlineIpa } from './ipa';
import type { PronunciationAssessment, SentenceSegment, VocabularyCard } from '../types/enjoy';

test('SM-2 scheduler handles again, good, and easy ratings accurately', () => {
  const baseDate = new Date('2026-12-15T00:00:00.000Z');
  const freshCard = { repetitions: 0, intervalDays: 0, easeFactor: 2.5 };

  const good1 = calculateNextReview(freshCard, 'good', baseDate);
  assert.equal(good1.repetitions, 1);
  assert.equal(good1.intervalDays, 1);

  const good2 = calculateNextReview(good1, 'good', baseDate);
  assert.equal(good2.repetitions, 2);
  assert.equal(good2.intervalDays, 6);

  const again = calculateNextReview(good2, 'again', baseDate);
  assert.equal(again.repetitions, 0);
  assert.equal(again.intervalDays, 0);
  assert.ok(again.easeFactor < good2.easeFactor);

  const easy = calculateNextReview(freshCard, 'easy', baseDate);
  assert.equal(easy.intervalDays, 4);
  assert.ok(easy.easeFactor >= 2.5);
});

test('isDueForReview checks timestamps against current time', () => {
  const now = new Date('2026-12-15T12:00:00.000Z');
  assert.equal(isDueForReview({ nextReviewAt: '2026-12-15T11:59:00.000Z' }, now), true);
  assert.equal(isDueForReview({ nextReviewAt: '2026-12-16T12:00:00.000Z' }, now), false);
});

test('Anki TSV and CSV exports format headers, contexts, and escape special characters', () => {
  const cards: VocabularyCard[] = [
    {
      id: 'v1',
      word: 'wiped out',
      ipa: '/waɪpt aʊt/',
      partOfSpeech: 'phrase',
      meaningZh: '累垮了，精疲力尽',
      meaningEn: 'extremely tired',
      contextSentence: "I'm completely wiped out, honestly.",
      sourceTitle: 'Craft Daily',
      collocations: ['completely wiped out'],
      createdAt: '2026-12-15T00:00:00.000Z',
      repetitions: 1,
      intervalDays: 1,
      easeFactor: 2.5,
      nextReviewAt: '2026-12-16T00:00:00.000Z',
    },
  ];
  const tsv = exportVocabularyToAnkiTsv(cards);
  assert.ok(tsv.startsWith('#separator:tab'));
  assert.ok(tsv.includes('wiped out [/waɪpt aʊt/]\t'));
  assert.ok(tsv.includes('enjoy craft_daily'));

  const csv = exportVocabularyToAnkiCsv(cards);
  assert.ok(csv.startsWith('Front,Back,Context,Tags'));
  assert.ok(csv.includes('"I\'m completely wiped out, honestly."'));
  assert.ok(csv.includes('enjoy_craft_daily'));
});

test('mergeVocabularyContext appends unique contexts and deduplicates identical sentences', () => {
  const baseCard: VocabularyCard = {
    id: 'v2',
    word: 'glitch',
    ipa: '/ɡlɪtʃ/',
    partOfSpeech: 'n.',
    meaningZh: '小故障',
    meaningEn: 'a minor malfunction',
    contextSentence: 'Sorry, my audio had a quick glitch.',
    sourceTitle: 'Standup',
    sourceMediaId: 'media-1',
    sourceSegmentIndex: 2,
    collocations: [],
    createdAt: '2026-12-15T00:00:00.000Z',
    repetitions: 0,
    intervalDays: 0,
    easeFactor: 2.5,
    nextReviewAt: '2026-12-15T00:00:00.000Z',
  };

  const appended = mergeVocabularyContext(baseCard, {
    sentence: 'There was a small glitch in the payment system.',
    sourceTitle: 'Podcast Ep. 4',
    mediaId: 'media-2',
    segmentIndex: 5,
  });
  assert.equal(appended.contexts?.length, 2);

  // Duplicate context should not be added twice
  const deduped = mergeVocabularyContext(appended, {
    sentence: '  there was a small glitch in the payment system. ',
    sourceTitle: 'Podcast Ep. 4',
  });
  assert.equal(deduped.contexts?.length, 2);
});

test('getVocabMasteryStats counts due, fresh, learning, and mastered tiers accurately', () => {
  const now = new Date('2026-12-15T12:00:00.000Z');
  const cards: VocabularyCard[] = [
    {
      id: '1',
      word: 'fresh',
      ipa: '',
      partOfSpeech: 'adj.',
      meaningZh: '新鲜',
      meaningEn: 'fresh',
      contextSentence: 'Fresh air.',
      sourceTitle: 'Test',
      collocations: [],
      createdAt: now.toISOString(),
      repetitions: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      nextReviewAt: '2026-12-15T10:00:00.000Z',
    },
    {
      id: '2',
      word: 'learning',
      ipa: '',
      partOfSpeech: 'v.',
      meaningZh: '学习',
      meaningEn: 'learning',
      contextSentence: 'Keep learning.',
      sourceTitle: 'Test',
      collocations: [],
      createdAt: now.toISOString(),
      repetitions: 2,
      intervalDays: 6,
      easeFactor: 2.5,
      nextReviewAt: '2026-12-20T10:00:00.000Z',
    },
    {
      id: '3',
      word: 'mastered',
      ipa: '',
      partOfSpeech: 'adj.',
      meaningZh: '精通',
      meaningEn: 'mastered',
      contextSentence: 'Mastered it.',
      sourceTitle: 'Test',
      collocations: [],
      createdAt: now.toISOString(),
      repetitions: 5,
      intervalDays: 21,
      easeFactor: 2.6,
      nextReviewAt: '2027-01-05T10:00:00.000Z',
    },
  ];
  const stats = getVocabMasteryStats(cards, now);
  assert.deepEqual(stats, {
    total: 3,
    due: 1,
    fresh: 1,
    learning: 1,
    mastered: 1,
  });
});

test('Dictation engine handles contractions, punctuation, hints, and accuracy', () => {
  let tokens = tokenizeSentence("You don't read a night market;");
  assert.equal(tokens.length, 6);
  assert.equal(tokens[1].clean, "don't");
  assert.equal(tokens[5].trailingPunct, ';');

  const step1 = evaluateDictationInput(tokens, 'you');
  assert.equal(step1.matched, true);
  assert.equal(step1.activeIndex, 1);

  // Contraction match without apostrophe
  const step2 = evaluateDictationInput(step1.tokens, 'dont');
  assert.equal(step2.matched, true);
  assert.equal(step2.activeIndex, 2);

  // Wrong word does not reveal
  const wrong = evaluateDictationInput(step2.tokens, 'write');
  assert.equal(wrong.matched, false);
  assert.equal(wrong.activeIndex, 2);

  // Tab hint reveals active word and marks hinted
  tokens = revealNextHint(step2.tokens);
  assert.equal(tokens[2].revealed, true);
  assert.equal(tokens[2].hinted, true);

  const progress = computeDictationProgress(tokens);
  assert.equal(progress.revealedCount, 3);
  assert.equal(progress.hintedCount, 1);
  assert.equal(progress.accuracyPercent, 67);
  assert.equal(progress.isComplete, false);
});

test('diffVoiceRetell computes LCS word-level match, missing, extra, and accuracy', () => {
  const perfect = diffVoiceRetell(
    "You don't read a night market.",
    'you dont read a night market'
  );
  assert.equal(perfect.accuracyPercent, 100);
  assert.equal(perfect.missingCount, 0);
  assert.equal(perfect.extraCount, 0);

  const partial = diffVoiceRetell(
    'Ask not what your country can do for you.',
    'Ask not what country can really do for you'
  );
  assert.equal(partial.matchedCount, 8);
  assert.equal(partial.missingCount, 1); // "your"
  assert.equal(partial.extraCount, 1);   // "really"
  assert.equal(partial.accuracyPercent, 89);
  assert.ok(partial.items.some((i) => i.status === 'missing' && i.word.toLowerCase() === 'your'));
  assert.ok(partial.items.some((i) => i.status === 'extra' && i.word.toLowerCase() === 'really'));
});

test('Hotkeys engine resolves custom bindings, formats labels, and matches key events', () => {
  assert.equal(resolveHotkey('studio.playPause'), 'Space');
  assert.equal(resolveHotkey('studio.record', { 'studio.record': 'v' }), 'v');
  assert.equal(formatHotkeyLabel('ArrowLeft'), '←');
  assert.equal(formatHotkeyLabel('Space'), 'Space');
  assert.equal(formatHotkeyLabel('r'), 'R');

  assert.equal(matchesHotkeyEvent({ key: ' ', code: 'Space' }, 'Space'), true);
  assert.equal(matchesHotkeyEvent({ key: '=', code: 'Equal' }, '+'), true);
  assert.equal(matchesHotkeyEvent({ key: '?', code: 'Slash' }, '?'), true);
  assert.equal(matchesHotkeyEvent({ key: 'H', code: 'KeyH' }, 'h'), true);
  assert.equal(matchesHotkeyEvent({ key: 'x', code: 'KeyX' }, 'h'), false);
});

test('lookupInlineIpa returns American English IPA and prefers assessment extraMap', () => {
  assert.equal(lookupInlineIpa('night'), '/naɪt/');
  assert.equal(lookupInlineIpa("Don't!"), '/doʊnt/');
  assert.equal(lookupInlineIpa('sizzling', { sizzling: 'ˈsɪzlɪŋ' }), '/ˈsɪzlɪŋ/');
  assert.equal(lookupInlineIpa('zxqvword'), null);
});

test('Enjoy Echo mergeSentenceRange merges adjacent segments and clamps bounds', () => {
  const segments: SentenceSegment[] = [
    { id: '1', index: 0, startSec: 0, endSec: 3.2, text: 'First line.', translation: '第一句。' },
    { id: '2', index: 1, startSec: 3.5, endSec: 7.0, text: 'Second line.', translation: '第二句。' },
    { id: '3', index: 2, startSec: 7.2, endSec: 10.5, text: 'Third line.', translation: '第三句。' },
  ];

  const merged = mergeSentenceRange(segments, 0, 2);
  assert.equal(merged.count, 2);
  assert.equal(merged.startSec, 0);
  assert.equal(merged.endSec, 7.0);
  assert.equal(merged.durationSec, 7.0);
  assert.equal(merged.combinedText, 'First line. Second line.');

  // Over-clamping span stops cleanly at end of list
  const clamped = mergeSentenceRange(segments, 1, 10);
  assert.equal(clamped.count, 2);
  assert.equal(clamped.endIndex, 2);
});

test('SRT parser extracts bilingual timed segments and formats timestamps', () => {
  const sampleSrt = `1
00:00:01,500 --> 00:00:04,250
You're late again.
你又迟到了。

2
00:00:04,500 --> 00:00:08,000
The train just sat there for twenty minutes.
地铁停在半路二十分钟没动。`;

  const parsed = parseSrtToSegments(sampleSrt, 'test');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].startSec, 1.5);
  assert.equal(parsed[0].text, "You're late again.");
  assert.equal(parsed[0].translation, '你又迟到了。');
  assert.equal(formatTimestamp(65), '1:05');

  const split = splitTextIntoSegments('Hello world. How are you?', '你好世界。你好吗？');
  assert.equal(split.length, 2);
  assert.equal(split[1].translation, '你好吗？');
});

test('Score band labeling and attempt deltas work across all tiers', () => {
  assert.equal(getScoreBand(91).labelZh, '优秀');
  assert.equal(getScoreBand(78).labelZh, '良好');
  assert.equal(getScoreBand(62).labelZh, '一般');
  assert.equal(getScoreBand(48).labelZh, '待加强');

  const attempts = [
    { pronunciationScore: 79 } as PronunciationAssessment,
    { pronunciationScore: 86 } as PronunciationAssessment,
    { pronunciationScore: 91 } as PronunciationAssessment,
  ];
  assert.equal(computeAttemptDelta(attempts, 0), null);
  assert.equal(computeAttemptDelta(attempts, 1), 7);
  assert.equal(computeAttemptDelta(attempts, 2), 5);
});
