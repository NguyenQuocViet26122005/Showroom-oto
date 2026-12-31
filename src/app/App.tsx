import { useEffect, useRef, type CSSProperties } from 'react';
import { cars } from '@/data/cars';
import { fromHash, toHash } from '@/data/configuration';
import { findPaint } from '@/data/paints';
import { ConfiguratorPanel } from '@/features/configurator/ConfiguratorPanel';
import { SaveDialog } from '@/features/configurator/SaveDialog';
import type { Showroom } from '@/features/showroom/engine/showroom';
import { Stage } from '@/features/showroom/Stage';
import { ViewTabs } from '@/features/showroom/ViewTabs';
import { TestDriveDialog } from '@/features/test-drive/TestDriveDialog';
import styles from './App.module.css';
import { Header } from './Header';
import { useCopy, useShowroom } from './store';

export function App() {
  const t = useCopy();
  const configuration = useShowroom((s) => s.configuration);
  const language = useShowroom((s) => s.language);
  const view = useShowroom((s) => s.view);
  const dialog = useShowroom((s) => s.dialog);
  const open = useShowroom((s) => s.open);
  const engine = useRef<Showroom | null>(null);
  const title = t.title(cars[configuration.car].name);

  // The address bar always holds the current car, so any copy of it is a share link
  // (after a pause: browsers limit how often it may change, and mixing a colour changes it constantly)
  useEffect(() => {
    const timer = setTimeout(() => location.replace(`#${toHash(configuration)}`), 250);
    return () => clearTimeout(timer);
  }, [configuration]);
  useEffect(() => {
    const follow = () => {
      const linked = fromHash(location.hash), { configuration: now, choose } = useShowroom.getState();
      if (linked && toHash(linked) !== toHash(now)) choose(linked);
    };
    addEventListener('hashchange', follow);
    return () => removeEventListener('hashchange', follow);
  }, []);
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = `${title} (${t.concept})`;
  }, [language, title, t]);

  return (
    <div className={styles.showroom} data-view={view} style={{ '--tint': findPaint(configuration.paint).color } as CSSProperties}>
      <div className={styles.stage}><Stage engine={engine} /></div>
      <div className={styles.top}>
        <Header />
        <h1>{title}</h1>
        <div className={styles.under}>
          <ViewTabs />
          <p className={styles.concept}>{t.concept}</p>
        </div>
      </div>
      <main className={styles.panel}><ConfiguratorPanel /></main>
      <footer className={styles.note}>{t.note}</footer>
      {dialog === 'save' && <SaveDialog takePicture={() => engine.current?.photographCar() ?? Promise.resolve(null)} onClose={() => open(null)} />}
      {dialog === 'drive' && <TestDriveDialog onClose={() => open(null)} />}
    </div>
  );
}
