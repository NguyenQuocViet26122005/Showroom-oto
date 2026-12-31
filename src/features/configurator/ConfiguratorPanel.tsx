import { useCopy, useShowroom } from '@/app/store';
import { Button } from '@/shared/Button';
import styles from './ConfiguratorPanel.module.css';
import { InteriorPicker } from './InteriorPicker';
import { PaintPicker } from './PaintPicker';

export function ConfiguratorPanel() {
  const t = useCopy();
  const open = useShowroom((s) => s.open);
  return (
    <section className={styles.panel} aria-labelledby="make-it-yours">
      <div className={styles.choices}>
        <h2 id="make-it-yours">{t.makeItYours}</h2>
        <PaintPicker />
        <hr />
        <InteriorPicker />
      </div>
      <div className={styles.actions}>
        <Button onClick={() => open('save')}>{t.save}</Button>
        <Button variant="outlined" onClick={() => open('drive')}>{t.book}</Button>
      </div>
    </section>
  );
}
