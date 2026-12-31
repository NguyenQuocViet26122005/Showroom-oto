import { useCopy, useShowroom } from '@/app/store';
import styles from './ViewTabs.module.css';

export function ViewTabs() {
  const t = useCopy();
  const view = useShowroom((s) => s.view);
  const setView = useShowroom((s) => s.setView);
  return (
    <div className={styles.tabs} role="group" aria-label={t.view}>
      {(['exterior', 'interior'] as const).map((v) => (
        <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{t[v]}</button>
      ))}
    </div>
  );
}
