import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  EyeOff,
  KeyRound,
  Laptop,
  Lock,
  Moon,
  ScrollText,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ROLE_ACTORS, useApp } from '@/app/AppContext';
import { Button } from '@/components/ui/Button';
import { GlassSelect } from '@/components/ui/GlassSelect';
import { useLiquidSurface } from '@/hooks/useLiquidSurface';
import { resolvePostLoginPath } from '@/lib/authNavigation';
import { formatPasskeyError, isWebAuthnSupported } from '@/lib/webauthn';
import { cn } from '@/lib/cn';
import type { UserRole } from '@/types/identity';

const ROLE_OPTIONS: { value: UserRole; label: string; description: string }[] = (
  ['counsellor', 'team_lead', 'manager', 'dpo'] as UserRole[]
).map((role) => ({
  value: role,
  label: `${ROLE_ACTORS[role].name} · ${ROLE_ACTORS[role].label}`,
  description: ROLE_ACTORS[role].desk,
}));

const SECURITY_PILLARS: { icon: LucideIcon; title: string; description: string }[] = [
  {
    icon: ShieldCheck,
    title: 'Office network & passkey gate',
    description: 'Sign-in requires the verified campus egress and a hardware-bound workstation key.',
  },
  {
    icon: EyeOff,
    title: 'Masked student PII by default',
    description: 'Contact details stay masked in the browser and never leave the server vault in raw form.',
  },
  {
    icon: ScrollText,
    title: 'Append-only audit trail',
    description: 'Every sign-in, view, and outbound message is sealed into a 1-year immutable ledger.',
  },
];

const WORK_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    isAuthenticated,
    posture,
    apiMode,
    signIn,
    signInWithPassword,
    signInWithPasskey,
    bootstrapWorkstationPasskey,
    theme,
    toggleTheme,
  } = useApp();
  const [selectedRole, setSelectedRole] = useState<UserRole>(posture.role);
  const [email, setEmail] = useState(ROLE_ACTORS[posture.role].email);
  const [password, setPassword] = useState('');
  const [authMethod, setAuthMethod] = useState<'password' | 'passkey'>('password');
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  const [bootstrapOpen, setBootstrapOpen] = useState(false);
  const [bootstrapToken, setBootstrapToken] = useState('');
  const [workstationLabel, setWorkstationLabel] = useState(ROLE_ACTORS[posture.role].desk);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const lensRef = useLiquidSurface<HTMLDivElement>({ maxTiltDeg: 1.2 });
  const webauthnSupported = apiMode !== 'live' || isWebAuthnSupported();
  const isPasswordMode = apiMode === 'live' && authMethod === 'password';

  const requestedPath = (location.state as { from?: unknown } | null)?.from;

  useEffect(() => {
    if (isAuthenticated) return;
    const timer = window.setTimeout(() => emailRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated]);

  if (isAuthenticated) {
    return <Navigate to={resolvePostLoginPath(posture.role, requestedPath)} replace />;
  }

  const handleRoleChange = (nextRole: UserRole) => {
    setSelectedRole(nextRole);
    setEmail(ROLE_ACTORS[nextRole].email);
    setWorkstationLabel(ROLE_ACTORS[nextRole].desk);
    setError(undefined);
  };

  const handleBootstrap = async () => {
    if (pending) return;
    if (!bootstrapToken.trim()) {
      setError('Enter the server PASSKEY_BOOTSTRAP_TOKEN to enrol your first passkey.');
      return;
    }
    if (workstationLabel.trim().length < 2) {
      setError('Enter a workstation label of at least 2 characters.');
      return;
    }
    setError(undefined);
    setPending(true);
    try {
      const verifiedRole = await bootstrapWorkstationPasskey({
        role: selectedRole,
        bootstrapToken: bootstrapToken.trim(),
        label: workstationLabel.trim(),
      });
      setBootstrapToken('');
      navigate(resolvePostLoginPath(verifiedRole, requestedPath), { replace: true });
    } catch (err) {
      setError(formatPasskeyError(err));
    } finally {
      setPending(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const trimmed = email.trim();
    if (!WORK_EMAIL_PATTERN.test(trimmed)) {
      setError('Enter a valid work email address.');
      emailRef.current?.focus();
      return;
    }
    if (apiMode !== 'live') {
      signIn(selectedRole);
      navigate(resolvePostLoginPath(selectedRole, requestedPath), { replace: true });
      return;
    }
    if (isPasswordMode) {
      if (!password) {
        setError('Enter your password.');
        passwordRef.current?.focus();
        return;
      }
      setPending(true);
      try {
        const verifiedRole = await signInWithPassword(trimmed, password);
        setPassword('');
        navigate(resolvePostLoginPath(verifiedRole, requestedPath), { replace: true });
      } catch (err) {
        setError(formatPasskeyError(err));
      } finally {
        setPending(false);
      }
      return;
    }
    if (!webauthnSupported) {
      setError('This browser does not support WebAuthn passkeys.');
      return;
    }
    setPending(true);
    try {
      const verifiedRole = await signInWithPasskey(selectedRole);
      navigate(resolvePostLoginPath(verifiedRole, requestedPath), { replace: true });
    } catch (err) {
      setError(formatPasskeyError(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <main
      id="main-content"
      className="relative z-10 flex min-h-dvh flex-col px-3 py-3 sm:px-5 sm:py-5 lg:px-7 lg:py-6"
    >
      <header className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-3 px-1 pb-3 sm:pb-4">
        <div className="flex items-center gap-2.5 lg:invisible">
          <span
            aria-hidden="true"
            className="glass-btn-primary inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-[var(--ink-on-accent)]"
          >
            E
          </span>
          <span className="text-[13.5px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
            EduCRM
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="hidden text-xs text-[var(--ink-secondary)] sm:inline">
            Secure admissions workspace
          </span>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="glass-pill inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-[1280px] flex-1 gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
        <aside
          aria-label="EduCRM security overview"
          className="glass-pane hidden flex-col justify-between overflow-hidden rounded-[var(--radius-xl)] p-8 lg:flex xl:p-12"
        >
          <div>
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="glass-btn-primary inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-[var(--ink-on-accent)]"
              >
                E
              </span>
              <div>
                <p className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
                  EduCRM
                </p>
                <p className="text-xs text-[var(--ink-secondary)]">Admissions workspace</p>
              </div>
            </div>

            <div className="mt-10 max-w-[560px] space-y-4 xl:mt-14">
              <p className="text-[clamp(2.1rem,3.5vw,3.4rem)] font-semibold leading-[1.04] tracking-[-0.045em] text-[var(--ink-primary)]">
                One student, one pane. Zero exfiltration.
              </p>
              <p className="max-w-[46ch] text-sm leading-relaxed text-[var(--ink-secondary)]">
                Every enquiry, call, and consent record stays inside one hardened admissions desk —
                built for Indian floors that answer to DPDP.
              </p>
            </div>
          </div>

          <div className="mt-8">
            <ul className="border-t border-[var(--border-subtle)]">
              {SECURITY_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <li
                    key={pillar.title}
                    className="flex items-start gap-3.5 border-b border-[var(--border-subtle)] py-3.5 last:border-b-0 xl:py-4"
                  >
                    <span className="glass-recessed mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--ink-primary)]">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                        {pillar.title}
                      </p>
                      <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                        {pillar.description}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="pt-5 text-[11px] text-[var(--ink-muted)]">
              Built for DPDP-ready admissions teams across India.
            </p>
          </div>
        </aside>

        <section
          aria-labelledby="signin-title"
          className="flex items-start justify-center py-2 sm:py-4 lg:items-center"
        >
          <div
            ref={lensRef}
            className="glass-lens glass-lens-refract glass-specular liquid-enter-modal w-full max-w-[468px] rounded-[var(--radius-xl)] p-5 sm:p-8 lg:p-9"
          >
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)]">
                <span className="glass-recessed inline-flex h-7 w-7 items-center justify-center rounded-full">
                  {isPasswordMode ? (
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </span>
                {isPasswordMode ? 'Workspace sign-in' : 'Passkey access'}
              </div>
              <h1
                id="signin-title"
                className="text-[clamp(1.5rem,1.2rem+1vw,2rem)] font-semibold leading-tight tracking-[-0.035em] text-[var(--ink-primary)]"
              >
                Sign in to EduCRM
              </h1>
              <p className="max-w-[40ch] text-[13px] leading-relaxed text-[var(--ink-secondary)]">
                {isPasswordMode
                  ? 'Use your work email and password to resume your admissions desk.'
                  : 'Verify your account and workstation passkey to resume your admissions desk.'}
              </p>
            </div>

            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4 sm:mt-7">
              {apiMode === 'live' && (
                <div
                  role="tablist"
                  aria-label="Sign-in method"
                  className="glass-recessed grid grid-cols-2 rounded-full border border-[var(--border-default)] p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMethod === 'password'}
                    onClick={() => {
                      setAuthMethod('password');
                      setError(undefined);
                    }}
                    className={cn(
                      'glass-btn h-8 rounded-full text-xs font-medium cursor-pointer',
                      authMethod === 'password'
                        ? 'glass-card glass-card-selected text-[var(--ink-primary)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    )}
                  >
                    Email & Password
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMethod === 'passkey'}
                    onClick={() => {
                      setAuthMethod('passkey');
                      setError(undefined);
                    }}
                    className={cn(
                      'glass-btn h-8 rounded-full text-xs font-medium cursor-pointer',
                      authMethod === 'passkey'
                        ? 'glass-card glass-card-selected text-[var(--ink-primary)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    )}
                  >
                    Passkey (Optional)
                  </button>
                </div>
              )}

              <div>
                <label
                  htmlFor="signin-account"
                  className="mb-1.5 block text-xs font-medium text-[var(--ink-primary)]"
                >
                  Account
                </label>
                <GlassSelect<UserRole>
                  id="signin-account"
                  ariaLabel="Select account"
                  size="lg"
                  fullWidth
                  value={selectedRole}
                  onChange={handleRoleChange}
                  options={ROLE_OPTIONS}
                />
              </div>

              <div>
                <label
                  htmlFor="signin-email"
                  className="mb-1.5 block text-xs font-medium text-[var(--ink-primary)]"
                >
                  Work Email
                </label>
                <input
                  ref={emailRef}
                  id="signin-email"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (error) setError(undefined);
                  }}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'signin-email-err' : undefined}
                  className="glass-input h-11 w-full rounded-full border border-[var(--border-control)] px-4 text-sm text-[var(--ink-primary)]"
                />
                {!isPasswordMode && error && (
                  <p
                    id="signin-email-err"
                    role="alert"
                    className="mt-1.5 text-xs text-[var(--status-danger)]"
                  >
                    {error}
                  </p>
                )}
              </div>

              {isPasswordMode && (
                <div>
                  <label
                    htmlFor="signin-password"
                    className="mb-1.5 block text-xs font-medium text-[var(--ink-primary)]"
                  >
                    Password
                  </label>
                  <input
                    ref={passwordRef}
                    id="signin-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (error) setError(undefined);
                    }}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'signin-email-err' : undefined}
                    className="glass-input h-11 w-full rounded-full border border-[var(--border-control)] px-4 text-sm text-[var(--ink-primary)]"
                  />
                  {error && (
                    <p
                      id="signin-email-err"
                      role="alert"
                      className="mt-1.5 text-xs text-[var(--status-danger)]"
                    >
                      {error}
                    </p>
                  )}
                </div>
              )}

              <div className="glass-recessed flex items-start gap-2.5 rounded-[var(--radius-lg)] px-3.5 py-3 text-xs leading-relaxed text-[var(--ink-secondary)]">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-ok)]"
                  aria-hidden="true"
                />
                <span>
                  {isPasswordMode
                    ? 'Verified with scrypt password hashing, HttpOnly session cookie, CSRF protection, and audit logging.'
                    : apiMode === 'live'
                      ? webauthnSupported
                        ? 'Hardware/platform WebAuthn passkey bound to this workstation.'
                        : 'WebAuthn is unavailable in this browser. Switch to a supported browser to sign in.'
                      : 'Demo session — simulated WebAuthn passkey (no real password required).'}
                </span>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
                disabled={pending || (!isPasswordMode && !webauthnSupported)}
              >
                {isPasswordMode ? (
                  <Lock className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                )}
                {pending
                  ? isPasswordMode
                    ? 'Signing in…'
                    : 'Verifying passkey…'
                  : isPasswordMode
                    ? 'Sign in'
                    : 'Sign in with Passkey'}
              </Button>
            </form>

            {apiMode === 'live' && !isPasswordMode && webauthnSupported && (
              <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setBootstrapOpen((v) => !v);
                    setError(undefined);
                  }}
                  aria-expanded={bootstrapOpen}
                  className="text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  {bootstrapOpen
                    ? 'Hide first-time passkey setup'
                    : 'First time on this account? Enrol initial passkey'}
                </button>
                {bootstrapOpen && (
                  <div className="mt-3 space-y-2.5">
                    <div>
                      <label
                        htmlFor="bootstrap-label"
                        className="mb-1 block text-[11px] font-medium text-[var(--ink-secondary)]"
                      >
                        Workstation label
                      </label>
                      <input
                        id="bootstrap-label"
                        type="text"
                        value={workstationLabel}
                        onChange={(e) => setWorkstationLabel(e.target.value)}
                        className="glass-input h-9 w-full rounded-full border border-[var(--border-control)] px-3.5 text-xs text-[var(--ink-primary)]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="bootstrap-token"
                        className="mb-1 block text-[11px] font-medium text-[var(--ink-secondary)]"
                      >
                        Bootstrap token
                      </label>
                      <input
                        id="bootstrap-token"
                        type="password"
                        autoComplete="off"
                        value={bootstrapToken}
                        onChange={(e) => setBootstrapToken(e.target.value)}
                        placeholder="PASSKEY_BOOTSTRAP_TOKEN"
                        className="glass-input h-9 w-full rounded-full border border-[var(--border-control)] px-3.5 text-xs font-mono text-[var(--ink-primary)]"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="w-full"
                      disabled={pending}
                      onClick={() => void handleBootstrap()}
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      {pending ? 'Enrolling passkey…' : 'Enrol First Passkey & Sign In'}
                    </Button>
                  </div>
                )}
              </div>
            )}

            <div className="mt-5 space-y-2 border-t border-[var(--border-subtle)] pt-4">
              <p className="flex items-start gap-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                <Laptop className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Closing this tab ends your session. Shared workstation? Sign out before stepping
                  away.
                </span>
              </p>
              <p className="flex items-start gap-2 text-xs leading-relaxed text-[var(--ink-muted)]">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isPasswordMode
                    ? 'Need an account? Ask your floor admin to provision access.'
                    : 'Need access? Ask your floor admin to enrol this workstation passkey.'}
                </span>
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
