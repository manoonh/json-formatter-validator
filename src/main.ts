import './styles/main.css';
import { element, notify } from './utils/dom';
import { highlight } from './components/highlight';
import { renderTree } from './components/tree';
import { readJsonFile, downloadJson } from './services/files';
import type { AnalysisRequest, AnalysisResponse, ParseIssue } from './types/json';

const input = element<HTMLTextAreaElement>('input');
const output = element('output');
const overlay = element('input-highlight');
const indent = element<HTMLSelectElement>('indent');
const fileInput = element<HTMLInputElement>('upload-file');
const worker = new Worker(new URL('./services/analysis.worker.ts', import.meta.url), { type: 'module' });
let requestId = 0;
let debounce: ReturnType<typeof setTimeout>;
let currentOutput = '';
let currentIssue: ParseIssue | null = null;
let fileReadId = 0;

const example = JSON.stringify({
  project: 'JSON Studio',
  version: 1,
  private: true,
  features: ['Format & minify', 'Live validation', 'Tree explorer'],
  settings: { indentation: 2, theme: 'dark', autosave: null },
  developer: { name: 'Student Developer', readyToBuild: true }
}, null, 2);

function setStatus(kind: 'ready' | 'pending' | 'valid' | 'invalid', message: string): void {
  element('status').className = `status ${kind}`;
  element('status-icon').textContent = { ready: '○', pending: '◌', valid: '✓', invalid: '!' }[kind];
  element('status-message').textContent = message;
}

function clearOutput(): void {
  currentOutput = '';
  output.replaceChildren();
  element('output-empty').hidden = false;
  element('output-count').textContent = '0 characters';
  element('output-mode').textContent = 'Waiting for format';
  element<HTMLButtonElement>('copy-output').disabled = true;
  element<HTMLButtonElement>('download').disabled = true;
}

function clearAnalysis(message: string): void {
  for (const id of ['keys', 'objects', 'arrays', 'depth', 'root-type']) element(id).textContent = '—';
  element('tree').replaceChildren();
  const empty = document.createElement('p');
  empty.className = 'muted';
  empty.textContent = message;
  element('tree').append(empty);
  element('types').textContent = 'No data yet';
  element('warnings').hidden = true;
  element('warnings').textContent = '';
  currentIssue = null;
  element('locate-error').hidden = true;
  input.removeAttribute('aria-invalid');
}

function refreshEditor(): void {
  highlight(overlay, input.value, true);
  overlay.scrollTop = input.scrollTop;
  overlay.scrollLeft = input.scrollLeft;
  element('input-count').textContent = `${input.value.length.toLocaleString()} characters`;
  element('characters').textContent = input.value.length.toLocaleString();
}

function analyze(action: AnalysisRequest['action'] = 'validate'): void {
  clearTimeout(debounce);
  const id = ++requestId;
  clearAnalysis('Analyzing JSON…');
  if (!input.value.trim()) {
    clearAnalysis('Valid JSON will appear here as an explorable tree.');
    setStatus('ready', 'Enter some JSON to begin.');
    return;
  }
  setStatus('pending', 'Analyzing JSON…');
  const request: AnalysisRequest = { id, source: input.value, action, indent: Number(indent.value) as 2 | 4 };
  worker.postMessage(request);
}

function onInput(): void {
  ++requestId;
  ++fileReadId;
  clearOutput();
  clearAnalysis('Analyzing JSON…');
  refreshEditor();
  clearTimeout(debounce);
  if (!input.value.trim()) { analyze(); return; }
  setStatus('pending', 'Checking JSON…');
  debounce = setTimeout(() => analyze(), 250);
}

worker.onmessage = (event: MessageEvent<AnalysisResponse>) => {
  const { id, result, inspection, action, output: formatted, formatError } = event.data;
  if (id !== requestId) return;
  if (!result.valid) {
    clearOutput();
    clearAnalysis(result.empty ? 'Enter JSON to explore its structure.' : 'Fix the input to explore its structure.');
    currentIssue = result.issue;
    input.setAttribute('aria-invalid', String(!result.empty));
    const location = result.issue.line !== null ? ` Line ${result.issue.line}, column ${result.issue.column} (approximate).` : '';
    setStatus(result.empty ? 'ready' : 'invalid', result.issue.message + location);
    element('locate-error').hidden = result.issue.offset === null;
    return;
  }
  setStatus('valid', 'Valid JSON — ready to format, minify, or explore.');
  if (inspection) {
    for (const id of ['keys', 'objects', 'arrays', 'depth'] as const) element(id).textContent = inspection[id].toLocaleString();
    element('root-type').textContent = inspection.rootType;
    element('types').replaceChildren(...inspection.types.map(type => {
      const tag = document.createElement('span');
      tag.className = `type-tag type-${type}`;
      tag.textContent = type;
      return tag;
    }));
  }
  renderTree(element('tree'), result.value);
  if (result.warnings.length) {
    element('warnings').textContent = result.warnings.join(' ');
    element('warnings').hidden = false;
  }
  if (formatError) {
    clearOutput();
    setStatus('valid', `Valid JSON. ${formatError}`);
    notify(formatError);
  }
  if (formatted !== undefined) {
    currentOutput = formatted;
    highlight(output, formatted);
    element('output-empty').hidden = true;
    element('output-count').textContent = `${formatted.length.toLocaleString()} characters`;
    element('output-mode').textContent = action === 'minify' ? 'Minified JSON' : `Formatted · ${indent.value} spaces`;
    element<HTMLButtonElement>('copy-output').disabled = false;
    element<HTMLButtonElement>('download').disabled = false;
  }
};
worker.onerror = () => {
  ++requestId;
  clearOutput();
  clearAnalysis('Analysis is unavailable. Reload the page to restart the worker.');
  setStatus('invalid', 'The analysis worker stopped. Reload the page and try a smaller document.');
};

input.addEventListener('input', onInput);
input.addEventListener('scroll', () => { overlay.scrollTop = input.scrollTop; overlay.scrollLeft = input.scrollLeft; });
input.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); analyze('format'); }
  if (event.key === 'Tab' && !event.shiftKey) {
    event.preventDefault();
    input.setRangeText(' '.repeat(Number(indent.value)), input.selectionStart, input.selectionEnd, 'end');
    onInput();
  }
});
element('format').addEventListener('click', () => analyze('format'));
element('minify').addEventListener('click', () => analyze('minify'));
element('validate').addEventListener('click', () => analyze());
indent.addEventListener('change', () => { if (input.value.trim()) analyze('format'); });

function clearEditor(): void {
  input.value = '';
  onInput();
  input.focus();
}
element('clear').addEventListener('click', clearEditor);
element('reset').addEventListener('click', () => {
  indent.value = '2';
  fileInput.value = '';
  clearEditor();
  notify('Workspace reset.');
});
function loadExample(): void {
  input.value = example;
  onInput();
  analyze('format');
}
element('sample').addEventListener('click', loadExample);

async function copy(source: string): Promise<void> {
  if (!source) { notify('There is nothing to copy yet.'); return; }
  try {
    await navigator.clipboard.writeText(source);
    notify('Copied to clipboard.');
  } catch {
    notify('Clipboard access was blocked. Select the text and copy it manually.');
  }
}
element('copy-input').addEventListener('click', () => { void copy(input.value); });
element('copy-output').addEventListener('click', () => { void copy(currentOutput); });
element('upload').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  const readId = ++fileReadId;
  try {
    const source = await readJsonFile(file);
    if (readId !== fileReadId) return;
    input.value = source;
    onInput();
    analyze('format');
    notify(`Loaded ${file.name}.`);
  } catch (error) {
    notify(error instanceof Error ? error.message : 'Could not read this file.');
  } finally { fileInput.value = ''; }
});
element('download').addEventListener('click', () => { if (currentOutput) downloadJson(currentOutput); });
element('collapse').addEventListener('click', () => {
  element('tree').querySelectorAll('details').forEach(details => { details.open = false; });
});
element('locate-error').addEventListener('click', () => {
  const offset = currentIssue?.offset;
  if (offset === undefined || offset === null) return;
  input.focus();
  input.setSelectionRange(offset, Math.min(input.value.length, offset + 1));
  const line = input.value.slice(0, offset).split('\n').length;
  input.scrollTop = Math.max(0, (line - 3) * 23);
  input.scrollLeft = Math.max(0, ((currentIssue?.column ?? 1) - 15) * 8);
  overlay.scrollTop = input.scrollTop;
  overlay.scrollLeft = input.scrollLeft;
});

function setTheme(theme: 'light' | 'dark'): void {
  document.documentElement.dataset.theme = theme;
  const button = element('theme');
  button.textContent = theme === 'dark' ? 'Light theme' : 'Dark theme';
  button.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#101317' : '#f4f6f2');
}
try { setTheme(localStorage.getItem('json-studio-theme') === 'light' ? 'light' : 'dark'); } catch { setTheme('dark'); }
element('theme').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(theme);
  try { localStorage.setItem('json-studio-theme', theme); } catch { notify('Theme changed. Browser storage is unavailable, so it will not persist.'); }
});
loadExample();
