import { useRef, type RefObject } from 'react';
import { useCopy, useShowroom } from '@/app/store';
import { cars } from '@/data/cars';
import { Button } from '@/shared/Button';
import type { Showroom } from './engine/showroom';
import styles from './Stage.module.css';
import { TurnControl } from './TurnControl';
import { useShowroomEngine } from './useShowroomEngine';
import { ZoomControl } from './ZoomControl';

export function Stage({ engine }: { engine: RefObject<Showroom | null> }) {
  const host = useRef<HTMLDivElement>(null);
  const clear = useRef<HTMLDivElement>(null);
  useShowroomEngine(engine, host, clear);

  return (
    <>
      <div ref={host} className={styles.host} />
      <div className={styles.clear}>
        <div ref={clear} className={styles.space} />
        <StageStatus onRetry={() => engine.current ? engine.current.retry() : location.reload()} />
        <div className={styles.controls}>
          <TurnControl onTurn={(degrees) => engine.current?.turnBy(degrees)} />
          <ZoomControl onZoom={(factor) => engine.current?.zoomBy(factor)} onReset={() => engine.current?.resetZoom()} />
        </div>
      </div>
    </>
  );
}

function StageStatus({ onRetry }: { onRetry: () => void }) {
  const status = useShowroom((s) => s.status);
  const car = useShowroom((s) => cars[s.configuration.car]);
  const t = useCopy();
  if (status.kind === 'failed')
    return (
      <div className={styles.failed} role="alert">
        <p>{t.failed}</p>
        <Button onClick={() => { useShowroom.setState({ status: { kind: 'loading', ratio: 0 } }); onRetry(); }}>{t.retry}</Button>
      </div>
    );
  return (
    <div className={styles.status} role="status">
      {status.kind === 'loading' && (
        <div className={styles.loading}>
          <span>{t.loading(car.name)}</span>
          <span className={styles.track}><span style={{ transform: `scaleX(${Math.max(0.04, status.ratio)})` }} /></span>
        </div>
      )}
    </div>
  );
}
