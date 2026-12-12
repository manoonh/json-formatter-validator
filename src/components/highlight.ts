import { tokenize } from '../services/json.js';
export function highlight(target: HTMLElement, source: string, editor = false): void {
  target.replaceChildren();
  if (source.length > 100_000) { target.textContent = source; return; }
  const tokens = tokenize(source);
  const fragment = document.createDocumentFragment();
  tokens.forEach((token, index) => {
    if (token.kind === 'space') { fragment.append(document.createTextNode(token.text)); return; }
    const span = document.createElement('span');
    let next = index + 1;
    while (tokens[next]?.kind === 'space') next++;
    span.className = `token-${token.kind === 'string' && tokens[next]?.text === ':' ? 'key' : token.kind}`;
    span.textContent = token.text;
    fragment.append(span);
  });
  if (editor) fragment.append(document.createTextNode('\n'));
  target.append(fragment);
}
