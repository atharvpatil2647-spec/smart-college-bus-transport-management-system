import { GoogleGenAI } from '@google/genai';

const DEFAULT_CHAT_MODEL = 'gemini-helium';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  if (!apiKey) {
    throw new GeminiConfigError(
      'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets.',
    );
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

export class GeminiConfigError extends Error {
  statusCode = 503;
  constructor(message: string) {
    super(message);
    this.name = 'GeminiConfigError';
  }
}

export function getChatModelName(): string {
  return DEFAULT_CHAT_MODEL;
}

export function formatGeminiError(err: unknown): { statusCode: number; message: string } {
  if (err instanceof GeminiConfigError) {
    return { statusCode: err.statusCode, message: err.message };
  }
  const msg = err instanceof Error ? err.message : String(err ?? 'Unknown Gemini error');
  const lower = msg.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('permission_denied')) {
    return {
      statusCode: 400,
      message: 'The Gemini API key is invalid or lacks permission. Please verify it in Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      statusCode: 429,
      message: 'Gemini quota limit reached. Please wait a moment or check your API key in Settings > Secrets.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      statusCode: 404,
      message: 'The requested Gemini interaction or model was not found.',
    };
  }
  return {
    statusCode: 502,
    message: msg || 'Unable to reach Gemini right now. Please try again.',
  };
}
