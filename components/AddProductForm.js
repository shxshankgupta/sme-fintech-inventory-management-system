'use client';

import { useState } from 'react';

const CATEGORY_OPTIONS = [
  'Electronics',
  'Clothing',
  'Food',
  'Books',
  'Office',
  'Hardware',
  'Other',
];

const INITIAL_FORM = {
  name: '',
  sku: '',
  description: '',
  category: 'Electronics',
  price: '',
  stock: '',
  lowStockThreshold: '10',
};

export default function AddProductForm({ onSubmit, loading }) {
  const [formData, setFormData] = useState({
    ...INITIAL_FORM,
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await onSubmit({
        name: formData.name.trim(),
        sku: formData.sku.trim(),
        description: formData.description.trim(),
        category: formData.category,
        price: Number(formData.price),
        stock: Number(formData.stock),
        lowStockThreshold: Number(formData.lowStockThreshold),
      });
      setFormData({ ...INITIAL_FORM });
    } catch (error) {
      return;
    }
  };

  return (
    <div className="rounded-[28px] border border-border/70 bg-card/85 p-6 shadow-soft backdrop-blur">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">
            Product Composer
          </p>
          <h3 className="mt-2 text-xl font-semibold text-foreground">
            Create a new inventory asset
          </h3>
        </div>
        <div className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
          Admin only
        </div>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <label className="lg:col-span-4">
          <span className="mb-2 block text-sm font-medium text-foreground">Product name</span>
          <input
            type="text"
            placeholder="NextPay POS Terminal"
            value={formData.name}
            onChange={(event) => setFormData({ ...formData, name: event.target.value })}
            required
            className="w-full rounded-2xl border border-border bg-background/70 px-4 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </label>

        <label className="lg:col-span-2">
          <span className="mb-2 block text-sm font-medium text-foreground">SKU</span>
          <input
            type="text"
            placeholder="POS-001"
            value={formData.sku}
            onChange={(event) => setFormData({ ...formData, sku: event.target.value })}
            required
            className="w-full rounded-2xl border border-border bg-background/70 px-4 py-3 text-sm uppercase text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </label>

        <label className="lg:col-span-2">
          <span className="mb-2 block text-sm font-medium text-foreground">Price</span>
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={formData.price}
            onChange={(event) => setFormData({ ...formData, price: event.target.value })}
            required
            className="w-full rounded-2xl border border-border bg-background/70 px-4 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </label>

        <label className="lg:col-span-2">
          <span className="mb-2 block text-sm font-medium text-foreground">Stock</span>
          <input
            type="number"
            min="0"
            step="1"
            value={formData.stock}
            onChange={(event) => setFormData({ ...formData, stock: event.target.value })}
            required
            className="w-full rounded-2xl border border-border bg-background/70 px-4 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </label>

        <label className="lg:col-span-2">
          <span className="mb-2 block text-sm font-medium text-foreground">Threshold</span>
          <input
            type="number"
            min="0"
            step="1"
            value={formData.lowStockThreshold}
            onChange={(event) =>
              setFormData({ ...formData, lowStockThreshold: event.target.value })
            }
            required
            className="w-full rounded-2xl border border-border bg-background/70 px-4 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </label>

        <label className="lg:col-span-3">
          <span className="mb-2 block text-sm font-medium text-foreground">Category</span>
          <select
            value={formData.category}
            onChange={(event) => setFormData({ ...formData, category: event.target.value })}
            className="w-full rounded-2xl border border-border bg-background/70 px-4 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
          >
            {CATEGORY_OPTIONS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>

        <label className="lg:col-span-7">
          <span className="mb-2 block text-sm font-medium text-foreground">Description</span>
          <input
            type="text"
            placeholder="Compact card-present device for SME checkout counters."
            value={formData.description}
            onChange={(event) =>
              setFormData({ ...formData, description: event.target.value })
            }
            className="w-full rounded-2xl border border-border bg-background/70 px-4 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </label>

        <div className="flex items-end lg:col-span-2">
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-2xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition hover:translate-y-[-1px] hover:shadow-xl hover:shadow-primary/30 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? 'Creating...' : 'Create Product'}
          </button>
        </div>
      </form>
    </div>
  );
}
