'use client'

import { Check, Sparkles, Wand2 } from 'lucide-react'
import type { ResumeExtract } from '../../lib/types'
import { SkillChip } from '../features/skill-chip'
import { cn } from '../../lib/utils'

interface ResumeExtractPreviewProps {
  structure: ResumeExtract
  applied: boolean
  onApply: () => void
  existingSkills: number
  existingProjects: number
}

export default function ResumeExtractPreview({
  structure,
  applied,
  onApply,
  existingSkills,
  existingProjects
}: ResumeExtractPreviewProps) {
  const skills = structure.skills ?? []
  const projects = structure.projects ?? []
  const certs = structure.certifications ?? []
  const langs = structure.languages ?? []
  const links = structure.links ?? {}
  const education = structure.education ?? []
  const hasLinks = Boolean(links.linkedin || links.github || links.portfolio)

  const newSkills = Math.max(0, skills.length - existingSkills)
  const newProjects = Math.max(0, projects.length - existingProjects)

  return (
    <div className="overflow-hidden rounded-2xl border border-primary-400/25 bg-primary-500/8">
      <div className="flex items-center gap-3 border-b border-border px-5 py-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-mint/25 bg-mint/10">
          <Sparkles className="h-5 w-5 text-mint" />
        </span>
        <div>
          <h3 className="font-display text-base font-bold text-ink-fg">What we found in your resume</h3>
          <p className="text-[13px] text-ink-muted">
            {newSkills > 0 && <>{newSkills} new skill{newSkills === 1 ? '' : 's'} · </>}
            {newProjects > 0 && <>{newProjects} new project{newProjects === 1 ? '' : 's'} · </>}
            {education.length > 0 && <>education · </>}
            {certs.length > 0 && <>{certs.length} certification{certs.length === 1 ? '' : 's'} · </>}
            {langs.length > 0 && <>{langs.length} language{langs.length === 1 ? '' : 's'} · </>}
            {hasLinks ? 'links' : 'no links found'}
          </p>
        </div>
      </div>

      <div className="space-y-4 px-5 py-4">
        {skills.length > 0 && (
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Skills detected</p>
            <div className="flex flex-wrap gap-1.5">
              {skills.slice(0, 16).map((s) => (
                <SkillChip key={s} label={s} tone="match" />
              ))}
              {skills.length > 16 && <SkillChip label={`+${skills.length - 16} more`} tone="neutral" />}
            </div>
          </div>
        )}

        {projects.length > 0 && (
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Projects</p>
            <ul className="space-y-1.5">
              {projects.slice(0, 4).map((p) => (
                <li key={p.name} className="flex items-start gap-2 text-[13px] text-ink-muted">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-mint" />
                  <span className="min-w-0">
                    <span className="font-medium text-ink-fg">{p.name}</span>
                    {p.description && <span className="text-ink-faint"> — {p.description.slice(0, 90)}</span>}
                    {p.link && <span className="block truncate text-[11px] text-primary-700 dark:text-primary-300">{p.link}</span>}
                  </span>
                </li>
              ))}
              {projects.length > 4 && <li className="text-[12px] text-ink-faint">+{projects.length - 4} more project{projects.length === 5 ? '' : 's'}</li>}
            </ul>
          </div>
        )}

        {education.length > 0 && (
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Education</p>
            {education.slice(0, 2).map((e) => (
              <p key={e} className="text-[13px] text-ink-muted">{e}</p>
            ))}
          </div>
        )}

        {(certs.length > 0 || langs.length > 0 || hasLinks) && (
          <div className="flex flex-wrap gap-2 text-[12px] text-ink-muted">
            {certs.map((c) => (
              <span key={c} className="rounded-lg border border-border bg-surface-raised px-2.5 py-1">{c}</span>
            ))}
            {langs.map((l) => (
              <span key={l} className="rounded-lg border border-border bg-surface-raised px-2.5 py-1">{l}</span>
            ))}
            {links.linkedin && <span className="rounded-lg border border-border bg-surface-raised px-2.5 py-1">LinkedIn ✓</span>}
            {links.github && <span className="rounded-lg border border-border bg-surface-raised px-2.5 py-1">GitHub ✓</span>}
            {links.portfolio && <span className="rounded-lg border border-border bg-surface-raised px-2.5 py-1">Portfolio ✓</span>}
          </div>
        )}

        <button
          type="button"
          onClick={onApply}
          disabled={applied}
          className={cn(
            'inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-all duration-300',
            applied
              ? 'border border-mint/30 bg-mint/10 text-mint'
              : 'bg-gradient-to-b from-mint to-emerald-500 text-ink-950 shadow-[0_8px_28px_-8px_rgba(52,211,153,0.6)] hover:-translate-y-0.5'
          )}
        >
          {applied ? (
            <>
              <Check className="h-4 w-4" /> Added to your profile
            </>
          ) : (
            <>
              <Wand2 className="h-4 w-4" /> Use these details
            </>
          )}
        </button>
        {applied && (
          <p className="text-center text-[12px] text-ink-faint">
            Everything is editable below — tweak anything before you continue.
          </p>
        )}
      </div>
    </div>
  )
}
