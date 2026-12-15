export interface DictationToken {
  index: number;
  raw: string;        // e.g. "don't,"
  clean: string;      // e.g. "don't"
  leadingPunct: string;
  trailingPunct: string;
  revealed: boolean;
  hinted: boolean;
}

export interface DictationProgress {
  total: number;
  revealedCount: number;
  hintedCount: number;
  accuracyPercent: number;
  isComplete: boolean;
}

export function normalizeWordForComparison(input: string): string {
  return input
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '')
    .trim();
}

/**
 * Splits an English sentence into structured dictation tokens preserving
 * leading/trailing punctuation while keeping contractions intact.
 */
export function tokenizeSentence(sentence: string): DictationToken[] {
  const rawParts = sentence.trim().split(/\s+/).filter(Boolean);
  return rawParts.map((raw, index) => {
    const match = raw.match(/^([^a-zA-Z0-9']*)([a-zA-Z0-9''’\-]+)([^a-zA-Z0-9']*)$/);
    if (!match) {
      return {
        index,
        raw,
        clean: normalizeWordForComparison(raw),
        leadingPunct: '',
        trailingPunct: '',
        revealed: normalizeWordForComparison(raw).length === 0,
        hinted: false,
      };
    }
    const [, leadingPunct, core, trailingPunct] = match;
    return {
      index,
      raw,
      clean: normalizeWordForComparison(core),
      leadingPunct,
      trailingPunct,
      revealed: false,
      hinted: false,
    };
  });
}

/**
 * Evaluates a user's typed input against the current active (first unrevealed) token.
 * Supports matching contractions either with or without apostrophes (e.g. "dont" === "don't").
 */
export function evaluateDictationInput(
  tokens: DictationToken[],
  typedValue: string
): {
  matched: boolean;
  tokens: DictationToken[];
  activeIndex: number;
} {
  const activeIndex = tokens.findIndex((t) => !t.revealed);
  if (activeIndex === -1) {
    return { matched: false, tokens, activeIndex: -1 };
  }

  const normalizedInput = normalizeWordForComparison(typedValue);
  if (!normalizedInput) {
    return { matched: false, tokens, activeIndex };
  }

  const target = tokens[activeIndex].clean;
  const targetNoApostrophe = target.replace(/'/g, '');
  const inputNoApostrophe = normalizedInput.replace(/'/g, '');

  const isExact =
    normalizedInput === target ||
    (target.includes("'") && inputNoApostrophe === targetNoApostrophe);

  if (!isExact) {
    return { matched: false, tokens, activeIndex };
  }

  const nextTokens = tokens.map((token, idx) =>
    idx === activeIndex ? { ...token, revealed: true } : token
  );
  const nextActive = nextTokens.findIndex((t) => !t.revealed);
  return { matched: true, tokens: nextTokens, activeIndex: nextActive };
}

/**
 * Reveals the next unrevealed word (triggered by Tab key in Enjoy Dictation mode).
 */
export function revealNextHint(tokens: DictationToken[]): DictationToken[] {
  const activeIndex = tokens.findIndex((t) => !t.revealed);
  if (activeIndex === -1) return tokens;
  return tokens.map((token, idx) =>
    idx === activeIndex ? { ...token, revealed: true, hinted: true } : token
  );
}

export function computeDictationProgress(tokens: DictationToken[]): DictationProgress {
  const total = tokens.length;
  if (total === 0) {
    return {
      total: 0,
      revealedCount: 0,
      hintedCount: 0,
      accuracyPercent: 100,
      isComplete: true,
    };
  }
  const revealedCount = tokens.filter((t) => t.revealed).length;
  const hintedCount = tokens.filter((t) => t.hinted).length;
  const unhintedCorrect = Math.max(0, revealedCount - hintedCount);
  const accuracyPercent =
    revealedCount === 0 ? 100 : Math.round((unhintedCorrect / revealedCount) * 100);

  return {
    total,
    revealedCount,
    hintedCount,
    accuracyPercent,
    isComplete: revealedCount === total,
  };
}

export interface RetellDiffItem {
  word: string;
  status: 'match' | 'missing' | 'extra';
}

export interface VoiceRetellEvaluation {
  items: RetellDiffItem[];
  matchedCount: number;
  missingCount: number;
  extraCount: number;
  totalReference: number;
  accuracyPercent: number;
}

/**
 * Word-level LCS alignment comparing a learner's voice retell transcript
 * against the reference sentence (matching Enjoy Player's Dictate voice retell).
 */
export function diffVoiceRetell(
  referenceSentence: string,
  spokenTranscript: string
): VoiceRetellEvaluation {
  const refRaw = referenceSentence.trim().split(/\s+/).filter(Boolean);
  const hypRaw = spokenTranscript.trim().split(/\s+/).filter(Boolean);

  const refNorm = refRaw.map((w) => normalizeWordForComparison(w).replace(/'/g, ''));
  const hypNorm = hypRaw.map((w) => normalizeWordForComparison(w).replace(/'/g, ''));

  const m = refNorm.length;
  const n = hypNorm.length;

  if (m === 0) {
    return {
      items: [],
      matchedCount: 0,
      missingCount: 0,
      extraCount: 0,
      totalReference: 0,
      accuracyPercent: 100,
    };
  }

  // Standard LCS DP table
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (refNorm[i] && refNorm[i] === hypNorm[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const items: RetellDiffItem[] = [];
  let i = 0;
  let j = 0;
  let matchedCount = 0;
  let missingCount = 0;
  let extraCount = 0;

  while (i < m || j < n) {
    if (i < m && j < n && refNorm[i] && refNorm[i] === hypNorm[j]) {
      items.push({ word: refRaw[i], status: 'match' });
      matchedCount += 1;
      i += 1;
      j += 1;
    } else if (i < m && (j >= n || dp[i + 1][j] >= dp[i][j + 1])) {
      items.push({ word: refRaw[i], status: 'missing' });
      missingCount += 1;
      i += 1;
    } else if (j < n) {
      if (hypNorm[j]) {
        items.push({ word: hypRaw[j], status: 'extra' });
        extraCount += 1;
      }
      j += 1;
    }
  }

  const penaltyDenom = Math.max(m, m + Math.floor(extraCount * 0.5));
  const accuracyPercent = Math.max(
    0,
    Math.min(100, Math.round((matchedCount / Math.max(1, penaltyDenom)) * 100))
  );

  return {
    items,
    matchedCount,
    missingCount,
    extraCount,
    totalReference: m,
    accuracyPercent,
  };
}

