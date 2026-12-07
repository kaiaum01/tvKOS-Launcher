import type { EpgProgram, IptvChannel } from '../types';

export interface ActiveEpgState {
  current: EpgProgram | null;
  next: EpgProgram | null;
  progressPercent: number;
  remainingMin: number;
}

export function formatHourMin(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function getActiveEpg(channel: IptvChannel, nowMs = Date.now()): ActiveEpgState {
  const list = channel.epg || [];
  if (list.length === 0) {
    return { current: null, next: null, progressPercent: 0, remainingMin: 0 };
  }

  let idx = list.findIndex((p) => {
    const start = new Date(p.startTime).getTime();
    const end = new Date(p.endTime).getTime();
    return nowMs >= start && nowMs < end;
  });

  if (idx === -1) {
    idx = 0;
  }

  const current = list[idx];
  const next = list[idx + 1] || null;
  const start = new Date(current.startTime).getTime();
  const end = new Date(current.endTime).getTime();
  const total = Math.max(1, end - start);
  const elapsed = Math.max(0, Math.min(total, nowMs - start));
  const progressPercent = Math.round((elapsed / total) * 100);
  const remainingMin = Math.max(1, Math.ceil((end - nowMs) / 60_000));

  return { current, next, progressPercent, remainingMin };
}
