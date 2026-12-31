import type { CSSProperties } from 'react';
import { useCopy, useShowroom } from '@/app/store';
import { findPaint, isCustomPaint, paints } from '@/data/paints';
import { CheckIcon, PlusIcon } from '@/shared/icons';
import styles from './PaintPicker.module.css';

const swatch = ([light, dark]: [string, string]) => ({ '--light': light, '--dark': dark }) as CSSProperties;
/** Picks the check mark that stays readable on the swatch. */
const isPale = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
};

export function PaintPicker() {
  const t = useCopy();
  const chosen = useShowroom((s) => s.configuration.paint);
  const choose = useShowroom((s) => s.choose);
  const setView = useShowroom((s) => s.setView);
  const own = isCustomPaint(chosen);
  /** A new colour is best seen from outside. */
  const pick = (paint: string) => { choose({ paint }); setView('exterior'); };

  return (
    <fieldset>
      <legend className={styles.legend}>
        <span>{t.exteriorColour}</span>
        <span className={styles.value}>{own ? t.ownColour : findPaint(chosen).name}</span>
      </legend>
      <div className={styles.grid}>
        {paints.map((p) => (
          <label key={p.id} className={styles.option} style={swatch(p.swatch)}>
            <input type="radio" name="paint" value={p.id} checked={chosen === p.id} onChange={() => pick(p.id)} className="visually-hidden" />
            <span className={styles.dot} data-pale={isPale(p.swatch[0])}><CheckIcon /></span>
            <span>{p.name}</span>
          </label>
        ))}
        <label className={styles.option} style={swatch(own ? [chosen, chosen] : ['#faf7f6', '#faf7f6'])} data-own data-chosen={own}>
          <span className={styles.dot} data-pale={!own || isPale(chosen)}>
            {own ? <CheckIcon /> : <PlusIcon />}
            <input type="color" value={own ? chosen : findPaint(chosen).color} onChange={(e) => pick(e.target.value)} aria-label={t.ownColour} />
          </span>
          <span aria-hidden="true">{t.ownColour}</span>
        </label>
      </div>
    </fieldset>
  );
}
