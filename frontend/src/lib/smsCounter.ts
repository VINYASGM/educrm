export interface SmsCountResult {
  encoding: 'GSM-7' | 'Unicode';
  chars: number;
  perPart: number;
  parts: number;
  remainingInPart: number;
  hasLockedTokens: boolean;
}

// Standard GSM-7 basic character check (ASCII subset commonly used in DLT SMS)
const GSM7_REGEX = /^[\x0A\x0D\x20-\x7E£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ€]*$/;

export function countSmsSegments(text: string): SmsCountResult {
  const chars = text.length;
  const isGsm7 = GSM7_REGEX.test(text);
  const encoding: 'GSM-7' | 'Unicode' = isGsm7 ? 'GSM-7' : 'Unicode';

  const singleLimit = isGsm7 ? 160 : 70;
  const multiLimit = isGsm7 ? 153 : 67;

  if (chars === 0) {
    return {
      encoding,
      chars: 0,
      perPart: singleLimit,
      parts: 0,
      remainingInPart: singleLimit,
      hasLockedTokens: false,
    };
  }

  const parts = chars <= singleLimit ? 1 : Math.ceil(chars / multiLimit);
  const perPart = parts === 1 ? singleLimit : multiLimit;
  const remainingInPart = parts * perPart - chars;
  const hasLockedTokens = /#(?:url|cbn|var)#/i.test(text);

  return {
    encoding,
    chars,
    perPart,
    parts,
    remainingInPart,
    hasLockedTokens,
  };
}
