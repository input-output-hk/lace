import { DappId } from '@lace-contract/dapp-connector';
import { AccountId } from '@lace-contract/wallet-repo';
import { ErrorCodes } from '@midnightntwrk/dapp-connector-api';
import { ignoreElements, NEVER, of, tap } from 'rxjs';
import { dummyLogger } from 'ts-log';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { WALLET_API_CHANNEL } from '../../src/messaging';
import { initializeMidnightDappConnectorSideEffectDependencies } from '../../src/store/dependencies/dapp-connector';
import { MidnightDappConnectorApi } from '../../src/store/dependencies/midnight-dapp-connector-api';

import type { MidnightWallet } from '@lace-contract/midnight-context';
import type {
  MessengerPort,
  MethodRequest,
  ResponseMessage,
} from '@lace-lib/extension-messaging';
import type { Runtime } from 'webextension-polyfill';

const { onConnect } = vi.hoisted(() => ({
  onConnect: vi.fn<(handler: (port: MessengerPort) => void) => void>(),
}));
vi.mock('webextension-polyfill', () => ({
  runtime: { onConnect: { addListener: onConnect } },
}));

const bindings = new Map([
  ['https://first.example', AccountId('first')],
  ['https://second.example', AccountId('second')],
]);
const onReview = vi.fn();

beforeEach(() => {
  onReview.mockClear();
  const { connectMidnightDappConnector } =
    initializeMidnightDappConnectorSideEffectDependencies({
      logger: dummyLogger,
    });
  const subscription = connectMidnightDappConnector({
    wallets$: of(
      Object.fromEntries(
        Array.from(bindings.values(), account => [
          account,
          { address$: of({ dust: `dust-${account}` }) } as MidnightWallet,
        ]),
      ),
    ),
    authorizedDapps$: of({
      Midnight: Array.from(bindings.keys(), origin => ({
        blockchain: 'Midnight' as const,
        dapp: { id: DappId(origin), name: origin, origin, imageUrl: '' },
        isPersisted: true,
      })),
    }),
    network$: NEVER,
    supportedNetworksIds$: NEVER,
    isUnlocked$: of(true),
    getAccountIdForOrigin: origin => bindings.get(origin),
    handleRequests: requests =>
      requests.pipe(
        tap(request => {
          onReview(request.requestingDapp);
          request.resolve({ isConfirmed: false, accessAuthSecret: vi.fn() });
        }),
        ignoreElements(),
      ),
  }).subscribe();
  return () => {
    subscription.unsubscribe();
  };
});

afterEach(() => {
  vi.restoreAllMocks();
});

const dispatch = async (
  sender: Runtime.MessageSender,
  request: MethodRequest,
) => {
  const onMessage =
    vi.fn<(handler: (data: unknown, port: MessengerPort) => void) => void>();
  const onDisconnect =
    vi.fn<(handler: (port: MessengerPort) => void) => void>();
  const reply = Promise.withResolvers<ResponseMessage>();
  const port: MessengerPort = {
    name: WALLET_API_CHANNEL,
    sender,
    onMessage: { addListener: onMessage, removeListener: vi.fn() },
    onDisconnect: { addListener: onDisconnect, removeListener: vi.fn() },
    disconnect: vi.fn(),
    postMessage: reply.resolve,
  };
  onConnect.mock.calls[0][0](port);
  try {
    onMessage.mock.calls[0][0]({ messageId: 'test', request }, port);
    return (await reply.promise).response;
  } finally {
    onDisconnect.mock.calls[0][0](port);
  }
};

it('routes reads with surplus arguments to the account bound to each port', async () => {
  for (const [url, account] of bindings) {
    await expect(
      dispatch({ url }, { method: 'getDustAddress', args: ['surplus'] }),
    ).resolves.toEqual({ dustAddress: `dust-${account}` });
  }
});

it('attributes a data signing review to the same port that passed authorization', async () => {
  const origin = 'https://first.example';
  const sender = {
    url: `${origin}/app`,
    tab: { title: 'First', favIconUrl: `${origin}/icon` },
  } as Runtime.MessageSender;
  await dispatch(sender, {
    method: 'signData',
    args: ['sample', { encoding: 'text', keyType: 'unshielded' }, 'surplus'],
  });
  expect(onReview).toHaveBeenCalledExactlyOnceWith({
    id: origin,
    origin,
    name: 'First',
    imageUrl: `${origin}/icon`,
  });
});

it('reserves the sender slot when transfer options are omitted', async () => {
  const sender = { url: 'https://first.example' };
  const transfer = vi
    .spyOn(MidnightDappConnectorApi.prototype, 'makeTransfer')
    .mockResolvedValue({ tx: 'fixture' });
  await dispatch(sender, { method: 'makeTransfer', args: [[]] });
  expect(transfer).toHaveBeenCalledExactlyOnceWith([], undefined, { sender });
});

it('rejects missing intent options before requesting confirmation', async () => {
  const response = await dispatch(
    { url: 'https://first.example' },
    { method: 'makeIntent', args: [[], []] },
  );
  expect(onReview).not.toHaveBeenCalled();
  expect(response).toMatchObject({
    value: { code: ErrorCodes.InvalidRequest },
  });
});

it('passes the complete transport identity to the prover handler', async () => {
  const sender = {
    url: 'https://first.example',
    frameId: 0,
    documentId: 'test-document',
    tab: {
      id: 42,
      windowId: 1,
      index: 0,
      highlighted: true,
      active: true,
      pinned: false,
      incognito: false,
    },
  };
  const proof = vi
    .spyOn(MidnightDappConnectorApi.prototype, 'proofCommand')
    .mockRejectedValue(new Error('test boundary'));
  await dispatch(sender, {
    method: 'proofCommand',
    args: ['command', 'surplus'],
  });
  expect(proof).toHaveBeenCalledExactlyOnceWith('command', { sender });
});
