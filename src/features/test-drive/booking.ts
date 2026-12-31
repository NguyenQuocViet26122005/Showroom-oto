export interface Booking { name: string; email: string; city: number; date: string }
export type BookingErrors = Partial<Record<'name' | 'email' | 'date', true>>;

/** Tomorrow in the visitor's own time zone, as a date input writes it. */
export function tomorrow(now: Date): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

export function validate({ name, email, date }: Booking, earliest: string): BookingErrors {
  return {
    ...(!name.trim() && { name: true as const }),
    ...(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) && { email: true as const }),
    // ISO dates sort as text
    ...((!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < earliest) && { date: true as const }),
  };
}
