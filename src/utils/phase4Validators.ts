import type {
  ErpState,
  Invoice,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentTransaction,
  PaymentTransactionStatus,
  Product,
  ProductVariant,
  RefundEntry,
  RejectedStockRecord,
  ReturnRequest,
  ReturnStatus,
  Shipment,
  ShipmentEvent,
  ShipmentStatus,
  StockMovement,
  WarehouseStock,
} from '@/types';
import { generateId } from './formatters';
import { getAvailableStock } from './inventoryHelpers';

export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  Pending: ['Confirmed', 'Cancelled'],
  Confirmed: ['Processing', 'Cancelled'],
  Processing: ['Packed', 'Cancelled'],
  Packed: ['Shipped', 'Cancelled'],
  Shipped: ['Delivered', 'Returned'],
  Delivered: ['Returned'],
  Cancelled: [],
  Returned: [],
};

export const ALLOWED_SHIPMENT_TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
  Pending: ['Ready for Dispatch', 'Packed', 'Dispatched'],
  'Ready for Dispatch': ['Packed', 'Dispatched'],
  'Awaiting Dispatch': ['Packed', 'Dispatched'],
  Packed: ['Dispatched', 'Shipped'],
  Dispatched: ['Shipped', 'In Transit', 'Out for Delivery', 'Delivered', 'Delivery Failed'],
  Shipped: ['In Transit', 'Out for Delivery', 'Delivered', 'Delivery Failed'],
  'In Transit': ['Out for Delivery', 'Delivered', 'Delivery Failed'],
  'Out for Delivery': ['Delivered', 'Delivery Failed'],
  Delivered: ['Returned to Sender'],
  'Delivery Failed': ['Out for Delivery', 'Returned to Sender'],
  'Returned to Sender': [],
};

export const ALLOWED_RETURN_TRANSITIONS: Record<ReturnStatus, ReturnStatus[]> = {
  Requested: ['Approved', 'Rejected'],
  Approved: ['Received', 'Rejected'],
  Received: ['Inspected', 'Rejected'],
  Inspected: ['Completed'],
  Rejected: [],
  Completed: [],
};

export interface CreateOrderLineInput {
  variantId: string;
  quantity: number;
  discountPerUnit?: number;
}

export interface CreateOrderInput {
  customerId: string;
  orderDate: string;
  preferredPaymentMethod: PaymentMethod;
  shippingFee: number;
  discountAmount: number;
  couponCode?: string;
  internalNotes?: string;
  addressId?: string;
  items: CreateOrderLineInput[];
}

export interface RecordPaymentInput {
  orderId: string;
  method: PaymentMethod;
  amount: number;
  outcome: 'Paid' | 'Failed' | 'Pending';
  transactionRef?: string;
  failureReason?: string;
  notes?: string;
  date: string;
}

export interface ProcessRefundInput {
  paymentId: string;
  amount: number;
  reason: string;
}

export interface DispatchLineInput {
  orderItemId: string;
  quantity: number;
}

export interface CreateDispatchShipmentInput {
  orderId: string;
  warehouseId: string;
  courierPartner: string;
  trackingNumber: string;
  dispatchDate: string;
  expectedDelivery: string;
  notes?: string;
  initialStatus?: 'Dispatched' | 'Shipped';
  lines: DispatchLineInput[];
}

export interface CreateReturnInput {
  orderId: string;
  orderItemId: string;
  quantity: number;
  requestType: 'Return' | 'Exchange';
  reason: string;
  requestDate: string;
  warehouseId?: string;
}

export interface CompleteInspectionInput {
  returnId: string;
  warehouseId: string;
  sellableQty: number;
  damagedQty: number;
  rejectedQty: number;
  rejectedDisposition?: RejectedStockRecord['disposition'];
  inspectionNotes: string;
}

function findVariantInfo(
  products: Product[],
  variantId: string
): { product: Product; variant: ProductVariant } | null {
  for (const product of products) {
    const variant = product.variants.find((v) => v.id === variantId);
    if (variant) return { product, variant };
  }
  return null;
}

function nowParts(): { iso: string; date: string } {
  const d = new Date();
  return {
    iso: d.toISOString(),
    date: d.toISOString().slice(0, 10),
  };
}

export function buildDemoOrder(
  state: Pick<ErpState, 'customers' | 'products'>,
  input: CreateOrderInput
): { ok: true; order: Order } | { ok: false; error: string } {
  const customer = state.customers.find((c) => c.id === input.customerId);
  if (!customer) {
    return { ok: false, error: 'Selected customer was not found.' };
  }
  if (!input.items || input.items.length === 0) {
    return { ok: false, error: 'Add at least one product variant to create an order.' };
  }
  if (!Number.isFinite(input.shippingFee) || input.shippingFee < 0) {
    return { ok: false, error: 'Shipping fee must be 0 or greater.' };
  }
  if (!Number.isFinite(input.discountAmount) || input.discountAmount < 0) {
    return { ok: false, error: 'Order discount must be 0 or greater.' };
  }

  const shippingAddress =
    customer.addresses.find((a) => a.id === input.addressId) ??
    customer.addresses.find((a) => a.isDefault) ??
    customer.addresses[0];
  if (!shippingAddress) {
    return { ok: false, error: 'Selected customer has no shipping address on file.' };
  }

  const builtItems: OrderItem[] = [];
  for (let i = 0; i < input.items.length; i++) {
    const line = input.items[i];
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      return { ok: false, error: `Line ${i + 1}: quantity must be a positive whole number.` };
    }
    const found = findVariantInfo(state.products, line.variantId);
    if (!found) {
      return { ok: false, error: `Line ${i + 1}: selected variant was not found.` };
    }
    const unitPrice = found.variant.discountPrice ?? found.variant.sellingPrice;
    const discountPerUnit = Math.max(0, line.discountPerUnit ?? 0);
    if (discountPerUnit > unitPrice) {
      return {
        ok: false,
        error: `Line ${i + 1}: unit discount cannot exceed unit price.`,
      };
    }
    const lineTotal = (unitPrice - discountPerUnit) * line.quantity;
    builtItems.push({
      id: generateId('OIT'),
      productId: found.product.id,
      variantId: found.variant.id,
      productName: found.product.name,
      sku: found.variant.sku,
      size: found.variant.size,
      colour: found.variant.colour,
      quantity: line.quantity,
      reservedQty: 0,
      dispatchedQty: 0,
      releasedQty: 0,
      unitPrice,
      discountPerUnit,
      lineTotal,
    });
  }

  const subtotal = builtItems.reduce((sum, item) => sum + item.lineTotal, 0);
  if (input.discountAmount > subtotal) {
    return {
      ok: false,
      error: 'Order discount cannot exceed the order subtotal.',
    };
  }

  const totalAmount = Math.max(0, subtotal - input.discountAmount + input.shippingFee);
  const { iso } = nowParts();

  const order: Order = {
    id: generateId('ORD'),
    customerId: customer.id,
    orderDate: input.orderDate || iso.slice(0, 10),
    items: builtItems,
    subtotal,
    discountAmount: input.discountAmount,
    couponCode: input.couponCode?.trim() || undefined,
    shippingFee: input.shippingFee,
    totalAmount,
    orderStatus: 'Pending',
    preferredPaymentMethod: input.preferredPaymentMethod,
    stockReservationStatus: 'none',
    internalNotes: input.internalNotes?.trim() ?? '',
    shippingAddress,
    createdAt: iso,
    updatedAt: iso,
  };

  return { ok: true, order };
}

export function validateOrderStatusTransition(
  currentStatus: OrderStatus,
  nextStatus: OrderStatus
): { ok: true } | { ok: false; error: string } {
  if (currentStatus === nextStatus) {
    return { ok: false, error: `Order is already in "${currentStatus}" status.` };
  }
  const allowed = ALLOWED_ORDER_TRANSITIONS[currentStatus] ?? [];
  if (!allowed.includes(nextStatus)) {
    return {
      ok: false,
      error: `Invalid order status transition from "${currentStatus}" to "${nextStatus}".`,
    };
  }
  return { ok: true };
}

export function reserveOrderStockAtomically(
  state: Pick<ErpState, 'orders' | 'warehouses' | 'warehouseStocks'>,
  orderId: string,
  warehouseId: string,
  adminName: string
):
  | {
      ok: true;
      updatedOrder: Order;
      nextWarehouseStocks: WarehouseStock[];
      createdMovements: StockMovement[];
    }
  | { ok: false; error: string } {
  const order = state.orders.find((o) => o.id === orderId);
  if (!order) {
    return { ok: false, error: 'Order not found.' };
  }
  if (
    order.orderStatus === 'Cancelled' ||
    order.orderStatus === 'Returned' ||
    order.orderStatus === 'Shipped' ||
    order.orderStatus === 'Delivered'
  ) {
    return {
      ok: false,
      error: `Cannot reserve stock for an order in "${order.orderStatus}" status.`,
    };
  }
  if (order.stockReservationStatus !== 'none') {
    return {
      ok: false,
      error: `Stock is already "${order.stockReservationStatus}" for order ${order.id}. Duplicate reservation is blocked.`,
    };
  }

  const warehouse = state.warehouses.find((w) => w.id === warehouseId);
  if (!warehouse) {
    return { ok: false, error: 'Selected warehouse does not exist.' };
  }
  if (warehouse.status !== 'Active') {
    return { ok: false, error: `Warehouse "${warehouse.name}" is Inactive.` };
  }

  // Aggregate required quantity per variant across all order items
  const requiredByVariant = new Map<string, { qty: number; sku: string; label: string }>();
  for (const item of order.items) {
    const prev = requiredByVariant.get(item.variantId);
    requiredByVariant.set(item.variantId, {
      qty: (prev?.qty ?? 0) + item.quantity,
      sku: item.sku,
      label: `${item.productName} (${item.sku})`,
    });
  }

  // Atomic check: every variant must have sufficient Available Stock in the selected warehouse
  for (const [variantId, req] of requiredByVariant.entries()) {
    const stock = state.warehouseStocks.find(
      (s) => s.warehouseId === warehouseId && s.variantId === variantId
    );
    const available = stock ? getAvailableStock(stock) : 0;
    if (available < req.qty) {
      return {
        ok: false,
        error: `Insufficient Available Stock in "${warehouse.name}" for ${req.label}: required ${req.qty}, available ${available}. Zero stock was reserved.`,
      };
    }
  }

  const { iso } = nowParts();
  const workingStocks = state.warehouseStocks.map((s) => ({ ...s }));
  const createdMovements: StockMovement[] = [];

  for (const item of order.items) {
    const idx = workingStocks.findIndex(
      (s) => s.warehouseId === warehouseId && s.variantId === item.variantId
    );
    const current = workingStocks[idx];
    const beforeReserved = current.reservedStock;
    const afterReserved = beforeReserved + item.quantity;
    workingStocks[idx] = {
      ...current,
      reservedStock: afterReserved,
      updatedAt: iso,
    };
    createdMovements.push({
      id: generateId('MOV'),
      type: 'reservation',
      warehouseId,
      productId: item.productId,
      variantId: item.variantId,
      sku: item.sku,
      quantity: item.quantity,
      beforeTotal: current.totalStock,
      afterTotal: current.totalStock,
      beforeReserved,
      afterReserved,
      beforeDamaged: current.damagedStock,
      afterDamaged: current.damagedStock,
      referenceId: order.id,
      notes: `Atomic stock reservation for order ${order.id}`,
      performedBy: adminName,
      timestamp: iso,
    });
  }

  const nextOrder: Order = {
    ...order,
    orderStatus: order.orderStatus === 'Pending' ? 'Confirmed' : order.orderStatus,
    stockReservationStatus: 'reserved',
    reservedWarehouseId: warehouseId,
    items: order.items.map((item) => ({
      ...item,
      reservedQty: item.quantity,
    })),
    updatedAt: iso,
  };

  return {
    ok: true,
    updatedOrder: nextOrder,
    nextWarehouseStocks: workingStocks,
    createdMovements,
  };
}

export function cancelOrderAndReleaseStockAtomically(
  state: Pick<ErpState, 'orders' | 'warehouseStocks'>,
  orderId: string,
  reason: string,
  adminName: string
):
  | {
      ok: true;
      updatedOrder: Order;
      nextWarehouseStocks: WarehouseStock[];
      createdMovements: StockMovement[];
      releasedUnits: number;
    }
  | { ok: false; error: string } {
  const order = state.orders.find((o) => o.id === orderId);
  if (!order) {
    return { ok: false, error: 'Order not found.' };
  }
  if (order.orderStatus === 'Cancelled') {
    return { ok: false, error: `Order ${order.id} is already Cancelled.` };
  }
  if (
    order.orderStatus === 'Shipped' ||
    order.orderStatus === 'Delivered' ||
    order.orderStatus === 'Returned'
  ) {
    return {
      ok: false,
      error: `Cannot cancel order ${order.id} because it is already "${order.orderStatus}". Use Returns & Exchanges instead.`,
    };
  }
  const cleanReason = reason.trim();
  if (!cleanReason) {
    return { ok: false, error: 'A cancellation reason is required.' };
  }

  const { iso } = nowParts();
  const workingStocks = state.warehouseStocks.map((s) => ({ ...s }));
  const createdMovements: StockMovement[] = [];
  let releasedUnits = 0;

  const updatedItems: OrderItem[] = order.items.map((item) => {
    const qtyToRelease = Math.max(0, item.reservedQty);
    if (qtyToRelease > 0 && order.reservedWarehouseId) {
      const idx = workingStocks.findIndex(
        (s) => s.warehouseId === order.reservedWarehouseId && s.variantId === item.variantId
      );
      if (idx >= 0) {
        const current = workingStocks[idx];
        const actualRelease = Math.min(current.reservedStock, qtyToRelease);
        const beforeReserved = current.reservedStock;
        const afterReserved = Math.max(0, beforeReserved - actualRelease);
        workingStocks[idx] = {
          ...current,
          reservedStock: afterReserved,
          updatedAt: iso,
        };
        if (actualRelease > 0) {
          releasedUnits += actualRelease;
          createdMovements.push({
            id: generateId('MOV'),
            type: 'release',
            warehouseId: order.reservedWarehouseId,
            productId: item.productId,
            variantId: item.variantId,
            sku: item.sku,
            quantity: actualRelease,
            beforeTotal: current.totalStock,
            afterTotal: current.totalStock,
            beforeReserved,
            afterReserved,
            beforeDamaged: current.damagedStock,
            afterDamaged: current.damagedStock,
            referenceId: order.id,
            notes: `Pre-dispatch cancellation release (${cleanReason})`,
            performedBy: adminName,
            timestamp: iso,
          });
        }
      }
      return {
        ...item,
        reservedQty: 0,
        releasedQty: item.releasedQty + qtyToRelease,
      };
    }
    return { ...item };
  });

  const nextReservationStatus =
    order.stockReservationStatus === 'none' ? 'none' : 'released';

  const updatedOrder: Order = {
    ...order,
    orderStatus: 'Cancelled',
    stockReservationStatus: nextReservationStatus,
    cancellationReason: cleanReason,
    items: updatedItems,
    updatedAt: iso,
  };

  return {
    ok: true,
    updatedOrder,
    nextWarehouseStocks: workingStocks,
    createdMovements,
    releasedUnits,
  };
}

export function getOrderPaymentTotals(
  orderId: string,
  payments: PaymentTransaction[]
): { totalPaid: number; totalRefunded: number; netCollected: number } {
  let totalPaid = 0;
  let totalRefunded = 0;
  for (const tx of payments) {
    if (tx.orderId !== orderId) continue;
    if (
      tx.status === 'Paid' ||
      tx.status === 'Partially Refunded' ||
      tx.status === 'Refunded'
    ) {
      totalPaid += Math.max(0, tx.amount);
      totalRefunded += Math.max(0, Math.min(tx.amount, tx.refundedAmount));
    }
  }
  return {
    totalPaid,
    totalRefunded,
    netCollected: Math.max(0, totalPaid - totalRefunded),
  };
}

export function buildPaymentTransaction(
  state: Pick<ErpState, 'orders' | 'payments'>,
  input: RecordPaymentInput
): { ok: true; payment: PaymentTransaction } | { ok: false; error: string } {
  const order = state.orders.find((o) => o.id === input.orderId);
  if (!order) {
    return { ok: false, error: 'Referenced order was not found.' };
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { ok: false, error: 'Payment amount must be greater than ₹0.' };
  }
  if (order.orderStatus === 'Cancelled' && input.outcome === 'Paid') {
    return {
      ok: false,
      error: `Cannot record a Paid transaction for cancelled order ${order.id}.`,
    };
  }
  if (input.outcome === 'Failed' && !input.failureReason?.trim()) {
    return { ok: false, error: 'Provide a demo failure reason for Failed payment attempts.' };
  }

  if (input.outcome === 'Paid') {
    const totals = getOrderPaymentTotals(order.id, state.payments);
    const remainingDue = Math.max(0, order.totalAmount - totals.netCollected);
    if (input.amount > remainingDue + 0.01) {
      return {
        ok: false,
        error: `Paid amount (₹${input.amount.toFixed(2)}) exceeds remaining collectable order balance (₹${remainingDue.toFixed(2)}).`,
      };
    }
  }

  const refPrefix =
    input.method === 'UPI'
      ? 'DEMO-UPI'
      : input.method === 'Net Banking'
        ? 'DEMO-NB'
        : input.method === 'COD'
          ? 'DEMO-COD'
          : 'DEMO-CARD';

  const status: PaymentTransactionStatus = input.outcome;
  const payment: PaymentTransaction = {
    id: generateId('PAY'),
    orderId: order.id,
    customerId: order.customerId,
    method: input.method,
    transactionRef:
      input.transactionRef?.trim() ||
      `${refPrefix}-${Math.floor(10000000 + Math.random() * 89999999)}`,
    amount: Math.round(input.amount * 100) / 100,
    refundedAmount: 0,
    status,
    failureReason: status === 'Failed' ? input.failureReason?.trim() : undefined,
    refundHistory: [],
    date: input.date || nowParts().date,
    notes: input.notes?.trim() || undefined,
    isDemo: true,
  };

  return { ok: true, payment };
}

export function applyTransactionRefund(
  state: Pick<ErpState, 'payments'>,
  input: ProcessRefundInput,
  adminName: string
):
  | { ok: true; updatedPayment: PaymentTransaction; refundEntry: RefundEntry }
  | { ok: false; error: string } {
  const tx = state.payments.find((p) => p.id === input.paymentId);
  if (!tx) {
    return { ok: false, error: 'Payment transaction was not found.' };
  }
  if (tx.status !== 'Paid' && tx.status !== 'Partially Refunded') {
    return {
      ok: false,
      error: `Only Paid or Partially Refunded transactions can be refunded (current status: "${tx.status}").`,
    };
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { ok: false, error: 'Refund amount must be greater than ₹0.' };
  }
  const cleanReason = input.reason.trim();
  if (!cleanReason) {
    return { ok: false, error: 'A refund reason is required.' };
  }

  const remainingRefundable = Math.max(0, tx.amount - tx.refundedAmount);
  if (input.amount > remainingRefundable + 0.001) {
    return {
      ok: false,
      error: `Refund amount (₹${input.amount.toFixed(2)}) exceeds remaining refundable balance (₹${remainingRefundable.toFixed(2)}) on ${tx.id}.`,
    };
  }

  // Enforce cumulative order-level paid cap across all non-failed transactions
  const totals = getOrderPaymentTotals(tx.orderId, state.payments);
  const orderRemainingPaid = Math.max(0, totals.totalPaid - totals.totalRefunded);
  if (input.amount > orderRemainingPaid + 0.001) {
    return {
      ok: false,
      error: `Cumulative refunds cannot exceed total collected payments for order ${tx.orderId}.`,
    };
  }

  const { iso } = nowParts();
  const roundedRefund = Math.min(remainingRefundable, Math.round(input.amount * 100) / 100);
  const nextRefundedAmount = Math.min(
    tx.amount,
    Math.round((tx.refundedAmount + roundedRefund) * 100) / 100
  );

  const refundEntry: RefundEntry = {
    id: generateId('REF'),
    paymentId: tx.id,
    orderId: tx.orderId,
    amount: roundedRefund,
    reason: cleanReason,
    processedBy: adminName,
    processedAt: iso,
    isDemo: true,
  };

  const nextStatus: PaymentTransactionStatus =
    nextRefundedAmount >= tx.amount - 0.001 ? 'Refunded' : 'Partially Refunded';

  const updatedPayment: PaymentTransaction = {
    ...tx,
    refundedAmount: nextRefundedAmount,
    status: nextStatus,
    refundHistory: [refundEntry, ...tx.refundHistory],
  };

  return { ok: true, updatedPayment, refundEntry };
}

export function buildCommercialInvoice(
  state: Pick<ErpState, 'orders' | 'customers' | 'invoices' | 'settings'>,
  orderId: string,
  invoiceDate?: string,
  notes?: string
):
  | { ok: true; invoice: Invoice; nextSequence: number }
  | { ok: false; error: string } {
  const order = state.orders.find((o) => o.id === orderId);
  if (!order) {
    return { ok: false, error: 'Selected order was not found.' };
  }
  if (order.orderStatus === 'Cancelled') {
    return {
      ok: false,
      error: `Cannot generate a new invoice for cancelled order ${order.id}.`,
    };
  }
  const existingInvoice = state.invoices.find(
    (inv) => inv.orderId === order.id && inv.status !== 'Cancelled'
  );
  if (existingInvoice || order.invoiceId) {
    return {
      ok: false,
      error: `An invoice (${existingInvoice?.invoiceNumber ?? order.invoiceId}) already exists for order ${order.id}.`,
    };
  }

  const customer = state.customers.find((c) => c.id === order.customerId);
  if (!customer) {
    return { ok: false, error: 'Customer record for this order was not found.' };
  }

  const sequence = state.settings.invoice.nextSequence;
  const paddedSeq = String(sequence).padStart(4, '0');
  const year = new Date().getFullYear();
  const invoiceNumber = `${state.settings.invoice.prefix || 'TERP'}-${year}-${paddedSeq}`;

  const addr = order.shippingAddress;
  const formattedBuyerAddress = `${addr.line1}${addr.line2 ? `, ${addr.line2}` : ''}, ${addr.city}, ${addr.state} ${addr.pincode}`;

  // Allocate order-level discount across line items proportionally if no per-unit discount exists
  const invoice: Invoice = {
    id: generateId('INV'),
    invoiceNumber,
    orderId: order.id,
    customerId: customer.id,
    invoiceDate: invoiceDate || nowParts().date,
    sellerInfo: {
      companyName: state.settings.company.name,
      address: state.settings.company.address,
      phone: state.settings.company.phone,
      email: state.settings.company.email,
    },
    buyerInfo: {
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      address: formattedBuyerAddress,
    },
    items: order.items.map((item, idx) => ({
      productId: item.productId,
      variantId: item.variantId,
      productName: `${item.productName} (${item.size} / ${item.colour})`,
      sku: item.sku,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discountAmount:
        item.discountPerUnit * item.quantity + (idx === 0 ? order.discountAmount : 0),
      lineTotal: item.lineTotal,
    })),
    subtotal: order.subtotal,
    discountTotal: order.discountAmount,
    shippingFee: order.shippingFee,
    totalAmount: order.totalAmount,
    status: 'Issued',
    notes: notes?.trim() || state.settings.invoice.footerNote || 'Commercial invoice (non-GST demo template).',
  };

  return { ok: true, invoice, nextSequence: sequence + 1 };
}

export function createDispatchShipmentAtomically(
  state: Pick<ErpState, 'orders' | 'warehouses' | 'warehouseStocks'>,
  input: CreateDispatchShipmentInput,
  adminName: string
):
  | {
      ok: true;
      shipment: Shipment;
      updatedOrder: Order;
      nextWarehouseStocks: WarehouseStock[];
      createdMovements: StockMovement[];
    }
  | { ok: false; error: string } {
  const order = state.orders.find((o) => o.id === input.orderId);
  if (!order) {
    return { ok: false, error: 'Order not found.' };
  }
  if (order.orderStatus === 'Cancelled' || order.orderStatus === 'Returned') {
    return {
      ok: false,
      error: `Cannot create a shipment for an order in "${order.orderStatus}" status.`,
    };
  }
  if (
    order.stockReservationStatus !== 'reserved' &&
    order.stockReservationStatus !== 'partially_fulfilled'
  ) {
    return {
      ok: false,
      error: `Order ${order.id} has no remaining reserved stock to dispatch (reservation status: "${order.stockReservationStatus}"). Reserve stock first.`,
    };
  }

  const warehouse = state.warehouses.find((w) => w.id === input.warehouseId);
  if (!warehouse) {
    return { ok: false, error: 'Selected dispatch warehouse was not found.' };
  }
  if (warehouse.status !== 'Active') {
    return { ok: false, error: `Warehouse "${warehouse.name}" is Inactive.` };
  }
  if (order.reservedWarehouseId && order.reservedWarehouseId !== input.warehouseId) {
    return {
      ok: false,
      error: `Order ${order.id} stock is reserved in warehouse ${order.reservedWarehouseId}, not ${input.warehouseId}.`,
    };
  }
  if (!input.courierPartner.trim() || !input.trackingNumber.trim()) {
    return { ok: false, error: 'Courier partner and tracking number are required.' };
  }

  const activeLines = input.lines.filter((l) => l.quantity > 0);
  if (activeLines.length === 0) {
    return { ok: false, error: 'Select at least 1 unit across order items to dispatch.' };
  }

  // Prevent duplicate orderItemId entries in the dispatch request
  const qtyByOrderItemId = new Map<string, number>();
  for (const line of activeLines) {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      return { ok: false, error: 'Dispatch quantities must be positive whole numbers.' };
    }
    if (qtyByOrderItemId.has(line.orderItemId)) {
      return { ok: false, error: 'Duplicate order line detected in dispatch batch.' };
    }
    const orderItem = order.items.find((it) => it.id === line.orderItemId);
    if (!orderItem) {
      return { ok: false, error: 'Dispatch references an order line that does not belong to this order.' };
    }
    if (line.quantity > orderItem.reservedQty) {
      return {
        ok: false,
        error: `Cannot dispatch ${line.quantity} unit(s) of ${orderItem.sku}: only ${orderItem.reservedQty} reserved unit(s) remain.`,
      };
    }
    qtyByOrderItemId.set(line.orderItemId, line.quantity);
  }

  // Aggregate by variantId in case two order lines share the same variant
  const qtyByVariantId = new Map<string, number>();
  for (const [orderItemId, qty] of qtyByOrderItemId.entries()) {
    const orderItem = order.items.find((it) => it.id === orderItemId)!;
    qtyByVariantId.set(orderItem.variantId, (qtyByVariantId.get(orderItem.variantId) ?? 0) + qty);
  }

  // Atomic check against warehouseStocks
  for (const [variantId, totalNeed] of qtyByVariantId.entries()) {
    const stock = state.warehouseStocks.find(
      (s) => s.warehouseId === warehouse.id && s.variantId === variantId
    );
    if (!stock) {
      return {
        ok: false,
        error: `Warehouse stock record missing in "${warehouse.name}" for variant ${variantId}.`,
      };
    }
    if (stock.reservedStock < totalNeed || stock.totalStock < totalNeed) {
      return {
        ok: false,
        error: `Insufficient reserved or physical stock in "${warehouse.name}" for SKU ${stock.sku}: need ${totalNeed}, reserved ${stock.reservedStock}, total ${stock.totalStock}.`,
      };
    }
  }

  const { iso } = nowParts();
  const shipmentId = generateId('SHP');
  const shipmentStatus: ShipmentStatus = input.initialStatus ?? 'Dispatched';
  const workingStocks = state.warehouseStocks.map((s) => ({ ...s }));
  const createdMovements: StockMovement[] = [];
  const shipmentItems: Shipment['items'] = [];

  const updatedItems: OrderItem[] = order.items.map((item) => {
    const dispatchQty = qtyByOrderItemId.get(item.id) ?? 0;
    if (dispatchQty === 0) return item;

    const idx = workingStocks.findIndex(
      (s) => s.warehouseId === warehouse.id && s.variantId === item.variantId
    );
    const current = workingStocks[idx];
    const beforeTotal = current.totalStock;
    const beforeReserved = current.reservedStock;
    const afterTotal = beforeTotal - dispatchQty;
    const afterReserved = beforeReserved - dispatchQty;

    workingStocks[idx] = {
      ...current,
      totalStock: afterTotal,
      reservedStock: afterReserved,
      updatedAt: iso,
    };

    createdMovements.push({
      id: generateId('MOV'),
      type: 'dispatch',
      warehouseId: warehouse.id,
      productId: item.productId,
      variantId: item.variantId,
      sku: item.sku,
      quantity: dispatchQty,
      beforeTotal,
      afterTotal,
      beforeReserved,
      afterReserved,
      beforeDamaged: current.damagedStock,
      afterDamaged: current.damagedStock,
      referenceId: shipmentId,
      notes: `Shipment dispatch ${shipmentId} for order ${order.id}`,
      performedBy: adminName,
      timestamp: iso,
    });

    shipmentItems.push({
      orderItemId: item.id,
      productId: item.productId,
      variantId: item.variantId,
      sku: item.sku,
      quantity: dispatchQty,
    });

    return {
      ...item,
      reservedQty: item.reservedQty - dispatchQty,
      dispatchedQty: item.dispatchedQty + dispatchQty,
    };
  });

  const allReservedDispatched = updatedItems.every((it) => it.reservedQty === 0);
  const nextReservationStatus = allReservedDispatched ? 'fulfilled' : 'partially_fulfilled';

  let nextOrderStatus: OrderStatus = order.orderStatus;
  if (allReservedDispatched) {
    if (
      order.orderStatus === 'Confirmed' ||
      order.orderStatus === 'Processing' ||
      order.orderStatus === 'Packed'
    ) {
      nextOrderStatus = 'Shipped';
    }
  } else if (order.orderStatus === 'Confirmed') {
    nextOrderStatus = 'Processing';
  }

  const event: ShipmentEvent = {
    id: generateId('EVT'),
    status: shipmentStatus,
    location: `${warehouse.name} (${warehouse.city})`,
    description: `Dispatched ${shipmentItems.reduce((s, x) => s + x.quantity, 0)} unit(s) via ${input.courierPartner.trim()}.`,
    timestamp: iso,
  };

  const shipment: Shipment = {
    id: shipmentId,
    orderId: order.id,
    customerId: order.customerId,
    warehouseId: warehouse.id,
    courierPartner: input.courierPartner.trim(),
    trackingNumber: input.trackingNumber.trim(),
    items: shipmentItems,
    dispatchDate: input.dispatchDate || iso.slice(0, 10),
    expectedDelivery: input.expectedDelivery || iso.slice(0, 10),
    status: shipmentStatus,
    timeline: [event],
    notes: input.notes?.trim() || undefined,
    isDemo: true,
  };

  const updatedOrder: Order = {
    ...order,
    items: updatedItems,
    stockReservationStatus: nextReservationStatus,
    orderStatus: nextOrderStatus,
    updatedAt: iso,
  };

  return {
    ok: true,
    shipment,
    updatedOrder,
    nextWarehouseStocks: workingStocks,
    createdMovements,
  };
}

export function transitionShipmentStatusSynced(
  state: Pick<ErpState, 'shipments' | 'orders'>,
  shipmentId: string,
  nextStatus: ShipmentStatus,
  location: string,
  description: string
):
  | {
      ok: true;
      updatedShipment: Shipment;
      updatedOrder?: Order;
    }
  | { ok: false; error: string } {
  const shipment = state.shipments.find((s) => s.id === shipmentId);
  if (!shipment) {
    return { ok: false, error: 'Shipment record not found.' };
  }
  if (shipment.status === nextStatus) {
    return { ok: false, error: `Shipment is already "${nextStatus}".` };
  }
  const allowed = ALLOWED_SHIPMENT_TRANSITIONS[shipment.status] ?? [];
  if (!allowed.includes(nextStatus)) {
    return {
      ok: false,
      error: `Invalid shipment transition from "${shipment.status}" to "${nextStatus}".`,
    };
  }

  const { iso, date } = nowParts();
  const nextEvent: ShipmentEvent = {
    id: generateId('EVT'),
    status: nextStatus,
    location: location.trim() || 'Transit Hub',
    description: description.trim() || `Shipment updated to ${nextStatus}.`,
    timestamp: iso,
  };

  const updatedShipment: Shipment = {
    ...shipment,
    status: nextStatus,
    deliveredDate: nextStatus === 'Delivered' ? date : shipment.deliveredDate,
    timeline: [...shipment.timeline, nextEvent],
  };

  const order = state.orders.find((o) => o.id === shipment.orderId);
  let updatedOrder: Order | undefined;

  if (order && order.orderStatus !== 'Cancelled' && order.orderStatus !== 'Returned') {
    const orderShipments = state.shipments.map((s) =>
      s.id === updatedShipment.id ? updatedShipment : s
    ).filter((s) => s.orderId === order.id);

    const allReservedZero = order.items.every((it) => it.reservedQty === 0);
    const anyDispatched = order.items.some((it) => it.dispatchedQty > 0);
    const allShipmentsDelivered =
      orderShipments.length > 0 && orderShipments.every((s) => s.status === 'Delivered');

    if (nextStatus === 'Delivered' && allReservedZero && anyDispatched && allShipmentsDelivered) {
      updatedOrder = {
        ...order,
        orderStatus: 'Delivered',
        updatedAt: iso,
      };
    } else if (
      (nextStatus === 'Dispatched' ||
        nextStatus === 'Shipped' ||
        nextStatus === 'In Transit' ||
        nextStatus === 'Out for Delivery') &&
      allReservedZero &&
      anyDispatched &&
      (order.orderStatus === 'Confirmed' ||
        order.orderStatus === 'Processing' ||
        order.orderStatus === 'Packed')
    ) {
      updatedOrder = {
        ...order,
        orderStatus: 'Shipped',
        updatedAt: iso,
      };
    } else if (
      nextStatus === 'Returned to Sender' &&
      allReservedZero &&
      orderShipments.every((s) => s.status === 'Returned to Sender')
    ) {
      updatedOrder = {
        ...order,
        orderStatus: 'Returned',
        updatedAt: iso,
      };
    }
  }

  return { ok: true, updatedShipment, updatedOrder };
}

export function getOrderItemReturnSummary(
  orderItem: OrderItem,
  returns: ReturnRequest[]
): {
  dispatchedQty: number;
  completedReturnedQty: number;
  activeAllocatedQty: number;
  remainingReturnableQty: number;
} {
  let completedReturnedQty = 0;
  let activeAllocatedQty = 0;

  for (const ret of returns) {
    if (ret.orderId && ret.orderItemId === orderItem.id) {
      if (ret.returnStatus === 'Completed') {
        completedReturnedQty += ret.quantity;
      } else if (ret.returnStatus !== 'Rejected') {
        activeAllocatedQty += ret.quantity;
      }
    }
  }

  return {
    dispatchedQty: orderItem.dispatchedQty,
    completedReturnedQty,
    activeAllocatedQty,
    remainingReturnableQty: Math.max(
      0,
      orderItem.dispatchedQty - completedReturnedQty - activeAllocatedQty
    ),
  };
}

export function buildReturnRequestValidated(
  state: Pick<ErpState, 'orders' | 'returns' | 'warehouses' | 'settings'>,
  input: CreateReturnInput
): { ok: true; returnRequest: ReturnRequest } | { ok: false; error: string } {
  const order = state.orders.find((o) => o.id === input.orderId);
  if (!order) {
    return { ok: false, error: 'Order not found.' };
  }
  if (order.orderStatus === 'Cancelled') {
    return { ok: false, error: 'Cancelled orders cannot initiate returns or exchanges.' };
  }

  const orderItem = order.items.find((it) => it.id === input.orderItemId);
  if (!orderItem) {
    return { ok: false, error: 'Order line item not found.' };
  }
  if (orderItem.dispatchedQty <= 0) {
    return {
      ok: false,
      error: `Item ${orderItem.sku} has 0 dispatched units and cannot be returned.`,
    };
  }
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    return { ok: false, error: 'Return quantity must be a positive whole number.' };
  }

  const summary = getOrderItemReturnSummary(orderItem, state.returns);
  if (input.quantity > summary.remainingReturnableQty) {
    return {
      ok: false,
      error: `Requested quantity (${input.quantity}) exceeds remaining returnable capacity (${summary.remainingReturnableQty}) for ${orderItem.sku} (dispatched: ${summary.dispatchedQty}, completed returns: ${summary.completedReturnedQty}, active returns: ${summary.activeAllocatedQty}).`,
    };
  }

  if (!input.reason.trim()) {
    return { ok: false, error: 'A return/exchange reason is required.' };
  }

  const defaultWh =
    input.warehouseId ??
    order.reservedWarehouseId ??
    state.settings.inventory.defaultWarehouseId ??
    state.warehouses.find((w) => w.isDefault)?.id ??
    state.warehouses[0]?.id ??
    'WH-BLR-01';

  const returnRequest: ReturnRequest = {
    id: generateId('RET'),
    orderId: order.id,
    orderItemId: orderItem.id,
    customerId: order.customerId,
    productId: orderItem.productId,
    variantId: orderItem.variantId,
    sku: orderItem.sku,
    quantity: input.quantity,
    requestType: input.requestType,
    reason: input.reason.trim(),
    requestDate: input.requestDate || nowParts().date,
    returnStatus: 'Requested',
    refundStatus: 'Pending',
    inspection: {
      status: 'Pending',
      warehouseId: defaultWh,
      sellableQty: 0,
      damagedQty: 0,
      rejectedQty: 0,
      inspectionNotes: 'Awaiting warehouse quality inspection.',
      inspectedBy: '',
      inspectedAt: '',
      inventoryApplied: false,
    },
  };

  return { ok: true, returnRequest };
}

export function completeReturnInspectionAtomically(
  state: Pick<
    ErpState,
    'returns' | 'orders' | 'warehouses' | 'warehouseStocks' | 'settings'
  >,
  input: CompleteInspectionInput,
  adminName: string
):
  | {
      ok: true;
      updatedReturn: ReturnRequest;
      updatedOrder?: Order;
      nextWarehouseStocks: WarehouseStock[];
      createdMovements: StockMovement[];
      createdRejectedRecord?: RejectedStockRecord;
    }
  | { ok: false; error: string } {
  const ret = state.returns.find((r) => r.id === input.returnId);
  if (!ret) {
    return { ok: false, error: 'Return request not found.' };
  }
  if (ret.inspection?.inventoryApplied || ret.returnStatus === 'Completed') {
    return {
      ok: false,
      error: `Inspection inventory effects have already been applied for ${ret.id}. Duplicate application is blocked.`,
    };
  }
  if (ret.returnStatus !== 'Received' && ret.returnStatus !== 'Approved') {
    return {
      ok: false,
      error: `Return ${ret.id} must be in "Received" or "Approved" status before completing inspection (current: "${ret.returnStatus}").`,
    };
  }

  const { sellableQty, damagedQty, rejectedQty } = input;
  if (
    !Number.isInteger(sellableQty) ||
    !Number.isInteger(damagedQty) ||
    !Number.isInteger(rejectedQty) ||
    sellableQty < 0 ||
    damagedQty < 0 ||
    rejectedQty < 0
  ) {
    return {
      ok: false,
      error: 'Sellable, Damaged, and Rejected quantities must be whole numbers >= 0.',
    };
  }

  if (sellableQty + damagedQty + rejectedQty !== ret.quantity) {
    return {
      ok: false,
      error: `Sellable (${sellableQty}) + Damaged (${damagedQty}) + Rejected (${rejectedQty}) must equal return quantity (${ret.quantity}).`,
    };
  }

  if (rejectedQty > 0 && !input.rejectedDisposition) {
    return {
      ok: false,
      error: 'Select a disposition (Quarantined, Scrapped, or Returned to Vendor) for rejected stock.',
    };
  }

  const warehouse = state.warehouses.find((w) => w.id === input.warehouseId);
  if (!warehouse) {
    return { ok: false, error: 'Selected inspection warehouse does not exist.' };
  }
  if (warehouse.status !== 'Active') {
    return { ok: false, error: `Warehouse "${warehouse.name}" is Inactive.` };
  }

  const { iso } = nowParts();
  const workingStocks = state.warehouseStocks.map((s) => ({ ...s }));
  let stockIdx = workingStocks.findIndex(
    (s) => s.warehouseId === warehouse.id && s.variantId === ret.variantId
  );

  if (stockIdx === -1) {
    workingStocks.push({
      id: generateId('STK'),
      warehouseId: warehouse.id,
      productId: ret.productId,
      variantId: ret.variantId,
      sku: ret.sku,
      totalStock: 0,
      reservedStock: 0,
      damagedStock: 0,
      minThreshold: state.settings.inventory.defaultLowStockThreshold,
      updatedAt: iso,
    });
    stockIdx = workingStocks.length - 1;
  }

  const createdMovements: StockMovement[] = [];
  const cleanNotes = input.inspectionNotes.trim() || `3-way inspection completed for ${ret.id}`;

  // Track running stock snapshot sequentially for multiple movement logs in one inspection
  let runningTotal = workingStocks[stockIdx].totalStock;
  const runningReserved = workingStocks[stockIdx].reservedStock;
  let runningDamaged = workingStocks[stockIdx].damagedStock;

  if (sellableQty > 0) {
    const beforeTotal = runningTotal;
    runningTotal += sellableQty;
    createdMovements.push({
      id: generateId('MOV'),
      type: 'return-sellable',
      warehouseId: warehouse.id,
      productId: ret.productId,
      variantId: ret.variantId,
      sku: ret.sku,
      quantity: sellableQty,
      beforeTotal,
      afterTotal: runningTotal,
      beforeReserved: runningReserved,
      afterReserved: runningReserved,
      beforeDamaged: runningDamaged,
      afterDamaged: runningDamaged,
      referenceId: ret.id,
      notes: `Return inspection sellable restock (${cleanNotes})`,
      performedBy: adminName,
      timestamp: iso,
    });
  }

  if (damagedQty > 0) {
    const beforeTotal = runningTotal;
    const beforeDamaged = runningDamaged;
    runningTotal += damagedQty;
    runningDamaged += damagedQty;
    createdMovements.push({
      id: generateId('MOV'),
      type: 'return-damaged',
      warehouseId: warehouse.id,
      productId: ret.productId,
      variantId: ret.variantId,
      sku: ret.sku,
      quantity: damagedQty,
      beforeTotal,
      afterTotal: runningTotal,
      beforeReserved: runningReserved,
      afterReserved: runningReserved,
      beforeDamaged,
      afterDamaged: runningDamaged,
      referenceId: ret.id,
      notes: `Return inspection damaged stock (${cleanNotes})`,
      performedBy: adminName,
      timestamp: iso,
    });
  }

  let createdRejectedRecord: RejectedStockRecord | undefined;
  if (rejectedQty > 0 && input.rejectedDisposition) {
    // Rejected stock MUST NEVER enter totalStock, reservedStock, damagedStock, or availableStock
    createdMovements.push({
      id: generateId('MOV'),
      type: 'return-rejected',
      warehouseId: warehouse.id,
      productId: ret.productId,
      variantId: ret.variantId,
      sku: ret.sku,
      quantity: rejectedQty,
      beforeTotal: runningTotal,
      afterTotal: runningTotal,
      beforeReserved: runningReserved,
      afterReserved: runningReserved,
      beforeDamaged: runningDamaged,
      afterDamaged: runningDamaged,
      referenceId: ret.id,
      notes: `Rejected return (${input.rejectedDisposition}) excluded from warehouse stock`,
      performedBy: adminName,
      timestamp: iso,
    });

    createdRejectedRecord = {
      id: generateId('REJ'),
      returnId: ret.id,
      orderId: ret.orderId,
      warehouseId: warehouse.id,
      productId: ret.productId,
      variantId: ret.variantId,
      sku: ret.sku,
      quantity: rejectedQty,
      reason: ret.reason,
      disposition: input.rejectedDisposition,
      inspectionNotes: cleanNotes,
      inspectedBy: adminName,
      inspectedAt: iso,
    };
  }

  workingStocks[stockIdx] = {
    ...workingStocks[stockIdx],
    totalStock: runningTotal,
    damagedStock: runningDamaged,
    updatedAt: iso,
  };

  const updatedReturn: ReturnRequest = {
    ...ret,
    returnStatus: 'Completed',
    inspection: {
      status: 'Completed',
      warehouseId: warehouse.id,
      sellableQty,
      damagedQty,
      rejectedQty,
      rejectedDisposition: rejectedQty > 0 ? input.rejectedDisposition : undefined,
      inspectionNotes: cleanNotes,
      inspectedBy: adminName,
      inspectedAt: iso,
      inventoryApplied: true,
    },
  };

  // Sync order to 'Returned' if all dispatched quantities on the order have now completed return
  const order = state.orders.find((o) => o.id === ret.orderId);
  let updatedOrder: Order | undefined;
  if (order && order.orderStatus === 'Delivered') {
    const nextReturns = state.returns.map((r) =>
      r.id === updatedReturn.id ? updatedReturn : r
    );
    const totalDispatched = order.items.reduce((s, it) => s + it.dispatchedQty, 0);
    const totalCompletedReturns = nextReturns
      .filter((r) => r.orderId === order.id && r.returnStatus === 'Completed')
      .reduce((s, r) => s + r.quantity, 0);
    if (totalDispatched > 0 && totalCompletedReturns >= totalDispatched) {
      updatedOrder = {
        ...order,
        orderStatus: 'Returned',
        updatedAt: iso,
      };
    }
  }

  return {
    ok: true,
    updatedReturn,
    updatedOrder,
    nextWarehouseStocks: workingStocks,
    createdMovements,
    createdRejectedRecord,
  };
}
