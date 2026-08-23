import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        primary: 'bg-primary-500/15 text-primary-600 ring-1 ring-inset ring-primary-400/30 dark:text-primary-300',
        cyan: 'bg-cyan-glow/10 text-sky-soft ring-1 ring-inset ring-cyan-glow/25',
        mint: 'bg-mint/10 text-mint ring-1 ring-inset ring-mint/25',
        lavender: 'bg-lavender/10 text-lavender ring-1 ring-inset ring-lavender/25',
        amber: 'bg-amber-soft/10 text-amber-soft ring-1 ring-inset ring-amber-soft/25',
        rose: 'bg-rose-soft/10 text-rose-soft ring-1 ring-inset ring-rose-soft/25',
        muted: 'bg-surface-raised text-ink-muted ring-1 ring-inset ring-border',
        outline: 'border border-border text-ink-muted'
      }
    },
    defaultVariants: {
      variant: 'muted'
    }
  }
)

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { badgeVariants }
