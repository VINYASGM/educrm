export interface CountdownInfo {
  expired: boolean;
  urgent: boolean;
  remainingMs: number;
  label: string;
}

export function getCountdown(targetIso: string | undefined, nowMs: number, urgentThresholdHours = 2): CountdownInfo {
  if (!targetIso) {
    return { expired: false, urgent: false, remainingMs: Infinity, label: '—' };
  }
  const diff = new Date(targetIso).getTime() - nowMs;
  if (diff <= 0) {
    return { expired: true, urgent: true, remainingMs: 0, label: 'Expired' };
  }
  const totalMinutes = Math.floor(diff / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const seconds = Math.floor((diff % 60000) / 1000);

  let label: string;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    label = `${days}d ${hours % 24}h`;
  } else if (hours > 0) {
    label = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  } else {
    label = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  return {
    expired: false,
    urgent: diff <= urgentThresholdHours * 3600 * 1000,
    remainingMs: diff,
    label,
  };
}

export function isWithinCallingWindow(date = new Date()): boolean {
  const hour = date.getHours();
  return hour >= 9 && hour < 21;
}
