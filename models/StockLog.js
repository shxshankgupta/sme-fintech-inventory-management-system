import mongoose from 'mongoose';

const StockLogSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true,
    },
    previousStock: {
      type: Number,
      required: true,
      min: 0,
    },
    newStock: {
      type: Number,
      required: true,
      min: 0,
    },
    changeReason: {
      type: String,
      enum: ['purchase', 'manual_adjustment', 'import', 'sale'],
      required: true,
      index: true,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    purchaseOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PurchaseOrder',
      default: null,
      index: true,
    },
  },
  { timestamps: true }
);

StockLogSchema.index({ productId: 1, createdAt: -1 });

export default mongoose.models.StockLog || mongoose.model('StockLog', StockLogSchema);
