import { Check, Plus } from 'lucide-react'
import { cn } from '../../lib/utils'

type SkillChipProps = {
  label: string
  tone?: 'match' | 'missing' | 'neutral'
  className?: string
}

export function SkillChip({ label, tone = 'neutral', className }: SkillChipProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset',
        tone === 'match' &&
          'bg-mint/10 text-mint ring-mint/25',
        tone === 'missing' &&
          'bg-rose-soft/8 text-rose-soft/90 ring-rose-soft/20',
        tone === 'neutral' &&
          'bg-surface-raised text-ink-muted ring-border',
        className
      )}
    >
      {tone === 'match' && <Check className="h-3 w-3" />}
      {tone === 'missing' && <Plus className="h-3 w-3" />}
      {label}
    </span>
  )
}
