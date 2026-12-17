// Runs against a fresh local PostgreSQL cluster and the production build.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium, devices, expect, webkit, type BrowserContext, type Page, type APIResponse } from '@playwright/test';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { hashPassword } from '../src/lib/password';

const exec = promisify(execFile);
const root = await mkdtemp(join(tmpdir(), 'cocotte-app-review-'));
const cluster = join(root, 'pg');
const review = process.env.COCOTTE_TEST_SCREENSHOTS ?? join(tmpdir(), 'cocotte-app-screenshots');
const url = 'postgresql://cocotte_browser@127.0.0.1:51951/postgres';
const base = 'http://localhost:3186';
const password = randomBytes(24).toString('hex');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const pool = new Pool({ connectionString: url });
const photo = await readFile('public/icons/cocotte-192.png');
const errors: string[] = [];
let started = false;
let app: ReturnType<typeof spawn> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let safari: Awaited<ReturnType<typeof webkit.launch>> | undefined;

async function signIn(page: Page, email: string, secret = password) {
  await page.goto(base + '/');
  await page.getByLabel('Email address', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(secret);
  await page.getByRole('button', { name: /Enter Cocotte/ }).click();
  await page.waitForURL(base + '/recipes');
}

async function screen(page: Page, name: string) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: join(review, name + '.png'), animations: 'disabled' });
}

async function checkMobileNavigation(page: Page, active: string) {
  const nav = page.getByRole('navigation', { name: 'Mobile navigation' });
  await expect.poll(() => page.locator('.mobile-bottom > * > span:last-child').allTextContents()).toEqual(['Recipes', 'Allergens', 'Noticeboard', 'More']);
  await expect.poll(() => page.locator('.mobile-bottom [aria-current="page"] > span:last-child').allTextContents()).toEqual([active]);
  assert(await page.locator('.mobile-bottom').evaluate(element => {
    const bounds = element.getBoundingClientRect();
    const scrollport = document.querySelector('.shell-content')!.getBoundingClientRect();
    const items = [...element.children].map(child => child.getBoundingClientRect());
    return Math.abs(bounds.bottom - innerHeight) < 2 && scrollport.bottom <= bounds.top + 1 &&
      items.every(item => item.width >= 44 && item.height >= 44 && Math.abs(item.width - items[0].width) < 1) &&
      element.scrollWidth <= element.clientWidth && document.documentElement.scrollWidth <= innerWidth;
  }));
  return nav;
}

async function startApp() {
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3186'], {
    env: { ...process.env, DATABASE_URL: url }, stdio: 'ignore',
  });
  await expect.poll(async () => {
    try { return (await fetch(base + '/api/health')).status; } catch { return 0; }
  }, { timeout: 15_000 }).toBe(200);
}

try {
  await mkdir(review, { recursive: true });
  await exec('initdb', ['-D', cluster, '-A', 'trust', '-U', 'cocotte_browser', '--no-locale']);
  await exec('pg_ctl', ['-D', cluster, '-l', join(root, 'pg.log'), '-o', `-p 51951 -h 127.0.0.1 -k ${root}`, '-w', 'start']);
  started = true;
  for (const migration of (await readdir('prisma/migrations', { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name).sort()) {
    await pool.query(await readFile(`prisma/migrations/${migration}/migration.sql`, 'utf8'));
  }

  // The historical deployment allows one restaurant. Relax this fixture only to exercise isolation.
  await pool.query('ALTER TABLE "Restaurant" DROP CONSTRAINT single_restaurant');
  const passwordHash = await hashPassword(password);
  await prisma.restaurant.createMany({ data: [{ id: 'restaurant', name: 'Cocotte' }, { id: 'other', name: 'Other Kitchen' }] });
  await prisma.user.createMany({ data: [
    { id: 'chef', name: 'Alex Chef', email: 'chef@example.test', passwordHash, restaurantId: 'restaurant', role: 'SUPER_USER' },
    { id: 'viewer', name: 'Jamie Cook', email: 'viewer@example.test', passwordHash, restaurantId: 'restaurant', accessRole: 'VIEWER', permissionOverrides: { 'reports.view': false } },
    { id: 'foreign', name: 'Foreign user', email: 'foreign@example.test', passwordHash, restaurantId: 'other' },
  ] });
  await prisma.recipeType.createMany({ data: [
    { id: 'sauces', restaurantId: 'restaurant', name: 'Sauces & dressings' }, { id: 'prep', restaurantId: 'restaurant', name: 'Preparations' },
    { id: 'other-type', restaurantId: 'other', name: 'Other recipes' },
  ] });
  await prisma.recipe.createMany({ data: [
    { id: 'dressing', restaurantId: 'restaurant', typeId: 'sauces', name: 'Champagne Vinaigrette', sortOrder: 1,
      ingredients: [{ name: 'Champagne vinegar', quantity: '200', unit: 'ml' }, { name: 'Dijon mustard', quantity: '30', unit: 'g' }, { name: 'Rapeseed oil', quantity: '0.25', unit: 'L' }],
      beforeService: '1. Whisk the vinegar and mustard together.\n2. Slowly stream in the oil while whisking until emulsified.', onOrder: 'Season and dress just before serving.', allergens: 'Mustard', mayContain: 'Celery', suitability: 'Vegan' },
    { id: 'stock', restaurantId: 'restaurant', typeId: 'prep', name: 'Roasted Vegetable Stock', ingredients: [], sortOrder: 2 },
    { id: 'shallots', restaurantId: 'restaurant', typeId: 'prep', name: 'Pickled Shallots', ingredients: [], sortOrder: 3 },
    { id: 'hidden', restaurantId: 'other', typeId: 'other-type', name: 'Foreign recipe', ingredients: [], imageMime: 'image/png', imageBytes: photo },
  ] });

  await startApp();

  browser = await chromium.launch({ executablePath: process.env.COCOTTE_TEST_CHROMIUM });
  if (process.env.COCOTTE_TEST_WEBKIT === '1') {
    const driver = process.env.COCOTTE_TEST_WEBKIT_DRIVER;
    const engine = driver ? (await import(driver) as { webkit: typeof webkit }).webkit : webkit;
    safari = await engine.launch();
  }
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 950 }, reducedMotion: 'reduce' });
  const page = await desktop.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + '/login');
  await screen(page, 'desktop-login');
  await signIn(page, 'chef@example.test');
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).locator('a')).toHaveText([
    'RecipesRecipes', 'Allergen ChartAllergen Chart', 'NoticeboardNoticeboard', 'Recipe FeedbackRecipe Feedback', 'User ManagementUser Management', 'Access SettingsAccess Settings', 'SettingsSettings',
  ]);
  const noticeViewer = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 320, height: 680 }, reducedMotion: 'reduce' });
  const noticeReader = await noticeViewer.newPage();
  await signIn(noticeReader, 'viewer@example.test');
  const androidNav = await checkMobileNavigation(noticeReader, 'Recipes');
  await androidNav.getByRole('link', { name: 'Allergens' }).click();
  await expect(noticeReader).toHaveURL(base + '/allergen-chart');
  await checkMobileNavigation(noticeReader, 'Allergens');
  await androidNav.getByRole('link', { name: 'Noticeboard' }).click();
  await expect(noticeReader).toHaveURL(base + '/noticeboard');
  await checkMobileNavigation(noticeReader, 'Noticeboard');
  await expect(noticeReader.getByRole('button', { name: 'New announcement' })).toHaveCount(0);
  await expect(noticeReader.locator('#main-content').getByText('No announcements in this view.').filter({ visible: true })).toBeVisible();
  const { saveNotice } = await import('../src/lib/noticeboard');
  await assert.rejects(saveNotice({ id: 'viewer', name: 'Jamie Cook', restaurantId: 'restaurant', role: 'CHEF' }, new FormData()), /Only a Super User/);
  await page.goto(base + '/noticeboard');
  await page.getByRole('button', { name: 'New announcement' }).click();
  const editNotice = page.getByRole('region', { name: 'New announcement' });
  await editNotice.getByLabel('Title').fill('Sunday service briefing');
  await editNotice.getByLabel('Message', { exact: true }).fill('**Before service**\n\n- Check the pass\n- Brief the team\n\n<img src=x onerror=alert(1)>');
  await editNotice.getByLabel('Category').selectOption('IMPORTANT');
  await editNotice.getByLabel('Pin announcement').check();
  await editNotice.getByLabel('Mark as urgent').check();
  await editNotice.getByLabel('Image (optional)').setInputFiles({ name: 'brief.png', mimeType: 'image/png', buffer: photo });
  const brief = Buffer.from('%PDF-1.4\n%%EOF\n');
  await editNotice.getByLabel('PDF (optional)').setInputFiles({ name: 'service.pdf', mimeType: 'application/pdf', buffer: brief });
  await editNotice.getByRole('button', { name: 'Preview', exact: true }).click();
  const previewNotice = page.getByRole('article', { name: 'Announcement preview' });
  await expect(previewNotice.locator('strong')).toHaveText('Before service');
  await expect(previewNotice.locator('li')).toHaveCount(2);
  await expect(previewNotice.locator('img')).toHaveCount(0);
  await editNotice.getByRole('button', { name: 'Save as draft' }).click();
  await page.getByRole('button', { name: 'Drafts', exact: true }).click();
  const draftNotice = page.getByRole('article').filter({ hasText: 'Sunday service briefing' });
  await expect(draftNotice).toBeVisible();
  const pdfUrl = (await draftNotice.getByRole('link', { name: 'service.pdf' }).getAttribute('href'))!;
  const imageUrl = (await draftNotice.getByRole('link', { name: 'brief.png' }).getAttribute('href'))!;
  assert.equal((await noticeViewer.request.get(base + pdfUrl)).status(), 404);
  await draftNotice.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Publish immediately' }).click();
  await expect(noticeReader.getByRole('heading', { name: 'Sunday service briefing' })).toBeVisible({ timeout: 12000 });
  await expect(noticeReader.getByRole('alert').filter({ hasText: 'Urgent kitchen update' })).toBeVisible();
  await expect(androidNav.getByRole('link', { name: 'Noticeboard, 1 unread announcement' }).locator('.mobile-notice-count')).toHaveText('1');
  await noticeReader.getByRole('button', { name: 'More navigation' }).click();
  const androidMore = noticeReader.getByRole('dialog');
  await expect(androidMore.getByRole('navigation').getByRole('link')).toHaveText(['SettingsSettings']);
  await expect(androidMore.getByRole('link', { name: /Recipes|Allergen Chart|Noticeboard/ })).toHaveCount(0);
  await noticeReader.getByRole('button', { name: 'Close navigation' }).click();
  const delivered = await noticeViewer.request.get(base + pdfUrl);
  assert.equal(delivered.status(), 200);
  assert.match(delivered.headers()['content-disposition'], /^attachment/);
  assert.deepEqual(await delivered.body(), brief);
  assert.deepEqual(await (await noticeViewer.request.get(base + imageUrl)).body(), photo);
  await noticeReader.getByRole('button', { name: 'Unread', exact: true }).click();
  await noticeReader.getByRole('button', { name: 'Mark as read' }).click();
  await expect(noticeReader.locator('#main-content').getByText('No announcements in this view.').filter({ visible: true })).toBeVisible();
  await expect(androidNav.locator('.mobile-notice-count')).toHaveCount(0);
  await noticeReader.getByRole('button', { name: 'Important', exact: true }).click();
  await noticeReader.getByRole('button', { name: 'Acknowledge' }).click();
  await expect(noticeReader.getByText('Acknowledged', { exact: true })).toBeVisible();
  await noticeReader.reload();
  await expect(noticeReader.getByText('Acknowledged', { exact: true })).toBeVisible();
  await screen(noticeReader, 'mobile-noticeboard');
  await page.getByRole('button', { name: 'All updates' }).click();
  const sentNotice = page.getByRole('article').filter({ hasText: 'Sunday service briefing' });
  await sentNotice.getByRole('button', { name: 'Read and acknowledgement history' }).click();
  await expect(sentNotice.getByText(/Jamie Cook.*Acknowledged/)).toBeVisible();
  await screen(page, 'desktop-noticeboard');
  await sentNotice.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('region', { name: 'Edit announcement' }).getByLabel('Message', { exact: true }).fill('**Updated service plan**');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(noticeReader.getByText('Updated service plan')).toBeVisible();
  await expect(noticeReader.getByRole('button', { name: 'Acknowledge' })).toBeVisible();
  assert.equal(await prisma.kitchenNoticeReceipt.count({ where: { userId: 'viewer', revision: 1, acknowledgedAt: { not: null } } }), 1);
  const otherNoticeReader = await browser.newContext({ reducedMotion: 'reduce' });
  await signIn(await otherNoticeReader.newPage(), 'foreign@example.test');
  assert.equal((await otherNoticeReader.request.get(base + pdfUrl)).status(), 404);
  assert.equal((await otherNoticeReader.request.get(base + '/api/noticeboard')).status(), 200);
  assert.equal((await (await otherNoticeReader.request.get(base + '/api/noticeboard')).json()).unread, 0);
  await otherNoticeReader.close();
  await sentNotice.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(noticeReader.locator('#main-content').getByText('No announcements in this view.').filter({ visible: true })).toBeVisible();
  assert.equal((await noticeViewer.request.get(base + pdfUrl)).status(), 404);
  await page.getByRole('button', { name: 'Archived', exact: true }).click();
  await sentNotice.getByRole('button', { name: 'Restore' }).click();
  await expect(noticeReader.getByRole('heading', { name: 'Sunday service briefing' })).toBeVisible();
  await noticeViewer.close();
  await page.goto(base + '/recipes');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Save as restaurant default' }).click();
  await expect(page.getByText('Restaurant default order saved.')).toBeVisible();
  assert.deepEqual((await prisma.restaurantRecipeLibrary.findUniqueOrThrow({ where: { restaurantId: 'restaurant' } })).recipeIds, ['dressing', 'stock', 'shallots']);
  await screen(page, 'desktop-library');
  await page.getByRole('link', { name: 'Champagne Vinaigrette', exact: true }).click();
  await expect(page.getByText('0.25', { exact: true })).toBeVisible();
  await expect(page.getByText('Mustard', { exact: true })).toBeVisible();
  await expect(page.getByText('Season and dress just before serving.')).toBeVisible();
  await screen(page, 'desktop-recipe');

  for (const [label, profile] of [['Desktop', null], ['Android', devices['Pixel 7']], ['iPhone', devices['iPhone 15']]] as const) {
    const engine = label === 'iPhone' && !process.env.COCOTTE_TEST_WEBKIT_DRIVER ? safari ?? browser : browser;
    const context: BrowserContext = profile ? await engine.newContext({ ...profile, reducedMotion: 'reduce' }) : desktop;
    const tab = profile ? await context.newPage() : page;
    if (profile) {
      tab.on('pageerror', error => errors.push(error.message));
      await signIn(tab, 'chef@example.test');
    }
    if (label === 'iPhone') {
      await screen(tab, 'mobile-library');
      await tab.getByRole('link', { name: 'Champagne Vinaigrette', exact: true }).click();
      await screen(tab, 'mobile-recipe');
    }
    await tab.goto(base + '/recipes/edit');
    await tab.getByLabel('Recipe name').fill(label + ' upload');
    await tab.locator('select[name=typeId]').selectOption('sauces');
    await tab.getByLabel('Ingredients').fill('Lemon | 2 | each');
    await tab.getByLabel('Preparation / Method').fill('Whisk to combine.');
    await tab.getByLabel('Allergens', { exact: true }).fill('Mustard');
    await tab.locator('input[type=file]').setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: photo });
    await tab.getByRole('button', { name: 'Save recipe' }).click();
    await expect(tab).toHaveURL(base + '/recipes');
    const recipe = await prisma.recipe.findFirstOrThrow({ where: { name: label + ' upload' } });
    assert.deepEqual(recipe.imageBytes, new Uint8Array(photo));
    const image: APIResponse = await context.request.get(base + '/recipes/' + recipe.id + '/image');
    assert.equal(image.status(), 200);
    assert.match(image.headers()['cache-control'], /private.*no-store/);
    assert.deepEqual(await image.body(), photo);
    if (profile) await context.close();
  }

  await page.goto(base + '/recipes/edit?id=dressing');
  await page.getByLabel('Recipe name').fill('Classic Champagne Vinaigrette');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page).toHaveURL(base + '/recipes');
  await page.getByLabel('Actions for Classic Champagne Vinaigrette').click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Archive recipe', exact: true }).click();
  await expect(page).toHaveURL(/notice=archived/);
  await page.goto(base + '/recipes?tab=archived');
  await page.getByRole('button', { name: 'Restore Recipe' }).click();
  await expect(page).toHaveURL(/notice=restored/);

  await page.goto(base + '/admin/users');
  await expect(page.getByText('Foreign user')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add New User' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Full name').fill('Sam Test');
  await dialog.getByLabel('Email', { exact: true }).fill('sam@example.test');
  await dialog.getByLabel('Initial password').fill(password);
  await dialog.getByRole('button', { name: 'Save user' }).click();
  await expect(dialog.getByRole('status')).toContainText('Account saved');
  await dialog.getByRole('button', { name: 'Close user dialog' }).click();
  let sam = page.getByRole('row', { name: /Sam Test/ });
  await sam.getByRole('button', { name: 'Edit', exact: true }).click();
  await dialog.getByLabel('Full name').fill('Sam Updated');
  await dialog.getByRole('button', { name: 'Save user' }).click();
  await expect(dialog.getByRole('status')).toContainText('Account saved');
  await dialog.getByRole('button', { name: 'Close user dialog' }).click();
  sam = page.getByRole('row', { name: /Sam Updated/ });
  await sam.getByRole('button', { name: 'Deactivate' }).click();
  await dialog.getByRole('button', { name: 'Confirm account status' }).click();
  await expect(dialog.getByRole('status')).toContainText('Account status updated');
  await dialog.getByRole('button', { name: 'Close user dialog' }).click();
  await sam.getByRole('button', { name: 'Activate', exact: true }).click();
  await dialog.getByRole('button', { name: 'Confirm account status' }).click();
  await expect(dialog.getByRole('status')).toContainText('Account status updated');
  await dialog.getByRole('button', { name: 'Close user dialog' }).click();
  await sam.getByRole('button', { name: 'Reset password for Sam Updated' }).click();
  await dialog.getByRole('button', { name: 'Create secure reset link' }).click();
  const reset = await dialog.getByLabel('Single-use reset link', { exact: true }).inputValue();
  const replacement = randomBytes(24).toString('hex');
  const resetContext = await browser.newContext({ reducedMotion: 'reduce' });
  const resetPage = await resetContext.newPage();
  await resetPage.goto(reset);
  await resetPage.getByLabel('New password', { exact: true }).fill(replacement);
  await resetPage.getByLabel('Confirm password').fill(replacement);
  await resetPage.getByRole('button', { name: 'Set new password' }).click();
  await expect(resetPage.getByRole('status')).toContainText('Password updated.');
  await signIn(resetPage, 'sam@example.test', replacement);
  await resetContext.close();

  await page.goto(base + '/admin/access');
  const roleSelect = page.getByLabel('Staff role');
  await roleSelect.selectOption('VIEWER');
  await page.getByRole('group', { name: 'Recipes', exact: true }).getByLabel('Create', { exact: true }).check();
  await page.getByRole('button', { name: 'Save role defaults' }).click();
  await expect(page.getByRole('status')).toContainText('Role defaults updated');
  await expect(roleSelect).toHaveValue('VIEWER');
  assert.deepEqual((await prisma.accessRolePolicy.findUniqueOrThrow({ where: { restaurantId_role: { restaurantId: 'restaurant', role: 'VIEWER' } } })).permissions, ['recipes.view', 'recipes.create']);
  await page.getByRole('group', { name: 'Recipes', exact: true }).getByLabel('Create', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Save role defaults' }).click();
  await expect.poll(async () => (await prisma.accessRolePolicy.findUniqueOrThrow({ where: { restaurantId_role: { restaurantId: 'restaurant', role: 'VIEWER' } } })).permissions).toEqual(['recipes.view']);
  await screen(page, 'desktop-access');

  const viewer = await browser.newContext({ reducedMotion: 'reduce' });
  const staff = await viewer.newPage();
  await signIn(staff, 'viewer@example.test');
  for (const path of ['/admin/users', '/admin/access', '/recipes/edit']) {
    await staff.goto(base + path);
    await expect(staff).toHaveURL(base + '/access-denied');
  }
  assert.equal((await viewer.request.get(base + '/recipes/hidden/image', { maxRedirects: 0 })).status(), 404);
  for (const path of ['/api/kitchen/events', '/api/kitchen/push', '/api/kitchen/notifications', '/api/zonal/agent/sales', '/api/recipes/weekly-specials']) {
    assert.equal((await viewer.request.get(base + path)).status(), 404);
    assert.equal((await viewer.request.post(base + path)).status(), 404);
  }
  for (const path of ['/dashboard', '/orders', '/reports/export', '/admin/integrations/zonal', '/notifications/open/legacy']) {
    const old = await viewer.request.get(base + path, { maxRedirects: 0 });
    assert.equal(old.status(), 307);
    assert.equal(old.headers().location, '/recipes');
  }
  const feedbackPage = '/admin/recipe-feedback';
  const recipePath = '/recipes/dressing';
  const feedbackApi = '/api/recipe-feedback?recipe=dressing';
  const message = 'The vinegar quantity should be 175 ml.';
  const resolution = 'Checked the preparation and corrected the vinegar quantity.';
  await staff.goto(base + feedbackPage);
  await expect(staff).toHaveURL(base + '/access-denied');
  assert.equal((await viewer.request.get(base + '/api/recipe-feedback')).status(), 403);
  assert.equal((await viewer.request.get(base + '/api/recipe-feedback?recipe=hidden')).status(), 404);
  await staff.goto(base + recipePath);
  const footer = staff.locator('.recipe-feedback-footer');
  assert.equal(await staff.locator('.recipe-sheet').evaluate(el => el.lastElementChild?.className), 'recipe-feedback-footer');
  await footer.getByRole('button', { name: 'Report issue' }).scrollIntoViewIfNeeded();
  await screen(staff, 'desktop-report-issue');
  await footer.getByRole('button', { name: 'Report issue' }).click();
  await footer.getByLabel('Describe the recipe issue').fill(message);
  await footer.getByRole('button', { name: 'Send report' }).click();
  await expect(footer.getByRole('status')).toContainText('Your report was sent');
  await expect(footer.getByRole('button', { name: 'Issue reported' })).toBeVisible();
  const feedback = await prisma.recipeFeedback.findFirstOrThrow({ where: { recipeId: 'dressing' } });
  assert.equal(feedback.authorId, 'viewer');
  assert.equal(feedback.recipeName, 'Classic Champagne Vinaigrette');
  assert.equal(feedback.message, message);

  const { submitFeedback, reviewFeedback } = await import('../src/lib/recipe-feedback');
  process.env.DATABASE_URL = url;
  const actor = { id: 'viewer', name: 'Jamie Cook', restaurantId: 'restaurant', role: 'CHEF' as const };
  const double = { recipeId: 'dressing', message, requestId: crypto.randomUUID() };
  const retries = await Promise.all([submitFeedback(actor, { ...double, requestId: crypto.randomUUID() }), submitFeedback(actor, { ...double, requestId: crypto.randomUUID() })]);
  assert.deepEqual(retries, [feedback.id, feedback.id]);
  await assert.rejects(reviewFeedback(actor, { id: feedback.id, revision: 0, status: 'IN_REVIEW' }), /cannot manage/);
  await assert.rejects(reviewFeedback({ ...actor, restaurantId: 'other', role: 'SUPER_USER' }, { id: feedback.id, revision: 0, status: 'IN_REVIEW' }), /changed/);
  await assert.rejects(submitFeedback(actor, { ...double, recipeId: 'hidden', requestId: crypto.randomUUID() }), /no longer available/);

  await page.goto(base + feedbackPage);
  await expect(page.locator('.desktop-sidebar a[href="/admin/recipe-feedback"] .feedback-nav-count')).toHaveText('1');
  await expect(page.getByText(message)).toBeVisible();
  await screen(page, 'desktop-feedback-queue');
  await page.getByRole('link', { name: 'Review recipe' }).click();
  await page.getByRole('button', { name: 'Mark under review' }).click();
  await expect(page.getByRole('button', { name: 'Verify and resolve' })).toBeVisible();
  await staff.bringToFront();
  await expect(footer.getByRole('button', { name: 'Under review' })).toBeVisible({ timeout: 13_000 });
  await page.bringToFront();
  await page.getByRole('link', { name: 'Edit recipe' }).click();
  await page.getByLabel('Ingredients').fill('Champagne vinegar | 175 | ml');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page).toHaveURL(base + feedbackPage + '/' + feedback.id);
  assert.equal((await prisma.recipeFeedback.findUniqueOrThrow({ where: { id: feedback.id } })).status, 'IN_REVIEW');

  const otherChefContext = await browser.newContext({ ...devices['iPhone 15'], reducedMotion: 'reduce' });
  const otherChef = await otherChefContext.newPage();
  await signIn(otherChef, 'sam@example.test', replacement);
  await otherChef.goto(base + recipePath);
  const mobile = otherChef.locator('.recipe-feedback-footer');
  await mobile.getByRole('button', { name: 'Under review' }).click();
  await expect(mobile.getByText(message)).toHaveCount(0);
  await mobile.getByLabel('Describe the recipe issue').fill('Please add an emulsification temperature.');
  await mobile.getByRole('button', { name: 'Send report' }).click();
  await expect(mobile.getByRole('button', { name: 'Issue reported' })).toBeVisible();
  await page.bringToFront();
  await page.getByLabel('Resolution message').fill(resolution);
  await page.getByRole('button', { name: 'Verify and resolve' }).click();
  await expect(page.getByRole('button', { name: 'Reopen report' })).toBeVisible();
  await staff.bringToFront();
  await expect(footer.getByRole('button', { name: 'Issue reported' })).toBeVisible({ timeout: 13_000 });
  await footer.getByRole('button', { name: 'Issue reported' }).click();
  await expect(footer.getByText(resolution, { exact: false })).toBeVisible();
  await expect(footer.getByText('Please add an emulsification temperature.')).toHaveCount(0);

  await page.bringToFront();
  const second = await prisma.recipeFeedback.findFirstOrThrow({ where: { recipeId: 'dressing', status: 'OPEN' } });
  await page.goto(base + feedbackPage + '/' + second.id);
  await page.getByRole('button', { name: 'Mark under review' }).click();
  await page.getByLabel('Resolution message').fill('Verified the temperature with the kitchen team.');
  await page.getByRole('button', { name: 'Verify and resolve' }).click();
  await expect(page.getByRole('button', { name: 'Reopen report' })).toBeVisible();
  await screen(page, 'desktop-feedback-resolved');
  await otherChef.bringToFront();
  await expect(mobile.getByRole('button', { name: 'Verified and resolved' })).toBeVisible({ timeout: 13_000 });
  await mobile.getByRole('button', { name: 'Verified and resolved' }).scrollIntoViewIfNeeded();
  await screen(otherChef, 'mobile-feedback-verified');
  await mobile.getByRole('button', { name: 'Verified and resolved' }).click();
  await mobile.getByLabel('Describe the recipe issue').fill('Can we specify the yield?');
  await mobile.getByRole('button', { name: 'Send report' }).scrollIntoViewIfNeeded();
  await screen(otherChef, 'mobile-feedback-form');
  await mobile.getByRole('button', { name: 'Send report' }).click();
  await expect(mobile.getByRole('button', { name: 'Issue reported' })).toBeVisible();
  await mobile.getByRole('button', { name: 'Issue reported' }).scrollIntoViewIfNeeded();
  await screen(otherChef, 'mobile-issue-reported');
  await otherChefContext.close();

  await page.bringToFront();
  await page.getByRole('button', { name: 'Reopen report' }).click();
  await expect(page.getByRole('button', { name: 'Mark under review' })).toBeVisible();
  await expect(page.getByText('Verified the temperature with the kitchen team.')).toBeVisible();
  assert.deepEqual((await prisma.recipeFeedbackEvent.findMany({
    where: { feedbackId: second.id }, orderBy: { revision: 'asc' },
  })).map(event => event.toStatus), ['IN_REVIEW', 'RESOLVED', 'OPEN']);
  const persisted = await browser.newContext({ reducedMotion: 'reduce' });
  const persistedPage = await persisted.newPage();
  await signIn(persistedPage, 'sam@example.test', replacement);
  await persistedPage.goto(base + recipePath);
  await expect(persistedPage.getByRole('button', { name: 'Issue reported' })).toBeVisible();
  await persisted.close();
  const ownResponse = await viewer.request.get(base + feedbackApi);
  assert.match(ownResponse.headers()['cache-control'], /no-store/);
  assert.deepEqual((await ownResponse.json()).own.map((row: { message: string }) => row.message), [message]);

  const freshRequest = { recipeId: 'stock', message: 'Check the stock yield.', requestId: crypto.randomUUID() };
  const [firstInsert, replay] = await Promise.all([submitFeedback(actor, freshRequest), submitFeedback(actor, freshRequest)]);
  assert.equal(firstInsert, replay);
  assert.equal(await prisma.recipeFeedback.count({ where: { recipeId: 'stock' } }), 1);
  const concurrentReview = { id: firstInsert, revision: 0, status: 'IN_REVIEW' };
  const reviewer = { id: 'chef', name: 'Alex Chef', restaurantId: 'restaurant', role: 'SUPER_USER' as const };
  const results = await Promise.allSettled([reviewFeedback(reviewer, concurrentReview), reviewFeedback(reviewer, concurrentReview)]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(await prisma.recipeFeedbackEvent.count({ where: { feedbackId: firstInsert } }), 1);
  await assert.rejects(submitFeedback(actor, { ...freshRequest, message: ' '.repeat(10) }), /1,500/);
  await prisma.recipe.update({ where: { id: 'stock' }, data: { archivedAt: new Date() } });
  assert.equal((await prisma.recipeFeedback.findUniqueOrThrow({ where: { id: firstInsert } })).status, 'IN_REVIEW');
  const archivedResponse = await viewer.request.get(base + '/api/recipe-feedback?recipe=stock');
  assert.equal((await archivedResponse.json()).status, 'IN_REVIEW');
  const manifest = await (await viewer.request.get(base + '/manifest.webmanifest')).json();
  assert.equal(manifest.start_url, '/recipes');
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) assert.equal((await viewer.request.get(base + icon.src)).status(), 200);
  const protectedPage = await viewer.request.get(base + manifest.start_url);
  assert.equal(protectedPage.status(), 200);
  assert.match(protectedPage.headers()['cache-control'], /private.*no-store|no-store.*private/);

  await staff.goto(base + '/settings');
  await expect(staff.getByText('Cocotte app', { exact: true })).toBeVisible();
  await expect(staff.getByText('iPhone or iPad')).toBeVisible();
  assert.deepEqual(await staff.evaluate(() => caches.keys()), []);
  await staff.getByLabel('Account menu').click();
  await staff.getByRole('button', { name: 'Sign out', exact: true }).last().click();
  await expect(staff).toHaveURL(base + '/login');
  await staff.goto(base + manifest.start_url);
  await expect(staff).toHaveURL(base + '/login');
  if (safari) {
    const iphone = await safari.newContext({ ...devices['iPhone 15'], reducedMotion: 'reduce' });
    const chefPhone = await iphone.newPage();
    await signIn(chefPhone, 'chef@example.test');
    const iosNav = await checkMobileNavigation(chefPhone, 'Recipes');
    await iosNav.getByRole('link', { name: 'Allergens' }).click();
    await chefPhone.waitForURL(base + '/allergen-chart');
    await checkMobileNavigation(chefPhone, 'Allergens');
    await iosNav.getByRole('link', { name: /Noticeboard/ }).click();
    await chefPhone.waitForURL(base + '/noticeboard');
    await checkMobileNavigation(chefPhone, 'Noticeboard');
    await iosNav.getByRole('button', { name: 'More navigation' }).click();
    const moreMenu = chefPhone.getByRole('dialog').getByRole('navigation');
    await expect.poll(() => moreMenu.locator('.nav-label').allTextContents()).toEqual([
      'Recipe Feedback', 'User Management', 'Access Settings', 'Settings',
    ]);
    await iphone.close();
  }
  const standalone = await browser.newContext({ ...devices['iPhone 15'], reducedMotion: 'reduce' });
  await standalone.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true });
  });
  const installedPage = await standalone.newPage();
  await signIn(installedPage, 'viewer@example.test');
  await installedPage.goto(base + manifest.start_url);
  const standaloneNav = await checkMobileNavigation(installedPage, 'Recipes');
  await standaloneNav.getByRole('button', { name: 'More navigation' }).click();
  await installedPage.getByRole('dialog').getByRole('link', { name: /Settings/ }).click();
  await expect(installedPage).toHaveURL(base + '/settings');
  await checkMobileNavigation(installedPage, 'More');
  await standaloneNav.getByRole('link', { name: 'Recipes' }).click();
  await expect(installedPage).toHaveURL(base + '/recipes');
  await installedPage.getByRole('link', { name: 'Classic Champagne Vinaigrette' }).click();
  const installedFooter = installedPage.locator('.recipe-feedback-footer');
  await installedFooter.getByRole('button', { name: 'Issue reported' }).click();
  await expect(installedFooter.getByText(resolution, { exact: false })).toBeVisible();
  await installedFooter.getByLabel('Describe the recipe issue').fill('Confirm the storage instructions.');
  await installedFooter.getByRole('button', { name: 'Send report' }).click();
  await expect(installedFooter.getByRole('status')).toContainText('Your report was sent');
  await installedPage.goto(base + '/settings');
  await expect(installedPage.getByText('Cocotte is installed on this device.')).toBeVisible();
  await installedPage.goto(base + '/allergen-chart');
  await expect(installedPage.locator('#main-content').getByText('No verified allergen chart has been published.')).toBeVisible();
  assert.equal((await standalone.request.get(base + '/api/allergen-chart/pdf')).status(), 404);

  await page.bringToFront();
  await page.goto(base + '/allergen-chart');
  await page.getByRole('button', { name: 'Import November chart as draft' }).click();
  await expect(page.getByText(/Draft saved · Version 1/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Import November chart as draft' })).toHaveCount(0);
  await expect(installedPage.getByRole('button', { name: 'Continue editing draft' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue editing draft', exact: true }).click();
  const saveStatus = page.locator('#draft-save-status');
  await expect(saveStatus).toHaveText('All changes saved');
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  await expect(page.getByRole('progressbar', { name: '691 cells remain unverified' })).toBeVisible();
  await expect(page.locator('#main-content').getByText('691 cells need Head Chef review.', { exact: true })).toBeVisible();
  const chartTable = page.locator('.allergen-screen .allergen-grid');
  await expect(chartTable.locator('.allergen-dish')).toHaveCount(64);
  await expect(chartTable.locator('td.allergen-removable')).toHaveCount(5);
  const { workingChart, publishedChart, saveChart } = await import('../src/lib/allergen-chart/service');
  const reference = JSON.parse(await readFile('src/lib/allergen-chart/november-reference.json', 'utf8'));
  const source = await workingChart('restaurant');
  assert.deepEqual(source?.document, reference);
  assert.equal(await publishedChart('restaurant'), null);
  await page.getByRole('button', { name: 'Preview chart' }).click();
  await screen(page, 'desktop-allergen-draft');
  await page.getByRole('button', { name: 'Back to editor' }).click();
  await expect(page.getByRole('button', { name: 'Review and sign' })).toBeDisabled();
  await expect(page.getByText('Set the chart date.', { exact: true })).toBeVisible();
  const pendingDish = (source!.document.categories.flatMap(category => category.dishes)
    .find(dish => dish.cells.every(cell => cell.uncertain)))!;
  const verifyDish = page.getByRole('button', { name: `Verify dish ${pendingDish.name}`, exact: true });
  page.once('dialog', async dialog => {
    assert.match(dialog.message(), /ingredients, supplier specifications and cross-contact risks/);
    await dialog.dismiss();
  });
  await verifyDish.click();
  await expect(page.getByText('691 cells need Head Chef review.', { exact: true })).toBeVisible();
  await page.route('**/allergen-chart', route => route.request().method() === 'POST' ? route.abort() : route.continue());
  page.once('dialog', dialog => dialog.accept());
  await verifyDish.click();
  await expect(saveStatus).toHaveText('Unsaved changes');
  await expect(page.getByText('677 cells need Head Chef review.', { exact: true })).toBeVisible();
  await expect(saveStatus).toHaveText('Save failed');
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  await page.unroute('**/allergen-chart');
  assert.deepEqual((await workingChart('restaurant'))?.document, reference);
  const saveStarted = performance.now();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(saveStatus).toHaveText('All changes saved');
  console.log('Browser draft save completed in ' + Math.round(performance.now() - saveStarted) + ' ms.');
  const bulkRevision = await prisma.allergenChartVersion.findFirstOrThrow({
    where: { restaurantId: 'restaurant' }, orderBy: { revision: 'desc' }, include: { changes: true, categories: true },
  });
  assert.equal(bulkRevision.baseRevision, source!.revision);
  assert.equal(bulkRevision.categories.length, 0);
  assert.equal(bulkRevision.changes.length, 14);
  for (const change of bulkRevision.changes) {
    assert.equal(change.previousValue, change.newValue);
    assert.equal(change.previousRemovable, change.newRemovable);
    assert.equal(change.previousUncertain, true);
    assert.equal(change.newUncertain, false);
    assert.equal(change.previousConfirmedAbsent, false);
    assert.equal(change.newConfirmedAbsent, true);
  }
  const chartDateInput = page.getByLabel('Chart date');
  await page.route('**/allergen-chart', async route => {
    if (route.request().method() === 'POST') await new Promise(resolve => setTimeout(resolve, 1250));
    await route.continue();
  });
  await chartDateInput.fill('2026-11-29');
  await expect(saveStatus).toHaveText('Unsaved changes');
  await expect(saveStatus).toHaveText('Saving');
  await chartDateInput.fill('2026-11-30');
  await expect(saveStatus).toHaveText('All changes saved', { timeout: 10_000 });
  await page.unroute('**/allergen-chart');
  const autosaved = (await workingChart('restaurant'))!;
  assert.equal(autosaved.document.chartDate, '2026-11-30');
  assert.equal(autosaved.revision, bulkRevision.revision + 2);
  const reopened = await desktop.newPage();
  await reopened.goto(base + '/allergen-chart');
  await reopened.getByRole('button', { name: 'Continue editing draft' }).click();
  await expect(reopened.getByLabel('Chart date')).toHaveValue('2026-11-30');
  await expect(reopened.getByText('677 cells remain unverified', { exact: true })).toBeVisible();
  await reopened.close();
  const individual = chartTable.getByRole('button', { name: /Unknown.*Needs Head Chef review/ }).first();
  await individual.click();
  const individualEditor = page.getByRole('dialog');
  await individualEditor.getByLabel(/I checked the ingredients/).check();
  await individualEditor.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('676 cells remain unverified', { exact: true })).toBeVisible();
  for (const category of source!.document.categories) {
    const verifyCategory = page.getByRole('button', { name: `Verify category ${category.name}`, exact: true });
    if (await verifyCategory.count()) {
      page.once('dialog', dialog => dialog.accept());
      await verifyCategory.click();
    }
  }
  await expect(page.getByText('0 cells remain unverified', { exact: true })).toBeVisible();
  await expect(saveStatus).toHaveText('All changes saved');
  const confirmed = (await workingChart('restaurant'))!.document;
  assert.equal(confirmed.categories.flatMap(category => category.dishes.flatMap(dish => dish.cells)).filter(cell => cell.confirmedAbsent).length, 691);
  const orangeCell = chartTable.getByRole('button', { name: 'Warm Baguette, Salted Butter · Milk · X · Can be removed' });
  await orangeCell.click();
  const cellDialog = page.getByRole('dialog', { name: 'Warm Baguette, Salted Butter · Milk' });
  await expect(cellDialog.getByLabel('Can be removed')).toBeChecked();
  await cellDialog.getByLabel('Can be removed').uncheck();
  await cellDialog.getByRole('button', { name: 'Apply' }).click();
  assert.equal((await workingChart('restaurant'))?.document.categories[0].dishes[3].cells[9].removable, true);
  await chartTable.getByRole('button', { name: 'Warm Baguette, Salted Butter · Milk · X', exact: true }).click();
  await cellDialog.getByLabel('Can be removed').check();
  await cellDialog.getByRole('button', { name: 'Apply' }).click();

  const olive = chartTable.getByRole('button', { name: 'Move Provencal Olives up', exact: true });
  await expect(olive).toBeDisabled();
  await chartTable.getByRole('button', { name: 'Move Provencal Olives down', exact: true }).click();
  await expect(chartTable.locator('.allergen-dish').first().getByRole('textbox')).toHaveValue('Brioche Tear & Share');
  await chartTable.getByRole('button', { name: 'Move Provencal Olives up', exact: true }).click();
  const transfer = await page.evaluateHandle(() => new DataTransfer());
  await chartTable.locator('[title="Drag Sides"]').dispatchEvent('dragstart', { dataTransfer: transfer });
  const drop = chartTable.locator('.allergen-edit-controls').nth(5);
  await drop.dispatchEvent('dragover', { dataTransfer: transfer });
  await drop.dispatchEvent('drop', { dataTransfer: transfer });
  await transfer.dispose();
  await expect(chartTable.locator('.allergen-category').nth(4).locator('th').first()).toHaveText('Sauces');
  await chartTable.getByRole('button', { name: 'Move Sides up', exact: true }).click();
  await chartTable.getByRole('button', { name: 'Move Sides down', exact: true }).click();
  await expect(chartTable.locator('.allergen-category').nth(4).locator('th').first()).toHaveText('Sauces');
  await chartTable.getByRole('button', { name: 'Move Sides up', exact: true }).click();
  await expect(saveStatus).toHaveText('All changes saved');
  await expect(page.getByRole('button', { name: 'Review and sign' })).toBeEnabled();
  assert.equal(await publishedChart('restaurant'), null);
  await page.getByRole('button', { name: 'Preview chart' }).click();
  await page.getByRole('searchbox', { name: 'Search dish' }).fill('baguette');
  await expect(page.locator('.allergen-screen .allergen-dish')).toHaveCount(1);
  await page.getByRole('button', { name: 'Review and sign' }).click();
  const approval = page.getByRole('region', { name: 'Confirm publication' });
  const signing = approval.getByRole('img', { name: 'Draw handwritten signature' });
  await expect(approval.getByRole('button', { name: 'Confirm and publish' })).toBeDisabled();
  const pad = (await signing.boundingBox())!;
  await page.mouse.move(pad.x + 30, pad.y + 60);
  await page.mouse.down();
  await page.mouse.move(pad.x + 90, pad.y + 20, { steps: 5 });
  await page.mouse.move(pad.x + 135, pad.y + 70, { steps: 5 });
  await page.mouse.up();
  await approval.getByRole('button', { name: 'Save signature for future use' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Signature saved for future use.' })).toBeVisible();
  await approval.getByRole('button', { name: 'Clear signature', exact: true }).click();
  await expect(approval.getByLabel(/verified the chart/)).toBeDisabled();
  await approval.getByRole('button', { name: 'Use saved signature' }).click();
  await approval.getByLabel(/verified the chart/).check();
  await approval.getByRole('button', { name: 'Confirm and publish' }).click();
  await expect(page.locator('#main-content').getByText('Verified chart published.', { exact: true })).toBeVisible();
  await expect(page.locator('#main-content').getByText(/Verified by Alex Chef/)).toBeVisible();
  await expect(page.locator('.allergen-screen .allergen-dish')).toHaveCount(64);
  const signedPublication = (await publishedChart('restaurant'))!;
  assert.deepEqual(signedPublication.document, confirmed);
  assert.deepEqual(signedPublication.signature, (await prisma.allergenChefSignature.findFirstOrThrow()).strokes);
  assert(Date.now() - Date.parse(signedPublication.publishedAt!) < 60_000);
  const { formatSigningDate } = await import('../src/lib/allergen-chart/signature');
  const publishedInk = page.locator('.allergen-screen').getByRole('img', { name: 'Handwritten signature of Alex Chef' });
  await expect(publishedInk).toBeVisible();
  await expect(page.locator('.allergen-screen time')).toHaveText(formatSigningDate(signedPublication.publishedAt!));
  await expect(page.locator('.allergen-print svg[aria-label="Handwritten signature of Alex Chef"]')).toHaveCount(1);
  await screen(page, 'desktop-allergen-signature');
  assert.equal(await publishedChart('other'), null);
  await screen(page, 'desktop-allergen-chart');

  await installedPage.bringToFront();
  await expect(installedPage.locator('.allergen-screen .allergen-dish')).toHaveCount(64, { timeout: 12_000 });
  await expect(installedPage.getByRole('button', { name: 'Edit chart' })).toHaveCount(0);
  await installedPage.getByRole('searchbox', { name: 'Search dish' }).fill('baguette');
  await expect(installedPage.locator('.allergen-screen .allergen-dish')).toHaveCount(1);
  await installedPage.getByRole('searchbox', { name: 'Search dish' }).fill('');
  const scroll = installedPage.getByRole('region', { name: 'Scrollable allergen chart' });
  const zoomToolbar = installedPage.getByRole('group', { name: 'Allergen chart zoom' });
  const zoomLevel = zoomToolbar.getByLabel('Chart zoom level');
  const percentage = async () => Number.parseInt(await zoomLevel.innerText(), 10);
  const fitted = async () => scroll.evaluate(el => el.scrollWidth <= el.clientWidth + 1);
  await expect.poll(fitted).toBe(true);
  const portrait = await percentage();
  assert(portrait < 100);
  await zoomToolbar.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(percentage).toBeGreaterThan(portrait);
  assert(await scroll.evaluate(el => el.scrollWidth > el.clientWidth));
  const sticky = scroll.getByRole('columnheader', { name: 'Name Of Dish' });
  const left = await sticky.evaluate(el => el.getBoundingClientRect().left);
  await scroll.evaluate(el => { el.scrollLeft = el.scrollWidth; });
  assert(Math.abs(await sticky.evaluate(el => el.getBoundingClientRect().left) - left) < 2);
  assert(await scroll.evaluate(el => {
    const last = el.querySelector('.allergen-category th:last-child')!;
    return last.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1;
  }));
  await zoomToolbar.getByRole('button', { name: 'Fit to screen' }).click();
  await expect.poll(fitted).toBe(true);
  await screen(installedPage, 'mobile-allergen-chart-fit');
  const touchChart = await standalone.newCDPSession(installedPage);
  await scroll.scrollIntoViewIfNeeded();
  const bounds = (await scroll.boundingBox())!;
  const points = (spacing: number) => [
    { x: bounds.x + bounds.width / 2 - spacing, y: bounds.y + 90, id: 0 },
    { x: bounds.x + bounds.width / 2 + spacing, y: bounds.y + 90, id: 1 },
  ];
  await touchChart.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(35) });
  await touchChart.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(100) });
  await touchChart.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(percentage).toBeGreaterThan(portrait + 20);
  assert.equal(await installedPage.evaluate(() => visualViewport?.scale), 1);
  assert(await scroll.evaluate(el => {
    el.scrollTop = 450;
    return el.scrollTop > 0 && [...el.querySelectorAll('.allergen-category th:not(:first-child)')]
      .some(heading => Math.abs(heading.getBoundingClientRect().top - el.getBoundingClientRect().top) < 2);
  }));
  await screen(installedPage, 'mobile-allergen-chart-zoom');
  await zoomToolbar.getByRole('button', { name: 'Fit to screen' }).click();
  await installedPage.setViewportSize({ width: 750, height: 393 });
  await expect.poll(percentage).toBeGreaterThan(portrait + 15);
  await expect.poll(fitted).toBe(true);
  await installedPage.setViewportSize(devices['iPhone 15'].viewport);
  await expect.poll(percentage).toBe(portrait);
  const androidChartContext = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' });
  const androidChart = await androidChartContext.newPage();
  await signIn(androidChart, 'chef@example.test');
  await androidChart.goto(base + '/allergen-chart');
  await androidChart.getByRole('button', { name: 'Edit chart', exact: true }).click();
  const androidRegion = androidChart.getByRole('region', { name: 'Scrollable allergen chart' });
  const androidFit = () => androidRegion.evaluate(el => el.scrollWidth <= el.clientWidth + 1);
  await expect.poll(androidFit).toBe(true);
  await androidChart.setViewportSize({ width: 800, height: 412 });
  await expect.poll(androidFit).toBe(true);
  await androidChart.getByRole('button', { name: 'Zoom in' }).click();
  await androidRegion.getByRole('button', { name: /Warm Baguette, Salted Butter · Milk/ }).click();
  await expect(androidChart.getByRole('dialog', { name: 'Warm Baguette, Salted Butter · Milk' })).toBeVisible();
  await androidChart.getByRole('button', { name: 'Cancel', exact: true }).click();
  await androidChartContext.close();
  const tablet = await browser.newContext({ ...devices['iPad (gen 7)'], reducedMotion: 'reduce' });
  const tabletChart = await tablet.newPage();
  await signIn(tabletChart, 'viewer@example.test');
  await tabletChart.goto(base + '/allergen-chart');
  const tabletRegion = tabletChart.getByRole('region', { name: 'Scrollable allergen chart' });
  const tabletFit = () => tabletRegion.evaluate(el => el.scrollWidth <= el.clientWidth + 1);
  const tabletZoom = tabletChart.getByRole('status', { name: 'Chart zoom level' });
  await expect.poll(tabletFit).toBe(true);
  const tabletPortrait = Number.parseInt(await tabletZoom.innerText(), 10);
  await tabletChart.setViewportSize({ width: 1024, height: 768 });
  await expect.poll(() => tabletZoom.innerText()).not.toBe(tabletPortrait + '%');
  await expect.poll(tabletFit).toBe(true);
  await tablet.close();
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect.poll(() => page.getByRole('region', { name: 'Scrollable allergen chart' }).evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.getByRole('button', { name: 'Expand sidebar' }).click();
  const exportResponse = await standalone.request.get(base + '/api/allergen-chart/pdf');
  assert.equal(exportResponse.status(), 200);
  assert.match(exportResponse.headers()['cache-control'], /no-store/);
  const exportBytes = await exportResponse.body();
  assert.equal(exportBytes.subarray(0, 4).toString(), '%PDF');
  await writeFile(join(review, 'published-allergen-chart.pdf'), exportBytes);
  await page.bringToFront();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('link', { name: 'Download PDF' })).toBeHidden();
  await expect(page.locator('.allergen-print .allergen-grid')).toBeVisible();
  await page.pdf({ path: join(review, 'browser-printed-allergen-chart.pdf'), printBackground: true, preferCSSPageSize: true });
  await page.emulateMedia({ media: 'screen' });
  // A subsequent saved draft still cannot replace the published chart or download.
  const nextDraft = structuredClone(confirmed);
  nextDraft.categories[0].dishes[3].cells[9].value = 'M';
  const publishedRevision = (await publishedChart('restaurant'))!.revision;
  await saveChart(reviewer, publishedRevision, nextDraft);
  const refreshedExport = await standalone.request.get(base + '/api/allergen-chart/pdf');
  assert.match(refreshedExport.headers()['content-disposition'], new RegExp('v' + publishedRevision + '\\.pdf'));
  assert.deepEqual((await publishedChart('restaurant'))?.document, confirmed);
  const signingMobile = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' });
  const signingPage = await signingMobile.newPage();
  await signIn(signingPage, 'chef@example.test');
  await signingPage.goto(base + '/allergen-chart');
  await signingPage.getByRole('button', { name: 'Continue editing draft' }).click();
  await signingPage.getByRole('button', { name: 'Review and sign' }).click();
  const mobileApproval = signingPage.getByRole('region', { name: 'Confirm publication' });
  await expect(mobileApproval.getByRole('button', { name: 'Confirm and publish' })).toBeDisabled();
  await mobileApproval.getByRole('button', { name: 'Clear signature', exact: true }).click();
  const mobilePad = mobileApproval.getByRole('img', { name: 'Draw handwritten signature' });
  await mobilePad.scrollIntoViewIfNeeded();
  const touchPad = (await mobilePad.boundingBox())!;
  const touch = await signingMobile.newCDPSession(signingPage);
  const touchPoint = (x: number, y: number) => ({ x: touchPad.x + x, y: touchPad.y + y });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touchPoint(20, 55)] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touchPoint(110, 32)] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await mobileApproval.getByRole('button', { name: 'Update signature' }).click();
  await expect(signingPage.getByRole('status').filter({ hasText: 'Signature saved for future use.' })).toBeVisible();
  await screen(signingPage, 'mobile-allergen-signing');
  assert.deepEqual((await publishedChart('restaurant'))?.signature, signedPublication.signature);
  await mobileApproval.getByLabel(/verified the chart/).check();
  await mobileApproval.getByRole('button', { name: 'Confirm and publish' }).click();
  await expect(signingPage.getByText('Verified chart published.', { exact: true })).toBeVisible();
  const newPublication = (await publishedChart('restaurant'))!;
  assert.notDeepEqual(newPublication.signature, signedPublication.signature);
  assert.notEqual(newPublication.publishedAt, signedPublication.publishedAt);
  assert.deepEqual(newPublication.document, nextDraft);
  const historical = await prisma.allergenChartVersion.findUniqueOrThrow({
    where: { restaurantId_revision: { restaurantId: 'restaurant', revision: publishedRevision } },
  });
  assert.deepEqual(historical.signature, signedPublication.signature);
  assert.equal(historical.publishedAt?.toISOString(), signedPublication.publishedAt);
  await signingMobile.close();
  await page.getByRole('link', { name: 'Version history' }).click();
  await expect(page.getByText(/Version .* Published .* Alex Chef/).first()).toBeVisible();
  await standalone.close();

  await exec('pg_dump', ['--format=custom', '--file', join(root, 'before-cleanup.dump'), url]);
  await pool.query(await readFile('docs/recipe-only-cleanup.pending.sql', 'utf8'));
  await page.goto(base + '/recipes/dressing');
  await expect(page.getByText('Classic Champagne Vinaigrette', { exact: true })).toBeVisible();
  const storedPhoto = await prisma.recipe.findFirstOrThrow({ where: { name: 'Desktop upload' } });
  assert.deepEqual(storedPhoto.imageBytes, new Uint8Array(photo));
  await desktop.close();
  await viewer.close();
  const exit = once(app!, 'exit');
  app!.kill('SIGTERM');
  await exit;
  await startApp();
  const returnedReader = await browser.newContext({ reducedMotion: 'reduce' });
  const returnedChart = await returnedReader.newPage();
  await signIn(returnedChart, 'viewer@example.test');
  await returnedChart.goto(base + '/allergen-chart');
  await expect(returnedChart.locator('.allergen-screen .allergen-dish')).toHaveCount(64);
  await expect(returnedChart.locator('#main-content').getByText(`Published version ${newPublication.revision}`, { exact: false }).filter({ visible: true })).toBeVisible();
  await expect(returnedChart.locator('.allergen-screen').getByRole('img', { name: 'Handwritten signature of Alex Chef' })).toBeVisible();
  await returnedChart.goto(base + '/noticeboard');
  await expect(returnedChart.locator('#main-content').getByRole('heading', { name: 'Sunday service briefing' })).toBeVisible();
  await expect(returnedChart.locator('#main-content').getByRole('button', { name: 'Acknowledge' })).toBeVisible();
  await returnedReader.close();
  const afterCleanup = await browser.newContext({ reducedMotion: 'reduce' });
  await signIn(await afterCleanup.newPage(), 'sam@example.test', replacement);
  await afterCleanup.close();
  assert.deepEqual(errors, []);
  console.log('PASS: Noticeboard live publishing, drafts, file access, receipts and history; allergen import, permissions, review, pagination export and publish; recipe feedback workflow and recipe lifecycle, desktop and emulated mobile photo uploads, account lifecycle and reset, role settings, isolation, manifest and simulated standalone launch, cache headers, retired routes, logout and native PostgreSQL cleanup rehearsal.');
  console.log('Screenshots: ' + review);
} finally {
  await safari?.close();
  await browser?.close();
  app?.kill('SIGTERM');
  await prisma.$disconnect();
  if (process.env.DATABASE_URL === url) {
    const { db } = await import('../src/lib/db');
    await db().$disconnect();
  }
  await pool.end();
  if (started) await exec('pg_ctl', ['-D', cluster, '-m', 'fast', '-w', 'stop']);
  await rm(root, { recursive: true, force: true });
}
