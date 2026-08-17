import { Skeleton } from '../../components/ui/skeleton'

export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="space-y-3">
          <Skeleton className="h-5 w-40 rounded-full" />
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-12 w-40 rounded-xl" />
      </div>
      <div className="glass-deep mt-12 rounded-[28px] p-9">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_auto]">
          <div className="space-y-5">
            <Skeleton className="h-5 w-48 rounded-full" />
            <Skeleton className="h-7 w-56" />
            <Skeleton className="h-4 w-80" />
            <div className="mt-6 space-y-5">
              <Skeleton className="h-6 w-full max-w-lg" />
              <Skeleton className="h-6 w-full max-w-lg" />
              <Skeleton className="h-6 w-full max-w-lg" />
            </div>
          </div>
          <div className="flex gap-6 lg:flex-col">
            <Skeleton className="h-28 w-28 rounded-full" />
            <Skeleton className="h-28 w-28 rounded-full" />
          </div>
        </div>
      </div>
      <div className="mt-14">
        <Skeleton className="h-7 w-48" />
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="glass rounded-2xl p-6">
              <Skeleton className="h-12 w-12 rounded-2xl" />
              <Skeleton className="mt-5 h-5 w-32" />
              <Skeleton className="mt-2 h-4 w-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
