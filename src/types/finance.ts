import type { PaymentMethod } from './order';

export type PaymentTransactionStatus =
  | 'Pending'
  | 'Paid'
  | 'Failed'
  | 'Partially Refunded'
  | 'Refunded';

export interface RefundEntry {
  id: string;
  paymentId: string;
  orderId: string;
  amount: number;
  reason: string;
  processedBy: string;
  processedAt: string;
  isDemo: true;
}

export interface PaymentTransaction {
  id: string;
  orderId: string;
  customerId: string;
  method: PaymentMethod;
  transactionRef: string;
  amount: number;
  refundedAmount: number;
  status: PaymentTransactionStatus;
  failureReason?: string;
  refundHistory: RefundEntry[];
  date: string;
  notes?: string;
  isDemo: true;
}

export interface InvoiceItem {
  productId: string;
  variantId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  lineTotal: number;
}

export type InvoiceStatus = 'Issued' | 'Cancelled';

export interface Invoice {
  id: string;
  invoiceNumber: string;
  orderId: string;
  customerId: string;
  invoiceDate: string;
  sellerInfo: {
    companyName: string;
    address: string;
    phone: string;
    email: string;
  };
  buyerInfo: {
    name: string;
    email: string;
    phone: string;
    address: string;
  };
  items: InvoiceItem[];
  subtotal: number;
  discountTotal: number;
  shippingFee: number;
  totalAmount: number;
  status: InvoiceStatus;
  cancellationReason?: string;
  notes?: string;
}

export interface Coupon {
  id: string;
  code: string;
  description: string;
  discountType: 'Percentage' | 'Fixed';
  discountValue: number;
  minPurchase: number;
  maxDiscount?: number;
  startDate: string;
  expiryDate: string;
  usageLimit: number;
  usedCount: number;
  status: 'Active' | 'Inactive';
}
