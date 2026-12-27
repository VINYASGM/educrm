import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import {
  INITIAL_AUDIT_LOG,
  INITIAL_CALENDAR_SLOTS,
  INITIAL_DEVICES,
  INITIAL_DPDP_LEDGER,
  INITIAL_EVENTS,
  INITIAL_LEADS,
  INITIAL_UEBA_ALERTS,
} from '@/services/mock/fixtures';
import type {
  AdmissionStage,
  AuditAction,
  AuditEntry,
  CalendarSlot,
  CallState,
  ChannelEvent,
  DeviceRecord,
  DpdpLedgerRow,
  LeadRecord,
  UebaAlert,
} from '@/types/domain';
import {
  asLeadToken,
  asMaskedEmail,
  asMaskedPhone,
  type OpaqueLeadToken,
  type SessionPosture,
  type UserRole,
} from '@/types/identity';
import { ToastStack, type ToastItem } from '@/components/ui/Toast';
import { LiquidBackdrop } from '@/components/ui/LiquidBackdrop';
import { Overlay } from '@/components/ui/Overlay';
import { Button } from '@/components/ui/Button';
import { getDpdpBlockReason, hasContactConsent } from '@/lib/dpdp';
import { clearSessionRole, loadSessionRole, saveSessionRole } from '@/lib/authSession';
import { createApiClient, isLiveApiMode } from '@/services/apiClient';

export const ROLE_ACTORS: Record<
  UserRole,
  { id: string; name: string; desk: string; email: string; label: string }
> = {
  counsellor: {
    id: 'usr_riya',
    name: 'Riya Sharma',
    desk: 'BLR-DESK-14',
    email: 'riya.sharma@educrm.local',
    label: 'Counsellor',
  },
  team_lead: {
    id: 'usr_vikram',
    name: 'Vikram Nair',
    desk: 'BLR-LEAD-02',
    email: 'vikram.nair@educrm.local',
    label: 'Team Lead',
  },
  manager: {
    id: 'usr_meera',
    name: 'Meera Deshmukh',
    desk: 'BLR-MGR-01',
    email: 'meera.deshmukh@educrm.local',
    label: 'Manager',
  },
  dpo: {
    id: 'usr_arjun',
    name: 'Arjun Verma',
    desk: 'BLR-SEC-01',
    email: 'arjun.verma@educrm.local',
    label: 'Admin / DPO',
  },
};

function createPosture(role: UserRole): SessionPosture {
  const actor = ROLE_ACTORS[role];
  return {
    state: 'verified',
    actorId: actor.id,
    actorName: actor.name,
    role,
    workstationId: actor.desk,
    egressIpMasked: '103.21.•••.42',
    passkeyVerified: true,
    auditActive: true,
  };
}

const IDLE_CALL_STATE: CallState = {
  active: false,
  status: 'idle',
  muted: false,
  audioOnlyFallback: false,
  supervisorMode: 'none',
};

interface AppContextValue {
  leads: LeadRecord[];
  events: ChannelEvent[];
  auditLog: AuditEntry[];
  devices: DeviceRecord[];
  dpdpLedger: DpdpLedgerRow[];
  uebaAlerts: UebaAlert[];
  calendarSlots: CalendarSlot[];
  posture: SessionPosture;
  callState: CallState;
  dispositionLeadToken: OpaqueLeadToken | null;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  simulateLoading: boolean;
  setSimulateLoading: (v: boolean) => void;
  simulateError: boolean;
  setSimulateError: (v: boolean) => void;
  apiMode: 'mock' | 'live';
  serverWaking: boolean;
  isAuthenticated: boolean;
  signIn: (role: UserRole) => void;
  signOut: () => void;
  openDpdpBlock: (lead: LeadRecord) => void;
  switchRole: (role: UserRole) => void;
  emitAudit: (
    action: AuditAction,
    summary: string,
    opts?: { leadToken?: OpaqueLeadToken; severity?: AuditEntry['severity'] }
  ) => void;
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  sendMessage: (
    leadToken: OpaqueLeadToken,
    channel: ChannelEvent['channel'],
    body: string,
    opts?: { templateName?: string; meta?: string }
  ) => void;
  updateLeadStage: (leadToken: OpaqueLeadToken, stage: AdmissionStage, opts?: { undoable?: boolean }) => void;
  addAlternateContact: (leadToken: OpaqueLeadToken, last4: string) => void;
  toggleOptOut: (leadToken: OpaqueLeadToken) => void;
  reassignLead: (leadToken: OpaqueLeadToken, ownerName: string) => void;
  activateFailover: (reason: string) => void;
  endFailover: () => void;
  toggleDeviceStatus: (deviceId: string) => void;
  freezeUebaSession: (alertId: string) => void;
  startCall: (lead: LeadRecord) => void;
  updateCall: (patch: Partial<CallState>) => void;
  endCall: () => void;
  closeDisposition: () => void;
  saveDisposition: (leadToken: OpaqueLeadToken, outcome: string, followUpLabel: string, summary: string) => void;
  submitWalkInLead: (input: {
    fullName: string;
    phoneLast4: string;
    programme: string;
    language: LeadRecord['language'];
    isMinor: boolean;
    promoConsent: boolean;
    recordingConsent: boolean;
  }) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [leads, setLeads] = useState<LeadRecord[]>(INITIAL_LEADS);
  const [events, setEvents] = useState<ChannelEvent[]>(INITIAL_EVENTS);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>(INITIAL_AUDIT_LOG);
  const [devices, setDevices] = useState<DeviceRecord[]>(INITIAL_DEVICES);
  const [dpdpLedger] = useState<DpdpLedgerRow[]>(INITIAL_DPDP_LEDGER);
  const [uebaAlerts, setUebaAlerts] = useState<UebaAlert[]>(INITIAL_UEBA_ALERTS);
  const [calendarSlots] = useState<CalendarSlot[]>(INITIAL_CALENDAR_SLOTS);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [commandOpen, setCommandOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document === 'undefined') return 'light';
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  });
  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try {
        window.localStorage.setItem('educrm_theme', next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const [simulateLoading, setSimulateLoading] = useState(false);
  const [simulateError, setSimulateError] = useState(false);
  const [serverWaking, setServerWaking] = useState(false);
  const [initialRole] = useState<UserRole | null>(() => loadSessionRole());
  const [isAuthenticated, setIsAuthenticated] = useState(initialRole !== null);
  const [dpdpBlockNotice, setDpdpBlockNotice] = useState<{
    leadToken: OpaqueLeadToken;
    leadName: string;
    reason: string;
  } | null>(null);
  const apiMode: 'mock' | 'live' = isLiveApiMode() ? 'live' : 'mock';
  const apiClientRef = useRef(
    apiMode === 'live'
      ? createApiClient({ onWakingChange: (waking) => setServerWaking(waking) })
      : null,
  );
  void apiClientRef;
  const [dispositionLeadToken, setDispositionLeadToken] = useState<OpaqueLeadToken | null>(null);

  const [posture, setPosture] = useState<SessionPosture>(() =>
    createPosture(initialRole ?? 'counsellor')
  );

  const [callState, setCallState] = useState<CallState>(IDLE_CALL_STATE);

  const toastCounter = useRef(0);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `toast-${++toastCounter.current}`;
      setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
      const ttl = toast.onUndo ? 10000 : 4200;
      window.setTimeout(() => dismissToast(id), ttl);
    },
    [dismissToast]
  );

  const emitAudit = useCallback(
    (
      action: AuditAction,
      summary: string,
      opts?: { leadToken?: OpaqueLeadToken; severity?: AuditEntry['severity'] }
    ) => {
      const entry: AuditEntry = {
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        actorName: posture.actorName,
        actorRole: posture.role,
        workstationId: posture.workstationId,
        action,
        leadToken: opts?.leadToken,
        summary,
        severity: opts?.severity ?? 'info',
      };
      setAuditLog((prev) => [entry, ...prev]);
    },
    [posture]
  );

  const signOut = useCallback(() => {
    setIsAuthenticated(false);
    clearSessionRole();
    setCommandOpen(false);
    setCallState(IDLE_CALL_STATE);
    setDispositionLeadToken(null);
    setDpdpBlockNotice(null);
    const entry: AuditEntry = {
      id: `aud-${Date.now()}`,
      timestamp: new Date().toISOString(),
      actorName: posture.actorName,
      actorRole: posture.role,
      workstationId: posture.workstationId,
      action: 'SESSION_SIGNED_OUT',
      summary: `${posture.actorName} signed out of ${posture.workstationId}.`,
      severity: 'info',
    };
    setAuditLog((prev) => [entry, ...prev]);
    setPosture(createPosture('counsellor'));
    addToast({ message: `Signed out from ${posture.actorName}` });
  }, [addToast, posture]);

  const signIn = useCallback(
    (role: UserRole) => {
      const actor = ROLE_ACTORS[role];
      saveSessionRole(role);
      setPosture((prev) => ({
        ...prev,
        state: 'verified',
        failoverExpiresAt: undefined,
        failoverReason: undefined,
        role,
        actorId: actor.id,
        actorName: actor.name,
        workstationId: actor.desk,
        passkeyVerified: true,
      }));
      setCommandOpen(false);
      setCallState(IDLE_CALL_STATE);
      setDispositionLeadToken(null);
      setIsAuthenticated(true);
      const entry: AuditEntry = {
        id: `aud-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorName: actor.name,
        actorRole: role,
        workstationId: actor.desk,
        action: 'SESSION_SIGNED_IN',
        summary: `${actor.name} signed in via WebAuthn passkey on ${actor.desk}.`,
        severity: 'info',
      };
      setAuditLog((prev) => [entry, ...prev]);
      addToast({ message: `Signed in as ${actor.name} (${actor.label})` });
    },
    [addToast]
  );

  const switchRole = useCallback(
    (role: UserRole) => {
      const actor = ROLE_ACTORS[role];
      saveSessionRole(role);
      setPosture((prev) => ({
        ...prev,
        role,
        actorId: actor.id,
        actorName: actor.name,
        workstationId: actor.desk,
      }));
      const entry: AuditEntry = {
        id: `aud-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorName: actor.name,
        actorRole: role,
        workstationId: actor.desk,
        action: 'ROLE_SWITCHED',
        summary: `Demo session role switched to ${role.replace('_', ' ').toUpperCase()}.`,
        severity: 'info',
      };
      setAuditLog((prev) => [entry, ...prev]);
      addToast({ message: `Viewing as ${actor.name} (${role.replace('_', ' ')})` });
    },
    [addToast]
  );

  const openDpdpBlock = useCallback(
    (lead: LeadRecord) => {
      const reason =
        getDpdpBlockReason(lead.consent) ??
        'DPDP consent is missing. Contact is blocked until consent is recorded.';
      setDpdpBlockNotice({
        leadToken: lead.token,
        leadName: lead.displayName,
        reason,
      });
      emitAudit('CONTACT_BLOCKED_DPDP', `Blocked outbound contact attempt on ${lead.token} (DPDP Compliance).`, {
        leadToken: lead.token,
        severity: 'warn',
      });
    },
    [emitAudit]
  );

  const sendMessage = useCallback(
    (
      leadToken: OpaqueLeadToken,
      channel: ChannelEvent['channel'],
      body: string,
      opts?: { templateName?: string; meta?: string }
    ) => {
      const isInternal = channel === 'internal_note';
      if (!isInternal && channel !== 'system') {
        const targetLead = leads.find((l) => l.token === leadToken);
        if (targetLead && !hasContactConsent(targetLead.consent)) {
          openDpdpBlock(targetLead);
          return;
        }
      }
      const ev: ChannelEvent = {
        id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        leadToken,
        channel,
        direction: isInternal ? 'internal' : 'outbound',
        author: posture.actorName,
        timestamp: new Date().toISOString(),
        body,
        templateName: opts?.templateName,
        waStatus: channel === 'whatsapp' ? 'sent' : undefined,
        meta: opts?.meta,
      };
      setEvents((prev) => [...prev, ev]);
      setLeads((prev) =>
        prev.map((l) =>
          l.token === leadToken
            ? {
                ...l,
                lastActivityAt: ev.timestamp,
                lastTouchHoursAgo: 0,
                slaBreached: false,
                missedCall: channel === 'voice' ? false : l.missedCall,
              }
            : l
        )
      );
      emitAudit(
        isInternal ? 'INTERNAL_NOTE_ADDED' : 'MESSAGE_SENT',
        isInternal
          ? `Added internal note on ${leadToken} (not sent to student).`
          : `Sent ${channel.toUpperCase()} message to ${leadToken}${opts?.templateName ? ` via template ${opts.templateName}` : ''}.`,
        { leadToken }
      );
    },
    [emitAudit, leads, openDpdpBlock, posture.actorName]
  );

  const updateLeadStage = useCallback(
    (leadToken: OpaqueLeadToken, stage: AdmissionStage, opts?: { undoable?: boolean }) => {
      const prevStage = leads.find((l) => l.token === leadToken)?.stage;
      setLeads((prev) =>
        prev.map((l) => (l.token === leadToken ? { ...l, stage, lastTouchHoursAgo: 0 } : l))
      );
      emitAudit('STAGE_UPDATED', `Stage updated on ${leadToken} (${prevStage ?? '?'} → ${stage}).`, {
        leadToken,
      });
      if (opts?.undoable && prevStage && prevStage !== stage) {
        addToast({
          message: `Stage updated to ${stage.replace('_', ' ')}`,
          onUndo: () => {
            setLeads((prev) =>
              prev.map((l) => (l.token === leadToken ? { ...l, stage: prevStage } : l))
            );
            emitAudit('STAGE_UPDATED', `Undid stage change on ${leadToken} back to ${prevStage}.`, {
              leadToken,
            });
          },
        });
      }
    },
    [addToast, emitAudit, leads]
  );

  const addAlternateContact = useCallback(
    (leadToken: OpaqueLeadToken, last4: string) => {
      setLeads((prev) =>
        prev.map((l) =>
          l.token === leadToken
            ? { ...l, hasAlternateContact: true, alternateCount: l.alternateCount + 1 }
            : l
        )
      );
      emitAudit(
        'ALT_CONTACT_ADDED',
        `Blind alternate contact stored server-side on ${leadToken} (••••${last4}).`,
        { leadToken }
      );
      addToast({ message: `Alternate contact saved (••••${last4}) — masked on client.` });
    },
    [addToast, emitAudit]
  );

  const toggleOptOut = useCallback(
    (leadToken: OpaqueLeadToken) => {
      setLeads((prev) =>
        prev.map((l) =>
          l.token === leadToken
            ? {
                ...l,
                consent: {
                  ...l.consent,
                  optedOut: !l.consent.optedOut,
                  promo: l.consent.optedOut ? l.consent.promo : false,
                  updatedAt: new Date().toISOString(),
                },
              }
            : l
        )
      );
      emitAudit(
        'CONSENT_OPTOUT_SYNCED',
        `Cross-channel DPDP opt-out toggled on ${leadToken}.`,
        { leadToken, severity: 'warn' }
      );
      addToast({ message: 'Opt-out preference synced across Voice, WA, SMS & Email.' });
    },
    [addToast, emitAudit]
  );

  const reassignLead = useCallback(
    (leadToken: OpaqueLeadToken, ownerName: string) => {
      setLeads((prev) =>
        prev.map((l) =>
          l.token === leadToken ? { ...l, ownerName, slaBreached: false, lastTouchHoursAgo: 0 } : l
        )
      );
      emitAudit('STAGE_UPDATED', `Reassigned ${leadToken} to ${ownerName}.`, { leadToken });
      addToast({ message: `Reassigned to ${ownerName}` });
    },
    [addToast, emitAudit]
  );

  const activateFailover = useCallback(
    (reason: string) => {
      const expiresAt = new Date(Date.now() + 4 * 3600 * 1000).toISOString();
      setPosture((prev) => ({
        ...prev,
        state: 'failover',
        failoverExpiresAt: expiresAt,
        failoverReason: reason,
      }));
      emitAudit(
        'FAILOVER_APPROVED',
        `4-hour Emergency Failover Pass activated: ${reason}`,
        { severity: 'warn' }
      );
      addToast({ message: 'Emergency 4h Failover Pass active — amber posture enabled.' });
    },
    [addToast, emitAudit]
  );

  const endFailover = useCallback(() => {
    setPosture((prev) => ({
      ...prev,
      state: 'verified',
      failoverExpiresAt: undefined,
      failoverReason: undefined,
    }));
    emitAudit('FAILOVER_ENDED', 'Returned to primary verified office network posture.');
    addToast({ message: 'Office network posture restored to Verified.' });
  }, [addToast, emitAudit]);

  const toggleDeviceStatus = useCallback(
    (deviceId: string) => {
      setDevices((prev) =>
        prev.map((d) =>
          d.id === deviceId ? { ...d, status: d.status === 'active' ? 'revoked' : 'active' } : d
        )
      );
      emitAudit('SESSION_FROZEN', `Device enrollment toggled for ${deviceId}.`, { severity: 'warn' });
      addToast({ message: 'Device status updated.' });
    },
    [addToast, emitAudit]
  );

  const freezeUebaSession = useCallback(
    (alertId: string) => {
      setUebaAlerts((prev) =>
        prev.map((a) => (a.id === alertId ? { ...a, status: 'frozen' } : a))
      );
      emitAudit('SESSION_FROZEN', `Froze session triggered by UEBA alert ${alertId}.`, {
        severity: 'critical',
      });
      addToast({ message: 'Session frozen and flagged for DPO review.' });
    },
    [addToast, emitAudit]
  );

  const startCall = useCallback(
    (lead: LeadRecord) => {
      if (!hasContactConsent(lead.consent)) {
        openDpdpBlock(lead);
        return;
      }
      setCallState({
        active: true,
        status: 'connected',
        leadToken: lead.token,
        leadName: lead.displayName,
        maskedPhone: lead.maskedPhone,
        startedAt: Date.now(),
        muted: false,
        audioOnlyFallback: false,
        supervisorMode: posture.role === 'team_lead' ? 'listening' : 'none',
      });
      emitAudit('CALL_STARTED', `Started masked WebRTC call to ${lead.token}.`, {
        leadToken: lead.token,
      });
    },
    [emitAudit, openDpdpBlock, posture.role]
  );

  const updateCall = useCallback((patch: Partial<CallState>) => {
    setCallState((prev) => ({ ...prev, ...patch }));
  }, []);

  const endCall = useCallback(() => {
    const token = callState.leadToken;
    setCallState(IDLE_CALL_STATE);
    if (token) {
      emitAudit('CALL_ENDED', `Ended WebRTC call on ${token}; disposition drawer opened.`, {
        leadToken: token,
      });
      setDispositionLeadToken(token);
    }
  }, [callState.leadToken, emitAudit]);

  const closeDisposition = useCallback(() => setDispositionLeadToken(null), []);

  const saveDisposition = useCallback(
    (leadToken: OpaqueLeadToken, outcome: string, followUpLabel: string, summary: string) => {
      const previousLead = leads.find((l) => l.token === leadToken);
      const body = `Outcome: ${outcome} · Next: ${followUpLabel}${summary.trim() ? `\n${summary.trim()}` : ''}`;
      const ev: ChannelEvent = {
        id: `ev-${Date.now()}`,
        leadToken,
        channel: 'voice',
        direction: 'outbound',
        author: posture.actorName,
        timestamp: new Date().toISOString(),
        body,
        meta: 'Post-Call Disposition',
      };
      setEvents((prev) => [...prev, ev]);
      setLeads((prev) =>
        prev.map((l) =>
          l.token === leadToken
            ? { ...l, missedCall: false, slaBreached: false, lastTouchHoursAgo: 0, lastActivityAt: ev.timestamp }
            : l
        )
      );
      setDispositionLeadToken(null);
      emitAudit('DISPOSITION_SAVED', `Saved disposition (${outcome}) on ${leadToken}.`, { leadToken });
      addToast({
        message: `Saved: ${outcome} · ${followUpLabel}`,
        onUndo: () => {
          setEvents((prev) => prev.filter((item) => item.id !== ev.id));
          if (previousLead) {
            setLeads((prev) => prev.map((l) => (l.token === leadToken ? previousLead : l)));
          }
          emitAudit('DISPOSITION_SAVED', `Undid disposition on ${leadToken}.`, { leadToken });
        },
      });
    },
    [addToast, emitAudit, leads, posture.actorName]
  );

  const submitWalkInLead = useCallback(
    (input: {
      fullName: string;
      phoneLast4: string;
      programme: string;
      language: LeadRecord['language'];
      isMinor: boolean;
      promoConsent: boolean;
      recordingConsent: boolean;
    }) => {
      const token = asLeadToken(`tok_wk${Math.random().toString(36).slice(2, 6)}`);
      const newLead: LeadRecord = {
        token,
        displayName: input.fullName,
        programme: input.programme,
        campus: 'Desk QR Kiosk',
        language: input.language,
        source: 'Walk-In QR',
        stage: 'new',
        ownerId: 'usr_riya',
        ownerName: 'Riya Sharma',
        maskedPhone: asMaskedPhone(`+91 ••••••${input.phoneLast4}`),
        maskedEmail: asMaskedEmail('q•••@desk.in'),
        phoneLast4Hint: input.phoneLast4,
        hasAlternateContact: false,
        alternateCount: 0,
        lastChannel: 'walk_in',
        lastActivityAt: new Date().toISOString(),
        lastTouchHoursAgo: 0,
        slaBreached: false,
        missedCall: false,
        consent: {
          enquiry: true,
          promo: input.promoConsent,
          recording: input.recordingConsent,
          isMinor: input.isMinor,
          optedOut: false,
          noticeVersion: `DPDP-R3 v2.1 (${input.language})`,
          updatedAt: new Date().toISOString(),
        },
        household: [],
        docs: [],
        snippets: INITIAL_LEADS[0].snippets,
        isDemoData: true,
      };
      setLeads((prev) => [newLead, ...prev]);
      emitAudit('WALKIN_CAPTURED', `Walk-in QR intake recorded (${token}) with Rule 3 notice.`, {
        leadToken: token,
      });
    },
    [emitAudit]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      leads,
      events,
      auditLog,
      devices,
      dpdpLedger,
      uebaAlerts,
      calendarSlots,
      posture,
      callState,
      dispositionLeadToken,
      commandOpen,
      setCommandOpen,
      theme,
      toggleTheme,
      simulateLoading,
      setSimulateLoading,
      simulateError,
      setSimulateError,
      apiMode,
      serverWaking,
      isAuthenticated,
      signIn,
      signOut,
      openDpdpBlock,
      switchRole,
      emitAudit,
      addToast,
      sendMessage,
      updateLeadStage,
      addAlternateContact,
      toggleOptOut,
      reassignLead,
      activateFailover,
      endFailover,
      toggleDeviceStatus,
      freezeUebaSession,
      startCall,
      updateCall,
      endCall,
      closeDisposition,
      saveDisposition,
      submitWalkInLead,
    }),
    [
      leads,
      events,
      auditLog,
      devices,
      dpdpLedger,
      uebaAlerts,
      calendarSlots,
      posture,
      callState,
      dispositionLeadToken,
      commandOpen,
      theme,
      toggleTheme,
      simulateLoading,
      simulateError,
      apiMode,
      serverWaking,
      isAuthenticated,
      signIn,
      signOut,
      openDpdpBlock,
      switchRole,
      emitAudit,
      addToast,
      sendMessage,
      updateLeadStage,
      addAlternateContact,
      toggleOptOut,
      reassignLead,
      activateFailover,
      endFailover,
      toggleDeviceStatus,
      freezeUebaSession,
      startCall,
      updateCall,
      endCall,
      closeDisposition,
      saveDisposition,
      submitWalkInLead,
    ]
  );

  return (
    <AppContext.Provider value={value}>
      <LiquidBackdrop />
      {serverWaking ? (
        <div
          role="status"
          aria-live="polite"
          className="glass-inverse glass-pill-refract liquid-enter-toast fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full border px-4 py-2 text-xs font-medium text-[var(--ink-inverse)]"
        >
          Waking up demo server…
        </div>
      ) : null}
      {children}
      <Overlay
        open={Boolean(dpdpBlockNotice)}
        onClose={() => setDpdpBlockNotice(null)}
        title="DPDP Compliance"
        widthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-[13px] leading-relaxed text-[var(--ink-primary)]">
            {dpdpBlockNotice?.reason}
          </p>
          <div className="flex justify-end">
            <Button variant="primary" size="sm" onClick={() => setDpdpBlockNotice(null)}>
              Close
            </Button>
          </div>
        </div>
      </Overlay>
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
