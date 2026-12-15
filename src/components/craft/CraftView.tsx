import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Loader2,
  Mic,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import type {
  CraftHistoryItem,
  CraftStyle,
  MediaItem,
  UserPreferences,
  VoiceOption,
} from '../../types/enjoy';
import {
  blobToBase64,
  craftStyleLabel,
  fetchTtsAudioUrl,
  requestCraftRewrite,
  requestSpeechToText,
} from '../../services/api';
import { splitTextIntoSegments } from '../../engine/assessment';
import { lookupInlineIpa } from '../../engine/ipa';

interface CraftViewProps {
  history: CraftHistoryItem[];
  preferences: UserPreferences;
  onAddHistory: (item: CraftHistoryItem) => void;
  onSendToStudio: (media: MediaItem) => void;
  onLookupWord: (word: string, contextSentence: string, sourceTitle: string) => void;
}

const SAMPLE_PROMPTS = [
  '今天又加班到九点，累瘫了。只想点个外卖，躺平刷剧。',
  '不好意思刚才网络卡了一下，你最后那句可以再说一遍吗？',
  '这个方案方向我觉得挺好的，不过时间排期上可能有点紧，我们要不要先做第一版？',
];

const STYLE_TABS: { id: CraftStyle; label: string; desc: string }[] = [
  { id: 'natural', label: '自然', desc: '日常母语表达' },
  { id: 'casual', label: '口语', desc: '朋友轻松聊天' },
  { id: 'formal', label: '正式', desc: '职场得体沟通' },
];

const VOICE_OPTIONS: { id: VoiceOption; label: string }[] = [
  { id: 'Kore', label: 'Kore · 美式女声' },
  { id: 'Puck', label: 'Puck · 美式男声' },
  { id: 'Zephyr', label: 'Zephyr · 温暖叙事' },
  { id: 'Charon', label: 'Charon · 沉稳播客' },
  { id: 'Fenrir', label: 'Fenrir · 活力口语' },
];

export const CraftView: React.FC<CraftViewProps> = ({
  history,
  preferences,
  onAddHistory,
  onSendToStudio,
  onLookupWord,
}) => {
  const [sourceText, setSourceText] = useState(
    history[0]?.sourceText || SAMPLE_PROMPTS[0]
  );
  const [activeItem, setActiveItem] = useState<CraftHistoryItem | null>(
    history[0] || null
  );
  const [selectedStyle, setSelectedStyle] = useState<CraftStyle>(
    history[0]?.selectedStyle || 'natural'
  );
  const [voiceName, setVoiceName] = useState<VoiceOption>(
    preferences.preferredVoice || 'Kore'
  );
  const [showIpa, setShowIpa] = useState<boolean>(preferences.showIpaByDefault);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPlayingTts, setIsPlayingTts] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Voice Input (Mandarin / Mixed) state
  const [isVoiceRecording, setIsVoiceRecording] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [isTranscribingVoice, setIsTranscribingVoice] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  const currentVariant = activeItem?.variants[selectedStyle] || null;

  const handleGenerate = async (e?: React.FormEvent, overrideText?: string) => {
    e?.preventDefault();
    const cleaned = (overrideText ?? sourceText).trim();
    if (!cleaned) {
      setError('请先输入或口述你想用英语表达的一句话。');
      return;
    }

    setIsGenerating(true);
    setError(null);
    try {
      const data = await requestCraftRewrite(cleaned);
      const newItem: CraftHistoryItem = {
        id: `craft-${Date.now()}`,
        sourceText: cleaned,
        createdAt: new Date().toISOString(),
        selectedStyle,
        variants: {
          natural: { style: 'natural', label: '自然', ...data.natural },
          casual: { style: 'casual', label: '口语', ...data.casual },
          formal: { style: 'formal', label: '正式', ...data.formal },
        },
      };
      setActiveItem(newItem);
      onAddHistory(newItem);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Craft 改写失败，请重试。');
    } finally {
      setIsGenerating(false);
    }
  };

  const startVoiceInput = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('当前浏览器不支持麦克风语音输入，请直接打字输入。');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';

      const recorder = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        const blob = new Blob(chunksRef.current, { type: mimeType.split(';')[0] });
        setIsTranscribingVoice(true);
        try {
          const base64 = await blobToBase64(blob);
          const { text } = await requestSpeechToText(base64, blob.type || 'audio/webm', 'zh');
          if (text.trim()) {
            setSourceText(text.trim());
          } else {
            setError('未识别到清晰语音，请靠近麦克风重试。');
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : '语音识别失败，请重试。');
        } finally {
          setIsTranscribingVoice(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setIsVoiceRecording(true);
      setVoiceSeconds(0);
      timerRef.current = window.setInterval(() => {
        setVoiceSeconds((s) => Number((s + 0.1).toFixed(1)));
      }, 100);
    } catch {
      setError('未能获取麦克风权限，请在浏览器地址栏允许访问麦克风。');
    }
  };

  const stopVoiceInput = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsVoiceRecording(false);
  };

  const handlePlayEnglish = async () => {
    if (!currentVariant) return;
    setIsPlayingTts(true);
    setError(null);
    try {
      const url = await fetchTtsAudioUrl(currentVariant.english, voiceName);
      const audio = new Audio(url);
      audio.onended = () => setIsPlayingTts(false);
      audio.onerror = () => setIsPlayingTts(false);
      await audio.play();
    } catch {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(currentVariant.english);
        utter.lang = 'en-US';
        utter.onend = () => setIsPlayingTts(false);
        utter.onerror = () => setIsPlayingTts(false);
        window.speechSynthesis.speak(utter);
      } else {
        setIsPlayingTts(false);
      }
    }
  };

  const handleSendToStudio = () => {
    if (!activeItem || !currentVariant) return;
    const segments = splitTextIntoSegments(
      currentVariant.english,
      activeItem.sourceText,
      `craft-${Date.now()}`
    );
    const totalDuration = segments.reduce((acc, s) => Math.max(acc, s.endSec), 4);
    const titlePreview =
      activeItem.sourceText.length > 22
        ? `${activeItem.sourceText.slice(0, 22)}...`
        : activeItem.sourceText;

    const newMedia: MediaItem = {
      id: `media-craft-${Date.now()}`,
      title: `Craft · ${titlePreview}`,
      subtitle: `${craftStyleLabel(selectedStyle)}风格 · 地道表达跟读`,
      sourceLabel: 'Craft 创作',
      kind: 'craft',
      language: 'EN',
      durationSec: Math.ceil(totalDuration),
      voiceName,
      lastSegmentIndex: 0,
      lastMode: 'shadowing',
      updatedAt: new Date().toISOString(),
      segments,
    };
    onSendToStudio(newMedia);
  };

  const renderCraftEnglish = (text: string) => {
    const parts = text.split(/(\s+)/);
    return parts.map((part, idx) => {
      if (/^\s+$/.test(part)) return <React.Fragment key={idx}>{part}</React.Fragment>;
      const cleanWord = part.replace(/^[^a-zA-Z']+|[^a-zA-Z']+$/g, '');
      if (!cleanWord) {
        if (showIpa) {
          return (
            <span
              key={idx}
              className="inline-flex flex-col items-center align-bottom py-0.5 mr-1 mb-1"
            >
              <span className="text-[11px] leading-none mb-1 min-h-[12px]" aria-hidden="true" />
              <span className="leading-snug">{part}</span>
            </span>
          );
        }
        return <span key={idx}>{part}</span>;
      }
      const ipa = showIpa ? lookupInlineIpa(cleanWord) : null;

      if (showIpa) {
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onLookupWord(cleanWord, text, 'Craft 创作')}
            className="inline-flex flex-col items-center align-bottom rounded px-0.5 py-0.5 mr-1 mb-1 hover:bg-indigo-500/15 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors cursor-pointer"
            title={`点击查询 "${cleanWord}"`}
          >
            <span className="font-mono-tabular text-[11px] font-normal text-indigo-600/80 dark:text-indigo-300/80 leading-none mb-1 min-h-[12px]">
              {ipa || ''}
            </span>
            <span className="leading-snug">{part}</span>
          </button>
        );
      }

      return (
        <button
          key={idx}
          type="button"
          onClick={() => onLookupWord(cleanWord, text, 'Craft 创作')}
          className="inline rounded px-0.5 -mx-0.5 hover:bg-indigo-500/15 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors cursor-pointer"
          title={`点击查询 "${cleanWord}"`}
        >
          {part}
        </button>
      );
    });
  };

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="space-y-2 max-w-2xl">
        <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
          创作 Craft · 练你真正想说的话
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
          用母语说出想法，按母语者的方式改写并跟读
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          支持打字或直接按麦克风语音说中文，生成「自然 / 口语 / 正式」三种地道英文，再一键送入工作室逐句跟读评分。
        </p>
      </div>

      {/* Main Two-Column Craft Deck */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Input Composer (5 cols) */}
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] p-6 space-y-5"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="craft-source-input"
                className="block text-sm font-bold text-slate-900 dark:text-slate-100"
              >
                你想表达什么？
              </label>

              {isVoiceRecording ? (
                <button
                  type="button"
                  onClick={stopVoiceInput}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Square className="h-3 w-3 fill-current" />
                  停止口述 ({voiceSeconds.toFixed(1)}s)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startVoiceInput}
                  disabled={isTranscribingVoice}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 disabled:opacity-50 whitespace-nowrap shrink-0"
                  aria-label="语音说中文输入"
                >
                  {isTranscribingVoice ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Mic className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  )}
                  {isTranscribingVoice ? '识别中...' : '语音说中文'}
                </button>
              )}
            </div>

            <textarea
              id="craft-source-input"
              rows={5}
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="例如：今天又加班到九点，累瘫了。只想点个外卖，躺平刷剧。"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#171B28] px-4 py-3 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 resize-none"
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              试试常见真实场景
            </p>
            <div className="space-y-1.5">
              {SAMPLE_PROMPTS.map((sample, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSourceText(sample)}
                  className="w-full text-left text-xs px-3 py-2 rounded-lg text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#171B28] hover:bg-indigo-50 dark:hover:bg-indigo-500/15 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors truncate"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
          )}

          <button
            type="submit"
            disabled={isGenerating || isVoiceRecording || isTranscribingVoice}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
          >
            {isGenerating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {isGenerating ? '正在按三种风格地道改写...' : '生成地道英文表达'}
          </button>
        </form>

        {/* Right: Style Switcher & Output Stage (7 cols) */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] overflow-hidden">
          {/* Style Bar */}
          <div className="px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                中文 → English
              </span>
              <button
                type="button"
                onClick={() => setShowIpa((v) => !v)}
                aria-pressed={showIpa}
                className={`px-2 py-1 rounded-md border text-[11px] font-mono-tabular font-semibold transition-colors whitespace-nowrap ${
                  showIpa
                    ? 'border-indigo-300 dark:border-indigo-500/60 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
                aria-label="切换英文输出逐词音标"
              >
                音标 IPA
              </button>
            </div>
            <div
              className="flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800"
              role="radiogroup"
              aria-label="选择地道表达风格"
            >
              {STYLE_TABS.map((tab) => {
                const isSelected = selectedStyle === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setSelectedStyle(tab.id)}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {currentVariant && activeItem ? (
            <div className="p-6 space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  {craftStyleLabel(selectedStyle)} · English (US)
                </p>
                <p
                  className="text-xl sm:text-2xl font-semibold leading-snug tracking-tight text-slate-900 dark:text-slate-50"
                  data-testid="craft-english-output"
                >
                  {renderCraftEnglish(currentVariant.english)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                  原意：{activeItem.sourceText}
                </p>
              </div>

              {/* Pronunciation & Key Phrases */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    朗读与连读提示
                  </p>
                  <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {currentVariant.pronunciationNotes}
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    核心地道词组（点击查词）
                  </p>
                  <div className="space-y-1.5">
                    {currentVariant.keyPhrases.map((kp, i) => (
                      <div key={i} className="text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            onLookupWord(kp.phrase, currentVariant.english, 'Craft 创作')
                          }
                          className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline mr-1.5"
                        >
                          {kp.phrase}
                        </button>
                        <span className="text-slate-600 dark:text-slate-300">
                          {kp.meaning}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Action Footer: Voice Selector + Play + Send to Studio */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label htmlFor="craft-voice-select" className="text-xs text-slate-500 dark:text-slate-400">
                    发音人
                  </label>
                  <select
                    id="craft-voice-select"
                    value={voiceName}
                    onChange={(e) => setVoiceName(e.target.value as VoiceOption)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B28] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={handlePlayEnglish}
                    disabled={isPlayingTts}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    {isPlayingTts ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                    试听母语朗读
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleSendToStudio}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  送到播放器跟读
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              在左侧输入或语音口述你想说的话，点击生成即可获取三种地道英文风格。
            </div>
          )}
        </div>
      </div>

      {/* Craft History Strip */}
      {history.length > 0 && (
        <section className="space-y-3 pt-4 border-t border-slate-200/70 dark:border-slate-800/70">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            最近创作记录
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {history.map((item) => {
              const isCurrent = activeItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveItem(item);
                    setSourceText(item.sourceText);
                    setSelectedStyle(item.selectedStyle);
                  }}
                  className={`p-4 rounded-xl border text-left transition-colors space-y-1.5 ${
                    isCurrent
                      ? 'border-indigo-400 dark:border-indigo-500 bg-indigo-50/50 dark:bg-indigo-500/10'
                      : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 line-clamp-1">
                    {item.sourceText}
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                    {item.variants[item.selectedStyle].english}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
