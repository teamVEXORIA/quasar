import { PageSkeleton } from "@/components/PageSkeleton";

export default function Loading() {
  return (
    <div className="min-h-screen flex items-start justify-center px-4 sm:px-6 lg:px-8 pt-28 pb-16">
      <div className="max-w-7xl w-full">
        <PageSkeleton />
      </div>
    </div>
  );
}
