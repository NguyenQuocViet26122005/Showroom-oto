import { useEffect, type RefObject } from 'react';
import { useShowroom } from '@/app/store';
import { Showroom } from './engine/showroom';

/** Creates the 3D scene inside `host` and keeps it in step with the store. */
export function useShowroomEngine(engine: RefObject<Showroom | null>, host: RefObject<HTMLElement | null>, clear: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    host.current!.append(canvas);
    const { setState, getState, subscribe } = useShowroom;
    const fail = (error: unknown) => {
      console.error(error);
      setState({ status: { kind: 'failed' } });
    };

    let showroom: Showroom;
    try {
      showroom = new Showroom(canvas, clear.current!, getState().configuration, {
        onTurn: (bearing) => setState({ bearing }),
        onZoom: (zoom) => setState({ zoom }),
        onProgress: (ratio) => setState({ status: { kind: 'loading', ratio } }),
        onReady: () => setState({ status: { kind: 'ready' } }),
        onThumbnails: (car, pictures) => setState((s) => ({ thumbnails: { ...s.thumbnails, [car]: pictures } })),
        onError: fail,
      });
    } catch (error) {
      fail(error);
      return () => canvas.remove();
    }
    engine.current = showroom;
    if (getState().view === 'interior') showroom.setView('interior');
    const unsubscribe = subscribe((now, before) => {
      if (now.configuration !== before.configuration) showroom.apply(now.configuration);
      if (now.view !== before.view) showroom.setView(now.view);
      // On short phones the finish picker can be a full viewport below the car.
      if (now.view !== before.view || now.configuration.upholstery !== before.configuration.upholstery) {
        const rect = canvas.getBoundingClientRect();
        if (rect.top < -16 && matchMedia('(max-width: 999px)').matches)
          canvas.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      }
    });
    return () => {
      unsubscribe();
      showroom.dispose();
      canvas.remove();
      engine.current = null;
    };
  }, [engine, host, clear]);
}
