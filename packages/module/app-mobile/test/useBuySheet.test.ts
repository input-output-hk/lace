/** @vitest-environment jsdom */
import { openUrl } from '@lace-lib/ui-toolkit';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { Platform } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBuySheet } from '../src/pages/BuySheet/useBuySheet';

const ada = {
  accountId: 'ada',
  walletId: 'one',
  networkType: 'mainnet',
  blockchainName: 'Cardano',
  metadata: { name: 'Cardano #0' },
};
const btc = {
  ...ada,
  accountId: 'btc',
  walletId: 'two',
  blockchainName: 'Bitcoin',
  metadata: { name: 'Bitcoin #0' },
};
const provider = { name: 'Meld', url: 'https://meld.invalid/buy/checkout' };
const widgetUrl = 'https://sb.meldcrypto.com/?session=fixture';
const state = {
  accounts: [ada, btc],
  active: 'ada',
  enabled: true,
  address: 'addr1-test',
};
const addresses = (id: string) => {
  const account = state.accounts.find(item => item.accountId === id);
  if (!account) return [];
  const address =
    id === 'btc'
      ? 'bc1-test'
      : id === 'other-ada'
      ? 'addr1-other'
      : state.address;
  return [{ ...account, address }];
};
const store = { getState: () => state };
const trackEvent = vi.fn();

vi.mock('@lace-contract/analytics', () => ({
  useAnalytics: () => ({ trackEvent }),
}));
vi.mock('@lace-contract/app', () => ({
  useBuyProvider: () => provider,
  useUICustomisation: () => [undefined],
}));
vi.mock('@lace-contract/i18n', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('@lace-contract/network', () => ({
  FeatureIds: { BUY_FLOW: 'BUY_FLOW' },
}));
vi.mock('@lace-contract/module', () => ({
  loadedSelectors: {
    network: { selectIsFeatureAvailable: () => state.enabled },
    addresses: { selectByAccountId: (_: unknown, id: string) => addresses(id) },
    wallets: {
      selectActiveAccountContext: () => ({ accountId: state.active }),
      selectActiveNetworkAccounts: () => state.accounts,
    },
  },
}));
vi.mock('@lace-contract/wallet-repo', () => ({ AccountId: String }));
vi.mock('react-redux', () => ({ useStore: () => store }));
vi.mock('react-native', () => ({
  Platform: { OS: 'web' },
  Alert: { alert: vi.fn() },
}));
vi.mock('@lace-lib/ui-toolkit', () => ({ openUrl: vi.fn() }));
vi.mock('@lace-lib/util-render', () => ({ formatAmountToLocale: vi.fn() }));
vi.mock('../src/hooks', () => ({
  useLaceSelector: (key: string, id: string) => {
    switch (key) {
      case 'network.selectIsFeatureAvailable':
        return id === 'BUY_FLOW' && state.enabled;
      case 'wallets.selectActiveAccountContext':
        return {
          accountId: state.active,
          walletId: state.active === 'ada' ? 'one' : 'two',
        };
      case 'wallets.selectActiveNetworkAccounts':
        return state.accounts;
      case 'wallets.selectActiveNetworkWallets':
        return [
          { walletId: 'one', metadata: { name: 'First' } },
          { walletId: 'two', metadata: { name: 'Second' } },
        ];
      case 'addresses.selectByAccountId':
        return addresses(id);
      default:
        return [];
    }
  },
}));

const events = new Map<string, () => void>();
const navigation = {
  isFocused: () => true,
  goBack: vi.fn(),
  addListener: (event: string, listener: () => void) => {
    events.set(event, listener);
    return () => events.delete(event);
  },
};
const render = (accountId?: string) =>
  renderHook(() =>
    useBuySheet({
      navigation,
      route: { key: 'test', params: { accountId, source: 'account' } },
    } as unknown as Parameters<typeof useBuySheet>[0]),
  );
const tab = {
  opener: window as Window | null,
  location: { replace: vi.fn() },
  close: vi.fn(),
};
const fetch = vi.fn<typeof globalThis.fetch>();
beforeEach(() => {
  vi.clearAllMocks();
  events.clear();
  Object.assign(state, {
    accounts: [ada, btc],
    active: 'ada',
    enabled: true,
    address: 'addr1-test',
  });
  Object.assign(Platform, { OS: 'web' });
  tab.opener = window;
  vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
  vi.stubGlobal('fetch', fetch.mockResolvedValue(Response.json({ widgetUrl })));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Buy sheet', () => {
  it('keeps a manual destination when the active account changes outside Buy', () => {
    const { result, rerender } = render();
    act(() => {
      result.current.handleAccountSelection(1);
    });
    state.accounts = [...state.accounts, { ...ada, accountId: 'other-ada' }];
    state.active = 'other-ada';
    rerender();
    expect(result.current.accountId).toBe('btc');
  });

  it('blocks checkout when the default destination is removed and the wallet selects another account', () => {
    const { result, rerender } = render();
    state.accounts = [btc];
    state.active = 'btc';
    rerender();
    expect(result.current.isDisabled).toBe(true);
    act(result.current.startCheckout);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('honours the route account across reordering and submits a single BTC request on a double tap', async () => {
    const { result, rerender } = render('btc');
    state.accounts = [btc, ada];
    rerender();
    expect(result.current.accountName).toBe('Second · Bitcoin #0');
    act(() => {
      result.current.startCheckout();
      result.current.startCheckout();
    });
    expect(window.open).toHaveBeenCalledTimes(1);
    expect(tab.opener).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1]?.body).toBe(
      JSON.stringify({
        asset: 'BTC',
        address: 'bc1-test',
      }),
    );
    await waitFor(() => {
      expect(tab.location.replace).toHaveBeenCalledWith(widgetUrl);
    });
    expect(tab.close).not.toHaveBeenCalled();
    expect(trackEvent.mock.calls).toEqual([
      ['portfolio | buy | press', { source: 'account' }],
      ['buy | meld checkout | press', { blockchain: 'Bitcoin' }],
    ]);
  });

  it('keeps the selected wallet when both have a Cardano #0', async () => {
    state.accounts = [ada, { ...ada, accountId: 'other-ada', walletId: 'two' }];
    const { result } = render('other-ada');
    expect(result.current.accountName).toBe('Second · Cardano #0');
    act(result.current.startCheckout);
    expect(fetch.mock.calls[0][1]?.body).toBe(
      JSON.stringify({
        asset: 'ADA',
        address: 'addr1-other',
      }),
    );
    await waitFor(() => {
      expect(tab.location.replace).toHaveBeenCalledWith(widgetUrl);
    });
  });

  it('lists the active wallet first for Portfolio and uses its account by default', () => {
    state.active = 'btc';
    const { result } = render();
    expect(result.current.dropdownItems.map(item => item.id)).toEqual([
      'btc',
      'ada',
    ]);
    expect(result.current.accountId).toBe('btc');
  });

  it('never falls back to a different destination when an account disappears or is unsupported', () => {
    state.accounts = [
      ada,
      { ...btc, networkType: 'testnet' },
      { ...btc, accountId: 'midnight', blockchainName: 'Midnight' },
    ];
    const { result } = render('btc');
    expect(result.current.dropdownItems.map(item => item.id)).toEqual(['ada']);
    expect(result.current.isDisabled).toBe(true);
    act(result.current.startCheckout);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('refuses a stale footer callback and aborts the previous request when the selection changes', () => {
    fetch.mockReturnValueOnce(new Promise(() => {}));
    const { result } = render();
    const submit = result.current.startCheckout;
    act(submit);
    expect(fetch.mock.calls[0][1]?.body).toBe(
      JSON.stringify({
        asset: 'ADA',
        address: state.address,
      }),
    );
    act(() => {
      result.current.handleAccountSelection(1);
    });
    act(submit);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(tab.close).toHaveBeenCalledOnce();
    expect(result.current.isLoading).toBe(false);
  });

  it.each(['disabled', 'address', 'active', 'unmount', 'dismiss'])(
    'cancels the request on %s',
    change => {
      fetch.mockReturnValueOnce(new Promise(() => {}));
      const { result, rerender, unmount } = render();
      act(result.current.startCheckout);
      if (change === 'disabled') state.enabled = false;
      if (change === 'address') state.address = '';
      if (change === 'active') state.active = 'btc';
      if (change === 'unmount') unmount();
      else if (change === 'dismiss')
        act(() => events.get('sheetWillDismiss')?.());
      else rerender();
      expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
      expect(tab.close).toHaveBeenCalledOnce();
      expect(tab.location.replace).not.toHaveBeenCalled();
    },
  );

  it('allows retry after a blocked popup or a service error', async () => {
    vi.mocked(window.open).mockReturnValueOnce(null);
    const { result } = render();
    act(result.current.startCheckout);
    expect(result.current.status).toBe('v2.buy-flow.checkout-unavailable');
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockRejectedValueOnce(new Error('offline'));
    act(result.current.startCheckout);
    await waitFor(() => {
      expect(tab.close).toHaveBeenCalledOnce();
    });
    act(result.current.startCheckout);
    await waitFor(() => {
      expect(tab.location.replace).toHaveBeenCalledWith(widgetUrl);
    });
  });

  it.each([true, false])(
    'opens a native widget only after dismissal when still enabled (%s)',
    async enabled => {
      Object.assign(Platform, { OS: 'android' });
      const { result } = render();
      act(result.current.startCheckout);
      await waitFor(() => {
        expect(navigation.goBack).toHaveBeenCalledOnce();
      });
      expect(openUrl).not.toHaveBeenCalled();
      state.enabled = enabled;
      act(() => events.get('sheetDidDismiss')?.());
      expect(openUrl).toHaveBeenCalledTimes(enabled ? 1 : 0);
      if (enabled)
        expect(openUrl).toHaveBeenCalledWith(
          expect.objectContaining({ url: widgetUrl }),
        );
      expect(window.open).not.toHaveBeenCalled();
    },
  );
});
