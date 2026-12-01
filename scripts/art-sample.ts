/* Phase-1 style sample: three flagship species side-by-side in one 390px PNG.
   Usage: cd client && bun ../scripts/art-sample.ts <outPng> [slug slug slug] */
import { writeFileSync } from 'fs';
import { composePet } from '../client/src/pet/compose';

const out = process.argv[2] ?? '/home/workspace/kids-chore-chart-fleet/reports/art-sample-pets.png';
const slugs = process.argv.slice(3);
const picks = slugs.length ? slugs : ['sloth', 'hamster', 'dragon'];

const cell = (slug: string): string => {
  const svg = composePet({ speciesSlug: slug, stage: 'adult', uid: `sample-${slug}`, mood: 'idle', showHouse: false }).svg;
  return `<figure><div class="art">${svg}</div><figcaption>${slug}</figcaption></figure>`;
};

const html =
  `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#FFF7F0;font-family:ui-rounded,system-ui,sans-serif}
.row{display:flex;width:390px}
figure{margin:0;flex:1;text-align:center}
.art{width:126px;height:126px}.art svg{width:100%;height:100%;display:block}
figcaption{font-size:11px;color:#241533;padding:2px 0 4px}
</style></head><body><div class="row">${picks.map(cell).join('')}</div></body></html>`;

writeFileSync('/tmp/art-sample.html', html);
console.log('wrote /tmp/art-sample.html');
