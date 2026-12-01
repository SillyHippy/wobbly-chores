import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = readFileSync(join(import.meta.dir, 'pet/PetStage.tsx'), 'utf8');

describe('pet spin front/back opacity', () => {
  test('only species with an actual back view crossfade away from the front', () => {
    expect(source).toContain('.kc-ps__side--front { opacity: 1; }');
    expect(source).toContain('.kc-ps--turn .kc-ps__side--front { opacity: var(--kc-yaw-front, 1); }');
    expect(source).toContain('.kc-ps--turn .kc-ps__side--back { opacity: var(--kc-yaw-back, 0);');
  });
});
