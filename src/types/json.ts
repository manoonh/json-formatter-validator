export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonType = 'null' | 'boolean' | 'number' | 'string' | 'array' | 'object';
export interface ParseIssue { message: string; offset: number | null; line: number | null; column: number | null }
export interface Inspection { keys: number; objects: number; arrays: number; depth: number; types: JsonType[]; characters: number; rootType: JsonType }
export type ValidationResult = { valid: true; value: JsonValue; warnings: string[] } | { valid: false; issue: ParseIssue; empty: boolean };
export interface Token { kind: string; text: string; offset: number }
export interface AnalysisRequest { id: number; source: string; action: 'validate' | 'format' | 'minify'; indent: 2 | 4 }
export interface AnalysisResponse { id: number; result: ValidationResult; inspection?: Inspection; output?: string; formatError?: string; action: AnalysisRequest['action'] }
