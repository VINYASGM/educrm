const GSM7_BASIC = new Set<string>(
  Array.from(
    '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ' +
      ' !"#¤%&\'()*+,-./0123456789:;<=>?' +
      '¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§' +
      '¿abcdefghijklmnopqrstuvwxyzäöñüà',
  ),
);

const GSM7_EXTENSION = new Set<string>(['\f', '^', '{', '}', '\\', '[', '~', ']', '|', '€']);

const GSM7_SINGLE_LIMIT = 160;
const GSM7_MULTI_LIMIT = 153;
const UNICODE_SINGLE_LIMIT = 70;
const UNICODE_MULTI_LIMIT = 67;

export type SmsEncoding = 'GSM-7' | 'Unicode';

export interface SmsCountResult {
  encoding: SmsEncoding;
  chars: number;
  units: number;
  perPart: number;
  parts: number;
  remainingInPart: number;
  hasLockedTokens: boolean;
}

export function countSmsSegments(text: string): SmsCountResult {
  const chars = text.length;
  let isGsm7 = true;
  let septets = 0;

  for (const ch of text) {
    if (GSM7_BASIC.has(ch)) {
      septets += 1;
    } else if (GSM7_EXTENSION.has(ch)) {
      septets += 2;
    } else {
      isGsm7 = false;
      break;
    }
  }

  const encoding: SmsEncoding = isGsm7 ? 'GSM-7' : 'Unicode';
  const singleLimit = isGsm7 ? GSM7_SINGLE_LIMIT : UNICODE_SINGLE_LIMIT;
  const multiLimit = isGsm7 ? GSM7_MULTI_LIMIT : UNICODE_MULTI_LIMIT;
  const units = isGsm7 ? septets : chars;
  const hasLockedTokens = /#(?:url|cbn|var)#/.test(text);

  if (chars === 0) {
    return {
      encoding,
      chars: 0,
      units: 0,
      perPart: singleLimit,
      parts: 0,
      remainingInPart: singleLimit,
      hasLockedTokens,
    };
  }

  const parts = units <= singleLimit ? 1 : Math.ceil(units / multiLimit);
  const perPart = parts === 1 ? singleLimit : multiLimit;
  const remainingInPart = parts * perPart - units;

  return {
    encoding,
    chars,
    units,
    perPart,
    parts,
    remainingInPart,
    hasLockedTokens,
  };
}

export type DltIssueCode =
  | 'EMPTY_MESSAGE'
  | 'MISSING_LOCKED_TOKEN'
  | 'RAW_URL_NOT_ALLOWED'
  | 'RAW_PHONE_NOT_ALLOWED'
  | 'MALFORMED_TOKEN'
  | 'UNKNOWN_TOKEN';

export interface DltIssue {
  code: DltIssueCode;
  message: string;
}

export interface DltValidationResult {
  valid: boolean;
  errors: DltIssue[];
}

const DLT_ALLOWED_TOKENS = new Set(['#url#', '#cbn#', '#var#']);
const DLT_LOCKED_TOKENS = new Set(['#url#', '#cbn#']);

const RAW_URL_PATTERN =
  /\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s]+|\b[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.(?:com|in|org|net|edu|gov|co|io|info|biz|app|xyz|me)\b/i;
const RAW_PHONE_PATTERN =
  /(?:\+?91[\s-]?)?[6-9]\d{9}\b|\b1(?:800|600)[\s-]?\d{3}[\s-]?\d{3,4}\b|\b\d{10,}\b/;

export function validateDltContent(text: string): DltValidationResult {
  const errors: DltIssue[] = [];
  const trimmed = text.trim();

  if (trimmed.length === 0) {
    return {
      valid: false,
      errors: [{ code: 'EMPTY_MESSAGE', message: 'DLT message content must not be empty.' }],
    };
  }

  const tokenMatches = trimmed.match(/#[A-Za-z0-9_]+#/g) ?? [];
  const lowerTokens = new Set<string>();
  for (const token of tokenMatches) {
    const lower = token.toLowerCase();
    if (!DLT_ALLOWED_TOKENS.has(lower)) {
      errors.push({
        code: 'UNKNOWN_TOKEN',
        message: `Unsupported DLT placeholder "${token}". Allowed placeholders: #url#, #cbn#, #var#.`,
      });
    } else if (token !== lower) {
      errors.push({
        code: 'MALFORMED_TOKEN',
        message: `DLT placeholder "${token}" must be lowercase (${lower}).`,
      });
    } else {
      lowerTokens.add(lower);
    }
  }

  const malformedPattern = /#(?:url|cbn|var)(?!#)|#(?:url|cbn|var)#(?=[A-Za-z0-9_])/gi;
  const malformedMatches = trimmed.match(malformedPattern) ?? [];
  for (const match of malformedMatches) {
    errors.push({
      code: 'MALFORMED_TOKEN',
      message: `Malformed DLT placeholder near "${match}". Placeholders must be delimited with # on both sides.`,
    });
  }

  let hasLockedToken = false;
  for (const token of lowerTokens) {
    if (DLT_LOCKED_TOKENS.has(token)) {
      hasLockedToken = true;
    }
  }
  if (!hasLockedToken) {
    errors.push({
      code: 'MISSING_LOCKED_TOKEN',
      message: 'DLT content must include at least one locked token: #url# or #cbn#.',
    });
  }

  const stripped = trimmed.replace(/#(?:url|cbn|var)#/g, ' ');
  if (RAW_URL_PATTERN.test(stripped)) {
    errors.push({
      code: 'RAW_URL_NOT_ALLOWED',
      message: 'Raw URLs are not allowed in DLT content. Use the #url# placeholder.',
    });
  }
  if (RAW_PHONE_PATTERN.test(stripped)) {
    errors.push({
      code: 'RAW_PHONE_NOT_ALLOWED',
      message: 'Raw phone numbers are not allowed in DLT content. Use the #cbn# placeholder.',
    });
  }

  return { valid: errors.length === 0, errors };
}

export function isValidDltContent(text: string): boolean {
  return validateDltContent(text).valid;
}

export const DEFAULT_CALLING_WINDOW = { start: '09:00', end: '21:00' } as const;

export interface CallingWindow {
  start: string;
  end: string;
}

const IST_TIME_ZONE = 'Asia/Kolkata';
const CLOCK_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parseClockMinutes(value: string, label: string): number {
  const match = CLOCK_PATTERN.exec(value);
  if (!match) {
    throw new RangeError(`${label} must be in HH:mm 24-hour format`);
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours * 60 + minutes;
}

export function getIstMinutes(now: Date): number {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new RangeError('A valid Date is required');
  }
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(now);
  let hour = NaN;
  let minute = NaN;
  for (const part of parts) {
    if (part.type === 'hour') {
      hour = Number(part.value);
    } else if (part.type === 'minute') {
      minute = Number(part.value);
    }
  }
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    throw new Error('Failed to resolve IST clock time');
  }
  return hour * 60 + minute;
}

export function isWithinCallingHours(
  now: Date = new Date(),
  window: Partial<CallingWindow> = {},
): boolean {
  const start = parseClockMinutes(window.start ?? DEFAULT_CALLING_WINDOW.start, 'start');
  const end = parseClockMinutes(window.end ?? DEFAULT_CALLING_WINDOW.end, 'end');
  const current = getIstMinutes(now);
  if (start === end) {
    return true;
  }
  if (start < end) {
    return current >= start && current < end;
  }
  return current >= start || current < end;
}

export const WHATSAPP_CSW_HOURS = 24;
const WHATSAPP_CSW_MS = WHATSAPP_CSW_HOURS * 60 * 60 * 1000;

export interface WhatsAppCswState {
  open: boolean;
  requiresTemplate: boolean;
  expiresAt: string | null;
  remainingMs: number;
}

export function getWhatsAppCswState(
  lastInboundAt: string | Date | null | undefined,
  now: Date = new Date(),
): WhatsAppCswState {
  const nowMs = now.getTime();
  let lastMs: number | null = null;
  if (lastInboundAt instanceof Date) {
    lastMs = lastInboundAt.getTime();
  } else if (typeof lastInboundAt === 'string') {
    lastMs = Date.parse(lastInboundAt);
  }

  if (lastMs === null || !Number.isFinite(lastMs) || !Number.isFinite(nowMs)) {
    return { open: false, requiresTemplate: true, expiresAt: null, remainingMs: 0 };
  }

  const expiresMs = lastMs + WHATSAPP_CSW_MS;
  const remainingMs = Math.max(0, expiresMs - nowMs);
  const open = remainingMs > 0;

  return {
    open,
    requiresTemplate: !open,
    expiresAt: new Date(expiresMs).toISOString(),
    remainingMs,
  };
}

export function isWhatsAppCswOpen(
  lastInboundAt: string | Date | null | undefined,
  now: Date = new Date(),
): boolean {
  return getWhatsAppCswState(lastInboundAt, now).open;
}
