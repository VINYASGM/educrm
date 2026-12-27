import { useState } from 'react';
import { Check } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { Overlay } from '@/components/ui/Overlay';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';

const OUTCOMES = [
  'Connected — Interested',
  'Callback Requested',
  'Brochure / Fee Sent',
  'No Answer',
  'Busy / Cut',
  'Not Interested',
  'Wrong Number / Suppress',
];

const FOLLOW_UPS = [
  'In 2 hours',
  'Today 6:00 PM',
  'Tomorrow 10:30 AM',
  'In 3 days',
  'No follow-up needed',
];

export function DispositionDrawer() {
  const { leads, dispositionLeadToken, closeDisposition, saveDisposition } = useApp();
  const [outcome, setOutcome] = useState('');
  const [summary, setSummary] = useState('');

  const lead = leads.find((l) => l.token === dispositionLeadToken);

  const handleClose = () => {
    setOutcome('');
    setSummary('');
    closeDisposition();
  };

  const handleFollowUpClick = (followUpLabel: string) => {
    if (!lead || !outcome) return;
    saveDisposition(lead.token, outcome, followUpLabel, summary);
    setOutcome('');
    setSummary('');
  };

  return (
    <Overlay
      open={Boolean(lead)}
      onClose={handleClose}
      title="2-Click Post-Call Disposition"
      description={
        lead
          ? `${lead.displayName} · ${lead.maskedPhone} — click outcome, then next follow-up to save.`
          : ''
      }
      side="right"
      widthClass="max-w-md"
    >
      <div className="space-y-5">
        {/* Step 1: Outcome */}
        <div>
          <p className="text-xs font-semibold text-[var(--ink-primary)] mb-2">
            1. Call outcome
          </p>
          <div className="flex flex-wrap gap-2">
            {OUTCOMES.map((item) => {
              const selected = outcome === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setOutcome(item)}
                  aria-pressed={selected}
                  className={cn(
                    'glass-btn inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium cursor-pointer',
                    selected
                      ? 'glass-btn-primary text-[var(--ink-on-accent)]'
                      : 'glass-btn-secondary text-[var(--ink-primary)]'
                  )}
                >
                  {selected && <Check className="h-3.5 w-3.5" />}
                  {item}
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Summary */}
        <div>
          <label
            htmlFor="disp-summary"
            className="block text-xs font-semibold text-[var(--ink-primary)] mb-1.5"
          >
            Optional summary note
          </label>
          <textarea
            id="disp-summary"
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Brief student/parent context (logged to timeline)…"
            className="glass-input w-full rounded-[var(--radius-md)] border border-[var(--border-default)] px-3 py-2 text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
          />
        </div>

        {/* Step 2: Follow-up (saves immediately on click!) */}
        <div>
          <p className="text-xs font-semibold text-[var(--ink-primary)] mb-2">
            2. Next follow-up (saves immediately with 10 s Undo)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {FOLLOW_UPS.map((slot) => (
              <Button
                key={slot}
                variant="secondary"
                size="md"
                disabled={!outcome}
                onClick={() => handleFollowUpClick(slot)}
                className="justify-start"
              >
                {slot}
              </Button>
            ))}
          </div>
          {!outcome && (
            <p className="mt-2 text-[11px] text-[var(--ink-muted)]">
              Pick an outcome above to enable one-click save.
            </p>
          )}
        </div>
      </div>
    </Overlay>
  );
}
