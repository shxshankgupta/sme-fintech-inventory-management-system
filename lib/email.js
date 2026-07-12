import { Resend } from 'resend';

function getResendClient() {
  if (!process.env.RESEND_API_KEY) {
    return null;
  }

  return new Resend(process.env.RESEND_API_KEY);
}

export async function sendLowStockEmail(product) {
  const resend = getResendClient();
  const recipient = process.env.LOW_STOCK_EMAIL_TO;
  const from = process.env.RESEND_FROM_EMAIL;

  if (!resend || !recipient || !from || product.stock >= product.lowStockThreshold) {
    return { sent: false, reason: 'Email delivery is not configured or stock is healthy' };
  }

  const subject =
    product.stock === 0
      ? `StockPilot: ${product.name} is out of stock`
      : `StockPilot: ${product.name} is below its stock threshold`;

  const { error } = await resend.emails.send({
    from,
    to: [recipient],
    subject,
    text: [
      `${product.name} (${product.sku}) needs attention.`,
      `Current stock: ${product.stock}`,
      `Low-stock threshold: ${product.lowStockThreshold}`,
    ].join('\n'),
  });

  if (error) {
    console.error('Low-stock email failed', error);
    return { sent: false, reason: error.message };
  }

  return { sent: true };
}
