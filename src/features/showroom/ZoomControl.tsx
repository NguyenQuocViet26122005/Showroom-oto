import { useCopy, useShowroom } from '@/app/store';
import { MinusIcon, PlusIcon } from '@/shared/icons';
import styles from './ZoomControl.module.css';

const STEP = 1.5;

/** Closer and further. The number in the middle leads back to the normal size. */
export function ZoomControl({ onZoom, onReset }: { onZoom: (factor: number) => void; onReset: () => void }) {
  const t = useCopy();
  const zoom = useShowroom((s) => s.zoom);
  const language = useShowroom((s) => s.language);
  const now = `${zoom.toLocaleString(language, { minimumFractionDigits: 1 })}×`;
  return (
    <div className={styles.pill} role="group" aria-label={t.zoom}>
      <button type="button" aria-label={t.zoomOut} onClick={() => onZoom(1 / STEP)}><MinusIcon /></button>
      <button type="button" className={styles.reset} aria-label={t.zoomReset(now)} onClick={onReset} data-changed={zoom !== 1}>{now}</button>
      <button type="button" aria-label={t.zoomIn} onClick={() => onZoom(STEP)}><PlusIcon /></button>
    </div>
  );
}
