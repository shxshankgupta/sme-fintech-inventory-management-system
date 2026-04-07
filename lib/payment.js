function getFailureRate() {
  const parsed = Number(process.env.PAYMENT_FAILURE_RATE ?? '0.12');

  if (Number.isNaN(parsed)) {
    return 0.12;
  }

  return Math.min(Math.max(parsed, 0), 1);
}

export async function simulatePayment({ amount, paymentReference, paymentOutcome = 'auto' }) {
  await new Promise((resolve) => setTimeout(resolve, 350));

  if (paymentOutcome === 'success') {
    return {
      success: true,
      provider: 'mock-stripe',
      providerStatus: 'captured',
      paymentReference,
      amount,
    };
  }

  if (paymentOutcome === 'failed') {
    return {
      success: false,
      provider: 'mock-stripe',
      providerStatus: 'declined',
      paymentReference,
      amount,
      failureReason: 'Payment authorization was declined by the mock processor',
    };
  }

  const isSuccess = Math.random() >= getFailureRate();

  return {
    success: isSuccess,
    provider: 'mock-stripe',
    providerStatus: isSuccess ? 'captured' : 'declined',
    paymentReference,
    amount,
    failureReason: isSuccess
      ? ''
      : 'Payment authorization was declined by the mock processor',
  };
}
