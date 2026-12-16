import { timeout } from 'rxjs';
import { fromFetch } from 'rxjs/fetch';

export const createMeldCheckout = (
  endpoint: string,
  asset: 'ADA' | 'BTC',
  address: string,
) =>
  fromFetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    body: JSON.stringify({ asset, address }),
    selector: async response => {
      if (!response.ok || response.redirected)
        throw new Error('Checkout failed');
      const body: unknown = await response.json();
      if (
        !body ||
        typeof body !== 'object' ||
        !('widgetUrl' in body) ||
        typeof body.widgetUrl !== 'string'
      )
        throw new Error('Missing checkout URL');
      const url = new URL(body.widgetUrl);
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        !['https://meldcrypto.com', 'https://sb.meldcrypto.com'].includes(
          url.origin,
        )
      )
        throw new Error('Invalid checkout URL');
      return url.href;
    },
  }).pipe(timeout(20_000));
