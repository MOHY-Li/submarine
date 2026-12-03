import morphdom from 'morphdom';

/**
 * Replaces the full article DOM in a single shot when loading a different document.
 * Avoids wasteful morphdom diffing between two unrelated documents.
 */
export function replaceArticle(container: HTMLElement, nextHtml: string): void {
  container.innerHTML = nextHtml;
}

/**
 * Patches article DOM incrementally so scroll position, selection, open <details>,
 * and already-enhanced Shiki / KaTeX / Mermaid nodes with unchanged content hashes survive untouched.
 */
export function patchArticle(container: HTMLElement, nextHtml: string): void {
  const scratch = document.createElement('article');
  scratch.id = container.id;
  scratch.className = container.className;
  scratch.innerHTML = nextHtml;

  morphdom(container, scratch, {
    onBeforeElUpdated(fromEl, toEl) {
      if (fromEl instanceof HTMLElement && toEl instanceof HTMLElement) {
        // Preserve already enhanced heavy blocks when their content hash did not change.
        const fromHash = fromEl.dataset.hash;
        const toHash = toEl.dataset.hash;
        if (fromHash && toHash && fromHash === toHash && fromEl.dataset.enhanced === 'true') {
          if (toEl.dataset.line) {
            fromEl.dataset.line = toEl.dataset.line;
          }
          return false;
        }
        // Keep user-toggled <details> state across live updates.
        if (fromEl.tagName === 'DETAILS' && toEl.tagName === 'DETAILS') {
          if (fromEl.hasAttribute('open')) {
            toEl.setAttribute('open', '');
          }
        }
      }
      return true;
    },
  });
}
