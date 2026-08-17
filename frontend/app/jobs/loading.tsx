import { Skeleton } from '../../components/ui/skeleton'

export default function JobsLoading() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-2xl text-center">
        <Skeleton className="mx-auto h-5 w-48 rounded-full" />
        <Skeleton className="mx-auto mt-4 h-10 w-64" />
        <Skeleton className="mx-auto mt-4 h-4 w-96 max-w-full" />
      </div>
      <div className="mt-10 space-y-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="glass rounded-2xl p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 space-y-3">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-3.5 w-full max-w-md" />
                <div className="flex gap-2 pt-1">
                  <Skeleton className="h-6 w-20 rounded-full" />
                  <Skeleton className="h-6 w-16 rounded-full" />
                </div>
              </div>
              <Skeleton className="h-14 w-14 rounded-2xl" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
