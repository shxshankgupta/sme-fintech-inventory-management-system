import { parse } from 'csv-parse/sync';
import connectDB, { runInTransaction } from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { successResponse, withRouteHandler } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { syncLowStockAlert } from '@/lib/alerts';
import { notifyLowStock } from '@/lib/stock';
import { productCreateSchema } from '@/lib/validation';
import Product from '@/models/Product';
import StockLog from '@/models/StockLog';

function normalizeRow(row) {
  return {
    name: row.name,
    sku: row.sku || row.SKU,
    description: row.description || '',
    category: row.category,
    price: row.price,
    stock: row.stock,
    lowStockThreshold: row.threshold ?? row.lowStockThreshold ?? 10,
    isActive: row.isActive === undefined ? true : String(row.isActive).toLowerCase() !== 'false',
  };
}

export const POST = withRouteHandler(async (request) => {
  const user = await requireAuth(request, ['admin']);
  await connectDB();

  const formData = await request.formData();
  const file = formData.get('file');

  if (!file || typeof file.text !== 'function') {
    throw new AppError('Attach a CSV file in the file field', 400);
  }

  if (file.size > 2 * 1024 * 1024) {
    throw new AppError('CSV import files must be 2 MB or smaller', 413);
  }

  let rows;

  try {
    rows = parse(await file.text(), {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
    });
  } catch (error) {
    throw new AppError('Unable to parse CSV file', 400);
  }

  if (rows.length === 0) {
    throw new AppError('CSV file has no data rows', 400);
  }

  if (rows.length > 500) {
    throw new AppError('CSV imports are limited to 500 rows', 400);
  }

  const candidates = [];
  const skipped = [];
  const seenSkus = new Set();

  for (let index = 0; index < rows.length; index += 1) {
    const rowNumber = index + 2;

    try {
      const payload = productCreateSchema.parse(normalizeRow(rows[index]));
      const sku = payload.sku.toUpperCase();

      if (seenSkus.has(sku)) {
        skipped.push({ row: rowNumber, reason: `Duplicate SKU ${sku} in file` });
        continue;
      }

      const product = new Product({ ...payload, sku });
      await product.validate();
      seenSkus.add(sku);
      candidates.push({ ...payload, sku });
    } catch (error) {
      skipped.push({
        row: rowNumber,
        reason: error?.issues?.[0]?.message || error.message || 'Invalid row',
      });
    }
  }

  const existingSkus = new Set(
    (
      await Product.find({ sku: { $in: candidates.map((candidate) => candidate.sku) } })
        .select('sku')
        .lean()
    ).map((product) => product.sku)
  );

  const validCandidates = candidates.filter((candidate) => {
    if (!existingSkus.has(candidate.sku)) {
      return true;
    }

    skipped.push({ row: rows.findIndex((row) => (row.sku || row.SKU || '').toUpperCase() === candidate.sku) + 2, reason: `SKU ${candidate.sku} already exists` });
    return false;
  });

  const insertedProducts = await runInTransaction(async (session) => {
    if (validCandidates.length === 0) {
      return [];
    }

    const createdProducts = await Product.insertMany(validCandidates, { session });

    const logs = createdProducts
      .filter((product) => product.stock > 0)
      .map((product) => ({
        productId: product._id,
        previousStock: 0,
        newStock: product.stock,
        changeReason: 'import',
        changedBy: user._id,
      }));

    if (logs.length > 0) {
      await StockLog.insertMany(logs, { session });
    }

    await Promise.all(createdProducts.map((product) => syncLowStockAlert(product, session)));
    return createdProducts;
  });

  await notifyLowStock(insertedProducts, { force: true });

  return successResponse(
    {
      inserted: insertedProducts.length,
      skipped: skipped.length,
      skippedRows: skipped,
      products: insertedProducts.map((product) => ({
        _id: product._id.toString(),
        name: product.name,
        sku: product.sku,
      })),
    },
    201
  );
});
