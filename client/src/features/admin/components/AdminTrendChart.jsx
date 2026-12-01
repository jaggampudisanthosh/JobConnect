import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/index.js';

export function AdminTrendChart({
  title,
  subtitle,
  series = [],
  valueKey = 'count',
  barColorClass = 'bg-primary',
}) {
  const values = series.map((pt) => Number(pt?.[valueKey] ?? 0));
  const totalInWindow = values.reduce((acc, n) => acc + n, 0);
  const maxVal = Math.max(1, ...values);

  return (
    <Card>
      <CardHeader className="flex items-start justify-between gap-2">
        <div>
          <CardTitle>{title}</CardTitle>
          {subtitle && <p className="mt-0.5 text-xs text-dark/60">{subtitle}</p>}
        </div>
        <span className="rounded-full bg-background px-2.5 py-0.5 text-xs font-semibold text-dark">
          {totalInWindow} in range
        </span>
      </CardHeader>
      <CardContent>
        {series.length === 0 ? (
          <p className="py-8 text-center text-xs text-dark/60">No dates in selected window.</p>
        ) : totalInWindow === 0 ? (
          <p className="py-8 text-center text-xs text-dark/60">
            0 recorded events in this date range ({series[0]?.date} to{' '}
            {series[series.length - 1]?.date}).
          </p>
        ) : (
          <div className="space-y-2">
            <div
              className="flex h-36 items-end gap-1 rounded-xl border border-dark/10 bg-background/50 p-3"
              role="img"
              aria-label={`${title} daily trend chart`}
            >
              {series.map((pt) => {
                const val = Number(pt?.[valueKey] ?? 0);
                const heightPct = val === 0 ? 3 : Math.max(8, Math.round((val / maxVal) * 100));
                return (
                  <div
                    key={pt.date}
                    className="group relative flex h-full flex-1 flex-col justify-end"
                    title={`${pt.date}: ${val}`}
                  >
                    <div
                      className={`w-full rounded-t transition-all ${
                        val === 0 ? 'bg-dark/10' : barColorClass
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between text-[11px] text-dark/55">
              <span>{series[0]?.date}</span>
              <span>Max/day: {maxVal}</span>
              <span>{series[series.length - 1]?.date}</span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
