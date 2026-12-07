import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';

export interface MetaEntry {
  key: string;
  value: string;
}

export interface TocItem {
  id: string;
  level: number;
  text: string;
  line: number;
}

export type DocIndexKind = 'image' | 'mermaid' | 'table' | 'code' | 'task';

export interface DocIndexItem {
  kind: DocIndexKind;
  label: string;
  detail: string;
  line: number;
  checked?: boolean;
}

export interface DocStats {
  words: number;
  chars: number;
  lines: number;
  readingMinutes: number;
}

export interface RenderedDoc {
  html: string;
  toc: TocItem[];
  index: DocIndexItem[];
  meta: MetaEntry[];
  stats: DocStats;
  contentHash: string;
}

export interface AppConfig {
  initialMode: string;
  initialTheme: string | null;
  initialGlass: boolean | null;
  version: string;
  platform: string;
}

export interface DocPayload {
  path: string;
  name: string;
  baseDir: string;
  raw: string;
  mtime: number;
  readonly: boolean;
  exists: boolean;
  rendered: RenderedDoc;
  config: AppConfig;
}

export interface DocUpdateEvent {
  path: string;
  raw: string;
  mtime: number;
  rendered: RenderedDoc;
}

export interface DocListEntry {
  path: string;
  relPath: string;
  name: string;
}

export interface PathInfo {
  path: string;
  name: string;
  isDir: boolean;
  exists: boolean;
}

export interface SearchHit {
  path: string;
  fileName: string;
  relPath: string;
  line: number;
  before: string;
  matched: string;
  after: string;
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  notes: string;
  assetUrl: string | null;
  assetName: string | null;
  checksumUrl: string | null;
  publishedAt: string;
  canSelfUpdate: boolean;
}

export interface SaveResponse {
  path: string;
  mtime: number;
  rendered: RenderedDoc;
}

export interface HostBridge {
  readDoc(path?: string): Promise<DocPayload>;
  renderPreview(raw: string): Promise<RenderedDoc>;
  saveDoc(path: string, content: string): Promise<SaveResponse>;
  listDocs(dir?: string): Promise<DocListEntry[]>;
  searchDocs(query: string, dirs: string[], files: string[]): Promise<SearchHit[]>;
  pickDocFile(): Promise<string | null>;
  pickDocFolder(): Promise<string | null>;
  createDocFile(): Promise<string | null>;
  savePastedImage(bytes: Uint8Array, ext: string): Promise<string>;
  importImageFile(sourcePath: string): Promise<string>;
  revealInFolder(path: string): Promise<void>;
  inspectPath(path: string): Promise<PathInfo>;
  listSystemFonts(): Promise<string[]>;
  checkUpdate(): Promise<UpdateInfo>;
  installUpdate(assetUrl: string, assetName: string, checksumUrl?: string | null): Promise<string>;
  openExternalUrl(url: string): Promise<void>;
  setWindowGlass(
    enabled: boolean,
    themeChoice: string,
    resolvedTheme: string,
    clearStyle?: boolean,
  ): Promise<boolean>;
  showWindow(): Promise<void>;
  setWindowTitle(title: string): Promise<void>;
  onDocChange(cb: (ev: DocUpdateEvent) => void): () => void;
  onExternalOpen(cb: (path: string) => void): () => void;
  onMenuOpenFile(cb: () => void): () => void;
  onMenuOpenFolder(cb: () => void): () => void;
  onMenuOpenSettings(cb: () => void): () => void;
  onMenuCheckUpdate(cb: () => void): () => void;
  onDragDrop(cb: {
    onEnter: () => void;
    onLeave: () => void;
    onDrop: (paths: string[]) => void;
  }): () => void;
}

export class TauriBridge implements HostBridge {
  async readDoc(path?: string): Promise<DocPayload> {
    return invoke<DocPayload>('read_doc', { path: path ?? null });
  }

  async renderPreview(raw: string): Promise<RenderedDoc> {
    return invoke<RenderedDoc>('render_preview', { raw });
  }

  async saveDoc(path: string, content: string): Promise<SaveResponse> {
    return invoke<SaveResponse>('save_doc', { path, content });
  }

  async listDocs(dir?: string): Promise<DocListEntry[]> {
    return invoke<DocListEntry[]>('list_docs', { dir: dir ?? null });
  }

  async searchDocs(query: string, dirs: string[], files: string[]): Promise<SearchHit[]> {
    return invoke<SearchHit[]>('search_docs', { query, dirs, files });
  }

  async pickDocFile(): Promise<string | null> {
    return invoke<string | null>('pick_doc_file');
  }

  async pickDocFolder(): Promise<string | null> {
    return invoke<string | null>('pick_doc_folder');
  }

  async createDocFile(): Promise<string | null> {
    return invoke<string | null>('create_doc_file');
  }

  async savePastedImage(bytes: Uint8Array, ext: string): Promise<string> {
    return invoke<string>('save_pasted_image', { bytes: Array.from(bytes), ext });
  }

  async importImageFile(sourcePath: string): Promise<string> {
    return invoke<string>('import_image_file', { sourcePath });
  }

  async revealInFolder(path: string): Promise<void> {
    return invoke<void>('reveal_in_folder', { path });
  }

  async inspectPath(path: string): Promise<PathInfo> {
    return invoke<PathInfo>('inspect_path', { path });
  }

  async listSystemFonts(): Promise<string[]> {
    return invoke<string[]>('list_system_fonts');
  }

  async checkUpdate(): Promise<UpdateInfo> {
    return invoke<UpdateInfo>('check_update');
  }

  async installUpdate(
    assetUrl: string,
    assetName: string,
    checksumUrl?: string | null,
  ): Promise<string> {
    return invoke<string>('install_update', {
      assetUrl,
      assetName,
      checksumUrl: checksumUrl ?? null,
    });
  }

  async openExternalUrl(url: string): Promise<void> {
    return invoke<void>('open_external_url', { url });
  }

  async setWindowGlass(
    enabled: boolean,
    themeChoice: string,
    resolvedTheme: string,
    clearStyle = false,
  ): Promise<boolean> {
    try {
      return await invoke<boolean>('set_window_glass', {
        enabled,
        themeChoice,
        resolvedTheme,
        clearStyle,
      });
    } catch {
      return false;
    }
  }

  async showWindow(): Promise<void> {
    try {
      await getCurrentWindow().show();
      await getCurrentWindow().setFocus();
    } catch {
      // Ignore outside Tauri runtime.
    }
  }

  async setWindowTitle(title: string): Promise<void> {
    try {
      await getCurrentWindow().setTitle(title);
    } catch {
      // Ignore outside Tauri runtime.
    }
  }

  onDocChange(cb: (ev: DocUpdateEvent) => void): () => void {
    let unlisten: (() => void) | null = null;
    void listen<DocUpdateEvent>('doc_updated', (ev) => cb(ev.payload)).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }

  onExternalOpen(cb: (path: string) => void): () => void {
    let unlisten: (() => void) | null = null;
    void listen<string>('open_doc', (ev) => cb(ev.payload)).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }

  onMenuOpenFile(cb: () => void): () => void {
    let unlisten: (() => void) | null = null;
    void listen('menu_open_file', () => cb()).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }

  onMenuOpenFolder(cb: () => void): () => void {
    let unlisten: (() => void) | null = null;
    void listen('menu_open_folder', () => cb()).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }

  onMenuOpenSettings(cb: () => void): () => void {
    let unlisten: (() => void) | null = null;
    void listen('menu_open_settings', () => cb()).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }

  onMenuCheckUpdate(cb: () => void): () => void {
    let unlisten: (() => void) | null = null;
    void listen('menu_check_update', () => cb()).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }

  onDragDrop(cb: {
    onEnter: () => void;
    onLeave: () => void;
    onDrop: (paths: string[]) => void;
  }): () => void {
    let unlisten: (() => void) | null = null;
    try {
      void getCurrentWindow()
        .onDragDropEvent((event) => {
          if (event.payload.type === 'enter' || event.payload.type === 'over') {
            cb.onEnter();
          } else if (event.payload.type === 'leave') {
            cb.onLeave();
          } else if (event.payload.type === 'drop') {
            cb.onLeave();
            cb.onDrop(event.payload.paths);
          }
        })
        .then((fn) => {
          unlisten = fn;
        });
    } catch {
      // Ignore outside Tauri runtime.
    }
    return () => unlisten?.();
  }
}
