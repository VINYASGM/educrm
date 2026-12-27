import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { Pool as PgPool } from 'pg';
import { loadDotEnv, loadEnv } from '../config/env.js';
import {
  computeBlindIndex,
  encryptPii,
  type EncryptionKeyring,
  type KeyMaterial,
} from '../lib/crypto.js';
import { maskEmail, maskGovtId, maskPhone } from '../lib/masking.js';
import {
  computeAuditEntryHash,
  GENESIS_AUDIT_HASH,
} from '../modules/audit/auditService.js';
import type { AdmissionStage, AuditAction, ChannelType, LeadSource } from '../types/domain.js';
import type { UserRole } from '../types/identity.js';
import { resolveMigrationUrl } from './migrate.js';
import { withTenantTx } from './neonClient.js';

const { Pool } = pg;

export { GENESIS_AUDIT_HASH };

const MS_PER_MIN = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

function deterministicUuid(namespace: string, key: string): string {
  const hash = createHash('sha256').update(`educrm:${namespace}:${key}`, 'utf8').digest('hex');
  const timeLow = hash.slice(0, 8);
  const timeMid = hash.slice(8, 12);
  const timeHi = `4${hash.slice(13, 16)}`;
  const variantNibble = ((parseInt(hash[16] ?? '8', 16) & 0x3) | 0x8).toString(16);
  const clockSeq = `${variantNibble}${hash.slice(17, 20)}`;
  const node = hash.slice(20, 32);
  return `${timeLow}-${timeMid}-${timeHi}-${clockSeq}-${node}`;
}

export interface SeedDatasetInput {
  tenantId: string;
  keyring: EncryptionKeyring;
  hmacKey: KeyMaterial;
  now?: Date;
}

export interface SeedSummary {
  tenantId: string;
  users: number;
  devices: number;
  leads: number;
  piiVault: number;
  households: number;
  docChecklist: number;
  knowledgeSnippets: number;
  consentRecords: number;
  leadAttributions: number;
  channelEvents: number;
  waTemplates: number;
  dltTemplates: number;
  calendarSlots: number;
  dpdpLedger: number;
  suppressionBlocklist: number;
  uebaAlerts: number;
  auditLog: number;
}

const SHARED_SNIPPETS = [
  {
    key: 'sn-1',
    title: 'Online MBA Fee & EMI Structure',
    programme: 'Online MBA',
    body: 'Total programme fee is ₹1,48,000 across 4 semesters (₹37,000/sem). No-cost EMI options start from ₹6,167/month with UGC-DEB recognized degree parity.',
    sourceLabel: 'Approved Fee Master FY26–27',
    lastVerified: '2026-12-18',
    verifiedByHuman: true,
  },
  {
    key: 'sn-2',
    title: 'UGC-DEB & NAAC Accreditation Link',
    programme: 'All Online Degrees',
    body: 'Our online degrees hold UGC-DEB entitlement and NAAC A+ accreditation. You can verify the institution listing on the official DEB portal before paying.',
    sourceLabel: 'Compliance Brochure Vault v4.2',
    lastVerified: '2026-12-20',
    verifiedByHuman: true,
  },
  {
    key: 'sn-3',
    title: 'B.Tech Scholarship Eligibility',
    programme: 'B.Tech CSE',
    body: 'Merit scholarships cover 15%–40% of Year-1 tuition based on Class 12 PCM aggregate or JEE Main percentile. Final slab confirmed upon document verification.',
    sourceLabel: 'Admissions Policy Circular 12',
    lastVerified: '2026-12-12',
    verifiedByHuman: true,
  },
] as const;

interface LeadFixture {
  token: string;
  displayName: string;
  programme: string;
  campus: string;
  language: 'English' | 'Hindi' | 'Kannada' | 'Tamil' | 'Hinglish';
  source: LeadSource;
  stage: AdmissionStage;
  ownerCode: string;
  rawPhone: string;
  altPhone?: string;
  rawEmail: string;
  rawApaar?: string;
  lastChannel: Exclude<ChannelType, 'internal_note' | 'system'>;
  lastActivityOffsetMs: number;
  slaDueOffsetMs?: number;
  slaBreached: boolean;
  missedCall: boolean;
  waWindowOffsetMs: number;
  lifecycleState: 'active' | 'quarantined' | 'purged';
  consent: {
    enquiry: boolean;
    promo: boolean;
    recording: boolean;
    isMinor: boolean;
    optedOut: boolean;
    noticeVersion: string;
    updatedOffsetMs: number;
  };
  household: ReadonlyArray<{
    memberToken: string;
    memberName: string;
    relation: 'Student' | 'Parent / Guardian' | 'Sibling';
    rawPhone: string;
    programme: string;
    stage: AdmissionStage;
  }>;
  docs: ReadonlyArray<{
    label: string;
    status: 'verified' | 'pending' | 'missing';
    uploadedOffsetMs?: number;
    previewNote: string;
  }>;
  spendInr: string;
}

const LEAD_FIXTURES: readonly LeadFixture[] = [
  {
    token: 'tok_8f2a9c',
    displayName: 'Aarav Kulkarni',
    programme: 'Online MBA — Business Analytics',
    campus: 'Bengaluru (Online)',
    language: 'Hinglish',
    source: 'Meta Ads',
    stage: 'counselling_done',
    ownerCode: 'usr_riya',
    rawPhone: '+919000004821',
    altPhone: '+919000001904',
    rawEmail: 'aarav.demo@gmail.com',
    rawApaar: '999900001192',
    lastChannel: 'whatsapp',
    lastActivityOffsetMs: -14 * MS_PER_MIN,
    slaDueOffsetMs: 42 * MS_PER_MIN,
    slaBreached: false,
    missedCall: false,
    waWindowOffsetMs: 78 * MS_PER_MIN,
    lifecycleState: 'active',
    consent: {
      enquiry: true,
      promo: true,
      recording: true,
      isMinor: false,
      optedOut: false,
      noticeVersion: 'DPDP-R3 v2.1 (EN/HI)',
      updatedOffsetMs: -26 * MS_PER_HOUR,
    },
    household: [
      {
        memberToken: 'tok_8f2a9c',
        memberName: 'Aarav Kulkarni',
        relation: 'Student',
        rawPhone: '+919000004821',
        programme: 'Online MBA — Business Analytics',
        stage: 'counselling_done',
      },
      {
        memberToken: 'tok_8f2a9p',
        memberName: 'Rajesh Kulkarni',
        relation: 'Parent / Guardian',
        rawPhone: '+919000001904',
        programme: 'Fee Co-Signer',
        stage: 'counselling_done',
      },
    ],
    docs: [
      { label: 'UG Consolidated Marksheet', status: 'verified', uploadedOffsetMs: -18 * MS_PER_HOUR, previewNote: 'Verified against DigiLocker hash.' },
      { label: 'Government ID Proof', status: 'pending', uploadedOffsetMs: -4 * MS_PER_HOUR, previewNote: 'Watermarked preview only. Masked ID.' },
      { label: 'Work Experience Letter', status: 'missing', previewNote: 'Optional for fast-track analytics cohort.' },
    ],
    spendInr: '420.00',
  },
  {
    token: 'tok_3d71be',
    displayName: 'Ananya Nair',
    programme: 'B.Tech CSE — AI & Systems',
    campus: 'Pune Main Campus',
    language: 'English',
    source: 'Missed Call',
    stage: 'new',
    ownerCode: 'usr_riya',
    rawPhone: '+919000007310',
    rawEmail: 'ananya.demo@outlook.com',
    lastChannel: 'voice',
    lastActivityOffsetMs: -6 * MS_PER_MIN,
    slaDueOffsetMs: 14 * MS_PER_MIN,
    slaBreached: false,
    missedCall: true,
    waWindowOffsetMs: 19 * MS_PER_HOUR,
    lifecycleState: 'active',
    consent: {
      enquiry: true,
      promo: false,
      recording: true,
      isMinor: true,
      optedOut: false,
      noticeVersion: 'DPDP-R3 v2.1 (EN)',
      updatedOffsetMs: -35 * MS_PER_MIN,
    },
    household: [
      {
        memberToken: 'tok_3d71be',
        memberName: 'Ananya Nair',
        relation: 'Student',
        rawPhone: '+919000007310',
        programme: 'B.Tech CSE — AI & Systems',
        stage: 'new',
      },
      {
        memberToken: 'tok_3d71bp',
        memberName: 'Meenakshi Nair',
        relation: 'Parent / Guardian',
        rawPhone: '+919000002248',
        programme: 'Rule 10 Parental Consent Contact',
        stage: 'new',
      },
    ],
    docs: [
      { label: 'Class 12 Pre-Board / Result', status: 'missing', previewNote: 'Required for scholarship slab check.' },
      { label: 'Parental Consent Acknowledgement', status: 'pending', previewNote: 'Rule 10 verifiable parent token required (<18).' },
    ],
    spendInr: '90.00',
  },
  {
    token: 'tok_9c44df',
    displayName: 'प्रिया देशमुख (Priya Deshmukh)',
    programme: 'M.Sc Data Science & Applied Statistics',
    campus: 'Mumbai (Hybrid)',
    language: 'Hindi',
    source: 'Shiksha',
    stage: 'shortlisted',
    ownerCode: 'usr_riya',
    rawPhone: '+919000006052',
    rawEmail: 'priya.demo@yahoo.in',
    lastChannel: 'whatsapp',
    lastActivityOffsetMs: -28 * MS_PER_HOUR,
    slaDueOffsetMs: -2 * MS_PER_HOUR,
    slaBreached: true,
    missedCall: false,
    waWindowOffsetMs: -4 * MS_PER_HOUR,
    lifecycleState: 'active',
    consent: {
      enquiry: true,
      promo: true,
      recording: true,
      isMinor: false,
      optedOut: false,
      noticeVersion: 'DPDP-R3 v2.1 (HI)',
      updatedOffsetMs: -48 * MS_PER_HOUR,
    },
    household: [],
    docs: [
      { label: 'B.Sc / B.Tech Transcripts', status: 'verified', uploadedOffsetMs: -30 * MS_PER_HOUR, previewNote: '74% aggregate verified.' },
      { label: 'Statement of Purpose', status: 'missing', previewNote: '1-page SOP optional for hybrid intake.' },
    ],
    spendInr: '500.00',
  },
  {
    token: 'tok_5a10ef',
    displayName: 'Karthik Subramanian',
    programme: 'Online MCA — Cloud Infrastructure & Security Engineering',
    campus: 'Chennai (Online)',
    language: 'Tamil',
    source: 'Google Ads',
    stage: 'application_started',
    ownerCode: 'usr_riya',
    rawPhone: '+919000009914',
    altPhone: '+919000009915',
    rawEmail: 'karthik.demo@gmail.com',
    lastChannel: 'email',
    lastActivityOffsetMs: -5 * MS_PER_HOUR,
    slaDueOffsetMs: 4 * MS_PER_HOUR,
    slaBreached: false,
    missedCall: false,
    waWindowOffsetMs: 104 * MS_PER_MIN,
    lifecycleState: 'active',
    consent: {
      enquiry: true,
      promo: false,
      recording: true,
      isMinor: false,
      optedOut: false,
      noticeVersion: 'DPDP-R3 v2.1 (TA/EN)',
      updatedOffsetMs: -72 * MS_PER_HOUR,
    },
    household: [],
    docs: [
      { label: 'BCA Provisional Certificate', status: 'verified', uploadedOffsetMs: -12 * MS_PER_HOUR, previewNote: 'Provisional verified.' },
      { label: 'Passport Photo', status: 'verified', uploadedOffsetMs: -12 * MS_PER_HOUR, previewNote: 'Approved for ID card.' },
      { label: 'Fee Receipt / Loan Sanction', status: 'pending', previewNote: 'Awaiting NBFC auto-debit confirmation.' },
    ],
    spendInr: '620.00',
  },
  {
    token: 'tok_1b82aa',
    displayName: 'Siddharth Rao',
    programme: 'Study Abroad — M.S. CS (Germany & Ireland Track)',
    campus: 'Hyderabad Desk',
    language: 'English',
    source: 'Walk-In QR',
    stage: 'docs_verified',
    ownerCode: 'usr_kavya',
    rawPhone: '+919000003419',
    rawEmail: 'siddharth.demo@gmail.com',
    lastChannel: 'walk_in',
    lastActivityOffsetMs: -9 * MS_PER_HOUR,
    slaBreached: false,
    missedCall: false,
    waWindowOffsetMs: 11 * MS_PER_HOUR,
    lifecycleState: 'active',
    consent: {
      enquiry: true,
      promo: true,
      recording: true,
      isMinor: false,
      optedOut: false,
      noticeVersion: 'DPDP-R3 v2.1 (EN)',
      updatedOffsetMs: -10 * MS_PER_HOUR,
    },
    household: [],
    docs: [
      { label: 'IELTS Score Report (7.5)', status: 'verified', uploadedOffsetMs: -9 * MS_PER_HOUR, previewNote: 'Checked via test centre code.' },
      { label: 'APS Pre-Check Checklist', status: 'verified', uploadedOffsetMs: -8 * MS_PER_HOUR, previewNote: 'Ready for portal filing.' },
    ],
    spendInr: '185.00',
  },
  {
    token: 'tok_6f09cc',
    displayName: 'Megha Chatterjee',
    programme: 'PGDM — Finance & Risk Management',
    campus: 'Kolkata (Hybrid)',
    language: 'English',
    source: 'Collegedunia',
    stage: 'contacted',
    ownerCode: 'usr_kavya',
    rawPhone: '+919000005528',
    rawEmail: 'megha.demo@gmail.com',
    lastChannel: 'sms',
    lastActivityOffsetMs: -51 * MS_PER_HOUR,
    slaBreached: true,
    missedCall: false,
    waWindowOffsetMs: -20 * MS_PER_HOUR,
    lifecycleState: 'active',
    consent: {
      enquiry: true,
      promo: false,
      recording: false,
      isMinor: false,
      optedOut: false,
      noticeVersion: 'DPDP-R3 v2.1 (EN)',
      updatedOffsetMs: -60 * MS_PER_HOUR,
    },
    household: [],
    docs: [],
    spendInr: '575.00',
  },
  {
    token: 'tok_4e55bb',
    displayName: 'Rohan Malhotra',
    programme: 'BBA — Digital Entrepreneurship',
    campus: 'Delhi NCR',
    language: 'Hinglish',
    source: 'Website Chat',
    stage: 'fee_applied',
    ownerCode: 'usr_dev',
    rawPhone: '+919000008076',
    altPhone: '+919000008077',
    rawEmail: 'rohan.demo@icloud.com',
    lastChannel: 'video',
    lastActivityOffsetMs: -3 * MS_PER_HOUR,
    slaBreached: false,
    missedCall: false,
    waWindowOffsetMs: 16 * MS_PER_HOUR,
    lifecycleState: 'active',
    consent: {
      enquiry: true,
      promo: true,
      recording: true,
      isMinor: false,
      optedOut: false,
      noticeVersion: 'DPDP-R3 v2.1 (EN/HI)',
      updatedOffsetMs: -120 * MS_PER_HOUR,
    },
    household: [],
    docs: [
      { label: 'Class 12 Final Marksheet', status: 'verified', uploadedOffsetMs: -40 * MS_PER_HOUR, previewNote: 'Verified.' },
    ],
    spendInr: '0.00',
  },
  {
    token: 'tok_7a31dd',
    displayName: 'Nikhil Verma',
    programme: 'Online MBA — Healthcare Management',
    campus: 'Bengaluru (Online)',
    language: 'Hindi',
    source: 'Meta Ads',
    stage: 'enrolled',
    ownerCode: 'usr_riya',
    rawPhone: '+919000001209',
    rawEmail: 'nikhil.demo@gmail.com',
    lastChannel: 'email',
    lastActivityOffsetMs: -64 * MS_PER_HOUR,
    slaBreached: false,
    missedCall: false,
    waWindowOffsetMs: 24 * MS_PER_HOUR,
    lifecycleState: 'active',
    consent: {
      enquiry: true,
      promo: true,
      recording: true,
      isMinor: false,
      optedOut: false,
      noticeVersion: 'DPDP-R3 v2.1 (HI)',
      updatedOffsetMs: -200 * MS_PER_HOUR,
    },
    household: [],
    docs: [
      { label: 'Admission Confirmation Receipt', status: 'verified', uploadedOffsetMs: -64 * MS_PER_HOUR, previewNote: 'Seat confirmed — Batch Jan 2027.' },
    ],
    spendInr: '410.00',
  },
  {
    token: 'tok_2c90ee',
    displayName: 'Venkatraman Iyer',
    programme: 'Executive Certificate — Supply Chain Analytics',
    campus: 'Chennai (Online)',
    language: 'English',
    source: 'Google Ads',
    stage: 'lost',
    ownerCode: 'usr_dev',
    rawPhone: '+919000004490',
    rawEmail: 'venkat.demo@gmail.com',
    lastChannel: 'sms',
    lastActivityOffsetMs: -74 * MS_PER_HOUR,
    slaBreached: false,
    missedCall: false,
    waWindowOffsetMs: -24 * MS_PER_HOUR,
    lifecycleState: 'quarantined',
    consent: {
      enquiry: true,
      promo: false,
      recording: false,
      isMinor: false,
      optedOut: true,
      noticeVersion: 'DPDP-R3 v2.1 (EN)',
      updatedOffsetMs: -22 * MS_PER_HOUR,
    },
    household: [],
    docs: [],
    spendInr: '615.00',
  },
];

export function buildSeedDataset(input: SeedDatasetInput) {
  const { tenantId, keyring, hmacKey } = input;
  const now = input.now ?? new Date();
  const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
  const id = (ns: string, key: string) => deterministicUuid(`${tenantId}:${ns}`, key);

  const tenant = {
    id: tenantId,
    name: 'EduCRM Demo University',
    region: 'ap-southeast-1',
    officeIpCidrs: ['0.0.0.0/0'],
    callingWindowStart: '09:00',
    callingWindowEnd: '21:00',
    slaConfig: { firstResponseMin: 15, stuckWarningHours: 24, stuckEscalationHours: 48 },
    isDemoData: true,
  };

  const userDefinitions: Array<{
    code: string;
    name: string;
    role: UserRole;
    pod: string | null;
    workstationLabel: string;
    buddyCode?: string;
    capacityCap: number;
  }> = [
    { code: 'usr_riya', name: 'Riya Sharma', role: 'counsellor', pod: 'Pod A', workstationLabel: 'BLR-DESK-14', capacityCap: 60 },
    { code: 'usr_kavya', name: 'Kavya Iyer', role: 'counsellor', pod: 'Pod A', workstationLabel: 'BLR-DESK-08', capacityCap: 60 },
    { code: 'usr_dev', name: 'Devika Menon', role: 'counsellor', pod: 'Pod A', workstationLabel: 'BLR-DESK-11', capacityCap: 60 },
    { code: 'usr_samarth', name: 'Samarth Rao', role: 'counsellor', pod: 'Pod A', workstationLabel: 'BLR-DESK-12', buddyCode: 'usr_riya', capacityCap: 60 },
    { code: 'usr_vikram', name: 'Vikram Nair', role: 'team_lead', pod: 'Pod A', workstationLabel: 'BLR-LEAD-02', capacityCap: 40 },
    { code: 'usr_manager', name: 'Anjali Menon', role: 'manager', pod: null, workstationLabel: 'BLR-MGR-01', capacityCap: 20 },
    { code: 'usr_arjun', name: 'Arjun Verma', role: 'dpo', pod: null, workstationLabel: 'BLR-SEC-01', capacityCap: 20 },
  ];

  const userIdByCode = new Map<string, string>();
  for (const user of userDefinitions) {
    userIdByCode.set(user.code, id('user', user.code));
  }

  const users = userDefinitions.map((user) => ({
    id: userIdByCode.get(user.code) as string,
    tenantId,
    code: user.code,
    name: user.name,
    role: user.role,
    pod: user.pod,
    workstationLabel: user.workstationLabel,
    isActive: true,
    buddyUserId: user.buddyCode ? (userIdByCode.get(user.buddyCode) ?? null) : null,
    capacityCap: user.capacityCap,
  }));

  const devices = [
    {
      id: id('device', 'dev-01'),
      tenantId,
      userId: userIdByCode.get('usr_riya') ?? null,
      label: 'BLR-DESK-14 (Latitude 5420)',
      passkeyType: 'Hardware WebAuthn' as const,
      ipMasked: '103.21.•••.42',
      lastSeenAt: at(-1 * MS_PER_MIN),
      status: 'active' as const,
    },
    {
      id: id('device', 'dev-02'),
      tenantId,
      userId: userIdByCode.get('usr_kavya') ?? null,
      label: 'BLR-DESK-08 (ThinkPad E14)',
      passkeyType: 'Hardware WebAuthn' as const,
      ipMasked: '103.21.•••.42',
      lastSeenAt: at(-4 * MS_PER_MIN),
      status: 'active' as const,
    },
    {
      id: id('device', 'dev-03'),
      tenantId,
      userId: userIdByCode.get('usr_vikram') ?? null,
      label: 'BLR-LEAD-02 (MacBook Air)',
      passkeyType: 'Platform TPM' as const,
      ipMasked: '49.207.•••.18',
      lastSeenAt: at(-2 * MS_PER_MIN),
      status: 'active' as const,
    },
    {
      id: id('device', 'dev-04'),
      tenantId,
      userId: null,
      label: 'BLR-DESK-19 (Shared Kiosk)',
      passkeyType: 'Hardware WebAuthn' as const,
      ipMasked: '103.21.•••.42',
      lastSeenAt: at(-19 * MS_PER_HOUR),
      status: 'revoked' as const,
    },
  ];

  const leadIdByToken = new Map<string, string>();
  const leads: Array<{
    id: string;
    tenantId: string;
    token: string;
    displayName: string;
    programme: string;
    campus: string;
    language: LeadFixture['language'];
    source: LeadSource;
    stage: AdmissionStage;
    ownerId: string;
    maskedPhone: string;
    maskedEmail: string;
    maskedGovtId: string | null;
    phoneLast4Hint: string;
    hasAlternateContact: boolean;
    alternateCount: number;
    lastChannel: LeadFixture['lastChannel'];
    lastActivityAt: Date;
    slaDueAt: Date | null;
    slaBreached: boolean;
    missedCall: boolean;
    waWindowExpiresAt: Date;
    lifecycleState: LeadFixture['lifecycleState'];
    version: number;
    isDemoData: boolean;
  }> = [];

  const piiVault: Array<{
    id: string;
    tenantId: string;
    leadId: string;
    kind: 'phone' | 'email' | 'govt_id';
    slot: string;
    keyVersion: string;
    ciphertext: string;
    blindHash: string;
    last4Hint: string | null;
  }> = [];

  const households: Array<{
    id: string;
    tenantId: string;
    leadId: string;
    memberToken: string;
    memberName: string;
    relation: 'Student' | 'Parent / Guardian' | 'Sibling';
    maskedPhone: string;
    programme: string;
    stage: AdmissionStage;
  }> = [];

  const docChecklist: Array<{
    id: string;
    tenantId: string;
    leadId: string;
    label: string;
    status: 'verified' | 'pending' | 'missing';
    uploadedAt: Date | null;
    previewNote: string;
    storageKey: string | null;
  }> = [];

  const consentRecords: Array<{
    id: string;
    tenantId: string;
    leadId: string;
    enquiry: boolean;
    promo: boolean;
    recording: boolean;
    isMinor: boolean;
    optedOut: boolean;
    noticeVersion: string;
    recordedAt: Date;
  }> = [];

  const leadAttributions: Array<{
    id: string;
    tenantId: string;
    leadId: string;
    source: LeadSource;
    campaign: string;
    medium: string;
    spendInr: string;
    capturedAt: Date;
  }> = [];

  for (const fixture of LEAD_FIXTURES) {
    const leadId = id('lead', fixture.token);
    leadIdByToken.set(fixture.token, leadId);

    const hasAlt = fixture.altPhone !== undefined;
    leads.push({
      id: leadId,
      tenantId,
      token: fixture.token,
      displayName: fixture.displayName,
      programme: fixture.programme,
      campus: fixture.campus,
      language: fixture.language,
      source: fixture.source,
      stage: fixture.stage,
      ownerId: userIdByCode.get(fixture.ownerCode) as string,
      maskedPhone: maskPhone(fixture.rawPhone),
      maskedEmail: maskEmail(fixture.rawEmail),
      maskedGovtId: fixture.rawApaar ? maskGovtId(fixture.rawApaar, 'apaar') : null,
      phoneLast4Hint: fixture.rawPhone.slice(-4),
      hasAlternateContact: hasAlt,
      alternateCount: hasAlt ? 1 : 0,
      lastChannel: fixture.lastChannel,
      lastActivityAt: at(fixture.lastActivityOffsetMs),
      slaDueAt: fixture.slaDueOffsetMs !== undefined ? at(fixture.slaDueOffsetMs) : null,
      slaBreached: fixture.slaBreached,
      missedCall: fixture.missedCall,
      waWindowExpiresAt: at(fixture.waWindowOffsetMs),
      lifecycleState: fixture.lifecycleState,
      version: 1,
      isDemoData: true,
    });

    const encPhone = encryptPii(fixture.rawPhone, keyring);
    piiVault.push({
      id: id('pii', `${fixture.token}:phone:primary`),
      tenantId,
      leadId,
      kind: 'phone',
      slot: 'primary',
      keyVersion: encPhone.keyVersion,
      ciphertext: encPhone.ciphertext,
      blindHash: computeBlindIndex('phone', fixture.rawPhone, hmacKey),
      last4Hint: fixture.rawPhone.slice(-4),
    });

    if (fixture.altPhone !== undefined) {
      const encAlt = encryptPii(fixture.altPhone, keyring);
      piiVault.push({
        id: id('pii', `${fixture.token}:phone:alt_1`),
        tenantId,
        leadId,
        kind: 'phone',
        slot: 'alt_1',
        keyVersion: encAlt.keyVersion,
        ciphertext: encAlt.ciphertext,
        blindHash: computeBlindIndex('phone', fixture.altPhone, hmacKey),
        last4Hint: fixture.altPhone.slice(-4),
      });
    }

    const encEmail = encryptPii(fixture.rawEmail, keyring);
    piiVault.push({
      id: id('pii', `${fixture.token}:email:primary`),
      tenantId,
      leadId,
      kind: 'email',
      slot: 'primary',
      keyVersion: encEmail.keyVersion,
      ciphertext: encEmail.ciphertext,
      blindHash: computeBlindIndex('email', fixture.rawEmail, hmacKey),
      last4Hint: null,
    });

    if (fixture.rawApaar !== undefined) {
      const encGovt = encryptPii(fixture.rawApaar, keyring);
      piiVault.push({
        id: id('pii', `${fixture.token}:govt_id:primary`),
        tenantId,
        leadId,
        kind: 'govt_id',
        slot: 'primary',
        keyVersion: encGovt.keyVersion,
        ciphertext: encGovt.ciphertext,
        blindHash: computeBlindIndex('govt_id', fixture.rawApaar, hmacKey),
        last4Hint: fixture.rawApaar.slice(-2),
      });
    }

    for (const member of fixture.household) {
      households.push({
        id: id('household', `${fixture.token}:${member.memberToken}`),
        tenantId,
        leadId,
        memberToken: member.memberToken,
        memberName: member.memberName,
        relation: member.relation,
        maskedPhone: maskPhone(member.rawPhone),
        programme: member.programme,
        stage: member.stage,
      });
    }

    for (const doc of fixture.docs) {
      docChecklist.push({
        id: id('doc', `${fixture.token}:${doc.label}`),
        tenantId,
        leadId,
        label: doc.label,
        status: doc.status,
        uploadedAt: doc.uploadedOffsetMs !== undefined ? at(doc.uploadedOffsetMs) : null,
        previewNote: doc.previewNote,
        storageKey: doc.uploadedOffsetMs !== undefined ? `sandbox/docs/${fixture.token}/${doc.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf` : null,
      });
    }

    consentRecords.push({
      id: id('consent', fixture.token),
      tenantId,
      leadId,
      enquiry: fixture.consent.enquiry,
      promo: fixture.consent.promo,
      recording: fixture.consent.recording,
      isMinor: fixture.consent.isMinor,
      optedOut: fixture.consent.optedOut,
      noticeVersion: fixture.consent.noticeVersion,
      recordedAt: at(fixture.consent.updatedOffsetMs),
    });

    leadAttributions.push({
      id: id('attribution', fixture.token),
      tenantId,
      leadId,
      source: fixture.source,
      campaign: 'demo-admissions-fy27',
      medium: fixture.source.toLowerCase().replace(/\s+/g, '_'),
      spendInr: fixture.spendInr,
      capturedAt: at(fixture.consent.updatedOffsetMs),
    });
  }

  const knowledgeSnippets = SHARED_SNIPPETS.map((snippet) => ({
    id: id('snippet', snippet.key),
    tenantId,
    title: snippet.title,
    programme: snippet.programme,
    body: snippet.body,
    sourceLabel: snippet.sourceLabel,
    lastVerified: snippet.lastVerified,
    verifiedByHuman: snippet.verifiedByHuman,
  }));

  const waTemplates = [
    {
      id: id('wa_tpl', 'wt-1'),
      tenantId,
      name: 'fee_brochure_followup_v3',
      category: 'Utility' as const,
      body: 'Namaste {{1}}, sharing the approved {{2}} fee breakdown and academic calendar you requested. Reply "CALL" to schedule a 10-minute counsellor walkthrough.',
      lastUsedAt: at(-4 * MS_PER_DAY),
    },
    {
      id: id('wa_tpl', 'wt-2'),
      tenantId,
      name: 'doc_checklist_reminder',
      category: 'Utility' as const,
      body: 'Hello {{1}}, your {{2}} application is pending mark-sheet verification. Reply here if you need help uploading securely via your applicant portal.',
      lastUsedAt: at(-11 * MS_PER_DAY),
    },
    {
      id: id('wa_tpl', 'wt-3'),
      tenantId,
      name: 'campus_visit_confirm_q4',
      category: 'Utility' as const,
      body: 'Hi {{1}}, your campus counselling slot for {{2}} is confirmed for {{3}}. Show this message at the admissions desk QR kiosk on arrival.',
      lastUsedAt: at(-76 * MS_PER_DAY),
    },
  ];

  const dltTemplates = [
    {
      id: id('dlt_tpl', 'dlt-1'),
      tenantId,
      header: 'EDUMRS',
      label: 'Callback Attempt Notice',
      body: 'EduCRM Admissions: We tried reaching you regarding your #var# enquiry. Request a preferred slot at #url# or call #cbn#. Reply STOP to opt out.',
    },
    {
      id: id('dlt_tpl', 'dlt-2'),
      tenantId,
      header: 'EDUMRS',
      label: 'Document Verification Alert',
      body: 'EduCRM: Pending docs for your #var# application. Upload securely at #url# before the cohort deadline. Helpdesk: #cbn#.',
    },
  ];

  const eventSeeds: Array<{
    key: string;
    leadToken: string;
    channel: ChannelType;
    direction: 'inbound' | 'outbound' | 'internal' | 'system';
    author: string;
    offsetMs: number;
    body: string;
    durationSec?: number;
    waStatus?: 'sent' | 'delivered' | 'read';
    meta?: string;
    mediaKey?: string;
  }> = [
    { key: 'ev-101', leadToken: 'tok_8f2a9c', channel: 'system', direction: 'system', author: 'EduCRM Gate', offsetMs: -26 * MS_PER_HOUR, body: 'Lead captured from Meta Ads · DPDP Rule 3 Notice v2.1 accepted · Dedupe hash verified clean.' },
    { key: 'ev-102', leadToken: 'tok_8f2a9c', channel: 'voice', direction: 'outbound', author: 'Riya Sharma', offsetMs: -20 * MS_PER_HOUR, body: 'Explained Business Analytics curriculum, weekend live-lab timing, and EMI break-up. Parent Rajesh Kulkarni wants confirmation of UGC-DEB recognition before paying token fee.', durationSec: 284, meta: 'WebRTC-PSTN · Masked Call', mediaKey: 'sandbox/audio/ev-102.wav' },
    { key: 'ev-103', leadToken: 'tok_8f2a9c', channel: 'internal_note', direction: 'internal', author: 'Riya Sharma', offsetMs: -19 * MS_PER_HOUR, body: 'Father prefers evening call around 7 PM IST. Share approved UGC-DEB portal verification snippet first—avoid calling between 1–4 PM.' },
    { key: 'ev-104', leadToken: 'tok_8f2a9c', channel: 'whatsapp', direction: 'inbound', author: 'Aarav Kulkarni', offsetMs: -14 * MS_PER_MIN, body: 'Hi Riya, thanks for the PDF. Ek chhota doubt tha — does the ₹6,167/mo EMI cover exam fee too, ya alag se hai?', waStatus: 'read' },
    { key: 'ev-105', leadToken: 'tok_8f2a9c', channel: 'email', direction: 'outbound', author: 'Riya Sharma', offsetMs: -5 * MS_PER_HOUR, body: 'Subject: Online MBA — UGC-DEB Entitlement & Fee Summary\nSent official brochure link from Approved Knowledge Vault (zero external attachments).' },
    { key: 'ev-201', leadToken: 'tok_3d71be', channel: 'voice', direction: 'inbound', author: 'Ananya Nair', offsetMs: -6 * MS_PER_MIN, body: 'Missed inbound call on admissions DID. Auto-routed to Focus Queue top priority (SLA 15 min).', meta: 'Missed Call · Auto-SMS Sent' },
    { key: 'ev-202', leadToken: 'tok_3d71be', channel: 'sms', direction: 'outbound', author: 'DLT Auto-Reply', offsetMs: -5 * MS_PER_MIN, body: 'EduCRM Admissions: Sorry we missed your call regarding B.Tech CSE. Your counsellor Riya will call back shortly.' },
    { key: 'ev-301', leadToken: 'tok_9c44df', channel: 'whatsapp', direction: 'outbound', author: 'Riya Sharma', offsetMs: -28 * MS_PER_HOUR, body: 'नमस्ते प्रिया जी, आपके M.Sc Data Science आवेदन के लिए SOP टिप्स भेज दिए हैं। 24 घंटे की WhatsApp विंडो समाप्त हो चुकी है — दोबारा संदेश के लिए template उपयोग करें।', waStatus: 'delivered' },
    { key: 'ev-401', leadToken: 'tok_5a10ef', channel: 'email', direction: 'inbound', author: 'Karthik Subramanian', offsetMs: -5 * MS_PER_HOUR, body: 'Uploaded BCA provisional certificate on the portal. Waiting for NBFC loan confirmation email.' },
    { key: 'ev-501', leadToken: 'tok_1b82aa', channel: 'walk_in', direction: 'inbound', author: 'Desk QR Kiosk', offsetMs: -9 * MS_PER_HOUR, body: 'Checked in at Hyderabad Campus Desk QR · DPDP Rule 3 EN notice signed · IELTS 7.5 noted.' },
    { key: 'ev-601', leadToken: 'tok_4e55bb', channel: 'video', direction: 'outbound', author: 'Devika Menon', offsetMs: -3 * MS_PER_HOUR, body: 'Browser video counselling demo completed (14 min). Parent joined from second tab; fee portal link issued.', durationSec: 840, meta: 'Browser Video · Audio Fallback Off' },
  ];

  const channelEvents = eventSeeds.map((ev) => ({
    id: id('event', ev.key),
    tenantId,
    leadId: leadIdByToken.get(ev.leadToken) as string,
    channel: ev.channel,
    direction: ev.direction,
    author: ev.author,
    body: ev.body,
    occurredAt: at(ev.offsetMs),
    durationSec: ev.durationSec ?? null,
    waStatus: ev.waStatus ?? null,
    meta: ev.meta ?? null,
    mediaKey: ev.mediaKey ?? null,
  }));

  const calendarSlots = [
    {
      id: id('calendar', 'cal-1'),
      tenantId,
      leadId: leadIdByToken.get('tok_8f2a9c') as string,
      ownerId: userIdByCode.get('usr_riya') as string,
      type: 'callback' as const,
      scheduledFor: at(95 * MS_PER_MIN),
      status: 'upcoming' as const,
    },
    {
      id: id('calendar', 'cal-2'),
      tenantId,
      leadId: leadIdByToken.get('tok_5a10ef') as string,
      ownerId: userIdByCode.get('usr_riya') as string,
      type: 'video_demo' as const,
      scheduledFor: at(3 * MS_PER_HOUR),
      status: 'upcoming' as const,
    },
    {
      id: id('calendar', 'cal-3'),
      tenantId,
      leadId: leadIdByToken.get('tok_1b82aa') as string,
      ownerId: userIdByCode.get('usr_kavya') as string,
      type: 'walk_in' as const,
      scheduledFor: at(22 * MS_PER_HOUR),
      status: 'upcoming' as const,
    },
  ];

  const dpdpLedger = [
    {
      id: id('dpdp', 'dp-1'),
      tenantId,
      leadId: leadIdByToken.get('tok_2c90ee') ?? null,
      leadToken: 'tok_2c90ee',
      subjectLabel: 'Venkatraman I. (+91 ••••••4490)',
      state: 'Quarantined' as const,
      requestType: 'Opt-Out Sync' as const,
      requestedAt: at(-22 * MS_PER_HOUR),
      slaDueAt: at(89 * MS_PER_DAY),
      purgeDueAt: new Date('2027-12-26T00:00:00.000Z'),
      suppressedHashCount: 2,
      purgedAt: null,
    },
    {
      id: id('dpdp', 'dp-2'),
      tenantId,
      leadId: leadIdByToken.get('tok_3d71be') ?? null,
      leadToken: 'tok_3d71be',
      subjectLabel: 'Ananya N. (<18 Minor)',
      state: 'Active' as const,
      requestType: 'Notice Issued' as const,
      requestedAt: at(-35 * MS_PER_MIN),
      slaDueAt: at(90 * MS_PER_DAY),
      purgeDueAt: new Date('2028-06-30T00:00:00.000Z'),
      suppressedHashCount: 0,
      purgedAt: null,
    },
    {
      id: id('dpdp', 'dp-3'),
      tenantId,
      leadId: null,
      leadToken: 'tok_0h81zz',
      subjectLabel: 'Archived Subject #0041',
      state: 'Purged' as const,
      requestType: 'Erasure (Sec 12)' as const,
      requestedAt: new Date('2026-08-01T00:00:00.000Z'),
      slaDueAt: new Date('2026-10-30T00:00:00.000Z'),
      purgeDueAt: new Date('2026-11-04T00:00:00.000Z'),
      suppressedHashCount: 1,
      purgedAt: new Date('2026-11-04T00:05:00.000Z'),
    },
  ];

  const suppressionBlocklist = [
    {
      id: id('suppression', 'tok_2c90ee:phone'),
      tenantId,
      blindHash: computeBlindIndex('phone', '+919000004490', hmacKey),
      reason: 'cross_channel_opt_out',
      sourceLeadToken: 'tok_2c90ee',
    },
    {
      id: id('suppression', 'tok_2c90ee:email'),
      tenantId,
      blindHash: computeBlindIndex('email', 'venkat.demo@gmail.com', hmacKey),
      reason: 'cross_channel_opt_out',
      sourceLeadToken: 'tok_2c90ee',
    },
    {
      id: id('suppression', 'tok_0h81zz:phone'),
      tenantId,
      blindHash: computeBlindIndex('phone', '+919000000041', hmacKey),
      reason: 'dpdp_erasure_sec12',
      sourceLeadToken: 'tok_0h81zz',
    },
  ];

  const uebaAlerts = [
    {
      id: id('ueba', 'ue-1'),
      tenantId,
      actorUserId: userIdByCode.get('usr_dev') ?? null,
      actorName: 'Devika Menon',
      workstationId: 'BLR-DESK-11',
      reason: 'Opened 38 distinct lead profiles in 6 minutes (baseline: 9 / 10 min).',
      viewRate: '38 views / 6 min',
      detectedAt: at(-18 * MS_PER_MIN),
      status: 'open' as const,
      frozenSessionId: null,
    },
  ];

  const rawAuditSeeds: Array<{
    key: string;
    actorUserId: string | null;
    actorName: string;
    actorRole: UserRole;
    workstationId: string;
    action: AuditAction;
    leadToken: string | null;
    summary: string;
    severity: 'info' | 'warn' | 'critical';
    occurredAt: Date;
  }> = [
    {
      key: 'aud-1',
      actorUserId: userIdByCode.get('usr_arjun') ?? null,
      actorName: 'Arjun Verma',
      actorRole: 'dpo',
      workstationId: 'BLR-SEC-01',
      action: 'CONSENT_OPTOUT_SYNCED',
      leadToken: 'tok_2c90ee',
      summary: 'Cross-channel opt-out synced (Voice/WA/SMS/Email) and hashed into suppression blocklist.',
      severity: 'info',
      occurredAt: at(-22 * MS_PER_MIN),
    },
    {
      key: 'aud-2',
      actorUserId: null,
      actorName: 'System UEBA',
      actorRole: 'manager',
      workstationId: 'BLR-DESK-11',
      action: 'EXPORT_DENIED',
      leadToken: null,
      summary: 'Bulk CSV export attempt blocked for Counsellor scope (zero-exfiltration policy).',
      severity: 'warn',
      occurredAt: at(-18 * MS_PER_MIN),
    },
    {
      key: 'aud-3',
      actorUserId: userIdByCode.get('usr_riya') ?? null,
      actorName: 'Riya Sharma',
      actorRole: 'counsellor',
      workstationId: 'BLR-DESK-14',
      action: 'LEAD_OPENED',
      leadToken: 'tok_8f2a9c',
      summary: 'Opened masked lead profile & timeline (tok_8f2a9c).',
      severity: 'info',
      occurredAt: at(-9 * MS_PER_MIN),
    },
  ];

  let prevHash = GENESIS_AUDIT_HASH;
  const auditLog = rawAuditSeeds.map((entry, index) => {
    const seq = index + 1;
    const entryHash = computeAuditEntryHash(prevHash, {
      tenantId,
      seq,
      actorUserId: entry.actorUserId,
      actorName: entry.actorName,
      actorRole: entry.actorRole,
      workstationId: entry.workstationId,
      action: entry.action,
      leadToken: entry.leadToken,
      summary: entry.summary,
      severity: entry.severity,
      occurredAt: entry.occurredAt,
    });
    const row = {
      id: id('audit', entry.key),
      tenantId,
      seq,
      actorUserId: entry.actorUserId,
      actorName: entry.actorName,
      actorRole: entry.actorRole,
      workstationId: entry.workstationId,
      action: entry.action,
      leadToken: entry.leadToken,
      summary: entry.summary,
      severity: entry.severity,
      prevHash,
      entryHash,
      occurredAt: entry.occurredAt,
    };
    prevHash = entryHash;
    return row;
  });

  return {
    tenant,
    users,
    devices,
    leads,
    piiVault,
    households,
    docChecklist,
    knowledgeSnippets,
    consentRecords,
    leadAttributions,
    channelEvents,
    waTemplates,
    dltTemplates,
    calendarSlots,
    dpdpLedger,
    suppressionBlocklist,
    uebaAlerts,
    auditLog,
  };
}

export async function seedDatabase(
  pool: Pick<PgPool, 'connect'>,
  input: SeedDatasetInput,
): Promise<SeedSummary> {
  const data = buildSeedDataset(input);

  await withTenantTx(pool, { tenantId: input.tenantId }, async (client) => {
    await client.query(
      `INSERT INTO tenants (id, name, region, office_ip_cidrs, calling_window_start, calling_window_end, sla_config, is_demo_data)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
       ON CONFLICT (id) DO NOTHING`,
      [
        data.tenant.id,
        data.tenant.name,
        data.tenant.region,
        data.tenant.officeIpCidrs,
        data.tenant.callingWindowStart,
        data.tenant.callingWindowEnd,
        JSON.stringify(data.tenant.slaConfig),
        data.tenant.isDemoData,
      ],
    );

    for (const user of data.users) {
      await client.query(
        `INSERT INTO users (id, tenant_id, code, name, role, pod, workstation_label, is_active, buddy_user_id, capacity_cap)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO NOTHING`,
        [
          user.id,
          user.tenantId,
          user.code,
          user.name,
          user.role,
          user.pod,
          user.workstationLabel,
          user.isActive,
          user.buddyUserId,
          user.capacityCap,
        ],
      );
    }

    for (const device of data.devices) {
      await client.query(
        `INSERT INTO devices (id, tenant_id, user_id, label, passkey_type, ip_masked, last_seen_at, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [
          device.id,
          device.tenantId,
          device.userId,
          device.label,
          device.passkeyType,
          device.ipMasked,
          device.lastSeenAt,
          device.status,
        ],
      );
    }

    for (const lead of data.leads) {
      await client.query(
        `INSERT INTO leads (
           id, tenant_id, token, display_name, programme, campus, language, source, stage,
           owner_id, masked_phone, masked_email, masked_govt_id, phone_last4_hint,
           has_alternate_contact, alternate_count, last_channel, last_activity_at,
           sla_due_at, sla_breached, missed_call, wa_window_expires_at, lifecycle_state,
           version, is_demo_data
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9,
           $10, $11, $12, $13, $14,
           $15, $16, $17, $18,
           $19, $20, $21, $22, $23,
           $24, $25
         )
         ON CONFLICT (id) DO NOTHING`,
        [
          lead.id,
          lead.tenantId,
          lead.token,
          lead.displayName,
          lead.programme,
          lead.campus,
          lead.language,
          lead.source,
          lead.stage,
          lead.ownerId,
          lead.maskedPhone,
          lead.maskedEmail,
          lead.maskedGovtId,
          lead.phoneLast4Hint,
          lead.hasAlternateContact,
          lead.alternateCount,
          lead.lastChannel,
          lead.lastActivityAt,
          lead.slaDueAt,
          lead.slaBreached,
          lead.missedCall,
          lead.waWindowExpiresAt,
          lead.lifecycleState,
          lead.version,
          lead.isDemoData,
        ],
      );
    }

    for (const pii of data.piiVault) {
      await client.query(
        `INSERT INTO pii_vault (id, tenant_id, lead_id, kind, slot, key_version, ciphertext, blind_hash, last4_hint)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [
          pii.id,
          pii.tenantId,
          pii.leadId,
          pii.kind,
          pii.slot,
          pii.keyVersion,
          pii.ciphertext,
          pii.blindHash,
          pii.last4Hint,
        ],
      );
    }

    for (const member of data.households) {
      await client.query(
        `INSERT INTO households (id, tenant_id, lead_id, member_token, member_name, relation, masked_phone, programme, stage)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [
          member.id,
          member.tenantId,
          member.leadId,
          member.memberToken,
          member.memberName,
          member.relation,
          member.maskedPhone,
          member.programme,
          member.stage,
        ],
      );
    }

    for (const doc of data.docChecklist) {
      await client.query(
        `INSERT INTO doc_checklist (id, tenant_id, lead_id, label, status, uploaded_at, preview_note, storage_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [
          doc.id,
          doc.tenantId,
          doc.leadId,
          doc.label,
          doc.status,
          doc.uploadedAt,
          doc.previewNote,
          doc.storageKey,
        ],
      );
    }

    for (const snippet of data.knowledgeSnippets) {
      await client.query(
        `INSERT INTO knowledge_snippets (id, tenant_id, title, programme, body, source_label, last_verified, verified_by_human)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [
          snippet.id,
          snippet.tenantId,
          snippet.title,
          snippet.programme,
          snippet.body,
          snippet.sourceLabel,
          snippet.lastVerified,
          snippet.verifiedByHuman,
        ],
      );
    }

    for (const consent of data.consentRecords) {
      await client.query(
        `INSERT INTO consent_records (id, tenant_id, lead_id, enquiry, promo, recording, is_minor, opted_out, notice_version, recorded_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO NOTHING`,
        [
          consent.id,
          consent.tenantId,
          consent.leadId,
          consent.enquiry,
          consent.promo,
          consent.recording,
          consent.isMinor,
          consent.optedOut,
          consent.noticeVersion,
          consent.recordedAt,
        ],
      );
    }

    for (const attr of data.leadAttributions) {
      await client.query(
        `INSERT INTO lead_attributions (id, tenant_id, lead_id, source, campaign, medium, spend_inr, captured_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [
          attr.id,
          attr.tenantId,
          attr.leadId,
          attr.source,
          attr.campaign,
          attr.medium,
          attr.spendInr,
          attr.capturedAt,
        ],
      );
    }

    for (const ev of data.channelEvents) {
      await client.query(
        `INSERT INTO channel_events (id, tenant_id, lead_id, channel, direction, author, body, occurred_at, duration_sec, wa_status, meta, media_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (id) DO NOTHING`,
        [
          ev.id,
          ev.tenantId,
          ev.leadId,
          ev.channel,
          ev.direction,
          ev.author,
          ev.body,
          ev.occurredAt,
          ev.durationSec,
          ev.waStatus,
          ev.meta,
          ev.mediaKey,
        ],
      );
    }

    for (const tpl of data.waTemplates) {
      await client.query(
        `INSERT INTO wa_templates (id, tenant_id, name, category, body, last_used_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [tpl.id, tpl.tenantId, tpl.name, tpl.category, tpl.body, tpl.lastUsedAt],
      );
    }

    for (const tpl of data.dltTemplates) {
      await client.query(
        `INSERT INTO dlt_templates (id, tenant_id, header, label, body)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [tpl.id, tpl.tenantId, tpl.header, tpl.label, tpl.body],
      );
    }

    for (const slot of data.calendarSlots) {
      await client.query(
        `INSERT INTO calendar_slots (id, tenant_id, lead_id, owner_id, type, scheduled_for, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [slot.id, slot.tenantId, slot.leadId, slot.ownerId, slot.type, slot.scheduledFor, slot.status],
      );
    }

    for (const row of data.dpdpLedger) {
      await client.query(
        `INSERT INTO dpdp_ledger (id, tenant_id, lead_id, lead_token, subject_label, state, request_type, requested_at, sla_due_at, purge_due_at, suppressed_hash_count, purged_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (id) DO NOTHING`,
        [
          row.id,
          row.tenantId,
          row.leadId,
          row.leadToken,
          row.subjectLabel,
          row.state,
          row.requestType,
          row.requestedAt,
          row.slaDueAt,
          row.purgeDueAt,
          row.suppressedHashCount,
          row.purgedAt,
        ],
      );
    }

    for (const entry of data.suppressionBlocklist) {
      await client.query(
        `INSERT INTO suppression_blocklist (id, tenant_id, blind_hash, reason, source_lead_token)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [entry.id, entry.tenantId, entry.blindHash, entry.reason, entry.sourceLeadToken],
      );
    }

    for (const alert of data.uebaAlerts) {
      await client.query(
        `INSERT INTO ueba_alerts (id, tenant_id, actor_user_id, actor_name, workstation_id, reason, view_rate, detected_at, status, frozen_session_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO NOTHING`,
        [
          alert.id,
          alert.tenantId,
          alert.actorUserId,
          alert.actorName,
          alert.workstationId,
          alert.reason,
          alert.viewRate,
          alert.detectedAt,
          alert.status,
          alert.frozenSessionId,
        ],
      );
    }

    for (const audit of data.auditLog) {
      await client.query(
        `INSERT INTO audit_log (id, tenant_id, seq, actor_user_id, actor_name, actor_role, workstation_id, action, lead_token, summary, severity, prev_hash, entry_hash, occurred_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         ON CONFLICT (tenant_id, seq) DO NOTHING`,
        [
          audit.id,
          audit.tenantId,
          audit.seq,
          audit.actorUserId,
          audit.actorName,
          audit.actorRole,
          audit.workstationId,
          audit.action,
          audit.leadToken,
          audit.summary,
          audit.severity,
          audit.prevHash,
          audit.entryHash,
          audit.occurredAt,
        ],
      );
    }
  });

  return {
    tenantId: input.tenantId,
    users: data.users.length,
    devices: data.devices.length,
    leads: data.leads.length,
    piiVault: data.piiVault.length,
    households: data.households.length,
    docChecklist: data.docChecklist.length,
    knowledgeSnippets: data.knowledgeSnippets.length,
    consentRecords: data.consentRecords.length,
    leadAttributions: data.leadAttributions.length,
    channelEvents: data.channelEvents.length,
    waTemplates: data.waTemplates.length,
    dltTemplates: data.dltTemplates.length,
    calendarSlots: data.calendarSlots.length,
    dpdpLedger: data.dpdpLedger.length,
    suppressionBlocklist: data.suppressionBlocklist.length,
    uebaAlerts: data.uebaAlerts.length,
    auditLog: data.auditLog.length,
  };
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) {
    return false;
  }
  const entryPath = resolve(entry);
  const modulePath = fileURLToPath(import.meta.url);
  return process.platform === 'win32'
    ? entryPath.toLowerCase() === modulePath.toLowerCase()
    : entryPath === modulePath;
}

async function main(): Promise<void> {
  try {
    loadDotEnv();
  } catch (error) {
    console.error(
      `Failed to load .env file: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
    process.exitCode = 1;
    return;
  }

  let env;
  try {
    env = loadEnv();
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Invalid environment configuration');
    process.exitCode = 1;
    return;
  }

  const connectionString = resolveMigrationUrl() ?? env.databaseUrl;
  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 15_000,
  });

  try {
    const summary = await seedDatabase(pool, {
      tenantId: env.defaultTenantId,
      keyring: {
        activeKeyVersion: '1',
        keys: { '1': env.piiEncryptionKey },
      },
      hmacKey: env.blindIndexHmacKey,
    });
    console.info(`Seeded demo tenant ${summary.tenantId} (${summary.leads} leads, ${summary.users} users)`);
  } catch (error) {
    console.error(`Database seed failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

if (isMainModule()) {
  void main();
}
