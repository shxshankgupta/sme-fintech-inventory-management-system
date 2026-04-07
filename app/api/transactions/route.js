import mongoose from 'mongoose';
import connectDB, { runInTransaction } from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { parseJsonBody, successResponse, withRouteHandler } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { simulatePayment } from '@/lib/payment';
import { syncLowStockAlert } from '@/lib/alerts';
import { purchaseSchema, transactionQuerySchema } from '@/lib/validation';
import Product from '@/models/Product';
import Transaction from '@/models/Transaction';

function assertObjectId(id, fieldName = 'id') {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(`Invalid ${fieldName}`, 400);
  }
}

async function formatTransactions(transactions) {
  return transactions.map((transaction) => ({
    ...transaction,
    _id: transaction._id.toString(),
    userId: transaction.userId
      ? {
          _id: transaction.userId._id.toString(),
          name: transaction.userId.name,
          email: transaction.userId.email,
          role: transaction.userId.role,
        }
      : null,
    productId: transaction.productId
      ? {
          _id: transaction.productId._id.toString(),
          name: transaction.productId.name,
          sku: transaction.productId.sku,
          category: transaction.productId.category,
          price: transaction.productId.price,
        }
      : null,
  }));
}

export const GET = withRouteHandler(async (request) => {
  const user = await requireAuth(request, ['admin', 'user']);
  await connectDB();

  const { searchParams } = new URL(request.url);
  const query = transactionQuerySchema.parse({
    status: searchParams.get('status') || undefined,
    limit: searchParams.get('limit') || undefined,
  });

  const filter = {};

  if (query.status) {
    filter.status = query.status;
  }

  if (user.role !== 'admin') {
    filter.userId = user._id;
  }

  const transactions = await Transaction.find(filter)
    .populate('userId', 'name email role')
    .populate('productId', 'name sku category price')
    .sort({ createdAt: -1 })
    .limit(query.limit)
    .lean();

  return successResponse({
    items: await formatTransactions(transactions),
  });
});

export const POST = withRouteHandler(async (request) => {
  const user = await requireAuth(request, ['admin', 'user']);
  await connectDB();

  const payload = purchaseSchema.parse(await parseJsonBody(request));
  assertObjectId(payload.productId, 'product id');

  const existingTransaction = await Transaction.findOne({
    paymentReference: payload.paymentReference,
  })
    .populate('productId', 'name sku category price')
    .lean();

  if (existingTransaction) {
    return successResponse({
      transaction: {
        ...existingTransaction,
        _id: existingTransaction._id.toString(),
      },
      duplicate: true,
    });
  }

  const product = await Product.findOne({
    _id: payload.productId,
    isActive: true,
  }).lean();

  if (!product) {
    throw new AppError('Product not found or inactive', 404);
  }

  if (payload.quantity > product.stock) {
    throw new AppError('Insufficient stock available', 409);
  }

  const amount = Number((product.price * payload.quantity).toFixed(2));

  let transaction = await Transaction.create({
    userId: user._id,
    productId: payload.productId,
    quantity: payload.quantity,
    amount,
    status: 'pending',
    paymentReference: payload.paymentReference,
    paymentMethod: 'mock-stripe',
  });

  const paymentResult = await simulatePayment({
    amount,
    paymentReference: payload.paymentReference,
    paymentOutcome: payload.paymentOutcome,
  });

  if (!paymentResult.success) {
    transaction = await Transaction.findByIdAndUpdate(
      transaction._id,
      {
        $set: {
          status: 'failed',
          failureReason: paymentResult.failureReason,
          processedAt: new Date(),
        },
      },
      { new: true }
    );

    return successResponse(
      {
        transaction: {
          ...transaction.toObject(),
          _id: transaction._id.toString(),
        },
        inventoryUpdated: false,
      },
      402
    );
  }

  try {
    const updatedTransaction = await runInTransaction(async (session) => {
      const pendingTransaction = await Transaction.findOne({
        _id: transaction._id,
        status: 'pending',
      }).session(session);

      if (!pendingTransaction) {
        throw new AppError('Transaction is no longer pending', 409);
      }

      const updatedProduct = await Product.findOneAndUpdate(
        {
          _id: payload.productId,
          stock: { $gte: payload.quantity },
          isActive: true,
        },
        {
          $inc: {
            stock: -payload.quantity,
            soldCount: payload.quantity,
          },
        },
        {
          new: true,
          session,
        }
      );

      if (!updatedProduct) {
        throw new AppError('Insufficient stock available', 409);
      }

      pendingTransaction.status = 'success';
      pendingTransaction.failureReason = '';
      pendingTransaction.processedAt = new Date();
      await pendingTransaction.save({ session });

      await syncLowStockAlert(updatedProduct, session);

      return pendingTransaction;
    });

    const hydratedTransaction = await Transaction.findById(updatedTransaction._id)
      .populate('productId', 'name sku category price')
      .populate('userId', 'name email role')
      .lean();

    return successResponse(
      {
        transaction: (await formatTransactions([hydratedTransaction]))[0],
        inventoryUpdated: true,
      },
      201
    );
  } catch (error) {
    await Transaction.findByIdAndUpdate(transaction._id, {
      $set: {
        status: 'failed',
        failureReason:
          error instanceof AppError ? error.message : 'Inventory update failed',
        processedAt: new Date(),
      },
    });

    throw error;
  }
});
