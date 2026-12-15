import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type {
  LookupLanguage,
  ReviewRating,
  VocabularyCard,
  VoiceOption,
} from '../../types/enjoy';
import {
  calculateNextReview,
  exportVocabularyToAnkiCsv,
  exportVocabularyToAnkiTsv,
  getVocabMasteryStats,
  isDueForReview,
  previewIntervalLabel,
} from '../../engine/sm2';
import { fetchTtsAudioUrl, requestWordLookup } from '../../services/api';

interface VocabularyViewProps {
  cards: VocabularyCard[];
  lookupLanguage: LookupLanguage;
  preferredVoice: VoiceOption;
  onReviewCard: (cardId: string, updated: VocabularyCard) => void;
  onDeleteCard: (cardId: string) => void;
  onAddManualCard: (card: VocabularyCard) => void;
  onJumpToSource?: (mediaId: string, segmentIndex: number) => void;
}

const RATINGS: { id: ReviewRating; label: string; style: string }[] = [
  {
    id: 'again',
    label: '不认识',
    style:
      'border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/15',
  },
  {
    id: 'hard',
    label: '模糊',
    style:
      'border-amber-200 dark:border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/15',
  },
  {
    id: 'good',
    label: '认识',
    style:
      'border-sky-200 dark:border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/15',
  },
  {
    id: 'easy',
    label: '很熟',
    style:
      'border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/15',
  },
];

export const VocabularyView: React.FC<VocabularyViewProps> = ({
  cards,
  lookupLanguage,
  preferredVoice,
  onReviewCard,
  onDeleteCard,
  onAddManualCard,
  onJumpToSource,
}) => {
  const [subTab, setSubTab] = useState<'review' | 'all'>('review');
  const [revealed, setRevealed] = useState(false);
  const [reviewedCountSession, setReviewedCountSession] = useState(0);
  const [sessionRequeueIds, setSessionRequeueIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  // Manual Add Word Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newWord, setNewWord] = useState('');
  const [newIpa, setNewIpa] = useState('');
  const [newPos, setNewPos] = useState('phrase');
  const [newMeaningZh, setNewMeaningZh] = useState('');
  const [newMeaningEn, setNewMeaningEn] = useState('');
  const [newContext, setNewContext] = useState('');
  const [newCollocations, setNewCollocations] = useState<string[]>([]);
  const [isAutoFilling, setIsAutoFilling] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const mastery = useMemo(() => getVocabMasteryStats(cards), [cards]);

  const dueCards = useMemo(() => {
    const naturallyDue = cards.filter((c) => isDueForReview(c));
    const naturallyDueIds = new Set(naturallyDue.map((c) => c.id));
    const requeued = sessionRequeueIds
      .filter((id) => !naturallyDueIds.has(id))
      .map((id) => cards.find((c) => c.id === id))
      .filter((c): c is VocabularyCard => Boolean(c));
    return [...naturallyDue, ...requeued];
  }, [cards, sessionRequeueIds]);

  const activeCard = dueCards[0] || null;
  const isRequeuedCard = Boolean(
    activeCard && !isDueForReview(activeCard) && sessionRequeueIds.includes(activeCard.id)
  );

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter(
      (c) =>
        c.word.toLowerCase().includes(q) ||
        c.meaningZh.toLowerCase().includes(q) ||
        c.contextSentence.toLowerCase().includes(q) ||
        (c.contexts || []).some((ctx) => ctx.sentence.toLowerCase().includes(q))
    );
  }, [cards, searchQuery]);

  const speakWord = async (text: string) => {
    try {
      const url = await fetchTtsAudioUrl(text, preferredVoice || 'Kore');
      const audio = new Audio(url);
      await audio.play();
    } catch {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'en-US';
        window.speechSynthesis.speak(utter);
      }
    }
  };

  const handleRate = (rating: ReviewRating) => {
    if (!activeCard) return;
    const schedule = calculateNextReview(activeCard, rating);
    onReviewCard(activeCard.id, {
      ...activeCard,
      ...schedule,
    });
    setSessionRequeueIds((prev) => {
      const withoutCurrent = prev.filter((id) => id !== activeCard.id);
      return rating === 'again' ? [...withoutCurrent, activeCard.id] : withoutCurrent;
    });
    setRevealed(false);
    setReviewedCountSession((c) => c + 1);
  };

  const triggerDownload = (content: string, mime: string, filename: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportAnkiCsv = () => {
    const csv = exportVocabularyToAnkiCsv(cards);
    triggerDownload(
      csv,
      'text/csv;charset=utf-8',
      `enjoy-vocabulary-anki-${new Date().toISOString().slice(0, 10)}.csv`
    );
  };

  const handleExportAnkiTsv = () => {
    const tsv = exportVocabularyToAnkiTsv(cards);
    triggerDownload(
      tsv,
      'text/tab-separated-values;charset=utf-8',
      `enjoy-vocabulary-anki-${new Date().toISOString().slice(0, 10)}.tsv`
    );
  };

  const handleAiAutoFill = async () => {
    const cleaned = newWord.trim();
    if (!cleaned) {
      setAddError('请先输入要查询的英文单词或短语。');
      return;
    }
    setIsAutoFilling(true);
    setAddError(null);
    try {
      const res = await requestWordLookup(
        cleaned,
        newContext.trim() || cleaned,
        lookupLanguage
      );
      setNewIpa(res.ipa || '');
      setNewPos(res.partOfSpeech || 'phrase');
      setNewMeaningZh(res.meaningZh || '');
      setNewMeaningEn(res.meaningEn || '');
      setNewCollocations(res.collocations || []);
      if (!newContext.trim() && res.examples?.[0]?.en) {
        setNewContext(res.examples[0].en);
      }
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'AI 自动补全失败，请手动填写释义。');
    } finally {
      setIsAutoFilling(false);
    }
  };

  const handleSubmitManualWord = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedWord = newWord.trim();
    const cleanedMeaning = newMeaningZh.trim();
    if (!cleanedWord) {
      setAddError('请输入英文单词或短语。');
      return;
    }
    if (!cleanedMeaning) {
      setAddError('请填写释义，或点击「AI 一键补全」。');
      return;
    }

    const now = new Date().toISOString();
    const sentence = newContext.trim() || cleanedWord;
    const card: VocabularyCard = {
      id: `voc-manual-${Date.now()}`,
      word: cleanedWord,
      ipa: newIpa.trim(),
      partOfSpeech: newPos.trim() || 'phrase',
      meaningZh: cleanedMeaning,
      meaningEn: newMeaningEn.trim(),
      contextSentence: sentence,
      sourceTitle: '手动收录',
      contexts: [
        {
          sentence,
          sourceTitle: '手动收录',
          addedAt: now,
        },
      ],
      collocations: newCollocations,
      createdAt: now,
      repetitions: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      nextReviewAt: now,
    };

    onAddManualCard(card);
    setAddModalOpen(false);
    setNewWord('');
    setNewIpa('');
    setNewPos('phrase');
    setNewMeaningZh('');
    setNewMeaningEn('');
    setNewContext('');
    setNewCollocations([]);
    setAddError(null);
  };

  return (
    <div className="max-w-5xl mx-auto px-5 sm:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            生词本与间隔复习
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            共 {mastery.total} 词 · 待复习 {dueCards.length} · 新词 {mastery.fresh} · 学习中{' '}
            {mastery.learning} · 已掌握 {mastery.mastered} · 本次已复习 {reviewedCountSession}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className="flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/90"
            role="tablist"
            aria-label="生词本视图切换"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'review'}
              onClick={() => setSubTab('review')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                subTab === 'review'
                  ? 'bg-white dark:bg-[#1A1F2E] text-indigo-600 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              间隔复习 ({dueCards.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'all'}
              onClick={() => setSubTab('all')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                subTab === 'all'
                  ? 'bg-white dark:bg-[#1A1F2E] text-indigo-600 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              全部生词 ({cards.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setAddError(null);
              setAddModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            手动添加生词
          </button>

          <button
            type="button"
            onClick={handleExportAnkiCsv}
            disabled={cards.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131620] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
            title="导出标准 Anki CSV 格式"
          >
            <Download className="h-3.5 w-3.5" />
            导出 CSV
          </button>

          <button
            type="button"
            onClick={handleExportAnkiTsv}
            disabled={cards.length === 0}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
            title="导出带 HTML 标签的 Anki TSV 格式"
          >
            TSV
          </button>
        </div>
      </div>

      {subTab === 'review' ? (
        activeCard ? (
          <div className="max-w-2xl mx-auto rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] overflow-hidden">
            <div className="px-6 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                来自：{activeCard.sourceTitle}
                {isRequeuedCard && (
                  <span className="text-rose-600 dark:text-rose-400 font-medium">
                    {' '}· 本轮重练
                  </span>
                )}
              </span>
              <span className="font-mono-tabular">
                已复习 {activeCard.repetitions} 次 · 剩余 {dueCards.length} 词
              </span>
            </div>

            <div className="p-8 sm:p-10 space-y-6 text-center">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2.5">
                  <h2 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                    {activeCard.word}
                  </h2>
                  <button
                    type="button"
                    onClick={() => speakWord(activeCard.word)}
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400"
                    aria-label={`朗读 ${activeCard.word}`}
                  >
                    <Volume2 className="h-5 w-5" />
                  </button>
                </div>
                <p className="font-mono-tabular text-sm text-slate-500 dark:text-slate-400">
                  {activeCard.ipa} {activeCard.ipa && activeCard.partOfSpeech ? '·' : ''}{' '}
                  {activeCard.partOfSpeech}
                </p>
              </div>

              {/* Original Context Sentence(s) */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#171B28] border border-slate-200/70 dark:border-slate-800 text-left space-y-2">
                <p className="font-editorial text-base text-slate-800 dark:text-slate-200 leading-relaxed">
                  “{activeCard.contextSentence}”
                </p>
                {revealed && activeCard.contextTranslation && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeCard.contextTranslation}
                  </p>
                )}
                {activeCard.sourceMediaId && onJumpToSource && (
                  <button
                    type="button"
                    onClick={() =>
                      onJumpToSource(
                        activeCard.sourceMediaId!,
                        activeCard.sourceSegmentIndex ?? 0
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline pt-1"
                  >
                    跳回工作室原句练习
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {revealed ? (
                <div className="space-y-6 pt-2">
                  <div className="space-y-1.5">
                    <p className="text-lg font-bold text-slate-900 dark:text-slate-50">
                      {activeCard.meaningZh}
                    </p>
                    {activeCard.meaningEn && (
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        {activeCard.meaningEn}
                      </p>
                    )}
                    {activeCard.collocations.length > 0 && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                        常见搭配：{activeCard.collocations.join(' · ')}
                      </p>
                    )}
                    {activeCard.contexts && activeCard.contexts.length > 1 && (
                      <div className="pt-3 text-left space-y-1.5 border-t border-slate-100 dark:border-slate-800 mt-3">
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          多语境收录（{activeCard.contexts.length} 条）
                        </p>
                        {activeCard.contexts.slice(1, 4).map((ctx, i) => (
                          <p
                            key={i}
                            className="font-editorial text-xs text-slate-600 dark:text-slate-300"
                          >
                            “{ctx.sentence}” — {ctx.sourceTitle}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* SM-2 Four-Tier Rating Bar */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
                    {RATINGS.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => handleRate(r.id)}
                        className={`px-3 py-3 rounded-xl border text-center transition-colors ${r.style}`}
                      >
                        <div className="text-sm font-bold">{r.label}</div>
                        <div className="text-[11px] opacity-80 font-mono-tabular mt-0.5">
                          {previewIntervalLabel(activeCard, r.id)}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setRevealed(true)}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
                  >
                    <RotateCw className="h-4 w-4" />
                    显示释义与语境
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="max-w-xl mx-auto py-14 px-6 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] text-center space-y-3">
            <CheckCircle2 className="h-10 w-10 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
              今日待复习生词已全部完成
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              在工作室精听或电子书精读时点击任意单词或划选短语，即可连同原句语境一起收录到生词本。
            </p>
            <button
              type="button"
              onClick={() => setSubTab('all')}
              className="mt-2 px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              查看全部 {cards.length} 个生词
            </button>
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="vocab-search" className="sr-only">
              搜索生词
            </label>
            <input
              id="vocab-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索单词、释义或例句..."
              className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131620] text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredCards.map((card) => {
              const due = isDueForReview(card);
              const contexts =
                card.contexts && card.contexts.length > 0
                  ? card.contexts
                  : [
                      {
                        sentence: card.contextSentence,
                        sourceTitle: card.sourceTitle,
                        mediaId: card.sourceMediaId,
                        segmentIndex: card.sourceSegmentIndex,
                        addedAt: card.createdAt,
                      },
                    ];

              return (
                <div
                  key={card.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-base font-bold text-slate-900 dark:text-slate-50">
                        {card.word}
                      </span>
                      {card.ipa && (
                        <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                          {card.ipa}
                        </span>
                      )}
                      <span className="text-xs text-slate-400">·</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {due
                          ? '待复习'
                          : card.intervalDays >= 14
                          ? `已掌握 (${card.intervalDays}天)`
                          : `间隔 ${card.intervalDays} 天`}
                      </span>
                      {contexts.length > 1 && (
                        <span className="text-xs text-indigo-600 dark:text-indigo-400 tabular-nums">
                          · {contexts.length} 条语境
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      {card.meaningZh}
                    </p>
                    <div className="space-y-1 pt-0.5">
                      {contexts.slice(0, 3).map((ctx, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400"
                        >
                          <span className="font-editorial">
                            “{ctx.sentence}” — {ctx.sourceTitle}
                          </span>
                          {ctx.mediaId && onJumpToSource && (
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToSource(ctx.mediaId!, ctx.segmentIndex ?? 0)
                              }
                              className="inline-flex items-center gap-0.5 font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
                            >
                              跳回原句
                              <ArrowUpRight className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => speakWord(card.word)}
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400"
                      aria-label={`朗读单词 ${card.word}`}
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCard(card.id)}
                      className="p-2 rounded-lg text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                      aria-label={`删除生词 ${card.word}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Manual Add Word Modal */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="手动添加生词"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#131620] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/80 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                手动添加生词到复习队列
              </h2>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="关闭添加生词弹窗"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitManualWord} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="manual-word-input"
                    className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    英文单词或地道短语
                  </label>
                  <button
                    type="button"
                    onClick={handleAiAutoFill}
                    disabled={isAutoFilling || !newWord.trim()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-40"
                  >
                    {isAutoFilling ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    AI 一键补全音标与释义
                  </button>
                </div>
                <input
                  id="manual-word-input"
                  type="text"
                  value={newWord}
                  onChange={(e) => setNewWord(e.target.value)}
                  placeholder="例如：cut corners / call it a day"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="manual-ipa-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    IPA 音标（可选）
                  </label>
                  <input
                    id="manual-ipa-input"
                    type="text"
                    value={newIpa}
                    onChange={(e) => setNewIpa(e.target.value)}
                    placeholder="/kʌt ˈkɔːrnərz/"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="manual-pos-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    词性
                  </label>
                  <input
                    id="manual-pos-input"
                    type="text"
                    value={newPos}
                    onChange={(e) => setNewPos(e.target.value)}
                    placeholder="phrase / verb / adj."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="manual-meaning-zh"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  释义
                </label>
                <input
                  id="manual-meaning-zh"
                  type="text"
                  value={newMeaningZh}
                  onChange={(e) => setNewMeaningZh(e.target.value)}
                  placeholder="偷工减料；走捷径"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="manual-meaning-en"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  英文解释（可选）
                </label>
                <input
                  id="manual-meaning-en"
                  type="text"
                  value={newMeaningEn}
                  onChange={(e) => setNewMeaningEn(e.target.value)}
                  placeholder="to do something in the easiest or cheapest way"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="manual-context-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  记忆原句（可选）
                </label>
                <textarea
                  id="manual-context-input"
                  rows={2}
                  value={newContext}
                  onChange={(e) => setNewContext(e.target.value)}
                  placeholder="We can't afford to cut corners on security."
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] text-sm text-slate-900 dark:text-slate-100 resize-none"
                />
              </div>

              {addError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{addError}</p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                >
                  保存并加入复习
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
