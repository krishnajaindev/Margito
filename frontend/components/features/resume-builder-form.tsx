'use client'

import { useState, useEffect } from 'react'
import { Plus, Trash2, FileDown, User, Briefcase, GraduationCap, Wrench, FolderGit2, Award, Globe, Trophy, Users, BookOpen, Newspaper, Heart, Lightbulb, Zap } from 'lucide-react'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Textarea } from '../ui/textarea'
import { useAuth } from '../../lib/auth'
import type { ProfileOutput } from '../../lib/types'
import { apiGet } from '../../lib/api-client'

interface ExperienceEntry {
  id: string
  title: string
  company: string
  dates: string
  bullets: string
}

interface EducationEntry {
  id: string
  degree: string
  institution: string
  year: string
  details: string
}

interface ProjectEntry {
  id: string
  name: string
  tech: string
  description: string
}

let _counter = 0
function uid() { return `x${++_counter}_${Date.now()}` }

export default function ResumeBuilderForm() {
  const { user } = useAuth()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Personal info
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [location, setLocation] = useState('')
  const [linkedin, setLinkedin] = useState('')
  const [github, setGithub] = useState('')
  const [website, setWebsite] = useState('')
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [yearsExp, setYearsExp] = useState('')

  // Dynamic sections
  const [experience, setExperience] = useState<ExperienceEntry[]>([])
  const [education, setEducation] = useState<EducationEntry[]>([])
  const [skills, setSkills] = useState<string[]>([])
  const [skillInput, setSkillInput] = useState('')
  const [projects, setProjects] = useState<ProjectEntry[]>([])
  const [certifications, setCertifications] = useState<string[]>([])
  const [certInput, setCertInput] = useState('')
  const [languages, setLanguages] = useState<string[]>([])
  const [langInput, setLangInput] = useState('')
  const [jobDescription, setJobDescription] = useState('')

  // Extended sections
  const [achievements, setAchievements] = useState<string[]>([])
  const [achInput, setAchInput] = useState('')
  const [leadership, setLeadership] = useState<string[]>([])
  const [leadInput, setLeadInput] = useState('')
  const [training, setTraining] = useState<string[]>([])
  const [trainInput, setTrainInput] = useState('')
  const [publications, setPublications] = useState<string[]>([])
  const [pubInput, setPubInput] = useState('')
  const [volunteer, setVolunteer] = useState<string[]>([])
  const [volInput, setVolInput] = useState('')
  const [coursework, setCoursework] = useState<string[]>([])
  const [courseInput, setCourseInput] = useState('')
  const [competitions, setCompetitions] = useState<string[]>([])
  const [compInput, setCompInput] = useState('')

  // Pre-fill from profile
  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const profile = await apiGet<ProfileOutput>('/profiles/me').catch(() => null)
        if (!active || !profile) return
        setName(profile.name || user?.name || '')
        setEmail(profile.email || '')
        setPhone(profile.phone || '')
        setLocation(profile.location || '')
        setTitle(profile.current_job_title || '')
        setSummary(profile.summary || '')
        setYearsExp(String(profile.years_of_experience || ''))
        if (profile.skills?.length) {
          setSkills(profile.skills.map(s => s.name))
        }
        if (profile.experience?.length) {
          setExperience(profile.experience.map(exp => {
            const lines = exp.split('\n')
            const header = lines[0] || ''
            const parts = header.split('|').map(s => s.trim())
            return {
              id: uid(),
              title: parts[0] || '',
              company: parts[1] || '',
              dates: parts[2] || '',
              bullets: lines.slice(1).map(l => l.replace(/^[-•*]\s*/, '').trim()).filter(Boolean).join('\n'),
            }
          }))
        }
        if (profile.education_level || profile.field_of_study || profile.education_institution) {
          setEducation([{
            id: uid(),
            degree: [profile.education_level, profile.field_of_study].filter(Boolean).join(' in '),
            institution: profile.education_institution || '',
            year: String(profile.graduation_year || ''),
            details: '',
          }])
        }
        if (profile.projects?.length) {
          setProjects(profile.projects.map(p => ({
            id: uid(), name: p.name || '', tech: '', description: p.description || '',
          })))
        }
        if (profile.certifications?.length) setCertifications(profile.certifications)
        if (profile.languages?.length) setLanguages(profile.languages)
        if (profile.achievements?.length) setAchievements(profile.achievements)
        if (profile.leadership?.length) setLeadership(profile.leadership)
        if (profile.training?.length) setTraining(profile.training)
        if (profile.publications?.length) setPublications(profile.publications)
        if (profile.volunteer?.length) setVolunteer(profile.volunteer)
        if (profile.coursework?.length) setCoursework(profile.coursework)
        if (profile.competitions?.length) setCompetitions(profile.competitions)
        const links = profile.links || {}
        if (links.linkedin) setLinkedin(links.linkedin)
        if (links.github) setGithub(links.github)
        if (links.website) setWebsite(links.website)
      } catch { /* no profile yet */ }
    })()
    return () => { active = false }
  }, [user?.name])

  function addExperience() {
    setExperience(prev => [...prev, { id: uid(), title: '', company: '', dates: '', bullets: '' }])
  }
  function removeExperience(id: string) {
    setExperience(prev => prev.filter(e => e.id !== id))
  }
  function updateExperience(id: string, field: keyof ExperienceEntry, value: string) {
    setExperience(prev => prev.map(e => e.id === id ? { ...e, [field]: value } : e))
  }

  function addEducation() {
    setEducation(prev => [...prev, { id: uid(), degree: '', institution: '', year: '', details: '' }])
  }
  function removeEducation(id: string) {
    setEducation(prev => prev.filter(e => e.id !== id))
  }
  function updateEducation(id: string, field: keyof EducationEntry, value: string) {
    setEducation(prev => prev.map(e => e.id === id ? { ...e, [field]: value } : e))
  }

  function addProject() {
    setProjects(prev => [...prev, { id: uid(), name: '', tech: '', description: '' }])
  }
  function removeProject(id: string) {
    setProjects(prev => prev.filter(p => p.id !== id))
  }
  function updateProject(id: string, field: keyof ProjectEntry, value: string) {
    setProjects(prev => prev.map(p => p.id === id ? { ...p, [field]: value } : p))
  }

  function addTag(input: string, setter: (v: string[]) => void, current: string[]) {
    const val = input.trim()
    if (val && !current.includes(val)) {
      setter([...current, val])
    }
  }
  function removeTag(index: number, setter: (v: string[]) => void, current: string[]) {
    setter(current.filter((_, i) => i !== index))
  }

  function formatExperience(entries: ExperienceEntry[]): string[] {
    return entries
      .filter(e => e.title || e.company)
      .map(e => {
        const header = [e.title, e.company, e.dates].filter(Boolean).join(' | ')
        const bullets = e.bullets
          .split('\n')
          .map(b => b.trim())
          .filter(b => b.length > 0)
          .map(b => b.startsWith('-') ? b : `- ${b}`)
          .join('\n')
        return bullets ? `${header}\n${bullets}` : header
      })
  }

  function formatEducation(entries: EducationEntry[]): string[] {
    return entries
      .filter(e => e.degree || e.institution)
      .map(e => [e.degree, e.institution, e.year, e.details].filter(Boolean).join(' | '))
  }

  function formatProjects(entries: ProjectEntry[]): { name: string; description: string; tech: string }[] {
    return entries
      .filter(p => p.name)
      .map(p => ({ name: p.name, description: p.description, tech: p.tech }))
  }

  async function handleGenerate() {
    if (!name.trim()) {
      setError('Name is required to generate a resume.')
      return
    }
    setLoading(true)
    setError(null)

    const payload = {
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      location: location.trim(),
      linkedin: linkedin.trim(),
      github: github.trim(),
      website: website.trim(),
      title: title.trim(),
      summary: summary.trim(),
      years_of_experience: yearsExp ? parseInt(yearsExp) : null,
      experience: formatExperience(experience),
      education: formatEducation(education),
      skills,
      projects: formatProjects(projects),
      certifications,
      languages,
      job_description: jobDescription.trim(),
      achievements,
      leadership,
      training,
      publications,
      volunteer,
      coursework,
      competitions,
    }

    try {
      const res = await fetch('/api/resume/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => null)
        throw new Error(data?.detail || 'Failed to generate PDF')
      }

      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      const disposition = res.headers.get('content-disposition') || ''
      const match = disposition.match(/filename="?([^"]+)"?/)
      a.download = match?.[1] || `${name.trim().replace(/\s+/g, '_')}_Resume.pdf`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-8">
      {/* Personal Info */}
      <Section icon={User} title="Personal Information">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Full Name *" id="r-name" value={name} onChange={e => setName(e.target.value)} placeholder="John Doe" />
          <Input label="Email" id="r-email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="john@example.com" />
          <Input label="Phone" id="r-phone" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+1 234 567 890" />
          <Input label="Location" id="r-location" value={location} onChange={e => setLocation(e.target.value)} placeholder="San Francisco, CA" />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Input label="LinkedIn" id="r-linkedin" value={linkedin} onChange={e => setLinkedin(e.target.value)} placeholder="linkedin.com/in/you" />
          <Input label="GitHub" id="r-github" value={github} onChange={e => setGithub(e.target.value)} placeholder="github.com/you" />
          <Input label="Website" id="r-website" value={website} onChange={e => setWebsite(e.target.value)} placeholder="yoursite.com" />
        </div>
      </Section>

      {/* Professional Title + Summary */}
      <Section icon={Briefcase} title="Professional Profile">
        <Input label="Professional Title" id="r-title" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Senior Software Engineer" />
        <div className="mt-4">
          <Input label="Years of Experience" id="r-years" type="number" value={yearsExp} onChange={e => setYearsExp(e.target.value)} placeholder="e.g. 4" className="max-w-[160px]" />
        </div>
        <div className="mt-4">
          <Textarea label="Professional Summary" id="r-summary" rows={4} value={summary} onChange={e => setSummary(e.target.value)}
            placeholder="Briefly describe your professional background, key strengths, and career objectives. The AI will enhance this for your resume." />
        </div>
      </Section>

      {/* Experience */}
      <Section icon={Briefcase} title="Work Experience" onAdd={addExperience}>
        {experience.length === 0 && (
          <p className="text-sm text-ink-faint italic">Add your work history. The AI will enhance descriptions with metrics and action verbs.</p>
        )}
        {experience.map((exp) => (
          <div key={exp.id} className="rounded-xl border border-border bg-surface-raised p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="grid flex-1 gap-3 sm:grid-cols-2">
                <Input label="Job Title" id={`exp-t-${exp.id}`} value={exp.title} onChange={e => updateExperience(exp.id, 'title', e.target.value)} placeholder="Software Engineer" />
                <Input label="Company" id={`exp-c-${exp.id}`} value={exp.company} onChange={e => updateExperience(exp.id, 'company', e.target.value)} placeholder="Google" />
              </div>
              <button onClick={() => removeExperience(exp.id)} className="mt-6 rounded-lg p-2 text-ink-faint hover:bg-rose-soft/10 hover:text-rose-soft transition-colors cursor-pointer">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <Input label="Dates" id={`exp-d-${exp.id}`} value={exp.dates} onChange={e => updateExperience(exp.id, 'dates', e.target.value)} placeholder="Jan 2022 - Present" />
            <Textarea label="Achievements & Responsibilities (one per line, start with -)" id={`exp-b-${exp.id}`} rows={4} value={exp.bullets} onChange={e => updateExperience(exp.id, 'bullets', e.target.value)}
              placeholder="- Led migration to microservices, reducing deploy time by 80%\n- Built real-time analytics dashboard serving 2M users" />
          </div>
        ))}
      </Section>

      {/* Education */}
      <Section icon={GraduationCap} title="Education" onAdd={addEducation}>
        {education.length === 0 && (
          <p className="text-sm text-ink-faint italic">Add your educational background.</p>
        )}
        {education.map((edu) => (
          <div key={edu.id} className="rounded-xl border border-border bg-surface-raised p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="grid flex-1 gap-3 sm:grid-cols-2">
                <Input label="Degree / Certificate" id={`edu-d-${edu.id}`} value={edu.degree} onChange={e => updateEducation(edu.id, 'degree', e.target.value)} placeholder="B.Tech Computer Science" />
                <Input label="Institution" id={`edu-i-${edu.id}`} value={edu.institution} onChange={e => updateEducation(edu.id, 'institution', e.target.value)} placeholder="IIT Delhi" />
              </div>
              <button onClick={() => removeEducation(edu.id)} className="mt-6 rounded-lg p-2 text-ink-faint hover:bg-rose-soft/10 hover:text-rose-soft transition-colors cursor-pointer">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Year / GPA" id={`edu-y-${edu.id}`} value={edu.year} onChange={e => updateEducation(edu.id, 'year', e.target.value)} placeholder="2022 | CGPA: 8.7/10" />
              <Input label="Additional Details" id={`edu-x-${edu.id}`} value={edu.details} onChange={e => updateEducation(edu.id, 'details', e.target.value)} placeholder="Honors, coursework, etc." />
            </div>
          </div>
        ))}
      </Section>

      {/* Skills */}
      <Section icon={Wrench} title="Technical Skills">
        <TagInput
          placeholder="Type a skill and press Enter"
          value={skillInput}
          onChange={setSkillInput}
          onAdd={() => { addTag(skillInput, setSkills, skills); setSkillInput('') }}
          tags={skills}
          onRemove={(i) => removeTag(i, setSkills, skills)}
        />
      </Section>

      {/* Projects */}
      <Section icon={FolderGit2} title="Projects" onAdd={addProject}>
        {projects.length === 0 && (
          <p className="text-sm text-ink-faint italic">Add key projects. Include tech stack and impact metrics.</p>
        )}
        {projects.map((proj) => (
          <div key={proj.id} className="rounded-xl border border-border bg-surface-raised p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="grid flex-1 gap-3 sm:grid-cols-2">
                <Input label="Project Name" id={`proj-n-${proj.id}`} value={proj.name} onChange={e => updateProject(proj.id, 'name', e.target.value)} placeholder="OpenTaskManager" />
                <Input label="Tech Stack" id={`proj-t-${proj.id}`} value={proj.tech} onChange={e => updateProject(proj.id, 'tech', e.target.value)} placeholder="React, Node.js, PostgreSQL" />
              </div>
              <button onClick={() => removeProject(proj.id)} className="mt-6 rounded-lg p-2 text-ink-faint hover:bg-rose-soft/10 hover:text-rose-soft transition-colors cursor-pointer">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <Textarea label="Description & Impact" id={`proj-d-${proj.id}`} rows={2} value={proj.description} onChange={e => updateProject(proj.id, 'description', e.target.value)}
              placeholder="Built open-source tool with 1.2K GitHub stars. Reduced processing costs by 35%." />
          </div>
        ))}
      </Section>

      {/* Certifications */}
      <Section icon={Award} title="Certifications">
        <TagInput
          placeholder="Add certification and press Enter"
          value={certInput}
          onChange={setCertInput}
          onAdd={() => { addTag(certInput, setCertifications, certifications); setCertInput('') }}
          tags={certifications}
          onRemove={(i) => removeTag(i, setCertifications, certifications)}
        />
      </Section>

      {/* Languages */}
      <Section icon={Globe} title="Languages">
        <TagInput
          placeholder="Add language and press Enter"
          value={langInput}
          onChange={setLangInput}
          onAdd={() => { addTag(langInput, setLanguages, languages); setLangInput('') }}
          tags={languages}
          onRemove={(i) => removeTag(i, setLanguages, languages)}
        />
      </Section>

      {/* Achievements */}
      <Section icon={Trophy} title="Achievements & Awards">
        <TagInput
          placeholder="e.g. Won Best Hackathon at TechCrunch 2023"
          value={achInput}
          onChange={setAchInput}
          onAdd={() => { addTag(achInput, setAchievements, achievements); setAchInput('') }}
          tags={achievements}
          onRemove={(i) => removeTag(i, setAchievements, achievements)}
        />
      </Section>

      {/* Leadership */}
      <Section icon={Users} title="Leadership & Activities">
        <TagInput
          placeholder="e.g. Led team of 5 engineers at hackathon"
          value={leadInput}
          onChange={setLeadInput}
          onAdd={() => { addTag(leadInput, setLeadership, leadership); setLeadInput('') }}
          tags={leadership}
          onRemove={(i) => removeTag(i, setLeadership, leadership)}
        />
      </Section>

      {/* Training */}
      <Section icon={BookOpen} title="Training & Workshops">
        <TagInput
          placeholder="e.g. AWS re:Invent 2023 serverless workshop"
          value={trainInput}
          onChange={setTrainInput}
          onAdd={() => { addTag(trainInput, setTraining, training); setTrainInput('') }}
          tags={training}
          onRemove={(i) => removeTag(i, setTraining, training)}
        />
      </Section>

      {/* Publications */}
      <Section icon={Newspaper} title="Publications & Research">
        <TagInput
          placeholder="e.g. Distributed Consensus in Microservices (IEEE, 2023)"
          value={pubInput}
          onChange={setPubInput}
          onAdd={() => { addTag(pubInput, setPublications, publications); setPubInput('') }}
          tags={publications}
          onRemove={(i) => removeTag(i, setPublications, publications)}
        />
      </Section>

      {/* Volunteer */}
      <Section icon={Heart} title="Volunteer Work">
        <TagInput
          placeholder="e.g. Taught coding to underserved youth at Code.org"
          value={volInput}
          onChange={setVolInput}
          onAdd={() => { addTag(volInput, setVolunteer, volunteer); setVolInput('') }}
          tags={volunteer}
          onRemove={(i) => removeTag(i, setVolunteer, volunteer)}
        />
      </Section>

      {/* Coursework */}
      <Section icon={Lightbulb} title="Relevant Coursework">
        <TagInput
          placeholder="e.g. Data Structures & Algorithms, Machine Learning"
          value={courseInput}
          onChange={setCourseInput}
          onAdd={() => { addTag(courseInput, setCoursework, coursework); setCourseInput('') }}
          tags={coursework}
          onRemove={(i) => removeTag(i, setCoursework, coursework)}
        />
      </Section>

      {/* Competitions */}
      <Section icon={Zap} title="Competitions & Hackathons">
        <TagInput
          placeholder="e.g. 1st place at Google Code Jam 2023"
          value={compInput}
          onChange={setCompInput}
          onAdd={() => { addTag(compInput, setCompetitions, competitions); setCompInput('') }}
          tags={competitions}
          onRemove={(i) => removeTag(i, setCompetitions, competitions)}
        />
      </Section>

      {/* Job Description */}
      <Section icon={Briefcase} title="Target Job Description (Optional)">
        <Textarea label="Paste a job posting to optimize your resume for this specific role" id="r-jd" rows={5} value={jobDescription} onChange={e => setJobDescription(e.target.value)}
          placeholder="Paste a job description here. The AI will extract and incorporate relevant keywords into your resume." />
      </Section>

      {/* Error */}
      {error && (
        <div className="rounded-xl border border-rose-soft/25 bg-rose-soft/8 px-4 py-3 text-sm text-rose-soft">
          {error}
        </div>
      )}

      {/* Generate Button */}
      <div className="flex justify-center pt-2 pb-8">
        <Button onClick={handleGenerate} loading={loading} disabled={loading || !name.trim()} size="lg" className="min-w-[240px]">
          {!loading && <FileDown className="h-5 w-5" />}
          {loading ? 'Generating your resume…' : 'Generate Professional Resume'}
        </Button>
      </div>
    </div>
  )
}


function Section({ icon: Icon, title, children, onAdd }: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  children: React.ReactNode
  onAdd?: () => void
}) {
  return (
    <div className="rounded-3xl border border-border bg-surface-raised/50 p-6 sm:p-7">
      <div className="mb-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary-400/20 bg-primary-500/10">
            <Icon className="h-5 w-5 text-primary-600 dark:text-primary-400" />
          </span>
          <h3 className="font-display text-lg font-bold text-ink-fg">{title}</h3>
        </div>
        {onAdd && (
          <Button variant="outline" size="sm" onClick={onAdd}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        )}
      </div>
      <div className="space-y-4">{children}</div>
    </div>
  )
}


function TagInput({ placeholder, value, onChange, onAdd, tags, onRemove }: {
  placeholder: string
  value: string
  onChange: (v: string) => void
  onAdd: () => void
  tags: string[]
  onRemove: (index: number) => void
}) {
  return (
    <div>
      <div className="flex gap-2">
        <Input id={`tag-${placeholder}`} value={value} onChange={e => onChange(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onAdd() } }}
          placeholder={placeholder} className="flex-1" />
        <Button variant="secondary" size="sm" onClick={onAdd} className="shrink-0 mt-0.5">
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      {tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {tags.map((tag, i) => (
            <span key={i} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-raised px-3 py-1.5 text-sm text-ink-fg">
              {tag}
              <button onClick={() => onRemove(i)} className="ml-0.5 rounded-full p-0.5 text-ink-faint hover:text-rose-soft transition-colors cursor-pointer">
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
