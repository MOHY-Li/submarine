export type ThemeKind = 'light' | 'dark';

import type { HighlighterCore, LanguageInput } from 'shiki/core';

type KatexModule = typeof import('katex');
type MermaidModule = typeof import('mermaid');

let highlighterPromise: Promise<HighlighterCore> | null = null;
let katexPromise: Promise<KatexModule> | null = null;
let mermaidPromise: Promise<MermaidModule> | null = null;
let mermaidQueue: Promise<void> = Promise.resolve();
let mermaidInitializedKind: ThemeKind | null = null;
let mermaidCounter = 0;

const loadedLangs = new Set<string>();
const langLoadPromises = new Map<string, Promise<void>>();
const MAX_CACHE_ENTRIES = 500;
const cache = new Map<string, string>();

function setCache(key: string, value: string): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

const LANG_ALIASES: Record<string, string> = {
  rs: 'rust',
  ts: 'typescript',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  md: 'markdown',
  'c++': 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  dockerfile: 'docker',
  kt: 'kotlin',
  rb: 'ruby',
  cs: 'csharp',
  ps1: 'powershell',
  pwsh: 'powershell',
  jsonc: 'json',
  json5: 'json',
};

const LANG_LOADERS: Record<string, () => LanguageInput> = {
  rust: () => import('@shikijs/langs/rust'),
  typescript: () => import('@shikijs/langs/typescript'),
  javascript: () => import('@shikijs/langs/javascript'),
  tsx: () => import('@shikijs/langs/tsx'),
  jsx: () => import('@shikijs/langs/jsx'),
  python: () => import('@shikijs/langs/python'),
  go: () => import('@shikijs/langs/go'),
  bash: () => import('@shikijs/langs/bash'),
  powershell: () => import('@shikijs/langs/powershell'),
  json: () => import('@shikijs/langs/json'),
  yaml: () => import('@shikijs/langs/yaml'),
  toml: () => import('@shikijs/langs/toml'),
  sql: () => import('@shikijs/langs/sql'),
  html: () => import('@shikijs/langs/html'),
  css: () => import('@shikijs/langs/css'),
  markdown: () => import('@shikijs/langs/markdown'),
  c: () => import('@shikijs/langs/c'),
  cpp: () => import('@shikijs/langs/cpp'),
  java: () => import('@shikijs/langs/java'),
  swift: () => import('@shikijs/langs/swift'),
  kotlin: () => import('@shikijs/langs/kotlin'),
  csharp: () => import('@shikijs/langs/csharp'),
  ruby: () => import('@shikijs/langs/ruby'),
  diff: () => import('@shikijs/langs/diff'),
  docker: () => import('@shikijs/langs/docker'),
  xml: () => import('@shikijs/langs/xml'),
  graphql: () => import('@shikijs/langs/graphql'),
  ini: () => import('@shikijs/langs/ini'),
  lua: () => import('@shikijs/langs/lua'),
};

function loadHighlighter(): Promise<HighlighterCore> {
  if (!highlighterPromise) {
    highlighterPromise = Promise.all([
      import('shiki/core'),
      import('shiki/engine/javascript'),
      import('@shikijs/themes/vitesse-light'),
      import('@shikijs/themes/vitesse-dark'),
    ]).then(([core, engine, lightTheme, darkTheme]) =>
      core.createHighlighterCore({
        themes: [lightTheme.default, darkTheme.default],
        langs: [],
        engine: engine.createJavaScriptRegexEngine(),
      }),
    );
  }
  return highlighterPromise;
}

async function loadKatex(): Promise<KatexModule> {
  if (!katexPromise) {
    katexPromise = Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(
      ([mod]) => mod,
    );
  }
  return katexPromise;
}

function loadMermaid(): Promise<MermaidModule> {
  if (!mermaidPromise) mermaidPromise = import('mermaid');
  return mermaidPromise;
}

export function prewarmHighlighter(): void {
  void loadHighlighter().catch(() => {});
}

export class EnhancementScheduler {
  private observer: IntersectionObserver;
  private themeKind: ThemeKind;
  private onOpenMermaid: (svgHtml: string, caption: string) => void;
  private pendingCode: HTMLElement[] = [];
  private activeCode = 0;

  constructor(
    scrollRoot: HTMLElement,
    themeKind: ThemeKind,
    onOpenMermaid: (svgHtml: string, caption: string) => void,
  ) {
    this.themeKind = themeKind;
    this.onOpenMermaid = onOpenMermaid;
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const el = entry.target as HTMLElement;
            this.observer.unobserve(el);
            void this.enhanceElement(el);
          }
        }
      },
      { root: scrollRoot, rootMargin: '640px 0px' },
    );
  }

  reset(): void {
    this.observer.disconnect();
    this.pendingCode = [];
  }

  observeAll(container: HTMLElement): void {
    const targets = container.querySelectorAll<HTMLElement>(
      '.code-block[data-hash], .mermaid-block[data-hash], .math-block[data-hash], .math-inline[data-hash]',
    );
    for (const el of targets) {
      if (el.dataset.enhanced === 'true' && el.dataset.enhancedTheme === this.themeKind) {
        continue;
      }
      this.observer.observe(el);
    }
  }

  setThemeKind(container: HTMLElement, next: ThemeKind): void {
    if (this.themeKind === next) return;
    this.themeKind = next;
    const themed = container.querySelectorAll<HTMLElement>(
      '.code-block[data-hash], .mermaid-block[data-hash]',
    );
    for (const el of themed) {
      delete el.dataset.enhanced;
      delete el.dataset.enhancedTheme;
      this.observer.observe(el);
    }
  }

  private async enhanceElement(el: HTMLElement): Promise<void> {
    if (!el.isConnected) return;
    const hash = el.dataset.hash;
    if (!hash) return;

    if (el.classList.contains('code-block')) {
      this.enqueueCode(el);
    } else if (el.classList.contains('mermaid-block')) {
      await this.enhanceMermaid(el, hash);
    } else if (el.classList.contains('math-block') || el.classList.contains('math-inline')) {
      await this.enhanceMath(el, hash);
    }
  }

  private enqueueCode(el: HTMLElement): void {
    this.pendingCode.push(el);
    this.drainCodeQueue();
  }

  private drainCodeQueue(): void {
    const MAX_CONCURRENT = 3;
    while (this.activeCode < MAX_CONCURRENT && this.pendingCode.length > 0) {
      const next = this.pendingCode.shift()!;
      if (!next.isConnected) continue;
      const hash = next.dataset.hash;
      if (!hash) continue;
      this.activeCode += 1;
      void this.enhanceCode(next, hash).finally(() => {
        this.activeCode -= 1;
        if (this.pendingCode.length > 0) {
          window.requestAnimationFrame(() => this.drainCodeQueue());
        }
      });
    }
  }

  private async enhanceCode(el: HTMLElement, hash: string): Promise<void> {
    const rawLang = (el.dataset.lang || '').toLowerCase();
    const lang = LANG_ALIASES[rawLang] || rawLang || 'text';
    if (lang === 'text' || lang === 'plain' || lang === 'plaintext') {
      el.dataset.enhanced = 'true';
      el.dataset.enhancedTheme = this.themeKind;
      return;
    }

    const theme = this.themeKind === 'dark' ? 'vitesse-dark' : 'vitesse-light';
    const cacheKey = `code:${theme}:${hash}`;
    const pre = el.querySelector('pre');
    if (!pre) return;

    const cached = cache.get(cacheKey);
    if (cached) {
      pre.outerHTML = cached;
      el.dataset.enhanced = 'true';
      el.dataset.enhancedTheme = this.themeKind;
      return;
    }

    const codeText = pre.textContent ?? '';
    const loader = LANG_LOADERS[lang];
    if (!loader) {
      el.dataset.enhanced = 'true';
      el.dataset.enhancedTheme = this.themeKind;
      return;
    }

    try {
      const highlighter = await loadHighlighter();
      if (!loadedLangs.has(lang)) {
        let loading = langLoadPromises.get(lang);
        if (!loading) {
          loading = highlighter
            .loadLanguage(loader())
            .then(() => {
              loadedLangs.add(lang);
            })
            .finally(() => {
              langLoadPromises.delete(lang);
            });
          langLoadPromises.set(lang, loading);
        }
        await loading;
      }
      const highlighted = highlighter.codeToHtml(codeText, { lang, theme });
      setCache(cacheKey, highlighted);
      if (el.isConnected && el.dataset.hash === hash) {
        const currentPre = el.querySelector('pre');
        if (currentPre) currentPre.outerHTML = highlighted;
        el.dataset.enhanced = 'true';
        el.dataset.enhancedTheme = this.themeKind;
      }
    } catch {
      // Leave clean plaintext code block untouched if highlighting fails.
    }
  }

  private async enhanceMath(el: HTMLElement, hash: string): Promise<void> {
    const src = el.dataset.source ?? el.textContent ?? '';
    const displayMode = el.dataset.mathStyle === 'display';
    const cacheKey = `math:${displayMode ? 'd' : 'i'}:${hash}`;

    const cached = cache.get(cacheKey);
    if (cached) {
      el.innerHTML = cached;
      el.dataset.enhanced = 'true';
      el.dataset.enhancedTheme = this.themeKind;
      return;
    }

    try {
      const katex = await loadKatex();
      const html = katex.default.renderToString(src, {
        displayMode,
        throwOnError: false,
        strict: false,
      });
      setCache(cacheKey, html);
      if (el.isConnected && el.dataset.hash === hash) {
        el.innerHTML = html;
        el.dataset.enhanced = 'true';
        el.dataset.enhancedTheme = this.themeKind;
      }
    } catch {
      // Keep raw source visible on error.
    }
  }

  private async enhanceMermaid(el: HTMLElement, hash: string): Promise<void> {
    const src = el.dataset.source ?? '';
    const kind = this.themeKind;
    const cacheKey = `mermaid:${kind}:${hash}`;

    const mountSvg = (svg: string) => {
      el.innerHTML = svg;
      const svgEl = el.querySelector('svg');
      if (svgEl) {
        svgEl.style.maxWidth = '100%';
        svgEl.style.height = 'auto';
        svgEl.addEventListener('click', () => this.onOpenMermaid(svgEl.outerHTML, 'Mermaid 图表'));
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mermaid-expand';
      btn.textContent = '放大';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onOpenMermaid(svgEl ? svgEl.outerHTML : svg, 'Mermaid 图表');
      });
      el.appendChild(btn);
      el.dataset.enhanced = 'true';
      el.dataset.enhancedTheme = kind;
    };

    const cached = cache.get(cacheKey);
    if (cached) {
      mountSvg(cached);
      return;
    }

    // Serialize Mermaid initialize/render calls so concurrent diagrams never race on global config.
    const task = mermaidQueue.then(async () => {
      if (!el.isConnected || el.dataset.hash !== hash) return;
      try {
        const mermaidMod = await loadMermaid();
        const mermaid = mermaidMod.default;
        if (mermaidInitializedKind !== kind) {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: 'antiscript',
            theme: 'base',
            flowchart: { useMaxWidth: true, htmlLabels: true, curve: 'basis' },
            sequence: { useMaxWidth: true },
            themeVariables:
              kind === 'dark'
                ? {
                    background: 'transparent',
                    primaryColor: '#1b2633',
                    primaryTextColor: '#dce3ea',
                    primaryBorderColor: '#486077',
                    lineColor: '#7691ac',
                    secondaryColor: '#16202b',
                    tertiaryColor: '#1f2b38',
                    actorBkg: '#1b2633',
                    actorBorder: '#486077',
                    actorTextColor: '#dce3ea',
                    signalColor: '#7691ac',
                    signalTextColor: '#dce3ea',
                    fontFamily: 'Inter, -apple-system, PingFang SC, sans-serif',
                  }
                : {
                    background: 'transparent',
                    primaryColor: '#f5f1e8',
                    primaryTextColor: '#24211e',
                    primaryBorderColor: '#a68d77',
                    lineColor: '#7a7066',
                    secondaryColor: '#efe9dc',
                    tertiaryColor: '#faf8f4',
                    actorBkg: '#f5f1e8',
                    actorBorder: '#a68d77',
                    actorTextColor: '#24211e',
                    signalColor: '#7a7066',
                    signalTextColor: '#24211e',
                    fontFamily: 'Inter, -apple-system, PingFang SC, sans-serif',
                  },
          });
          mermaidInitializedKind = kind;
        }
        const id = `sub-mmd-${++mermaidCounter}`;
        try {
          const { svg } = await mermaid.render(id, src);
          setCache(cacheKey, svg);
          if (el.isConnected && el.dataset.hash === hash) {
            mountSvg(svg);
          }
        } catch (err) {
          // Mermaid v11 can leave an orphan error container in document.body on parse failure.
          document.getElementById(`d${id}`)?.remove();
          document.getElementById(id)?.remove();
          throw err;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        el.innerHTML = `<div class="mermaid-placeholder">Mermaid 渲染失败: ${escapeHtml(msg)}</div>`;
      }
    });
    mermaidQueue = task.catch(() => {});
    await task;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] ?? c);
}
