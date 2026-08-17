import { Skeleton } from '../../components/ui/skeleton'

export default function RecommendationsLoading() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-2xl text-center">
        <Skeleton className="mx-auto h-5 w-48 rounded-full" />
        <Skeleton className="mx-auto mt-4 h-10 w-80" />
        <Skeleton className="mx-auto mt-4 h-4 w-96 max-w-full" />
      </div>
      <div className="glass-deep mt-10 rounded-3xl p-8">
        <Skeleton className="h-5 w-40" />
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="glass rounded-2xl p-4">
              <Skeleton className="h-9 w-9 rounded-xl" />
              <Skeleton className="mt-3 h-5 w-28" />
              <Skeleton className="mt-1 h-3 w-20" />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-12 space-y-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="glass rounded-2xl p-6">
            <div className="flex items-start justify-between">
              <div className="flex-1 space-y-3">
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-3.5 w-full max-w-md" />
                <div className="flex gap-2 pt-1">
                  <Skeleton className="h-6 w-20 rounded-full" />
                  <Skeleton className="h-6 w-24 rounded-full" />
                </div>
              </div>
              <Skeleton className="h-16 w-16 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
