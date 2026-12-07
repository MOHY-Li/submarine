import './styles/tokens.css';
import './styles/article.css';
import './styles/chrome.css';

import {
  TauriBridge,
  type DocListEntry,
  type DocPayload,
  type RenderedDoc,
  type SearchHit,
  type UpdateInfo,
} from './bridge';
import { EnhancementScheduler, prewarmHighlighter } from './enhance';
import {
  CommandPalette,
  Lightbox,
  PageFinder,
  highlightActiveIndex,
  highlightActiveToc,
  renderDocIndex,
  renderLibraryList,
  renderToc,
  setActiveIndexEl,
  type PaletteAction,
} from './nav';
import { patchArticle, replaceArticle } from './patcher';
import {
  DEFAULT_SIDEBAR_WIDTH,
  GLASS_CLEAR_THRESHOLD,
  THEME_CHOICES,
  applyGlassClarityVars,
  applyVisualPrefs,
  createInitialState,
  interpolateLineFromScroll,
  interpolateScrollFromLine,
  loadScrollPos,
  normalizeThemeChoice,
  resetPrefsToDefault,
  resolveTheme,
  savePrefs,
  saveScrollPos,
  themeKindOf,
  toggleTaskCheckboxOnLine,
  type ContentWidth,
  type DocNavTab,
  type LibraryItem,
  type ThemeChoice,
  type ViewMode,
} from './store';
import type { SubmarineEditor } from './editor';

const bridge = new TauriBridge();
const state = createInitialState();

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const elProgress = $<HTMLElement>('progress-bar');
const elWorkspace = $<HTMLElement>('workspace');
const elDocTitle = $<HTMLElement>('doc-title');
const elSyncDot = $<HTMLElement>('sync-dot');
const elReadonlyPill = $<HTMLElement>('readonly-pill');
const elBtnSidebar = $<HTMLButtonElement>('btn-sidebar');
const elBtnAdd = $<HTMLButtonElement>('btn-add');
const elAddMenu = $<HTMLElement>('add-menu');
const elBtnNewFile = $<HTMLButtonElement>('btn-new-file');
const elBtnAddFile = $<HTMLButtonElement>('btn-add-file');
const elBtnAddFolder = $<HTMLButtonElement>('btn-add-folder');
const elModeDock = $<HTMLElement>('mode-dock');
const elModeSlider = $<HTMLElement>('mode-slider');
const elDepthMeter = $<HTMLButtonElement>('depth-meter');
const elBtnSettings = $<HTMLButtonElement>('btn-settings');
const elSettingsDialog = $<HTMLDialogElement>('settings-dialog');
const elBtnSettingsClose = $<HTMLButtonElement>('btn-settings-close');
const elBtnResetPrefs = $<HTMLButtonElement>('btn-reset-prefs');
const elSettingsVersion = $<HTMLElement>('settings-version');
const elBtnCheckUpdate = $<HTMLButtonElement>('btn-check-update');
const elUpdateBanner = $<HTMLElement>('update-banner');
const elUpdateBannerTitle = $<HTMLElement>('update-banner-title');
const elUpdateBannerDesc = $<HTMLElement>('update-banner-desc');
const elBtnInstallUpdate = $<HTMLButtonElement>('btn-install-update');
const elBtnOpenRelease = $<HTMLButtonElement>('btn-open-release');
const elBtnUpdatePill = $<HTMLButtonElement>('btn-update-pill');
const elUpdatePillLabel = $<HTMLElement>('update-pill-label');
const elUpdatePopover = $<HTMLElement>('update-popover');
const elUpdatePopoverTitle = $<HTMLElement>('update-popover-title');
const elUpdatePopoverDesc = $<HTMLElement>('update-popover-desc');
const elBtnUpdatePopoverClose = $<HTMLButtonElement>('btn-update-popover-close');
const elBtnPopoverInstall = $<HTMLButtonElement>('btn-popover-install');
const elBtnPopoverRelease = $<HTMLButtonElement>('btn-popover-release');
const elSetGlass = $<HTMLInputElement>('set-glass');
const elSetGlassClarityRow = $<HTMLElement>('set-glass-clarity-row');
const elSetGlassClarity = $<HTMLInputElement>('set-glass-clarity');
const elSetGlassClarityVal = $<HTMLElement>('set-glass-clarity-val');
const elSetBodyFontSelect = $<HTMLSelectElement>('set-body-font-select');
const elSetMonoFontSelect = $<HTMLSelectElement>('set-mono-font-select');
const elSetLigatures = $<HTMLInputElement>('set-ligatures');
const elSetFontSize = $<HTMLInputElement>('set-fontsize');
const elSetFontSizeVal = $<HTMLElement>('set-fontsize-val');
const elSetEdFontSize = $<HTMLInputElement>('set-edfontsize');
const elSetEdFontSizeVal = $<HTMLElement>('set-edfontsize-val');
const elSetVim = $<HTMLInputElement>('set-vim');
const elSetLineNumbers = $<HTMLInputElement>('set-linenumbers');
const elSetSpotlight = $<HTMLInputElement>('set-spotlight');
const elSonarDialog = $<HTMLDialogElement>('sonar-dialog');
const elSonarInput = $<HTMLInputElement>('sonar-input');
const elSonarStats = $<HTMLElement>('sonar-stats');
const elSonarList = $<HTMLElement>('sonar-list');
const elDropOverlay = $<HTMLElement>('drop-overlay');
const elPreviewScroll = $<HTMLElement>('preview-scroll');
const elStrikeBtn = $<HTMLButtonElement>('strike-btn');
const elDocMeta = $<HTMLElement>('doc-meta');
const elArticle = $<HTMLElement>('article');
const elDocFooter = $<HTMLElement>('doc-footer');
const elSidebar = $<HTMLElement>('sidebar');
const elSidebarResizer = $<HTMLElement>('sidebar-resizer');
const elPaneDoc = $<HTMLElement>('pane-doc');
const elDocNavSlider = $<HTMLElement>('doc-nav-slider');
const elOutlineCount = $<HTMLElement>('outline-count');
const elIndexCount = $<HTMLElement>('index-count');
const elPaneFiles = $<HTMLElement>('pane-files');
const elHdrFiles = $<HTMLElement>('hdr-files');
const elTocList = $<HTMLElement>('toc-list');
const elIndexList = $<HTMLElement>('index-list');
const elFileList = $<HTMLElement>('file-list');
const elEditorPane = $<HTMLElement>('editor-pane');
const elFindBar = $<HTMLElement>('find-bar');
const elFindInput = $<HTMLInputElement>('find-input');
const elFindCount = $<HTMLElement>('find-count');
const elFindPrev = $<HTMLButtonElement>('find-prev');
const elFindNext = $<HTMLButtonElement>('find-next');
const elFindClose = $<HTMLButtonElement>('find-close');
const elEditorHost = $<HTMLElement>('editor-host');
const elVimBadge = $<HTMLElement>('vim-badge');
const elEditorCursor = $<HTMLElement>('editor-cursor');
const elEditorWords = $<HTMLElement>('editor-words');
const elEditorSaveState = $<HTMLElement>('editor-save-state');
const elSplitResizer = $<HTMLElement>('split-resizer');
const elToast = $<HTMLElement>('toast');

const lightbox = new Lightbox(
  $<HTMLDialogElement>('lightbox-dialog'),
  $<HTMLElement>('lightbox-stage'),
  $<HTMLElement>('lightbox-caption'),
  $<HTMLButtonElement>('lb-zoom-in'),
  $<HTMLButtonElement>('lb-zoom-out'),
  $<HTMLButtonElement>('lb-reset'),
  $<HTMLButtonElement>('lb-close'),
);

const palette = new CommandPalette(
  $<HTMLDialogElement>('palette-dialog'),
  $<HTMLInputElement>('palette-input'),
  $<HTMLElement>('palette-list'),
);

const finder = new PageFinder(elArticle, elFindCount);

const enhancer = new EnhancementScheduler(
  elPreviewScroll,
  themeKindOf(state.theme),
  (svg, caption) => lightbox.openSvg(svg, caption),
);

let editor: SubmarineEditor | null = null;
let editorLoading: Promise<SubmarineEditor> | null = null;
let renderTimer: number | null = null;
let autoSaveTimer: number | null = null;
let toastTimer: number | null = null;
let dockPulseTimer: number | null = null;
const folderDocsCache = new Map<string, DocListEntry[]>();
let currentDirDocs: DocListEntry[] = [];
let currentDirLoadedFor = '';
let cachedHeadings: HTMLElement[] = [];
let cachedLineBlocks: { line: number; el: HTMLElement }[] = [];
let cachedIndexAnchors: { line: number; block: HTMLElement; itemEl: HTMLElement }[] = [];
let indexScrollLockUntil = 0;
let pendingExternalDoc: { raw: string; rendered: RenderedDoc } | null = null;
let hoveredStrikeLine: number | null = null;
let lastHoveredBlock: HTMLElement | null = null;
let spotlightLitEl: HTMLElement | null = null;
let trackedPreviewEl: HTMLElement | null = null;
let syncScrollOwner: 'editor' | 'preview' | null = null;
let syncScrollLockUntil = 0;
let lastRenderedHash = '';
let lastRenderedRaw = '';
let lastWindowTitle = '';
let loadSeq = 0;
let renderSeq = 0;
let modeSeq = 0;
let activeSavePromise: Promise<boolean> | null = null;
let findTimer: number | null = null;
let lastFindQuery = '';
let cachedSystemFonts: string[] | null = null;
let scrollSaveTimer: number | null = null;
let sonarTimer: number | null = null;
let sonarSeq = 0;
let sonarHits: SearchHit[] = [];
let sonarSelected = 0;
let latestUpdateInfo: UpdateInfo | null = null;
let checkingUpdate = false;
let installingUpdate = false;
let lastKeyG = 0;

// Logical order for ⌘[ (dive) / ⌘] (surface): preview -> split -> edit
const MODE_ORDER: ViewMode[] = ['preview', 'split', 'edit'];
// Visual vertical rows from top (surface) to bottom (dive): 0=edit, 1=split, 2=preview
const ROW_MODES: ViewMode[] = ['edit', 'split', 'preview'];

function modeToRow(mode: ViewMode): number {
  return ROW_MODES.indexOf(mode);
}

function rebuildDomIndexes(): void {
  cachedHeadings = Array.from(
    elArticle.querySelectorAll<HTMLElement>('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]'),
  );
  const rawBlocks = elArticle.querySelectorAll<HTMLElement>('[data-line]');
  const indexed: { line: number; el: HTMLElement }[] = [];
  let prevLine = -1;
  let needsSort = false;
  for (const el of rawBlocks) {
    const line = Number(el.dataset.line);
    if (!Number.isNaN(line) && line > 0) {
      if (line < prevLine) needsSort = true;
      prevLine = line;
      indexed.push({ line, el });
    }
  }
  if (needsSort) {
    indexed.sort((a, b) => a.line - b.line);
  }
  cachedLineBlocks = indexed;
  lastHoveredBlock = null;
}

function syncModeSlider(mode: ViewMode): void {
  const row = modeToRow(mode);
  elModeSlider.dataset.row = String(row);
  elModeSlider.style.setProperty('--mode-row', String(row));
  elModeSlider.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn, i) => {
    btn.classList.toggle('is-active', i === row);
  });
}

function pulseModeDock(): void {
  elModeDock.classList.add('is-active-pulse');
  if (dockPulseTimer) window.clearTimeout(dockPulseTimer);
  dockPulseTimer = window.setTimeout(() => {
    elModeDock.classList.remove('is-active-pulse');
  }, 800);
}

function isMacPlatform(): boolean {
  const ds = document.documentElement.dataset.platform;
  if (ds) return ds === 'macos';
  return /Mac/i.test(navigator.platform || navigator.userAgent);
}

function fmtShortcut(text: string): string {
  if (isMacPlatform()) return text;
  return text
    .replace(/⌘\/Ctrl\s*\+\s*/g, 'Ctrl+')
    .replace(/⌘⇧/g, 'Ctrl+Shift+')
    .replace(/⌘⌥/g, 'Ctrl+Alt+')
    .replace(/⌘/g, 'Ctrl+')
    .replace(/⌥/g, 'Alt+')
    .replace(/⇧/g, 'Shift+');
}

function localizeShortcutsForPlatform(): void {
  if (isMacPlatform()) return;
  document.querySelectorAll<HTMLElement>('[title]').forEach((el) => {
    const t = el.getAttribute('title');
    if (t && /[⌘⌥⇧]/.test(t)) {
      el.setAttribute('title', fmtShortcut(t));
    }
  });
  elSettingsDialog.querySelectorAll<HTMLElement>('.sc-row kbd').forEach((kbd) => {
    const t = kbd.textContent;
    if (t && /[⌘⌥⇧]/.test(t)) {
      kbd.textContent = fmtShortcut(t);
    }
  });
}

function showToast(message: string, duration = 2000): void {
  elToast.textContent = fmtShortcut(message);
  elToast.hidden = false;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    elToast.hidden = true;
  }, duration);
}

function renderMeta(doc: RenderedDoc): void {
  if (doc.meta.length === 0) {
    elDocMeta.hidden = true;
    elDocMeta.innerHTML = '';
    return;
  }
  elDocMeta.hidden = false;
  elDocMeta.innerHTML = '';
  const frag = document.createDocumentFragment();
  for (const item of doc.meta) {
    const span = document.createElement('span');
    span.className = 'doc-meta-item';
    const k = document.createElement('span');
    k.className = 'doc-meta-key';
    k.textContent = item.key;
    const v = document.createElement('span');
    v.className = 'doc-meta-val';
    v.textContent = item.value;
    span.append(k, v);
    frag.appendChild(span);
  }
  elDocMeta.appendChild(frag);
}

function renderFooter(doc: RenderedDoc): void {
  const s = doc.stats;
  elDocFooter.innerHTML = `<span>${s.words} 字 · ${s.lines} 行 · 约 ${s.readingMinutes} 分钟潜读</span><span>潜水艇 · Submarine</span>`;
  elEditorWords.textContent = `${s.words} 字`;
}

function applyRendered(rendered: RenderedDoc, fullReplace = false): void {
  if (!fullReplace && rendered.contentHash && rendered.contentHash === lastRenderedHash) {
    return;
  }
  lastRenderedHash = rendered.contentHash;
  state.toc = rendered.toc;
  state.docIndex = rendered.index ?? [];
  state.meta = rendered.meta;
  state.stats = rendered.stats;
  renderMeta(rendered);
  if (fullReplace) {
    enhancer.reset();
    replaceArticle(elArticle, rendered.html);
  } else {
    patchArticle(elArticle, rendered.html);
  }
  elArticle
    .querySelectorAll<HTMLInputElement>('li[data-line] input[type="checkbox"]')
    .forEach((cb) => {
      cb.disabled = state.readonly;
    });
  rebuildDomIndexes();
  renderFooter(rendered);
  enhancer.observeAll(elArticle);
  elOutlineCount.textContent = String(state.toc.length);
  elIndexCount.textContent = String(state.docIndex.length);
  renderToc(elTocList, state.toc, jumpToHeading);
  const idxRefs = renderDocIndex(elIndexList, state.docIndex, jumpToIndexLine);
  cachedIndexAnchors = idxRefs
    .map((r) => {
      const block = findBlockForLine(r.line);
      return block ? { line: r.line, block, itemEl: r.itemEl } : null;
    })
    .filter((x): x is { line: number; block: HTMLElement; itemEl: HTMLElement } => x !== null)
    .sort((a, b) => a.line - b.line);
  highlightActiveToc(elPreviewScroll, cachedHeadings, elTocList);
  highlightActiveIndex(elPreviewScroll, elIndexList, cachedIndexAnchors);
  updateProgress();
}

function updateTopbarChrome(): void {
  elDocTitle.textContent = state.name;
  const winTitle = `${state.name} — 潜水艇`;
  if (winTitle !== lastWindowTitle) {
    lastWindowTitle = winTitle;
    document.title = winTitle;
    void bridge.setWindowTitle(winTitle);
  }
  elReadonlyPill.hidden = !state.readonly;

  const inEditor = state.mode !== 'preview';
  document.body.classList.toggle('is-submerged', !inEditor);
  elVimBadge.hidden = !state.vimEnabled;

  if (state.readonly) {
    elSyncDot.hidden = true;
    elEditorSaveState.textContent = '只读文档';
  } else if (state.saveError) {
    elSyncDot.hidden = false;
    elSyncDot.dataset.state = 'error';
    elSyncDot.title = '自动保存失败，按 ⌘S 重试';
    elEditorSaveState.textContent = '落盘失败';
  } else if (state.dirty || state.saving) {
    elSyncDot.hidden = false;
    elSyncDot.dataset.state = 'syncing';
    elSyncDot.title = '自动落盘同步中…';
    elEditorSaveState.textContent = '同步中…';
  } else {
    elSyncDot.hidden = !inEditor;
    elSyncDot.dataset.state = 'synced';
    elSyncDot.title = '已自动落盘';
    elEditorSaveState.textContent = '已自动落盘';
  }

  syncModeSlider(state.mode);
}

async function ensureEditor(): Promise<SubmarineEditor> {
  if (editor) return editor;
  if (!editorLoading) {
    editorLoading = import('./editor').then(({ SubmarineEditor }) => {
      const instance = new SubmarineEditor(
        elEditorHost,
        state.raw,
        {
          vimEnabled: state.vimEnabled,
          readonly: state.readonly,
          lineNumbers: state.editorLineNumbers,
        },
        {
          onChange: (nextRaw) => {
            state.raw = nextRaw;
            state.dirty = !state.readonly && state.raw !== state.savedRaw;
            state.saveError = false;
            updateTopbarChrome();
            scheduleLivePreview();
            if (state.dirty) scheduleAutoSave();
          },
          onCursor: (line, col) => {
            elEditorCursor.textContent = `Ln ${line}, Col ${col}`;
            if (state.mode === 'split') {
              syncPreviewToLine(line);
            }
          },
          onScrollTopLine: (floatLine) => {
            if (state.mode === 'split') {
              syncPreviewFromEditorScroll(floatLine);
            }
          },
          onPasteImage: (file) => {
            void handlePasteImage(file);
          },
          onSave: () => void flushAutoSave(false),
          onQuit: () => void setMode('preview', true),
          onSaveAndQuit: () => {
            void flushAutoSave(true).then(() => void setMode('preview', true));
          },
          onSplit: () => void setMode('split', true),
          onVimModeChange: (vimMode) => {
            elVimBadge.textContent = vimMode;
            elVimBadge.dataset.vimMode = vimMode;
          },
        },
      );
      editor = instance;
      return instance;
    });
  }
  return editorLoading;
}

function scheduleLivePreview(immediate = false): void {
  if (renderTimer) window.clearTimeout(renderTimer);
  const len = state.raw.length;
  const delay = immediate ? 0 : len > 150_000 ? 320 : len > 40_000 ? 180 : 95;
  renderTimer = window.setTimeout(async () => {
    renderTimer = null;
    const seq = ++renderSeq;
    const expectedPath = state.path;
    const snapshot = state.raw;
    try {
      const rendered = await bridge.renderPreview(snapshot);
      if (seq !== renderSeq || state.path !== expectedPath) return;
      lastRenderedRaw = snapshot;
      applyRendered(rendered, false);
    } catch {
      // Keep last valid preview.
    }
  }, delay);
}

function scheduleAutoSave(): void {
  if (state.readonly) return;
  if (autoSaveTimer) window.clearTimeout(autoSaveTimer);
  autoSaveTimer = window.setTimeout(() => {
    autoSaveTimer = null;
    void saveCurrentDoc(true);
  }, state.autoSaveDelay);
}

async function flushAutoSave(silent: boolean): Promise<boolean> {
  if (autoSaveTimer) {
    window.clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
  if (activeSavePromise) {
    await activeSavePromise;
  }
  return saveCurrentDoc(silent);
}

async function saveCurrentDoc(silent: boolean): Promise<boolean> {
  if (state.readonly) {
    if (!silent) showToast('内置指南为只读文档，拖入本地 .md 即可自动落盘');
    return false;
  }
  if (!state.dirty) {
    if (!silent) showToast('已落盘', 1200);
    return true;
  }
  while (activeSavePromise) {
    await activeSavePromise;
  }
  if (!state.dirty) return true;

  const targetPath = state.path;
  const contentSnapshot = state.raw;
  state.saving = true;
  state.saveError = false;
  updateTopbarChrome();

  const run = (async (): Promise<boolean> => {
    try {
      const res = await bridge.saveDoc(targetPath, contentSnapshot);
      if (state.path !== targetPath) {
        return true;
      }
      state.savedRaw = contentSnapshot;
      state.dirty = state.raw !== state.savedRaw;
      state.saving = false;
      pendingExternalDoc = null;
      if (!state.dirty) {
        lastRenderedRaw = contentSnapshot;
        applyRendered(res.rendered);
      }
      updateTopbarChrome();
      if (!silent) showToast('已落盘', 1400);
      if (state.dirty) scheduleAutoSave();
      return true;
    } catch (err) {
      if (state.path === targetPath) {
        state.saving = false;
        state.saveError = true;
        updateTopbarChrome();
      }
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`自动保存失败: ${msg}`, 3400);
      return false;
    } finally {
      activeSavePromise = null;
    }
  })();

  activeSavePromise = run;
  return run;
}

function clearCursorTrack(): void {
  if (trackedPreviewEl) {
    trackedPreviewEl.classList.remove('is-cursor-track');
    trackedPreviewEl = null;
  }
}

function findBlockForLine(line: number): HTMLElement | null {
  if (cachedLineBlocks.length === 0) return null;
  let lo = 0;
  let hi = cachedLineBlocks.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cachedLineBlocks[mid].line <= line) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best >= 0 ? cachedLineBlocks[best].el : cachedLineBlocks[0].el;
}

function pingTargetBlock(line: number): void {
  const block = findBlockForLine(line);
  if (!block) return;
  block.classList.remove('is-target-locked');
  void block.offsetWidth;
  block.classList.add('is-target-locked');
  window.setTimeout(() => block.classList.remove('is-target-locked'), 1100);
}

async function strikeLine(line: number, targetMode: 'split' | 'edit' = 'split'): Promise<void> {
  elStrikeBtn.hidden = true;
  await setMode(targetMode, true);
  editor?.scrollToLine(line);
  editor?.focus();
  if (targetMode === 'split') {
    syncPreviewToLine(line);
    pingTargetBlock(line);
  }
}

async function setMode(next: ViewMode, announce = true): Promise<void> {
  const seq = ++modeSeq;
  const changed = next !== state.mode;
  if (next === 'preview' && state.dirty && !state.readonly) {
    await flushAutoSave(true);
    if (seq !== modeSeq) return;
  }
  if (next !== 'preview' && state.readonly && changed) {
    showToast('当前为只读文档，按 ⌘O 或拖入本地 .md 即可编辑自动落盘');
  }
  state.mode = next;
  elWorkspace.dataset.mode = next;
  elStrikeBtn.hidden = true;

  if (next !== 'preview') {
    finder.clear();
    elFindBar.hidden = true;
    const ed = await ensureEditor();
    if (seq !== modeSeq) return;
    ed.setContent(state.raw);
    ed.setReadonly(state.readonly);
    ed.setVimEnabled(state.vimEnabled);
    ed.focus();
  } else {
    clearCursorTrack();
    if (state.raw !== lastRenderedRaw) {
      const rSeq = ++renderSeq;
      const expectedPath = state.path;
      const snapshot = state.raw;
      try {
        const rendered = await bridge.renderPreview(snapshot);
        if (seq === modeSeq && rSeq === renderSeq && state.path === expectedPath) {
          lastRenderedRaw = snapshot;
          applyRendered(rendered);
        }
      } catch {
        // Ignore.
      }
    }
  }
  if (seq !== modeSeq) return;
  updateTopbarChrome();
  if (announce && changed) {
    pulseModeDock();
  }
}

function stepMode(delta: 1 | -1): void {
  const idx = MODE_ORDER.indexOf(state.mode);
  const nextIdx = Math.max(0, Math.min(MODE_ORDER.length - 1, idx + delta));
  if (nextIdx !== idx) {
    void setMode(MODE_ORDER[nextIdx], true);
  } else {
    pulseModeDock();
  }
}

function toggleDivePeriscope(): void {
  const next: ViewMode = state.mode === 'preview' ? 'split' : 'preview';
  void setMode(next, true);
}

function toggleVim(): void {
  state.vimEnabled = !state.vimEnabled;
  savePrefs(state);
  editor?.setVimEnabled(state.vimEnabled);
  if (state.vimEnabled) {
    elVimBadge.textContent = 'NORMAL';
    elVimBadge.dataset.vimMode = 'NORMAL';
  }
  updateTopbarChrome();
  showToast(state.vimEnabled ? 'Vim 模式已开启 (Alt+V)' : 'Vim 模式已关闭 (Alt+V)', 1600);
}

function pathBaseName(p: string): string {
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? p;
}

function setAddMenuOpen(open: boolean): void {
  elAddMenu.hidden = !open;
  if (open) {
    const rect = elBtnAdd.getBoundingClientRect();
    const menuWidth = elAddMenu.offsetWidth || 106;
    const menuHeight = elAddMenu.offsetHeight || 74;
    const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
    elAddMenu.style.left = `${Math.round(left)}px`;
    if (window.innerHeight - rect.bottom >= menuHeight + 12) {
      elAddMenu.style.top = `${Math.round(rect.bottom + 6)}px`;
      elAddMenu.style.bottom = '';
    } else {
      elAddMenu.style.top = '';
      elAddMenu.style.bottom = `${Math.round(window.innerHeight - rect.top + 6)}px`;
    }
  }
  elBtnAdd.classList.toggle('is-active', open);
  elBtnAdd.setAttribute('aria-expanded', String(open));
}

function upsertLibraryItem(item: LibraryItem): void {
  const existing = state.library.find((x) => x.path === item.path);
  if (existing) {
    existing.name = item.name;
    if (item.kind === 'folder') existing.collapsed = false;
  } else {
    state.library.unshift(item);
  }
  savePrefs(state);
}

function removeLibraryItem(path: string): void {
  state.library = state.library.filter((x) => x.path !== path);
  folderDocsCache.delete(path);
  savePrefs(state);
  renderFileSidebar();
}

function scrollFileSections(folderPath?: string): void {
  const foldersEl = elFileList.querySelector<HTMLElement>('.lib-folders-section');
  if (foldersEl) {
    if (folderPath) {
      const target = Array.from(foldersEl.querySelectorAll<HTMLElement>('.lib-group')).find(
        (el) => el.dataset.folderPath === folderPath,
      );
      if (target) {
        const bottom = target.offsetTop + target.offsetHeight;
        foldersEl.scrollTop = Math.max(0, bottom - foldersEl.clientHeight);
      } else {
        foldersEl.scrollTop = foldersEl.scrollHeight;
      }
    } else {
      foldersEl.scrollTop = foldersEl.scrollHeight;
    }
  }
  const filesEl = elFileList.querySelector<HTMLElement>('.lib-files-section');
  if (filesEl && !folderPath) {
    filesEl.scrollTop = 0;
  }
}

function toggleLibraryFolder(path: string): void {
  const folder = state.library.find((x) => x.path === path && x.kind === 'folder');
  if (!folder) return;
  folder.collapsed = !folder.collapsed;
  savePrefs(state);
  renderFileSidebar();
  if (!folder.collapsed) {
    scrollFileSections(path);
  }
  if (!folder.collapsed && !folderDocsCache.has(path)) {
    void bridge
      .listDocs(path)
      .then((docs) => {
        folderDocsCache.set(path, docs);
        renderFileSidebar();
        scrollFileSections(path);
      })
      .catch(() => {
        folderDocsCache.set(path, []);
        renderFileSidebar();
      });
  }
}

function pickPreferredDoc(docs: DocListEntry[]): DocListEntry | null {
  if (docs.length === 0) return null;
  for (const preferred of ['readme.md', 'index.md']) {
    const found = docs.find((d) => d.relPath.toLowerCase() === preferred);
    if (found) return found;
  }
  return docs[0];
}

function renderFileSidebar(): void {
  const folders = state.library
    .filter((item) => item.kind === 'folder')
    .map((item) => ({
      item,
      docs: folderDocsCache.get(item.path) ?? [],
    }));
  const files = state.library.filter((item) => item.kind === 'file');
  renderLibraryList(
    elFileList,
    {
      folders,
      files,
      currentDirDocs,
      currentDirName: state.baseDir ? pathBaseName(state.baseDir) : '',
    },
    state.path,
    {
      onOpen: (p) => void loadDocument(p, true),
      onToggleFolder: toggleLibraryFolder,
      onRemoveItem: removeLibraryItem,
    },
  );
}

function collectAllKnownDocs(): DocListEntry[] {
  const seen = new Set<string>();
  const all: DocListEntry[] = [];
  const push = (entry: DocListEntry) => {
    if (seen.has(entry.path)) return;
    seen.add(entry.path);
    all.push(entry);
  };
  for (const item of state.library) {
    if (item.kind === 'folder') {
      const docs = folderDocsCache.get(item.path) ?? [];
      for (const d of docs) {
        push({
          path: d.path,
          name: d.name,
          relPath: `${item.name}/${d.relPath}`,
        });
      }
    } else {
      push({
        path: item.path,
        name: item.name,
        relPath: item.path,
      });
    }
  }
  for (const d of currentDirDocs) push(d);
  return all;
}

async function addFolderToLibrary(
  folderPath: string,
  autoOpen: 'always' | 'if-virtual' | 'never',
): Promise<void> {
  const name = pathBaseName(folderPath);
  upsertLibraryItem({ path: folderPath, name, kind: 'folder', collapsed: false });
  let docs: DocListEntry[] = [];
  try {
    docs = await bridge.listDocs(folderPath);
  } catch {
    docs = [];
  }
  folderDocsCache.set(folderPath, docs);
  state.sidebarOpen = true;
  state.filesSectionOpen = true;
  savePrefs(state);
  applyPanelState();
  renderFileSidebar();
  scrollFileSections(folderPath);

  const shouldOpen = autoOpen === 'always' || (autoOpen === 'if-virtual' && state.readonly);
  const first = pickPreferredDoc(docs);
  if (shouldOpen && first) {
    await loadDocument(first.path, true);
  }
  showToast(
    docs.length > 0
      ? `已添加文件夹 ${name}（${docs.length} 篇文档）`
      : `已添加文件夹 ${name}（暂未发现 .md 文件）`,
    2200,
  );
}

async function createNewDoc(): Promise<void> {
  setAddMenuOpen(false);
  try {
    const created = await bridge.createDocFile();
    if (created) {
      upsertLibraryItem({ path: created, name: pathBaseName(created), kind: 'file' });
      await loadDocument(created, true, false);
      await setMode('split', true);
      if (state.sidebarOpen && state.filesSectionOpen) {
        renderFileSidebar();
        const filesEl = elFileList.querySelector<HTMLElement>('.lib-files-section');
        if (filesEl) filesEl.scrollTop = 0;
      }
      showToast(`已新建 ${pathBaseName(created)}`, 1800);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg !== '取消新建') showToast(`新建失败: ${msg}`, 2600);
  }
}

function inferImageExt(file: File): string {
  const mime = (file.type || '').toLowerCase();
  if (mime === 'image/png') return 'png';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';
  if (mime === 'image/gif') return 'gif';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/svg+xml') return 'svg';
  if (mime === 'image/avif') return 'avif';
  const match = /\.([a-z0-9]+)$/i.exec(file.name || '');
  return match ? match[1].toLowerCase() : 'png';
}

async function handlePasteImage(file: File): Promise<void> {
  if (state.readonly) {
    showToast('当前为只读文档，请先打开或新建本地 .md 后再粘贴图片', 2400);
    return;
  }
  try {
    const buf = await file.arrayBuffer();
    const ext = inferImageExt(file);
    const relPath = await bridge.savePastedImage(new Uint8Array(buf), ext);
    const ed = await ensureEditor();
    ed.insertTextAtCursor(`![](${relPath})`);
    showToast(`已保存并插入 ${relPath}`, 2000);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast(`插入图片失败: ${msg}`, 2800);
  }
}

async function handleDroppedImage(imagePath: string): Promise<void> {
  if (state.readonly) {
    showToast('请先打开或新建本地 .md 文档后再拖入图片', 2400);
    return;
  }
  try {
    const relPath = await bridge.importImageFile(imagePath);
    if (state.mode === 'preview') {
      await setMode('split', true);
    }
    const ed = await ensureEditor();
    const alt = pathBaseName(imagePath).replace(/\.[^.]+$/, '');
    ed.insertTextAtCursor(`![${alt}](${relPath})`);
    showToast(`已插入图片 ${relPath}`, 2000);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast(`插入图片失败: ${msg}`, 2800);
  }
}

async function openFilePicker(): Promise<void> {
  setAddMenuOpen(false);
  try {
    const picked = await bridge.pickDocFile();
    if (picked) {
      upsertLibraryItem({ path: picked, name: pathBaseName(picked), kind: 'file' });
      await loadDocument(picked, true);
      if (state.sidebarOpen && state.filesSectionOpen) {
        renderFileSidebar();
        const filesEl = elFileList.querySelector<HTMLElement>('.lib-files-section');
        if (filesEl) filesEl.scrollTop = 0;
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg !== '取消选择') showToast(`打开失败: ${msg}`);
  }
}

async function openFolderPicker(): Promise<void> {
  setAddMenuOpen(false);
  try {
    const picked = await bridge.pickDocFolder();
    if (picked) {
      await addFolderToLibrary(picked, 'if-virtual');
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg !== '取消选择') showToast(msg, 2800);
  }
}

async function handleDroppedPaths(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  for (const p of paths) {
    try {
      const info = await bridge.inspectPath(p);
      if (info.isDir) {
        await addFolderToLibrary(info.path, 'always');
        return;
      }
    } catch {
      // Fall back to opening file directly.
    }
  }
  const imagePaths = paths.filter((p) => /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(p));
  if (imagePaths.length > 0 && !paths.some((p) => /\.(md|markdown|mdx|txt)$/i.test(p))) {
    for (const img of imagePaths) {
      await handleDroppedImage(img);
    }
    return;
  }
  const target = paths.find((p) => /\.(md|markdown|mdx|txt)$/i.test(p)) ?? paths[0];
  if (target) {
    const coveredByFolder = state.library.some(
      (x) =>
        x.kind === 'folder' &&
        (target.startsWith(`${x.path}/`) || target.startsWith(`${x.path}\\`)),
    );
    if (!coveredByFolder) {
      upsertLibraryItem({ path: target, name: pathBaseName(target), kind: 'file' });
    }
    await loadDocument(target, true);
    if (state.sidebarOpen && state.filesSectionOpen) {
      renderFileSidebar();
    }
  }
}

function persistCurrentDepth(): void {
  if (state.readonly || !state.path) return;
  const maxScroll = elPreviewScroll.scrollHeight - elPreviewScroll.clientHeight;
  if (maxScroll > 40) {
    saveScrollPos(state.path, elPreviewScroll.scrollTop, maxScroll);
  }
}

function schedulePersistDepth(): void {
  if (state.readonly || !state.path) return;
  if (scrollSaveTimer) window.clearTimeout(scrollSaveTimer);
  scrollSaveTimer = window.setTimeout(() => {
    scrollSaveTimer = null;
    persistCurrentDepth();
  }, 360);
}

function setSpotlightLit(el: HTMLElement | null): void {
  if (spotlightLitEl === el) return;
  spotlightLitEl?.classList.remove('is-spotlight-lit');
  spotlightLitEl = el;
  spotlightLitEl?.classList.add('is-spotlight-lit');
}

function topLevelArticleChild(node: HTMLElement | null): HTMLElement | null {
  let cur = node;
  while (cur && cur.parentElement !== elArticle) {
    cur = cur.parentElement;
  }
  return cur;
}

function updateSpotlightByScroll(): void {
  if (!state.spotlight || state.mode === 'edit') return;
  const children = elArticle.children;
  if (children.length === 0) return;
  const focalY = elPreviewScroll.scrollTop + Math.min(280, elPreviewScroll.clientHeight * 0.34);
  let lo = 0;
  let hi = children.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const child = children[mid] as HTMLElement;
    if (child.offsetTop <= focalY) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  setSpotlightLit(children[best] as HTMLElement);
}

function toggleSpotlight(force?: boolean): void {
  state.spotlight = force ?? !state.spotlight;
  applyVisualPrefs(state);
  elSetSpotlight.checked = state.spotlight;
  if (state.spotlight) {
    updateSpotlightByScroll();
    showToast('探照灯深潜已开启 (z / Alt+Z)', 1600);
  } else {
    setSpotlightLit(null);
    showToast('探照灯深潜已关闭', 1400);
  }
}

async function loadDocument(
  path?: string,
  pushHistory = true,
  restoreScroll = true,
): Promise<DocPayload | null> {
  const prevPath = state.path;
  if (state.path && !state.readonly && (!path || path !== state.path)) {
    persistCurrentDepth();
  }
  if (state.dirty && !state.readonly && path && path !== state.path) {
    await flushAutoSave(true);
  }

  if (renderTimer) {
    window.clearTimeout(renderTimer);
    renderTimer = null;
  }
  renderSeq += 1;

  const seq = ++loadSeq;
  const doc: DocPayload = await bridge.readDoc(path);
  if (seq !== loadSeq) {
    return null;
  }

  if (!elFindBar.hidden) {
    closeFind();
  }

  state.path = doc.path;
  state.name = doc.name;
  state.baseDir = doc.baseDir;
  state.raw = doc.raw;
  state.savedRaw = doc.raw;
  state.readonly = doc.readonly;
  state.dirty = false;
  state.saving = false;
  state.saveError = false;
  pendingExternalDoc = null;

  if (!doc.readonly && doc.path) {
    state.lastDocPath = doc.path;
    savePrefs(state);
  }

  if (doc.config.platform) {
    document.documentElement.dataset.platform = doc.config.platform;
    localizeShortcutsForPlatform();
  }
  if (doc.config.version) {
    elSettingsVersion.textContent = `潜水艇 · Submarine v${doc.config.version}`;
  }

  if (pushHistory && !doc.readonly) {
    if (state.history[state.historyIndex] !== doc.path) {
      state.history = state.history.slice(0, state.historyIndex + 1);
      state.history.push(doc.path);
      state.historyIndex = state.history.length - 1;
    }
  }

  if (editor) {
    if (doc.path !== prevPath) {
      editor.resetDocument(doc.raw, doc.readonly);
    } else {
      editor.setContent(doc.raw);
      editor.setReadonly(doc.readonly);
    }
  }

  lastRenderedRaw = doc.raw;
  applyRendered(doc.rendered, true);
  elPreviewScroll.scrollTop = 0;
  updateProgress();
  updateTopbarChrome();

  if (restoreScroll && !doc.readonly) {
    const saved = loadScrollPos(doc.path);
    if (saved && saved.ratio > 0.02) {
      const targetDocPath = doc.path;
      window.requestAnimationFrame(() => {
        if (state.path !== targetDocPath) return;
        const maxScroll = elPreviewScroll.scrollHeight - elPreviewScroll.clientHeight;
        if (maxScroll > 60) {
          elPreviewScroll.scrollTop = Math.round(saved.ratio * maxScroll);
          updateProgress();
          highlightActiveToc(elPreviewScroll, cachedHeadings, elTocList);
          highlightActiveIndex(elPreviewScroll, elIndexList, cachedIndexAnchors);
          updateSpotlightByScroll();
          const meters = Math.round(saved.ratio * 100);
          if (meters >= 3) showToast(`已续潜至 ${String(meters).padStart(2, '0')}m`, 1500);
        }
      });
    } else if (state.spotlight) {
      updateSpotlightByScroll();
    }
  } else if (state.spotlight) {
    updateSpotlightByScroll();
  }

  if (currentDirLoadedFor !== state.baseDir) {
    currentDirDocs = [];
    currentDirLoadedFor = '';
  }
  if (state.sidebarOpen && state.filesSectionOpen) {
    void refreshDocList(false);
  } else {
    renderFileSidebar();
  }
  return doc;
}

async function refreshDocList(force = false): Promise<void> {
  const folders = state.library.filter((x) => x.kind === 'folder');
  const folderTasks = folders.map(async (folder) => {
    if (!force && folderDocsCache.has(folder.path)) return;
    try {
      const docs = await bridge.listDocs(folder.path);
      folderDocsCache.set(folder.path, docs);
    } catch {
      folderDocsCache.set(folder.path, []);
    }
  });

  const needCurrentDir =
    !state.readonly &&
    Boolean(state.baseDir) &&
    (force || currentDirLoadedFor !== state.baseDir);

  const curDirTask = needCurrentDir
    ? bridge
        .listDocs(state.baseDir)
        .then((docs) => {
          currentDirDocs = docs;
          currentDirLoadedFor = state.baseDir;
        })
        .catch(() => {
          currentDirDocs = [];
          currentDirLoadedFor = state.baseDir;
        })
    : Promise.resolve();

  if (state.readonly || !state.baseDir) {
    currentDirDocs = [];
    currentDirLoadedFor = '';
  }

  await Promise.all([...folderTasks, curDirTask]);
  renderFileSidebar();
}

let lastNativeGlassKey = '';
let glassSyncSeq = 0;

function syncNativeWindowGlass(force = false): void {
  const resolved = resolveTheme(state.theme);
  const clearStyle = state.glass && state.glassClarity >= GLASS_CLEAR_THRESHOLD;
  const key = `${state.glass ? '1' : '0'}:${clearStyle ? 'c' : 'r'}:${state.theme}:${resolved}`;
  if (!force && key === lastNativeGlassKey) return;
  lastNativeGlassKey = key;
  const seq = ++glassSyncSeq;
  const enabled = state.glass;
  void bridge.setWindowGlass(enabled, state.theme, resolved, clearStyle).then((nativeActive) => {
    if (seq !== glassSyncSeq) return;
    document.documentElement.dataset.glassSurface = enabled
      ? nativeActive
        ? 'native'
        : 'css'
      : 'off';
  });
}

function setTheme(theme: ThemeChoice): void {
  state.theme = theme;
  applyVisualPrefs(state);
  syncNativeWindowGlass();
  enhancer.setThemeKind(elArticle, themeKindOf(theme));
}

function toggleGlass(next?: boolean): void {
  const target = typeof next === 'boolean' ? next : !state.glass;
  if (state.glass === target) return;
  state.glass = target;
  applyVisualPrefs(state);
  syncNativeWindowGlass();
  syncSettingsControls();
  showToast(target ? '已开启液态玻璃质感' : '已关闭液态玻璃质感', 1400);
}

function cycleTheme(): void {
  const idx = THEME_CHOICES.findIndex((t) => t.id === state.theme);
  const next = THEME_CHOICES[(idx + 1) % THEME_CHOICES.length];
  setTheme(next.id);
  const detail =
    next.id === 'auto'
      ? `（当前${resolveTheme('auto') === 'abyss' ? '深海' : '海面'}）`
      : '';
  showToast(`主题 · ${next.label}${detail}`);
}

function safeDecodeURIComponent(input: string): string {
  try {
    return decodeURIComponent(input);
  } catch {
    return input;
  }
}

function normalizeAnchorSlug(id: string): string {
  return id.trim().replace(/^-+|-+$/g, '').toLowerCase();
}

function jumpToHeading(id: string, line?: number): void {
  if (state.mode === 'edit' && line && line > 0) {
    editor?.scrollToLine(line);
    editor?.focus();
    return;
  }
  let target = document.getElementById(id);
  if (!target) {
    const wanted = normalizeAnchorSlug(id);
    if (wanted) {
      target =
        cachedHeadings.find((h) => normalizeAnchorSlug(h.id) === wanted) ??
        null;
    }
  }
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function jumpToIndexLine(line: number, itemEl?: HTMLElement): void {
  if (itemEl) {
    setActiveIndexEl(elIndexList, itemEl);
    indexScrollLockUntil = Date.now() + 600;
  }
  if (state.mode === 'edit') {
    editor?.scrollToLine(line);
    editor?.focus();
    return;
  }
  const block = findBlockForLine(line);
  if (block) {
    block.scrollIntoView({ behavior: 'smooth', block: 'center' });
    pingTargetBlock(line);
  }
  if (state.mode === 'split') {
    editor?.scrollToLine(line);
  }
}

function getPreviewLineAnchors(): { line: number; top: number }[] {
  const out: { line: number; top: number }[] = [];
  let prevLine = -1;
  let prevTop = -1;
  for (const item of cachedLineBlocks) {
    const top = item.el.offsetTop;
    if (item.line > prevLine && top >= prevTop) {
      out.push({ line: item.line, top });
      prevLine = item.line;
      prevTop = top;
    }
  }
  return out;
}

function syncPreviewFromEditorScroll(floatLine: number): void {
  const now = performance.now();
  if (syncScrollOwner === 'preview' && now < syncScrollLockUntil) return;
  const anchors = getPreviewLineAnchors();
  if (anchors.length === 0) return;
  const targetTop = Math.max(0, interpolateScrollFromLine(anchors, floatLine) - 24);
  if (Math.abs(elPreviewScroll.scrollTop - targetTop) < 2) return;
  syncScrollOwner = 'editor';
  syncScrollLockUntil = now + 140;
  elPreviewScroll.scrollTop = targetTop;
}

function syncEditorFromPreviewScroll(): void {
  if (state.mode !== 'split' || !editor) return;
  const now = performance.now();
  if (syncScrollOwner === 'editor' && now < syncScrollLockUntil) return;
  const anchors = getPreviewLineAnchors();
  if (anchors.length === 0) return;
  syncScrollOwner = 'preview';
  syncScrollLockUntil = now + 140;
  const floatLine = interpolateLineFromScroll(anchors, elPreviewScroll.scrollTop + 24);
  editor.scrollTopToLine(floatLine);
}

function syncPreviewToLine(line: number): void {
  const best = findBlockForLine(line);
  if (best !== trackedPreviewEl) {
    trackedPreviewEl?.classList.remove('is-cursor-track');
    trackedPreviewEl = best;
    trackedPreviewEl?.classList.add('is-cursor-track');
  }
  if (best) {
    syncScrollOwner = 'editor';
    syncScrollLockUntil = performance.now() + 180;
    const targetTop = Math.max(0, best.offsetTop - elPreviewScroll.clientHeight * 0.3);
    elPreviewScroll.scrollTo({ top: targetTop, behavior: 'auto' });
  }
}

function updateProgress(): void {
  const maxScroll = elPreviewScroll.scrollHeight - elPreviewScroll.clientHeight;
  const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, elPreviewScroll.scrollTop / maxScroll)) : 0;
  elProgress.style.width = `${(ratio * 100).toFixed(1)}%`;
  const depth = Math.round(ratio * 100);
  elDepthMeter.textContent = `${String(depth).padStart(2, '0')}m`;
  elDepthMeter.title = `当前潜深 ${depth}% · 点击浮回海面顶部`;
  document.body.classList.toggle('is-deep-dive', elPreviewScroll.scrollTop > 72);
}

function syncDocNavSlider(col: number): void {
  const clamped = Math.max(0, Math.min(1, col));
  const nearest = Math.round(clamped);
  elPaneDoc.style.setProperty('--doc-tab-col', clamped.toFixed(3));
  elDocNavSlider.dataset.col = String(nearest);
  elDocNavSlider.querySelectorAll<HTMLButtonElement>('.doc-nav-btn').forEach((btn, i) => {
    btn.classList.toggle('is-active', i === nearest);
    btn.setAttribute('aria-selected', String(i === nearest));
  });
}

function setDocNavTab(tab: DocNavTab, openSidebar = false): void {
  if (openSidebar && !state.sidebarOpen) {
    state.sidebarOpen = true;
  }
  state.docNavTab = tab;
  savePrefs(state);
  applyPanelState();
}

function applyPanelState(): void {
  elSidebar.classList.toggle('is-collapsed', !state.sidebarOpen);
  elSidebar.setAttribute('aria-hidden', String(!state.sidebarOpen));
  elSidebarResizer.classList.toggle('is-hidden', !state.sidebarOpen);
  document.body.classList.toggle('is-sidebar-collapsed', !state.sidebarOpen);
  elBtnSidebar.classList.toggle('is-active', state.sidebarOpen);
  elBtnSidebar.setAttribute('aria-expanded', String(state.sidebarOpen));
  if (!state.sidebarOpen) setAddMenuOpen(false);

  syncDocNavSlider(state.docNavTab === 'index' ? 1 : 0);

  elPaneFiles.classList.toggle('is-collapsed', !state.filesSectionOpen);
  elHdrFiles.setAttribute('aria-expanded', String(state.filesSectionOpen));
}

function toggleSidebar(force?: boolean): void {
  state.sidebarOpen = force ?? !state.sidebarOpen;
  savePrefs(state);
  applyPanelState();
  if (state.sidebarOpen && state.filesSectionOpen) {
    renderFileSidebar();
    scrollFileSections();
    void refreshDocList(false).then(() => {
      scrollFileSections();
    });
  }
}

function toggleFilesSection(force?: boolean): void {
  if (!state.sidebarOpen && force !== false) {
    state.sidebarOpen = true;
    state.filesSectionOpen = true;
  } else {
    state.filesSectionOpen = force ?? !state.filesSectionOpen;
  }
  savePrefs(state);
  applyPanelState();
  if (state.sidebarOpen && state.filesSectionOpen) {
    renderFileSidebar();
    scrollFileSections();
    void refreshDocList(false).then(() => {
      scrollFileSections();
    });
  }
}

function openFind(): void {
  if (state.mode === 'edit') return;
  elFindBar.hidden = false;
  elFindInput.focus();
  elFindInput.select();
}

function closeFind(): void {
  if (findTimer) {
    window.clearTimeout(findTimer);
    findTimer = null;
  }
  lastFindQuery = '';
  finder.clear();
  elFindBar.hidden = true;
}

type SettingsTab = 'appearance' | 'editor' | 'shortcuts';

function setSettingsTab(tab: SettingsTab): void {
  elSettingsDialog.querySelectorAll<HTMLButtonElement>('.settings-tab').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.stab === tab);
  });
  elSettingsDialog.querySelectorAll<HTMLElement>('.settings-panel').forEach((panel) => {
    panel.hidden = panel.dataset.panel !== tab;
  });
}

const PREFERRED_BODY_FONTS = [
  'Maple Mono NF CN',
  'JetBrainsMono Nerd Font',
  'PingFang SC',
  'Songti SC',
  'Kaiti SC',
  'STKaiti',
  'LXGW WenKai',
  'Noto Sans SC',
  'Iowan Old Style',
  'Georgia',
  'Menlo',
];

const PREFERRED_MONO_FONTS = [
  'Maple Mono NF CN',
  'JetBrainsMono Nerd Font',
  'JetBrainsMono Nerd Font Mono',
  'JetBrainsMonoNL Nerd Font',
  'JetBrains Mono',
  'Maple Mono',
  'SF Mono',
  'Menlo',
  'Monaco',
  'Fira Code',
  'Cascadia Code',
  'Consolas',
];

const BODY_FONT_PRESETS: Array<{ value: string; label: string }> = [
  { value: 'preset:sans', label: '现代无衬线' },
  { value: 'preset:serif', label: '书卷衬线' },
  { value: 'preset:kai', label: '楷体手札' },
  { value: 'preset:mono', label: '等宽极客' },
];

function currentBodyFontSelectValue(): string {
  if (state.font === 'custom' && state.bodyFontCustom) {
    return state.bodyFontCustom;
  }
  if (state.font === 'maple') {
    if (cachedSystemFonts?.includes('Maple Mono NF CN')) return 'Maple Mono NF CN';
    return 'preset:mono';
  }
  const preset = state.font === 'custom' ? 'sans' : state.font;
  return `preset:${preset}`;
}

function fillFontSelect(
  select: HTMLSelectElement,
  defaultLabel: string,
  defaultVal: string,
  preferred: string[],
  installed: string[],
  selectedVal: string,
  presets?: Array<{ value: string; label: string }>,
): void {
  select.innerHTML = '';
  const presetSet = new Set<string>();
  if (presets && presets.length > 0) {
    const grpPresets = document.createElement('optgroup');
    grpPresets.label = '排印预设';
    for (const p of presets) {
      presetSet.add(p.value);
      const opt = document.createElement('option');
      opt.value = p.value;
      opt.textContent = p.label;
      grpPresets.appendChild(opt);
    }
    select.appendChild(grpPresets);
  } else {
    const defOpt = document.createElement('option');
    defOpt.value = defaultVal;
    defOpt.textContent = defaultLabel;
    select.appendChild(defOpt);
  }

  const installedSet = new Set(installed);
  const featured = preferred.filter((f) => installedSet.has(f));
  if (featured.length > 0) {
    const grp = document.createElement('optgroup');
    grp.label = '推荐（本机已安装）';
    for (const f of featured) {
      const opt = document.createElement('option');
      opt.value = f;
      opt.textContent = f;
      grp.appendChild(opt);
    }
    select.appendChild(grp);
  }

  if (installed.length > 0) {
    const grpAll = document.createElement('optgroup');
    grpAll.label = `本机全部字体 (${installed.length})`;
    for (const f of installed) {
      const opt = document.createElement('option');
      opt.value = f;
      opt.textContent = f;
      grpAll.appendChild(opt);
    }
    select.appendChild(grpAll);
  }

  if (
    selectedVal &&
    selectedVal !== defaultVal &&
    !presetSet.has(selectedVal) &&
    !installedSet.has(selectedVal)
  ) {
    const customOpt = document.createElement('option');
    customOpt.value = selectedVal;
    customOpt.textContent = selectedVal;
    select.appendChild(customOpt);
  }
  select.value = selectedVal || defaultVal;
}

async function ensureSystemFontsLoaded(): Promise<void> {
  if (!cachedSystemFonts) {
    try {
      cachedSystemFonts = await bridge.listSystemFonts();
    } catch {
      cachedSystemFonts = [];
    }
  }
  fillFontSelect(
    elSetBodyFontSelect,
    '现代无衬线',
    'preset:sans',
    PREFERRED_BODY_FONTS,
    cachedSystemFonts,
    currentBodyFontSelectValue(),
    BODY_FONT_PRESETS,
  );
  fillFontSelect(
    elSetMonoFontSelect,
    '默认（Maple Mono 优先）',
    'auto',
    PREFERRED_MONO_FONTS,
    cachedSystemFonts,
    state.monoFont,
  );
}

function syncSettingsControls(): void {
  elSettingsDialog.querySelectorAll<HTMLButtonElement>('.theme-card').forEach((card) => {
    card.classList.toggle('is-selected', card.dataset.themeChoice === state.theme);
  });
  elSettingsDialog.querySelectorAll<HTMLElement>('.seg-control').forEach((group) => {
    const key = group.dataset.seg;
    const currentVal =
      key === 'width'
        ? state.width
        : key === 'lineHeight'
          ? String(state.lineHeight)
          : '';
    group.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.val === currentVal);
    });
  });

  elSetGlass.checked = state.glass;
  elSetGlassClarityRow.hidden = !state.glass;
  elSetGlassClarity.value = String(state.glassClarity);
  elSetGlassClarityVal.textContent = `${state.glassClarity}%`;
  elSetBodyFontSelect.value = currentBodyFontSelectValue();
  elSetMonoFontSelect.value = state.monoFont || 'auto';
  elSetLigatures.checked = state.fontLigatures;
  elSetFontSize.value = String(state.fontSize);
  elSetFontSizeVal.textContent = `${state.fontSize}px`;
  elSetEdFontSize.value = String(state.editorFontSize);
  elSetEdFontSizeVal.textContent = `${state.editorFontSize}px`;
  elSetVim.checked = state.vimEnabled;
  elSetLineNumbers.checked = state.editorLineNumbers;
  elSetSpotlight.checked = state.spotlight;
}

function openReleasePage(): void {
  const url = latestUpdateInfo?.releaseUrl || 'https://github.com/MOHY-Li/submarine/releases';
  void bridge.openExternalUrl(url).catch(() => {
    window.open(url, '_blank', 'noopener,noreferrer');
  });
}

function getDismissedUpdateVersion(): string {
  try {
    return localStorage.getItem('submarine.dismissedUpdateVersion') || '';
  } catch {
    return '';
  }
}

function setDismissedUpdateVersion(ver: string): void {
  try {
    if (ver) {
      localStorage.setItem('submarine.dismissedUpdateVersion', ver);
    } else {
      localStorage.removeItem('submarine.dismissedUpdateVersion');
    }
  } catch {
    // Ignore storage failures.
  }
}

function renderUpdateBanner(forceShowPopover = false): void {
  const info = latestUpdateInfo;
  if (!info || !info.hasUpdate) {
    elUpdateBanner.hidden = true;
    elUpdatePopover.hidden = true;
    elBtnUpdatePill.hidden = true;
    elBtnSettings.classList.remove('has-update');
    return;
  }
  const titleText = `发现新版本 v${info.latestVersion}（当前 v${info.currentVersion}）`;
  const firstNote = info.notes
    .split('\n')
    .map((l) => l.replace(/^[#*\-\s]+/, '').trim())
    .find((l) => l.length > 0);
  const descText = firstNote || '点击「立即更新」即可自动校验并替换更新，重启后自动续潜。';
  const canInstall = Boolean(info.canSelfUpdate && info.assetUrl && info.assetName);

  // 设置内横幅（备用入口同步）
  elBtnSettings.classList.add('has-update');
  elUpdateBannerTitle.textContent = titleText;
  elUpdateBannerDesc.textContent = descText;
  elBtnInstallUpdate.hidden = !canInstall;
  elUpdateBanner.hidden = false;

  // 顶栏胶囊与主窗口右上角直达浮卡（无需进入设置）
  elUpdatePillLabel.textContent = `↑ v${info.latestVersion}`;
  elBtnUpdatePill.title = `发现新版本 v${info.latestVersion}，点击查看或一键更新`;
  elBtnUpdatePill.hidden = false;

  elUpdatePopoverTitle.textContent = `新版本 v${info.latestVersion}`;
  elUpdatePopoverDesc.textContent = descText;
  elBtnPopoverInstall.hidden = !canInstall;

  const dismissed = getDismissedUpdateVersion() === info.latestVersion;
  if (forceShowPopover || (!dismissed && !elSettingsDialog.open)) {
    elUpdatePopover.hidden = false;
  }
}

async function runUpdateCheck(interactive: boolean): Promise<void> {
  if (checkingUpdate) return;
  checkingUpdate = true;
  if (interactive) {
    elBtnCheckUpdate.disabled = true;
    elBtnCheckUpdate.textContent = '检查中…';
    if (!elSettingsDialog.open) {
      showToast('正在检查更新…', 1600);
    }
  }
  try {
    const info = await bridge.checkUpdate();
    try {
      localStorage.setItem('submarine.lastUpdateCheck', String(Date.now()));
    } catch {
      // Ignore storage failures.
    }
    latestUpdateInfo = info;
    if (info.hasUpdate) {
      if (interactive) {
        setDismissedUpdateVersion('');
      }
      renderUpdateBanner(interactive && !elSettingsDialog.open);
    } else {
      renderUpdateBanner(false);
      if (interactive) {
        showToast(`当前已是最新版本 v${info.currentVersion}`, 2200);
      }
    }
  } catch (err) {
    if (interactive) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`检查更新失败: ${msg}`, 3200);
    }
  } finally {
    checkingUpdate = false;
    elBtnCheckUpdate.disabled = false;
    elBtnCheckUpdate.textContent = '检查更新';
  }
}

async function runInstallUpdate(): Promise<void> {
  const info = latestUpdateInfo;
  if (!info || !info.assetUrl || !info.assetName || installingUpdate) return;
  installingUpdate = true;
  const setInstallBtns = (disabled: boolean, label: string): void => {
    elBtnInstallUpdate.disabled = disabled;
    elBtnInstallUpdate.textContent = label;
    elBtnPopoverInstall.disabled = disabled;
    elBtnPopoverInstall.textContent = label;
  };
  setInstallBtns(true, '下载并校验中…');
  try {
    persistCurrentDepth();
    if (state.dirty && !state.readonly) {
      await flushAutoSave(true);
    }
    await bridge.installUpdate(info.assetUrl, info.assetName, info.checksumUrl);
    setInstallBtns(true, '正在重启…');
    showToast(`已安装 v${info.latestVersion}，正在重启潜水艇…`, 3000);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast(`更新失败: ${msg}`, 4000);
    setInstallBtns(false, '立即更新');
    installingUpdate = false;
  }
}

function openSettings(tab: SettingsTab = 'appearance'): void {
  if (palette.isOpen()) palette.close();
  if (elSonarDialog.open) elSonarDialog.close();
  elUpdatePopover.hidden = true;
  syncSettingsControls();
  renderUpdateBanner();
  void ensureSystemFontsLoaded().then(() => syncSettingsControls());
  setSettingsTab(tab);
  if (!elSettingsDialog.open) {
    elSettingsDialog.showModal();
  }
}

function bindSettingsControls(): void {
  elSettingsDialog.querySelectorAll<HTMLButtonElement>('.settings-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.stab as SettingsTab | undefined;
      if (tab) setSettingsTab(tab);
    });
  });

  elSettingsDialog.querySelectorAll<HTMLButtonElement>('.theme-card').forEach((card) => {
    card.addEventListener('click', () => {
      const t = card.dataset.themeChoice as ThemeChoice | undefined;
      if (t) {
        setTheme(t);
        syncSettingsControls();
      }
    });
  });

  elSettingsDialog.querySelectorAll<HTMLElement>('.seg-control').forEach((group) => {
    const key = group.dataset.seg;
    group.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.val ?? '';
        if (key === 'width' && (val === 'classic' || val === 'wide' || val === 'full')) {
          state.width = val as ContentWidth;
        } else if (key === 'lineHeight') {
          const n = Number(val);
          if (!Number.isNaN(n)) state.lineHeight = n;
        }
        applyVisualPrefs(state);
        syncSettingsControls();
      });
    });
  });

  elSetGlass.addEventListener('change', () => {
    toggleGlass(elSetGlass.checked);
  });

  // 拖动时仅实时改 CSS 变量（0 IPC / 0 磁盘写入 / 0 重建原生玻璃视图），松手后再持久化与按需切换 Clear 材质
  elSetGlassClarity.addEventListener('input', () => {
    const val = Math.round(Number(elSetGlassClarity.value));
    if (Number.isNaN(val)) return;
    state.glassClarity = Math.max(0, Math.min(100, val));
    elSetGlassClarityVal.textContent = `${state.glassClarity}%`;
    applyGlassClarityVars(state.glassClarity);
  });

  elSetGlassClarity.addEventListener('change', () => {
    const val = Math.round(Number(elSetGlassClarity.value));
    if (Number.isNaN(val)) return;
    state.glassClarity = Math.max(0, Math.min(100, val));
    elSetGlassClarityVal.textContent = `${state.glassClarity}%`;
    applyGlassClarityVars(state.glassClarity);
    savePrefs(state);
    syncNativeWindowGlass();
  });

  elSetBodyFontSelect.addEventListener('change', () => {
    const val = elSetBodyFontSelect.value.trim();
    if (val.startsWith('preset:')) {
      const preset = val.slice('preset:'.length);
      if (
        preset === 'sans' ||
        preset === 'serif' ||
        preset === 'kai' ||
        preset === 'maple' ||
        preset === 'mono'
      ) {
        state.font = preset;
      }
    } else if (val) {
      state.font = 'custom';
      state.bodyFontCustom = val;
    } else {
      state.font = 'sans';
    }
    applyVisualPrefs(state);
    syncSettingsControls();
  });

  elSetMonoFontSelect.addEventListener('change', () => {
    state.monoFont = elSetMonoFontSelect.value.trim() || 'auto';
    applyVisualPrefs(state);
  });

  elSetLigatures.addEventListener('change', () => {
    state.fontLigatures = elSetLigatures.checked;
    applyVisualPrefs(state);
  });

  elSetFontSize.addEventListener('input', () => {
    state.fontSize = Number(elSetFontSize.value);
    elSetFontSizeVal.textContent = `${state.fontSize}px`;
    applyVisualPrefs(state);
  });

  elSetEdFontSize.addEventListener('input', () => {
    state.editorFontSize = Number(elSetEdFontSize.value);
    elSetEdFontSizeVal.textContent = `${state.editorFontSize}px`;
    applyVisualPrefs(state);
  });

  elSetVim.addEventListener('change', () => {
    state.vimEnabled = elSetVim.checked;
    savePrefs(state);
    editor?.setVimEnabled(state.vimEnabled);
    if (state.vimEnabled) {
      elVimBadge.textContent = 'NORMAL';
      elVimBadge.dataset.vimMode = 'NORMAL';
    }
    updateTopbarChrome();
  });

  elSetLineNumbers.addEventListener('change', () => {
    state.editorLineNumbers = elSetLineNumbers.checked;
    savePrefs(state);
    editor?.setLineNumbers(state.editorLineNumbers);
  });

  elSetSpotlight.addEventListener('change', () => {
    toggleSpotlight(elSetSpotlight.checked);
  });

  elBtnCheckUpdate.addEventListener('click', () => {
    void runUpdateCheck(true);
  });

  elBtnInstallUpdate.addEventListener('click', () => {
    void runInstallUpdate();
  });

  elBtnOpenRelease.addEventListener('click', () => {
    openReleasePage();
  });

  elBtnUpdatePill.addEventListener('click', () => {
    elUpdatePopover.hidden = !elUpdatePopover.hidden;
  });

  elBtnUpdatePopoverClose.addEventListener('click', () => {
    elUpdatePopover.hidden = true;
    if (latestUpdateInfo?.latestVersion) {
      setDismissedUpdateVersion(latestUpdateInfo.latestVersion);
    }
  });

  elBtnPopoverInstall.addEventListener('click', () => {
    void runInstallUpdate();
  });

  elBtnPopoverRelease.addEventListener('click', () => {
    openReleasePage();
  });

  elBtnResetPrefs.addEventListener('click', () => {
    resetPrefsToDefault(state);
    syncNativeWindowGlass();
    applyPanelState();
    enhancer.setThemeKind(elArticle, themeKindOf(state.theme));
    editor?.setVimEnabled(state.vimEnabled);
    editor?.setLineNumbers(state.editorLineNumbers);
    updateTopbarChrome();
    syncSettingsControls();
    showToast('已恢复默认设置', 1600);
  });

  elBtnSettingsClose.addEventListener('click', () => elSettingsDialog.close());
  elSettingsDialog.addEventListener('click', (e) => {
    if (e.target === elSettingsDialog) elSettingsDialog.close();
  });
}

function renderSonarHits(): void {
  elSonarList.innerHTML = '';
  const q = elSonarInput.value.trim();
  if (!q) {
    elSonarStats.textContent = '';
    const empty = document.createElement('div');
    empty.className = 'toc-empty';
    empty.textContent = '输入关键词，声呐将扫频已添加文件夹及当前目录的全部 Markdown 文档';
    elSonarList.appendChild(empty);
    return;
  }
  if (sonarHits.length === 0) {
    elSonarStats.textContent = '0 处命中';
    const empty = document.createElement('div');
    empty.className = 'toc-empty';
    empty.textContent = `未在文档库中找到「${q}」`;
    elSonarList.appendChild(empty);
    return;
  }

  const fileCount = new Set(sonarHits.map((h) => h.path)).size;
  elSonarStats.textContent = `${sonarHits.length} 处 · ${fileCount} 篇`;
  if (sonarSelected >= sonarHits.length) {
    sonarSelected = Math.max(0, sonarHits.length - 1);
  }

  let lastPath = '';
  const frag = document.createDocumentFragment();
  sonarHits.forEach((hit, idx) => {
    if (hit.path !== lastPath) {
      lastPath = hit.path;
      const grp = document.createElement('div');
      grp.className = 'palette-group';
      grp.textContent = hit.relPath || hit.fileName;
      frag.appendChild(grp);
    }
    const row = document.createElement('div');
    row.className = `sonar-hit${idx === sonarSelected ? ' is-selected' : ''}`;
    row.setAttribute('role', 'option');

    const ln = document.createElement('span');
    ln.className = 'sonar-hit-line';
    ln.textContent = `L${hit.line}`;

    const snip = document.createElement('span');
    snip.className = 'sonar-hit-snippet';
    if (hit.before) snip.appendChild(document.createTextNode(hit.before));
    if (hit.matched) {
      const mark = document.createElement('mark');
      mark.className = 'sonar-hit-mark';
      mark.textContent = hit.matched;
      snip.appendChild(mark);
    }
    if (hit.after) snip.appendChild(document.createTextNode(hit.after));

    row.append(ln, snip);
    row.addEventListener('mouseenter', () => {
      sonarSelected = idx;
      elSonarList.querySelectorAll('.sonar-hit').forEach((el, i) => {
        el.classList.toggle('is-selected', i === idx);
      });
    });
    row.addEventListener('click', () => {
      sonarSelected = idx;
      void executeSonarHit(hit);
    });
    frag.appendChild(row);
  });
  elSonarList.appendChild(frag);
}

async function executeSonarHit(hit: SearchHit): Promise<void> {
  if (elSonarDialog.open) elSonarDialog.close();
  if (hit.path !== state.path) {
    await loadDocument(hit.path, true, false);
  }
  window.requestAnimationFrame(() => {
    jumpToIndexLine(hit.line);
  });
}

function runSonarQuery(): void {
  const q = elSonarInput.value.trim();
  const seq = ++sonarSeq;
  if (!q) {
    sonarHits = [];
    sonarSelected = 0;
    renderSonarHits();
    return;
  }
  const dirs = state.library.filter((x) => x.kind === 'folder').map((x) => x.path);
  const files = state.library.filter((x) => x.kind === 'file').map((x) => x.path);
  elSonarStats.textContent = '扫频中…';
  void bridge
    .searchDocs(q, dirs, files)
    .then((hits) => {
      if (seq !== sonarSeq) return;
      sonarHits = hits;
      sonarSelected = 0;
      renderSonarHits();
    })
    .catch(() => {
      if (seq !== sonarSeq) return;
      sonarHits = [];
      renderSonarHits();
    });
}

function openSonarSearch(): void {
  if (palette.isOpen()) palette.close();
  if (elSettingsDialog.open) elSettingsDialog.close();
  setAddMenuOpen(false);
  if (!elSonarDialog.open) {
    elSonarDialog.showModal();
  }
  renderSonarHits();
  elSonarInput.focus();
  elSonarInput.select();
}

function bindSonarSearch(): void {
  elSonarInput.addEventListener('input', () => {
    if (sonarTimer) window.clearTimeout(sonarTimer);
    sonarTimer = window.setTimeout(runSonarQuery, 110);
  });

  elSonarInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) {
      e.preventDefault();
      if (sonarHits.length > 0) {
        sonarSelected = (sonarSelected + 1) % sonarHits.length;
        renderSonarHits();
        elSonarList.querySelector<HTMLElement>('.sonar-hit.is-selected')?.scrollIntoView({
          block: 'nearest',
        });
      }
    } else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) {
      e.preventDefault();
      if (sonarHits.length > 0) {
        sonarSelected = (sonarSelected - 1 + sonarHits.length) % sonarHits.length;
        renderSonarHits();
        elSonarList.querySelector<HTMLElement>('.sonar-hit.is-selected')?.scrollIntoView({
          block: 'nearest',
        });
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const hit = sonarHits[sonarSelected];
      if (hit) void executeSonarHit(hit);
    }
  });

  elSonarDialog.addEventListener('click', (e) => {
    if (e.target === elSonarDialog) elSonarDialog.close();
  });
}

async function openCommandPalette(): Promise<void> {
  if (elSettingsDialog.open) elSettingsDialog.close();
  if (elSonarDialog.open) elSonarDialog.close();
  setAddMenuOpen(false);
  await refreshDocList(false);
  const actions: PaletteAction[] = [
    {
      group: '航行模式',
      label: '声呐扫频 · 跨文件全文搜索…',
      sub: '⌘⇧F',
      keywords: 'search grep sonar sweep find all files',
      run: () => openSonarSearch(),
    },
    {
      group: '航行模式',
      label: state.spotlight ? '关闭探照灯深潜模式' : '开启探照灯深潜模式',
      sub: `z / Alt+Z · ${state.spotlight ? '已开启' : '已关闭'}`,
      keywords: 'spotlight focus zen dive dim',
      run: () => toggleSpotlight(),
    },
    {
      group: '航行模式',
      label: '新建 Markdown 文档…',
      sub: '⌘N',
      keywords: 'new create file markdown',
      run: () => void createNewDoc(),
    },
    {
      group: '航行模式',
      label: '添加本地 Markdown 文件…',
      sub: '⌘O',
      keywords: 'open add file browse',
      run: () => void openFilePicker(),
    },
    {
      group: '航行模式',
      label: '添加本地文件夹…',
      sub: '⌘⌥O',
      keywords: 'open add folder directory workspace',
      run: () => void openFolderPicker(),
    },
    ...(!state.readonly && state.path
      ? [
          {
            group: '当前文档',
            label: isMacPlatform() ? '在访达中显示当前文件' : '在资源管理器中显示当前文件',
            keywords: 'reveal finder explorer folder locate show',
            run: () => {
              void bridge.revealInFolder(state.path).catch((err) => {
                const msg = err instanceof Error ? err.message : String(err);
                showToast(`定位失败: ${msg}`, 2400);
              });
            },
          },
          {
            group: '当前文档',
            label: '复制当前文件路径',
            keywords: 'copy path location file',
            run: () => {
              void navigator.clipboard
                .writeText(state.path)
                .then(() => showToast('已复制文件路径', 1500))
                .catch(() => showToast('复制失败，请检查剪贴板权限', 2000));
            },
          },
        ]
      : []),
    {
      group: '航行模式',
      label: '潜水 · 沉浸式纯净阅读',
      sub: 'p / ⌘1',
      keywords: 'preview dive read submerge',
      run: () => void setMode('preview', true),
    },
    {
      group: '航行模式',
      label: '潜望 · 左右分屏精准打击',
      sub: 's / ⌘2 / ⌘E',
      keywords: 'split periscope edit preview',
      run: () => void setMode('split', true),
    },
    {
      group: '航行模式',
      label: '上浮 · 专注全屏编辑',
      sub: 'e / ⌘3',
      keywords: 'edit surface write',
      run: () => void setMode('edit', true),
    },
    {
      group: '航行模式',
      label: state.vimEnabled ? '关闭编辑器 Vim 模式' : '启用编辑器 Vim 模式',
      sub: `Alt+V · ${state.vimEnabled ? '已开启' : '已关闭'}`,
      keywords: 'vim modal keymap',
      run: toggleVim,
    },
    ...(pendingExternalDoc
      ? [
          {
            group: '航行模式',
            label: '应用外部磁盘更新（覆盖当前未落盘草稿）',
            keywords: 'reload external sync',
            run: () => {
              if (!pendingExternalDoc) return;
              state.raw = pendingExternalDoc.raw;
              state.savedRaw = pendingExternalDoc.raw;
              lastRenderedRaw = state.raw;
              state.dirty = false;
              editor?.setContent(state.raw);
              applyRendered(pendingExternalDoc.rendered);
              pendingExternalDoc = null;
              updateTopbarChrome();
              showToast('已同步外部磁盘版本');
            },
          },
        ]
      : []),
    ...THEME_CHOICES.map((t) => ({
      group: '潜艇主题与排印',
      label: `主题 · ${t.label}`,
      sub: state.theme === t.id ? '当前' : undefined,
      keywords: `theme color ${t.id}`,
      run: () => setTheme(t.id),
    })),
    {
      group: '潜艇主题与排印',
      label: state.glass ? '关闭液态玻璃质感' : '开启液态玻璃质感',
      sub: state.glass ? 'Liquid Glass · 已开启' : 'Liquid Glass',
      keywords: 'glass liquid vibrancy translucent 玻璃 透明 磨砂 舷窗',
      run: () => toggleGlass(),
    },
    {
      group: '潜艇主题与排印',
      label: '正文字体 · Maple Mono NF CN',
      sub: state.font === 'maple' ? '当前' : undefined,
      keywords: 'font maple mono typography',
      run: () => {
        state.font = 'maple';
        applyVisualPrefs(state);
      },
    },
    {
      group: '潜艇主题与排印',
      label: state.font === 'sans' ? '正文字体 · 书卷衬线 (Serif)' : '正文字体 · 现代无衬线 (Sans)',
      keywords: 'font serif sans typography',
      run: () => {
        state.font = state.font === 'sans' ? 'serif' : 'sans';
        applyVisualPrefs(state);
      },
    },
    {
      group: '潜艇主题与排印',
      label: state.width === 'classic' ? '切换为舒展阅读栏宽' : '切换为经典阅读栏宽',
      keywords: 'width layout',
      run: () => {
        state.width = state.width === 'classic' ? 'wide' : 'classic';
        applyVisualPrefs(state);
      },
    },
    {
      group: '潜艇主题与排印',
      label: '放大字号',
      sub: `⌘+ · ${state.fontSize}px`,
      keywords: 'font size zoom in',
      run: () => {
        state.fontSize = Math.min(22, state.fontSize + 1);
        applyVisualPrefs(state);
      },
    },
    {
      group: '潜艇主题与排印',
      label: '缩小字号',
      sub: `⌘- · ${state.fontSize}px`,
      keywords: 'font size zoom out',
      run: () => {
        state.fontSize = Math.max(13, state.fontSize - 1);
        applyVisualPrefs(state);
      },
    },
    {
      group: '导航与导出',
      label: '展开 / 收起左侧侧栏',
      sub: '⌘\\ / t',
      keywords: 'sidebar outline files',
      run: () => toggleSidebar(),
    },
    {
      group: '导航与导出',
      label: '切换到「大纲」视图',
      sub: '⌘⇧O',
      keywords: 'toc outline headings',
      run: () => setDocNavTab('toc', true),
    },
    {
      group: '导航与导出',
      label: '切换到「索引」视图（图表 / 表格 / 代码 / 待办）',
      sub: '⌘⇧I',
      keywords: 'index assets images tables code tasks mermaid',
      run: () => setDocNavTab('index', true),
    },
    {
      group: '导航与导出',
      label: '折叠 / 展开「文件」分区',
      sub: '⌘⇧E / f',
      keywords: 'files tree directory',
      run: () => toggleFilesSection(),
    },
    {
      group: '导航与导出',
      label: '检查更新（GitHub Releases）',
      keywords: 'update upgrade version release check',
      run: () => void runUpdateCheck(true),
    },
    {
      group: '导航与导出',
      label: '打开偏好设置',
      sub: '⌘,',
      keywords: 'settings preferences config',
      run: () => openSettings('appearance'),
    },
    {
      group: '导航与导出',
      label: '打开快捷键速查',
      sub: '⌘/ 或 ?',
      keywords: 'shortcuts help keymap',
      run: () => openSettings('shortcuts'),
    },
    {
      group: '导航与导出',
      label: '打印 / 导出精排 PDF',
      sub: '⌘P',
      keywords: 'print pdf export',
      run: () => window.print(),
    },
  ];

  const localizedActions = actions.map((a) =>
    a.sub ? { ...a, sub: fmtShortcut(a.sub) } : a,
  );
  palette.open(localizedActions, state.toc, collectAllKnownDocs(), {
    jumpHeading: jumpToHeading,
    openDoc: (p) => void loadDocument(p, true),
    jumpLine: (line) => void strikeLine(line, 'split'),
  });
}

function jumpChapter(delta: 1 | -1): void {
  const headings = cachedHeadings.filter((h) => h.tagName <= 'H3');
  if (headings.length === 0) return;
  const scrollTop = elPreviewScroll.scrollTop + 90;
  let target: HTMLElement | undefined;
  if (delta > 0) {
    target = headings.find((h) => h.offsetTop > scrollTop + 12);
  } else {
    for (let i = headings.length - 1; i >= 0; i--) {
      if (headings[i].offsetTop < scrollTop - 24) {
        target = headings[i];
        break;
      }
    }
  }
  target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function bindModeSlider(): void {
  let pointerId: number | null = null;
  let startY = 0;
  let dragging = false;
  let currentRow = modeToRow(state.mode);
  let lastWheelAt = 0;

  const rowFromClientY = (clientY: number): number => {
    const rect = elModeSlider.getBoundingClientRect();
    const innerHeight = Math.max(1, rect.height - 8);
    const thumbH = innerHeight / 3;
    const raw = (clientY - rect.top - 4 - thumbH / 2) / thumbH;
    return Math.max(0, Math.min(2, raw));
  };

  elModeSlider.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pointerId = e.pointerId;
    startY = e.clientY;
    dragging = false;
    currentRow = modeToRow(state.mode);
    elModeSlider.setPointerCapture(e.pointerId);
  });

  elModeSlider.addEventListener('pointermove', (e) => {
    if (pointerId !== e.pointerId) return;
    if (!dragging && Math.abs(e.clientY - startY) > 4) {
      dragging = true;
      elModeSlider.classList.add('is-dragging');
    }
    if (!dragging) return;
    currentRow = rowFromClientY(e.clientY);
    const nearest = Math.round(currentRow);
    elModeSlider.style.setProperty('--mode-row', currentRow.toFixed(3));
    elModeSlider.dataset.row = String(nearest);
    elModeSlider.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn, i) => {
      btn.classList.toggle('is-active', i === nearest);
    });
  });

  const finishDrag = (e: PointerEvent) => {
    if (pointerId !== e.pointerId) return;
    pointerId = null;
    if (dragging) {
      dragging = false;
      elModeSlider.classList.remove('is-dragging');
      const snap = Math.round(currentRow);
      const nextMode = ROW_MODES[snap];
      syncModeSlider(nextMode);
      void setMode(nextMode, true);
      return;
    }
    const targetBtn = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLButtonElement>('.mode-btn');
    const mode = targetBtn?.dataset.mode as ViewMode | undefined;
    if (mode) void setMode(mode, true);
  };

  elModeSlider.addEventListener('pointerup', finishDrag);
  elModeSlider.addEventListener('pointercancel', () => {
    if (pointerId === null) return;
    pointerId = null;
    dragging = false;
    elModeSlider.classList.remove('is-dragging');
    syncModeSlider(state.mode);
  });

  elModeSlider.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const now = Date.now();
      if (now - lastWheelAt < 220) return;
      if (Math.abs(e.deltaY) < 6) return;
      lastWheelAt = now;
      // Scroll up -> surface (+1), scroll down -> dive (-1)
      stepMode(e.deltaY < 0 ? 1 : -1);
    },
    { passive: false },
  );
}

function bindPaneResizers(): void {
  // 左右拖动：调节侧栏整体宽度（大纲+文件 vs 正文边界）
  elSidebarResizer.addEventListener('dblclick', () => {
    state.sidebarWidth = DEFAULT_SIDEBAR_WIDTH;
    applyVisualPrefs(state);
    showToast('侧栏宽度已复位', 1300);
  });
  elSidebarResizer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !state.sidebarOpen) return;
    e.preventDefault();
    setAddMenuOpen(false);
    elWorkspace.classList.add('is-resizing');
    elSidebarResizer.classList.add('is-dragging');
    elSidebarResizer.setPointerCapture(e.pointerId);

    const onMove = (ev: PointerEvent) => {
      const maxW = Math.min(440, Math.round(window.innerWidth * 0.44));
      const next = Math.max(180, Math.min(maxW, Math.round(ev.clientX)));
      state.sidebarWidth = next;
      document.documentElement.style.setProperty('--sidebar-width', `${next}px`);
    };
    const onUp = () => {
      elWorkspace.classList.remove('is-resizing');
      elSidebarResizer.classList.remove('is-dragging');
      elSidebarResizer.removeEventListener('pointermove', onMove);
      elSidebarResizer.removeEventListener('pointerup', onUp);
      elSidebarResizer.removeEventListener('pointercancel', onUp);
      savePrefs(state);
    };
    elSidebarResizer.addEventListener('pointermove', onMove);
    elSidebarResizer.addEventListener('pointerup', onUp);
    elSidebarResizer.addEventListener('pointercancel', onUp);
  });
}

function bindDocNavSlider(): void {
  let pointerId: number | null = null;
  let startX = 0;
  let dragging = false;
  let currentCol = state.docNavTab === 'index' ? 1 : 0;
  let lastWheelAt = 0;

  const colFromClientX = (clientX: number): number => {
    const rect = elDocNavSlider.getBoundingClientRect();
    const innerWidth = Math.max(1, rect.width - 6);
    const thumbW = innerWidth / 2;
    const raw = (clientX - rect.left - 3 - thumbW / 2) / thumbW;
    return Math.max(0, Math.min(1, raw));
  };

  elDocNavSlider.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    dragging = false;
    currentCol = state.docNavTab === 'index' ? 1 : 0;
    elDocNavSlider.setPointerCapture(e.pointerId);
  });

  elDocNavSlider.addEventListener('pointermove', (e) => {
    if (pointerId !== e.pointerId) return;
    if (!dragging && Math.abs(e.clientX - startX) > 4) {
      dragging = true;
      elPaneDoc.classList.add('is-dragging');
    }
    if (!dragging) return;
    currentCol = colFromClientX(e.clientX);
    syncDocNavSlider(currentCol);
  });

  const finishDrag = (e: PointerEvent) => {
    if (pointerId !== e.pointerId) return;
    pointerId = null;
    if (dragging) {
      dragging = false;
      elPaneDoc.classList.remove('is-dragging');
      setDocNavTab(currentCol >= 0.5 ? 'index' : 'toc');
      return;
    }
    const btn = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLButtonElement>('.doc-nav-btn');
    const tab = btn?.dataset.docTab as DocNavTab | undefined;
    if (tab) setDocNavTab(tab);
  };

  elDocNavSlider.addEventListener('pointerup', finishDrag);
  elDocNavSlider.addEventListener('pointercancel', () => {
    if (pointerId === null) return;
    pointerId = null;
    dragging = false;
    elPaneDoc.classList.remove('is-dragging');
    syncDocNavSlider(state.docNavTab === 'index' ? 1 : 0);
  });

  elDocNavSlider.addEventListener(
    'wheel',
    (e) => {
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(delta) < 6) return;
      e.preventDefault();
      const now = Date.now();
      if (now - lastWheelAt < 220) return;
      lastWheelAt = now;
      setDocNavTab(delta > 0 ? 'index' : 'toc');
    },
    { passive: false },
  );
}

function bindEvents(): void {
  bindModeSlider();
  bindDocNavSlider();
  bindPaneResizers();
  bindSettingsControls();
  bindSonarSearch();

  elBtnSidebar.addEventListener('click', () => toggleSidebar());
  elHdrFiles.addEventListener('click', () => toggleFilesSection());
  elHdrFiles.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleFilesSection();
    }
  });

  elBtnAdd.addEventListener('click', (e) => {
    e.stopPropagation();
    setAddMenuOpen(elAddMenu.hidden);
  });
  elBtnNewFile.addEventListener('click', () => void createNewDoc());
  elBtnAddFile.addEventListener('click', () => void openFilePicker());
  elBtnAddFolder.addEventListener('click', () => void openFolderPicker());
  document.addEventListener('pointerdown', (e) => {
    const target = e.target as Node | null;
    if (!elAddMenu.hidden && target && !elAddMenu.contains(target) && !elBtnAdd.contains(target)) {
      setAddMenuOpen(false);
    }
    if (
      !elUpdatePopover.hidden &&
      target &&
      !elUpdatePopover.contains(target) &&
      !elBtnUpdatePill.contains(target)
    ) {
      elUpdatePopover.hidden = true;
    }
  });
  elBtnSettings.addEventListener('click', () => openSettings('appearance'));
  window.addEventListener('resize', () => setAddMenuOpen(false));

  elDepthMeter.addEventListener('click', () => {
    elPreviewScroll.scrollTo({ top: 0, behavior: 'smooth' });
  });

  let scrollRaf = 0;
  elPreviewScroll.addEventListener(
    'scroll',
    () => {
      if (scrollRaf) return;
      scrollRaf = window.requestAnimationFrame(() => {
        scrollRaf = 0;
        updateProgress();
        schedulePersistDepth();
        syncEditorFromPreviewScroll();
        highlightActiveToc(elPreviewScroll, cachedHeadings, elTocList);
        if (Date.now() >= indexScrollLockUntil) {
          highlightActiveIndex(elPreviewScroll, elIndexList, cachedIndexAnchors);
        }
        updateSpotlightByScroll();
      });
    },
    { passive: true },
  );

  elArticle.addEventListener('pointermove', (e) => {
    if (state.spotlight) {
      const topBlock = topLevelArticleChild(e.target as HTMLElement | null);
      if (topBlock) setSpotlightLit(topBlock);
    }
    if (state.mode !== 'preview') {
      elStrikeBtn.hidden = true;
      lastHoveredBlock = null;
      return;
    }
    const block = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-line]');
    if (!block) return;
    if (block === lastHoveredBlock && !elStrikeBtn.hidden) return;
    const line = Number(block.dataset.line);
    if (Number.isNaN(line) || line <= 0) return;

    lastHoveredBlock = block;
    hoveredStrikeLine = line;
    const sheet = elStrikeBtn.parentElement;
    if (!sheet) return;
    const sheetRect = sheet.getBoundingClientRect();
    const blockRect = block.getBoundingClientRect();
    const isHeading = /^H[1-6]$/.test(block.tagName);
    const vOffset = isHeading ? Math.min(12, Math.max(2, Math.round((blockRect.height - 24) / 2))) : 3;
    elStrikeBtn.style.top = `${Math.max(8, blockRect.top - sheetRect.top + vOffset)}px`;
    elStrikeBtn.title = `上浮并精准锁定第 ${line} 行编辑`;
    elStrikeBtn.hidden = false;
  });

  elPreviewScroll.addEventListener('pointerleave', () => {
    elStrikeBtn.hidden = true;
    lastHoveredBlock = null;
  });

  elStrikeBtn.addEventListener('click', () => {
    if (hoveredStrikeLine) {
      void strikeLine(hoveredStrikeLine, 'split');
    }
  });

  elArticle.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const copyBtn = target.closest<HTMLButtonElement>('.code-copy');
    if (copyBtn) {
      const block = copyBtn.closest('.code-block');
      const code = block?.querySelector('pre')?.textContent ?? '';
      void navigator.clipboard
        .writeText(code)
        .then(() => {
          copyBtn.textContent = '已复制';
          copyBtn.dataset.copied = 'true';
          window.setTimeout(() => {
            copyBtn.textContent = 'Copy';
            delete copyBtn.dataset.copied;
          }, 1600);
        })
        .catch(() => {
          showToast('复制失败，请检查剪贴板权限', 2000);
        });
      return;
    }

    if (target instanceof HTMLInputElement && target.type === 'checkbox') {
      if (state.readonly) {
        e.preventDefault();
        showToast('当前为只读文档，打开本地 .md 后可直接勾选待办');
        return;
      }
      const li = target.closest<HTMLElement>('li[data-line]');
      const line = li ? Number(li.dataset.line) : NaN;
      const nextRaw = !Number.isNaN(line) ? toggleTaskCheckboxOnLine(state.raw, line) : null;
      if (!nextRaw) {
        e.preventDefault();
        return;
      }
      state.raw = nextRaw;
      state.dirty = state.raw !== state.savedRaw;
      state.saveError = false;
      editor?.setContent(nextRaw);
      updateTopbarChrome();
      scheduleLivePreview(true);
      scheduleAutoSave();
      return;
    }

    // Check enclosing <a href> BEFORE <img> so clicking linked images/badges follows the link
    // cleanly instead of both opening the lightbox and hijacking the WebView navigation.
    const link = target.closest<HTMLAnchorElement>('a[href]');
    if (link) {
      const href = (link.getAttribute('href') ?? '').trim();
      if (!href) {
        e.preventDefault();
        return;
      }
      if (href.startsWith('#')) {
        e.preventDefault();
        jumpToHeading(safeDecodeURIComponent(href.slice(1)));
        return;
      }
      if (/^(https?:\/\/|mailto:)/i.test(href)) {
        e.preventDefault();
        void bridge.openExternalUrl(href).catch(() => {
          window.open(href, '_blank', 'noopener,noreferrer');
        });
        return;
      }
      const [filePart, hashPart] = href.split('#');
      const cleanFile = filePart.split('?')[0];
      if (/\.(md|markdown|mdx)$/i.test(cleanFile)) {
        e.preventDefault();
        const decodedFile = safeDecodeURIComponent(cleanFile);
        void loadDocument(decodedFile, true)
          .then((doc) => {
            if (doc && hashPart) jumpToHeading(safeDecodeURIComponent(hashPart));
          })
          .catch(() => {
            showToast(`未找到文档: ${decodedFile}`, 2400);
          });
        return;
      }
      // Prevent Tauri WebView from navigating away on non-Markdown relative links (e.g. ./LICENSE).
      e.preventDefault();
      showToast('应用内仅支持跳转 Markdown 文档', 1800);
      return;
    }

    if (target instanceof HTMLImageElement) {
      lightbox.openImage(target.src, target.alt || '图片预览');
      return;
    }
  });

  elArticle.addEventListener('dblclick', (e) => {
    if (state.mode !== 'preview') return;
    const rawTarget = e.target as HTMLElement | null;
    if (rawTarget?.closest('input, a, button')) return;
    const el = rawTarget?.closest<HTMLElement>('[data-line]');
    if (!el) return;
    const line = Number(el.dataset.line);
    if (!Number.isNaN(line) && line > 0) {
      void strikeLine(line, 'split');
    }
  });

  elFindInput.addEventListener('input', () => {
    if (findTimer) window.clearTimeout(findTimer);
    findTimer = window.setTimeout(() => {
      findTimer = null;
      lastFindQuery = elFindInput.value;
      finder.search(lastFindQuery);
    }, 120);
  });
  elFindInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (findTimer) {
        window.clearTimeout(findTimer);
        findTimer = null;
      }
      if (elFindInput.value !== lastFindQuery) {
        lastFindQuery = elFindInput.value;
        finder.search(lastFindQuery);
      } else {
        finder.step(e.shiftKey ? -1 : 1);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeFind();
    }
  });
  elFindNext.addEventListener('click', () => finder.step(1));
  elFindPrev.addEventListener('click', () => finder.step(-1));
  elFindClose.addEventListener('click', closeFind);

  elSplitResizer.addEventListener('dblclick', () => {
    elWorkspace.style.setProperty('--split-ratio', '48%');
  });
  elSplitResizer.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    elWorkspace.classList.add('is-resizing');
    elSplitResizer.classList.add('is-dragging');
    elSplitResizer.setPointerCapture(e.pointerId);
    const leftEdge = elEditorPane.getBoundingClientRect().left;
    const avail = Math.max(200, window.innerWidth - leftEdge);
    const onMove = (ev: PointerEvent) => {
      const pct = Math.max(24, Math.min(76, ((ev.clientX - leftEdge) / avail) * 100));
      elWorkspace.style.setProperty('--split-ratio', `${pct.toFixed(1)}%`);
    };
    const onUp = () => {
      elWorkspace.classList.remove('is-resizing');
      elSplitResizer.classList.remove('is-dragging');
      elSplitResizer.removeEventListener('pointermove', onMove);
      elSplitResizer.removeEventListener('pointerup', onUp);
      elSplitResizer.removeEventListener('pointercancel', onUp);
    };
    elSplitResizer.addEventListener('pointermove', onMove);
    elSplitResizer.addEventListener('pointerup', onUp);
    elSplitResizer.addEventListener('pointercancel', onUp);
  });

  window.addEventListener(
    'keydown',
    (e) => {
      const mod = e.metaKey || e.ctrlKey;
      const lowerKey = e.key.toLowerCase();

      if (mod && !e.altKey && !e.shiftKey && e.code === 'KeyN') {
        e.preventDefault();
        void createNewDoc();
        return;
      }

      if (mod && !e.altKey && !e.shiftKey && e.code === 'KeyO') {
        e.preventDefault();
        void openFilePicker();
        return;
      }

      if (mod && e.altKey && !e.shiftKey && e.code === 'KeyO') {
        e.preventDefault();
        void openFolderPicker();
        return;
      }

      if (mod && !e.altKey && lowerKey === 'k') {
        e.preventDefault();
        if (palette.isOpen()) palette.close();
        else void openCommandPalette();
        return;
      }

      if (mod && e.shiftKey && !e.altKey && lowerKey === 'f') {
        e.preventDefault();
        if (elSonarDialog.open) elSonarDialog.close();
        else openSonarSearch();
        return;
      }

      if (mod && !e.altKey && lowerKey === 's') {
        e.preventDefault();
        void flushAutoSave(false);
        return;
      }

      const inCodeMirror = Boolean(document.activeElement?.closest('.cm-editor'));
      if (
        mod &&
        !e.altKey &&
        !e.shiftKey &&
        (e.code === 'Backslash' || (lowerKey === 'b' && !inCodeMirror))
      ) {
        e.preventDefault();
        toggleSidebar();
        return;
      }

      if (mod && e.shiftKey && !e.altKey && lowerKey === 'o') {
        e.preventDefault();
        setDocNavTab('toc', true);
        return;
      }

      if (mod && e.shiftKey && !e.altKey && lowerKey === 'i') {
        e.preventDefault();
        setDocNavTab('index', true);
        return;
      }

      if (mod && e.shiftKey && !e.altKey && lowerKey === 'e') {
        e.preventDefault();
        toggleFilesSection();
        return;
      }

      if (mod && !e.altKey && !e.shiftKey && lowerKey === 'e') {
        e.preventDefault();
        toggleDivePeriscope();
        return;
      }

      if (mod && !e.altKey && !e.shiftKey && e.code === 'BracketLeft') {
        e.preventDefault();
        stepMode(-1);
        return;
      }

      if (mod && !e.altKey && !e.shiftKey && e.code === 'BracketRight') {
        e.preventDefault();
        stepMode(1);
        return;
      }

      if (mod && !e.altKey && !e.shiftKey && e.code === 'Comma') {
        e.preventDefault();
        if (elSettingsDialog.open) elSettingsDialog.close();
        else openSettings('appearance');
        return;
      }

      if (mod && !e.altKey && (e.key === '/' || e.code === 'Slash')) {
        e.preventDefault();
        if (elSettingsDialog.open) elSettingsDialog.close();
        else openSettings('shortcuts');
        return;
      }

      if ((mod || e.altKey) && !e.shiftKey && !(mod && e.altKey)) {
        if (e.code === 'Digit1') {
          e.preventDefault();
          void setMode('preview', true);
          return;
        }
        if (e.code === 'Digit2') {
          e.preventDefault();
          void setMode('split', true);
          return;
        }
        if (e.code === 'Digit3') {
          e.preventDefault();
          void setMode('edit', true);
          return;
        }
      }

      if (e.altKey && !mod && !e.shiftKey) {
        if (e.code === 'KeyV') {
          e.preventDefault();
          toggleVim();
          return;
        }
        if (e.code === 'KeyT') {
          e.preventDefault();
          cycleTheme();
          return;
        }
        if (e.code === 'KeyZ') {
          e.preventDefault();
          toggleSpotlight();
          return;
        }
        if (e.key === 'ArrowLeft') {
          if (state.historyIndex > 0) {
            e.preventDefault();
            state.historyIndex -= 1;
            void loadDocument(state.history[state.historyIndex], false);
          }
          return;
        }
        if (e.key === 'ArrowRight') {
          if (state.historyIndex < state.history.length - 1) {
            e.preventDefault();
            state.historyIndex += 1;
            void loadDocument(state.history[state.historyIndex], false);
          }
          return;
        }
      }

      if (mod && !e.altKey && !e.shiftKey) {
        if (e.code === 'Equal') {
          e.preventDefault();
          state.fontSize = Math.min(22, state.fontSize + 1);
          applyVisualPrefs(state);
          showToast(`字号 ${state.fontSize}px`, 1200);
          return;
        }
        if (e.code === 'Minus') {
          e.preventDefault();
          state.fontSize = Math.max(13, state.fontSize - 1);
          applyVisualPrefs(state);
          showToast(`字号 ${state.fontSize}px`, 1200);
          return;
        }
        if (e.code === 'Digit0') {
          e.preventDefault();
          state.fontSize = 16.5;
          applyVisualPrefs(state);
          showToast('字号已重置为 16.5px', 1200);
          return;
        }
        if (lowerKey === 'f' && state.mode === 'preview') {
          e.preventDefault();
          openFind();
          return;
        }
      }

      const activeEl = document.activeElement;
      const isTyping =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        Boolean(activeEl?.closest('.cm-editor'));

      if (e.key === 'Escape' && !elAddMenu.hidden) {
        e.preventDefault();
        setAddMenuOpen(false);
        return;
      }

      if (e.key === 'Escape' && !isTyping) {
        if (elSonarDialog.open) elSonarDialog.close();
        else if (elSettingsDialog.open) elSettingsDialog.close();
        else if (!elUpdatePopover.hidden) elUpdatePopover.hidden = true;
        else if (!elFindBar.hidden) closeFind();
        else if (window.innerWidth <= 960 && state.sidebarOpen) toggleSidebar(false);
        return;
      }

      if (isTyping || palette.isOpen() || elSettingsDialog.open || elSonarDialog.open || mod || e.altKey) {
        return;
      }

      switch (e.key) {
        case 'j':
          e.preventDefault();
          elPreviewScroll.scrollBy({ top: 96, behavior: 'smooth' });
          break;
        case 'k':
          e.preventDefault();
          elPreviewScroll.scrollBy({ top: -96, behavior: 'smooth' });
          break;
        case 'd':
          e.preventDefault();
          elPreviewScroll.scrollBy({ top: elPreviewScroll.clientHeight * 0.5, behavior: 'smooth' });
          break;
        case 'u':
          e.preventDefault();
          elPreviewScroll.scrollBy({ top: -elPreviewScroll.clientHeight * 0.5, behavior: 'smooth' });
          break;
        case 'G':
          e.preventDefault();
          elPreviewScroll.scrollTo({ top: elPreviewScroll.scrollHeight, behavior: 'smooth' });
          break;
        case 'g': {
          const now = Date.now();
          if (now - lastKeyG < 450) {
            e.preventDefault();
            elPreviewScroll.scrollTo({ top: 0, behavior: 'smooth' });
            lastKeyG = 0;
          } else {
            lastKeyG = now;
          }
          break;
        }
        case '[':
          e.preventDefault();
          jumpChapter(-1);
          break;
        case ']':
          e.preventDefault();
          jumpChapter(1);
          break;
        case 't':
          e.preventDefault();
          toggleSidebar();
          break;
        case 'f':
          e.preventDefault();
          toggleFilesSection();
          break;
        case '?':
          e.preventDefault();
          openSettings('shortcuts');
          break;
        case '/':
          e.preventDefault();
          openFind();
          break;
        case 'n':
          if (!elFindBar.hidden) {
            e.preventDefault();
            finder.step(1);
          }
          break;
        case 'N':
          if (!elFindBar.hidden) {
            e.preventDefault();
            finder.step(-1);
          }
          break;
        case 'e':
          e.preventDefault();
          void setMode('edit', true);
          break;
        case 's':
          e.preventDefault();
          void setMode('split', true);
          break;
        case 'p':
          e.preventDefault();
          void setMode('preview', true);
          break;
        case 'z':
          e.preventDefault();
          toggleSpotlight();
          break;
      }
    },
    true,
  );

  window.addEventListener('blur', () => {
    persistCurrentDepth();
    if (state.dirty && !state.readonly) {
      void flushAutoSave(true);
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    persistCurrentDepth();
    if (state.dirty && !state.readonly) {
      void flushAutoSave(true);
    }
  });

  window.addEventListener('beforeunload', (e) => {
    persistCurrentDepth();
    if (state.dirty && !state.readonly) {
      void flushAutoSave(true);
      e.preventDefault();
    }
  });
}

async function bootstrap(): Promise<void> {
  applyVisualPrefs(state);
  syncNativeWindowGlass(true);
  applyPanelState();
  localizeShortcutsForPlatform();
  bindEvents();

  // Follow system light/dark mode live when theme is set to 'auto'
  const colorQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
  colorQuery?.addEventListener('change', () => {
    if (state.theme !== 'auto') return;
    applyVisualPrefs(state);
    syncNativeWindowGlass();
    enhancer.setThemeKind(elArticle, themeKindOf('auto'));
  });

  try {
    const initial = await loadDocument(undefined, true);
    const cliTheme = normalizeThemeChoice(initial?.config.initialTheme);
    if (cliTheme) {
      setTheme(cliTheme);
    }
    if (typeof initial?.config.initialGlass === 'boolean') {
      state.glass = initial.config.initialGlass;
      applyVisualPrefs(state);
      syncNativeWindowGlass(true);
    }
    if (initial?.config.initialMode === 'edit' || initial?.config.initialMode === 'split') {
      await setMode(initial.config.initialMode, false);
    }
    // 航海坐标续潜：无启动参数进入虚拟指南时，若上次文档仍在磁盘上则无缝续潜
    if (initial?.readonly && state.lastDocPath) {
      try {
        const info = await bridge.inspectPath(state.lastDocPath);
        if (info.exists && !info.isDir) {
          await loadDocument(state.lastDocPath, true, true);
        } else {
          state.lastDocPath = '';
          savePrefs(state);
        }
      } catch {
        // Stay on built-in welcome guide cleanly.
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    elArticle.innerHTML = `<aside class="callout callout-danger"><div class="callout-title">加载失败</div><div class="callout-body">${msg}</div></aside>`;
  } finally {
    void bridge.showWindow();
    const ric = (window as Partial<Pick<Window, 'requestIdleCallback'>>).requestIdleCallback;
    if (ric) {
      ric(() => prewarmHighlighter(), { timeout: 1500 });
    } else {
      window.setTimeout(prewarmHighlighter, 600);
    }
  }

  bridge.onDocChange((ev) => {
    if (ev.path !== state.path) return;
    if (state.dirty) {
      pendingExternalDoc = { raw: ev.raw, rendered: ev.rendered };
      showToast('磁盘文件已被外部修改，按 ⌘K 可选择同步覆盖草稿', 4500);
      return;
    }
    state.raw = ev.raw;
    state.savedRaw = ev.raw;
    lastRenderedRaw = ev.raw;
    editor?.setContent(ev.raw);
    applyRendered(ev.rendered);
    showToast('已同步外部更新', 1400);
  });

  bridge.onExternalOpen((path) => {
    void loadDocument(path, true);
  });

  bridge.onMenuOpenFile(() => {
    void openFilePicker();
  });

  bridge.onMenuOpenFolder(() => {
    void openFolderPicker();
  });

  bridge.onMenuOpenSettings(() => {
    openSettings('appearance');
  });

  bridge.onMenuCheckUpdate(() => {
    void runUpdateCheck(true);
  });

  // 自动静默检测更新（启动 2.5s 后执行，10 分钟防刷冷却，长驻每 4 小时复检一次）
  const maybeSilentUpdateCheck = (cooldownMs: number): void => {
    try {
      const last = Number(localStorage.getItem('submarine.lastUpdateCheck') || '0');
      if (Date.now() - last >= cooldownMs) {
        void runUpdateCheck(false);
      }
    } catch {
      // Ignore.
    }
  };
  window.setTimeout(() => maybeSilentUpdateCheck(10 * 60 * 1000), 2500);
  window.setInterval(() => maybeSilentUpdateCheck(4 * 60 * 60 * 1000), 4 * 60 * 60 * 1000);

  bridge.onDragDrop({
    onEnter: () => {
      elDropOverlay.hidden = false;
    },
    onLeave: () => {
      elDropOverlay.hidden = true;
    },
    onDrop: (paths) => {
      void handleDroppedPaths(paths);
    },
  });
}

void bootstrap();
