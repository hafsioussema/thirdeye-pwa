export function utcDay(date: Date): string { return date.toISOString().slice(0, 10); }
export function monthDays(month: string): Array<string | null> {
    const [year, m] = month.split('-').map(Number);
    const first = new Date(Date.UTC(year, m - 1, 1));
    const pad = (first.getUTCDay() + 6) % 7;
    return [...Array.from({ length: pad }, () => null), ...Array.from({ length: new Date(Date.UTC(year, m, 0)).getUTCDate() }, (_, i) => utcDay(new Date(Date.UTC(year, m - 1, i + 1))))];
}
export function overlaps(start: string, end: string, otherStart: string, otherEnd: string) { return start <= otherEnd.slice(0, 10) && end >= otherStart.slice(0, 10); }
export function validCalendarRange(start: string, end: string, today: string) { return /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end) && start >= today && end >= start; }
