import { draw, type Order } from './patterns';

addEventListener('message', ({ data: { id, order } }: MessageEvent<{ id: number; order: Order }>) => {
  const pattern = draw(order);
  postMessage({ id, pattern }, { transfer: [pattern.data.buffer] });
});
