import { z } from 'zod';

export const PRODUCT_CATEGORIES = [
  'Electronics',
  'Clothing',
  'Food',
  'Books',
  'Office',
  'Hardware',
  'Other',
];

const positiveCurrencyNumber = z.coerce.number().positive().max(1000000);
const nonNegativeInt = z.coerce.number().int().min(0).max(1000000);

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(120),
  role: z.enum(['admin', 'user']).default('user'),
  adminRegistrationKey: z.string().optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(120),
});

export const productCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  sku: z.string().trim().min(3).max(40),
  description: z.string().trim().max(500).optional().default(''),
  category: z.enum(PRODUCT_CATEGORIES),
  price: positiveCurrencyNumber,
  stock: nonNegativeInt,
  lowStockThreshold: nonNegativeInt.default(10),
  isActive: z.boolean().optional().default(true),
});

export const productUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    sku: z.string().trim().min(3).max(40).optional(),
    description: z.string().trim().max(500).optional(),
    category: z.enum(PRODUCT_CATEGORIES).optional(),
    price: positiveCurrencyNumber.optional(),
    stock: nonNegativeInt.optional(),
    stockAdjustment: z.coerce.number().int().min(-1000000).max(1000000).optional(),
    lowStockThreshold: nonNegativeInt.optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) => !(data.stock !== undefined && data.stockAdjustment !== undefined),
    {
      message: 'Provide either stock or stockAdjustment, not both',
      path: ['stockAdjustment'],
    }
  );

export const purchaseSchema = z.object({
  productId: z.string().trim().min(1),
  quantity: z.coerce.number().int().min(1).max(1000),
  paymentReference: z.string().trim().min(8).max(120),
  paymentOutcome: z.enum(['auto', 'success', 'failed']).optional().default('auto'),
});

export const transactionQuerySchema = z.object({
  status: z.enum(['pending', 'success', 'failed']).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(12),
});

export const alertsQuerySchema = z.object({
  status: z.enum(['open', 'read', 'resolved']).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(12),
});

export const alertUpdateSchema = z.object({
  status: z.enum(['open', 'read', 'resolved']),
});

export const stockLogQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
});

const purchaseOrderItemSchema = z.object({
  productId: z.string().trim().min(1),
  quantity: z.coerce.number().int().min(1).max(100000),
  unitCost: z.coerce.number().min(0).max(1000000),
});

export const purchaseOrderCreateSchema = z.object({
  supplierName: z.string().trim().min(2).max(120),
  notes: z.string().trim().max(1000).optional().default(''),
  lineItems: z.array(purchaseOrderItemSchema).min(1).max(100),
});

export const purchaseOrderActionSchema = z.object({
  action: z.enum(['order', 'receive']),
});

export const checkoutSchema = z.object({
  purchaseOrderId: z.string().trim().min(1),
  simulationOutcome: z.enum(['success', 'failed']).optional(),
});

export const aiSearchSchema = z.object({
  query: z.string().trim().min(2).max(240),
});
