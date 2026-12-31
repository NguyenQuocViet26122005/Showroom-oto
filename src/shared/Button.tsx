import type { ButtonHTMLAttributes } from 'react';
import styles from './Button.module.css';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: 'filled' | 'outlined' }

export const Button = ({ variant = 'filled', type = 'button', className = '', ...rest }: Props) => (
  <button type={type} className={`${styles.button} ${styles[variant]} ${className}`} {...rest} />
);
/** For real links that should look like a button. */
export const buttonClass = (variant: 'filled' | 'outlined') => `${styles.button} ${styles[variant]}`;
