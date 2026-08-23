'use client'

import { useRef, useState } from 'react'
import { AlertCircle, FileText, Loader2, RefreshCw, UploadCloud } from 'lucide-react'
import { apiUpload, errorMessage } from '../../lib/api-client'
import type { ResumeUploadResult } from '../../lib/types'
import { cn } from '../../lib/utils'

const ACCEPT = ['.pdf', '.docx', '.txt', '.md']
const ACCEPT_STRING = ACCEPT.join(',')

interface ResumeUploaderProps {
  onParsed: (result: ResumeUploadResult) => void
  jobDescription?: string
  compact?: boolean
}

export default function ResumeUploader({ onParsed, jobDescription = '', compact = false }: ResumeUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [parsed, setParsed] = useState(false)
  const [fileName, setFileName] = useState('')

  async function handleFile(file: File) {
    setError(null)
    const ext = '.' + (file.name.split('.').pop() || '').toLowerCase()
    if (!ACCEPT.includes(ext)) {
      setError('Unsupported file — please upload a PDF, DOCX, TXT or Markdown resume.')
      return
    }
    setFileName(file.name)
    setParsed(false)
    setLoading(true)
    const fd = new FormData()
    fd.append('file', file)
    if (jobDescription) fd.append('job_description', jobDescription)
    try {
      const result = await apiUpload<ResumeUploadResult>('/resume/upload', fd)
      setParsed(true)
      onParsed(result)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files?.[0]
    if (file) void handleFile(file)
  }

  return (
    <div className="space-y-3">
      <div
        role="button"
        tabIndex={0}
        onClick={() => !loading && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !loading) inputRef.current?.click()
        }}
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        aria-label="Upload resume file"
        className={cn(
          'relative flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-all duration-300',
          dragOver
            ? 'border-primary-400/70 bg-primary-500/12 shadow-glow'
            : 'border-border bg-surface-raised hover:border-primary-400/40 hover:bg-primary-500/8',
          loading && 'pointer-events-none opacity-70'
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT_STRING}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void handleFile(file)
          }}
        />
        {loading ? (
          <Loader2 className="h-9 w-9 animate-spin text-primary-700 dark:text-primary-300" />
        ) : parsed ? (
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-mint/30 bg-mint/12">
            <FileText className="h-6 w-6 text-mint" />
          </span>
        ) : (
          <UploadCloud className="h-9 w-9 text-primary-700 dark:text-primary-300" />
        )}
        <div>
          {loading ? (
            <p className="text-sm font-semibold text-ink-fg">Reading your resume…</p>
          ) : parsed ? (
            <p className="text-sm font-semibold text-mint">{fileName} analyzed</p>
          ) : (
            <p className="text-sm font-semibold text-ink-fg">
              Drag & drop your resume, or <span className="text-primary-700 dark:text-primary-300">browse</span>
            </p>
          )}
          {!loading && (
            <p className="mt-1 text-xs text-ink-faint">
              PDF · DOCX · TXT · Markdown — we&apos;ll extract everything and score it
            </p>
          )}
        </div>
        {parsed && !loading && (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-primary-400/30 bg-primary-500/10 px-3 py-1.5 text-xs font-semibold text-primary-600 dark:text-primary-300">
            <RefreshCw className="h-3 w-3" /> Upload a different file
          </span>
        )}
      </div>

      {error && (
        <p className="flex items-start gap-2 rounded-xl border border-rose-soft/25 bg-rose-soft/8 px-4 py-3 text-[13px] text-rose-soft">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {!compact && !loading && (
        <p className="text-center text-[12px] text-ink-faint">
          Scanned or photographed PDFs can&apos;t be read — for those, just paste the text below.
        </p>
      )}
    </div>
  )
}
