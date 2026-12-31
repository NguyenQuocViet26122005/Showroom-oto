import { useEffect } from 'react';
import { useCopy, useShowroom } from '@/app/store';
import { cabinPictures } from '@/data/cabins';
import { upholsteries } from '@/data/upholsteries';
import { CheckIcon } from '@/shared/icons';
import styles from './InteriorPicker.module.css';

/** Each finish is shown on the real cabin model. Choosing one also takes the visitor inside to see it. */
export function InteriorPicker() {
  const t = useCopy();
  const chosen = useShowroom((s) => s.configuration.upholstery);
  const pictures = useShowroom((s) => s.thumbnails[s.configuration.car]);
  const choose = useShowroom((s) => s.choose);
  const setView = useShowroom((s) => s.setView);

  // Those of the other car as well, so that changing cars finds them ready
  useEffect(() => {
    for (const url of Object.values(cabinPictures).flatMap((p) => Object.values(p)))
      Object.assign(new Image(), { fetchPriority: 'low', src: url });
  }, []);

  return (
    <fieldset>
      <legend className={styles.legend}>{t.interiorFinish}</legend>
      <div className={styles.grid}>
        {upholsteries.map((u) => (
          <label key={u.id} className={styles.option} style={{ background: `linear-gradient(145deg, ${u.swatch[0]}, ${u.swatch[1]})` }}>
            <input
              type="radio"
              name="upholstery"
              value={u.id}
              checked={chosen === u.id}
              onChange={() => { choose({ upholstery: u.id }); setView('interior'); }}
              onClick={() => { if (chosen === u.id) setView('interior'); }}
              className="visually-hidden"
            />
            {pictures?.[u.id] && <img src={pictures[u.id]} alt="" width="600" height="396" fetchPriority="high" />}
            <span className={styles.name}>
              <span className={styles.chip} style={{ background: `linear-gradient(145deg, ${u.swatch[0]}, ${u.swatch[1]})` }} />
              {u.name}
            </span>
            <span className={styles.check}><CheckIcon /></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
