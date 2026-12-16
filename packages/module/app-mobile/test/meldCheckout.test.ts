import { firstValueFrom } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createMeldCheckout } from '../src/pages/BuySheet/meldCheckout';

const endpoint = 'https://meld.invalid/buy/checkout';
const checkout = async () =>
  firstValueFrom(createMeldCheckout(endpoint, 'BTC', 'bc1-test'));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Meld checkout', () => {
  it.each(['meldcrypto.com', 'sb.meldcrypto.com'])(
    'posts only the asset and receiving address and accepts %s',
    async host => {
      const widgetUrl = `https://${host}?session=fixture`;
      const fetch = vi.fn().mockResolvedValue(Response.json({ widgetUrl }));
      vi.stubGlobal('fetch', fetch);
      await expect(checkout()).resolves.toBe(new URL(widgetUrl).href);
      expect(fetch).toHaveBeenCalledWith(
        endpoint,
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'omit',
          redirect: 'error',
          body: JSON.stringify({ asset: 'BTC', address: 'bc1-test' }),
        }),
      );
    },
  );

  it.each([
    null,
    {},
    { widgetUrl: 1 },
    { widgetUrl: 'bad url' },
    { widgetUrl: 'http://meldcrypto.com' },
    { widgetUrl: 'blob:https://meldcrypto.com/id' },
    { widgetUrl: 'https://meldcrypto.com.attacker.invalid' },
    { widgetUrl: 'https://other.meldcrypto.com' },
    { widgetUrl: 'https://user@meldcrypto.com' },
    { widgetUrl: 'https://sb.meldcrypto.com:8443' },
  ])('rejects a missing or untrusted widget URL (%j)', async body => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body)));
    await expect(checkout()).rejects.toThrow();
  });

  it.each([
    new Response(null, { status: 503 }),
    new Response('invalid json'),
    {
      ok: true,
      redirected: true,
      json: () => ({ widgetUrl: 'https://meldcrypto.com' }),
    },
  ])('rejects service failures including redirects', async response => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    await expect(checkout()).rejects.toThrow();
  });

  it('aborts even when the response body stalls', async () => {
    vi.useFakeTimers();
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(new Response(new ReadableStream()));
    vi.stubGlobal('fetch', fetch);
    const result = expect(checkout()).rejects.toThrow(/timeout/i);
    await vi.advanceTimersByTimeAsync(20_000);
    await result;
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });
});
