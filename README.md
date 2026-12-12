# JSON Studio — JSON Formatter & Validator

A browser-based developer utility built with JavaScript, TypeScript, HTML and CSS. No framework, editor library, runtime dependency, analytics, or server-side JSON processing.

## Run locally

Requires Node.js **20.19+ or 22.12+** and npm. Node.js 24 is also supported.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite, usually `http://127.0.0.1:5173`.

```sh
npm test              # Native Node.js core unit tests
npm run build        # Strict TypeScript checking + production build
npm run preview      # Serve the production build locally
```

For browser integration tests:

```sh
npx playwright install chromium
npm run build
npm run test:e2e
```

The browser test command builds the current source, starts its own local production preview server, and tests the built application. On Linux CI, browser installation may require `npx playwright install --with-deps chromium`.

## Features

- Multiline, syntax-highlighted editor; Clear, Copy, and UTF-16 character count.
- Two- or four-space formatting and minification, with separate output.
- Debounced live validation and explicit Validate; error messages and approximate line/column navigation when the browser exposes a location.
- Collapsible, keyboard-accessible JSON tree with type labels and primitive values.
- Recursive inspection: object keys, objects, arrays, container depth, root type, detected types, and input length.
- UTF-8 JSON file upload, BOM handling, output download, and full workspace reset.
- Dark default and persistent light theme; responsive desktop/mobile layout.
- Web Worker analysis, stale-response protection, lazy tree expansion, and pagination of wide containers.
- Keyboard shortcuts: Ctrl/Command + Enter formats; Tab inserts the selected indentation; Shift + Tab moves focus out of the editor.

The initial example demonstrates the tool immediately. Clear removes input, output, tree, metrics and validation results. Reset also restores two-space indentation; the theme preference remains independent. Editing input invalidates previous output so copied/downloaded data is never silently stale.

## Architecture

```text
src/
├── main.ts                       # Event wiring and UI state
├── components/
│   ├── highlight.ts              # Safe token rendering, no innerHTML
│   └── tree.ts                   # Lazy details/summary tree with pagination
├── services/
│   ├── json.js                   # Pure parsing, validation, formatting, inspection
│   ├── analysis.worker.ts        # Off-main-thread analysis
│   └── files.ts                  # File reading and Blob downloads
├── types/json.ts                 # Recursive JSON types and worker contracts
├── utils/dom.ts                  # Element lookup and transient notifications
└── styles/main.css               # Themes, layout and editor overlay
public/assets/favicon.svg
examples/                         # Valid, invalid, nested and Unicode fixtures
tests/core.test.js
tests/browser/app.spec.ts
```

JavaScript contains the reusable business logic. JSDoc links it to TypeScript interfaces, and `checkJs` checks that logic alongside the typed UI and worker. DOM-dependent code is kept outside the pure core.

### Data flow

1. An edit clears stale derived data immediately and schedules validation after 250 ms.
2. A typed worker request carries the source, indentation, action, and a monotonically increasing ID.
3. The worker validates with native `JSON.parse`, recursively inspects valid data, and optionally formats it.
4. The main thread ignores responses for older edits and renders only the current response.
5. Tree children are created when their parent expands, in batches of 100.

### Parsing versus lossless formatting

`JSON.parse` defines syntax validity and supplies the tree/inspection data. `JSON.stringify` is used to construct example data and safely display strings and primitive values.

Formatting itself preserves the original lexical tokens and changes only whitespace outside strings. A simple `JSON.stringify(JSON.parse(source))` would round large numbers, normalize negative zero, discard duplicate keys, and rewrite escaped strings. This implementation preserves original numeric spellings, key order, duplicate keys, and escape sequences in output.

The parsed tree still has native JavaScript semantics: duplicate keys keep their last value; numbers use IEEE-754 doubles. Warnings identify duplicate keys and numbers outside the safe numeric range. Long fractional numbers can also be rounded in the tree even when no range warning is triggered. Original output is preserved in either case.

### Inspection definitions

- **Keys:** Own object property names at every level; array indices do not count.
- **Objects / arrays:** Every corresponding container, including an applicable root.
- **Depth:** Number of containers on the deepest path. A scalar root is 0; `{}` and `[]` are 1; `{"a":[1]}` is 2.
- **Types:** Types of JSON values, including container types; property names are not values.
- **Characters:** JavaScript string length, in UTF-16 code units. An emoji can count as two; this is not a byte count.
- **Duplicate keys:** Inspection uses the parsed last-value representation, with a visible warning.

## Limits and error handling

- Pasted documents are limited to 2,000,000 UTF-16 code units; uploaded files to 2,000,000 bytes.
- Container depth is limited to 256 before parsing/recursion. Valid JSON beyond these limits is rejected as unsupported input, rather than processed without bounds.
- Formatted output is limited to 8,000,000 characters to bound indentation expansion. A formatting-limit error keeps the valid tree/inspection available; minification can still be used.
- Highlighting falls back to plain text above 100,000 characters to avoid creating excessive DOM nodes.
- Long tree strings show a 300-character preview; the editor and downloadable output retain the full string.
- Empty input has a neutral state. Invalid JSON disables output actions and clears derived data.
- Error wording and position availability vary by browser. Location labels are approximate; when no offset is available, no navigation button is shown.
- File reads, clipboard access, theme storage, and worker failures have explicit error handling. Clipboard access requires a secure context such as localhost or HTTPS and may require browser permission.
- JSON is never injected as HTML. Uploaded data is not sent to a server. Only the theme preference is stored; documents are not persisted.
- This is a syntax validator, not a JSON Schema validator. Comments, trailing commas, and JSON5 are intentionally unsupported.

## Examples and testing

`examples/` includes simple objects, nested containers, arrays, Unicode/escaped strings, deliberately invalid commas, and precision/duplicate-key cases. `npm test` additionally exercises empty input, missing quotes, invalid values, error locations, scalar roots, prototype-like keys, depth/size limits, and a 10,000-record array generated during the test.

Browser tests cover formatting/minification, indentation changes, live validation, error navigation, metrics, reset/clear behavior, uploads/downloads, clipboard, theme persistence, lazy tree pagination, safe text rendering, mobile overflow, and keyboard formatting.

Verified locally: **29 core tests and 7 Chromium browser tests pass**, along with strict TypeScript checking and the production build. Desktop dark/light and mobile screenshots are in `screenshots/`. `.github/workflows/ci.yml` runs the same checks on GitHub; the workflow itself has not been run on a remote repository.

## Deployment

Run `npm run build`, then serve `dist/` from any static host. For hosting below a URL subdirectory, set Vite's `base` option to that path before building. No backend or API keys are required.

## Engineering highlights

- Lossless whitespace transformations alongside native parsing.
- Discriminated unions for valid/invalid results and recursive JSON types.
- A responsive editor without an external editor library.
- Recursive data inspection combined with lazy DOM rendering.
- File and asynchronous worker race handling.
- Tests focused on data invariants and user workflows.
