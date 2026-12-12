/** @typedef {import('../types/json').JsonValue} JsonValue */
/** @typedef {import('../types/json').JsonType} JsonType */
/** @typedef {import('../types/json').ValidationResult} ValidationResult */
/** @typedef {import('../types/json').Token} Token */
export const MAX_CHARACTERS = 2_000_000;
export const MAX_DEPTH = 256;
export const MAX_OUTPUT_CHARACTERS = 8_000_000;

/** A lexical pass keeps original number and string spellings intact.
 * @param {string} source
 * @returns {Token[]}
 */
export function tokenize(source) {
  const pattern = /\s+|"(?:[^"\\]|\\[\s\S])*(?:"|$)|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}\[\],:]|[\s\S]/g;
  return Array.from(source.matchAll(pattern), match => {
    const text = match[0];
    const kind = /^\s+$/.test(text) ? 'space' : text[0] === '"' ? 'string' : /^-?\d/.test(text) ? 'number' : /^(true|false)$/.test(text) ? 'boolean' : text === 'null' ? 'null' : /^[{}\[\],:]$/.test(text) ? 'punctuation' : 'invalid';
    return { kind, text, offset: match.index };
  });
}

/** @param {unknown} value @returns {JsonType} */
export function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return 'object';
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  return 'string';
}

/** @param {string} source @param {string} message @param {number | null} offset */
function issue(source, message, offset) {
  if (offset === null) return { message, offset, line: null, column: null };
  const prefix = source.slice(0, offset);
  const lines = prefix.split(/\r\n|\r|\n/);
  return { message, offset, line: lines.length, column: lines[lines.length - 1].length + 1 };
}

/** @param {string} source @returns {ValidationResult} */
export function validateJson(source) {
  if (!source.trim()) return { valid: false, empty: true, issue: issue(source, 'Enter some JSON to begin.', null) };
  if (source.length > MAX_CHARACTERS) return { valid: false, empty: false, issue: issue(source, 'Input exceeds the 2,000,000-character limit.', null) };
  const tokens = tokenize(source);
  let depth = 0;
  for (const token of tokens) {
    if (token.text === '{' || token.text === '[') depth++;
    if (depth > MAX_DEPTH) return { valid: false, empty: false, issue: issue(source, `Nesting exceeds the supported depth of ${MAX_DEPTH}.`, token.offset) };
    if (token.text === '}' || token.text === ']') depth--;
  }
  try {
    /** @type {JsonValue} */
    const value = JSON.parse(source);
    const warnings = new Set();
    /** @type {Set<string>[]} */
    const keyStack = [];
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index];
      if (token.text === '{') keyStack.push(new Set());
      if (token.text === '}') keyStack.pop();
      if (token.kind === 'number') {
        const number = Number(token.text);
        if (!Number.isFinite(number) || (Number.isInteger(number) && !Number.isSafeInteger(number))) warnings.add('Some numbers exceed JavaScript’s safe numeric range. Output preserves original numeric text; tree values use JSON.parse and may be rounded.');
      }
      if (token.kind === 'string') {
        let next = index + 1;
        while (tokens[next]?.kind === 'space') next++;
        if (tokens[next]?.text === ':') {
          const key = JSON.parse(token.text);
          const keys = keyStack[keyStack.length - 1];
          if (keys?.has(key)) warnings.add('Duplicate object keys detected. Output preserves them; tree and inspection use the last value, as JSON.parse does.');
          keys?.add(key);
        }
      }
    }
    return { valid: true, value, warnings: [...warnings] };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to parse JSON.';
    const position = /position\s+(\d+)/i.exec(message);
    let offset = position ? Number(position[1]) : null;
    if (/unexpected end|unterminated/i.test(message)) offset = source.length;
    if (offset === null) {
      const location = /line\s+(\d+)\s+column\s+(\d+)/i.exec(message);
      if (location) {
        const lines = source.split('\n');
        offset = lines.slice(0, Number(location[1]) - 1).reduce((length, line) => length + line.length + 1, 0) + Number(location[2]) - 1;
      }
    }
    return { valid: false, empty: false, issue: issue(source, message, offset) };
  }
}

/** Formatting lexical tokens avoids precision loss from reserializing parsed numbers.
 * @param {string} source @param {2 | 4} [indent] @param {boolean} [minify]
 */
export function formatJson(source, indent = 2, minify = false) {
  const result = validateJson(source);
  if (!result.valid) throw new Error(result.issue.message);
  if (indent !== 2 && indent !== 4) throw new RangeError('Indentation must be 2 or 4 spaces.');
  const tokens = tokenize(source).filter(token => token.kind !== 'space');
  if (minify) return tokens.map(token => token.text).join('');
  let depth = 0;
  /** @type {string[]} */
  const parts = [];
  let outputLength = 0;
  /** @param {string[]} values */
  const append = (...values) => {
    for (const value of values) {
      outputLength += value.length;
      if (outputLength > MAX_OUTPUT_CHARACTERS) throw new RangeError('Formatted output exceeds the 8,000,000-character limit. Try minifying or reducing indentation.');
      parts.push(value);
    }
  };
  const newline = () => '\n' + ' '.repeat(depth * indent);
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index].text;
    if (token === '{' || token === '[') {
      append(token);
      depth++;
      if (tokens[index + 1]?.text !== '}' && tokens[index + 1]?.text !== ']') append(newline());
    } else if (token === '}' || token === ']') {
      depth--;
      if (tokens[index - 1]?.text !== '{' && tokens[index - 1]?.text !== '[') append(newline());
      append(token);
    } else if (token === ',') append(',', newline());
    else if (token === ':') append(': ');
    else append(token);
  }
  return parts.join('');
}

/** Container depth: scalar roots = 0; root objects/arrays = 1. Keys exclude array indices.
 * @param {JsonValue} value @param {number} characters
 * @returns {import('../types/json').Inspection}
 */
export function inspectJson(value, characters) {
  let keys = 0, objects = 0, arrays = 0, depth = 0;
  /** @type {Set<JsonType>} */
  const types = new Set();
  /** @param {JsonValue} node @param {number} parentDepth */
  function visit(node, parentDepth) {
    const type = typeOf(node);
    types.add(type);
    if (node === null || typeof node !== 'object') return;
    const currentDepth = parentDepth + 1;
    depth = Math.max(depth, currentDepth);
    if (Array.isArray(node)) arrays++;
    else { objects++; keys += Object.keys(node).length; }
    for (const child of Object.values(node)) visit(child, currentDepth);
  }
  visit(value, 0);
  return { keys, objects, arrays, depth, types: [...types].sort(), characters, rootType: typeOf(value) };
}
