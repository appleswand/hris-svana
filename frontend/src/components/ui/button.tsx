import type { ComponentProps } from 'react'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function Button({ className, variant = 'default', type = 'button', ...props }: ComponentProps<'button'> & {
  variant?: 'default' | 'outline' | 'icon';
}) {
  return <button type={type} className={twMerge(clsx(
    variant === 'default' && 'primary', variant === 'icon' && 'icon-button', className,
  ))} {...props} />
}
