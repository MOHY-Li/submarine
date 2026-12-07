import type { DocIndexItem, DocStats, MetaEntry, TocItem } from './bridge';

export type ResolvedTheme = 'abyss' | 'surface' | 'logbook' | 'trench';
export type ThemeChoice = 'auto' | ResolvedTheme;
export type FontStyle = 'sans' | 'serif' | 'kai' | 'maple' | 'mono' | 'custom';
export type ContentWidth = 'classic' | 'wide' | 'full';
export type ViewMode = 'preview' | 'split' | 'edit';
export type DocNavTab = 'toc' | 'index';
export type OverlayKind = 'none' | 'toc' | 'find' | 'palette' | 'lightbox';

export const DEFAULT_SIDEBAR_WIDTH = 248;

const SANS_STACK =
  '"Inter", -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Noto Sans CJK SC", "Segoe UI", sans-serif';
const SERIF_STACK =
  '"Newsreader", "Iowan Old Style", "Palatino Linotype", "Songti SC", "Source Han Serif SC", "Noto Serif CJK SC", Georgia, serif';
const KAI_STACK =
  '"LXGW WenKai", "Kaiti SC", "STKaiti", "BiauKai", "Songti SC", Georgia, serif';
const MAPLE_STACK =
  '"Maple Mono NF CN", "Maple Mono", "JetBrainsMono Nerd Font", ui-monospace, "PingFang SC", monospace';
const MONO_STACK =
  '"Maple Mono NF CN", "JetBrainsMono Nerd Font", "JetBrains Mono", "Maple Mono", "SF Mono", ui-monospace, "Cascadia Code", "Fira Code", Menlo, Consolas, "PingFang SC", monospace';

function quoteFont(name: string): string {
  const safe = name.replace(/["\\]/g, '').trim();
  return safe ? `"${safe}"` : '';
}

export function resolveBodyFontStack(style: FontStyle, custom: string): string {
  switch (style) {
    case 'serif':
      return SERIF_STACK;
    case 'kai':
      return KAI_STACK;
    case 'maple':
      return MAPLE_STACK;
    case 'mono':
      return MONO_STACK;
    case 'custom': {
      const q = quoteFont(custom);
      return q ? `${q}, ${SANS_STACK}` : SANS_STACK;
    }
    default:
      return SANS_STACK;
  }
}

export function resolveMonoFontStack(monoFont: string): string {
  if (!monoFont || monoFont === 'auto') return MONO_STACK;
  const q = quoteFont(monoFont);
  return q ? `${q}, ${MONO_STACK}` : MONO_STACK;
}

export interface LibraryItem {
  path: string;
  name: string;
  kind: 'file' | 'folder';
  collapsed?: boolean;
}

export const THEME_CHOICES: { id: ThemeChoice; label: string }[] = [
  { id: 'auto', label: 'Auto 自动' },
  { id: 'abyss', label: 'Abyss 深海' },
  { id: 'surface', label: 'Surface 海面' },
  { id: 'logbook', label: 'Logbook 日志' },
  { id: 'trench', label: 'Trench 海沟' },
];

const LEGACY_THEME_MAP: Record<string, ThemeChoice> = {
  paper: 'logbook',
  light: 'surface',
  night: 'trench',
};

export function normalizeThemeChoice(input?: string | null): ThemeChoice | null {
  if (!input) return null;
  const lower = input.toLowerCase();
  if (THEME_CHOICES.some((t) => t.id === lower)) return lower as ThemeChoice;
  return LEGACY_THEME_MAP[lower] ?? null;
}

export function systemPrefersDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches)
  );
}

export function resolveTheme(choice: ThemeChoice): ResolvedTheme {
  if (choice === 'auto') {
    return systemPrefersDark() ? 'abyss' : 'surface';
  }
  return choice;
}

export function themeKindOf(choice: ThemeChoice): 'light' | 'dark' {
  const resolved = resolveTheme(choice);
  return resolved === 'abyss' || resolved === 'trench' ? 'dark' : 'light';
}

export interface AppState {
  path: string;
  name: string;
  baseDir: string;
  raw: string;
  savedRaw: string;
  readonly: boolean;
  dirty: boolean;
  saving: boolean;
  saveError: boolean;
  toc: TocItem[];
  docIndex: DocIndexItem[];
  meta: MetaEntry[];
  stats: DocStats;
  mode: ViewMode;
  theme: ThemeChoice;
  glass: boolean;
  glassClarity: number;
  font: FontStyle;
  bodyFontCustom: string;
  monoFont: string;
  fontLigatures: boolean;
  width: ContentWidth;
  fontSize: number;
  lineHeight: number;
  vimEnabled: boolean;
  autoSaveDelay: number;
  editorFontSize: number;
  editorLineNumbers: boolean;
  quietTopbar: boolean;
  spotlight: boolean;
  lastDocPath: string;
  sidebarOpen: boolean;
  docNavTab: DocNavTab;
  filesSectionOpen: boolean;
  sidebarWidth: number;
  library: LibraryItem[];
  overlay: OverlayKind;
  history: string[];
  historyIndex: number;
}

const PREF_KEY = 'submarine.prefs.v1';
const LOGBOOK_KEY = 'submarine.logbook.v1';
const MAX_LOGBOOK_ENTRIES = 120;

export interface ScrollPos {
  ratio: number;
  top: number;
  updatedAt: number;
}

type LogbookMap = Record<string, ScrollPos>;

function loadLogbook(): LogbookMap {
  try {
    const raw = localStorage.getItem(LOGBOOK_KEY);
    return raw ? (JSON.parse(raw) as LogbookMap) : {};
  } catch {
    return {};
  }
}

export function loadScrollPos(path: string): ScrollPos | null {
  if (!path) return null;
  const map = loadLogbook();
  const entry = map[path];
  if (!entry || typeof entry.ratio !== 'number' || Number.isNaN(entry.ratio)) return null;
  return entry;
}

export function saveScrollPos(path: string, top: number, maxScroll: number): void {
  if (!path || maxScroll <= 0) return;
  try {
    const ratio = clamp(top / maxScroll, 0, 1);
    const map = loadLogbook();
    map[path] = { ratio, top: Math.round(top), updatedAt: Date.now() };
    const keys = Object.keys(map);
    if (keys.length > MAX_LOGBOOK_ENTRIES) {
      keys
        .sort((a, b) => (map[a]?.updatedAt ?? 0) - (map[b]?.updatedAt ?? 0))
        .slice(0, keys.length - MAX_LOGBOOK_ENTRIES)
        .forEach((k) => {
          delete map[k];
        });
    }
    localStorage.setItem(LOGBOOK_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota failures.
  }
}

interface StoredPrefs {
  theme?: string;
  glass?: boolean;
  glassClarity?: number;
  font?: FontStyle;
  bodyFontCustom?: string;
  monoFont?: string;
  fontLigatures?: boolean;
  width?: ContentWidth;
  fontSize?: number;
  lineHeight?: number;
  vimEnabled?: boolean;
  autoSaveDelay?: number;
  editorFontSize?: number;
  editorLineNumbers?: boolean;
  quietTopbar?: boolean;
  spotlight?: boolean;
  lastDocPath?: string;
  sidebarOpen?: boolean;
  docNavTab?: DocNavTab;
  filesSectionOpen?: boolean;
  sidebarWidth?: number;
  filesOpen?: boolean;
  library?: LibraryItem[];
}

function sanitizeLibrary(raw: unknown): LibraryItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: LibraryItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<LibraryItem>;
    if (
      typeof rec.path !== 'string' ||
      !rec.path.trim() ||
      (rec.kind !== 'file' && rec.kind !== 'folder')
    ) {
      continue;
    }
    if (seen.has(rec.path)) continue;
    seen.add(rec.path);
    const fallbackName = rec.path.split(/[\\/]/).filter(Boolean).pop() ?? rec.path;
    out.push({
      path: rec.path,
      name: typeof rec.name === 'string' && rec.name.trim() ? rec.name : fallbackName,
      kind: rec.kind,
      collapsed: rec.kind === 'folder' ? Boolean(rec.collapsed) : undefined,
    });
  }
  return out;
}

function loadPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    return raw ? (JSON.parse(raw) as StoredPrefs) : {};
  } catch {
    return {};
  }
}

export function savePrefs(state: AppState): void {
  try {
    const prefs: StoredPrefs = {
      theme: state.theme,
      glass: state.glass,
      glassClarity: state.glassClarity,
      font: state.font,
      bodyFontCustom: state.bodyFontCustom,
      monoFont: state.monoFont,
      fontLigatures: state.fontLigatures,
      width: state.width,
      fontSize: state.fontSize,
      lineHeight: state.lineHeight,
      vimEnabled: state.vimEnabled,
      autoSaveDelay: state.autoSaveDelay,
      editorFontSize: state.editorFontSize,
      editorLineNumbers: state.editorLineNumbers,
      quietTopbar: state.quietTopbar,
      spotlight: state.spotlight,
      lastDocPath: state.lastDocPath,
      sidebarOpen: state.sidebarOpen,
      docNavTab: state.docNavTab,
      filesSectionOpen: state.filesSectionOpen,
      sidebarWidth: state.sidebarWidth,
      library: state.library,
    };
    localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

function normalizeFontStyle(input: unknown): FontStyle {
  if (
    input === 'sans' ||
    input === 'serif' ||
    input === 'kai' ||
    input === 'maple' ||
    input === 'mono' ||
    input === 'custom'
  ) {
    return input;
  }
  return 'sans';
}

export const AUTO_SAVE_DELAY_MS = 600;

export function createInitialState(): AppState {
  const prefs = loadPrefs();
  const theme = normalizeThemeChoice(prefs.theme) ?? 'auto';
  const wideScreen = typeof window === 'undefined' ? true : window.innerWidth >= 1024;
  const width: ContentWidth =
    prefs.width === 'wide' || prefs.width === 'full' ? prefs.width : 'classic';
  const library = sanitizeLibrary(prefs.library);
  const sidebarOpen =
    typeof prefs.sidebarOpen === 'boolean'
      ? prefs.sidebarOpen
      : typeof prefs.filesOpen === 'boolean'
        ? prefs.filesOpen
        : wideScreen;
  const docNavTab: DocNavTab = prefs.docNavTab === 'index' ? 'index' : 'toc';
  const filesSectionOpen =
    typeof prefs.filesSectionOpen === 'boolean' ? prefs.filesSectionOpen : true;

  return {
    path: '',
    name: '潜水艇',
    baseDir: '',
    raw: '',
    savedRaw: '',
    readonly: false,
    dirty: false,
    saving: false,
    saveError: false,
    toc: [],
    docIndex: [],
    meta: [],
    stats: { words: 0, chars: 0, lines: 0, readingMinutes: 0 },
    mode: 'preview',
    theme,
    glass: Boolean(prefs.glass),
    glassClarity:
      typeof prefs.glassClarity === 'number' && !Number.isNaN(prefs.glassClarity)
        ? Math.round(clamp(prefs.glassClarity, 0, 100))
        : 50,
    font: normalizeFontStyle(prefs.font),
    bodyFontCustom: typeof prefs.bodyFontCustom === 'string' ? prefs.bodyFontCustom : '',
    monoFont: typeof prefs.monoFont === 'string' && prefs.monoFont.trim() ? prefs.monoFont : 'auto',
    fontLigatures: typeof prefs.fontLigatures === 'boolean' ? prefs.fontLigatures : true,
    width,
    fontSize: typeof prefs.fontSize === 'number' ? clamp(prefs.fontSize, 13, 22) : 16.5,
    lineHeight: typeof prefs.lineHeight === 'number' ? clamp(prefs.lineHeight, 1.5, 2.1) : 1.78,
    vimEnabled: Boolean(prefs.vimEnabled),
    autoSaveDelay: AUTO_SAVE_DELAY_MS,
    editorFontSize:
      typeof prefs.editorFontSize === 'number' ? clamp(prefs.editorFontSize, 12.5, 18) : 14.5,
    editorLineNumbers:
      typeof prefs.editorLineNumbers === 'boolean' ? prefs.editorLineNumbers : true,
    quietTopbar: true,
    spotlight: Boolean(prefs.spotlight),
    lastDocPath: typeof prefs.lastDocPath === 'string' ? prefs.lastDocPath : '',
    sidebarOpen,
    docNavTab,
    filesSectionOpen,
    sidebarWidth:
      typeof prefs.sidebarWidth === 'number'
        ? clamp(prefs.sidebarWidth, 180, 440)
        : DEFAULT_SIDEBAR_WIDTH,
    library,
    overlay: 'none',
    history: [],
    historyIndex: -1,
  };
}

export function resetPrefsToDefault(state: AppState): void {
  state.theme = 'auto';
  state.glass = false;
  state.glassClarity = 50;
  state.font = 'sans';
  state.bodyFontCustom = '';
  state.monoFont = 'auto';
  state.fontLigatures = true;
  state.width = 'classic';
  state.fontSize = 16.5;
  state.lineHeight = 1.78;
  state.vimEnabled = false;
  state.autoSaveDelay = AUTO_SAVE_DELAY_MS;
  state.editorFontSize = 14.5;
  state.editorLineNumbers = true;
  state.quietTopbar = true;
  state.spotlight = false;
  state.sidebarWidth = DEFAULT_SIDEBAR_WIDTH;
  applyVisualPrefs(state);
}

export const GLASS_CLEAR_THRESHOLD = 80;

export function applyGlassClarityVars(clarity: number): void {
  const root = document.documentElement;
  const t = clamp(clarity, 0, 100) / 100;
  // Gentle quadratic easing gives extra precision in the comfortable 0-70% frosted reading zone
  // while opening up cleanly into crystal-clear glass at 80-100%.
  const k = 0.4 * t + 0.6 * t * t;
  root.style.setProperty('--glass-t', t.toFixed(4));
  root.style.setProperty('--glass-k', k.toFixed(4));
}

export function applyVisualPrefs(state: AppState): void {
  const root = document.documentElement;
  root.dataset.theme = resolveTheme(state.theme);
  root.dataset.glass = state.glass ? 'on' : 'off';
  if (!state.glass) {
    root.dataset.glassSurface = 'off';
  }
  applyGlassClarityVars(state.glassClarity);
  root.dataset.font = state.font;
  root.dataset.ligatures = state.fontLigatures ? 'on' : 'off';
  root.dataset.width = state.width;
  root.style.setProperty('--font-body', resolveBodyFontStack(state.font, state.bodyFontCustom));
  root.style.setProperty('--font-mono', resolveMonoFontStack(state.monoFont));
  root.style.setProperty('--font-size', `${state.fontSize}px`);
  root.style.setProperty('--line-height', String(state.lineHeight));
  root.style.setProperty('--editor-font-size', `${state.editorFontSize}px`);
  root.style.setProperty('--sidebar-width', `${Math.round(state.sidebarWidth)}px`);
  document.body.classList.toggle('is-quiet-topbar-enabled', state.quietTopbar);
  document.body.classList.toggle('is-spotlight', state.spotlight);
  savePrefs(state);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Toggle a GFM tasklist checkbox (`- [ ]` <-> `- [x]`) at a 1-based source line,
 * preserving the document's original line endings (`\n` or `\r\n`).
 */
export function toggleTaskCheckboxOnLine(raw: string, lineNumber: number): string | null {
  if (!Number.isInteger(lineNumber) || lineNumber < 1) return null;
  let lineStart = 0;
  let currentLine = 1;
  while (currentLine < lineNumber) {
    const nl = raw.indexOf('\n', lineStart);
    if (nl === -1) return null;
    lineStart = nl + 1;
    currentLine += 1;
  }
  const nextNl = raw.indexOf('\n', lineStart);
  const lineEnd = nextNl === -1 ? raw.length : nextNl;
  const line = raw.slice(lineStart, lineEnd);
  const replaced = line.replace(
    /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/,
    (_m, prefix: string, mark: string, suffix: string) =>
      `${prefix}${mark === ' ' ? 'x' : ' '}${suffix}`,
  );
  if (replaced === line) return null;
  return raw.slice(0, lineStart) + replaced + raw.slice(lineEnd);
}

export interface LineAnchor {
  line: number;
  top: number;
}

/**
 * Given sorted (line, top) preview block anchors and a target scrollTop,
 * linearly interpolate the corresponding floating-point 1-based source line.
 */
export function interpolateLineFromScroll(anchors: LineAnchor[], scrollTop: number): number {
  if (anchors.length === 0) return 1;
  if (scrollTop <= anchors[0].top) return anchors[0].line;
  const last = anchors[anchors.length - 1];
  if (scrollTop >= last.top) return last.line;

  let lo = 0;
  let hi = anchors.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (anchors[mid].top <= scrollTop) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const a = anchors[lo];
  const b = anchors[hi];
  const span = Math.max(1, b.top - a.top);
  const t = clamp((scrollTop - a.top) / span, 0, 1);
  return a.line + t * (b.line - a.line);
}

/**
 * Given sorted (line, top) preview block anchors and a floating-point 1-based source line,
 * linearly interpolate the matching preview scrollTop.
 */
export function interpolateScrollFromLine(anchors: LineAnchor[], line: number): number {
  if (anchors.length === 0) return 0;
  if (line <= anchors[0].line) return Math.max(0, anchors[0].top);
  const last = anchors[anchors.length - 1];
  if (line >= last.line) return Math.max(0, last.top);

  let lo = 0;
  let hi = anchors.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (anchors[mid].line <= line) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const a = anchors[lo];
  const b = anchors[hi];
  const span = Math.max(1e-6, b.line - a.line);
  const t = clamp((line - a.line) / span, 0, 1);
  return Math.max(0, a.top + t * (b.top - a.top));
}
