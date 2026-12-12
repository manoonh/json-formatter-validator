import { typeOf } from '../services/json.js';
import type { JsonValue } from '../types/json';
const PAGE_SIZE = 100;

function primitiveText(value: JsonValue): string {
  if (typeof value === 'number' && !Number.isFinite(value)) return `${value} (outside numeric range)`;
  if (typeof value === 'string' && value.length > 300) return JSON.stringify(value.slice(0, 300)) + '…';
  return JSON.stringify(value);
}

function treeNode(key: string, value: JsonValue): HTMLElement {
  const type = typeOf(value);
  const container = value !== null && typeof value === 'object';
  const node = document.createElement(container ? 'details' : 'div');
  node.className = 'tree-node';
  const row = document.createElement(container ? 'summary' : 'div');
  row.className = 'tree-row';
  const label = document.createElement('span');
  label.className = 'tree-key';
  label.textContent = key;
  const badge = document.createElement('span');
  badge.className = `type-tag type-${type}`;
  badge.textContent = type;
  const preview = document.createElement('span');
  preview.className = `tree-value token-${type}`;
  preview.textContent = container ? (Array.isArray(value) ? `${value.length} items` : `${Object.keys(value).length} keys`) : primitiveText(value);
  row.append(label, badge, preview);
  node.append(row);
  if (container) {
    const details = node as HTMLDetailsElement;
    const children = document.createElement('div');
    children.className = 'tree-children';
    node.append(children);
    let loaded = false;
    details.addEventListener('toggle', () => {
      if (!details.open || loaded) return;
      loaded = true;
      const keys = Object.keys(value);
      let cursor = 0;
      const more = document.createElement('button');
      more.className = 'text-button tree-more';
      const appendPage = () => {
        more.remove();
        const end = Math.min(cursor + PAGE_SIZE, keys.length);
        const fragment = document.createDocumentFragment();
        for (; cursor < end; cursor++) {
          const childKey = keys[cursor];
          const child = Array.isArray(value) ? value[Number(childKey)] : value[childKey];
          fragment.append(treeNode(Array.isArray(value) ? `[${childKey}]` : childKey, child));
        }
        children.append(fragment);
        if (cursor < keys.length) {
          more.textContent = `Show next ${Math.min(PAGE_SIZE, keys.length - cursor)} (${keys.length - cursor} remaining)`;
          children.append(more);
        }
      };
      more.addEventListener('click', appendPage);
      appendPage();
    });
  }
  return node;
}

export function renderTree(target: HTMLElement, value: JsonValue): void {
  const root = treeNode('$', value);
  target.replaceChildren(root);
  if (root instanceof HTMLDetailsElement) root.open = true;
}
