import type { MembershipInterval } from '@bosla/shared';

export function membershipEnd(start: Date, interval: MembershipInterval, overrideDays?: number | null) {
  if (overrideDays != null || interval !== 'QUARTERLY') {
    return new Date(start.getTime() + (overrideDays ?? (interval === 'ANNUAL' ? 365 : 30)) * 86400000);
  }
  // Keep UTC time and clamp the original day to the target month's last day.
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 4, 0);
  end.setUTCDate(Math.min(start.getUTCDate(), end.getUTCDate()));
  return end;
}
