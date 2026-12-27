import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
  CpaChannelRow,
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
import {
  ApiError,
  createApiClient,
  isLiveApiMode,
  type EnrolledDeviceResponse,
  type LivePodPulseRow,
  type LiveStuckLeadRow,
} from '@/services/apiClient';
import { bootstrapPasskey, enrolPasskey, loginWithPasskey } from '@/lib/webauthn';

// Matches seeded user codes in backend/src/db/seed.ts.
export const ROLE_USER_CODES: Record<UserRole, string> = {
  counsellor: 'usr_riya',
  team_lead: 'usr_vikram',
  manager: 'usr_manager',
  dpo: 'usr_arjun',
};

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

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.detail || fallback;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

interface AppContextValue {
  leads: LeadRecord[];
  events: ChannelEvent[];
  auditLog: AuditEntry[];
  devices: DeviceRecord[];
  dpdpLedger: DpdpLedgerRow[];
  uebaAlerts: UebaAlert[];
  calendarSlots: CalendarSlot[];
  analyticsPulse: LivePodPulseRow[];
  analyticsCpa: CpaChannelRow[];
  analyticsStuck: LiveStuckLeadRow[];
  dataLoading: boolean;
  dataError: string | null;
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
  authBooting: boolean;
  isAuthenticated: boolean;
  signIn: (role: UserRole) => void;
  signInWithPassword: (email: string, password: string) => Promise<UserRole>;
  signInWithPasskey: (role: UserRole) => Promise<UserRole>;
  bootstrapWorkstationPasskey: (input: {
    role: UserRole;
    bootstrapToken: string;
    label: string;
  }) => Promise<UserRole>;
  enrolCurrentWorkstationPasskey: (label: string) => Promise<EnrolledDeviceResponse>;
  signOut: () => void;
  loadLeadDetails: (leadToken: OpaqueLeadToken) => void;
  refreshLiveData: () => void;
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
  updateLeadStage: (
    leadToken: OpaqueLeadToken,
    stage: AdmissionStage,
    opts?: { undoable?: boolean }
  ) => void;
  addAlternateContact: (leadToken: OpaqueLeadToken, last4: string, rawPhone?: string) => void;
  toggleOptOut: (leadToken: OpaqueLeadToken) => void;
  reassignLead: (leadToken: OpaqueLeadToken, ownerName: string, ownerId?: string) => void;
  activateFailover: (reason: string) => void;
  endFailover: () => void;
  toggleDeviceStatus: (deviceId: string) => void;
  freezeUebaSession: (alertId: string) => void;
  startCall: (lead: LeadRecord) => void;
  updateCall: (patch: Partial<CallState>) => void;
  endCall: () => void;
  closeDisposition: () => void;
  saveDisposition: (
    leadToken: OpaqueLeadToken,
    outcome: string,
    followUpLabel: string,
    summary: string
  ) => void;
  submitWalkInLead: (input: {
    fullName: string;
    phoneLast4: string;
    rawPhone?: string;
    email?: string;
    programme: string;
    language: LeadRecord['language'];
    isMinor: boolean;
    promoConsent: boolean;
    recordingConsent: boolean;
  }) => Promise<void> | void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const apiMode: 'mock' | 'live' = isLiveApiMode() ? 'live' : 'mock';
  const isLive = apiMode === 'live';

  const [leads, setLeads] = useState<LeadRecord[]>(() => (isLive ? [] : INITIAL_LEADS));
  const [events, setEvents] = useState<ChannelEvent[]>(() => (isLive ? [] : INITIAL_EVENTS));
  const [auditLog, setAuditLog] = useState<AuditEntry[]>(() => (isLive ? [] : INITIAL_AUDIT_LOG));
  const [devices, setDevices] = useState<DeviceRecord[]>(() => (isLive ? [] : INITIAL_DEVICES));
  const [dpdpLedger, setDpdpLedger] = useState<DpdpLedgerRow[]>(() =>
    isLive ? [] : INITIAL_DPDP_LEDGER
  );
  const [uebaAlerts, setUebaAlerts] = useState<UebaAlert[]>(() =>
    isLive ? [] : INITIAL_UEBA_ALERTS
  );
  const [calendarSlots, setCalendarSlots] = useState<CalendarSlot[]>(() =>
    isLive ? [] : INITIAL_CALENDAR_SLOTS
  );
  const [analyticsPulse, setAnalyticsPulse] = useState<LivePodPulseRow[]>([]);
  const [analyticsCpa, setAnalyticsCpa] = useState<CpaChannelRow[]>([]);
  const [analyticsStuck, setAnalyticsStuck] = useState<LiveStuckLeadRow[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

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
  const [initialRole] = useState<UserRole | null>(() => (isLive ? null : loadSessionRole()));
  const [authBooting, setAuthBooting] = useState(isLive);
  const [isAuthenticated, setIsAuthenticated] = useState(initialRole !== null);
  const [dpdpBlockNotice, setDpdpBlockNotice] = useState<{
    leadToken: OpaqueLeadToken;
    leadName: string;
    reason: string;
  } | null>(null);

  const csrfTokenRef = useRef<string | undefined>(undefined);
  const loadedDetailTokensRef = useRef<Set<string>>(new Set());
  const apiClientRef = useRef(
    isLive
      ? createApiClient({
          getCsrfToken: () => csrfTokenRef.current,
          onWakingChange: (waking) => setServerWaking(waking),
        })
      : null
  );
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

  const hydrateLiveData = useCallback(
    async (role: UserRole) => {
      const api = apiClientRef.current;
      if (!isLive || !api) return;
      setDataLoading(true);
      setDataError(null);
      try {
        const [fetchedLeads, fetchedCalendar] = await Promise.all([
          api.listLeads(),
          api.listCalendar().catch(() => [] as CalendarSlot[]),
        ]);
        setLeads(fetchedLeads);
        setCalendarSlots(fetchedCalendar);

        if (role === 'team_lead' || role === 'manager' || role === 'dpo') {
          const [pulse, cpa, stuck] = await Promise.all([
            api.getAnalyticsPulse().catch(() => [] as LivePodPulseRow[]),
            api.getAnalyticsCpa().catch(() => [] as CpaChannelRow[]),
            api.getAnalyticsStuck().catch(() => [] as LiveStuckLeadRow[]),
          ]);
          setAnalyticsPulse(pulse);
          setAnalyticsCpa(cpa);
          setAnalyticsStuck(stuck);
        }

        if (role === 'manager' || role === 'dpo') {
          const [audit, devs, dpdp, ueba] = await Promise.all([
            api.listAudit().catch(() => [] as AuditEntry[]),
            api.listDevices().catch(() => [] as DeviceRecord[]),
            api.listDpdpLedger().catch(() => [] as DpdpLedgerRow[]),
            api.listUebaAlerts().catch(() => [] as UebaAlert[]),
          ]);
          setAuditLog(audit);
          setDevices(devs);
          setDpdpLedger(dpdp);
          setUebaAlerts(ueba);
        }
      } catch (err) {
        const msg = errorMessage(err, 'Failed to load workspace data from server.');
        setDataError(msg);
        addToast({ message: msg });
      } finally {
        setDataLoading(false);
      }
    },
    [addToast, isLive]
  );

  const refreshLiveData = useCallback(() => {
    if (!isLive || !isAuthenticated) return;
    loadedDetailTokensRef.current.clear();
    void hydrateLiveData(posture.role);
  }, [hydrateLiveData, isAuthenticated, isLive, posture.role]);

  // Restore active HttpOnly session on boot/reload in live mode.
  useEffect(() => {
    if (!isLive || !apiClientRef.current) return;
    let cancelled = false;
    apiClientRef.current
      .getAuthSession()
      .then((session) => {
        if (cancelled) return;
        csrfTokenRef.current = session.csrfToken;
        setPosture({
          state: session.postureState,
          actorId: session.actorId,
          actorName: session.actorName,
          role: session.role,
          workstationId: session.workstationId,
          egressIpMasked: session.egressIpMasked,
          passkeyVerified: true,
          auditActive: session.auditActive,
        });
        setIsAuthenticated(true);
      })
      .catch(() => {
        if (cancelled) return;
        csrfTokenRef.current = undefined;
        setIsAuthenticated(false);
      })
      .finally(() => {
        if (!cancelled) setAuthBooting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isLive]);

  // Hydrate API data whenever authenticated session starts/changes in live mode.
  useEffect(() => {
    if (!isLive || !isAuthenticated) return;
    void hydrateLiveData(posture.role);
  }, [hydrateLiveData, isAuthenticated, isLive, posture.role]);

  // Subscribe to SSE updates in live mode.
  useEffect(() => {
    if (!isLive || !isAuthenticated || typeof EventSource === 'undefined') return;
    const source = new EventSource('/api/v1/stream', { withCredentials: true });
    source.addEventListener('lead_updated', () => {
      void hydrateLiveData(posture.role);
    });
    source.onerror = () => {
      // Browser handles automatic reconnect; keep quiet during idle disconnects.
    };
    return () => {
      source.close();
    };
  }, [hydrateLiveData, isAuthenticated, isLive, posture.role]);

  const loadLeadDetails = useCallback(
    (leadToken: OpaqueLeadToken) => {
      const api = apiClientRef.current;
      if (!isLive || !api || !isAuthenticated) return;
      if (loadedDetailTokensRef.current.has(leadToken)) return;
      loadedDetailTokensRef.current.add(leadToken);

      Promise.all([api.getLead(leadToken), api.listEvents(leadToken)])
        .then(([detail, leadEvents]) => {
          setLeads((prev) =>
            prev.map((l) =>
              l.token === leadToken
                ? {
                    ...l,
                    household: detail.household ?? l.household,
                    docs: detail.docs ?? l.docs,
                    consent: detail.consent ?? l.consent,
                    snippets: detail.snippets ?? l.snippets,
                    version: detail.version ?? l.version,
                  }
                : l
            )
          );
          setEvents((prev) => {
            const others = prev.filter((e) => e.leadToken !== leadToken);
            return [...others, ...leadEvents];
          });
        })
        .catch((err) => {
          loadedDetailTokensRef.current.delete(leadToken);
          addToast({ message: errorMessage(err, 'Could not load lead details.') });
        });
    },
    [addToast, isAuthenticated, isLive]
  );

  const emitAudit = useCallback(
    (
      action: AuditAction,
      summary: string,
      opts?: { leadToken?: OpaqueLeadToken; severity?: AuditEntry['severity'] }
    ) => {
      if (isLive) return;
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
    [isLive, posture]
  );

  const signOut = useCallback(() => {
    if (isLive && apiClientRef.current) {
      void apiClientRef.current.logout().catch(() => undefined);
    }
    csrfTokenRef.current = undefined;
    loadedDetailTokensRef.current.clear();
    setIsAuthenticated(false);
    clearSessionRole();
    setCommandOpen(false);
    setCallState(IDLE_CALL_STATE);
    setDispositionLeadToken(null);
    setDpdpBlockNotice(null);
    if (isLive) {
      setLeads([]);
      setEvents([]);
      setAuditLog([]);
      setDevices([]);
      setDpdpLedger([]);
      setUebaAlerts([]);
      setCalendarSlots([]);
      setAnalyticsPulse([]);
      setAnalyticsCpa([]);
      setAnalyticsStuck([]);
    } else {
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
    }
    setPosture(createPosture('counsellor'));
    addToast({ message: `Signed out from ${posture.actorName}` });
  }, [addToast, isLive, posture]);

  const signIn = useCallback(
    (role: UserRole) => {
      if (isLive) return;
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
    [addToast, isLive]
  );

  const applyAuthenticatedSession = useCallback(
    (session: {
      csrfToken: string;
      postureState: SessionPosture['state'];
      actorId: string;
      actorName: string;
      role: UserRole;
      workstationId: string;
      egressIpMasked: string;
      auditActive: boolean;
      authMethod?: 'password' | 'passkey';
    }) => {
      csrfTokenRef.current = session.csrfToken;
      loadedDetailTokensRef.current.clear();
      setPosture({
        state: session.postureState,
        actorId: session.actorId,
        actorName: session.actorName,
        role: session.role,
        workstationId: session.workstationId,
        egressIpMasked: session.egressIpMasked,
        passkeyVerified: session.authMethod !== 'password',
        auditActive: session.auditActive,
      });
      setCommandOpen(false);
      setCallState(IDLE_CALL_STATE);
      setDispositionLeadToken(null);
      setIsAuthenticated(true);
      addToast({
        message: `Signed in as ${session.actorName} (${ROLE_ACTORS[session.role].label})`,
      });
      return session.role;
    },
    [addToast]
  );

  const signInWithPassword = useCallback(
    async (email: string, password: string): Promise<UserRole> => {
      if (!isLive || !apiClientRef.current) {
        const matched = (Object.entries(ROLE_ACTORS).find(
          ([, actor]) => actor.email.toLowerCase() === email.trim().toLowerCase()
        )?.[0] ?? 'counsellor') as UserRole;
        signIn(matched);
        return matched;
      }
      const session = await apiClientRef.current.loginWithPassword(email.trim(), password);
      return applyAuthenticatedSession(session);
    },
    [applyAuthenticatedSession, isLive, signIn]
  );

  const signInWithPasskey = useCallback(
    async (role: UserRole): Promise<UserRole> => {
      if (!isLive || !apiClientRef.current) {
        signIn(role);
        return role;
      }
      const session = await loginWithPasskey(apiClientRef.current, ROLE_USER_CODES[role]);
      return applyAuthenticatedSession(session);
    },
    [applyAuthenticatedSession, isLive, signIn]
  );

  const bootstrapWorkstationPasskey = useCallback(
    async (input: {
      role: UserRole;
      bootstrapToken: string;
      label: string;
    }): Promise<UserRole> => {
      if (!isLive || !apiClientRef.current) {
        throw new Error('Passkey bootstrap requires live API mode (VITE_API_MODE=live).');
      }
      const session = await bootstrapPasskey(apiClientRef.current, {
        userCode: ROLE_USER_CODES[input.role],
        bootstrapToken: input.bootstrapToken,
        label: input.label.trim(),
      });
      return applyAuthenticatedSession(session);
    },
    [applyAuthenticatedSession, isLive]
  );

  const enrolCurrentWorkstationPasskey = useCallback(
    async (label: string): Promise<EnrolledDeviceResponse> => {
      if (!isLive || !apiClientRef.current) {
        throw new Error('Passkey enrollment requires live API mode (VITE_API_MODE=live).');
      }
      const enrolled = await enrolPasskey(apiClientRef.current, label.trim());
      setDevices((prev) => [
        {
          id: enrolled.deviceId,
          label: enrolled.label,
          ownerName: posture.actorName,
          passkeyType: enrolled.passkeyType,
          ipMasked: enrolled.ipMasked,
          lastSeen: new Date().toISOString(),
          status: enrolled.status,
        },
        ...prev,
      ]);
      addToast({ message: `Passkey enrolled on ${enrolled.label}` });
      return enrolled;
    },
    [addToast, isLive, posture.actorName]
  );

  const switchRole = useCallback(
    (role: UserRole) => {
      if (isLive) {
        addToast({ message: 'Role switching is disabled in live sessions.' });
        return;
      }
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
    [addToast, isLive]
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

      if (isLive && apiClientRef.current) {
        apiClientRef.current
          .sendMessage({ leadToken, channel, body, templateName: opts?.templateName })
          .then((saved) => {
            const ev: ChannelEvent = {
              ...saved,
              author: posture.actorName,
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
            addToast({
              message:
                channel === 'internal_note'
                  ? 'Internal note saved (not sent to student).'
                  : `Sent via ${channel === 'whatsapp' ? 'WhatsApp' : channel.toUpperCase()}.`,
            });
          })
          .catch((err) => {
            addToast({ message: errorMessage(err, 'Failed to send message.') });
          });
        return;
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
    [addToast, emitAudit, isLive, leads, openDpdpBlock, posture.actorName]
  );

  const updateLeadStage = useCallback(
    (leadToken: OpaqueLeadToken, stage: AdmissionStage, opts?: { undoable?: boolean }) => {
      const targetLead = leads.find((l) => l.token === leadToken);
      const prevStage = targetLead?.stage;
      const prevVersion = targetLead?.version ?? 1;

      if (isLive && apiClientRef.current) {
        setLeads((prev) =>
          prev.map((l) => (l.token === leadToken ? { ...l, stage, lastTouchHoursAgo: 0 } : l))
        );
        apiClientRef.current
          .updateLeadStage(leadToken, stage, prevVersion)
          .then((res) => {
            setLeads((prev) =>
              prev.map((l) =>
                l.token === leadToken ? { ...l, stage: res.stage, version: res.version } : l
              )
            );
            if (opts?.undoable && prevStage && prevStage !== stage) {
              addToast({
                message: `Stage updated to ${stage.replace('_', ' ')}`,
                onUndo: () => {
                  apiClientRef.current
                    ?.updateLeadStage(leadToken, prevStage, res.version)
                    .then((undone) => {
                      setLeads((prev) =>
                        prev.map((l) =>
                          l.token === leadToken
                            ? { ...l, stage: undone.stage, version: undone.version }
                            : l
                        )
                      );
                    })
                    .catch((err) => {
                      addToast({ message: errorMessage(err, 'Could not undo stage change.') });
                    });
                },
              });
            }
          })
          .catch((err) => {
            if (prevStage) {
              setLeads((prev) =>
                prev.map((l) =>
                  l.token === leadToken ? { ...l, stage: prevStage, version: prevVersion } : l
                )
              );
            }
            addToast({ message: errorMessage(err, 'Failed to update stage.') });
          });
        return;
      }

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
    [addToast, emitAudit, isLive, leads]
  );

  const addAlternateContact = useCallback(
    (leadToken: OpaqueLeadToken, last4: string, rawPhone?: string) => {
      if (isLive && apiClientRef.current) {
        if (!rawPhone) {
          addToast({ message: 'Phone number required to store alternate contact.' });
          return;
        }
        apiClientRef.current
          .addAlternateContact(leadToken, rawPhone)
          .then((res) => {
            setLeads((prev) =>
              prev.map((l) =>
                l.token === leadToken
                  ? { ...l, hasAlternateContact: true, alternateCount: res.alternateCount }
                  : l
              )
            );
            addToast({
              message: `Alternate contact saved (••••${res.last4Hint}) — masked on client.`,
            });
          })
          .catch((err) => {
            addToast({ message: errorMessage(err, 'Failed to store alternate contact.') });
          });
        return;
      }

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
    [addToast, emitAudit, isLive]
  );

  const toggleOptOut = useCallback(
    (leadToken: OpaqueLeadToken) => {
      if (isLive && apiClientRef.current) {
        const targetLead = leads.find((l) => l.token === leadToken);
        if (targetLead?.consent.optedOut) {
          addToast({ message: 'Opt-out cannot be reversed from the counsellor workspace.' });
          return;
        }
        apiClientRef.current
          .optOutLead(leadToken)
          .then((res) => {
            setLeads((prev) =>
              prev.map((l) =>
                l.token === leadToken
                  ? {
                      ...l,
                      consent: {
                        ...l.consent,
                        optedOut: true,
                        promo: false,
                        recording: false,
                        updatedAt: new Date().toISOString(),
                      },
                    }
                  : l
              )
            );
            addToast({
              message: `Opt-out synced (${res.suppressedHashCount} hash(es) suppressed).`,
            });
          })
          .catch((err) => {
            addToast({ message: errorMessage(err, 'Failed to sync opt-out.') });
          });
        return;
      }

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
    [addToast, emitAudit, isLive, leads]
  );

  const reassignLead = useCallback(
    (leadToken: OpaqueLeadToken, ownerName: string, ownerId?: string) => {
      if (isLive && apiClientRef.current) {
        if (!ownerId) {
          addToast({ message: 'Select a valid team member ID to reassign.' });
          return;
        }
        apiClientRef.current
          .reassignLead(leadToken, ownerId)
          .then(() => {
            setLeads((prev) =>
              prev.map((l) =>
                l.token === leadToken
                  ? { ...l, ownerId, ownerName, slaBreached: false, lastTouchHoursAgo: 0 }
                  : l
              )
            );
            addToast({ message: `Reassigned to ${ownerName}` });
          })
          .catch((err) => {
            addToast({ message: errorMessage(err, 'Failed to reassign lead.') });
          });
        return;
      }

      setLeads((prev) =>
        prev.map((l) =>
          l.token === leadToken ? { ...l, ownerName, slaBreached: false, lastTouchHoursAgo: 0 } : l
        )
      );
      emitAudit('STAGE_UPDATED', `Reassigned ${leadToken} to ${ownerName}.`, { leadToken });
      addToast({ message: `Reassigned to ${ownerName}` });
    },
    [addToast, emitAudit, isLive]
  );

  const activateFailover = useCallback(
    (reason: string) => {
      if (isLive && apiClientRef.current) {
        apiClientRef.current
          .requestFailover(reason)
          .then((res) => {
            addToast({
              message: `Failover pass requested (${res.id.slice(0, 8)}) — awaiting dual-control approval.`,
            });
          })
          .catch((err) => {
            addToast({ message: errorMessage(err, 'Could not request failover pass.') });
          });
        return;
      }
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
    [addToast, emitAudit, isLive]
  );

  const endFailover = useCallback(() => {
    if (isLive) {
      addToast({ message: 'End active failover passes via the security API with pass ID.' });
      return;
    }
    setPosture((prev) => ({
      ...prev,
      state: 'verified',
      failoverExpiresAt: undefined,
      failoverReason: undefined,
    }));
    emitAudit('FAILOVER_ENDED', 'Returned to primary verified office network posture.');
    addToast({ message: 'Office network posture restored to Verified.' });
  }, [addToast, emitAudit, isLive]);

  const toggleDeviceStatus = useCallback(
    (deviceId: string) => {
      if (isLive) {
        addToast({ message: 'Device revocation is managed by your floor administrator.' });
        return;
      }
      setDevices((prev) =>
        prev.map((d) =>
          d.id === deviceId ? { ...d, status: d.status === 'active' ? 'revoked' : 'active' } : d
        )
      );
      emitAudit('SESSION_FROZEN', `Device enrollment toggled for ${deviceId}.`, { severity: 'warn' });
      addToast({ message: 'Device status updated.' });
    },
    [addToast, emitAudit, isLive]
  );

  const freezeUebaSession = useCallback(
    (alertId: string) => {
      if (isLive && apiClientRef.current) {
        apiClientRef.current
          .freezeUebaAlert(alertId)
          .then(() => {
            setUebaAlerts((prev) =>
              prev.map((a) => (a.id === alertId ? { ...a, status: 'frozen' } : a))
            );
            addToast({ message: 'Session frozen and flagged for DPO review.' });
          })
          .catch((err) => {
            addToast({ message: errorMessage(err, 'Failed to freeze session.') });
          });
        return;
      }
      setUebaAlerts((prev) =>
        prev.map((a) => (a.id === alertId ? { ...a, status: 'frozen' } : a))
      );
      emitAudit('SESSION_FROZEN', `Froze session triggered by UEBA alert ${alertId}.`, {
        severity: 'critical',
      });
      addToast({ message: 'Session frozen and flagged for DPO review.' });
    },
    [addToast, emitAudit, isLive]
  );

  const startCall = useCallback(
    (lead: LeadRecord) => {
      if (!hasContactConsent(lead.consent)) {
        openDpdpBlock(lead);
        return;
      }
      if (isLive && apiClientRef.current) {
        void apiClientRef.current.startCall(lead.token).catch((err) => {
          addToast({ message: errorMessage(err, 'Failed to log call start.') });
        });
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
    [addToast, emitAudit, isLive, openDpdpBlock, posture.role]
  );

  const updateCall = useCallback((patch: Partial<CallState>) => {
    setCallState((prev) => ({ ...prev, ...patch }));
  }, []);

  const endCall = useCallback(() => {
    const token = callState.leadToken;
    const durationSec = callState.startedAt
      ? Math.max(0, Math.floor((Date.now() - callState.startedAt) / 1000))
      : 0;
    setCallState(IDLE_CALL_STATE);
    if (token) {
      if (isLive && apiClientRef.current) {
        void apiClientRef.current
          .endCall(token, durationSec, `Masked WebRTC call ended (${durationSec}s).`)
          .catch(() => undefined);
      }
      emitAudit('CALL_ENDED', `Ended WebRTC call on ${token}; disposition drawer opened.`, {
        leadToken: token,
      });
      setDispositionLeadToken(token);
    }
  }, [callState.leadToken, callState.startedAt, emitAudit, isLive]);

  const closeDisposition = useCallback(() => setDispositionLeadToken(null), []);

  const saveDisposition = useCallback(
    (leadToken: OpaqueLeadToken, outcome: string, followUpLabel: string, summary: string) => {
      const previousLead = leads.find((l) => l.token === leadToken);
      const body = `Outcome: ${outcome} · Next: ${followUpLabel}${summary.trim() ? `\n${summary.trim()}` : ''}`;

      if (isLive && apiClientRef.current) {
        const note = `${followUpLabel}${summary.trim() ? ` — ${summary.trim()}` : ''}`;
        apiClientRef.current
          .saveDisposition(leadToken, outcome, note)
          .then((saved) => {
            const ev: ChannelEvent = {
              id: saved.eventId ?? `ev-${Date.now()}`,
              leadToken,
              channel: 'system',
              direction: 'system',
              author: posture.actorName,
              timestamp: saved.savedAt,
              body,
              meta: 'Post-Call Disposition',
            };
            setEvents((prev) => [...prev, ev]);
            setLeads((prev) =>
              prev.map((l) =>
                l.token === leadToken
                  ? {
                      ...l,
                      missedCall: false,
                      slaBreached: false,
                      lastTouchHoursAgo: 0,
                      lastActivityAt: saved.savedAt,
                    }
                  : l
              )
            );
            setDispositionLeadToken(null);
            addToast({
              message: `Saved: ${outcome} · ${followUpLabel}`,
              onUndo: saved.eventId
                ? () => {
                    apiClientRef.current
                      ?.undoDisposition(leadToken, saved.eventId!, saved.savedAt)
                      .then(() => {
                        setEvents((prev) => prev.filter((item) => item.id !== ev.id));
                        if (previousLead) {
                          setLeads((prev) =>
                            prev.map((l) => (l.token === leadToken ? previousLead : l))
                          );
                        }
                      })
                      .catch((err) => {
                        addToast({ message: errorMessage(err, 'Undo window expired.') });
                      });
                  }
                : undefined,
            });
          })
          .catch((err) => {
            addToast({ message: errorMessage(err, 'Failed to save disposition.') });
          });
        return;
      }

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
    [addToast, emitAudit, isLive, leads, posture.actorName]
  );

  const submitWalkInLead = useCallback(
    async (input: {
      fullName: string;
      phoneLast4: string;
      rawPhone?: string;
      email?: string;
      programme: string;
      language: LeadRecord['language'];
      isMinor: boolean;
      promoConsent: boolean;
      recordingConsent: boolean;
    }) => {
      if (isLive && apiClientRef.current) {
        await apiClientRef.current.submitWalkIn({
          displayName: input.fullName,
          programme: input.programme,
          campus: 'Desk QR Kiosk',
          language: input.language,
          phone: input.rawPhone ?? `900000${input.phoneLast4}`,
          email: input.email ?? `walkin.${input.phoneLast4}@desk.local`,
          consentEnquiry: true,
          noticeVersion: `DPDP-R3 v2.1 (${input.language})`,
        });
        return;
      }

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
    [emitAudit, isLive]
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
      analyticsPulse,
      analyticsCpa,
      analyticsStuck,
      dataLoading,
      dataError,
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
      authBooting,
      isAuthenticated,
      signIn,
      signInWithPassword,
      signInWithPasskey,
      bootstrapWorkstationPasskey,
      enrolCurrentWorkstationPasskey,
      signOut,
      loadLeadDetails,
      refreshLiveData,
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
      analyticsPulse,
      analyticsCpa,
      analyticsStuck,
      dataLoading,
      dataError,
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
      authBooting,
      isAuthenticated,
      signIn,
      signInWithPassword,
      signInWithPasskey,
      bootstrapWorkstationPasskey,
      enrolCurrentWorkstationPasskey,
      signOut,
      loadLeadDetails,
      refreshLiveData,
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
