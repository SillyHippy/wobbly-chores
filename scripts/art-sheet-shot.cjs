/* Screenshot a focused art sheet. */
const { chromium } = require('/home/workspace/Projects/omniroute/node_modules/playwright');
(async () => {
  const dir = process.argv[2];
  const name = process.argv[3];
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  await pg.goto('file://' + dir + '/' + name + '.html');
  await pg.waitForTimeout(300);
  await pg.screenshot({ path: dir + '/' + name + '.png', fullPage: true });
  await b.close();
  console.log('shot', dir + '/' + name + '.png');
})();
