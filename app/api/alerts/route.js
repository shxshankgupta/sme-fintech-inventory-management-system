import connectDB from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { successResponse, withRouteHandler } from '@/lib/api';
import { alertsQuerySchema } from '@/lib/validation';
import Alert from '@/models/Alert';

export const GET = withRouteHandler(async (request) => {
  await requireAuth(request, ['admin']);
  await connectDB();

  const { searchParams } = new URL(request.url);
  const query = alertsQuerySchema.parse({
    status: searchParams.get('status') || undefined,
    limit: searchParams.get('limit') || undefined,
  });

  const filter = query.status ? { status: query.status } : {};

  const alerts = await Alert.find(filter)
    .populate('productId', 'name sku stock lowStockThreshold')
    .sort({ updatedAt: -1 })
    .limit(query.limit)
    .lean();

  return successResponse({
    items: alerts.map((alert) => ({
      ...alert,
      _id: alert._id.toString(),
      productId: alert.productId
        ? {
            _id: alert.productId._id.toString(),
            name: alert.productId.name,
            sku: alert.productId.sku,
            stock: alert.productId.stock,
            lowStockThreshold: alert.productId.lowStockThreshold,
          }
        : null,
    })),
  });
});
