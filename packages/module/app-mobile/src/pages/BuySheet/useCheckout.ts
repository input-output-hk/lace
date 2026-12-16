import { useAnalytics } from '@lace-contract/analytics';
import { loadedSelectors } from '@lace-contract/module';
import { FeatureIds } from '@lace-contract/network';
import { openUrl } from '@lace-lib/ui-toolkit';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { useStore } from 'react-redux';
import { Subscription } from 'rxjs';

import { createMeldCheckout } from './meldCheckout';

import type { Selectors } from '../../index';
import type { AppConfig, State } from '@lace-contract/module';
import type { AccountId } from '@lace-contract/wallet-repo';
import type { SheetRoutes, SheetScreenProps } from '@lace-lib/navigation';

type Checkout = {
  navigation: SheetScreenProps<SheetRoutes.Buy>['navigation'];
  provider: AppConfig['buyProvider'];
  accountId?: AccountId;
  activeAccountId?: AccountId;
  asset?: 'ADA' | 'BTC';
  address?: string;
  openError: string;
};

export const useCheckout = ({
  navigation,
  provider,
  accountId,
  activeAccountId,
  asset,
  address,
  openError,
}: Checkout) => {
  const store = useStore<State>();
  const { trackEvent } = useAnalytics();
  const [isLoading, setLoading] = useState(false);
  const [hasFailed, setFailed] = useState(false);
  const pending = useRef<Subscription | undefined>(undefined);
  const selected = useRef(accountId);

  useLayoutEffect(() => {
    selected.current = accountId;
    setLoading(false);
    setFailed(false);
    return () => {
      selected.current = undefined;
      pending.current?.unsubscribe();
      pending.current = undefined;
    };
  }, [provider, accountId, activeAccountId, asset, address]);

  const startCheckout = useCallback(() => {
    if (!provider || !accountId || !asset || !address || pending.current)
      return;

    // The navigation-owned footer can outlive the render that supplied it.
    const isCurrent = () => {
      const state = store.getState();
      const { network, wallets, addresses } = loadedSelectors as Selectors;
      return (
        selected.current === accountId &&
        network.selectIsFeatureAvailable(state, FeatureIds.BUY_FLOW) &&
        wallets.selectActiveAccountContext(state)?.accountId ===
          activeAccountId &&
        wallets
          .selectActiveNetworkAccounts(state)
          .some(
            account =>
              account.accountId === accountId &&
              account.networkType === 'mainnet' &&
              account.blockchainName ===
                (asset === 'ADA' ? 'Cardano' : 'Bitcoin'),
          ) &&
        addresses.selectByAccountId(state, accountId)[0]?.address === address
      );
    };
    if (!navigation.isFocused() || !isCurrent()) return;

    if (provider.name === 'Banxa') {
      const params = new URLSearchParams({
        coinType: asset,
        walletAddress: address,
      });
      void openUrl({
        url: `${provider.url}?${params.toString()}`,
        onError: () => {
          Alert.alert(openError);
        },
      });
      return;
    }

    const request = new Subscription();
    const trackCheckout = () =>
      trackEvent('buy | meld checkout | press', {
        blockchain: asset === 'ADA' ? 'Cardano' : 'Bitcoin',
      });
    pending.current = request;
    let tab: Window | null = null;
    const finish = (error = false) => {
      request.unsubscribe();
      pending.current = undefined;
      setLoading(false);
      setFailed(error);
    };
    setLoading(true);
    setFailed(false);
    try {
      if (Platform.OS === 'web') {
        // Reserve the tab while the click still carries user activation.
        tab = window.open('about:blank', '_blank');
        if (!tab) throw new Error('Popup blocked');
        request.add(() => tab?.close());
        tab.opener = null;
      }
      const cancel = navigation.addListener('sheetWillDismiss', () => {
        finish();
      });
      request.add(cancel);
      request.add(
        createMeldCheckout(provider.url, asset, address).subscribe({
          next: url => {
            if (!navigation.isFocused() || !isCurrent()) {
              finish();
              return;
            }
            if (tab) {
              try {
                if (tab.closed) throw new Error('Popup closed');
                tab.location.replace(url);
                tab = null;
                trackCheckout();
                finish();
              } catch {
                finish(true);
              }
              return;
            }

            // iOS can drop an external URL opened over a presented native sheet.
            cancel();
            request.add(
              navigation.addListener('sheetDidDismiss', () => {
                if (isCurrent()) {
                  trackCheckout();
                  void openUrl({
                    url,
                    onError: () => {
                      Alert.alert(openError);
                    },
                  });
                }
                finish();
              }),
            );
            navigation.goBack();
          },
          error: () => {
            finish(true);
          },
        }),
      );
    } catch {
      finish(true);
    }
  }, [
    provider,
    accountId,
    asset,
    address,
    activeAccountId,
    store,
    navigation,
    openError,
    trackEvent,
  ]);

  return { startCheckout, isLoading, hasFailed };
};
