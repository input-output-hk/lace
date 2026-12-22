const constructSentryConnectSrc = (dsn) => {
  if (/https:\/\/[^@]+@([^/]+).*/.test(dsn)) return dsn.replace(/https:\/\/[^@]+@([^/]+).*/, 'https://$1');
  return '';
};

const transformManifest = (content, mode, jsAssets = []) => {
  require('dotenv-defaults').config({
    path: './.env',
    encoding: 'utf8',
    defaults: process.env.BUILD_DEV_PREVIEW === 'true' ? './.env.developerpreview' : './.env.defaults'
  });

  try {
    const manifest = JSON.parse(content.toString());
    manifest.name = manifest.name.replace('$WALLET_MANIFEST_NAME', process.env.WALLET_MANIFEST_NAME);

    if (process.env.BUILD_DEV_PREVIEW === 'true') {
      const date = new Date();
      manifest.version = `${manifest.version}.${date.getMonth()}${date.getDate()}`;
    }

    const cardanoWsServicesUrls = [
      process.env.CARDANO_WS_SERVER_URL_MAINNET,
      process.env.CARDANO_WS_SERVER_URL_PREPROD,
      process.env.CARDANO_WS_SERVER_URL_PREVIEW,
      process.env.CARDANO_WS_SERVER_URL_SANCHONET
    ].join(' ');

    const cardanoServicesUrls = [
      process.env.CARDANO_SERVICES_URL_MAINNET,
      process.env.CARDANO_SERVICES_URL_PREPROD,
      process.env.CARDANO_SERVICES_URL_PREVIEW,
      process.env.CARDANO_SERVICES_URL_SANCHONET
    ].join(' ');

    const blockfrostUrls = [
      process.env.BLOCKFROST_IPFS_URL,
      process.env.BLOCKFROST_URL_MAINNET,
      process.env.BLOCKFROST_URL_PREPROD,
      process.env.BLOCKFROST_URL_PREVIEW,
      process.env.BLOCKFROST_URL_SANCHONET
    ]
      // A CSP path without a trailing slash matches only that path, excluding /api/v0 requests.
      .map((url) => (process.env.BLOCKFROST_USE_PROXY === 'true' && url?.includes('/extension/') ? url + '/' : url))
      .join(' ');

    manifest.content_security_policy.extension_pages = manifest.content_security_policy.extension_pages
      .replace('$CARDANO_WS_SERVER_URLS', cardanoWsServicesUrls)
      .replace('$CARDANO_SERVICES_URLS', cardanoServicesUrls)
      .replace('$BLOCKFROST_URLS', blockfrostUrls)
      .replace('$MAESTRO_URLS', `${process.env.MAESTRO_URL_MAINNET} ${process.env.MAESTRO_URL_TESTNET}`)
      .replace('$LOCALHOST_DEFAULT_SRC', mode === 'development' ? 'http://localhost:3000' : '')
      .replace(
        '$LOCALHOST_CONNECT_SRC',
        mode === 'development'
          ? 'http://localhost:* http://127.0.0.1:* ws://localhost:3000 ws://0.0.0.0:3000/ws wss://localhost:3000  ws://localhost:3001 ws://0.0.0.0:3001/ws wss://localhost:3001'
          : 'http://localhost:* http://127.0.0.1:*'
      )
      .replace('$POSTHOG_HOST', process.env.POSTHOG_HOST)
      .replace('$MEMPOOLSPACE_URL', process.env.MEMPOOLSPACE_URL)
      .replace('$SENTRY_URL', constructSentryConnectSrc(process.env.SENTRY_DSN))
      .replace('$DAPP_RADAR_APPI_URL', process.env.DAPP_RADAR_API_URL)
      .replace('$STEELSWAP_API_URL', process.env.STEELSWAP_API_URL)
      .replace('$ASSET_CDN_URL', process.env.ASSET_CDN_URL);

    if (process.env.BROWSER === 'firefox') {
      manifest.browser_specific_settings = {
        gecko: {
          id: 'lace-wallet-ext@lace.io',
          strict_min_version: '134.0'
        }
      };

      // Firefox: Reading text is only available for extensions with the Web Extension clipboardRead permission
      manifest.permissions = [...manifest.permissions, 'clipboardRead'];

      // The background script in Firefox is a hidden DOM page
      manifest.background = {
        scripts: jsAssets.map((asset) => `./sw/${asset}`),
        type: 'module'
      };
    } else {
      // Chrome
      manifest.key = process.env.LACE_EXTENSION_KEY;
    }

    return JSON.stringify(manifest);
  } catch (error) {
    throw new Error(error);
  }
};

module.exports = { transformManifest };
