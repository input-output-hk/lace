import { useAnalytics } from '@lace-contract/analytics';
import { useBuyProvider, useUICustomisation } from '@lace-contract/app';
import { useTranslation } from '@lace-contract/i18n';
import { FeatureIds } from '@lace-contract/network';
import { AccountId } from '@lace-contract/wallet-repo';
import { formatAmountToLocale } from '@lace-lib/util-render';
import { useCallback, useMemo, useState, useEffect, useRef } from 'react';

import { useLaceSelector } from '../../hooks';

import { useCheckout } from './useCheckout';

import type { AnyAccount } from '@lace-contract/wallet-repo';
import type { SheetRoutes, SheetScreenProps } from '@lace-lib/navigation';

export const useBuySheet = ({
  navigation,
  route,
}: SheetScreenProps<SheetRoutes.Buy>) => {
  const { t } = useTranslation();
  const { trackEvent } = useAnalytics();
  const isBuyAvailable = useLaceSelector(
    'network.selectIsFeatureAvailable',
    FeatureIds.BUY_FLOW,
  );
  const configuredProvider = useBuyProvider();
  const provider = isBuyAvailable ? configuredProvider : undefined;
  const trackedRoute = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (provider && trackedRoute.current !== route.key) {
      trackedRoute.current = route.key;
      trackEvent('portfolio | buy | press', {
        source: route.params?.source ?? 'menu',
      });
    }
  }, [provider, route.key, route.params?.source, trackEvent]);
  const routeAccountId = route.params?.accountId;
  const networkAccounts = useLaceSelector(
    'wallets.selectActiveNetworkAccounts',
  );
  const active = useLaceSelector('wallets.selectActiveAccountContext');
  const activeAccountId = active?.accountId;
  const activeWalletId = active?.walletId;
  const wallets = useLaceSelector('wallets.selectActiveNetworkWallets');

  const accounts = useMemo(
    () =>
      networkAccounts
        .filter(
          account =>
            account.networkType === 'mainnet' &&
            (account.blockchainName === 'Cardano' ||
              account.blockchainName === 'Bitcoin'),
        )
        .sort(
          (a, b) =>
            Number(b.walletId === activeWalletId) -
            Number(a.walletId === activeWalletId),
        ),
    [networkAccounts, activeWalletId],
  );

  // A wallet change can replace the active account while this sheet is open.
  const initialId = routeAccountId ?? activeAccountId ?? accounts[0]?.accountId;
  const [pickedId, setPickedId] = useState(initialId);
  useEffect(() => {
    setPickedId(current => routeAccountId ?? current ?? initialId);
  }, [routeAccountId, initialId]);
  const selectedAccount = accounts.find(
    account => account.accountId === pickedId,
  );
  const accountId = selectedAccount?.accountId;
  const blockchain = selectedAccount?.blockchainName;
  const asset =
    blockchain === 'Cardano'
      ? 'ADA'
      : blockchain === 'Bitcoin'
      ? 'BTC'
      : undefined;

  const [sendFlowSheetCustomisation] = useUICustomisation(
    'addons.loadSendFlowSheetUICustomisations',
    { blockchainOfTheTransaction: blockchain ?? 'Cardano' },
  );
  const nativeTokenInfo = useMemo(
    () =>
      sendFlowSheetCustomisation?.nativeTokenInfo?.({ networkType: 'mainnet' }),
    [sendFlowSheetCustomisation],
  );

  const receive = useLaceSelector(
    'addresses.selectByAccountId',
    accountId ?? AccountId(''),
  )[0];
  const address =
    receive?.blockchainName === blockchain && receive?.accountId === accountId
      ? receive?.address
      : undefined;
  const accountTokens = useLaceSelector(
    'tokens.selectAggregatedFungibleTokensByAccountId',
    accountId ?? '',
  );

  const getAccountName = useCallback(
    (account: AnyAccount): string => {
      const name =
        account.metadata.name || t('v2.generic.account.default-name');
      const wallet =
        wallets.length > 1 &&
        wallets.find(item => item.walletId === account.walletId);
      return wallet ? `${wallet.metadata.name} · ${name}` : name;
    },
    [t, wallets],
  );
  const accountName = selectedAccount
    ? getAccountName(selectedAccount)
    : t('v2.generic.account.select');

  const dropdownItems = useMemo(
    () =>
      accounts.length > 0
        ? accounts.map(account => {
            const text = getAccountName(account);
            return {
              id: account.accountId,
              text,
              avatar: { fallback: text.substring(0, 2).toUpperCase() },
            };
          })
        : [
            {
              id: 'no-accounts',
              text: t('v2.buy-flow.no-accounts'),
              avatar: { fallback: t('v2.buy-flow.no-accounts-fallback') },
            },
          ],
    [accounts, getAccountName, t],
  );

  const actionText = useMemo(() => {
    if (!asset || nativeTokenInfo?.displayShortName !== asset) return '';
    const nativeToken = accountTokens.find(
      token => token.tokenId === nativeTokenInfo.tokenId,
    );
    if (!nativeToken) return '';
    const formatted = formatAmountToLocale(
      nativeToken.available.toString(),
      nativeToken.decimals ?? nativeTokenInfo.decimals,
    );
    return `${formatted} ${asset}`;
  }, [asset, accountTokens, nativeTokenInfo]);

  const { startCheckout, isLoading, hasFailed } = useCheckout({
    navigation,
    provider,
    accountId,
    activeAccountId,
    asset,
    address,
    openError: t('v2.buy-flow.open-checkout-error', {
      provider: provider?.name,
    }),
  });
  const handleAccountSelection = useCallback(
    (index: number) => {
      const account = accounts[index];
      if (account) setPickedId(account.accountId);
    },
    [accounts],
  );

  return {
    provider: provider?.name,
    accountId,
    accountName,
    dropdownItems,
    actionText,
    startCheckout,
    isLoading,
    isDisabled: !provider || !asset || !address || isLoading,
    status: hasFailed
      ? t('v2.buy-flow.checkout-unavailable')
      : !asset || !address
      ? t('v2.buy-flow.select-mainnet-account')
      : undefined,
    handleAccountSelection,
    t,
  };
};
