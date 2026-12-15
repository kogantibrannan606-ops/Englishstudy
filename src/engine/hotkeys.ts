import type { HotkeyActionId } from '../types/enjoy';

export interface HotkeyDefinition {
  id: HotkeyActionId;
  category: 'studio' | 'global';
  labelZh: string;
  labelEn: string;
  defaultKey: string;
}

export const HOTKEY_DEFINITIONS: HotkeyDefinition[] = [
  {
    id: 'studio.playPause',
    category: 'studio',
    labelZh: '播放 / 暂停当前句',
    labelEn: 'Play / Pause current line',
    defaultKey: 'Space',
  },
  {
    id: 'studio.prevLine',
    category: 'studio',
    labelZh: '上一句',
    labelEn: 'Previous line',
    defaultKey: 'ArrowLeft',
  },
  {
    id: 'studio.nextLine',
    category: 'studio',
    labelZh: '下一句',
    labelEn: 'Next line',
    defaultKey: 'ArrowRight',
  },
  {
    id: 'studio.record',
    category: 'studio',
    labelZh: '开始 / 结束跟读录音',
    labelEn: 'Start / Stop shadowing recording',
    defaultKey: 'r',
  },
  {
    id: 'studio.mergeMore',
    category: 'studio',
    labelZh: '并入下一句连读',
    labelEn: 'Merge next line into Echo range',
    defaultKey: '+',
  },
  {
    id: 'studio.mergeLess',
    category: 'studio',
    labelZh: '缩减连读范围',
    labelEn: 'Shrink Echo range',
    defaultKey: '-',
  },
  {
    id: 'studio.toggleHide',
    category: 'studio',
    labelZh: '切换盲听遮罩 / 字幕显示',
    labelEn: 'Toggle masked / hidden subtitle',
    defaultKey: 'h',
  },
  {
    id: 'nav.studio',
    category: 'global',
    labelZh: '跳转到工作室',
    labelEn: 'Go to Studio',
    defaultKey: 's',
  },
  {
    id: 'nav.craft',
    category: 'global',
    labelZh: '跳转到创作 Craft',
    labelEn: 'Go to Craft',
    defaultKey: 'c',
  },
  {
    id: 'nav.search',
    category: 'global',
    labelZh: '搜索资料库',
    labelEn: 'Search library',
    defaultKey: '/',
  },
  {
    id: 'global.help',
    category: 'global',
    labelZh: '打开 / 关闭快捷键面板',
    labelEn: 'Toggle hotkeys cheatsheet',
    defaultKey: '?',
  },
];

export function resolveHotkey(
  actionId: HotkeyActionId,
  customHotkeys?: Partial<Record<HotkeyActionId, string>>
): string {
  const custom = customHotkeys?.[actionId];
  if (custom && custom.trim().length > 0) return custom.trim();
  const def = HOTKEY_DEFINITIONS.find((d) => d.id === actionId);
  return def?.defaultKey || '';
}

export function formatHotkeyLabel(binding: string): string {
  if (!binding) return '—';
  if (binding === 'Space' || binding === ' ') return 'Space';
  if (binding === 'ArrowLeft') return '←';
  if (binding === 'ArrowRight') return '→';
  if (binding === 'ArrowUp') return '↑';
  if (binding === 'ArrowDown') return '↓';
  return binding.length === 1 ? binding.toUpperCase() : binding;
}

export function normalizeKeyboardEventToBinding(e: KeyboardEvent): string | null {
  if (e.key === ' ' || e.code === 'Space') return 'Space';
  if (['Shift', 'Control', 'Alt', 'Meta', 'Escape', 'Tab'].includes(e.key)) {
    return null;
  }
  if (e.key.startsWith('Arrow')) return e.key;
  if (e.key.length === 1) return e.key.toLowerCase();
  return null;
}

export function matchesHotkeyEvent(
  e: Pick<KeyboardEvent, 'key' | 'code'>,
  binding: string
): boolean {
  if (!binding) return false;
  if (binding === 'Space') {
    return e.code === 'Space' || e.key === ' ';
  }
  if (binding === '+') {
    return e.key === '+' || e.key === '=';
  }
  if (binding === '?') {
    return e.key === '?';
  }
  if (binding.startsWith('Arrow')) {
    return e.key === binding;
  }
  return e.key.toLowerCase() === binding.toLowerCase();
}
