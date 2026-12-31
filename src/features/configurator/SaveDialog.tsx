import { useEffect, useState } from 'react';
import { useCopy, useShowroom } from '@/app/store';
import { cars } from '@/data/cars';
import { save, toHash } from '@/data/configuration';
import { findPaint, isCustomPaint } from '@/data/paints';
import { findUpholstery } from '@/data/upholsteries';
import { Button, buttonClass } from '@/shared/Button';
import { Dialog } from '@/shared/Dialog';
import { canDownload, shareAddress } from '@/shared/host';
import styles from './SaveDialog.module.css';

interface Props { takePicture: () => Promise<Blob | null>; onClose: () => void }

export function SaveDialog({ takePicture, onClose }: Props) {
  const t = useCopy();
  const configuration = useShowroom((s) => s.configuration);
  const [picture, setPicture] = useState<string | null>(null);
  const [kept, setKept] = useState(true);
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');
  const car = cars[configuration.car];
  const paint = isCustomPaint(configuration.paint) ? t.ownColour : findPaint(configuration.paint).name;

  useEffect(() => {
    let url: string | null = null, gone = false;
    try { setKept(save(window.localStorage, configuration)); } catch { setKept(false); }
    void takePicture().then((blob) => {
      if (!blob || gone) return;
      url = URL.createObjectURL(blob);
      setPicture(url);
    });
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, []); // once: the choices cannot change while this modal is open

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareAddress(toHash(configuration)));
      setCopied('done');
    } catch {
      setCopied('failed');
    }
  };

  return (
    <Dialog title={t.saved.title} onClose={onClose}>
      <div className={styles.picture}>{picture && <img src={picture} alt={t.saved.picture(car.name, paint)} width="1920" height="1080" />}</div>
      <p className={styles.summary}>
        <strong>{car.name}</strong>
        <span>{paint}, {findUpholstery(configuration.upholstery).name}</span>
      </p>
      <p className={styles.note}>{kept ? t.saved.kept : t.saved.notKept}</p>
      <div className={styles.actions}>
        <Button onClick={copyLink}><span role="status">{{ idle: t.saved.copy, done: t.saved.copied, failed: t.saved.copyFailed }[copied]}</span></Button>
        {picture && canDownload && <a className={buttonClass('outlined')} href={picture} download={`${car.id}-${configuration.paint.replace('#', '')}.png`}>{t.saved.download}</a>}
      </div>
    </Dialog>
  );
}
