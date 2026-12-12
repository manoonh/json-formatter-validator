import test from 'node:test';
import assert from 'node:assert/strict';
import { validateJson, formatJson, inspectJson, tokenize, MAX_DEPTH, MAX_CHARACTERS } from '../src/services/json.js';

test('formats a simple object with two-space indentation', () => {
  assert.equal(formatJson('{"name":"Ada","age":21}'), '{\n  "name": "Ada",\n  "age": 21\n}');
});
test('formats nested arrays and objects with four spaces', () => {
  const source = '{"items":[{"id":1}],"empty":{}}';
  assert.equal(formatJson(source, 4), JSON.stringify(JSON.parse(source), null, 4));
});
test('minifies without touching string whitespace', () => {
  assert.equal(formatJson(' { "text": "a  b", "list": [1, 2] } ', 2, true), '{"text":"a  b","list":[1,2]}');
});
for (const source of ['', ' ', '\n\t']) test(`empty input ${JSON.stringify(source)} is handled`, () => {
  const result = validateJson(source);
  assert.equal(result.valid, false);
  assert.equal(result.empty, true);
});
for (const source of ['{name:"Ada"}', '{"a":1,}', '[1,,2]', '{"a":}', 'undefined', '{"a":"unterminated}', '{"a":01}', '{"a":1}\n{"b":2}', '{"a":NaN}']) {
  test(`rejects malformed input ${source}`, () => {
    const result = validateJson(source);
    assert.equal(result.valid, false);
    assert.ok(result.issue.message);
    assert.throws(() => formatJson(source));
  });
}
test('reports an approximate error offset for multiline syntax failures', () => {
  const result = validateJson('{\n  "a": 1,\n}');
  assert.equal(result.valid, false);
  assert.equal(result.issue.line, 3);
  assert.equal(result.issue.column, 1);
});
test('supports all scalar JSON roots', () => {
  for (const source of ['null', 'true', 'false', '123', '"hello"']) {
    assert.equal(validateJson(source).valid, true);
    assert.equal(formatJson(source), source);
  }
});
test('handles Unicode, special characters, escaped quotes and structural characters in strings', () => {
  const source = '{"message":"مرحبا 🌍","escaped":"line\\nquote\\\"", "symbols":"{ [ , : } ]"}';
  assert.deepEqual(JSON.parse(formatJson(source)), JSON.parse(source));
});
test('retains original numeric and escape lexemes, including negative zero', () => {
  const source = '{"big":9007199254740993,"tiny":1.234567890123456789,"zero":-0,"exp":1e400,"unicode":"\\u0041"}';
  const formatted = formatJson(source);
  for (const literal of ['9007199254740993', '1.234567890123456789', '-0', '1e400', '\\u0041']) assert.ok(formatted.includes(literal));
  assert.ok(validateJson(source).warnings.length > 0);
});
test('preserves duplicate keys and warns about parsed last-value semantics', () => {
  const source = '{"a":1,"a":2,"nested":{"a":3},"list":[{"x":1},{"x":2}]}';
  const result = validateJson(source);
  assert.equal(result.valid, true);
  assert.equal(result.warnings.length, 1);
  assert.ok(formatJson(source).includes('"a": 1,\n  "a": 2'));
});
test('does not report duplicate keys across independent objects', () => {
  assert.deepEqual(validateJson('[{"a":1},{"a":2}]').warnings, []);
});
test('inspects containers, keys, types, and explicitly defined depth', () => {
  const value = { a: [1, true, null, { b: 'x' }], c: {} };
  const stats = inspectJson(value, 45);
  assert.deepEqual(stats, { keys: 3, objects: 3, arrays: 1, depth: 3, types: ['array', 'boolean', 'null', 'number', 'object', 'string'], characters: 45, rootType: 'object' });
});
test('empty containers have depth one and scalar roots have depth zero', () => {
  assert.equal(inspectJson({}, 2).depth, 1);
  assert.equal(inspectJson([], 2).arrays, 1);
  assert.equal(inspectJson(null, 4).depth, 0);
});
test('handles prototype-like property names as data', () => {
  const source = '{"__proto__":{"polluted":true},"constructor":1}';
  const result = validateJson(source);
  assert.equal(result.valid, true);
  assert.equal(inspectJson(result.value, source.length).keys, 3);
  assert.equal({}.polluted, undefined);
});
test('limits excessive size and nesting gracefully', () => {
  assert.equal(validateJson('"' + 'x'.repeat(MAX_CHARACTERS) + '"').valid, false);
  assert.equal(validateJson('['.repeat(MAX_DEPTH + 1) + '0' + ']'.repeat(MAX_DEPTH + 1)).valid, false);
  assert.equal(validateJson('['.repeat(MAX_DEPTH) + '0' + ']'.repeat(MAX_DEPTH)).valid, true);
});
test('handles a large realistic array', () => {
  const source = JSON.stringify(Array.from({ length: 10_000 }, (_, id) => ({ id, name: `entry-${id}`, active: true })));
  const result = validateJson(source);
  assert.equal(result.valid, true);
  assert.equal(inspectJson(result.value, source.length).objects, 10_000);
  assert.deepEqual(JSON.parse(formatJson(source, 2, true)), JSON.parse(source));
});
test('formatting is idempotent and rejects unsupported indentation', () => {
  const formatted = formatJson('{"a":[{},[],2]}');
  assert.equal(formatJson(formatted), formatted);
  assert.throws(() => formatJson('{}', 3), RangeError);
});
test('tokenization retains all source characters and offsets', () => {
  const source = ' {"text":"<script>& 😀"}\n';
  const tokens = tokenize(source);
  assert.equal(tokens.map(token => token.text).join(''), source);
  assert.equal(tokens.find(token => token.text === '{').offset, 1);
});

test('bounds whitespace expansion without preventing minification', () => {
  const source = '['.repeat(256) + Array(10_000).fill('0').join(',') + ']'.repeat(256);
  assert.equal(validateJson(source).valid, true);
  assert.throws(() => formatJson(source, 4), /output exceeds/);
  assert.equal(formatJson(source, 4, true), source);
});
