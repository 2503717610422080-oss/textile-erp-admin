import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-results', 'screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const EXPECTED_18_SIDEBAR_ITEMS = [
  { label: 'Dashboard', path: '/dashboard' },
  { label: 'Products', path: '/products' },
  { label: 'Categories', path: '/categories' },
  { label: 'Orders', path: '/orders' },
  { label: 'Inventory & Warehouse', path: '/inventory' },
  { label: 'Customers', path: '/customers' },
  { label: 'Payments', path: '/payments' },
  { label: 'Invoices', path: '/invoices' },
  { label: 'Shipping & Delivery', path: '/shipping' },
  { label: 'Returns & Exchanges', path: '/returns' },
  { label: 'Offers & Discounts', path: '/offers' },
  { label: 'Suppliers', path: '/suppliers' },
  { label: 'Purchase Management', path: '/purchases' },
  { label: 'Reports & Analytics', path: '/reports' },
  { label: 'Staff Management', path: '/staff' },
  { label: 'Audit Logs', path: '/audit-logs' },
  { label: 'Notifications', path: '/notifications' },
  { label: 'Settings', path: '/settings' },
] as const;

const RESPONSIVE_VIEWPORTS = [
  { width: 320, height: 640, name: 'mobile-320' },
  { width: 375, height: 812, name: 'mobile-375' },
  { width: 430, height: 932, name: 'mobile-430' },
  { width: 768, height: 1024, name: 'tablet-768' },
  { width: 1024, height: 768, name: 'laptop-1024' },
  { width: 1366, height: 768, name: 'desktop-1366' },
  { width: 1920, height: 1080, name: 'desktop-1920' },
] as const;

interface PageDiagnostics {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
}

function attachDiagnostics(page: Page): PageDiagnostics {
  const diag: PageDiagnostics = {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
  };

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      diag.consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    diag.pageErrors.push(err.message);
  });
  page.on('requestfailed', (req) => {
    diag.failedRequests.push(`${req.method()} ${req.url()} (${req.failure()?.errorText ?? 'failed'})`);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      diag.failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  return diag;
}

function assertCleanDiagnostics(diag: PageDiagnostics) {
  expect(diag.consoleErrors, `Browser console errors: ${diag.consoleErrors.join('; ')}`).toEqual([]);
  expect(diag.pageErrors, `Uncaught page errors: ${diag.pageErrors.join('; ')}`).toEqual([]);
  expect(diag.failedRequests, `Failed requests: ${diag.failedRequests.join('; ')}`).toEqual([]);
}

async function loginAsDemoAdmin(page: Page, rememberUsername = true) {
  await page.goto('/login');
  await page.locator('#erp-login-username').fill('admin');
  await page.locator('#erp-login-password').fill('Textile@Admin2026');
  const checkbox = page.getByLabel('Remember username');
  if (rememberUsername) {
    await checkbox.check();
  } else {
    await checkbox.uncheck();
  }
  await page.getByRole('button', { name: 'Sign In to Demo ERP' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
}

async function assertNoDocumentOverflow(page: Page, contextLabel: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow on ${contextLabel}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

async function assertImagesLoaded(page: Page) {
  const broken = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img'));
    return imgs
      .filter((img) => !img.complete || img.naturalWidth === 0)
      .map((img) => img.getAttribute('src') ?? 'unknown');
  });
  expect(broken, `Broken images detected: ${broken.join(', ')}`).toEqual([]);
}

test.describe('Phase 2: Login, Auth Guard, and Phase 1 Preservation', () => {
  test('redirects unauthenticated users from protected routes to /login', async ({ page }) => {
    const diag = attachDiagnostics(page);

    for (const pathTarget of ['/dashboard', '/products', '/inventory', '/settings']) {
      await page.goto(pathTarget);
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('heading', { name: 'Admin Sign In' })).toBeVisible();
    }

    assertCleanDiagnostics(diag);
  });

  test('validates login form controls, show/hide password, remember username, forgot modal, invalid login, and logout', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/login');

    await expect(page.getByText('TEXTILE ERP', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Demo Only', { exact: true })).toBeVisible();

    const usernameInput = page.locator('#erp-login-username');
    const passwordInput = page.locator('#erp-login-password');

    // Username & Password input + Show/hide password toggle
    await usernameInput.fill('admin');
    await passwordInput.fill('wrong-pass');
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'password');

    // Forgot password demo modal
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('Demo Password Recovery')).toBeVisible();
    await page.getByRole('button', { name: 'Got it' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    // Invalid credentials show error alert
    await page.getByRole('button', { name: 'Sign In to Demo ERP' }).click();
    await expect(page.getByRole('alert')).toContainText('Invalid demo credentials');
    await expect(page).toHaveURL(/\/login$/);

    // Valid login with Remember Username checked
    await passwordInput.fill('Textile@Admin2026');
    await page.getByLabel('Remember username').check();
    await page.getByRole('button', { name: 'Sign In to Demo ERP' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // Verify password is NEVER stored in LocalStorage
    const storageDump = await page.evaluate(() => JSON.stringify(window.localStorage));
    expect(storageDump).not.toContain('Textile@Admin2026');
    expect(await page.evaluate(() => localStorage.getItem('textile_erp_remembered_user_v1'))).toBe(
      'admin'
    );

    // Logout via profile dropdown
    await page.getByRole('button', { name: /Aarav Menon/i }).click();
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('#erp-login-username')).toHaveValue('admin');

    // Protected route redirects again after logout
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);

    assertCleanDiagnostics(diag);
  });

  test('preserves Phase 1 smoke page and all 4 UI library interactions', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/phase1-smoke');

    await expect(
      page.getByRole('heading', { name: /Foundation, Routing & 4-Library Smoke Verification/i })
    ).toBeVisible();

    // Aceternity Spotlight SVG
    await expect(page.locator('header svg').first()).toBeVisible();

    // React Bits CountUp numbers
    await expect(page.getByText('18', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('₹248,500')).toBeVisible();

    // Skiper UI Toggle
    const toggleBtn = page.getByRole('button', { name: 'Toggle compact preview' });
    await toggleBtn.click();
    await expect(page.getByText('Skiper UI Toggle (Compact)')).toBeVisible();

    // Unlumen UI AnimatedList
    await page.getByRole('button', { name: 'Add Event' }).click();
    await expect(page.getByText('UI library smoke check #3')).toBeVisible();

    assertCleanDiagnostics(diag);
  });
});

test.describe('Phase 2: 18-Module Navigation & 404 Routing', () => {
  test('renders exact 18 sidebar links in order, navigates cleanly, and serves 404 for unknown routes', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await loginAsDemoAdmin(page);

    const nav = page.locator('aside nav[aria-label="ERP Modules"]');
    const links = nav.locator('a');
    await expect(links).toHaveCount(18);

    // Check exact ordering and labels
    for (let i = 0; i < EXPECTED_18_SIDEBAR_ITEMS.length; i++) {
      const expected = EXPECTED_18_SIDEBAR_ITEMS[i];
      await expect(links.nth(i)).toContainText(expected.label);
      await expect(links.nth(i)).toHaveAttribute('href', expected.path);
    }

    // Visit every single one of the 18 routes via sidebar click
    for (let i = 0; i < EXPECTED_18_SIDEBAR_ITEMS.length; i++) {
      const target = EXPECTED_18_SIDEBAR_ITEMS[i];
      await links.nth(i).click();
      await expect(page).toHaveURL(new RegExp(`${target.path}$`));
      await expect(page.getByRole('heading', { name: target.label, level: 1 })).toBeVisible();
      await expect(page.locator('table')).toBeVisible();
      await assertNoDocumentOverflow(page, `route ${target.path} at 1366x768`);
    }

    // NotFoundPage for unknown route
    await page.goto('/non-existent-module-route');
    await expect(page.getByRole('heading', { name: 'Page Not Found' })).toBeVisible();
    await page.getByRole('button', { name: 'Go to Dashboard' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    assertCleanDiagnostics(diag);
  });
});

test.describe('Phase 2: Responsive Layout & Screenshots across 7 Viewports', () => {
  for (const vp of RESPONSIVE_VIEWPORTS) {
    test(`checks login, dashboard, sidebar/drawer, overflow, and clipping at ${vp.width}x${vp.height}`, async ({
      page,
    }) => {
      const diag = attachDiagnostics(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Login Page responsiveness
      await page.goto('/login');
      const signInBtn = page.getByRole('button', { name: 'Sign In to Demo ERP' });
      await expect(signInBtn).toBeVisible();
      await assertNoDocumentOverflow(page, `login ${vp.name}`);

      const btnBox = await signInBtn.boundingBox();
      expect(btnBox).not.toBeNull();
      expect(btnBox!.x + btnBox!.width).toBeLessThanOrEqual(vp.width);

      if (vp.width === 1366 && vp.height === 768) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'desktop-login.png'),
          fullPage: true,
        });
      }
      if (vp.width === 375 && vp.height === 812) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'mobile-login.png'),
          fullPage: true,
        });
      }

      // 2. Sign in and check Dashboard layout
      await loginAsDemoAdmin(page);
      await assertNoDocumentOverflow(page, `dashboard ${vp.name}`);
      await assertImagesLoaded(page);

      // Verify Topbar does not overflow viewport
      const headerBox = await page.locator('header').boundingBox();
      expect(headerBox).not.toBeNull();
      expect(headerBox!.width).toBeLessThanOrEqual(vp.width);

      // Verify StatCards and DataTable exist cleanly
      await expect(page.getByText('Total Products')).toBeVisible();
      await expect(page.getByText('Total Revenue')).toBeVisible();
      await expect(page.locator('table')).toBeVisible();

      if (vp.width === 1366 && vp.height === 768) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'desktop-dashboard.png'),
          fullPage: true,
        });
      }
      if (vp.width === 768 && vp.height === 1024) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'tablet-dashboard.png'),
          fullPage: true,
        });
      }
      if (vp.width === 375 && vp.height === 812) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'mobile-dashboard.png'),
          fullPage: true,
        });
      }

      // 3. Mobile/Tablet Sidebar Drawer vs Desktop Collapse
      if (vp.width < 1024) {
        const openBtn = page.getByRole('button', { name: 'Open navigation menu' });
        await expect(openBtn).toBeVisible();
        await openBtn.click();

        const mobileDrawerLinks = page.locator('div.fixed aside nav[aria-label="ERP Modules"] a');
        await expect(mobileDrawerLinks).toHaveCount(18);
        await expect(mobileDrawerLinks.first()).toBeVisible();

        if (vp.width === 375 && vp.height === 812) {
          await page.screenshot({
            path: path.join(SCREENSHOT_DIR, 'mobile-sidebar.png'),
          });
        }

        // Navigate via mobile drawer to Orders and verify drawer closes
        await mobileDrawerLinks.nth(3).click();
        await expect(page).toHaveURL(/\/orders$/);
        await expect(page.getByRole('heading', { name: 'Orders', level: 1 })).toBeVisible();
        await assertNoDocumentOverflow(page, `orders ${vp.name}`);

        // Re-open and test explicit Close button
        await openBtn.click();
        await page.getByRole('button', { name: 'Close navigation menu' }).click();
        await expect(page.locator('button[aria-label="Close navigation menu"]')).toBeHidden();
      } else {
        const collapseBtn = page.getByRole('button', { name: 'Collapse sidebar' });
        await expect(collapseBtn).toBeVisible();
        await collapseBtn.click();
        await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
        await page.getByRole('button', { name: 'Expand sidebar' }).click();
      }

      assertCleanDiagnostics(diag);
    });
  }
});

test.describe('Phase 2: Application Stability, LocalStorage & Demo Reset', () => {
  test('persists state in textile_erp_admin_v1 across refresh, supports search/notifications/reset, and re-authenticates', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await loginAsDemoAdmin(page);

    // Check LocalStorage schema & initial key
    const initialStorage = await page.evaluate(() => {
      const raw = localStorage.getItem('textile_erp_admin_v1');
      return raw ? JSON.parse(raw) : null;
    });
    expect(initialStorage).not.toBeNull();
    expect(initialStorage.schemaVersion).toBe(1);
    expect(initialStorage.categories).toHaveLength(10);

    // Global Topbar Search -> navigate to Products
    const globalSearch = page.getByLabel('Global ERP search');
    await globalSearch.fill('Aarav Indigo');
    await page.getByRole('button', { name: /Aarav Indigo Cotton Kurta/i }).click();
    await expect(page).toHaveURL(/\/products$/);

    // Topbar Skiper UI density toggle
    await page.getByRole('button', { name: 'Toggle compact layout density' }).click();

    // Mark all notifications read and verify persistence across hard reload
    const notifBtn = page.getByRole('button', { name: 'Notifications' });
    await expect(notifBtn).toContainText('3');
    await notifBtn.click();
    await page.getByRole('button', { name: 'Mark all read' }).click();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Notifications' })).not.toContainText('3');

    // Test Safe Reset -> Reset Demo Data via Topbar Profile Menu
    await page.getByRole('button', { name: /Aarav Menon/i }).click();
    await page.getByRole('button', { name: 'Reset Demo Data' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Reset Demo Data' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    // Unread count should be restored back to 3 and persist across reload
    await expect(page.getByRole('button', { name: 'Notifications' })).toContainText('3');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Notifications' })).toContainText('3');

    // Verify SearchFilterBar + Reset inside Products module page
    await page.getByPlaceholder(/Search products by name/i).fill('Mulmul');
    await expect(page.locator('table tbody tr')).toHaveCount(1);
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(page.locator('table tbody tr')).toHaveCount(6);

    // Logout & Login again
    await page.getByRole('button', { name: /Aarav Menon/i }).click();
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await loginAsDemoAdmin(page);

    assertCleanDiagnostics(diag);
  });
});
