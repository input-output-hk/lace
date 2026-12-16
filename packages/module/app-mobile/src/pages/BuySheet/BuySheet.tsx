import type { ImageSourcePropType } from 'react-native';

import { type SheetScreenProps, useFocusEffect } from '@lace-lib/navigation';
import {
  AccountSecurityAlertInline,
  BuySheet as BuySheetTemplate,
  openUrl,
  Sheet,
  Text,
  useTheme,
} from '@lace-lib/ui-toolkit';
import React, { useCallback, useEffect } from 'react';
import { Alert, Image, StyleSheet } from 'react-native';

import meldBlack from '../../assets/meld-black.png';
import meldWhite from '../../assets/meld-white.png';

import { useBuySheet } from './useBuySheet';

import type { SheetRoutes } from '@lace-lib/navigation';

export const BuySheet = (props: SheetScreenProps<SheetRoutes.Buy>) => {
  const { theme } = useTheme();
  const { navigation } = props;
  const {
    accountName,
    accountId,
    provider,
    dropdownItems,
    actionText,
    startCheckout,
    isDisabled,
    isLoading,
    status,
    handleAccountSelection,
    t,
  } = useBuySheet(props);
  const heading = t('v2.buy-flow.heading.provider', { provider });
  const buttonLabel = t('v2.buy-flow.button');

  useFocusEffect(
    useCallback(() => {
      if (!provider) navigation.goBack();
    }, [provider, navigation]),
  );

  useEffect(() => {
    navigation.setOptions({
      header: <Sheet.Header title={heading} testID="buy-sheet-header" />,
    });
  }, [navigation, heading]);

  useEffect(() => {
    navigation.setOptions({
      footer: provider ? (
        <Sheet.Footer
          primaryButton={{
            label: buttonLabel,
            onPress: startCheckout,
            disabled: isDisabled,
            loading: isLoading,
            preIconName: 'Link',
            iconColor: theme.brand.white,
            testID: 'fund-my-wallet-button',
          }}
        />
      ) : (
        <React.Fragment />
      ),
    });
  }, [
    navigation,
    provider,
    buttonLabel,
    startCheckout,
    isDisabled,
    isLoading,
    theme.brand.white,
  ]);

  if (!provider) return null;

  const text = t('v2.buy-flow.provider-disclaimer.text', {
    provider,
    button: buttonLabel,
  });
  const link = t('v2.buy-flow.provider-disclaimer.link', { provider });
  const linkIndex = text.indexOf(link);
  const openMeldWebsite = () => {
    void openUrl({
      url: 'https://www.meld.io/',
      onError: () => {
        Alert.alert(t('v2.generic.error'), link);
      },
    });
  };

  return (
    <BuySheetTemplate
      accountName={accountName}
      dropdownItems={dropdownItems}
      selectedAccountId={accountId}
      actionText={actionText}
      providerLogo={
        provider === 'Meld' ? (
          <Image
            testID="meld-logo"
            accessibilityLabel="Meld"
            accessibilityRole="image"
            resizeMode="contain"
            source={
              (theme.name === 'dark'
                ? meldWhite
                : meldBlack) as ImageSourcePropType
            }
            style={styles.logo}
          />
        ) : undefined
      }
      disclaimerTitle={t('v2.buy-flow.provider-disclaimer.title', { provider })}
      disclaimerText={
        linkIndex < 0 ? (
          text
        ) : (
          <>
            {text.slice(0, linkIndex)}
            <Text.XS
              style={{ color: theme.brand.ascending }}
              onPress={provider === 'Meld' ? openMeldWebsite : startCheckout}
              accessibilityRole="link"
              disabled={isDisabled}>
              {link}
            </Text.XS>
            {text.slice(linkIndex + link.length)}
          </>
        )
      }
      onAccountSelection={handleAccountSelection}
      testID="buy-sheet"
      belowAccountSlot={
        <>
          {accountId ? (
            <AccountSecurityAlertInline accountId={accountId} />
          ) : null}
          {status ? (
            <Text.XS accessibilityLiveRegion="polite">{status}</Text.XS>
          ) : null}
        </>
      }
    />
  );
};

const styles = StyleSheet.create({
  logo: { width: 200, height: 32 },
});
