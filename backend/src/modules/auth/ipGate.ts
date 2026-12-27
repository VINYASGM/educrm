import { isIP } from 'node:net';
import type { SecurityPostureState } from '../../types/identity.js';

function normalizeIp(raw: string): { ip: string; family: 4 | 6 } | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.toLowerCase().startsWith('::ffff:')) {
    const mapped = trimmed.slice(7);
    if (isIP(mapped) === 4) {
      return { ip: mapped, family: 4 };
    }
  }
  const family = isIP(trimmed);
  if (family === 4 || family === 6) {
    return { ip: trimmed, family };
  }
  return null;
}

function ipv4ToBigInt(ip: string): bigint {
  const parts = ip.split('.').map(Number);
  return parts.reduce((acc, octet) => (acc << 8n) + BigInt(octet), 0n);
}

function expandIpv6(ip: string): bigint {
  const [head = '', tail = ''] = ip.split('::');
  const headParts = head === '' ? [] : head.split(':');
  const tailParts = tail === '' ? [] : tail.split(':');
  const missing = 8 - headParts.length - tailParts.length;
  const full = ip.includes('::')
    ? [...headParts, ...Array<string>(Math.max(0, missing)).fill('0'), ...tailParts]
    : headParts;
  return full.reduce((acc, group) => (acc << 16n) + BigInt(parseInt(group || '0', 16)), 0n);
}

function ipToBigInt(ip: string, family: 4 | 6): bigint {
  return family === 4 ? ipv4ToBigInt(ip) : expandIpv6(ip);
}

export function isIpInCidr(rawIp: string, rawCidr: string): boolean {
  const ip = normalizeIp(rawIp);
  if (ip === null) {
    return false;
  }
  const parts = rawCidr.trim().split('/');
  if (parts.length > 2) {
    return false;
  }
  const network = normalizeIp(parts[0] ?? '');
  if (network === null || network.family !== ip.family) {
    return false;
  }

  const maxBits = ip.family === 4 ? 32 : 128;
  let prefixBits = maxBits;
  if (parts[1] !== undefined) {
    if (!/^\d{1,3}$/.test(parts[1])) {
      return false;
    }
    prefixBits = Number(parts[1]);
    if (prefixBits < 0 || prefixBits > maxBits) {
      return false;
    }
  }
  if (prefixBits === 0) {
    return true;
  }

  const shift = BigInt(maxBits - prefixBits);
  return (ipToBigInt(ip.ip, ip.family) >> shift) === (ipToBigInt(network.ip, network.family) >> shift);
}

export interface IpGateInput {
  ip: string;
  allowlist: readonly string[];
  hasActiveFailover: boolean;
}

export interface IpGateResult {
  allowed: boolean;
  postureState: SecurityPostureState;
  reason: 'allowlisted' | 'emergency_failover' | 'ip_not_allowlisted';
}

export function evaluateIpGate(input: IpGateInput): IpGateResult {
  if (input.allowlist.some((cidr) => isIpInCidr(input.ip, cidr))) {
    return { allowed: true, postureState: 'verified', reason: 'allowlisted' };
  }
  if (input.hasActiveFailover) {
    return { allowed: true, postureState: 'failover', reason: 'emergency_failover' };
  }
  return { allowed: false, postureState: 'blocked', reason: 'ip_not_allowlisted' };
}
