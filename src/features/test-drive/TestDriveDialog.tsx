import { useId, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { useCopy, useShowroom } from '@/app/store';
import { cars } from '@/data/cars';
import { Button, buttonClass } from '@/shared/Button';
import { Dialog } from '@/shared/Dialog';
import styles from './TestDriveDialog.module.css';
import { tomorrow, validate, type Booking, type BookingErrors } from './booking';

export function TestDriveDialog({ onClose }: { onClose: () => void }) {
  const t = useCopy();
  const language = useShowroom((s) => s.language);
  const car = useShowroom((s) => cars[s.configuration.car]);
  const earliest = tomorrow(new Date());
  const [booking, setBooking] = useState<Booking>({ name: '', email: '', city: 0, date: '' });
  const [touched, setTouched] = useState<Partial<Record<keyof BookingErrors, boolean>>>({});
  const [done, setDone] = useState(false);
  const errors = validate(booking, earliest);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTouched({ name: true, email: true, date: true });
    const first = (['name', 'email', 'date'] as const).find((k) => errors[k]);
    if (first) (e.currentTarget.elements.namedItem(first) as HTMLElement).focus();
    else setDone(true);
  };
  const field = (key: 'name' | 'email' | 'date') => ({
    name: key,
    value: booking[key],
    error: touched[key] && errors[key] ? t.drive.errors[key] : undefined,
    onChange: (e: { target: { value: string } }) => setBooking({ ...booking, [key]: e.target.value }),
    onBlur: () => { if (booking[key]) setTouched({ ...touched, [key]: true }); },
  });

  if (done)
    return (
      <Dialog title={t.drive.doneTitle} onClose={onClose}>
        <dl className={styles.summary}>
          <dt>{t.drive.car}</dt><dd>Volvo {car.name}</dd>
          <dt>{t.drive.name}</dt><dd>{booking.name.trim()}</dd>
          <dt>{t.drive.city}</dt><dd>{t.drive.cities[booking.city]}</dd>
          <dt>{t.drive.date}</dt><dd>{new Date(`${booking.date}T12:00`).toLocaleDateString(language === 'vi' ? 'vi-VN' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</dd>
        </dl>
        <p className={styles.intro} role="status">{t.drive.done}</p>
        <div className={styles.actions}>
          <a className={buttonClass('filled')} href={car.page} target="_blank" rel="noreferrer">{t.drive.official(car.name)}</a>
          <Button variant="outlined" onClick={() => setDone(false)}>{t.drive.edit}</Button>
        </div>
      </Dialog>
    );

  return (
    <Dialog title={t.drive.title(car.name)} onClose={onClose}>
      <p className={styles.intro}>{t.drive.intro}</p>
      <form className={styles.form} onSubmit={submit} noValidate>
        <Field label={t.drive.name} autoComplete="name" {...field('name')} />
        <Field label={t.drive.email} type="email" inputMode="email" autoComplete="email" {...field('email')} />
        <label className={styles.field}>
          <span>{t.drive.city}</span>
          <select value={booking.city} onChange={(e) => setBooking({ ...booking, city: Number(e.target.value) })}>
            {t.drive.cities.map((c, i) => <option key={c} value={i}>{c}</option>)}
          </select>
        </label>
        <Field label={t.drive.date} type="date" min={earliest} {...field('date')} />
        <Button type="submit">{t.drive.submit}</Button>
      </form>
    </Dialog>
  );
}

function Field({ label, error, ...input }: { label: string; error: string | undefined } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <input id={id} required aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} {...input} />
      {error && <p id={`${id}-error`} className={styles.error}>{error}</p>}
    </div>
  );
}
