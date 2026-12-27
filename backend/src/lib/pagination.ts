import { z } from 'zod';
import { ProblemError } from './errors.js';

export const MAX_PAGE_LIMIT = 50;
export const DEFAULT_PAGE_LIMIT = 20;
export const MIN_PAGE_LIMIT = 1;

export interface CursorPayload {
  k: string;
  id: string;
}

export const cursorPayloadSchema: z.ZodType<CursorPayload> = z
  .object({
    k: z.string().min(1).max(256),
    id: z.string().min(1).max(128),
  })
  .strict();

const MAX_CURSOR_LENGTH = 1024;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

export function invalidCursorError(): ProblemError {
  return new ProblemError(400, 'invalid-cursor', 'The pagination cursor is malformed or expired.', {
    title: 'Invalid Cursor',
  });
}

export function parseLimit(
  raw: unknown,
  defaultLimit: number = DEFAULT_PAGE_LIMIT,
  maxLimit: number = MAX_PAGE_LIMIT,
): number {
  const safeMax = Math.min(Math.max(Math.trunc(maxLimit), MIN_PAGE_LIMIT), MAX_PAGE_LIMIT);
  const safeDefault = Math.min(Math.max(Math.trunc(defaultLimit), MIN_PAGE_LIMIT), safeMax);

  if (raw === undefined || raw === null || raw === '') {
    return safeDefault;
  }

  const parsed = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(parsed)) {
    return safeDefault;
  }

  const truncated = Math.trunc(parsed);
  if (truncated < MIN_PAGE_LIMIT) {
    return MIN_PAGE_LIMIT;
  }
  return Math.min(truncated, safeMax);
}

export function encodeCursor(payload: CursorPayload): string {
  const validated = cursorPayloadSchema.parse(payload);
  return Buffer.from(JSON.stringify(validated), 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string): CursorPayload {
  if (
    typeof cursor !== 'string' ||
    cursor.length === 0 ||
    cursor.length > MAX_CURSOR_LENGTH ||
    !BASE64URL_PATTERN.test(cursor)
  ) {
    throw invalidCursorError();
  }

  const raw = Buffer.from(cursor, 'base64url');
  if (raw.toString('base64url') !== cursor) {
    throw invalidCursorError();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.toString('utf8'));
  } catch {
    throw invalidCursorError();
  }

  const result = cursorPayloadSchema.safeParse(parsed);
  if (!result.success) {
    throw invalidCursorError();
  }
  return result.data;
}

export interface PaginationParams {
  limit: number;
  cursor: CursorPayload | null;
}

export function parsePagination(
  query: { limit?: unknown; cursor?: unknown },
  defaultLimit: number = DEFAULT_PAGE_LIMIT,
): PaginationParams {
  const limit = parseLimit(query.limit, defaultLimit);
  const rawCursor = query.cursor;
  if (rawCursor === undefined || rawCursor === null || rawCursor === '') {
    return { limit, cursor: null };
  }
  if (typeof rawCursor !== 'string') {
    throw invalidCursorError();
  }
  return { limit, cursor: decodeCursor(rawCursor) };
}
