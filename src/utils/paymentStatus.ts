import type { OrderPaymentStatus, PaymentTransaction } from '@/types';

/**
 * Derives the authoritative Order payment status exclusively from its PaymentTransaction records.
 */
export function deriveOrderPaymentStatus(
  orderId: string,
  payments: PaymentTransaction[]
): OrderPaymentStatus {
  const orderTxs = payments.filter((tx) => tx.orderId === orderId);
  if (orderTxs.length === 0) {
    return 'Pending';
  }

  let totalPaid = 0;
  let totalRefunded = 0;

  for (const tx of orderTxs) {
    if (
      tx.status === 'Paid' ||
      tx.status === 'Partially Refunded' ||
      tx.status === 'Refunded'
    ) {
      totalPaid += Math.max(0, tx.amount);
      totalRefunded += Math.max(0, Math.min(tx.amount, tx.refundedAmount));
    }
  }

  if (totalPaid > 0) {
    if (totalRefunded >= totalPaid) return 'Refunded';
    if (totalRefunded > 0) return 'Partially Refunded';
    return 'Paid';
  }

  if (orderTxs.some((tx) => tx.status === 'Pending')) {
    return 'Pending';
  }

  if (orderTxs.some((tx) => tx.status === 'Failed')) {
    return 'Failed';
  }

  return 'Pending';
}
