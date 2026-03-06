import type { Tool } from "../types";

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_BYTES = 200_000;
const MAX_MAX_BYTES = 1_000_000;
const DEFAULT_MAX_CHARS = 12_000;
const MAX_MAX_CHARS = 50_000;

function getString(input: unknown, fieldName: string): string {
  if (typeof input !== "string" || input.trim().length === 0) {
    throw new Error(`Expected "${fieldName}" to be a non-empty string.`);
  }

  return input.trim();
}

function getNumber(
  input: unknown,
  fieldName: string,
  defaultValue: number,
  min: number,
  max: number,
): number {
  if (input === undefined) {
    return defaultValue;
  }

  if (typeof input !== "number" || !Number.isFinite(input)) {
    throw new Error(`Expected "${fieldName}" to be a number.`);
  }

  const normalized = Math.floor(input);

  if (normalized < min || normalized > max) {
    throw new Error(`Expected "${fieldName}" to be between ${min} and ${max}.`);
  }

  return normalized;
}

function validateUrl(value: string): URL {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error("Expected a valid URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http and https URLs are supported.");
  }

  return url;
}

function isSupportedContentType(contentType: string): boolean {
  const normalized = contentType.toLowerCase();

  return (
    normalized.startsWith("text/") ||
    normalized.includes("json") ||
    normalized.includes("xml") ||
    normalized.includes("javascript") ||
    normalized.includes("x-www-form-urlencoded")
  );
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#x2F;/gi, "/")
    .replace(/&#(\d+);/g, (_, value: string) => String.fromCodePoint(Number(value)))
    .replace(/&#x([0-9a-f]+);/gi, (_, value: string) => String.fromCodePoint(parseInt(value, 16)));
}

function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function extractHtmlTitle(html: string): string | undefined {
  const match = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = match?.[1];

  if (!title) {
    return undefined;
  }

  return normalizeWhitespace(decodeHtmlEntities(title.replace(/<[^>]+>/g, " ")));
}

function htmlToText(html: string): string {
  const withBlockSpacing = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<(br|hr)\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|article|main|aside|header|footer|nav|li|ul|ol|table|tr|td|th|h[1-6])>/gi, "\n");

  const withoutTags = withBlockSpacing.replace(/<[^>]+>/g, " ");
  return normalizeWhitespace(decodeHtmlEntities(withoutTags));
}

async function readBodyWithLimit(response: Response, maxBytes: number): Promise<{ body: string; truncated: boolean }> {
  if (!response.body) {
    return {
      body: "",
      truncated: false,
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let truncated = false;
  let body = "";

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      totalBytes += value.byteLength;

      if (totalBytes > maxBytes) {
        const allowedBytes = value.byteLength - (totalBytes - maxBytes);

        if (allowedBytes > 0) {
          body += decoder.decode(value.subarray(0, allowedBytes), { stream: true });
        }

        truncated = true;
        await reader.cancel();
        break;
      }

      body += decoder.decode(value, { stream: true });
    }

    body += decoder.decode();
  } finally {
    reader.releaseLock();
  }

  return {
    body,
    truncated,
  };
}

export const webFetchTool: Tool = {
  name: "webFetch",
  description: "Fetch a web page or text endpoint and return cleaned text content.",
  inputSchema: {
    type: "object",
    properties: {
      url: {
        type: "string",
        description: "The http or https URL to fetch.",
      },
      timeoutMs: {
        type: "integer",
        description: `Optional timeout in milliseconds. Range: 1000-${MAX_TIMEOUT_MS}.`,
      },
      maxBytes: {
        type: "integer",
        description: `Optional maximum response bytes to read. Range: 1024-${MAX_MAX_BYTES}.`,
      },
      maxChars: {
        type: "integer",
        description: `Optional maximum number of characters to return. Range: 500-${MAX_MAX_CHARS}.`,
      },
    },
    required: ["url"],
    additionalProperties: false,
  },
  async execute(input) {
    const url = validateUrl(getString(input.url, "url"));
    const timeoutMs = getNumber(input.timeoutMs, "timeoutMs", DEFAULT_TIMEOUT_MS, 1_000, MAX_TIMEOUT_MS);
    const maxBytes = getNumber(input.maxBytes, "maxBytes", DEFAULT_MAX_BYTES, 1_024, MAX_MAX_BYTES);
    const maxChars = getNumber(input.maxChars, "maxChars", DEFAULT_MAX_CHARS, 500, MAX_MAX_CHARS);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "user-agent": "gigabrain/1.0",
          accept: "text/html, text/plain, application/json, application/xml;q=0.9, */*;q=0.1",
        },
      });

      const contentType = response.headers.get("content-type") ?? "unknown";

      if (!isSupportedContentType(contentType)) {
        return {
          ok: response.ok,
          status: response.status,
          statusText: response.statusText,
          finalUrl: response.url,
          contentType,
          error: "Unsupported content type for text extraction.",
        };
      }

      const { body, truncated: truncatedByBytes } = await readBodyWithLimit(response, maxBytes);
      const title = contentType.toLowerCase().includes("html") ? extractHtmlTitle(body) : undefined;
      const extractedText = contentType.toLowerCase().includes("html") ? htmlToText(body) : normalizeWhitespace(body);
      const text = extractedText.slice(0, maxChars);
      const truncated = truncatedByBytes || extractedText.length > maxChars;

      return {
        ok: response.ok,
        status: response.status,
        statusText: response.statusText,
        finalUrl: response.url,
        contentType,
        title,
        text,
        truncated,
      };
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error(`Request timed out after ${timeoutMs}ms.`);
      }

      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  },
};
