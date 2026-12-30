export default function EmploiDetailLoading() {
  return (
    <div className="bg-background">
      <div className="h-14 border-b border-border bg-card/90" />
      <div className="container mx-auto grid gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <div className="h-4 w-44 animate-pulse rounded bg-muted" />
          <div className="h-40 animate-pulse rounded-2xl border border-border bg-card" />
          <div className="h-72 animate-pulse rounded-2xl border border-border bg-card" />
        </div>
        <div className="space-y-4">
          <div className="h-44 animate-pulse rounded-2xl border border-border bg-card" />
          <div className="h-32 animate-pulse rounded-2xl border border-border bg-card" />
        </div>
      </div>
    </div>
  );
}
