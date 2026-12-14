import clsx, { type ClassValue } from 'clsx';

/** 合并类名的小工具，保持组件内类名可读。 */
export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}
