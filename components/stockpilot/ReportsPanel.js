'use client';

import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function formatCurrency(value) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value || 0);
}

const STATUS_COLORS = ['rgb(var(--accent))', 'rgb(var(--warning))', 'rgb(var(--danger))'];

export default function ReportsPanel({ summary, loading }) {
  if (loading) {
    return <div className="sp-card h-96 animate-pulse bg-surface-muted" />;
  }

  const statusData = [
    { name: 'Healthy', value: summary?.statusCounts?.healthy || 0 },
    { name: 'Low stock', value: summary?.statusCounts?.low || 0 },
    { name: 'Out of stock', value: summary?.statusCounts?.out || 0 },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <ReportStat label="Inventory value" value={formatCurrency(summary?.totalInventoryValue)} />
        <ReportStat label="Healthy products" value={summary?.statusCounts?.healthy || 0} />
        <ReportStat label="Attention needed" value={(summary?.statusCounts?.low || 0) + (summary?.statusCounts?.out || 0)} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="sp-card p-6">
          <h3 className="text-lg font-semibold text-primary">Stock distribution</h3>
          <p className="mt-1 text-sm text-secondary">Current product coverage by stock status.</p>
          <div className="mt-6 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={64} outerRadius={94} paddingAngle={4}>
                  {statusData.map((entry, index) => (
                    <Cell key={entry.name} fill={STATUS_COLORS[index]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: 'rgb(var(--surface))',
                    border: '1px solid rgb(var(--border))',
                    borderRadius: '12px',
                    color: 'rgb(var(--text-primary))',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            {statusData.map((item, index) => (
              <div key={item.name} className="rounded-xl bg-surface-muted px-2 py-3">
                <span className="mx-auto block h-2 w-2 rounded-full" style={{ backgroundColor: STATUS_COLORS[index] }} />
                <p className="mt-2 text-xs text-secondary">{item.name}</p>
                <p className="mt-1 text-sm font-semibold text-primary">{item.value}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="sp-card p-6">
          <h3 className="text-lg font-semibold text-primary">Top inventory value</h3>
          <p className="mt-1 text-sm text-secondary">Five products with the highest capital tied up in stock.</p>
          <div className="mt-6 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary?.topProducts || []} layout="vertical" margin={{ left: 8, right: 8 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="name" width={110} tick={{ fill: 'rgb(var(--text-secondary))', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value) => formatCurrency(value)}
                  contentStyle={{
                    background: 'rgb(var(--surface))',
                    border: '1px solid rgb(var(--border))',
                    borderRadius: '12px',
                    color: 'rgb(var(--text-primary))',
                  }}
                />
                <Bar dataKey="inventoryValue" fill="rgb(var(--accent))" radius={[6, 6, 6, 6]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section className="sp-card overflow-hidden">
        <div className="border-b border-border px-6 py-5">
          <h3 className="text-lg font-semibold text-primary">Value concentration</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-border text-sm">
            <thead className="bg-surface-muted text-left text-xs uppercase tracking-[0.14em] text-secondary">
              <tr>
                <th className="px-6 py-3 font-medium">Product</th>
                <th className="px-6 py-3 font-medium">SKU</th>
                <th className="px-6 py-3 font-medium">Units</th>
                <th className="px-6 py-3 text-right font-medium">Inventory value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(summary?.topProducts || []).map((product) => (
                <tr key={product._id}>
                  <td className="px-6 py-4 font-medium text-primary">{product.name}</td>
                  <td className="px-6 py-4 font-mono text-xs text-secondary">{product.sku}</td>
                  <td className="px-6 py-4 text-secondary">{product.stock}</td>
                  <td className="px-6 py-4 text-right font-medium text-primary">{formatCurrency(product.inventoryValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function ReportStat({ label, value }) {
  return (
    <div className="sp-card p-5">
      <p className="text-sm text-secondary">{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-primary">{value}</p>
    </div>
  );
}
