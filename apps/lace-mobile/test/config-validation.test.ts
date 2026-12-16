import { Cardano } from '@cardano-sdk/core';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import type { MockInstance } from 'vitest';

vi.setConfig({ testTimeout: 30_000 });

describe('config validation', () => {
  let exitSpy: MockInstance<ReturnType<typeof process.exit>> | undefined;

  beforeEach(() => {
    exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`process.exit unexpectedly called with "${code}"`);
    }) as never);
    vi.clearAllMocks();
    vi.resetModules();
    // Clear any existing environment variables
    Object.keys(process.env).forEach(key => {
      if (key.startsWith('EXPO_PUBLIC_')) {
        delete process.env[key];
      }
    });
  });

  afterEach(() => {
    exitSpy?.mockRestore();
  });

  const createValidEnvironment = (overrides = {}) => ({
    NODE_ENV: 'test',
    EXPO_PUBLIC_POSTHOG_API_URL: 'https://posthog.example.com',
    EXPO_PUBLIC_FEATURE_FLAG_CHECK_FREQUENCY_SECONDS: '1800',
    EXPO_PUBLIC_POSTHOG_API_TOKEN: 'test-token',
    EXPO_PUBLIC_DEFAULT_MIDNIGHT_TESTNET_NETWORK_ID: 'undeployed',
    EXPO_PUBLIC_DEFAULT_CARDANO_TESTNET_CHAIN_ID: 'Preprod',
    EXPO_PUBLIC_RECOVERY_PHRASE_VIDEO_URL: 'https://example.com/video',
    EXPO_PUBLIC_COOKIE_POLICY_URL: 'https://example.com/cookie',
    EXPO_PUBLIC_PRIVACY_POLICY_URL: 'https://example.com/privacy',
    EXPO_PUBLIC_TERMS_AND_CONDITIONS_URL: 'https://example.com/terms',
    EXPO_PUBLIC_FAQ_URL: 'https://example.com/faq',
    EXPO_PUBLIC_FAQ_RECOVERY_PHRASE_URL: 'https://example.com/faq-recovery',
    EXPO_PUBLIC_FAQ_COPY_PASTE_RECOVERY_PHRASE_URL:
      'https://example.com/faq-copy',
    EXPO_PUBLIC_ZENDESK_NEW_REQUEST_URL: 'https://example.com/zendesk',
    EXPO_PUBLIC_MELD_CHECKOUT_URL: 'https://example.com/buy/checkout',
    EXPO_PUBLIC_GOV_TOOLS_URL: 'https://example.com/gov',
    EXPO_PUBLIC_LEARN_MORE_URL: 'https://example.com/learn-more',
    EXPO_PUBLIC_URL_LACE_PAGE: 'https://example.com/lace-link',
    EXPO_PUBLIC_NFT_CDN_URL: 'https://example.com/nft-cdn',
    EXPO_PUBLIC_CARDANO_CUBE_BASE_URL: 'https://example.com/cardano-cube',
    EXPO_PUBLIC_MAESTRO_URL_MAINNET: 'https://example.com/maestro-mainnet',
    EXPO_PUBLIC_MAESTRO_URL_TESTNET: 'https://example.com/maestro-testnet',
    EXPO_PUBLIC_MEMPOOLSPACE_URL_MAINNET: 'https://example.com/mempool-mainnet',
    EXPO_PUBLIC_MEMPOOLSPACE_URL_TESTNET: 'https://example.com/mempool-testnet',
    EXPO_PUBLIC_COINGECKO_API_BASE_URL: 'https://example.com/coingecko',
    EXPO_PUBLIC_BLOCKFROST_PROXY_URL: 'https://example.com/blockfrost',
    ...overrides,
  });

  const withSilencedConsole = async <T>(
    testFunction: () => Promise<T>,
  ): Promise<T> => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      return await testFunction();
    } finally {
      consoleSpy.mockRestore();
      logSpy.mockRestore();
    }
  };

  describe('validateEnvironment function', () => {
    it('should return valid config when all required environment variables are provided', async () => {
      // Arrange
      const validEnvironment = createValidEnvironment();
      Object.assign(process.env, validEnvironment);

      // Act
      const { appConfig, configValidationError } = await import(
        '../src/app/util/config'
      );

      // Assert
      expect(appConfig).not.toBeNull();
      expect(configValidationError).toBeNull();
      expect(appConfig?.postHogUrl).toBe('https://posthog.example.com');
      expect(appConfig?.buyProvider).toEqual({
        name: 'Meld',
        url: 'https://example.com/buy/checkout',
      });
      expect(appConfig?.postHogApiToken).toBe('test-token');
      expect(appConfig?.midnightFoundationTermsAndConditionsUrl).toBe(
        'https://www.lace.io/legal/midnight-network-third-party-notice',
      );
      expect(appConfig?.laceTermsOfUseUrl).toBe(
        'https://www.lace.io/legal/lace-terms-of-use',
      );
      expect(appConfig?.defaultMidnightTestnetNetworkId).toBe('undeployed');
      expect(appConfig?.defaultTestnetChainId).toBe(Cardano.ChainIds.Preprod);
    });

    it('keeps the wallet usable without a checkout service and ignores a stale referral URL', async () => {
      Object.assign(
        process.env,
        createValidEnvironment({
          EXPO_PUBLIC_BANXA_URL: 'https://banxa.invalid',
        }),
      );
      delete process.env.EXPO_PUBLIC_MELD_CHECKOUT_URL;
      const { appConfig } = await import('../src/app/util/config');
      expect(appConfig?.buyProvider).toEqual({ name: 'Meld', url: '' });
    });

    it('allows explicit Midnight legal URL overrides', async () => {
      Object.assign(
        process.env,
        createValidEnvironment({
          EXPO_PUBLIC_MIDNIGHT_FOUNDATION_TERMS_AND_CONDITIONS_URL:
            'https://example.com/midnight-notice',
          EXPO_PUBLIC_LACE_TERMS_OF_USE_URL: 'https://example.com/lace-terms',
        }),
      );
      const { appConfig, configValidationError } = await import(
        '../src/app/util/config'
      );
      expect(configValidationError).toBeNull();
      expect(appConfig?.midnightFoundationTermsAndConditionsUrl).toBe(
        'https://example.com/midnight-notice',
      );
      expect(appConfig?.laceTermsOfUseUrl).toBe(
        'https://example.com/lace-terms',
      );
    });

    it('should return null and set error when required environment variables are missing', async () => {
      await withSilencedConsole(async () => {
        // Arrange
        Object.assign(process.env, {
          NODE_ENV: 'test',
          EXPO_PUBLIC_POSTHOG_API_URL: 'https://posthog.example.com',
          // Missing other required variables
        });

        // Act
        const { appConfig, configValidationError } = await import(
          '../src/app/util/config'
        );

        // Assert
        expect(appConfig).toBeNull();
        expect(configValidationError).not.toBeNull();
        expect(configValidationError).toContain('COUNT:');
        expect(configValidationError).toContain('VARS:');
        expect(configValidationError).toContain('ENV:');
      });
    });

    it('should handle empty and TBD values by creating config with invalid data', async () => {
      // Arrange
      const environmentWithEmptyValues = createValidEnvironment({
        EXPO_PUBLIC_POSTHOG_API_URL: '',
        EXPO_PUBLIC_FEATURE_FLAG_CHECK_FREQUENCY_SECONDS: 'TBD',
        EXPO_PUBLIC_POSTHOG_API_TOKEN: '   ',
      });
      Object.assign(process.env, environmentWithEmptyValues);

      // Act
      const { appConfig, configValidationError } = await import(
        '../src/app/util/config'
      );

      // Assert
      expect(appConfig).not.toBeNull();
      expect(configValidationError).toBeNull();
      // Verify that empty values result in empty/invalid config values
      expect(appConfig?.postHogUrl).toBe('');
      expect(appConfig?.postHogApiToken).toBe('   ');
      expect(Number.isNaN(appConfig?.featureFlagCheckFrequency)).toBe(true);
    });
  });

  describe('custom validators', () => {
    describe('cardanoChainId validator', () => {
      it('should accept valid Preprod chain ID', async () => {
        // Arrange
        const validEnvironment = createValidEnvironment({
          EXPO_PUBLIC_DEFAULT_CARDANO_TESTNET_CHAIN_ID: 'Preprod',
        });
        Object.assign(process.env, validEnvironment);

        // Act
        const { appConfig } = await import('../src/app/util/config');

        // Assert
        expect(appConfig?.defaultTestnetChainId).toBe(Cardano.ChainIds.Preprod);
      });

      it('should accept valid Preview chain ID', async () => {
        // Arrange
        const validEnvironment = createValidEnvironment({
          EXPO_PUBLIC_DEFAULT_CARDANO_TESTNET_CHAIN_ID: 'Preview',
        });
        Object.assign(process.env, validEnvironment);

        // Act
        const { appConfig } = await import('../src/app/util/config');

        // Assert
        expect(appConfig?.defaultTestnetChainId).toBe(Cardano.ChainIds.Preview);
      });

      it('should reject invalid chain ID', async () => {
        await withSilencedConsole(async () => {
          // Arrange
          const invalidEnvironment = createValidEnvironment({
            EXPO_PUBLIC_DEFAULT_CARDANO_TESTNET_CHAIN_ID: 'InvalidChain',
          });
          Object.assign(process.env, invalidEnvironment);

          // Act
          const { appConfig, configValidationError } = await import(
            '../src/app/util/config'
          );

          // Assert
          expect(appConfig).toBeNull();
          expect(configValidationError).toContain('COUNT:0');
          expect(configValidationError).toContain('ERROR:Invalid');
        });
      });

      it('should reject Mainnet chain ID', async () => {
        await withSilencedConsole(async () => {
          // Arrange
          const invalidEnvironment = createValidEnvironment({
            EXPO_PUBLIC_DEFAULT_CARDANO_TESTNET_CHAIN_ID: 'Mainnet',
          });
          Object.assign(process.env, invalidEnvironment);

          // Act
          const { appConfig, configValidationError } = await import(
            '../src/app/util/config'
          );

          // Assert
          expect(appConfig).toBeNull();
          expect(configValidationError).toContain('COUNT:0');
          expect(configValidationError).toContain('ERROR:Invalid');
        });
      });
    });

    describe('midnightNetworkId validator', () => {
      it('should accept valid network ID "undeployed"', async () => {
        // Arrange
        const validEnvironment = createValidEnvironment({
          EXPO_PUBLIC_DEFAULT_MIDNIGHT_TESTNET_NETWORK_ID: 'undeployed',
        });
        Object.assign(process.env, validEnvironment);

        // Act
        const { appConfig } = await import('../src/app/util/config');

        // Assert
        expect(appConfig?.defaultMidnightTestnetNetworkId).toBe('undeployed');
      });

      it('should accept valid testnet network ID "preview"', async () => {
        // Arrange
        const validEnvironment = createValidEnvironment({
          EXPO_PUBLIC_DEFAULT_MIDNIGHT_TESTNET_NETWORK_ID: 'preview',
        });
        Object.assign(process.env, validEnvironment);

        // Act
        const { appConfig } = await import('../src/app/util/config');

        // Assert
        expect(appConfig?.defaultMidnightTestnetNetworkId).toBe('preview');
      });

      it('should reject invalid network ID', async () => {
        await withSilencedConsole(async () => {
          // Arrange
          const invalidEnvironment = createValidEnvironment({
            EXPO_PUBLIC_DEFAULT_MIDNIGHT_TESTNET_NETWORK_ID: 'invalid',
          });
          Object.assign(process.env, invalidEnvironment);

          // Act
          const { appConfig, configValidationError } = await import(
            '../src/app/util/config'
          );

          // Assert
          expect(appConfig).toBeNull();
          expect(configValidationError).toContain('COUNT:0');
          expect(configValidationError).toContain('ERROR:Invalid');
        });
      });
    });
  });

  describe('error handling scenarios', () => {
    it('should properly format error message with missing variables count', async () => {
      await withSilencedConsole(async () => {
        // Arrange
        Object.assign(process.env, {
          NODE_ENV: 'development',
          EXPO_PUBLIC_POSTHOG_API_URL: 'https://posthog.example.com',
          EXPO_PUBLIC_POSTHOG_API_TOKEN: 'test-token',
          // Missing most other required vars
        });

        // Act
        const { configValidationError } = await import(
          '../src/app/util/config'
        );

        // Assert
        expect(configValidationError).toMatch(/COUNT:\d+/);
        expect(configValidationError).toContain('VARS:');
        expect(configValidationError).toContain('ENV:');
        expect(configValidationError).toContain('Environment: development');
      });
    });

    it('should provide helpful environment file information', async () => {
      await withSilencedConsole(async () => {
        // Arrange
        Object.assign(process.env, {
          NODE_ENV: 'production',
        });

        // Act
        const { configValidationError } = await import(
          '../src/app/util/config'
        );

        // Assert
        expect(configValidationError).toContain(
          '.env.local (highest priority)',
        );
        expect(configValidationError).toContain('.env.production');
        expect(configValidationError).toContain('.env (lowest priority)');
      });
    });

    it('should list specific missing variables in error message', async () => {
      await withSilencedConsole(async () => {
        // Arrange
        Object.assign(process.env, {
          NODE_ENV: 'test',
          EXPO_PUBLIC_POSTHOG_API_URL: 'https://posthog.example.com',
          // Missing all others
        });

        // Act
        const { configValidationError } = await import(
          '../src/app/util/config'
        );

        // Assert
        expect(configValidationError).toContain(
          '• EXPO_PUBLIC_POSTHOG_API_TOKEN',
        );
        expect(configValidationError).toContain(
          '• EXPO_PUBLIC_DEFAULT_MIDNIGHT_TESTNET_NETWORK_ID',
        );
        expect(configValidationError).toContain(
          '• EXPO_PUBLIC_DEFAULT_CARDANO_TESTNET_CHAIN_ID',
        );
      });
    });
  });
});
