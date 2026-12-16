import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { URL } from 'node:url';

import { afterEach, expect, it, vi } from 'vitest';

const { transformManifest } = createRequire(import.meta.url)(
  '../../webpack/webpack-utils.js',
);
const manifest = readFileSync(
  new URL('../../assets/manifest.json', import.meta.url),
);
const productionCsp = (): string =>
  JSON.parse(transformManifest(manifest, 'production')).content_security_policy
    .extension_pages;

afterEach(() => vi.unstubAllEnvs());

it('allows only the configured checkout origin in connect-src', () => {
  vi.stubEnv('MELD_CHECKOUT_URL', 'https://meld.invalid/buy/checkout');
  const csp = productionCsp();
  expect(csp).toMatch(/connect-src[^;]* https:\/\/meld\.invalid[ ;]/);
  expect(csp).not.toContain('$MELD_CHECKOUT_ORIGIN');
  expect(csp).not.toContain('/buy/checkout');
});

it('omits a blank checkout origin and rejects insecure configuration', () => {
  vi.stubEnv('MELD_CHECKOUT_URL', '');
  expect(productionCsp()).not.toMatch(/meld\.invalid|\$MELD_CHECKOUT_ORIGIN/);
  vi.stubEnv('MELD_CHECKOUT_URL', 'http://meld.invalid/buy/checkout');
  expect(productionCsp).toThrow('MELD_CHECKOUT_URL');
});
