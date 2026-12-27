import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Lock, Moon, ShieldCheck, Sun, WifiOff } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { GlassSelect } from '@/components/ui/GlassSelect';
import { useLiquidSurface } from '@/hooks/useLiquidSurface';
import type { LeadRecord } from '@/types/domain';

const NOTICES: Record<'English' | 'Hindi' | 'Kannada', string> = {
  English:
    'By submitting, you consent to our admissions team contacting you regarding your selected programme enquiry. You may withdraw consent or request erasure anytime.',
  Hindi:
    'सबमिट करके, आप सहमति देते हैं कि हमारी प्रवेश टीम आपके चुने गए प्रोग्राम की जानकारी के लिए संपर्क कर सकती है। आप कभी भी सहमति वापस ले सकते हैं।',
  Kannada:
    'ಸಲ್ಲಿಸುವ ಮೂಲಕ, ನೀವು ಆಯ್ಕೆಮಾಡಿದ ಕೋರ್ಸ್ ಮಾಹಿತಿಗಾಗಿ ನಮ್ಮ ಪ್ರವೇಶ ತಂಡವು ನಿಮ್ಮನ್ನು ಸಂಪರ್ಕಿಸಲು ಒಪ್ಪುತ್ತೀರಿ. ನೀವು ಯಾವಾಗ ಬೇಕಾದರೂ ಸಮ್ಮತಿಯನ್ನು ಹಿಂಪಡೆಯಬಹುದು.',
};

const PROGRAMMES = [
  'Online MBA — Business Analytics',
  'B.Tech CSE — AI & Systems',
  'M.Sc Data Science & Applied Statistics',
  'Online MCA — Cloud & Security',
  'Study Abroad — Germany & Ireland Track',
  'BBA — Digital Entrepreneurship',
];

const QUEUE_KEY = 'educrm_offline_walkin_count';

export function WalkInPage() {
  const { submitWalkInLead, theme, toggleTheme } = useApp();
  const [noticeLang, setNoticeLang] = useState<'English' | 'Hindi' | 'Kannada'>('English');
  const [offlineMode, setOfflineMode] = useState(false);
  const [pendingOfflineCount, setPendingOfflineCount] = useState<number>(() => {
    try {
      return Number(window.localStorage.getItem(QUEUE_KEY) || '0');
    } catch {
      return 0;
    }
  });

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [programme, setProgramme] = useState(PROGRAMMES[0]);
  const [isMinor, setIsMinor] = useState(false);
  const [promoConsent, setPromoConsent] = useState(false);
  const [recordingConsent, setRecordingConsent] = useState(true);
  const [errors, setErrors] = useState<{ name?: string; phone?: string; submit?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const cardRef = useLiquidSurface<HTMLDivElement>({ maxTiltDeg: 1.8 });

  const validate = () => {
    const next: { name?: string; phone?: string } = {};
    if (fullName.trim().length < 2) next.name = 'Enter the student full name.';
    const digits = phone.replace(/\D/g, '');
    if (digits.length !== 10) next.phone = 'Enter a valid 10-digit Indian mobile number.';
    setErrors(next);
    return next;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const errs = validate();
    if (errs.name) {
      nameRef.current?.focus();
      return;
    }
    if (errs.phone) {
      phoneRef.current?.focus();
      return;
    }

    const digits = phone.replace(/\D/g, '');
    const last4 = digits.slice(-4);
    if (offlineMode) {
      const nextCount = pendingOfflineCount + 1;
      setPendingOfflineCount(nextCount);
      try {
        window.localStorage.setItem(QUEUE_KEY, String(nextCount));
      } catch {
        // Ignore storage errors in private browsing
      }
    } else {
      setSubmitting(true);
      try {
        await submitWalkInLead({
          fullName: fullName.trim(),
          phoneLast4: last4,
          rawPhone: digits,
          programme,
          language: noticeLang as LeadRecord['language'],
          isMinor,
          promoConsent,
          recordingConsent,
        });
      } catch (err) {
        setErrors({
          submit: err instanceof Error ? err.message : 'Check-in failed. Please retry.',
        });
        setSubmitting(false);
        return;
      } finally {
        setSubmitting(false);
      }
    }

    // Clear raw inputs immediately (write-only intake posture)
    setFullName('');
    setPhone('');
    setIsMinor(false);
    setPromoConsent(false);
    setErrors({});
    setSubmitted(true);
  };

  return (
    <div className="relative z-10 min-h-dvh px-4 py-6 sm:py-10">
      <div className="mx-auto w-full max-w-[460px] space-y-4">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/queue"
            className="glass-pill inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Workspace
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="glass-pill inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-secondary)] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setOfflineMode((v) => !v)}
              aria-pressed={offlineMode}
              className="glass-pill inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--ink-secondary)] cursor-pointer"
            >
              <WifiOff className="h-3.5 w-3.5" />
              {offlineMode ? 'Offline Fair Mode On' : 'Simulate Offline'}
            </button>
          </div>
        </div>

        <div
          ref={cardRef}
          className="glass-lens glass-lens-refract glass-specular liquid-enter-modal rounded-[var(--radius-xl)] p-5 sm:p-6 space-y-5"
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-lg font-semibold text-[var(--ink-primary)]">
                Admissions Desk Check-In
              </h1>
              <Badge tone="ok">
                <Lock className="h-3 w-3" /> Write-Only
              </Badge>
            </div>
            <p className="text-xs text-[var(--ink-secondary)]">
              Submitted numbers are encrypted immediately and never displayed back on this kiosk.
            </p>
          </div>

          {pendingOfflineCount > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--status-warn-border)] bg-[var(--status-warn-tint)] backdrop-blur-[12px] px-3 py-2 text-xs text-[var(--status-warn)]">
              <span>{pendingOfflineCount} encrypted check-in(s) queued offline</span>
              {!offlineMode && (
                <Button
                  size="xs"
                  variant="secondary"
                  onClick={() => {
                    setPendingOfflineCount(0);
                    try {
                      window.localStorage.removeItem(QUEUE_KEY);
                    } catch {
                      // ignore
                    }
                  }}
                >
                  Sync now
                </Button>
              )}
            </div>
          )}

          {submitted ? (
            <div className="py-6 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-10 w-10 text-[var(--status-ok)]" />
              <h2 className="text-base font-semibold text-[var(--ink-primary)]">
                Check-in recorded securely
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] max-w-xs mx-auto">
                Your enquiry has been routed to a counsellor. For privacy, submitted details have been cleared from this screen.
              </p>
              <Button variant="primary" size="lg" className="w-full mt-2" onClick={() => setSubmitted(false)}>
                Start Next Check-In
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label htmlFor="wk-name" className="block text-xs font-medium text-[var(--ink-primary)] mb-1.5">
                  Student Full Name
                </label>
                <input
                  ref={nameRef}
                  id="wk-name"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  onBlur={() => {
                    if (fullName && fullName.trim().length < 2) {
                      setErrors((prev) => ({ ...prev, name: 'Enter the student full name.' }));
                    } else {
                      setErrors((prev) => ({ ...prev, name: undefined }));
                    }
                  }}
                  aria-describedby={errors.name ? 'wk-name-err' : undefined}
                  className="glass-input w-full h-11 rounded-full border border-[var(--border-control)] px-4 text-sm text-[var(--ink-primary)]"
                />
                {errors.name && (
                  <p id="wk-name-err" aria-live="polite" className="mt-1 text-xs text-[var(--status-danger)]">
                    {errors.name}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="wk-phone" className="block text-xs font-medium text-[var(--ink-primary)] mb-1.5">
                  Mobile Number (+91)
                </label>
                <input
                  ref={phoneRef}
                  id="wk-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  onBlur={() => {
                    if (phone && phone.replace(/\D/g, '').length !== 10) {
                      setErrors((prev) => ({
                        ...prev,
                        phone: 'Enter a valid 10-digit Indian mobile number.',
                      }));
                    } else {
                      setErrors((prev) => ({ ...prev, phone: undefined }));
                    }
                  }}
                  aria-describedby={errors.phone ? 'wk-phone-err' : 'wk-phone-help'}
                  className="glass-input w-full h-11 rounded-full border border-[var(--border-control)] px-4 text-sm font-mono tabular-nums text-[var(--ink-primary)]"
                />
                {errors.phone ? (
                  <p id="wk-phone-err" aria-live="polite" className="mt-1 text-xs text-[var(--status-danger)]">
                    {errors.phone}
                  </p>
                ) : (
                  <p id="wk-phone-help" className="mt-1 text-[11px] text-[var(--ink-muted)]">
                    Only the last 4 digits appear masked to counsellors.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="wk-programme" className="block text-xs font-medium text-[var(--ink-primary)] mb-1.5">
                  Programme of Interest
                </label>
                <GlassSelect
                  id="wk-programme"
                  ariaLabel="Programme of Interest"
                  size="lg"
                  fullWidth
                  value={programme}
                  onChange={setProgramme}
                  options={PROGRAMMES.map((p) => ({ value: p, label: p }))}
                />
              </div>

              {/* Multilingual DPDP Rule 3 Notice */}
              <div className="glass-recessed rounded-[var(--radius-lg)] border border-[var(--border-subtle)] p-3.5 space-y-2.5">
                <div className="space-y-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-primary)]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--status-ok)]" />
                    DPDP Rule 3 Notice
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['English', 'Hindi', 'Kannada'] as const).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setNoticeLang(lang)}
                        aria-pressed={noticeLang === lang}
                        className={`glass-btn h-9 rounded-full border px-2 text-xs font-medium cursor-pointer ${
                          noticeLang === lang
                            ? 'glass-btn-primary text-[var(--ink-on-accent)]'
                            : 'glass-pill text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {lang}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[11.5px] leading-relaxed text-[var(--ink-secondary)]">
                  {NOTICES[noticeLang]}
                </p>

                <div className="space-y-2 pt-1 text-xs text-[var(--ink-primary)]">
                  <label className="flex items-start gap-2.5 min-h-[28px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isMinor}
                      onChange={(e) => setIsMinor(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[var(--accent-primary)]"
                    />
                    <span>Applicant is under 18 years old (flags Rule 10 parental consent).</span>
                  </label>
                  <label className="flex items-start gap-2.5 min-h-[28px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={promoConsent}
                      onChange={(e) => setPromoConsent(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[var(--accent-primary)]"
                    />
                    <span>Optional: Receive scholarship & webinar updates via WhatsApp/SMS.</span>
                  </label>
                  <label className="flex items-start gap-2.5 min-h-[28px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recordingConsent}
                      onChange={(e) => setRecordingConsent(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[var(--accent-primary)]"
                    />
                    <span>Allow counselling call recording for quality & compliance.</span>
                  </label>
                </div>
              </div>

              {errors.submit && (
                <p role="alert" className="text-xs text-[var(--status-danger)]">
                  {errors.submit}
                </p>
              )}

              <Button type="submit" variant="primary" size="lg" className="w-full" disabled={submitting}>
                {submitting ? 'Submitting…' : 'Submit Secure Check-In'}
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
