import { Skeleton } from '../../components/ui/skeleton'

export default function ResumeLoading() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-2xl text-center">
        <Skeleton className="mx-auto h-5 w-48 rounded-full" />
        <Skeleton className="mx-auto mt-4 h-10 w-64" />
        <Skeleton className="mx-auto mt-4 h-4 w-96 max-w-full" />
      </div>
      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-[1fr_320px]">
        <div className="glass-deep rounded-3xl p-6 sm:p-8 space-y-4">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-40 w-full rounded-xl" />
          <Skeleton className="h-10 w-40 rounded-xl" />
        </div>
        <div className="glass-deep rounded-3xl p-6 space-y-5">
          <Skeleton className="h-7 w-24" />
          <Skeleton className="h-28 w-28 mx-auto rounded-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      </div>
    </div>
  )
}
