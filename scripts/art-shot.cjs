/* Screenshot helper for the art gallery contact sheet. */
const { chromium } = require('/home/workspace/Projects/omniroute/node_modules/playwright');
const fs = require('fs');
(async () => {
  const dir = process.argv[2] || '/home/workspace/kids-chore-chart-fleet/reports/screens-art';
  const name = process.argv[3] || 'gallery';
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1600, height: 1100 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  await pg.goto('file://' + dir + '/gallery.html');
  await pg.waitForTimeout(350);
  await pg.screenshot({ path: dir + '/' + name + '.png', fullPage: true });
  await b.close();
  console.log('shot ok', dir + '/' + name + '.png', fs.statSync(dir + '/' + name + '.png').size);
})();
