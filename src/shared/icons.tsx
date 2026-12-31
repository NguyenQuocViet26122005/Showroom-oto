import type { SVGProps } from 'react';

const Icon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props} />
);
export const CheckIcon = () => <Icon strokeWidth="2.4"><path d="m5.500 12.500 4.200 4.200 8.800-9.400" /></Icon>;
export const PlusIcon = () => <Icon><path d="M12 5v14M5 12h14" /></Icon>;
export const MinusIcon = () => <Icon><path d="M5 12h14" /></Icon>;
export const CloseIcon = () => <Icon><path d="m6 6 12 12M18 6 6 18" /></Icon>;
export const TurnLeftIcon = () => <Icon><path d="M4 12.500C4 15 7.600 17 12 17s8-2 8-4.500S16.400 8 12 8c-1.800 0-3.500.3-4.900.9" /><path d="m10.500 5-3.700 3.900 4 3.100" /></Icon>;
export const TurnRightIcon = () => <Icon style={{ scale: '-1 1' }}><path d="M4 12.500C4 15 7.600 17 12 17s8-2 8-4.500S16.400 8 12 8c-1.800 0-3.500.3-4.900.9" /><path d="m10.500 5-3.700 3.900 4 3.100" /></Icon>;
