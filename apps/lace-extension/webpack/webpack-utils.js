const path = require('path');

require('dotenv-defaults').config({
  path: path.join(__dirname, '.env'),
  encoding: 'utf8',
  defaults: path.join(__dirname, '.env.defaults'),
});

const convertHttpToWebSocket = address =>
  address.replace(/(http)(s)?:\/\//, 'ws$2://');

const FONT_TYPEKIT_URL = 'https://use.typekit.net';

/**
 * Construct the connect-src for Sentry based on the DSN
 * https://docs.sentry.io/concepts/key-terms/dsn-explainer/
 *
 * @param dsn Data Source Name
 * @returns string Sentry connect-src
 */
const constructSentryConnectSource = dsn => {
  if (/https:\/\/[^@]+@([^/]+).*/.test(dsn))
    return dsn.replace(/https:\/\/[^@]+@([^/]+).*/, 'https://$1');
  return '';
};

const dedupeOrigins = urls =>
  // Skip blanks: provider URLs default to empty (see ADR 40); new URL('') throws.
  [...new Set(urls.filter(Boolean).map(u => new URL(u).origin))].join(' ');

const checkoutOrigin = endpoint => {
  if (!endpoint) return '';
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password)
    throw new Error(
      'MELD_CHECKOUT_URL must be an HTTPS URL without credentials',
    );
  return url.origin;
};

const transformManifest = (content, mode) => {
  const path = require('node:path');

  require('dotenv-defaults').config({
    path: path.join(__dirname, '.env'),
    encoding: 'utf8',
    defaults: path.join(__dirname, '.env.defaults'),
  });
  try {
    const manifest = JSON.parse(content.toString());
    manifest.name = manifest.name.replace(
      '$EXTENSION_NAME',
      process.env.EXTENSION_NAME,
    );

    manifest.content_security_policy.extension_pages =
      manifest.content_security_policy.extension_pages
        .replace(
          '$CARDANO_SERVICES_URLS',
          // Use the origin (not the full URL): every per-network proxy path
          // (/extension/<net>/...) shares the one proxy origin, and CSP
          // connect-src must allow that bare origin.
          dedupeOrigins([process.env.BLOCKFROST_PROXY_URL]),
        )
        .replace(
          '$BITCOIN_SERVICES_URLS',
          dedupeOrigins([
            process.env.MAESTRO_URL_MAINNET,
            process.env.MAESTRO_URL_TESTNET,
            process.env.MEMPOOLSPACE_URL_TESTNET,
            process.env.MEMPOOLSPACE_URL_MAINNET,
          ]),
        )
        .replace(
          '$COINGECKO_API_URL',
          process.env.COINGECKO_API_BASE_URL
            ? `${process.env.COINGECKO_API_BASE_URL.replace(/\/$/, '')}/`
            : '',
        )
        .replace(
          '$MIDNIGHT_SERVICES',
          [
            'http://localhost:6300',
            'http://localhost:8088',
            'http://localhost:9944',
            'https://*.midnight.network',
            'https://blockfrost.lw.iog.io',
            'https://midnight-mainnet.blockfrost.io',
            'https://midnight-preprod.blockfrost.io',
            'https://midnight-preview.blockfrost.io',
            'https://rpc.midnight-mainnet.blockfrost.io',
            'https://rpc.midnight-preprod.blockfrost.io',
            'https://rpc.midnight-preview.blockfrost.io',
            // Veritee TEE proof server (LW-15081): API, attestation host
            // (evidence + the AKX attested channel under /tee_attestation)
            // and Warden.
            'https://api.proofserver.wastedp.io',
            'https://midnight-s3-fileshare-dev-eu-west-1.s3.eu-west-1.amazonaws.com',
            'https://attestation.proofserver.wastedp.io',
            'https://api.proofserver.mainnet.wastedp.io',
            'https://attestation.proofserver.mainnet.wastedp.io',
            'https://api.proofserver.preview.wastedp.io',
            'https://attestation.proofserver.preview.wastedp.io',
            'https://warden.wastedp.io',
          ]
            .flatMap(url => [url, convertHttpToWebSocket(url)])
            .join(' '),
        )
        .replace('$POSTHOG_API_URL', `${process.env.POSTHOG_API_URL}`)
        .replace(
          '$REDUX_DEVTOOLS_SERVER',
          mode === 'development' ? 'ws://localhost:8000' : '',
        )
        .replace(
          '$SENTRY_CONNECT_SRC',
          constructSentryConnectSource(process.env.SENTRY_DSN),
        )
        .replace(
          '$HANDLE_API_URL',
          'https://preview.api.handle.me https://api.handle.me',
        )
        .replace(
          '$LOCALHOST_DEFAULT_SRC',
          mode === 'development' ? 'http://localhost:3000' : '',
        )
        .replace(
          '$LOCALHOST_SCRIPT_SRC',
          mode === 'development' ? 'http://localhost:3000' : '',
        )
        .replace(
          '$REACT_DEVTOOLS_DEFAULT_SRC',
          mode === 'development' ? 'http://localhost:8097' : '',
        )
        .replace(
          '$REACT_DEVTOOLS_CONNECT_SRC',
          mode === 'development'
            ? 'http://localhost:8097 ws://localhost:8097'
            : '',
        )
        .replace(
          '$LOCALHOST_CONNECT_SRC',
          mode === 'development'
            ? 'http://localhost:3000 http://localhost:3001 http://localhost:8080 ws://localhost:3000 ws://0.0.0.0:3000/ws wss://localhost:3000  ws://localhost:3001 ws://0.0.0.0:3001/ws wss://localhost:3001'
            : '',
        )
        .replace('$FONT_TYPEKIT_URL', FONT_TYPEKIT_URL)
        .replace(
          '$FRAME_URL',
          [process.env.URL_RECOVERY_PHRASE_VIDEO]
            .map(u => {
              const url = new URL(u);
              return `${url.protocol}//${url.host}`;
            })
            .join(' '),
        )
        .replace(
          '$SWAP_PROVIDER_URLS',
          [process.env.STEELSWAP_API_BASE_URL].join(''),
        )
        .replace(
          '$MELD_CHECKOUT_ORIGIN',
          checkoutOrigin(process.env.MELD_CHECKOUT_URL),
        )
        .replace(
          '$DAPP_EXPLORER_URL',
          process.env.CARDANO_CUBE_BASE_URL ||
            process.env.EXPO_PUBLIC_CARDANO_CUBE_BASE_URL,
        )
        // Trezor Suite desktop exposes a Connect WebSocket on this origin;
        // @trezor/connect-webextension routes through it when Suite is
        // running (required for Safe 7+, which Trezor blocks from the popup).
        // Keep in sync with TREZOR_SUITE_CONNECT_ORIGIN in
        // packages/lib/util-hw/src/extension/trezor-suite-probe.ts.
        .replace('$TREZOR_SUITE_CONNECT_SRC', 'ws://127.0.0.1:21335')
        // RealFi USDr staking: one origin trio per network — SundaeSwap
        // GraphQL, RealFi GraphQL, and the product host serving the runtime
        // partner-config.json. Mirrors the endpoints pinned in the partner
        // SDK's API_REGISTRY / @sundaeswap/core and the flag-payload
        // realfiApiUrl / sundaeApiUrl / partnerConfigUrl; drift after an SDK
        // bump fails closed (CSP blocks the request). Mainnet is the irregular
        // env: 'app' on realfi.co, bare api.sundae.fi.
        //
        // LIMITATION (extension only, by MV3 design): the CSP is fixed at
        // build time, so rotating these hosts through the REALFI flag payload
        // (the CMS capability the mobile app honors) CANNOT take effect here —
        // a rotated endpoint is CSP-blocked until a release updates this list.
        // Rotation to a NEW origin therefore requires an extension release;
        // treat a planned host move as a release-blocking config change.
        .replace(
          '$REALFI_SERVICES_URLS',
          ['preview', 'preprod', 'app']
            .flatMap(environment => [
              `https://api${
                environment === 'app' ? '' : `.${environment}`
              }.sundae.fi`,
              `https://api.${environment}.realfi.co`,
              `https://${environment}.realfi.co`,
            ])
            .join(' '),
        );

    if (process.env.EXTENSION_KEY) {
      manifest.key = manifest.key.replace(
        '$EXTENSION_KEY',
        process.env.EXTENSION_KEY,
      );
    } else {
      delete manifest.key;
    }
    return JSON.stringify(manifest);
  } catch (error) {
    throw new Error(error);
  }
};

/**
 * Ensures that the input value is an array.
 *
 * @param {string|string[]} value - A single string or an array of strings.
 * @returns {string[]} The value wrapped in an array if it was not already an array.
 */
const ensureIsArray = value => (Array.isArray(value) ? value : [value]);

/**
 * Creates a function that conditionally adds additional file paths
 * to an existing list based on a given condition.
 *
 * @param {string | string[]} entries - File paths to add if the condition is met.
 * @param {boolean | (() => boolean)} condition - A boolean or a function returning a boolean that determines if entries should be added.
 * @returns {(originalEntries: string | string[]) => string[]} A function that takes the original file paths and returns the updated list.
 */
const createWithConditionalEntries = (entries, condition) => originalEntries =>
  (typeof condition === 'function' ? condition() : condition)
    ? [...ensureIsArray(entries), ...ensureIsArray(originalEntries)]
    : originalEntries;

/**
 * Injects Sentry script before the entry file
 * if SENTRY_DSN is present in the environment variables
 */
const withMaybeSentry = createWithConditionalEntries(
  path.join(__dirname, '..', 'sentry.js'),
  process.env.SENTRY_DSN && process.env.SENTRY_DSN !== '',
);

module.exports = {
  transformManifest,
  withMaybeSentry,
};
