import { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  FileText,
  Lock,
  PanelRightClose,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Users,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import type { DocChecklistItem, LeadRecord } from '@/types/domain';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Overlay } from '@/components/ui/Overlay';
import { WatermarkOverlay } from '@/components/ui/WatermarkOverlay';

export function ContextInspectorPane({
  lead,
  actorId,
  workstationId,
  onClose,
  onAddAltContact,
  onToggleOptOut,
  onInsertSnippet,
  onSelectHouseholdMember,
  onDocPreview,
}: {
  lead: LeadRecord;
  actorId: string;
  workstationId: string;
  onClose?: () => void;
  onAddAltContact: (last4: string, rawPhone?: string) => void;
  onToggleOptOut: () => void;
  onInsertSnippet: (text: string) => void;
  onSelectHouseholdMember: (token: string) => void;
  onDocPreview: (doc: DocChecklistItem) => void;
}) {
  const [altOpen, setAltOpen] = useState(false);
  const [altPhone, setAltPhone] = useState('');
  const [altError, setAltError] = useState('');
  const [previewDoc, setPreviewDoc] = useState<DocChecklistItem | null>(null);

  const handleSaveAlt = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = altPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      setAltError('Enter a valid 10-digit mobile number.');
      return;
    }
    onAddAltContact(digits.slice(-4), digits);
    setAltPhone('');
    setAltError('');
    setAltOpen(false);
  };

  return (
    <aside
      aria-label="Student context and compliance inspector"
      className="glass-pane watermark-surface flex h-full w-full flex-col overflow-y-auto rounded-[var(--radius-xl)]"
    >
      <WatermarkOverlay actorId={actorId} workstationId={workstationId} />

      <div className="relative z-[2] divide-y divide-[var(--border-subtle)]">
        {/* Masked Identity Card */}
        <section className="p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-xs font-semibold text-[var(--ink-primary)] truncate">Masked Identity</h3>
              <span className="inline-flex items-center gap-1 text-[10.5px] text-[var(--ink-muted)] shrink-0">
                <Lock className="h-3 w-3" /> Server-masked
              </span>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Hide context inspector"
                title="Hide context inspector"
                className="glass-pill inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <PanelRightClose className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <dl className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--ink-secondary)]">Phone</dt>
              <dd className="pii-protected font-mono text-[var(--ink-primary)] tabular-nums">
                {lead.maskedPhone}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--ink-secondary)]">Email</dt>
              <dd className="pii-protected font-mono text-[var(--ink-primary)] truncate">
                {lead.maskedEmail}
              </dd>
            </div>
            {lead.maskedGovtId && (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--ink-secondary)]">ID Ref</dt>
                <dd className="pii-protected font-mono text-[var(--ink-primary)] tabular-nums">
                  {lead.maskedGovtId}
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--ink-secondary)]">Token</dt>
              <dd className="font-mono text-[11px] text-[var(--ink-muted)]">{lead.token}</dd>
            </div>
          </dl>

          <div className="flex items-center justify-between gap-2 pt-1">
            <Button size="xs" variant="secondary" onClick={() => setAltOpen(true)}>
              <Plus className="h-3 w-3" />
              Blind Add Alt #{lead.alternateCount > 0 ? ` (${lead.alternateCount})` : ''}
            </Button>
            <span
              className="inline-flex items-center gap-1 text-[10.5px] text-[var(--ink-muted)]"
              title="Copy and CSV export blocked on counsellor workstation"
            >
              <Copy className="h-3 w-3 line-through" /> Export locked
            </span>
          </div>
        </section>

        {/* DPDP Consent Strip */}
        <section className="p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[var(--ink-primary)]">DPDP Compliance</h3>
            <span className="text-[10.5px] text-[var(--ink-muted)]">{lead.consent.noticeVersion}</span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Badge tone={lead.consent.enquiry ? 'ok' : 'neutral'}>
              <ShieldCheck className="h-3 w-3" /> Enquiry
            </Badge>
            <Badge tone={lead.consent.promo ? 'ok' : 'neutral'}>Promo</Badge>
            <Badge tone={lead.consent.recording ? 'ok' : 'warn'}>
              Recording {lead.consent.recording ? 'On' : 'Off'}
            </Badge>
            {lead.consent.isMinor && (
              <Badge tone="warn">
                <ShieldAlert className="h-3 w-3" /> Under-18 (Rule 10)
              </Badge>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleOptOut}
            className="text-[11.5px] font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
          >
            {lead.consent.optedOut
              ? 'Restore consent (demo toggle)'
              : 'Sync cross-channel opt-out'}
          </button>
        </section>

        {/* Household & Multi-Programme */}
        {lead.household.length > 0 && (
          <section className="p-4 space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
              <Users className="h-3.5 w-3.5 text-[var(--ink-secondary)]" /> Household
            </h3>
            <ul className="space-y-1.5">
              {lead.household.map((m) => (
                <li key={m.token}>
                  <button
                    type="button"
                    onClick={() => onSelectHouseholdMember(m.token)}
                    className={cn(
                      'glass-card glass-card-interactive w-full rounded-[var(--radius-md)] px-2.5 py-2 text-left cursor-pointer',
                      m.token === lead.token && 'glass-card-selected'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
                        {m.name}
                      </span>
                      <span className="text-[10.5px] text-[var(--ink-muted)] shrink-0">
                        {m.relation}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--ink-secondary)] truncate">{m.programme}</p>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Approved Fee & UGC-DEB Co-Pilot */}
        <section className="p-4 space-y-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent-primary)]" /> Approved Vault
          </h3>
          <div className="space-y-2">
            {[...lead.snippets]
              .sort((a, b) => {
                const aMatch = lead.programme.toLowerCase().includes(a.programme.toLowerCase().split(' ')[0]) ? 1 : 0;
                const bMatch = lead.programme.toLowerCase().includes(b.programme.toLowerCase().split(' ')[0]) ? 1 : 0;
                return bMatch - aMatch;
              })
              .slice(0, 2)
              .map((sn) => (
              <div
                key={sn.id}
                className="glass-card rounded-[var(--radius-md)] p-2.5 space-y-1.5"
              >
                <p className="text-xs font-medium text-[var(--ink-primary)]">{sn.title}</p>
                <p className="text-[11px] text-[var(--ink-secondary)] leading-relaxed line-clamp-3">
                  {sn.body}
                </p>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[10px] text-[var(--ink-muted)] truncate">
                    {sn.sourceLabel} · {sn.lastVerified}
                  </span>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => onInsertSnippet(sn.body)}
                    className="text-[var(--accent-primary)] px-1.5"
                  >
                    Insert
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Sandboxed Watermarked Document Checklist */}
        <section className="p-4 space-y-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
            <FileText className="h-3.5 w-3.5 text-[var(--ink-secondary)]" /> Documents
          </h3>
          {lead.docs.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">No documents requested yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {lead.docs.map((doc) => (
                <li
                  key={doc.id}
                  className="glass-card flex items-center justify-between gap-2 rounded-[var(--radius-md)] px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--ink-primary)] truncate">
                      {doc.label}
                    </p>
                    <Badge
                      tone={
                        doc.status === 'verified'
                          ? 'ok'
                          : doc.status === 'pending'
                            ? 'warn'
                            : 'neutral'
                      }
                      className="mt-1"
                    >
                      {doc.status === 'verified' && <CheckCircle2 className="h-3 w-3" />}
                      {doc.status}
                    </Badge>
                  </div>
                  {doc.status !== 'missing' && (
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => {
                        setPreviewDoc(doc);
                        onDocPreview(doc);
                      }}
                    >
                      View
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Blind Add Alternate Contact Dialog */}
      <Overlay
        open={altOpen}
        onClose={() => setAltOpen(false)}
        title="Blind Add Alternate Contact"
        description="Write-only server submission. The full number is never returned to browser state."
        widthClass="max-w-sm"
      >
        <form onSubmit={handleSaveAlt} className="space-y-3">
          <div>
            <label htmlFor="blind-alt-phone" className="block text-xs font-medium text-[var(--ink-primary)] mb-1">
              Parent / Alternate Mobile Number
            </label>
            <input
              id="blind-alt-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={altPhone}
              onChange={(e) => {
                setAltPhone(e.target.value);
                if (altError) setAltError('');
              }}
              onBlur={() => {
                if (altPhone && altPhone.replace(/\D/g, '').length < 10) {
                  setAltError('Enter a valid 10-digit mobile number.');
                }
              }}
              aria-describedby={altError ? 'blind-alt-error' : undefined}
              placeholder="10-digit mobile number"
              className="glass-input w-full h-9 rounded-[var(--radius-md)] border border-[var(--border-control)] px-3 text-sm text-[var(--ink-primary)]"
            />
            {altError && (
              <p id="blind-alt-error" aria-live="polite" className="mt-1 text-xs text-[var(--status-danger)]">
                {altError}
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setAltOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Store Masked Contact
            </Button>
          </div>
        </form>
      </Overlay>

      {/* Sandboxed Watermarked Document Preview */}
      <Overlay
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.label ?? 'Document Preview'}
        description="Sandboxed viewer — downloads and right-click saves disabled; access logged."
      >
        {previewDoc && (
          <div className="glass-card watermark-surface rounded-[var(--radius-lg)] p-8 text-center space-y-3 overflow-hidden">
            <WatermarkOverlay actorId={actorId} workstationId={workstationId} />
            <div className="relative z-[2] space-y-2">
              <FileText className="mx-auto h-10 w-10 text-[var(--ink-muted)]" />
              <p className="text-sm font-medium text-[var(--ink-primary)]">{previewDoc.label}</p>
              <p className="text-xs text-[var(--ink-secondary)] max-w-sm mx-auto">
                {previewDoc.previewNote}
              </p>
              <Badge tone="neutral">Watermarked Session · No Download</Badge>
            </div>
          </div>
        )}
      </Overlay>
    </aside>
  );
}
