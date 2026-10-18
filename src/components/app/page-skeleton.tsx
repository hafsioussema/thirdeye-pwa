/** Matches the shape of a typical page (title, KPI row, panel) so content does not jump when it streams in. */
export function PageSkeleton({ label = "Chargement…" }: { label?: string }) {
  const block = "animate-pulse rounded-lg bg-muted";
  return (
    <div className="mx-auto grid max-w-6xl gap-6" role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className={`${block} h-10 w-64`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className={`${block} h-24`} />)}</div>
      <div className={`${block} h-72`} />
    </div>
  );
}
