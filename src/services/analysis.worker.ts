import { validateJson, formatJson, inspectJson } from './json.js';
import type { AnalysisRequest, AnalysisResponse } from '../types/json';
self.onmessage = (event: MessageEvent<AnalysisRequest>) => {
  const { id, source, indent, action } = event.data;
  const result = validateJson(source);
  const response: AnalysisResponse = { id, result, action };
  if (result.valid) {
    response.inspection = inspectJson(result.value, source.length);
    if (action !== 'validate') {
      try { response.output = formatJson(source, indent, action === 'minify'); }
      catch (error) { response.formatError = error instanceof Error ? error.message : 'Could not format this document.'; }
    }
  }
  self.postMessage(response);
};
