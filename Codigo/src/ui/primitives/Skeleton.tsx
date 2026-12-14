export interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = 'h-16 w-full' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-2xl bg-white/[0.06] animate-pulse ${className}`}
    />
  );
}
