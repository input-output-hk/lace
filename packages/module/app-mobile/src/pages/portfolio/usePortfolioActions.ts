import { useAnalytics } from '@lace-contract/analytics';
import { FeatureIds } from '@lace-contract/network';
import {
  NavigationControls,
  SheetRoutes,
  StackRoutes,
  TabRoutes,
  useNavigation,
} from '@lace-lib/navigation';
import { useMemo } from 'react';

import { useLaceSelector } from '../../hooks';

import type { AccountId } from '@lace-contract/wallet-repo';

export interface PortfolioActionsResult {
  onBuyPress: (() => void) | undefined;
  onAccountBuyPress?: (accountId: AccountId) => void;
  onSendPress: () => void;
  onReceivePress: () => void;
  onAccountReceivePress: (accountId: AccountId) => void;
  onAccountsPress: () => void;
}

interface UsePortfolioActionsReturn {
  portfolioActions: PortfolioActionsResult;
  createSendAction: (accountId: AccountId) => () => void;
  createAccountsAction: () => () => void;
}

export const usePortfolioActions = (): UsePortfolioActionsReturn => {
  const navigation = useNavigation();
  const isBuyAvailable = useLaceSelector(
    'network.selectIsFeatureAvailable',
    FeatureIds.BUY_FLOW,
  );

  const isSwapAvailable = useLaceSelector(
    'network.selectIsFeatureAvailable',
    FeatureIds.SWAP_CENTER,
  );

  const { trackEvent } = useAnalytics();

  const portfolioActions = useMemo<PortfolioActionsResult>(() => {
    const buy = (accountId?: AccountId) => {
      if (!navigation.isFocused()) return;
      NavigationControls.navigate(SheetRoutes.Buy, {
        accountId,
        source: accountId ? 'account' : 'portfolio',
      });
    };
    const receive = (accountId?: AccountId) => {
      if (!navigation.isFocused()) return;
      trackEvent('portfolio | receive | press');
      NavigationControls.navigate(SheetRoutes.Receive, { accountId });
    };
    return {
      onBuyPress: isBuyAvailable
        ? () => {
            buy();
          }
        : undefined,
      onAccountBuyPress: isBuyAvailable ? buy : undefined,
      onSendPress: () => {
        trackEvent('portfolio | send | press');
        NavigationControls.navigate(SheetRoutes.Send);
      },
      onReceivePress: () => {
        receive();
      },
      onAccountReceivePress: receive,
      onAccountsPress: () => {
        trackEvent('portfolio | view accounts | press');
        NavigationControls.navigate(StackRoutes.Home, {
          screen: TabRoutes.AccountCenter,
        });
      },
      onSwapPress: isSwapAvailable
        ? () => {
            NavigationControls.navigate(StackRoutes.Home, {
              screen: TabRoutes.Swaps,
            });
          }
        : undefined,
    };
  }, [isBuyAvailable, isSwapAvailable, navigation, trackEvent]);

  const createSendAction = useMemo(
    () => (accountId: AccountId) => () => {
      trackEvent('portfolio | send | press');
      NavigationControls.navigate(SheetRoutes.Send, {
        accountId,
      });
    },
    [trackEvent],
  );

  const createAccountsAction = useMemo(
    () => () => () => {
      trackEvent('portfolio | view accounts | press');
      NavigationControls.navigate(StackRoutes.Home, {
        screen: TabRoutes.AccountCenter,
      });
    },
    [trackEvent],
  );

  return {
    portfolioActions,
    createSendAction,
    createAccountsAction,
  };
};
