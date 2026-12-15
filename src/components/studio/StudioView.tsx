import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Loader2,
  Mic,
  Minus,
  Pause,
  Play,
  Plus,
  Repeat,
  Search,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type {
  MediaItem,
  PracticeMode,
  PronunciationAssessment,
  SentenceBreakdown,
  SubtitleMode,
  UserPreferences,
} from '../../types/enjoy';
import {
  formatTimestamp,
  getScoreBand,
  mergeSentenceRange,
} from '../../engine/assessment';
import {
  formatHotkeyLabel,
  matchesHotkeyEvent,
  resolveHotkey,
} from '../../engine/hotkeys';
import { lookupInlineIpa } from '../../engine/ipa';
import {
  blobToBase64,
  fetchTtsAudioUrl,
  requestPronunciationAssessment,
  requestSentenceBreakdown,
} from '../../services/api';
import {
  createObjectUrlFromBlobKey,
  saveBlobRecord,
} from '../../services/blobDb';
import { PronunciationPanel } from './PronunciationPanel';
import { DictationPanel } from './DictationPanel';
import { PracticePosterModal } from './PracticePosterModal';

interface StudioViewProps {
  media: MediaItem;
  preferences: UserPreferences;
  initialSegmentIndex?: number;
  onUpdateMedia: (updated: MediaItem) => void;
  onBackToLibrary: () => void;
  onLookupWord: (
    word: string,
    contextSentence: string,
    sourceTitle: string,
    mediaId?: string,
    segmentIndex?: number
  ) => void;
  onRecordPractice: (minutesDelta: number, recordingDelta: number) => void;
}

const SPEED_OPTIONS = [0.6, 0.75, 0.9, 1.0, 1.25];

export const StudioView: React.FC<StudioViewProps> = ({
  media,
  preferences,
  initialSegmentIndex,
  onUpdateMedia,
  onBackToLibrary,
  onLookupWord,
  onRecordPractice,
}) => {
  const [mode, setMode] = useState<PracticeMode>(() => {
    if (typeof initialSegmentIndex === 'number' && media.lastMode === 'dictation') {
      return 'shadowing';
    }
    return media.lastMode || 'shadowing';
  });
  const [activeIndex, setActiveIndex] = useState<number>(() => {
    const target =
      typeof initialSegmentIndex === 'number'
        ? initialSegmentIndex
        : media.lastSegmentIndex || 0;
    return Math.max(0, Math.min(target, Math.max(0, media.segments.length - 1)));
  });

  // Enjoy Echo signature feature: merge consecutive sentences (+ / -)
  const [mergeSpan, setMergeSpan] = useState<number>(1);
  const [subtitleMode, setSubtitleMode] = useState<SubtitleMode>('bilingual');
  const [showIpa, setShowIpa] = useState<boolean>(preferences.showIpaByDefault);
  const [playbackRate, setPlaybackRate] = useState<number>(
    preferences.defaultPlaybackRate || 1.0
  );
  const [loopEnabled, setLoopEnabled] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackProgress, setPlaybackProgress] = useState<number>(0);
  const [isLoadingAudio, setIsLoadingAudio] = useState<boolean>(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  // Rehydrated IndexedDB media URL (for local files after page refresh)
  const [rehydratedMediaUrl, setRehydratedMediaUrl] = useState<string | null>(null);

  // Drag-select phrase lookup state
  const [selectedPhrase, setSelectedPhrase] = useState<string | null>(null);

  // 9:16 Practice Poster modal
  const [posterOpen, setPosterOpen] = useState<boolean>(false);

  // Recording & Pronunciation Assessment state
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordSeconds, setRecordSeconds] = useState<number>(0);
  const [isAssessing, setIsAssessing] = useState<boolean>(false);
  const [assessError, setAssessError] = useState<string | null>(null);
  const [selectedAttemptIdx, setSelectedAttemptIdx] = useState<number>(0);
  const [lastUserAudioUrl, setLastUserAudioUrl] = useState<string | null>(null);

  // AI Sentence Breakdown state
  const [isExplaining, setIsExplaining] = useState<boolean>(false);
  const [explainError, setExplainError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  // Sync external segment jump (e.g. from Vocabulary "跳回原句练习")
  useEffect(() => {
    if (typeof initialSegmentIndex === 'number') {
      const clamped = Math.max(
        0,
        Math.min(initialSegmentIndex, Math.max(0, media.segments.length - 1))
      );
      setActiveIndex(clamped);
      setMergeSpan(1);
      setSelectedPhrase(null);
      setMode((prev) => (prev === 'dictation' ? 'shadowing' : prev));
    }
  }, [initialSegmentIndex, media.segments.length]);

  // Rehydrate locally uploaded audio/video from IndexedDB if transient blob URL expired
  useEffect(() => {
    if (media.audioUrl || media.videoUrl || !media.mediaBlobKey) {
      setRehydratedMediaUrl(null);
      return;
    }
    let active = true;
    let createdUrl: string | null = null;
    createObjectUrlFromBlobKey(media.mediaBlobKey).then((url) => {
      if (!active) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      createdUrl = url;
      setRehydratedMediaUrl(url);
    });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [media.audioUrl, media.videoUrl, media.mediaBlobKey]);

  const effectiveVideoUrl =
    media.videoUrl || (media.kind === 'video' ? rehydratedMediaUrl || undefined : undefined);
  const effectiveAudioUrl =
    media.audioUrl || (media.kind !== 'video' ? rehydratedMediaUrl || undefined : undefined);

  const activeRange = useMemo(
    () => mergeSentenceRange(media.segments, activeIndex, mergeSpan),
    [media.segments, activeIndex, mergeSpan]
  );

  const primarySegment = media.segments[activeRange.startIndex] || media.segments[0];
  const segmentAssessments = primarySegment?.assessments || [];
  const activeAssessment =
    segmentAssessments[selectedAttemptIdx] ||
    segmentAssessments[segmentAssessments.length - 1] ||
    null;

  // Build extra IPA lookup map from AI assessments on this segment
  const assessmentIpaMap = useMemo(() => {
    const map: Record<string, string> = {};
    const words = activeAssessment?.words || [];
    for (const w of words) {
      const key = w.word
        .toLowerCase()
        .replace(/[’‘`]/g, "'")
        .replace(/^[^a-z']+|[^a-z']+$/g, '');
      if (key && w.ipa) {
        map[key] = w.ipa;
      }
    }
    return map;
  }, [activeAssessment]);

  useEffect(() => {
    setSelectedAttemptIdx(Math.max(0, segmentAssessments.length - 1));
  }, [primarySegment?.id, segmentAssessments.length]);

  // Rehydrate shadowing recording audio from IndexedDB when switching segment/attempt
  useEffect(() => {
    if (!activeAssessment) {
      setLastUserAudioUrl(null);
      return;
    }
    if (activeAssessment.audioDataUrl) {
      setLastUserAudioUrl(activeAssessment.audioDataUrl);
      return;
    }
    if (!activeAssessment.recordingBlobKey) {
      setLastUserAudioUrl(null);
      return;
    }

    let active = true;
    let createdUrl: string | null = null;
    createObjectUrlFromBlobKey(activeAssessment.recordingBlobKey).then((url) => {
      if (!active) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      createdUrl = url;
      setLastUserAudioUrl(url);
    });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [activeAssessment]);

  // Apply playbackRate changes immediately to active audio/video/TTS elements
  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = playbackRate;
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
    if (ttsAudioRef.current) ttsAudioRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  const stopAllPlayback = useCallback(() => {
    audioRef.current?.pause();
    videoRef.current?.pause();
    ttsAudioRef.current?.pause();
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    return () => {
      stopAllPlayback();
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
    };
  }, [stopAllPlayback]);

  // Keep native media element synced with speed, loop bounds, and segment progress
  const handleMediaTimeUpdate = (el: HTMLMediaElement) => {
    const span = Math.max(0.1, activeRange.endSec - activeRange.startSec);
    const ratio = (el.currentTime - activeRange.startSec) / span;
    setPlaybackProgress(Math.min(1, Math.max(0, ratio)));

    if (el.currentTime >= activeRange.endSec) {
      if (loopEnabled) {
        el.currentTime = activeRange.startSec;
        setPlaybackProgress(0);
        el.play().catch(() => setIsPlaying(false));
      } else {
        el.pause();
        setIsPlaying(false);
        setPlaybackProgress(1);
      }
    }
  };

  const resolvedVoice = media.voiceName || preferences.preferredVoice || 'Kore';

  const playCurrentRange = useCallback(async () => {
    setAudioError(null);

    // 1. If we have a real local/bundled/rehydrated video or audio file, play the exact segment window
    const mediaEl = effectiveVideoUrl
      ? videoRef.current
      : effectiveAudioUrl
      ? audioRef.current
      : null;
    if (mediaEl) {
      mediaEl.playbackRate = playbackRate;
      mediaEl.currentTime = activeRange.startSec;
      try {
        await mediaEl.play();
        setIsPlaying(true);
      } catch {
        setAudioError('浏览器阻止了自动播放，请再次点击播放按钮。');
        setIsPlaying(false);
      }
      return;
    }

    // 2. Otherwise synthesize natural native audio via Gemini 3.8 TTS (cached per sentence)
    setIsLoadingAudio(true);
    try {
      const dataUrl = await fetchTtsAudioUrl(activeRange.combinedText, resolvedVoice);
      if (ttsAudioRef.current) {
        ttsAudioRef.current.pause();
      }
      const player = new Audio(dataUrl);
      player.playbackRate = playbackRate;
      ttsAudioRef.current = player;
      player.onended = () => {
        if (loopEnabled) {
          player.currentTime = 0;
          player.play().catch(() => setIsPlaying(false));
        } else {
          setIsPlaying(false);
        }
      };
      await player.play();
      setIsPlaying(true);
    } catch (err) {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(activeRange.combinedText);
        utter.lang = 'en-US';
        utter.rate = playbackRate;
        utter.onend = () => setIsPlaying(false);
        utter.onerror = () => setIsPlaying(false);
        window.speechSynthesis.speak(utter);
        setIsPlaying(true);
      } else {
        setAudioError(err instanceof Error ? err.message : '音频播放失败');
      }
    } finally {
      setIsLoadingAudio(false);
    }
  }, [effectiveAudioUrl, effectiveVideoUrl, resolvedVoice, activeRange, playbackRate, loopEnabled]);

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      stopAllPlayback();
    } else {
      playCurrentRange();
    }
  }, [isPlaying, stopAllPlayback, playCurrentRange]);

  const playWordSample = async (word: string) => {
    if (!word) return;
    try {
      const dataUrl = await fetchTtsAudioUrl(word, resolvedVoice);
      const player = new Audio(dataUrl);
      await player.play();
    } catch {
      if ('speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(word);
        utter.lang = 'en-US';
        window.speechSynthesis.speak(utter);
      }
    }
  };

  // Start / Stop real microphone shadowing recording -> persist in IndexedDB + Gemini Assessment
  const startRecording = useCallback(async () => {
    stopAllPlayback();
    setAssessError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setAssessError('当前浏览器环境不支持麦克风录音权限。');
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
      const startedAt = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        const durationSec = Math.max(0.5, (Date.now() - startedAt) / 1000);
        const blob = new Blob(chunksRef.current, { type: mimeType.split(';')[0] });
        const objectUrl = URL.createObjectURL(blob);
        const recordingBlobKey = `rec-blob-${Date.now()}`;
        void saveBlobRecord(recordingBlobKey, blob);
        setLastUserAudioUrl(objectUrl);

        setIsAssessing(true);
        try {
          const base64 = await blobToBase64(blob);
          const aiResult = await requestPronunciationAssessment(
            activeRange.combinedText,
            base64,
            blob.type || 'audio/webm'
          );

          const nextAttemptNum = (primarySegment.assessments?.length || 0) + 1;
          const newAssessment: PronunciationAssessment = {
            id: `as-${Date.now()}`,
            segmentId: primarySegment.id,
            attemptNumber: nextAttemptNum,
            createdAt: new Date().toISOString(),
            referenceText: activeRange.combinedText,
            ...aiResult,
            audioDataUrl: objectUrl,
            recordingBlobKey,
            durationSec: Number(durationSec.toFixed(1)),
          };

          const updatedSegments = media.segments.map((seg) =>
            seg.id === primarySegment.id
              ? {
                  ...seg,
                  assessments: [...(seg.assessments || []), newAssessment],
                }
              : seg
          );
          onUpdateMedia({
            ...media,
            segments: updatedSegments,
            updatedAt: new Date().toISOString(),
          });
          onRecordPractice(1, 1);
        } catch (err) {
          setAssessError(
            err instanceof Error ? err.message : 'AI 发音评估暂时不可用，请稍后重试。'
          );
        } finally {
          setIsAssessing(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => Number((s + 0.1).toFixed(1)));
      }, 100);
    } catch {
      setAssessError('未能获取麦克风权限，请在浏览器地址栏允许访问麦克风。');
    }
  }, [stopAllPlayback, activeRange.combinedText, primarySegment, media, onUpdateMedia, onRecordPractice]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  const handleExplainSentence = async () => {
    if (!primarySegment) return;
    setIsExplaining(true);
    setExplainError(null);
    try {
      const breakdown: SentenceBreakdown = await requestSentenceBreakdown(
        activeRange.combinedText,
        media.title
      );
      const updatedSegments = media.segments.map((seg) =>
        seg.id === primarySegment.id ? { ...seg, breakdown } : seg
      );
      onUpdateMedia({ ...media, segments: updatedSegments });
    } catch (err) {
      setExplainError(err instanceof Error ? err.message : 'AI 讲解请求失败');
    } finally {
      setIsExplaining(false);
    }
  };

  const selectSegment = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(media.segments.length - 1, idx));
      stopAllPlayback();
      setActiveIndex(clamped);
      setMergeSpan(1);
      setPlaybackProgress(0);
      setSelectedPhrase(null);
      if (media.lastSegmentIndex !== clamped) {
        onUpdateMedia({
          ...media,
          lastSegmentIndex: clamped,
          updatedAt: new Date().toISOString(),
        });
      }
    },
    [media, onUpdateMedia, stopAllPlayback]
  );

  const handleModeChange = useCallback(
    (nextMode: PracticeMode) => {
      setMode(nextMode);
      setSelectedPhrase(null);
      if (media.lastMode !== nextMode) {
        onUpdateMedia({
          ...media,
          lastMode: nextMode,
          updatedAt: new Date().toISOString(),
        });
      }
    },
    [media, onUpdateMedia]
  );

  const canMergeMore = activeRange.endIndex < media.segments.length - 1;
  const canShrinkMerge = mergeSpan > 1;

  // Resolve custom hotkeys from preferences
  const hotkeys = useMemo(
    () => ({
      playPause: resolveHotkey('studio.playPause', preferences.customHotkeys),
      prevLine: resolveHotkey('studio.prevLine', preferences.customHotkeys),
      nextLine: resolveHotkey('studio.nextLine', preferences.customHotkeys),
      record: resolveHotkey('studio.record', preferences.customHotkeys),
      mergeMore: resolveHotkey('studio.mergeMore', preferences.customHotkeys),
      mergeLess: resolveHotkey('studio.mergeLess', preferences.customHotkeys),
      toggleHide: resolveHotkey('studio.toggleHide', preferences.customHotkeys),
    }),
    [preferences.customHotkeys]
  );

  // Studio keyboard shortcuts (respecting custom hotkey bindings)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || posterOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (matchesHotkeyEvent(e, hotkeys.playPause)) {
        e.preventDefault();
        togglePlay();
      } else if (matchesHotkeyEvent(e, hotkeys.prevLine) && activeIndex > 0) {
        e.preventDefault();
        selectSegment(activeIndex - 1);
      } else if (
        matchesHotkeyEvent(e, hotkeys.nextLine) &&
        activeIndex < media.segments.length - 1
      ) {
        e.preventDefault();
        selectSegment(activeIndex + 1);
      } else if (matchesHotkeyEvent(e, hotkeys.mergeMore) && canMergeMore) {
        e.preventDefault();
        setMergeSpan((s) => s + 1);
      } else if (matchesHotkeyEvent(e, hotkeys.mergeLess) && canShrinkMerge) {
        e.preventDefault();
        setMergeSpan((s) => Math.max(1, s - 1));
      } else if (matchesHotkeyEvent(e, hotkeys.toggleHide) && mode !== 'dictation') {
        e.preventDefault();
        setSubtitleMode((m) => (m === 'hidden' ? 'bilingual' : 'hidden'));
      } else if (
        matchesHotkeyEvent(e, hotkeys.record) &&
        mode === 'shadowing' &&
        !isAssessing
      ) {
        e.preventDefault();
        if (isRecording) {
          stopRecording();
        } else {
          startRecording();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    hotkeys,
    posterOpen,
    activeIndex,
    media.segments.length,
    canMergeMore,
    canShrinkMerge,
    mode,
    isAssessing,
    isRecording,
    togglePlay,
    selectSegment,
    startRecording,
    stopRecording,
  ]);

  // Drag-to-select phrase lookup handler (supports 2-100 char multi-word expressions)
  const handleSentenceSelection = () => {
    const sel = window.getSelection()?.toString().replace(/\s+/g, ' ').trim() || '';
    if (sel.length >= 2 && sel.length <= 100 && /\s/.test(sel)) {
      setSelectedPhrase(sel);
    } else if (!sel) {
      setSelectedPhrase(null);
    }
  };

  // Render clickable words (+ optional inline IPA) in Listen / Shadowing stage
  const renderInteractiveSentence = (text: string) => {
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
      const ipa = showIpa ? lookupInlineIpa(cleanWord, assessmentIpaMap) : null;

      if (showIpa) {
        return (
          <button
            key={idx}
            type="button"
            onClick={() => {
              const sel = window.getSelection()?.toString().trim() || '';
              if (sel.length > cleanWord.length + 1) return;
              onLookupWord(
                cleanWord,
                activeRange.combinedText,
                media.title,
                media.id,
                activeRange.startIndex
              );
            }}
            className="inline-flex flex-col items-center align-bottom rounded px-0.5 py-0.5 mr-1 mb-1 hover:bg-indigo-500/15 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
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
          onClick={() => {
            const sel = window.getSelection()?.toString().trim() || '';
            if (sel.length > cleanWord.length + 1) return;
            onLookupWord(
              cleanWord,
              activeRange.combinedText,
              media.title,
              media.id,
              activeRange.startIndex
            );
          }}
          className="inline rounded px-0.5 -mx-0.5 hover:bg-indigo-500/15 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
          title={`点击查询 "${cleanWord}"`}
        >
          {part}
        </button>
      );
    });
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Studio Top Bar (Clean 3-Zone Contract) */}
      <div className="sticky top-0 lg:top-0 z-20 bg-white/95 dark:bg-[#11141E]/95 backdrop-blur border-b border-slate-200/90 dark:border-slate-800 px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              stopAllPlayback();
              onBackToLibrary();
            }}
            className="p-2 -ml-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors shrink-0"
            aria-label="返回资料库"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-50 truncate">
              {media.title}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
              {media.sourceLabel} · 第 {activeRange.startIndex + 1}
              {activeRange.count > 1 ? `–${activeRange.endIndex + 1}` : ''} / {media.segments.length} 句 ·{' '}
              {activeRange.durationSec}s
            </p>
          </div>
        </div>

        {/* Practice Mode Segmented Switcher: 听 | 跟读 | 听写 */}
        <div
          className="flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/90 shrink-0"
          role="tablist"
          aria-label="练习模式切换"
        >
          {(
            [
              { id: 'listen', label: '听' },
              { id: 'shadowing', label: '跟读' },
              { id: 'dictation', label: '听写' },
            ] as { id: PracticeMode; label: string }[]
          ).map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleModeChange(item.id)}
                className={`px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-[#1A1F2E] text-indigo-600 dark:text-indigo-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto px-5 sm:px-8 py-6 grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Interactive Stage (7 cols) */}
        <div className="xl:col-span-7 space-y-6">
          {/* Media Stage Card */}
          <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] overflow-hidden">
            {/* Visual Backdrop or Real Video */}
            {effectiveVideoUrl ? (
              <div className="aspect-video bg-black relative">
                <video
                  ref={videoRef}
                  src={effectiveVideoUrl}
                  onTimeUpdate={(e) => handleMediaTimeUpdate(e.currentTarget)}
                  className="w-full h-full object-contain"
                  playsInline
                />
              </div>
            ) : (
              <div className="relative h-32 sm:h-36 bg-slate-900 overflow-hidden flex items-end">
                {media.coverUrl && (
                  <img
                    src={media.coverUrl}
                    alt={media.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-80"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/20" />
                <div className="relative z-10 w-full px-5 py-4 flex items-end justify-between gap-4">
                  <div className="space-y-0.5">
                    <p className="text-xs font-mono-tabular text-indigo-300">
                      循环第 {activeRange.startIndex + 1}
                      {activeRange.count > 1 ? `–${activeRange.endIndex + 1}` : ''} 句 ·{' '}
                      {formatTimestamp(activeRange.startSec)} – {formatTimestamp(activeRange.endSec)}
                    </p>
                    <p className="text-xs text-slate-300">
                      {effectiveAudioUrl
                        ? media.mediaBlobKey
                          ? '离线原声精准切片 · 已持久化'
                          : '本地原声精准切片'
                        : 'Enjoy AI 母语人声合成'}
                    </p>
                  </div>
                  {/* Animated subtle audio bar visualizer while playing */}
                  <div className="flex items-end gap-1 h-6" aria-hidden="true">
                    {[12, 20, 15, 24, 17, 22, 13, 18].map((h, i) => (
                      <span
                        key={i}
                        style={{ height: isPlaying ? `${h}px` : '5px' }}
                        className={`w-1 rounded-full transition-all duration-200 ${
                          isPlaying ? 'bg-indigo-400 animate-pulse' : 'bg-white/30'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                {(effectiveAudioUrl || effectiveVideoUrl) && (
                  <div
                    className="absolute bottom-0 inset-x-0 h-1 bg-white/15"
                    role="progressbar"
                    aria-label="当前句播放进度"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(playbackProgress * 100)}
                  >
                    <div
                      className="h-full bg-indigo-400 transition-[width] duration-150"
                      style={{ width: `${Math.round(playbackProgress * 100)}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Hidden Native Audio Element for Bundled / Uploaded Audio */}
            {effectiveAudioUrl && (
              <audio
                ref={audioRef}
                src={effectiveAudioUrl}
                onTimeUpdate={(e) => handleMediaTimeUpdate(e.currentTarget)}
              />
            )}

            {/* Active Sentence Focus Stage */}
            <div className="p-5 space-y-4">
              {mode !== 'dictation' ? (
                <div
                  className="space-y-3"
                  onMouseUp={handleSentenceSelection}
                  onTouchEnd={handleSentenceSelection}
                >
                  {subtitleMode === 'hidden' ? (
                    <div className="py-6 text-center text-sm text-slate-400 dark:text-slate-500">
                      字幕已隐藏（盲听模式）· 点击下方「盲听」按钮或按{' '}
                      <kbd className="font-mono-tabular font-semibold">
                        {formatHotkeyLabel(hotkeys.toggleHide)}
                      </kbd>{' '}
                      恢复字幕
                    </div>
                  ) : (
                    <>
                      <p
                        className="text-xl sm:text-2xl font-semibold leading-snug tracking-tight text-slate-900 dark:text-slate-50 select-text"
                        data-testid="studio-active-sentence"
                      >
                        {renderInteractiveSentence(activeRange.combinedText)}
                      </p>

                      {/* Drag-Select Phrase Lookup Bar */}
                      {selectedPhrase && (
                        <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30">
                          <button
                            type="button"
                            onClick={() => {
                              onLookupWord(
                                selectedPhrase,
                                activeRange.combinedText,
                                media.title,
                                media.id,
                                activeRange.startIndex
                              );
                              setSelectedPhrase(null);
                              window.getSelection()?.removeAllRanges();
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-200 hover:underline truncate"
                          >
                            <Search className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">查短语「{selectedPhrase}」</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPhrase(null);
                              window.getSelection()?.removeAllRanges();
                            }}
                            className="p-1 text-indigo-500 hover:text-indigo-700 dark:hover:text-indigo-200 shrink-0"
                            aria-label="取消划词选区"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      {subtitleMode === 'bilingual' && activeRange.combinedTranslation && (
                        <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 leading-relaxed">
                          {activeRange.combinedTranslation}
                        </p>
                      )}
                      <p className="text-xs text-slate-400 dark:text-slate-500">
                        点击单词或划选短语可即刻语境查词并收录到生词本
                      </p>
                    </>
                  )}
                </div>
              ) : (
                <DictationPanel
                  sentence={activeRange.combinedText}
                  onComplete={() => onRecordPractice(1, 0)}
                />
              )}

              {audioError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{audioError}</p>
              )}

              {/* Playback & Enjoy Echo Controls Bar */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={activeIndex <= 0}
                    onClick={() => selectSegment(activeIndex - 1)}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-35"
                    aria-label="上一句"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={togglePlay}
                    disabled={isLoadingAudio}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    {isLoadingAudio ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : isPlaying ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4 fill-current" />
                    )}
                    {isPlaying ? '暂停原声' : '播放原声'}
                    <kbd className="hidden sm:inline-block ml-0.5 px-1 py-0.5 text-[10px] font-mono-tabular rounded bg-white/15 text-white/90">
                      {formatHotkeyLabel(hotkeys.playPause)}
                    </kbd>
                  </button>

                  <button
                    type="button"
                    disabled={activeIndex >= media.segments.length - 1}
                    onClick={() => selectSegment(activeIndex + 1)}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-35"
                    aria-label="下一句"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                {/* Speed, Loop, IPA, Subtitle & Echo +/− Merge Controls */}
                <div className="flex flex-wrap items-center gap-2">
                  {/* Speed cycle */}
                  <button
                    type="button"
                    onClick={() => {
                      const idx = SPEED_OPTIONS.indexOf(playbackRate);
                      const nextIdx = idx === -1 ? 3 : (idx + 1) % SPEED_OPTIONS.length;
                      setPlaybackRate(SPEED_OPTIONS[nextIdx]);
                    }}
                    className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-mono-tabular font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    aria-label={`当前倍速 ${playbackRate} 倍，点击切换语速`}
                  >
                    {playbackRate}×
                  </button>

                  {/* Loop toggle */}
                  <button
                    type="button"
                    onClick={() => setLoopEnabled((v) => !v)}
                    aria-pressed={loopEnabled}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                      loopEnabled
                        ? 'border-indigo-300 dark:border-indigo-500/60 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                    aria-label="切换单句循环"
                  >
                    <Repeat className="h-3.5 w-3.5" />
                    循环
                  </button>

                  {/* Inline IPA Toggle */}
                  {mode !== 'dictation' && (
                    <button
                      type="button"
                      onClick={() => setShowIpa((v) => !v)}
                      aria-pressed={showIpa}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-mono-tabular font-semibold transition-colors whitespace-nowrap ${
                        showIpa
                          ? 'border-indigo-300 dark:border-indigo-500/60 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                      aria-label="切换逐词音标 IPA 显示"
                    >
                      音标 IPA
                    </button>
                  )}

                  {/* Subtitle toggle */}
                  {mode !== 'dictation' && (
                    <button
                      type="button"
                      onClick={() =>
                        setSubtitleMode((m) =>
                          m === 'bilingual' ? 'en' : m === 'en' ? 'hidden' : 'bilingual'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      {subtitleMode === 'hidden' ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                      {subtitleMode === 'bilingual'
                        ? '双语'
                        : subtitleMode === 'en'
                        ? '仅英文'
                        : '盲听'}
                    </button>
                  )}

                  {/* Enjoy Echo + / - Range Merge */}
                  <div
                    className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden"
                    role="group"
                    aria-label="合并连续句子循环"
                  >
                    <button
                      type="button"
                      disabled={!canShrinkMerge}
                      onClick={() => setMergeSpan((s) => Math.max(1, s - 1))}
                      className="px-2.5 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-35"
                      aria-label="从循环中去掉最后一句"
                      title="去掉一句"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="px-2 text-xs font-mono-tabular text-slate-600 dark:text-slate-300 border-x border-slate-200 dark:border-slate-700 whitespace-nowrap">
                      {activeRange.count} 句
                    </span>
                    <button
                      type="button"
                      disabled={!canMergeMore}
                      onClick={() => setMergeSpan((s) => s + 1)}
                      className="px-2.5 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-35"
                      aria-label="把下一句并入循环"
                      title="并入下一句连读"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
              <p className="hidden sm:block text-[11px] text-slate-400 dark:text-slate-500">
                快捷键：{formatHotkeyLabel(hotkeys.playPause)} 播放/暂停 ·{' '}
                {formatHotkeyLabel(hotkeys.prevLine)}/{formatHotkeyLabel(hotkeys.nextLine)} 切换句子 ·{' '}
                {formatHotkeyLabel(hotkeys.mergeMore)}/{formatHotkeyLabel(hotkeys.mergeLess)} 连读 ·{' '}
                {formatHotkeyLabel(hotkeys.toggleHide)} 盲听 ·{' '}
                {formatHotkeyLabel(hotkeys.record)} 录音 · 按 ? 查看全部
              </p>
            </div>
          </div>

          {/* Mode-Specific Interactive Deck below Stage */}
          {mode === 'shadowing' && (
            <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] p-6 space-y-6">
              {/* Recorder Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    跟读录音与 AI 音素评估
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    听完原声后直接跟读，录音自动本地持久化，支持生成 9:16 打卡海报
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {activeAssessment && !isRecording && (
                    <button
                      type="button"
                      onClick={() => setPosterOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <ImageIcon className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                      生成练习海报
                    </button>
                  )}

                  {lastUserAudioUrl && !isRecording && (
                    <button
                      type="button"
                      onClick={() => {
                        const clip = new Audio(lastUserAudioUrl);
                        clip.play().catch(() => {});
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      回放我的录音
                    </button>
                  )}

                  {isRecording ? (
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold whitespace-nowrap"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" />
                      结束录音 ({recordSeconds.toFixed(1)}s)
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={startRecording}
                      disabled={isAssessing}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-50 whitespace-nowrap"
                    >
                      {isAssessing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Mic className="h-4 w-4" />
                      )}
                      {isAssessing ? 'AI 正在评分...' : '开始跟读录音'}
                      {!isAssessing && (
                        <kbd className="hidden sm:inline-block ml-0.5 px-1 py-0.5 text-[10px] font-mono-tabular rounded bg-white/15 text-white/90">
                          {formatHotkeyLabel(hotkeys.record)}
                        </kbd>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {assessError && (
                <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300">
                  {assessError}
                </div>
              )}

              <PronunciationPanel
                assessments={segmentAssessments}
                selectedAttemptIndex={selectedAttemptIdx}
                onSelectAttempt={setSelectedAttemptIdx}
                onPlayWord={playWordSample}
              />
            </div>
          )}

          {mode === 'listen' && (
            <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    AI 句法拆解与地道讲解
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    解析停顿意群、核心句式与口语地道表达，不再死记孤立翻译
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExplainSentence}
                  disabled={isExplaining}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isExplaining ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {primarySegment?.breakdown ? '重新生成讲解' : 'AI 讲解这一句'}
                </button>
              </div>

              {explainError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{explainError}</p>
              )}

              {primarySegment?.breakdown ? (
                <div className="space-y-5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      朗读意群断句
                    </p>
                    <p className="font-mono-tabular text-sm text-indigo-700 dark:text-indigo-300 bg-indigo-50/70 dark:bg-indigo-500/10 p-3.5 rounded-lg">
                      {primarySegment.breakdown.phrasing}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        句式结构要点
                      </p>
                      {primarySegment.breakdown.grammarPoints.map((gp, i) => (
                        <div key={i} className="space-y-1">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {gp.label}
                          </p>
                          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {gp.explanation}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        地道表达积累
                      </p>
                      {primarySegment.breakdown.keyExpressions.map((exp, i) => (
                        <div key={i} className="space-y-1">
                          <div className="flex items-baseline gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onLookupWord(
                                  exp.phrase,
                                  primarySegment.text,
                                  media.title,
                                  media.id,
                                  activeRange.startIndex
                                )
                              }
                              className="text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline text-left"
                            >
                              {exp.phrase}
                            </button>
                            {exp.ipa && (
                              <span className="font-mono-tabular text-[11px] text-slate-400">
                                {exp.ipa}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-800 dark:text-slate-200">
                            {exp.meaning}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {exp.usage}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {primarySegment.breakdown.culturalNote && (
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        语音与语境提示：
                      </span>
                      {primarySegment.breakdown.culturalNote}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  点击右上角「AI 讲解这一句」，自动拆解当前句子的意群停顿、连读规律与核心短语。
                </p>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Synchronized Interactive Transcript (5 cols) */}
        <aside className="xl:col-span-5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131620] overflow-hidden xl:sticky xl:top-20">
          <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
              字幕列表
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              EN · 中文 · 共 {media.segments.length} 句
            </span>
          </div>

          <ul
            className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[640px] overflow-y-auto"
            aria-label="句子字幕列表"
          >
            {media.segments.map((seg, idx) => {
              const inRange =
                idx >= activeRange.startIndex && idx <= activeRange.endIndex;
              const bestScore = seg.assessments?.length
                ? Math.max(...seg.assessments.map((a) => a.pronunciationScore))
                : null;
              const attemptCount = seg.assessments?.length || 0;

              return (
                <li key={seg.id}>
                  <button
                    type="button"
                    onClick={() => selectSegment(idx)}
                    aria-current={inRange ? 'true' : undefined}
                    className={`w-full text-left px-5 py-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 ${
                      inRange
                        ? 'bg-indigo-50/75 dark:bg-indigo-500/12'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-mono-tabular text-xs text-slate-400 dark:text-slate-500">
                        {formatTimestamp(seg.startSec)}
                      </span>
                      {bestScore !== null && (
                        <span
                          className={`font-mono-tabular text-xs font-semibold ${
                            getScoreBand(bestScore).textClass
                          }`}
                        >
                          {attemptCount} 次录音 · 最高 {bestScore}
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-sm leading-relaxed ${
                        inRange
                          ? 'font-semibold text-indigo-950 dark:text-indigo-100'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {seg.text}
                    </p>
                    {subtitleMode === 'bilingual' && seg.translation && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {seg.translation}
                      </p>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>

      {/* 9:16 Practice Poster Modal */}
      <PracticePosterModal
        open={posterOpen}
        onClose={() => setPosterOpen(false)}
        title={media.title}
        sourceLabel={media.sourceLabel}
        sentence={activeRange.combinedText}
        translation={activeRange.combinedTranslation}
        coverUrl={media.coverUrl}
        assessment={activeAssessment}
      />
    </div>
  );
};
