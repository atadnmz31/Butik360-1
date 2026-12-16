export function PageSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Sayfa yükleniyor">
      <div className="space-y-2">
        <div className="h-7 w-56 bg-slate-200 rounded-md" />
        <div className="h-4 w-80 max-w-full bg-slate-200/70 rounded-md" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="p-5 space-y-2">
            <div className="h-3 w-24 bg-slate-200/80 rounded" />
            <div className="h-6 w-28 bg-slate-200 rounded" />
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="h-5 w-44 bg-slate-200 rounded" />
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="h-12 w-full bg-slate-100 rounded-lg" />
        ))}
      </div>
    </div>
  );
}
