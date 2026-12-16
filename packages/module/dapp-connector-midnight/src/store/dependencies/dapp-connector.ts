import { senderOrigin } from '@lace-lib/dapp-connector';
import {
  exposeApi,
  RemoteApiPropertyType,
} from '@lace-lib/extension-messaging';
import { ErrorCodes } from '@midnightntwrk/dapp-connector-api';
import { firstValueFrom, Observable, of } from 'rxjs';
// TODO: MOBILE hoist those side effect dependencies to extension-specific module
// This couples midnight module with web extension application
import { runtime } from 'webextension-polyfill';

import { APIError } from '../../api-error';
import { WalletApiMethodNames } from '../../const';
import {
  MIDNIGHT_SUPPORTED_NETWORKS_CHANNEL,
  WALLET_API_CHANNEL,
} from '../../messaging';
import { supportedNetworksChannelProperties } from '../../supported-network-ids-channel';

import { createConfirmationCallback } from './create-confirmation-callback';
import { MidnightDappConnectorApi } from './midnight-dapp-connector-api';

import type {
  ConfirmationRequest,
  RequestType,
} from './create-confirmation-callback';
import type { SupportedNetworkIdsChannel } from '../../supported-network-ids-channel';
import type {
  DAppConnectorWalletAPI,
  ExtendedDAppConnectorWalletAPI,
  WithSenderContext,
} from '../../types';
import type { Activity } from '@lace-contract/activities';
import type { AuthorizedDappsDataSlice } from '@lace-contract/dapp-connector';
import type {
  MidnightWalletsByAccountId,
  MidnightNetwork,
  MidnightSDKNetworkId,
} from '@lace-contract/midnight-context';
import type { AccountId } from '@lace-contract/wallet-repo';
import type { RemoteApiProperties } from '@lace-lib/extension-messaging';
import type { WithLogger } from '@lace-lib/util';
import type { Runtime } from 'webextension-polyfill';

type ConnectMidnightDappConnectorParams<T> = {
  authorizedDapps$: Observable<AuthorizedDappsDataSlice>;
  handleRequests: <R extends RequestType>(
    request$: Observable<ConfirmationRequest<R>>,
  ) => Observable<T>;
  network$: Observable<MidnightNetwork>;
  wallets$: Observable<MidnightWalletsByAccountId>;
  supportedNetworksIds$: Observable<MidnightSDKNetworkId[]>;
  isUnlocked$: Observable<boolean>;
  getAccountIdForOrigin: (origin: string) => AccountId | undefined;
  onPendingActivity?: (activity: Activity) => void;
};

// Only the transport may fill the slot after the dApp-facing parameters.
const WalletApiMethodArity: {
  [K in keyof ExtendedDAppConnectorWalletAPI]: Required<
    Parameters<ExtendedDAppConnectorWalletAPI[K]>
  >['length'];
} = {
  getShieldedBalances: 0,
  getUnshieldedBalances: 0,
  getDustBalance: 0,
  getShieldedAddresses: 0,
  getUnshieldedAddress: 0,
  getDustAddress: 0,
  balanceUnsealedTransaction: 2,
  balanceSealedTransaction: 2,
  makeTransfer: 2,
  makeIntent: 3,
  signData: 2,
  getConfiguration: 0,
  getConnectionStatus: 0,
  submitTransaction: 1,
  proofCommand: 1,
  checkCircuit: 1,
  proveCircuit: 1,
  getTxHistory: 2,
  hintUsage: 1,
  getNetworkId: 0,
  checkNetworkSupport: 1,
  isLocked: 0,
};

const ensureWalletUnlocked = async (isUnlocked$: Observable<boolean>) => {
  const isUnlocked = await firstValueFrom(isUnlocked$);
  if (isUnlocked) return;
  throw new APIError(
    ErrorCodes.Rejected,
    'Wallet is locked. Please unlock the wallet first.',
  );
};

const isAuthorizedRequest = (
  origin: string | null | undefined,
  midnightDappsOrigins?: string[],
) => origin && midnightDappsOrigins?.includes(origin);

export const handleRequestValidation = async (
  sender: Runtime.MessageSender | undefined,
  authorizedDapps$: Observable<AuthorizedDappsDataSlice>,
  isUnlocked$: Observable<boolean>,
) => {
  await ensureWalletUnlocked(isUnlocked$);
  const origin = sender && senderOrigin(sender);

  const authorizedDapps = await firstValueFrom(authorizedDapps$);
  const midnightDappsOrigins = authorizedDapps.Midnight?.map(
    data => data.dapp.origin,
  );

  if (!isAuthorizedRequest(origin, midnightDappsOrigins)) {
    throw new APIError(
      ErrorCodes.InvalidRequest,
      `Unauthorized request origin: ${origin}. Call midnight.{walletName}.enable() first`,
    );
  }
};

export const initializeMidnightDappConnectorSideEffectDependencies = ({
  logger,
}: WithLogger) => ({
  connectMidnightDappConnector: <T>({
    wallets$,
    authorizedDapps$,
    network$,
    handleRequests,
    supportedNetworksIds$,
    isUnlocked$,
    getAccountIdForOrigin,
    onPendingActivity,
  }: ConnectMidnightDappConnectorParams<T>): Observable<T> =>
    new Observable(_subscriber => {
      const walletApi: WithSenderContext<DAppConnectorWalletAPI> =
        new MidnightDappConnectorApi({
          wallets$,
          network$,
          userConfirmTransaction: createConfirmationCallback(
            handleRequests,
            _subscriber,
          ),
          supportedNetworksIds$,
          isUnlocked$,
          getAccountIdForOrigin,
          onPendingActivity,
          logger,
        });

      const api = exposeApi(
        {
          baseChannel: WALLET_API_CHANNEL,
          api$: of(walletApi),
          properties: Object.fromEntries(
            WalletApiMethodNames.map(methodName => [
              methodName,
              {
                propType: RemoteApiPropertyType.MethodReturningPromise,
                requestOptions:
                  'checkNetworkSupport' === methodName ||
                  'isLocked' === methodName
                    ? {}
                    : 'getNetworkId' === methodName
                    ? {
                        validate: async () => {
                          await ensureWalletUnlocked(isUnlocked$);
                        },
                      }
                    : {
                        validate: async (_, sender) =>
                          handleRequestValidation(
                            sender,
                            authorizedDapps$,
                            isUnlocked$,
                          ),
                        transform: ({ method, args }, sender) => {
                          if (!sender)
                            throw new APIError(
                              ErrorCodes.InternalError,
                              'Unknown sender',
                            );
                          const arity = WalletApiMethodArity[methodName];
                          const paddedArgs = args.slice(0, arity);
                          paddedArgs[arity] = { sender };
                          return { args: paddedArgs, method };
                        },
                      },
              },
            ]),
          ) as RemoteApiProperties<ExtendedDAppConnectorWalletAPI>,
        },
        { logger, runtime },
      );

      const supportedNetworksChannel = exposeApi<SupportedNetworkIdsChannel>(
        {
          baseChannel: MIDNIGHT_SUPPORTED_NETWORKS_CHANNEL,
          api$: of({
            supportedNetworkIds$: supportedNetworksIds$,
          }),
          properties: supportedNetworksChannelProperties,
        },
        { logger, runtime },
      );

      return () => {
        logger.debug('Shutting down midnight dapp connector');
        api.shutdown();
        supportedNetworksChannel.shutdown();
      };
    }),
});
