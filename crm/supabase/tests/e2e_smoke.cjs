const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('ok -', m); };
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  async function login(email) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? (d.message().includes('lost') ? 'Went with in-house hire' : '') : undefined));
    await page.goto('http://localhost:5173/');
    await page.fill('input[type=email]', email);
    await page.fill('input[type=password]', 'password');
    await page.click('button[type=submit]');
    await page.waitForSelector('text=Pipeline');
    return page;
  }
  // Admin
  let p = await login('quewan@example.test');
  await p.waitForSelector('.deal');
  assert(await p.locator('.deal').count() === 4, 'admin sees 4 open+won deals across clients');
  await p.screenshot({ path: '/tmp/shots/admin-pipeline.png' });
  // move Peak Fitness to negotiation
  const card = p.locator('.deal', { hasText: 'Peak Fitness retainer' });
  await card.locator('select').selectOption('negotiation');
  await p.waitForTimeout(600);
  assert(await p.locator('.column', { hasText: 'Negotiation' }).locator('.deal', { hasText: 'Peak Fitness' }).count() === 1, 'stage move works');
  // add prospect
  await p.click('text=Prospects'); await p.click('button:has-text("Add prospect")');
  await p.fill('form >> text=Company name >> input', 'Lumen Dental');
  await p.click('button[type=submit]:has-text("Add prospect")');
  await p.waitForSelector('a:has-text("Lumen Dental")');
  assert(await p.locator('tr', { hasText: 'Lumen Dental' }).locator('text=No outreach logged').count() === 1, 'new prospect unregistered');
  await p.click('a:has-text("Lumen Dental")');
  await p.fill('textarea[required]', 'Cold email sent');
  await p.click('button:has-text("Log activity")');
  await p.waitForSelector('td:has-text("Cold email sent")');
  await p.waitForTimeout(500);
  assert(!(await p.locator('text=not yet (no outreach logged)').count()), 'registration set from first outreach');
  // record payment
  await p.goto('http://localhost:5173/pipeline'); await p.click('a:has-text("Acme Kitchens retainer")');
  await p.waitForSelector('text=Retainer payments');
  await p.fill('input[type=month]', '2027-01');
  await p.locator('form', { hasText: 'Record payment' }).locator('input[type=date]').fill('2027-01-04');
  await p.click('button:has-text("Record payment")');
  await p.waitForSelector('td:has-text("Jan 2027")');
  assert(await p.locator('tbody tr', { hasText: 'Jan 2027' }).locator('text=£700.00').count() === 1, '20% commission on £3,500');
  await p.screenshot({ path: '/tmp/shots/admin-deal.png', fullPage: true });
  await p.click('text=Commissions'); await p.waitForSelector('table');
  await p.screenshot({ path: '/tmp/shots/admin-commissions.png', fullPage: true });
  await p.click('text=Prospects'); await p.waitForSelector('table');
  await p.screenshot({ path: '/tmp/shots/admin-prospects.png', fullPage: true });

  // Founder (view only)
  p = await login('founder@northstar.test');
  await p.waitForSelector('.deal');
  assert(await p.locator('text=View only').count() === 1, 'founder sees view-only label');
  assert(await p.locator('.deal').count() === 3, 'founder sees only own 3 deals');
  assert(await p.locator('button:has-text("New deal")').count() === 0, 'no New deal button');
  assert(await p.locator('.deal select').count() === 0, 'no stage dropdowns');
  assert(await p.locator('nav >> text=Users').count() === 0, 'no Users page');
  await p.screenshot({ path: '/tmp/shots/founder-pipeline.png' });
  await p.click('text=Commissions'); await p.waitForSelector('table');
  assert(await p.locator('text=Mark paid').count() === 0, 'founder cannot mark paid');
  await p.screenshot({ path: '/tmp/shots/founder-commissions.png' });
  // Other founder cannot see Northstar
  p = await login('founder@brightclick.test');
  await p.waitForSelector('.deal');
  assert(await p.locator('.deal').count() === 1, 'brightclick founder sees 1 deal');
  assert(errors.length === 0, 'no page errors ' + errors.join('; '));
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
