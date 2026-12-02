import type { SizeCode } from './product';

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Processing'
  | 'Packed'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled'
  | 'Returned';

export type StockReservationStatus =
  | 'none'
  | 'reserved'
  | 'partially_fulfilled'
  | 'fulfilled'
  | 'released';

export type OrderPaymentStatus =
  | 'Pending'
  | 'Paid'
  | 'Failed'
  | 'Partially Refunded'
  | 'Refunded';

export type PaymentMethod = 'UPI' | 'Credit Card' | 'Debit Card' | 'Card' | 'Net Banking' | 'COD';

export interface CustomerAddress {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  registrationDate: string;
  addresses: CustomerAddress[];
  status: 'Active' | 'Inactive';
  notes?: string;
  isDemo: true;
}

export interface OrderItem {
  id: string;
  productId: string;
  variantId: string;
  productName: string;
  sku: string;
  size: SizeCode;
  colour: string;
  quantity: number;
  reservedQty: number;
  dispatchedQty: number;
  releasedQty: number;
  unitPrice: number;
  discountPerUnit: number;
  lineTotal: number;
}

export interface Order {
  id: string;
  customerId: string;
  orderDate: string;
  items: OrderItem[];
  subtotal: number;
  discountAmount: number;
  couponCode?: string;
  shippingFee: number;
  totalAmount: number;
  orderStatus: OrderStatus;
  preferredPaymentMethod: PaymentMethod;
  stockReservationStatus: StockReservationStatus;
  reservedWarehouseId?: string;
  invoiceId?: string;
  cancellationReason?: string;
  internalNotes: string;
  shippingAddress: CustomerAddress;
  createdAt: string;
  updatedAt: string;
}

export type ShipmentStatus =
  | 'Pending'
  | 'Ready for Dispatch'
  | 'Awaiting Dispatch'
  | 'Packed'
  | 'Dispatched'
  | 'Shipped'
  | 'In Transit'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Delivery Failed'
  | 'Returned to Sender';

export interface ShipmentItem {
  orderItemId: string;
  productId: string;
  variantId: string;
  sku: string;
  quantity: number;
}

export interface ShipmentEvent {
  id: string;
  status: ShipmentStatus;
  location: string;
  description: string;
  timestamp: string;
}

export interface Shipment {
  id: string;
  orderId: string;
  customerId: string;
  warehouseId: string;
  courierPartner: string;
  trackingNumber: string;
  items: ShipmentItem[];
  dispatchDate?: string;
  expectedDelivery: string;
  deliveredDate?: string;
  status: ShipmentStatus;
  timeline: ShipmentEvent[];
  notes?: string;
  isDemo: true;
}

export type ReturnStatus =
  | 'Requested'
  | 'Approved'
  | 'Rejected'
  | 'Received'
  | 'Inspected'
  | 'Completed';

export type ReturnRefundStatus =
  | 'Not Initiated'
  | 'Pending'
  | 'Processed'
  | 'Not Applicable';

export interface ReturnInspection {
  status: 'Pending' | 'Completed';
  warehouseId: string;
  sellableQty: number;
  damagedQty: number;
  rejectedQty: number;
  rejectedDisposition?: 'Quarantined' | 'Scrapped' | 'Returned to Vendor';
  inspectionNotes: string;
  inspectedBy: string;
  inspectedAt: string;
  inventoryApplied: boolean;
}

export interface ReturnRequest {
  id: string;
  orderId: string;
  orderItemId: string;
  customerId: string;
  productId: string;
  variantId: string;
  sku: string;
  quantity: number;
  requestType: 'Return' | 'Exchange';
  reason: string;
  requestDate: string;
  returnStatus: ReturnStatus;
  refundStatus: ReturnRefundStatus;
  creditNoteRef?: string;
  exchangeOrderId?: string;
  inspection?: ReturnInspection;
  notes?: string;
}
