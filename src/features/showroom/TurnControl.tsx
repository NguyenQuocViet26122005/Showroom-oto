import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useCopy, useShowroom } from '@/app/store';
import { TurnLeftIcon, TurnRightIcon } from '@/shared/icons';
import { sideOf } from './engine/bearing';
import styles from './TurnControl.module.css';

const STEP = 45, FINE = 10;

/** The "360° view" pill: a hint at rest, a read-out while the car turns, and the keyboard's way to turn it. */
export function TurnControl({ onTurn }: { onTurn: (degrees: number) => void }) {
  const t = useCopy();
  const view = useShowroom((s) => s.view);
  const bearing = useShowroom((s) => s.bearing);
  const turning = useRecentChange(bearing, view);
  const place = view === 'exterior' ? `${t.sides[sideOf(bearing)]}, ${bearing}°` : `${bearing}°`;

  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowRight: FINE, ArrowUp: FINE, ArrowLeft: -FINE, ArrowDown: -FINE, PageUp: STEP, PageDown: -STEP }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    onTurn(step);
  };

  return (
    <div className={styles.pill}>
      <button type="button" aria-label={t.turnLeft} onClick={() => onTurn(-STEP)}><TurnLeftIcon /></button>
      <div
        className={styles.readout}
        role="slider"
        tabIndex={0}
        aria-label={t.turn[view]}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={bearing}
        aria-valuetext={place}
        onKeyDown={onKeyDown}
      >
        <span data-shown={!turning}>{t.hint[view]}</span>
        <span data-shown={turning} aria-hidden="true">{place}</span>
      </div>
      <button type="button" aria-label={t.turnRight} onClick={() => onTurn(STEP)}><TurnRightIcon /></button>
    </div>
  );
}

/** True while `value` keeps changing and for a moment after. A change of `scope` does not count. */
function useRecentChange(value: number, scope: string): boolean {
  const [recent, setRecent] = useState(false);
  const last = useRef({ value, scope });
  useEffect(() => {
    const same = last.current.value === value || last.current.scope !== scope;
    last.current = { value, scope };
    if (same) return;
    setRecent(true);
    const timer = setTimeout(() => setRecent(false), 1400);
    return () => clearTimeout(timer);
  }, [value, scope]);
  return recent;
}
