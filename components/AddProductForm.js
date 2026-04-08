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

  const handleSubmit = async (event) => {
    event.preventDefault();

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
    <div className="rounded-2xl border border-border bg-surface p-6">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-normal text-secondary">Product composer</p>
          <h3 className="mt-2 text-2xl font-semibold text-foreground">
            Create product
          </h3>
        </div>
        <span className="rounded-full border border-border bg-card px-3 py-1 text-xs font-normal text-secondary">
          Admin
        </span>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <label className="xl:col-span-4">
          <span className="mb-2 block text-sm font-normal text-secondary">Product name</span>
          <input
            type="text"
            placeholder="NextPay POS Terminal"
            value={formData.name}
            onChange={(event) => setFormData({ ...formData, name: event.target.value })}
            required
            className="input"
          />
        </label>

        <label className="xl:col-span-2">
          <span className="mb-2 block text-sm font-normal text-secondary">SKU</span>
          <input
            type="text"
            placeholder="POS-001"
            value={formData.sku}
            onChange={(event) => setFormData({ ...formData, sku: event.target.value })}
            required
            className="input uppercase"
          />
        </label>

        <label className="xl:col-span-2">
          <span className="mb-2 block text-sm font-normal text-secondary">Price</span>
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={formData.price}
            onChange={(event) => setFormData({ ...formData, price: event.target.value })}
            required
            className="input"
          />
        </label>

        <label className="xl:col-span-2">
          <span className="mb-2 block text-sm font-normal text-secondary">Stock</span>
          <input
            type="number"
            min="0"
            step="1"
            value={formData.stock}
            onChange={(event) => setFormData({ ...formData, stock: event.target.value })}
            required
            className="input"
          />
        </label>

        <label className="xl:col-span-2">
          <span className="mb-2 block text-sm font-normal text-secondary">Threshold</span>
          <input
            type="number"
            min="0"
            step="1"
            value={formData.lowStockThreshold}
            onChange={(event) =>
              setFormData({ ...formData, lowStockThreshold: event.target.value })
            }
            required
            className="input"
          />
        </label>

        <label className="xl:col-span-3">
          <span className="mb-2 block text-sm font-normal text-secondary">Category</span>
          <select
            value={formData.category}
            onChange={(event) => setFormData({ ...formData, category: event.target.value })}
            className="input"
          >
            {CATEGORY_OPTIONS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>

        <label className="xl:col-span-7">
          <span className="mb-2 block text-sm font-normal text-secondary">Description</span>
          <input
            type="text"
            placeholder="Compact card-present device for SME counters."
            value={formData.description}
            onChange={(event) =>
              setFormData({ ...formData, description: event.target.value })
            }
            className="input"
          />
        </label>

        <div className="flex items-end xl:col-span-2">
          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? 'Creating...' : 'Create product'}
          </button>
        </div>
      </form>
    </div>
  );
}
