import { AppError } from '@/lib/errors';
import { syncLowStockAlert } from '@/lib/alerts';
import { sendLowStockEmail } from '@/lib/email';
import Product from '@/models/Product';
import StockLog from '@/models/StockLog';

export async function adjustStock({
  productId,
  delta,
  reason,
  changedBy = null,
  purchaseOrderId = null,
  session = null,
}) {
  const numericDelta = Number(delta);

  if (!Number.isInteger(numericDelta) || numericDelta === 0) {
    throw new AppError('Stock adjustment must be a non-zero integer', 400);
  }

  const query = { _id: productId };

  if (numericDelta < 0) {
    query.stock = { $gte: Math.abs(numericDelta) };
  }

  const product = await Product.findOneAndUpdate(
    query,
    { $inc: { stock: numericDelta } },
    { new: true, session }
  );

  if (!product) {
    throw new AppError('Insufficient stock or product not found', 409);
  }

  const previousStock = product.stock - numericDelta;
  product._lowStockTransition =
    previousStock >= product.lowStockThreshold &&
    product.stock < product.lowStockThreshold;

  await StockLog.create(
    [
      {
        productId: product._id,
        previousStock,
        newStock: product.stock,
        changeReason: reason,
        changedBy,
        purchaseOrderId,
      },
    ],
    { session }
  );

  await syncLowStockAlert(product, session);

  return product;
}

export async function setStock({
  productId,
  nextStock,
  changedBy = null,
  reason = 'manual_adjustment',
  session = null,
}) {
  const product = await Product.findById(productId).session(session);

  if (!product) {
    throw new AppError('Product not found', 404);
  }

  const numericNextStock = Number(nextStock);

  if (!Number.isInteger(numericNextStock) || numericNextStock < 0) {
    throw new AppError('Stock must be a non-negative integer', 400);
  }

  const delta = numericNextStock - product.stock;

  if (delta === 0) {
    return product;
  }

  return adjustStock({
    productId,
    delta,
    reason,
    changedBy,
    session,
  });
}

export async function notifyLowStock(products, { force = false } = {}) {
  await Promise.all(
    products
      .filter(Boolean)
      .filter(
        (product) =>
          product.stock < product.lowStockThreshold &&
          (force || product._lowStockTransition === true)
      )
      .map((product) => sendLowStockEmail(product))
  );
}
