/** Accept only complete, valid date proposals, including legacy database records. */
export function validProposedDates<T extends { startsAt?: string | Date | null; endsAt?: string | Date | null }>(dates: T | null | undefined): T | null {
  if (!dates || !isoBookingDay(dates.startsAt) || !isoBookingDay(dates.endsAt)) return null;
  return dates;
}

export function isoBookingDay(value: string | Date | null | undefined): string {
  if (value == null || value === '') return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : '';
}
