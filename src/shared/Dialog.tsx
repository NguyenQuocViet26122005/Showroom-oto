import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useCopy } from '@/app/store';
import { CloseIcon } from './icons';
import styles from './Dialog.module.css';

interface Props { title: string; onClose: () => void; children: ReactNode }

/** Native modal: focus trap, Esc and the top layer come from the browser. Mounted only while open. */
export function Dialog({ title, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const t = useCopy();

  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    if ('closedBy' in HTMLDialogElement.prototype) return;
    // Safari has no closedby yet: treat a press outside the box as a dismissal
    const outside = (e: MouseEvent) => {
      if (e.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) dialog.close();
    };
    dialog.addEventListener('click', outside);
    return () => dialog.removeEventListener('click', outside);
  }, []);

  // When the content is replaced by a next step, start reading it from the top
  const heading = useRef<HTMLHeadingElement>(null), lastTitle = useRef(title);
  useEffect(() => {
    if (title === lastTitle.current) return;
    lastTitle.current = title;
    heading.current!.focus();
  }, [title]);

  /** Unmounts once the exit transition is over. */
  const leave = () => {
    const running = ref.current?.getAnimations() ?? [];
    void Promise.allSettled(running.map((a) => a.finished)).then(onClose);
  };

  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby={id} onClose={leave} {...{ closedby: 'any' }}>
      <header className={styles.header}>
        <h2 ref={heading} id={id} tabIndex={-1}>{title}</h2>
        <button type="button" className={styles.close} aria-label={t.close} onClick={() => ref.current?.close()}><CloseIcon /></button>
      </header>
      {children}
    </dialog>
  );
}
