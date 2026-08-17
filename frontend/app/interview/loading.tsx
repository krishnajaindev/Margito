import { Skeleton } from '../../components/ui/skeleton'

export default function InterviewLoading() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-2xl text-center">
        <Skeleton className="mx-auto h-5 w-48 rounded-full" />
        <Skeleton className="mx-auto mt-4 h-10 w-80" />
        <Skeleton className="mx-auto mt-4 h-4 w-96 max-w-full" />
      </div>
      <div className="glass-deep relative mx-auto mt-10 max-w-md overflow-hidden rounded-3xl p-8">
        <Skeleton className="h-4 w-48 mx-auto" />
        <Skeleton className="mt-2 h-3 w-64 mx-auto" />
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div className="glass rounded-2xl p-8">
            <Skeleton className="h-14 w-14 rounded-2xl" />
            <Skeleton className="mt-5 h-5 w-28" />
            <Skeleton className="mt-2 h-3 w-full" />
          </div>
          <div className="glass rounded-2xl p-8">
            <Skeleton className="h-14 w-14 rounded-2xl" />
            <Skeleton className="mt-5 h-5 w-28" />
            <Skeleton className="mt-2 h-3 w-full" />
          </div>
        </div>
      </div>
    </div>
  )
}
