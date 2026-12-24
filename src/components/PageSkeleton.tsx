export function PageSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2.5">
          <div className="h-3.5 w-44 rounded-full bg-[#E5E0D5]" />
          <div className="h-9 w-64 rounded-2xl bg-[#E5E0D5]" />
        </div>
        <div className="h-10 w-36 rounded-full bg-[#E5E0D5]" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-28 rounded-2xl bg-white/80 border border-[#E5E0D5] p-5 space-y-3"
          >
            <div className="h-3.5 w-24 rounded-full bg-[#EAE5DA]" />
            <div className="h-7 w-16 rounded-xl bg-[#E5E0D5]" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 h-64 rounded-3xl bg-white/80 border border-[#E5E0D5]" />
        <div className="lg:col-span-4 h-64 rounded-3xl bg-white/80 border border-[#E5E0D5]" />
      </div>
    </div>
  );
}
