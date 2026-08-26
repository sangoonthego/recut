export function TrustSection() {
  const platforms = ['TikTok-style', 'Meta Reels', 'YouTube Shorts'];
  const categories = ['Skincare', 'Serum', 'Sunscreen', 'Moisturizer', 'Cosmetics'];

  return (
    <section className="py-12 md:py-16 border-t border-border/50">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 text-center">
        <p className="text-sm font-medium text-ink/50 uppercase tracking-wider mb-6">
          Được thiết kế cho creative performance ngắn hạn
        </p>
        <div className="flex flex-wrap justify-center gap-3 mb-6">
          {platforms.map((p) => (
            <span
              key={p}
              className="rounded-full border border-border bg-surface px-4 py-1.5 text-sm font-medium text-ink/70"
            >
              {p}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {categories.map((c) => (
            <span
              key={c}
              className="rounded-full bg-surface-alt px-3 py-1 text-xs font-medium text-ink/50"
            >
              {c}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
