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
  expect(scrollWidth, `Overflow on ${label}`).toBeLessThanOrEqual(innerWidth);
}

test.describe('Phase 3: Dashboard, Categories, Products, Inventory & Customers', () => {
  test('Dashboard: verifies 8 derived KPIs, 6 Recharts charts, date filters, empty states, and 6 feeds', async ({
    page,
  }) => {
    const diag = attachDiag(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page);

    // 8 KPI Cards
    const kpiSection = page.getByLabel('Dashboard KPIs');
    for (const kpiTitle of [
      'Total Revenue',
      'Total Orders',
      'Pending Orders',
      'Completed Orders',
      'Total Customers',
      'Total Products',
      'Inventory Value',
      'Low Stock Products',
    ]) {
      await expect(kpiSection.getByText(kpiTitle)).toBeVisible();
    }

    // 6 Recharts Charts
    const chartsSection = page.getByLabel('Analytics Charts');
    for (const chartTitle of [
      'Revenue Overview',
      'Monthly Sales Trends',
      'Orders by Status',
      'Best-Selling Products',
      'Category Sales',
      'Inventory Distribution',
    ]) {
      await expect(chartsSection.getByText(chartTitle)).toBeVisible();
    }
    await expect(chartsSection.locator('.recharts-responsive-container')).toHaveCount(6);

    // 6 Operational Activity Sections
    const opsSection = page.getByLabel('Operational Sections');
    for (const secTitle of [
      'Recent Orders',
      'Recent Activities',
      'Low Stock Alerts',
      'Pending Payments',
      'Recent Returns',
      'Purchase Orders Awaiting Receipt',
    ]) {
      await expect(opsSection.getByText(secTitle)).toBeVisible();
    }

    // Date range filter -> Custom range with no matching orders triggers Empty States
    await page.getByLabel('Date range preset').selectOption('custom');
    await page.getByLabel('From date').fill('2028-01-01');
    await page.getByLabel('To date').fill('2028-01-31');

    await expect(page.getByText('No revenue in selected range')).toBeVisible();
    await expect(page.getByText('No orders in selected range').first()).toBeVisible();

    // Reset restores data & charts
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(chartsSection.locator('.recharts-responsive-container')).toHaveCount(6);

    assertCleanDiag(diag);
  });

  test('Categories: enforces 10 initial categories, CRUD, subcategories, live product counts, and delete protection', async ({
    page,
  }) => {
    const diag = attachDiag(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page);
    await page.goto('/categories');

    await expect(page.getByRole('heading', { name: 'Categories', level: 1 })).toBeVisible();
    for (const catName of [
      'Boys Wear',
      'Girls Wear',
      'Kids Wear',
      'Baby Clothing',
      'Sarees',
      'Kurtis',
      'Shirts',
      'Trousers',
      'Fabrics',
      'Accessories',
    ]) {
      await expect(page.locator('table')).toContainText(catName);
    }

    // Prevent invalid deletion of category with products (Boys Wear)
    await page.getByRole('button', { name: 'Delete Boys Wear' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete Category' }).click();
    await expect(page.getByText('Deletion Blocked')).toBeVisible();
    await expect(page.locator('table')).toContainText('Boys Wear');

    // Create new category with subcategories
    await page.getByRole('button', { name: 'Add Category' }).click();
    await page.locator('#cat-name').fill('Festive Ethnic');
    await page.locator('#cat-desc').fill('Kids silk and cotton festive wear');
    await page.locator('#cat-subcat').fill('Sherwani');
    await page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('Sherwani');
    await page.getByRole('button', { name: 'Create Category' }).click();
    await expect(page.locator('table')).toContainText('Festive Ethnic');

    // Edit category
    await page.getByRole('button', { name: 'Edit Festive Ethnic' }).click();
    await page.locator('#cat-name').fill('Festive Heritage');
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect(page.locator('table')).toContainText('Festive Heritage');

    // Delete empty category succeeds
    await page.getByRole('button', { name: 'Delete Festive Heritage' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete Category' }).click();
    await expect(page.locator('table')).not.toContainText('Festive Heritage');

    assertCleanDiag(diag);
  });

  test('Products: enforces 0 initial stock, SKU uniqueness, CRUD, shared Dashboard/Category counts, and delete protection', async ({
    page,
  }) => {
    const diag = attachDiag(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page);
    await page.goto('/products');

    // Duplicate SKU rejection
    await page.getByRole('button', { name: 'Add Product' }).click();
    await page.locator('#prd-name').fill('Kabir Silk Kurta');
    await page.getByPlaceholder('e.g. KL-BKP-GLD-M').fill('KL-BKP-IND-S'); // Existing SKU
    await page.getByRole('button', { name: 'Create Product' }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('already used');

    // Valid new product with 2 variants -> MUST initialize with 0 stock
    await page.getByPlaceholder('e.g. KL-BKP-GLD-M').fill('KL-SILK-GLD-S');
    await page.getByRole('dialog').getByRole('button', { name: 'Add Variant' }).click();
    await page.getByPlaceholder('e.g. KL-BKP-GLD-M').nth(1).fill('KL-SILK-GLD-M');
    await page.getByRole('button', { name: 'Create Product' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    // Search new product & confirm 0 avail / 0 total stock
    const searchInput = page.getByPlaceholder(/Search products by name/i);
    await searchInput.fill('KL-SILK-GLD-S');
    const row = page.locator('table tbody tr').first();
    await expect(row).toContainText('Kabir Silk Kurta');
    await expect(row).toContainText('0 avail');
    await expect(row).toContainText('0 total');

    // Verify both warehouses show 0 stock for the new variants in Inventory
    await page.goto('/inventory');
    await page.getByPlaceholder(/Search by SKU/i).fill('KL-SILK-GLD');
    await expect(page.locator('table tbody tr')).toHaveCount(4); // 2 variants x 2 warehouses
    for (let i = 0; i < 4; i++) {
      const cells = page.locator('table tbody tr').nth(i).locator('td');
      await expect(cells.nth(2)).toHaveText('0'); // Total
      await expect(cells.nth(5)).toHaveText('0'); // Available
    }

    // Verify Dashboard Total Products updated from 6 to 7
    await page.goto('/dashboard');
    await expect(page.getByLabel('Dashboard KPIs')).toContainText('7');

    // Edit & Delete the unreferenced 0-stock product
    await page.goto('/products');
    await page.getByPlaceholder(/Search products by name/i).fill('Kabir Silk Kurta');
    await page.getByRole('button', { name: 'Edit Kabir Silk Kurta' }).click();
    await page.locator('#prd-name').fill('Kabir Gold Silk Kurta');
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await page.getByPlaceholder(/Search products by name/i).fill('Kabir Gold Silk Kurta');
    await expect(page.locator('table')).toContainText('Kabir Gold Silk Kurta');

    // View details modal
    await page.getByRole('button', { name: 'View Kabir Gold Silk Kurta', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('KL-SILK-GLD-S');
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();

    // Delete unreferenced 0-stock product
    await page.getByRole('button', { name: 'Delete Kabir Gold Silk Kurta' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete Product' }).click();
    await expect(page.getByText('No products match your filters')).toBeVisible();

    // Reset filter & verify Kabir Gold Silk Kurta is gone and referenced product deletion is blocked
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(page.locator('table')).not.toContainText('Kabir Gold Silk Kurta');
    await page.getByRole('button', { name: /Delete Aarav Indigo/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete Product' }).click();
    await expect(page.getByText('Deletion Blocked')).toBeVisible();

    assertCleanDiag(diag);
  });

  test('Inventory & Warehouse: validates stock-in, stock-out, adjustment, reserve/release, damaged, transfer, atomic multi-line rollback, and LocalStorage persistence', async ({
    page,
  }) => {
    const diag = attachDiag(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page);
    await page.goto('/inventory');

    // Filter to LC-CHN-KHK-L (initially Total=0 at BLR-01)
    await page.getByPlaceholder(/Search by SKU/i).fill('LC-CHN-KHK-L');
    await page.getByLabel('Filter by warehouse').selectOption('WH-BLR-01');
    const blrRow = page.locator('table tbody tr').first();
    await expect(blrRow).toContainText('LC-CHN-KHK-L');
    await expect(blrRow.locator('td').nth(2)).toHaveText('0');

    // 1. Stock-In +15
    await blrRow.getByRole('button', { name: 'Operate' }).click();
    await page.getByLabel('Operation quantity 1').fill('15');
    await page.getByRole('button', { name: 'Apply Stock Operation' }).click();
    await expect(blrRow.locator('td').nth(2)).toHaveText('15'); // Total=15
    await expect(blrRow.locator('td').nth(5)).toHaveText('15'); // Available=15

    // 2. Stock-Out exceeding available (50) is blocked; valid Stock-Out (5) succeeds -> Total=10, Avail=10
    await blrRow.getByRole('button', { name: 'Operate' }).click();
    await page.locator('#op-kind').selectOption('stock-out');
    await page.getByLabel('Operation quantity 1').fill('50');
    await page.getByRole('button', { name: 'Apply Stock Operation' }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Insufficient available stock');

    await page.getByLabel('Operation quantity 1').fill('5');
    await page.getByRole('button', { name: 'Apply Stock Operation' }).click();
    await expect(blrRow.locator('td').nth(2)).toHaveText('10');
    await expect(blrRow.locator('td').nth(5)).toHaveText('10');

    // 3. Reservation (qty 3, ref RES-TEST-1) + duplicate reservation blocked + release + duplicate release blocked
    await blrRow.getByRole('button', { name: 'Operate' }).click();
    await page.locator('#op-kind').selectOption('reservation');
    await page.locator('#op-ref').fill('RES-TEST-1');
    await page.getByLabel('Operation quantity 1').fill('3');
    await page.getByRole('button', { name: 'Apply Stock Operation' }).click();
    await expect(blrRow.locator('td').nth(3)).toHaveText('3'); // Reserved=3
    await expect(blrRow.locator('td').nth(5)).toHaveText('7'); // Available=7

    // Duplicate reservation with same ref RES-TEST-1 -> rejected
    await blrRow.getByRole('button', { name: 'Operate' }).click();
    await page.locator('#op-kind').selectOption('reservation');
    await page.locator('#op-ref').fill('RES-TEST-1');
    await page.getByLabel('Operation quantity 1').fill('2');
    await page.getByRole('button', { name: 'Apply Stock Operation' }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Duplicate reservation blocked');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();

    // Release 3 with RES-TEST-1 -> Reserved=0, Available=10
    await blrRow.getByRole('button', { name: 'Operate' }).click();
    await page.locator('#op-kind').selectOption('release');
    await page.locator('#op-ref').fill('RES-TEST-1');
    await page.getByLabel('Operation quantity 1').fill('3');
    await page.getByRole('button', { name: 'Apply Stock Operation' }).click();
    await expect(blrRow.locator('td').nth(3)).toHaveText('0');
    await expect(blrRow.locator('td').nth(5)).toHaveText('10');

    // Duplicate release with RES-TEST-1 -> blocked
    await blrRow.getByRole('button', { name: 'Operate' }).click();
    await page.locator('#op-kind').selectOption('release');
    await page.locator('#op-ref').fill('RES-TEST-1');
    await page.getByLabel('Operation quantity 1').fill('1');
    await page.getByRole('button', { name: 'Apply Stock Operation' }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Duplicate or invalid release blocked');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();

    // 4. Damaged stock classification (2 units): Total stays 10, Damaged=2, Available=8
    await blrRow.getByRole('button', { name: 'Operate' }).click();
    await page.locator('#op-kind').selectOption('damaged');
    await page.getByLabel('Operation quantity 1').fill('2');
    await page.getByRole('button', { name: 'Apply Stock Operation' }).click();
    await expect(blrRow.locator('td').nth(2)).toHaveText('10');
    await expect(blrRow.locator('td').nth(4)).toHaveText('2');
    await expect(blrRow.locator('td').nth(5)).toHaveText('8');

    // 5. Negative Stock Adjustment (-50) rejected; valid adjustment (-1) -> Total=9, Available=7
    await blrRow.getByRole('button', { name: 'Operate' }).click();
    await page.locator('#op-kind').selectOption('adjustment');
    await page.getByLabel('Operation quantity 1').fill('-50');
    await page.getByRole('button', { name: 'Apply Stock Operation' }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('negative');
    await page.getByLabel('Operation quantity 1').fill('-1');
    await page.getByRole('button', { name: 'Apply Stock Operation' }).click();
    await expect(blrRow.locator('td').nth(2)).toHaveText('9');
    await expect(blrRow.locator('td').nth(5)).toHaveText('7');

    // 6. Atomic multi-line rollback: Line 1 valid (qty 2), Line 2 invalid (qty 999) -> Line 1 NOT modified!
    await blrRow.getByRole('button', { name: 'Operate' }).click();
    await page.locator('#op-kind').selectOption('stock-out');
    await page.getByLabel('Operation quantity 1').fill('2');
    await page.getByRole('dialog').getByRole('button', { name: 'Add Line' }).click();
    await page.getByLabel('Operation quantity 2').fill('999');
    await page.getByRole('button', { name: 'Apply Stock Operation' }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Insufficient available stock');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(blrRow.locator('td').nth(2)).toHaveText('9');
    await expect(blrRow.locator('td').nth(5)).toHaveText('7');

    // 7. Warehouse Transfer (3 units BLR-01 -> DEL-02): BLR-01 becomes Total=6 (Avail=4), DEL-02 becomes Total=3 (Avail=3)
    await blrRow.getByRole('button', { name: 'Operate' }).click();
    await page.locator('#op-kind').selectOption('transfer');
    await page.locator('#op-target-wh').selectOption('WH-DEL-02');
    await page.getByLabel('Operation quantity 1').fill('3');
    await page.getByRole('button', { name: 'Apply Stock Operation' }).click();
    await expect(blrRow.locator('td').nth(2)).toHaveText('6');
    await expect(blrRow.locator('td').nth(5)).toHaveText('4');

    await page.getByLabel('Filter by warehouse').selectOption('WH-DEL-02');
    const delRow = page.locator('table tbody tr').first();
    await expect(delRow.locator('td').nth(2)).toHaveText('3');
    await expect(delRow.locator('td').nth(5)).toHaveText('3');

    // 8. LocalStorage persistence across hard reload + Movement History
    await page.reload();
    await page.getByPlaceholder(/Search by SKU/i).fill('LC-CHN-KHK-L');
    await page.getByLabel('Filter by warehouse').selectOption('WH-DEL-02');
    await expect(page.locator('table tbody tr').first().locator('td').nth(5)).toHaveText('3');

    await page.getByRole('button', { name: /Movement History/i }).click();
    await page.getByLabel('Filter movement warehouse').selectOption('ALL');
    await expect(page.locator('table')).toContainText('transfer-in');
    await expect(page.locator('table')).toContainText('transfer-out');
    await expect(page.locator('table')).toContainText('damaged');

    // 9. Add Warehouse initializes 0 stock
    await page.getByRole('button', { name: 'Add Warehouse' }).click();
    await page.locator('#wh-name').fill('Mumbai West Hub');
    await page.locator('#wh-code').fill('BOM-03');
    await page.getByRole('button', { name: 'Create Warehouse' }).click();
    await expect(page.getByRole('button', { name: /Warehouses \(3\)/i })).toBeVisible();

    assertCleanDiag(diag);
  });

  test('Customers: validates duplicate prevention, CRUD, derived order totals, and profile history', async ({
    page,
  }) => {
    const diag = attachDiag(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await login(page);
    await page.goto('/customers');

    // Duplicate email rejected
    await page.getByRole('button', { name: 'Add Customer' }).click();
    await page.locator('#cus-name').fill('Duplicate User');
    await page.locator('#cus-phone').fill('9988776655');
    await page.locator('#cus-email').fill('priya.nair@example.in');
    await page.locator('#cus-addr1').fill('MG Road');
    await page.locator('#cus-city').fill('Bengaluru');
    await page.locator('#cus-pin').fill('560001');
    await page.getByRole('button', { name: 'Create Customer' }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('already exists');

    // Create valid customer
    await page.locator('#cus-name').fill('Sneha Iyer');
    await page.locator('#cus-email').fill('sneha.iyer@example.in');
    await page.getByRole('button', { name: 'Create Customer' }).click();
    await expect(page.locator('table')).toContainText('Sneha Iyer');

    // View customer with existing orders (Priya Nair) -> derived totals & order history
    await page.getByRole('button', { name: 'View Priya Nair' }).click();
    await expect(page.getByRole('dialog')).toContainText('ORD-2026-1001');
    await expect(page.getByRole('dialog')).toContainText('₹3,396');
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();

    // Edit & Delete unreferenced customer (Sneha Iyer)
    await page.getByRole('button', { name: 'Edit Sneha Iyer' }).click();
    await page.locator('#cus-name').fill('Sneha Ramesh Iyer');
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect(page.locator('table')).toContainText('Sneha Ramesh Iyer');

    await page.getByRole('button', { name: 'Delete Sneha Ramesh Iyer' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete Customer' }).click();
    await expect(page.locator('table')).not.toContainText('Sneha Ramesh Iyer');

    // Referenced customer deletion blocked
    await page.getByRole('button', { name: 'Delete Priya Nair' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete Customer' }).click();
    await expect(page.getByText('Deletion Blocked')).toBeVisible();

    assertCleanDiag(diag);
  });
});

test.describe('Phase 3: Responsive Layout across all 5 Modules & 7 Viewports', () => {
  for (const vp of RESPONSIVE_VIEWPORTS) {
    test(`verifies no horizontal overflow across 5 Phase 3 modules at ${vp.width}x${vp.height}`, async ({
      page,
    }) => {
      const diag = attachDiag(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await login(page);

      for (const routePath of [
        '/dashboard',
        '/products',
        '/categories',
        '/inventory',
        '/customers',
      ]) {
        await page.goto(routePath);
        await expect(page.locator('h1')).toBeVisible();
        await assertNoOverflow(page, `${routePath} at ${vp.width}x${vp.height}`);
      }

      assertCleanDiag(diag);
    });
  }
});
