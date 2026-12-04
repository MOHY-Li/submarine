import { Compartment, EditorSelection, EditorState } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  scrollPastEnd,
} from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  moveLineDown,
  moveLineUp,
} from '@codemirror/commands';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { markdown, markdownKeymap, pasteURLAsLink } from '@codemirror/lang-markdown';
import { HighlightStyle, bracketMatching, syntaxHighlighting } from '@codemirror/language';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { tags } from '@lezer/highlight';
import { Vim, getCM, vim } from '@replit/codemirror-vim';

export interface EditorCallbacks {
  onChange: (content: string) => void;
  onCursor: (line: number, col: number) => void;
  onScrollTopLine: (line: number) => void;
  onPasteImage: (file: File) => void;
  onSave: () => void;
  onQuit: () => void;
  onSaveAndQuit: () => void;
  onSplit: () => void;
  onVimModeChange: (mode: string) => void;
}

const submarineHighlight = HighlightStyle.define([
  { tag: tags.heading1, fontWeight: '700', fontSize: '1.22em', color: 'var(--fg)' },
  { tag: tags.heading2, fontWeight: '680', fontSize: '1.12em', color: 'var(--fg)' },
  { tag: tags.heading3, fontWeight: '650', color: 'var(--fg)' },
  { tag: tags.heading, fontWeight: '620', color: 'var(--fg)' },
  { tag: tags.strong, fontWeight: '680', color: 'var(--fg)' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through', color: 'var(--fg-subtle)' },
  { tag: tags.link, color: 'var(--accent)', textDecoration: 'underline' },
  { tag: tags.url, color: 'var(--fg-muted)' },
  { tag: tags.quote, color: 'var(--fg-muted)', fontStyle: 'italic' },
  { tag: tags.monospace, color: 'var(--accent)' },
  { tag: tags.processingInstruction, color: 'var(--fg-subtle)' },
  { tag: tags.meta, color: 'var(--fg-subtle)' },
  { tag: tags.comment, color: 'var(--fg-subtle)' },
  { tag: tags.keyword, color: 'var(--callout-important)' },
  { tag: tags.string, color: 'var(--callout-tip)' },
  { tag: tags.number, color: 'var(--callout-warning)' },
]);

let exCallbacks: EditorCallbacks | null = null;
let exRegistered = false;

function ensureVimExCommands(): void {
  if (exRegistered) return;
  exRegistered = true;
  Vim.defineEx('write', 'w', () => exCallbacks?.onSave());
  Vim.defineEx('quit', 'q', () => exCallbacks?.onQuit());
  Vim.defineEx('wq', 'wq', () => exCallbacks?.onSaveAndQuit());
  Vim.defineEx('x', 'x', () => exCallbacks?.onSaveAndQuit());
  Vim.defineEx('split', 'sp', () => exCallbacks?.onSplit());
  Vim.defineEx('vsplit', 'vsp', () => exCallbacks?.onSplit());
}

/** Toggle inline Markdown wrapper (e.g. **bold**, *italic*, `code`, ~~strike~~). */
function toggleWrap(view: EditorView, marker: string): boolean {
  const mLen = marker.length;
  const spec = view.state.changeByRange((range) => {
    const doc = view.state.doc;
    const before = range.from >= mLen ? doc.sliceString(range.from - mLen, range.from) : '';
    const after =
      range.to + mLen <= doc.length ? doc.sliceString(range.to, range.to + mLen) : '';

    if (before === marker && after === marker) {
      return {
        changes: [
          { from: range.from - mLen, to: range.from, insert: '' },
          { from: range.to, to: range.to + mLen, insert: '' },
        ],
        range: EditorSelection.range(range.from - mLen, range.to - mLen),
      };
    }

    const selected = doc.sliceString(range.from, range.to);
    return {
      changes: { from: range.from, to: range.to, insert: `${marker}${selected}${marker}` },
      range: EditorSelection.range(range.from + mLen, range.to + mLen),
    };
  });
  view.dispatch(spec);
  return true;
}

/** Insert Markdown link `[selected](url)` with cursor placed on `url` for instant paste. */
function insertLink(view: EditorView): boolean {
  const spec = view.state.changeByRange((range) => {
    const selected = view.state.doc.sliceString(range.from, range.to);
    const label = selected || 'text';
    const text = `[${label}](url)`;
    const urlStart = range.from + label.length + 3;
    return {
      changes: { from: range.from, to: range.to, insert: text },
      range: EditorSelection.range(urlStart, urlStart + 3),
    };
  });
  view.dispatch(spec);
  return true;
}

export class SubmarineEditor {
  private view: EditorView;
  private vimCompartment = new Compartment();
  private readOnlyCompartment = new Compartment();
  private lineNumbersCompartment = new Compartment();
  private suppressChange = false;
  private suppressScrollEmit = false;
  private scrollRaf = 0;
  private callbacks: EditorCallbacks;
  private options: { vimEnabled: boolean; readonly: boolean; lineNumbers: boolean };
  private attachedCm = new WeakSet<object>();

  constructor(
    parent: HTMLElement,
    initialDoc: string,
    options: { vimEnabled: boolean; readonly: boolean; lineNumbers: boolean },
    callbacks: EditorCallbacks,
  ) {
    this.callbacks = callbacks;
    this.options = { ...options };
    exCallbacks = callbacks;
    ensureVimExCommands();

    const state = this.buildState(initialDoc);
    this.view = new EditorView({ state, parent });
    if (this.options.vimEnabled) {
      this.attachVimListener();
    }
    this.view.scrollDOM.addEventListener(
      'scroll',
      () => {
        if (this.suppressScrollEmit) return;
        if (this.scrollRaf) return;
        this.scrollRaf = window.requestAnimationFrame(() => {
          this.scrollRaf = 0;
          if (this.suppressScrollEmit) return;
          const scrollTop = this.view.scrollDOM.scrollTop;
          const block = this.view.lineBlockAtHeight(scrollTop);
          const lineObj = this.view.state.doc.lineAt(block.from);
          const frac =
            block.height > 0
              ? Math.max(0, Math.min(1, (scrollTop - block.top) / block.height))
              : 0;
          this.callbacks.onScrollTopLine(lineObj.number + frac);
        });
      },
      { passive: true },
    );
  }

  private buildState(doc: string): EditorState {
    const callbacks = this.callbacks;
    const markdownWritingKeymap = keymap.of([
      {
        key: 'Mod-s',
        run: () => {
          callbacks.onSave();
          return true;
        },
      },
      { key: 'Mod-b', run: (v) => toggleWrap(v, '**') },
      { key: 'Mod-i', run: (v) => toggleWrap(v, '*') },
      { key: 'Mod-Shift-c', run: (v) => toggleWrap(v, '`') },
      { key: 'Mod-Shift-x', run: (v) => toggleWrap(v, '~~') },
      { key: 'Mod-Shift-k', run: insertLink },
      { key: 'Alt-ArrowUp', run: moveLineUp },
      { key: 'Alt-ArrowDown', run: moveLineDown },
    ]);

    return EditorState.create({
      doc,
      extensions: [
        this.vimCompartment.of(this.options.vimEnabled ? vim() : []),
        this.readOnlyCompartment.of(EditorState.readOnly.of(this.options.readonly)),
        this.lineNumbersCompartment.of(
          this.options.lineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : [],
        ),
        highlightActiveLine(),
        drawSelection(),
        history(),
        bracketMatching(),
        closeBrackets(),
        highlightSelectionMatches(),
        scrollPastEnd(),
        EditorView.lineWrapping,
        markdown({ extensions: [] }),
        pasteURLAsLink,
        syntaxHighlighting(submarineHighlight),
        markdownWritingKeymap,
        keymap.of([
          ...markdownKeymap,
          ...closeBracketsKeymap,
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          // Wait for CJK IME composition to commit before re-rendering preview / auto-saving.
          if (update.docChanged && !this.suppressChange && !update.view.composing) {
            this.callbacks.onChange(update.state.doc.toString());
          }
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head;
            const line = update.state.doc.lineAt(head);
            this.callbacks.onCursor(line.number, head - line.from + 1);
          }
        }),
        EditorView.domEventHandlers({
          compositionend: (_ev, view) => {
            if (!this.suppressChange) {
              this.callbacks.onChange(view.state.doc.toString());
            }
          },
          paste: (ev) => {
            const items = ev.clipboardData?.items;
            if (!items) return false;
            for (const item of Array.from(items)) {
              if (item.kind === 'file' && item.type.startsWith('image/')) {
                const file = item.getAsFile();
                if (file) {
                  ev.preventDefault();
                  this.callbacks.onPasteImage(file);
                  return true;
                }
              }
            }
            return false;
          },
        }),
      ],
    });
  }

  setVimEnabled(enabled: boolean): void {
    this.options.vimEnabled = enabled;
    this.view.dispatch({
      effects: this.vimCompartment.reconfigure(enabled ? vim() : []),
    });
    if (enabled) {
      this.attachVimListener();
      this.callbacks.onVimModeChange('NORMAL');
    }
  }

  setReadonly(readonly: boolean): void {
    this.options.readonly = readonly;
    this.view.dispatch({
      effects: this.readOnlyCompartment.reconfigure(EditorState.readOnly.of(readonly)),
    });
  }

  setLineNumbers(enabled: boolean): void {
    this.options.lineNumbers = enabled;
    this.view.dispatch({
      effects: this.lineNumbersCompartment.reconfigure(
        enabled ? [lineNumbers(), highlightActiveLineGutter()] : [],
      ),
    });
  }

  /** Replace entire state with fresh undo history when switching to a different document. */
  resetDocument(nextDoc: string, readonly: boolean): void {
    this.options.readonly = readonly;
    this.suppressChange = true;
    try {
      this.view.setState(this.buildState(nextDoc));
      if (this.options.vimEnabled) {
        this.attachVimListener();
        this.callbacks.onVimModeChange('NORMAL');
      }
    } finally {
      this.suppressChange = false;
    }
  }

  /** Update text in place for the same document (preserves undo history). */
  setContent(nextDoc: string): void {
    const current = this.view.state.doc.toString();
    if (current === nextDoc) return;
    this.suppressChange = true;
    try {
      this.view.dispatch({
        changes: { from: 0, to: current.length, insert: nextDoc },
      });
    } finally {
      this.suppressChange = false;
    }
  }

  getContent(): string {
    return this.view.state.doc.toString();
  }

  focus(): void {
    this.view.focus();
  }

  scrollToLine(lineNumber: number): void {
    const total = this.view.state.doc.lines;
    const clamped = Math.max(1, Math.min(total, lineNumber));
    const line = this.view.state.doc.line(clamped);
    this.view.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, { y: 'center' }),
    });
  }

  /** Programmatically scroll the editor viewport to a fractional 1-based line without moving cursor. */
  scrollTopToLine(floatLine: number): void {
    const doc = this.view.state.doc;
    const clamped = Math.max(1, Math.min(doc.lines, floatLine));
    const lineNo = Math.floor(clamped);
    const frac = clamped - lineNo;
    const block = this.view.lineBlockAt(doc.line(lineNo).from);
    const targetTop = Math.max(0, block.top + frac * block.height);
    if (Math.abs(this.view.scrollDOM.scrollTop - targetTop) < 1.5) return;
    this.suppressScrollEmit = true;
    this.view.scrollDOM.scrollTop = targetTop;
    window.requestAnimationFrame(() => {
      this.suppressScrollEmit = false;
    });
  }

  insertTextAtCursor(text: string): void {
    const sel = this.view.state.selection.main;
    const nextPos = sel.from + text.length;
    this.view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: text },
      selection: { anchor: nextPos },
      scrollIntoView: true,
    });
    this.view.focus();
  }

  private attachVimListener(): void {
    const cm = getCM(this.view);
    if (!cm || this.attachedCm.has(cm)) return;
    this.attachedCm.add(cm);
    cm.on('vim-mode-change', (ev: { mode: string; subMode?: string }) => {
      let label = (ev.mode || 'normal').toUpperCase();
      if (label === 'VISUAL' && ev.subMode === 'linewise') label = 'V-LINE';
      if (label === 'VISUAL' && ev.subMode === 'blockwise') label = 'V-BLOCK';
      this.callbacks.onVimModeChange(label);
    });
  }
}
