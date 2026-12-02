import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import type { Invoice, OrderPaymentStatus } from '@/types';
import { formatDate } from './formatters';

function formatPdfCurrency(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `INR ${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function downloadCommercialInvoicePdf(
  invoice: Invoice,
  paymentStatus?: OrderPaymentStatus
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Brand header band
  doc.setFillColor(67, 85, 219);
  doc.rect(0, 0, 210, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text('COMMERCIAL INVOICE', 14, 12);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('Non-GST Demo Commercial Document | Textile ERP Admin Panel', 14, 19);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(invoice.invoiceNumber, 196, 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(`Status: ${invoice.status}`, 196, 19, { align: 'right' });

  // Seller & Buyer info
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('ISSUED BY (SELLER)', 14, 36);
  doc.text('BILLED / SHIPPED TO (BUYER)', 110, 36);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  const sellerLines = doc.splitTextToSize(
    `${invoice.sellerInfo.companyName}\n${invoice.sellerInfo.address}\nPhone: ${invoice.sellerInfo.phone}\nEmail: ${invoice.sellerInfo.email}`,
    86
  );
  doc.text(sellerLines, 14, 42);

  const buyerLines = doc.splitTextToSize(
    `${invoice.buyerInfo.name}\n${invoice.buyerInfo.address}\nPhone: ${invoice.buyerInfo.phone}\nEmail: ${invoice.buyerInfo.email}`,
    86
  );
  doc.text(buyerLines, 110, 42);

  // Invoice metadata row
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 68, 182, 16, 2, 2, 'F');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Invoice Date', 18, 74);
  doc.text('Order Reference', 68, 74);
  doc.text('Currency', 120, 74);
  doc.text('Payment Status (Derived)', 152, 74);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(formatDate(invoice.invoiceDate), 18, 80);
  doc.text(invoice.orderId, 68, 80);
  doc.text('INR (Rs.)', 120, 80);
  doc.text(paymentStatus ?? 'Pending', 152, 80);

  // Items table
  autoTable(doc, {
    startY: 90,
    head: [['#', 'Item / Variant', 'SKU', 'Qty', 'Unit Price', 'Discount', 'Line Total']],
    body: invoice.items.map((item, idx) => [
      String(idx + 1),
      item.productName,
      item.sku,
      String(item.quantity),
      formatPdfCurrency(item.unitPrice),
      formatPdfCurrency(item.discountAmount),
      formatPdfCurrency(item.lineTotal),
    ]),
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [67, 85, 219],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 10 },
      3: { halign: 'right', cellWidth: 14 },
      4: { halign: 'right', cellWidth: 28 },
      5: { halign: 'right', cellWidth: 26 },
      6: { halign: 'right', cellWidth: 30 },
    },
  });

  const finalY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;

  const summaryY = Math.min(245, finalY + 10);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal:', 140, summaryY);
  doc.text(formatPdfCurrency(invoice.subtotal), 196, summaryY, { align: 'right' });

  doc.text('Discount Total:', 140, summaryY + 6);
  doc.text(`- ${formatPdfCurrency(invoice.discountTotal)}`, 196, summaryY + 6, {
    align: 'right',
  });

  doc.text('Shipping Fee:', 140, summaryY + 12);
  doc.text(formatPdfCurrency(invoice.shippingFee), 196, summaryY + 12, {
    align: 'right',
  });

  doc.setDrawColor(203, 213, 225);
  doc.line(140, summaryY + 15, 196, summaryY + 15);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Total Payable:', 140, summaryY + 22);
  doc.text(formatPdfCurrency(invoice.totalAmount), 196, summaryY + 22, {
    align: 'right',
  });

  // Footer note
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  const noteText =
    invoice.notes ??
    'Simulated Commercial Invoice generated for demo display. No tax/statutory filing implied.';
  doc.text(doc.splitTextToSize(`Notes: ${noteText}`, 182), 14, summaryY + 34);

  doc.save(`${invoice.invoiceNumber}.pdf`);
}
