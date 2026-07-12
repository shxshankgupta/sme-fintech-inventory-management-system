import { runInTransaction } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { adjustStock, notifyLowStock } from '@/lib/stock';
import PurchaseOrder from '@/models/PurchaseOrder';

export async function receivePurchaseOrder({
  purchaseOrderId,
  receivedBy,
  stripeSessionId = '',
  stripePaymentIntentId = '',
}) {
  const result = await runInTransaction(async (session) => {
    const purchaseOrder = await PurchaseOrder.findById(purchaseOrderId).session(session);

    if (!purchaseOrder) {
      throw new AppError('Purchase order not found', 404);
    }

    if (purchaseOrder.status === 'received') {
      return { purchaseOrder, updatedProducts: [], alreadyReceived: true };
    }

    if (purchaseOrder.status !== 'ordered') {
      throw new AppError('Only ordered purchase orders can be received', 409);
    }

    const updatedProducts = [];

    for (const item of purchaseOrder.lineItems) {
      const product = await adjustStock({
        productId: item.productId,
        delta: item.quantity,
        reason: 'purchase',
        changedBy: receivedBy || purchaseOrder.createdBy,
        purchaseOrderId: purchaseOrder._id,
        session,
      });
      updatedProducts.push(product);
    }

    purchaseOrder.status = 'received';
    purchaseOrder.receivedAt = new Date();
    purchaseOrder.receivedBy = receivedBy || purchaseOrder.createdBy;
    purchaseOrder.paymentStatus = 'paid';

    if (stripeSessionId) purchaseOrder.stripeSessionId = stripeSessionId;
    if (stripePaymentIntentId) purchaseOrder.stripePaymentIntentId = stripePaymentIntentId;

    await purchaseOrder.save({ session });

    return { purchaseOrder, updatedProducts, alreadyReceived: false };
  });

  if (!result.alreadyReceived) {
    await notifyLowStock(result.updatedProducts);
  }

  return result;
}
