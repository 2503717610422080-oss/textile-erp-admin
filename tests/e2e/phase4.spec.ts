import { expect, test, type Page } from '@playwright/test';

const RESPONSIVE_VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 375, height: 812 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
] as const;

interface Diag {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
}

function attachDiag(page: Page): Diag {
  const diag: Diag = { consoleErrors: [], pageErrors: [], failedRequests: [] };
  page.on('console', (msg) => {
    if (msg.type() === 'error') diag.consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => diag.pageErrors.push(err.message));
  page.on('requestfailed', (req) =>
    diag.failedRequests.push(`${req.method()} ${req.url()}`)
  );
  page.on('response', (res) => {
    if (res.status() >= 400) diag.failedRequests.push(`${res.status()} ${res.url()}`);
  });
  return diag;
}

function assertCleanDiag(diag: Diag) {
  expect(diag.consoleErrors, `Console errors: ${diag.consoleErrors.join('; ')}`).toEqual([]);
  expect(diag.pageErrors, `Page errors: ${diag.pageErrors.join('; ')}`).toEqual([]);
  expect(diag.failedRequests, `Failed requests: ${diag.failedRequests.join('; ')}`).toEqual([]);
}

async function login(page: Page) {
  await page.goto('/login');
  await page.locator('#erp-login-username').fill('admin');
  await page.locator('#erp-login-password').fill('Textile@Admin2026');
  await page.getByRole('button', { name: 'Sign In to Demo ERP' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function assertNoOverflow(page: Page, label: string) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `Horizontal overflow on ${label}`).toBeLessThanOrEqual(innerWidth);
}

test.describe('Phase 4: Orders, Payments, Invoices, Shipping & Returns', () => {
  test('Orders: creation starts Pending without auto-reserve/payment/invoice, enforces atomic reservation, pre-dispatch cancellation release, CSV export & filtering', async ({
    page,
  }) => {
    const diag = attachDiag(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page);

    await page.goto('/orders');
    await expect(page.getByRole('heading', { name: 'Orders', level: 1 })).toBeVisible();
    await expect(page.locator('table')).toContainText('ORD-2026-1001');

    // Create a 2-line order where line 2 exceeds available stock to verify atomic rejection
    await page.getByRole('button', { name: 'Create Demo Order' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    await dialog.getByRole('button', { name: 'Add Line' }).click();
    await dialog.getByLabel('Item quantity 1').fill('1');
    await dialog.getByLabel('Item quantity 2').fill('999');
    await dialog.getByRole('button', { name: 'Create Pending Order' }).click();

    // Detail modal opens for newly created Pending order with zero reservation
    const detailDialog = page.getByRole('dialog');
    await expect(detailDialog).toContainText('Pending');
    await expect(detailDialog).toContainText('none');
    await expect(detailDialog).toContainText('Payments (0)');
    await expect(detailDialog).toContainText('Generate Invoice');

    // Attempt atomic reservation -> MUST reject whole reservation because line 2 is short
    await detailDialog.getByRole('button', { name: 'Reserve Stock' }).click();
    await expect(page.getByText('Reservation rejected')).toBeVisible();
    await expect(detailDialog).toContainText('none');

    // Close and create a valid 2-unit single-line order, reserve atomically, then cancel & release
    await detailDialog.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Create Demo Order' }).click();
    await page.getByRole('dialog').getByLabel('Item quantity 1').fill('2');
    await page.getByRole('dialog').getByRole('button', { name: 'Create Pending Order' }).click();

    const validDetail = page.getByRole('dialog');
    const createdOrderId = (await validDetail.locator('h2').textContent())
      ?.replace('Order Details — ', '')
      .trim()!;
    expect(createdOrderId).toMatch(/^ORD-/);

    await validDetail.getByRole('button', { name: 'Reserve Stock' }).click();
    await expect(page.getByText('Stock reserved atomically')).toBeVisible();
    await expect(validDetail).toContainText('Confirmed');
    await expect(validDetail).toContainText('reserved');

    // Pre-dispatch cancel with reason releases reserved stock
    await validDetail.getByRole('button', { name: 'Cancel Order' }).click();
    const cancelDialog = page.getByRole('dialog');
    await cancelDialog.getByLabel('Cancellation reason').fill('E2E test cancellation');
    await cancelDialog.getByRole('button', { name: 'Confirm Cancellation' }).click();

    await expect(validDetail).toContainText('Cancelled');
    await expect(validDetail).toContainText('released');
    await expect(validDetail).toContainText('Terminal status (Cancelled)');
    await validDetail.getByRole('button', { name: 'Close', exact: true }).click();

    // Filter + CSV export + persistence check
    await page.getByLabel('Filter by order status').selectOption('Cancelled');
    await expect(page.locator('table')).toContainText(createdOrderId);

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('orders-export-');

    await page.reload();
    await page.getByLabel('Filter by order status').selectOption('Cancelled');
    await expect(page.locator('table')).toContainText(createdOrderId);

    assertCleanDiag(diag);
  });

  test('Payments & Invoices: failed attempts do not count as revenue, partial refund caps work, commercial non-GST invoice PDF downloads and cancels independently', async ({
    page,
  }) => {
    const diag = attachDiag(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page);

    // Read initial Dashboard Settled net value
    await expect(page.getByLabel('Dashboard KPIs')).toContainText('Total Revenue');
    const initialRevSub =
      (await page.getByLabel('Dashboard KPIs').textContent()) ?? '';

    // Create a clean Pending order first
    await page.goto('/orders');
    await page.getByRole('button', { name: 'Create Demo Order' }).click();
    await page.getByRole('dialog').getByLabel('Item quantity 1').fill('2');
    await page.getByRole('dialog').getByRole('button', { name: 'Create Pending Order' }).click();
    const orderId = (await page.getByRole('dialog').locator('h2').textContent())
      ?.replace('Order Details — ', '')
      .trim()!;
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();

    // Record a Failed payment attempt
    await page.goto('/payments');
    await expect(page.getByRole('heading', { name: 'Payments', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Record Demo Payment' }).click();
    const payModal = page.getByRole('dialog');
    await payModal.getByLabel('Payment order').selectOption(orderId);
    await payModal.getByLabel('Payment outcome').selectOption('Failed');
    await payModal.getByLabel('Failure reason').fill('Simulated UPI OTP timeout');
    await payModal.getByRole('button', { name: 'Record Transaction' }).click();

    await expect(page.locator('table')).toContainText(orderId);
    await expect(page.locator('table')).toContainText('Failed');

    // Confirm failed attempt does not increase Paid Settled on Dashboard
    await page.goto('/dashboard');
    const afterFailRevSub =
      (await page.getByLabel('Dashboard KPIs').textContent()) ?? '';
    expect(afterFailRevSub).toContain(
      initialRevSub.match(/Settled net: ₹[\d,]+(?:\.\d+)?/)?.[0] ?? 'Settled net:'
    );

    // Record a Paid payment & process partial refund with over-refund validation
    await page.goto('/payments');
    await page.getByRole('button', { name: 'Record Demo Payment' }).click();
    const paidModal = page.getByRole('dialog');
    await paidModal.getByLabel('Payment order').selectOption(orderId);
    await paidModal.getByLabel('Payment outcome').selectOption('Paid');
    await paidModal.getByRole('button', { name: 'Record Transaction' }).click();

    const row = page.locator('table tbody tr').filter({ hasText: orderId }).filter({ hasText: 'Paid' }).first();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Refund' }).click();

    const refundDialog = page.getByRole('dialog');
    await refundDialog.getByLabel('Refund amount').fill('999999');
    await refundDialog.getByLabel('Refund reason').fill('Excessive test amount');
    await refundDialog.getByRole('button', { name: 'Confirm Demo Refund' }).click();
    await expect(refundDialog).toContainText('exceeds remaining refundable balance');

    await refundDialog.getByLabel('Refund amount').fill('200');
    await refundDialog.getByLabel('Refund reason').fill('Demo goodwill discount');
    await refundDialog.getByRole('button', { name: 'Confirm Demo Refund' }).click();
    await expect(page.locator('table')).toContainText('Partially Refunded');

    // Generate explicit non-GST commercial invoice for the order, download PDF, then cancel independently
    await page.goto('/invoices');
    await expect(page.getByRole('heading', { name: 'Invoices', level: 1 })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/GSTIN|CGST|SGST|IGST/);

    await page.getByRole('button', { name: 'Generate Invoice' }).click();
    const genDialog = page.getByRole('dialog');
    await genDialog.getByLabel('Select order for invoice').selectOption(orderId);
    await genDialog.getByRole('button', { name: 'Issue Commercial Invoice' }).click();

    const previewDialog = page.getByRole('dialog');
    await expect(previewDialog).toContainText('Commercial Invoice (Demo • Non-GST)');
    await expect(previewDialog).toContainText(orderId);

    const pdfPromise = page.waitForEvent('download');
    await previewDialog.getByRole('button', { name: 'Download PDF' }).click();
    const pdfDownload = await pdfPromise;
    expect(pdfDownload.suggestedFilename()).toMatch(/\.pdf$/);
    await previewDialog.getByRole('button', { name: 'Close', exact: true }).click();

    // Cancel invoice while payment stays Partially Refunded
    const invRow = page.locator('table tbody tr').filter({ hasText: orderId }).first();
    await invRow.getByTitle('Cancel commercial invoice').click();
    await page.getByRole('dialog').getByLabel('Invoice cancellation reason').fill('Re-issue billing name');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel Invoice' }).click();
    await expect(invRow).toContainText('Cancelled');
    await expect(invRow).toContainText('Partially Refunded');

    assertCleanDiag(diag);
  });

  test('Shipping & Returns: partial multi-item dispatch updates stock & order sync, return capacity and 3-way inspection update Sellable/Damaged/Rejected correctly', async ({
    page,
  }) => {
    const diag = attachDiag(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page);

    // 1. Create a 3-unit order and reserve stock atomically
    await page.goto('/orders');
    await page.getByRole('button', { name: 'Create Demo Order' }).click();
    await page.getByRole('dialog').getByLabel('Item quantity 1').fill('3');
    await page.getByRole('dialog').getByRole('button', { name: 'Create Pending Order' }).click();

    const ordDialog = page.getByRole('dialog');
    const orderId = (await ordDialog.locator('h2').textContent())
      ?.replace('Order Details — ', '')
      .trim()!;
    await ordDialog.getByRole('button', { name: 'Reserve Stock' }).click();
    await expect(ordDialog).toContainText('reserved');
    await ordDialog.getByRole('button', { name: 'Close', exact: true }).click();

    // 2. Partial dispatch: ship 2 of 3 units first -> partially_fulfilled
    await page.goto('/shipping');
    await expect(page.getByRole('heading', { name: 'Shipping & Delivery', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Create Dispatch Shipment' }).click();
    const dispModal = page.getByRole('dialog');
    await dispModal.getByLabel('Dispatch order').selectOption(orderId);
    const firstDispatchInput = dispModal.locator('table input[type="number"]').first();
    await firstDispatchInput.fill('2');
    await dispModal.getByRole('button', { name: 'Dispatch Selected Quantities' }).click();

    const shp1Modal = page.getByRole('dialog');
    await expect(shp1Modal).toContainText(orderId);
    await shp1Modal.getByRole('button', { name: 'Apply Tracking Update' }).click();
    await expect(shp1Modal).toContainText('Shipped');
    // Deliver batch 1
    await shp1Modal.getByLabel('Next shipment status').selectOption('Delivered');
    await shp1Modal.getByRole('button', { name: 'Apply Tracking Update' }).click();
    await expect(shp1Modal).toContainText('Delivered');
    await shp1Modal.getByRole('button', { name: 'Close', exact: true }).click();

    // Dispatch remaining 1 unit -> fulfilled
    await page.getByRole('button', { name: 'Create Dispatch Shipment' }).click();
    const disp2Modal = page.getByRole('dialog');
    await disp2Modal.getByLabel('Dispatch order').selectOption(orderId);
    await expect(disp2Modal.locator('table input[type="number"]').first()).toHaveValue('1');
    await disp2Modal.getByRole('button', { name: 'Dispatch Selected Quantities' }).click();

    const shp2Modal = page.getByRole('dialog');
    await shp2Modal.getByLabel('Next shipment status').selectOption('Delivered');
    await shp2Modal.getByRole('button', { name: 'Apply Tracking Update' }).click();
    await expect(shp2Modal).toContainText('Delivered');
    await shp2Modal.getByRole('button', { name: 'Close', exact: true }).click();

    // Verify Order synced to Delivered + fulfilled
    await page.goto('/orders');
    const ordRow = page.locator('table tbody tr').filter({ hasText: orderId }).first();
    await expect(ordRow).toContainText('Delivered');
    await expect(ordRow).toContainText('fulfilled');

    // Capture inventory counts before 3-way inspection for SKU KL-BKP-IND-S at BLR-01
    await page.goto('/inventory');
    const stockRow = page
      .locator('table tbody tr')
      .filter({ hasText: 'KL-BKP-IND-S' })
      .filter({ hasText: 'BLR-01' })
      .first();
    const beforeTotal = Number(
      (await stockRow.locator('td').nth(2).textContent())?.replace(/\D/g, '') ?? 0
    );
    const beforeDamaged = Number(
      (await stockRow.locator('td').nth(4).textContent())?.replace(/\D/g, '') ?? 0
    );
    const beforeAvail = Number(
      (await stockRow.locator('td').nth(5).textContent())?.replace(/\D/g, '') ?? 0
    );

    // 3. Create 3-unit Return Request -> test over-capacity block -> Approve -> Receive -> 3-way Inspect (1 Sellable + 1 Damaged + 1 Rejected)
    await page.goto('/returns');
    await expect(page.getByRole('heading', { name: 'Returns & Exchanges', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Create Return / Exchange' }).click();
    const retModal = page.getByRole('dialog');
    await retModal.getByLabel('Return order', { exact: true }).selectOption(orderId);
    await retModal.getByLabel('Return quantity').fill('4');
    await retModal.getByLabel('Return reason').fill('E2E capacity & 3-way inspection');
    await retModal.getByRole('button', { name: 'Submit Request' }).click();
    await expect(retModal).toContainText('exceeds remaining returnable capacity (3)');

    await retModal.getByLabel('Return quantity').fill('3');
    await retModal.getByRole('button', { name: 'Submit Request' }).click();

    const retDetail = page.getByRole('dialog');
    const returnId = (await retDetail.locator('h2').textContent())
      ?.replace('Return Details — ', '')
      .trim()!;
    await retDetail.getByRole('button', { name: 'Mark Approved' }).click();
    await retDetail.getByRole('button', { name: 'Mark Received' }).click();
    await retDetail.getByRole('button', { name: 'Open 3-Way Inspection' }).click();

    const inspectModal = page.getByRole('dialog');
    await inspectModal.getByLabel('Sellable quantity').fill('1');
    await inspectModal.getByLabel('Damaged quantity').fill('1');
    await inspectModal.getByLabel('Rejected quantity').fill('1');
    await inspectModal.getByLabel('Rejected stock disposition').selectOption('Quarantined');
    await inspectModal.getByLabel('Inspection notes').fill('1 clean, 1 seam defect, 1 washed');
    await inspectModal.getByRole('button', { name: 'Complete Inspection & Apply Stock' }).click();

    await expect(page.locator('table').first()).toContainText(returnId);
    await expect(page.locator('table').first()).toContainText('1S / 1D / 1R');
    await expect(page.getByText('Rejected Return Stock Ledger')).toBeVisible();

    // Verify Inventory delta: Sellable (+1 total, +1 avail), Damaged (+1 total, +1 damaged), Rejected (0 stock added!)
    await page.goto('/inventory');
    const afterRow = page
      .locator('table tbody tr')
      .filter({ hasText: 'KL-BKP-IND-S' })
      .filter({ hasText: 'BLR-01' })
      .first();
    const afterTotal = Number(
      (await afterRow.locator('td').nth(2).textContent())?.replace(/\D/g, '') ?? 0
    );
    const afterDamaged = Number(
      (await afterRow.locator('td').nth(4).textContent())?.replace(/\D/g, '') ?? 0
    );
    const afterAvail = Number(
      (await afterRow.locator('td').nth(5).textContent())?.replace(/\D/g, '') ?? 0
    );
    expect(afterTotal).toBe(beforeTotal + 2);
    expect(afterDamaged).toBe(beforeDamaged + 1);
    expect(afterAvail).toBe(beforeAvail + 1);

    assertCleanDiag(diag);
  });

  test('Responsive viewports: Phase 4 modules render cleanly without horizontal overflow across 7 viewports', async ({
    page,
  }) => {
    const diag = attachDiag(page);
    await login(page);

    const routes = ['/orders', '/payments', '/invoices', '/shipping', '/returns'] as const;
    for (const vp of RESPONSIVE_VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of routes) {
        await page.goto(route);
        await expect(page.locator('h1')).toBeVisible();
        await assertNoOverflow(page, `${route} @ ${vp.width}x${vp.height}`);
      }
    }

    assertCleanDiag(diag);
  });
});
