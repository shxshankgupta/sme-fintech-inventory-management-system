import connectDB from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { successResponse, withRouteHandler, parseJsonBody } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { productCreateSchema } from '@/lib/validation';
import { syncLowStockAlert } from '@/lib/alerts';
import Product from '@/models/Product';

export const GET = withRouteHandler(async (request) => {
  const user = await requireAuth(request, ['admin', 'user']);
  await connectDB();

  const query =
    user.role === 'admin' ? {} : { isActive: true };

  const products = await Product.find(query).sort({ createdAt: -1 }).lean();

  return successResponse({
    items: products.map((product) => ({
      ...product,
      _id: product._id.toString(),
    })),
  });
});

export const POST = withRouteHandler(async (request) => {
  await requireAuth(request, ['admin']);
  await connectDB();

  const payload = productCreateSchema.parse(await parseJsonBody(request));
  const existingProduct = await Product.findOne({ sku: payload.sku.toUpperCase() });

  if (existingProduct) {
    throw new AppError('A product with this SKU already exists', 409);
  }

  const product = await Product.create({
    ...payload,
    sku: payload.sku.toUpperCase(),
  });

  await syncLowStockAlert(product);

  return successResponse(
    {
      item: {
        ...product.toObject(),
        _id: product._id.toString(),
      },
    },
    201
  );
});
