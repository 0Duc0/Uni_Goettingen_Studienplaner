export function examCalendarDate(value: string): Date | null {
  const parts = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (!parts) return null;
  const year = Number(parts[1]);
  const month = Number(parts[2]) - 1;
  const day = Number(parts[3]);
  const date = new Date(0);
  date.setFullYear(year, month, day);
  date.setHours(12, 0, 0, 0);
  return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day ? date : null;
}

export function daysUntilExam(date: Date, today: Date): number {
  const utcDay = (value: Date) => new Date(0).setUTCFullYear(value.getFullYear(), value.getMonth(), value.getDate());
  return (utcDay(date) - utcDay(today)) / 86_400_000;
}
