import type { DocIndexItem, DocListEntry, TocItem } from './bridge';
import type { LibraryItem } from './store';

export interface LibraryFolderGroup {
  item: LibraryItem;
  docs: DocListEntry[];
}

export interface LibraryRenderData {
  folders: LibraryFolderGroup[];
  files: LibraryItem[];
  currentDirDocs: DocListEntry[];
  currentDirName: string;
}

export interface LibraryHandlers {
  onOpen: (path: string) => void;
  onToggleFolder: (path: string) => void;
  onRemoveItem: (path: string) => void;
}

export interface PaletteAction {
  group: string;
  label: string;
  sub?: string;
  keywords?: string;
  run: () => void;
}

/* ---------- 浮动目录 TOC ---------- */

export function renderToc(
  listEl: HTMLElement,
  toc: TocItem[],
  onJump: (id: string, line: number) => void,
): void {
  listEl.innerHTML = '';
  if (toc.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'toc-empty';
    empty.textContent = '当前文档没有标题';
    listEl.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const item of toc) {
    const a = document.createElement('a');
    a.className = 'toc-item';
    a.href = `#${item.id}`;
    a.dataset.id = item.id;
    a.dataset.level = String(item.level);
    a.textContent = item.text;
    a.addEventListener('click', (e) => {
      e.preventDefault();
      onJump(item.id, item.line);
    });
    frag.appendChild(a);
  }
  listEl.appendChild(frag);
}

const activeTocByList = new WeakMap<HTMLElement, HTMLElement>();

export function highlightActiveToc(
  scrollEl: HTMLElement,
  headings: HTMLElement[],
  tocListEl: HTMLElement,
): void {
  if (headings.length === 0) return;

  const threshold = scrollEl.scrollTop + 96;
  let lo = 0;
  let hi = headings.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (headings[mid].offsetTop <= threshold) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const activeId = headings[best].id;
  const prev = activeTocByList.get(tocListEl);
  if (prev && prev.isConnected && prev.dataset.id === activeId) {
    return;
  }
  prev?.classList.remove('is-active');
  const next = tocListEl.querySelector<HTMLElement>(`.toc-item[data-id="${CSS.escape(activeId)}"]`);
  if (next) {
    next.classList.add('is-active');
    activeTocByList.set(tocListEl, next);
  }
}

const INDEX_KIND_ICON: Record<DocIndexItem['kind'], string> = {
  mermaid:
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.5" width="4.5" height="3.5" rx="1"/><rect x="9.5" y="10" width="4.5" height="3.5" rx="1"/><path d="M6.5 4.2h2.2a1.3 1.3 0 0 1 1.3 1.3v4.5"/></svg>',
  image:
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><rect x="2.2" y="3" width="11.6" height="10" rx="1.6"/><circle cx="5.8" cy="6.4" r="1"/><path d="m2.5 11 3.3-3 2.5 2.2 2-1.8 3.2 2.8"/></svg>',
  table:
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><rect x="2.2" y="3" width="11.6" height="10" rx="1.5"/><path d="M2.2 6.5h11.6M2.2 9.8h11.6M6.5 6.5V13"/></svg>',
  code:
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 4.5 2.2 8l3.3 3.5M10.5 4.5 13.8 8l-3.3 3.5M9 3.5 7 12.5"/></svg>',
  task:
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="5.3"/></svg>',
};

const TASK_CHECKED_ICON =
  '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="5.3"/><path d="m5.7 8.1 1.6 1.6 3.1-3.3"/></svg>';

const activeIdxByList = new WeakMap<HTMLElement, HTMLElement>();

export function setActiveIndexEl(listEl: HTMLElement, next: HTMLElement | null): void {
  const prev = activeIdxByList.get(listEl);
  if (prev === next && (!next || next.classList.contains('is-active'))) return;
  prev?.classList.remove('is-active');
  if (next) {
    next.classList.add('is-active');
    activeIdxByList.set(listEl, next);
  } else {
    activeIdxByList.delete(listEl);
  }
}

export function highlightActiveIndex(
  scrollEl: HTMLElement,
  listEl: HTMLElement,
  anchors: { block: HTMLElement; itemEl: HTMLElement }[],
): void {
  if (anchors.length === 0) return;
  const threshold = scrollEl.scrollTop + Math.min(260, scrollEl.clientHeight * 0.36);
  let lo = 0;
  let hi = anchors.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (anchors[mid].block.offsetTop <= threshold) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  setActiveIndexEl(listEl, anchors[best].itemEl);
}

export function renderDocIndex(
  listEl: HTMLElement,
  items: DocIndexItem[],
  onJumpLine: (line: number, itemEl: HTMLElement) => void,
): { line: number; itemEl: HTMLElement }[] {
  listEl.innerHTML = '';
  activeIdxByList.delete(listEl);
  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'toc-empty';
    empty.textContent = '本文暂无图表、表格、代码或待办';
    listEl.appendChild(empty);
    return [];
  }

  const tasks = items.filter((x) => x.kind === 'task');
  const visuals = items.filter((x) => x.kind === 'mermaid' || x.kind === 'image');
  const tables = items.filter((x) => x.kind === 'table');
  const codes = items.filter((x) => x.kind === 'code');

  const doneCount = tasks.filter((t) => t.checked).length;
  const groups: { title: string; badge: string; list: DocIndexItem[] }[] = [
    { title: '待办', badge: `${doneCount}/${tasks.length}`, list: tasks },
    { title: '图表', badge: String(visuals.length), list: visuals },
    { title: '表格', badge: String(tables.length), list: tables },
    { title: '代码', badge: String(codes.length), list: codes },
  ];

  const renderedRefs: { line: number; itemEl: HTMLElement }[] = [];
  const frag = document.createDocumentFragment();
  for (const grp of groups) {
    if (grp.list.length === 0) continue;

    const head = document.createElement('div');
    head.className = 'idx-group-head';
    const title = document.createElement('span');
    title.textContent = grp.title;
    const badge = document.createElement('span');
    badge.className = 'idx-group-badge';
    badge.textContent = grp.badge;
    head.append(title, badge);
    frag.appendChild(head);

    for (const item of grp.list) {
      const a = document.createElement('a');
      a.className = `idx-item${item.kind === 'task' && item.checked ? ' is-checked' : ''}`;
      a.href = '#';
      a.dataset.line = String(item.line);
      a.title = `${item.label} (${item.detail})`;

      const icon = document.createElement('span');
      icon.className = `idx-icon idx-icon-${item.kind}`;
      icon.innerHTML =
        item.kind === 'task' && item.checked ? TASK_CHECKED_ICON : INDEX_KIND_ICON[item.kind];

      const body = document.createElement('span');
      body.className = 'idx-body';

      const label = document.createElement('span');
      label.className = 'idx-label';
      label.textContent = item.label;
      body.appendChild(label);

      const detail = document.createElement('span');
      detail.className = 'idx-detail';
      detail.textContent = item.detail;
      body.appendChild(detail);

      a.append(icon, body);
      a.addEventListener('click', (e) => {
        e.preventDefault();
        setActiveIndexEl(listEl, a);
        onJumpLine(item.line, a);
      });
      renderedRefs.push({ line: item.line, itemEl: a });
      frag.appendChild(a);
    }
  }
  listEl.appendChild(frag);
  return renderedRefs;
}

function parentDirLabel(filePath: string): string {
  const parts = filePath.split(/[\\/]/).filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2] : '';
}

function createFileRow(opts: {
  name: string;
  sub?: string;
  title: string;
  active: boolean;
  onOpen: () => void;
  onRemove?: () => void;
}): HTMLAnchorElement {
  const a = document.createElement('a');
  a.className = `file-item${opts.active ? ' is-active' : ''}`;
  a.href = '#';
  a.title = opts.title;

  const body = document.createElement('span');
  body.className = 'file-item-body';

  const name = document.createElement('span');
  name.className = 'file-item-name';
  name.textContent = opts.name;
  body.appendChild(name);

  if (opts.sub) {
    const dir = document.createElement('span');
    dir.className = 'file-item-dir';
    dir.textContent = opts.sub;
    body.appendChild(dir);
  }
  a.appendChild(body);

  if (opts.onRemove) {
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'lib-remove-btn';
    rm.title = '从列表移除（不删除本地文件）';
    rm.setAttribute('aria-label', `从列表移除 ${opts.name}`);
    rm.textContent = '✕';
    rm.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      opts.onRemove?.();
    });
    a.appendChild(rm);
  }

  a.addEventListener('click', (e) => {
    e.preventDefault();
    opts.onOpen();
  });
  return a;
}

export function renderLibraryList(
  listEl: HTMLElement,
  data: LibraryRenderData,
  currentPath: string,
  handlers: LibraryHandlers,
): void {
  const prevFoldersScroll =
    listEl.querySelector<HTMLElement>('.lib-folders-section')?.scrollTop ?? null;
  const prevFilesScroll =
    listEl.querySelector<HTMLElement>('.lib-files-section')?.scrollTop ?? null;

  listEl.innerHTML = '';
  listEl.classList.remove('has-both-sections');

  const hasFolders = data.folders.length > 0;
  const hasDirectFiles = data.files.length > 0;
  const hasLibrary = hasFolders || hasDirectFiles;
  // Only auto-list current document's directory when the user's library is empty.
  const showCurrentDir = !hasLibrary && data.currentDirDocs.length > 0;

  if (!hasLibrary && !showCurrentDir) {
    const empty = document.createElement('div');
    empty.className = 'toc-empty';
    empty.textContent = '点击 + 添加文件或文件夹';
    listEl.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  let foldersSection: HTMLDivElement | null = null;
  let filesSection: HTMLDivElement | null = null;

  // 1. Folders sit in an independent upper scroll zone so expanding a large folder
  //    scrolls within its own region and NEVER pushes direct opened files out of view.
  if (hasFolders) {
    foldersSection = document.createElement('div');
    foldersSection.className = 'lib-folders-section';
    for (const group of data.folders) {
      const wrap = document.createElement('div');
      wrap.className = `lib-group${group.item.collapsed ? ' is-collapsed' : ''}`;
      wrap.dataset.folderPath = group.item.path;

      const header = document.createElement('div');
      header.className = 'lib-folder-header';
      header.title = group.item.path;
      header.setAttribute('role', 'button');
      header.setAttribute('aria-expanded', String(!group.item.collapsed));

      header.innerHTML =
        '<svg class="lib-chevron" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5 6 7.5l3-3"/></svg>' +
        '<svg class="lib-folder-icon" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4.2A1.2 1.2 0 0 1 3.2 3h3l1.3 1.4h5.3A1.2 1.2 0 0 1 14 5.6v6.2A1.2 1.2 0 0 1 12.8 13H3.2A1.2 1.2 0 0 1 2 11.8z"/></svg>';

      const title = document.createElement('span');
      title.className = 'lib-folder-name';
      title.textContent = group.item.name;
      header.appendChild(title);

      const count = document.createElement('span');
      count.className = 'lib-folder-count';
      count.textContent = String(group.docs.length);
      header.appendChild(count);

      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'lib-remove-btn';
      rm.title = '移除文件夹（不删除本地文件）';
      rm.setAttribute('aria-label', `移除文件夹 ${group.item.name}`);
      rm.textContent = '✕';
      rm.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        handlers.onRemoveItem(group.item.path);
      });
      header.appendChild(rm);

      header.addEventListener('click', () => {
        handlers.onToggleFolder(group.item.path);
      });
      wrap.appendChild(header);

      const children = document.createElement('div');
      children.className = 'lib-folder-children';
      if (group.docs.length === 0) {
        const none = document.createElement('div');
        none.className = 'lib-folder-empty';
        none.textContent = '暂无 Markdown 文件';
        children.appendChild(none);
      } else {
        for (const doc of group.docs) {
          const slash = doc.relPath.lastIndexOf('/');
          children.appendChild(
            createFileRow({
              name: doc.name,
              sub: slash > 0 ? doc.relPath.slice(0, slash) : undefined,
              title: doc.relPath,
              active: doc.path === currentPath,
              onOpen: () => handlers.onOpen(doc.path),
            }),
          );
        }
      }
      wrap.appendChild(children);
      foldersSection.appendChild(wrap);
    }
    frag.appendChild(foldersSection);
  }

  // 2. Direct opened files (or fallback current dir) stay anchored at the bottom right above
  //    the「文件」header so they remain completely visible and unsquished at all times.
  if (hasDirectFiles || showCurrentDir) {
    filesSection = document.createElement('div');
    filesSection.className = 'lib-files-section';

    if (showCurrentDir) {
      for (const doc of data.currentDirDocs) {
        const slash = doc.relPath.lastIndexOf('/');
        filesSection.appendChild(
          createFileRow({
            name: doc.name,
            sub: slash > 0 ? doc.relPath.slice(0, slash) : undefined,
            title: doc.relPath,
            active: doc.path === currentPath,
            onOpen: () => handlers.onOpen(doc.path),
          }),
        );
      }
    } else if (hasDirectFiles) {
      if (hasFolders) {
        const label = document.createElement('div');
        label.className = 'lib-section-label';
        label.textContent = '已添加文件';
        filesSection.appendChild(label);
      }
      for (const file of data.files) {
        filesSection.appendChild(
          createFileRow({
            name: file.name,
            sub: parentDirLabel(file.path) || undefined,
            title: file.path,
            active: file.path === currentPath,
            onOpen: () => handlers.onOpen(file.path),
            onRemove: () => handlers.onRemoveItem(file.path),
          }),
        );
      }
    }
    frag.appendChild(filesSection);
  }

  if (hasFolders && hasDirectFiles) {
    listEl.classList.add('has-both-sections');
  }
  listEl.appendChild(frag);

  if (foldersSection && prevFoldersScroll !== null) {
    foldersSection.scrollTop = prevFoldersScroll;
  }
  if (filesSection && prevFilesScroll !== null) {
    filesSection.scrollTop = prevFilesScroll;
  }
}

/* ---------- 页内搜索高亮 ---------- */

export class PageFinder {
  private hits: HTMLElement[] = [];
  private index = -1;
  private article: HTMLElement;
  private countEl: HTMLElement;

  constructor(article: HTMLElement, countEl: HTMLElement) {
    this.article = article;
    this.countEl = countEl;
  }

  clear(): void {
    const marks = this.article.querySelectorAll('mark.sub-find-hit');
    for (const mark of marks) {
      const parent = mark.parentNode;
      if (!parent) continue;
      parent.replaceChild(document.createTextNode(mark.textContent ?? ''), mark);
      parent.normalize();
    }
    this.hits = [];
    this.index = -1;
    this.countEl.textContent = '0/0';
  }

  search(query: string): void {
    this.clear();
    const q = query.trim();
    if (!q) return;

    const lower = q.toLowerCase();
    const walker = document.createTreeWalker(this.article, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest('script, style, .mermaid-block, .katex-mathml, .code-header')) {
          return NodeFilter.FILTER_REJECT;
        }
        return node.nodeValue && node.nodeValue.toLowerCase().includes(lower)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP;
      },
    });

    const nodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      nodes.push(current as Text);
      current = walker.nextNode();
    }

    const maxHits = 400;
    for (const textNode of nodes) {
      if (this.hits.length >= maxHits) break;
      const val = textNode.nodeValue ?? '';
      const valLower = val.toLowerCase();
      let pos = 0;
      let matchIdx = valLower.indexOf(lower, pos);
      if (matchIdx === -1) continue;

      const frag = document.createDocumentFragment();
      while (matchIdx !== -1 && this.hits.length < maxHits) {
        if (matchIdx > pos) {
          frag.appendChild(document.createTextNode(val.slice(pos, matchIdx)));
        }
        const mark = document.createElement('mark');
        mark.className = 'sub-find-hit';
        mark.textContent = val.slice(matchIdx, matchIdx + q.length);
        frag.appendChild(mark);
        this.hits.push(mark);
        pos = matchIdx + q.length;
        matchIdx = valLower.indexOf(lower, pos);
      }
      if (pos < val.length) {
        frag.appendChild(document.createTextNode(val.slice(pos)));
      }
      textNode.parentNode?.replaceChild(frag, textNode);
    }

    if (this.hits.length > 0) {
      this.focusHit(0);
    } else {
      this.countEl.textContent = '0/0';
    }
  }

  step(delta: 1 | -1): void {
    if (this.hits.length === 0) return;
    const next = (this.index + delta + this.hits.length) % this.hits.length;
    this.focusHit(next);
  }

  private focusHit(idx: number): void {
    if (this.index >= 0 && this.hits[this.index]) {
      this.hits[this.index].classList.remove('is-current');
    }
    this.index = idx;
    const target = this.hits[idx];
    target.classList.add('is-current');
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    this.countEl.textContent = `${idx + 1}/${this.hits.length}`;
  }
}

/* ---------- 命令面板 (原生 <dialog>) ---------- */

export class CommandPalette {
  private dialog: HTMLDialogElement;
  private input: HTMLInputElement;
  private listEl: HTMLElement;
  private allItems: PaletteAction[] = [];
  private filtered: PaletteAction[] = [];
  private selected = 0;
  private onJumpLine: ((line: number) => void) | null = null;

  constructor(dialog: HTMLDialogElement, input: HTMLInputElement, listEl: HTMLElement) {
    this.dialog = dialog;
    this.input = input;
    this.listEl = listEl;

    this.input.addEventListener('input', () => {
      this.selected = 0;
      this.render();
    });

    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) {
        e.preventDefault();
        this.move(1);
      } else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) {
        e.preventDefault();
        this.move(-1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.executeSelected();
      }
    });

    this.dialog.addEventListener('click', (e) => {
      if (e.target === this.dialog) this.close();
    });
  }

  open(actions: PaletteAction[], toc: TocItem[], docs: DocListEntry[], handlers: {
    jumpHeading: (id: string) => void;
    openDoc: (path: string) => void;
    jumpLine?: (line: number) => void;
  }): void {
    this.onJumpLine = handlers.jumpLine ?? null;
    this.allItems = [
      ...actions,
      ...toc.map((h) => ({
        group: '本页标题',
        label: h.text,
        sub: `H${h.level} · L${h.line}`,
        keywords: `heading toc ${h.text}`,
        run: () => handlers.jumpHeading(h.id),
      })),
      ...docs.map((d) => ({
        group: '文档',
        label: d.name,
        sub: d.relPath,
        keywords: `file open ${d.relPath}`,
        run: () => handlers.openDoc(d.path),
      })),
    ];
    this.input.value = '';
    this.selected = 0;
    this.render();
    if (!this.dialog.open) this.dialog.showModal();
    this.input.focus();
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
  }

  isOpen(): boolean {
    return this.dialog.open;
  }

  private move(delta: number): void {
    if (this.filtered.length === 0) return;
    this.selected = (this.selected + delta + this.filtered.length) % this.filtered.length;
    this.render();
    const active = this.listEl.querySelector<HTMLElement>('.palette-item.is-selected');
    active?.scrollIntoView({ block: 'nearest' });
  }

  private executeSelected(): void {
    const item = this.filtered[this.selected];
    if (!item) return;
    this.close();
    item.run();
  }

  private render(): void {
    const q = this.input.value.trim().toLowerCase();
    const lineMatch = /^:(\d+)$/.exec(q);
    if (lineMatch && this.onJumpLine) {
      const targetLine = Math.max(1, Number(lineMatch[1]));
      const jump = this.onJumpLine;
      this.filtered = [
        {
          group: '精准上浮打击',
          label: `锁定第 ${targetLine} 行并进入潜望分屏编辑`,
          sub: `Line ${targetLine}`,
          run: () => jump(targetLine),
        },
      ];
    } else {
      this.filtered = q
        ? this.allItems.filter((item) => {
            const hay = `${item.label} ${item.sub ?? ''} ${item.keywords ?? ''}`.toLowerCase();
            return q.split(/\s+/).every((part) => hay.includes(part));
          })
        : this.allItems;
    }

    if (this.selected >= this.filtered.length) {
      this.selected = Math.max(0, this.filtered.length - 1);
    }

    this.listEl.innerHTML = '';
    if (this.filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'toc-empty';
      empty.textContent = '没有匹配项';
      this.listEl.appendChild(empty);
      return;
    }

    let lastGroup = '';
    const frag = document.createDocumentFragment();
    this.filtered.slice(0, 60).forEach((item, idx) => {
      if (item.group !== lastGroup) {
        lastGroup = item.group;
        const g = document.createElement('div');
        g.className = 'palette-group';
        g.textContent = item.group;
        frag.appendChild(g);
      }
      const row = document.createElement('div');
      row.className = `palette-item${idx === this.selected ? ' is-selected' : ''}`;
      row.setAttribute('role', 'option');
      const label = document.createElement('span');
      label.textContent = item.label;
      row.appendChild(label);
      if (item.sub) {
        const sub = document.createElement('span');
        sub.className = 'palette-item-sub';
        sub.textContent = item.sub;
        row.appendChild(sub);
      }
      row.addEventListener('mouseenter', () => {
        this.selected = idx;
        this.listEl.querySelectorAll('.palette-item').forEach((el, i) => {
          el.classList.toggle('is-selected', i === idx);
        });
      });
      row.addEventListener('click', () => {
        this.selected = idx;
        this.executeSelected();
      });
      frag.appendChild(row);
    });
    this.listEl.appendChild(frag);
  }
}

/* ---------- 媒体 & Mermaid 可缩放拖拽灯箱 ---------- */

export class Lightbox {
  private dialog: HTMLDialogElement;
  private stage: HTMLElement;
  private captionEl: HTMLElement;
  private resetBtn: HTMLButtonElement;
  private scale = 1;
  private tx = 0;
  private ty = 0;
  private panning = false;
  private startX = 0;
  private startY = 0;

  constructor(
    dialog: HTMLDialogElement,
    stage: HTMLElement,
    captionEl: HTMLElement,
    zoomIn: HTMLButtonElement,
    zoomOut: HTMLButtonElement,
    resetBtn: HTMLButtonElement,
    closeBtn: HTMLButtonElement,
  ) {
    this.dialog = dialog;
    this.stage = stage;
    this.captionEl = captionEl;
    this.resetBtn = resetBtn;

    zoomIn.addEventListener('click', () => this.zoomBy(1.22));
    zoomOut.addEventListener('click', () => this.zoomBy(0.82));
    resetBtn.addEventListener('click', () => this.reset());
    closeBtn.addEventListener('click', () => this.close());

    this.stage.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoomBy(e.deltaY < 0 ? 1.12 : 0.9);
      },
      { passive: false },
    );

    this.stage.addEventListener('pointerdown', (e) => {
      if (e.target === this.stage) {
        this.close();
        return;
      }
      this.panning = true;
      this.startX = e.clientX - this.tx;
      this.startY = e.clientY - this.ty;
      this.stage.classList.add('is-panning');
      this.stage.setPointerCapture(e.pointerId);
    });

    this.stage.addEventListener('pointermove', (e) => {
      if (!this.panning) return;
      this.tx = e.clientX - this.startX;
      this.ty = e.clientY - this.startY;
      this.applyTransform();
    });

    const endPan = () => {
      this.panning = false;
      this.stage.classList.remove('is-panning');
    };
    this.stage.addEventListener('pointerup', endPan);
    this.stage.addEventListener('pointercancel', endPan);
  }

  openImage(src: string, caption: string): void {
    const img = document.createElement('img');
    img.src = src;
    img.alt = caption;
    img.draggable = false;
    this.openNode(img, caption || '图片预览');
  }

  openSvg(svgHtml: string, caption: string): void {
    const wrap = document.createElement('div');
    wrap.innerHTML = svgHtml;
    const node = wrap.firstElementChild as HTMLElement | null;
    if (node) this.openNode(node, caption);
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
  }

  private openNode(node: HTMLElement, caption: string): void {
    this.stage.innerHTML = '';
    this.stage.appendChild(node);
    this.captionEl.textContent = caption;
    this.reset();
    if (!this.dialog.open) this.dialog.showModal();
  }

  private zoomBy(factor: number): void {
    this.scale = Math.max(0.35, Math.min(5, this.scale * factor));
    this.applyTransform();
  }

  private reset(): void {
    this.scale = 1;
    this.tx = 0;
    this.ty = 0;
    this.applyTransform();
  }

  private applyTransform(): void {
    const child = this.stage.firstElementChild as HTMLElement | null;
    if (child) {
      child.style.transform = `translate(${this.tx}px, ${this.ty}px) scale(${this.scale})`;
    }
    this.resetBtn.textContent = `${Math.round(this.scale * 100)}%`;
  }
}
