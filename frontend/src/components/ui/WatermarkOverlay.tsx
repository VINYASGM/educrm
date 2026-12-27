import { formatAuditTime } from '@/lib/formatters';

interface WatermarkOverlayProps {
  actorId: string;
  workstationId: string;
}

export function WatermarkOverlay({ actorId, workstationId }: WatermarkOverlayProps) {
  const stamp = `${actorId.toUpperCase()} · ${workstationId} · ${formatAuditTime(new Date().toISOString())}`;
  const cells = Array.from({ length: 18 }, (_, i) => i);

  return (
    <div className="watermark-layer" aria-hidden="true">
      <div className="watermark-grid">
        {cells.map((idx) => (
          <span key={idx}>{stamp}</span>
        ))}
      </div>
    </div>
  );
}
