export default function EmploiLoading() {
  return (
    <div className="bg-background">
      <div className="h-14 border-b border-border bg-card/90" />
      <section className="bg-[#1d3557] bg-gradient-to-br from-[#1d3557] via-[#8b1538] to-[#c41e3a]">
        <div className="container mx-auto space-y-3 px-4 py-8 sm:py-10">
          <div className="h-3 w-48 animate-pulse rounded bg-white/25" />
          <div className="h-10 max-w-xl animate-pulse rounded-lg bg-white/25" />
          <div className="h-4 max-w-md animate-pulse rounded bg-white/20" />
        </div>
      </section>
      <div className="container mx-auto px-4 py-6 sm:py-8">
        <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_300px]">
          <aside className="hidden lg:block">
            <div className="h-80 animate-pulse rounded-2xl border border-border bg-card p-5" />
          </aside>
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-36 animate-pulse rounded-2xl border border-border bg-card"
              />
            ))}
          </div>
          <aside className="hidden xl:block">
            <div className="h-64 animate-pulse rounded-2xl border border-border bg-card p-5" />
          </aside>
        </div>
      </div>
    </div>
  );
}
