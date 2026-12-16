const path = require('path');

const { withNxMetro } = require('@nx/expo');
const { getSentryExpoConfig } = require('@sentry/react-native/metro');
const { mergeConfig } = require('metro-config');

const {
  rewriteRealfiEsmToCjs,
} = require('../../configs/metro/realfi-esm-cjs-resolution');
const defaultConfig = getSentryExpoConfig(__dirname);
const { assetExts, sourceExts } = defaultConfig.resolver;
const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..'); // Adjust if needed*/

/** Used to detect expo running or building for web
 * allows preference to be taken for .web.tsx components */
const isWebContext = true;

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('metro-config').MetroConfig}
 */
const customConfig = {
  // Metro inlines the checkout URL, so switching endpoints must invalidate cached transforms.
  cacheVersion: `lace-extension:${
    process.env.EXPO_PUBLIC_MELD_CHECKOUT_URL ?? ''
  }`,
  transformer: {
    babelTransformerPath: require.resolve('react-native-svg-transformer'),
    getTransformOptions: async () => ({
      transform: {
        experimentalImportSupport: true,
        inlineRequires: true,
      },
    }),
    unstable_allowRequireContext: true,
  },
  resolver: {
    blockList: [/.*\.scss$/, /.*\.sass$/], // Ignore .scss files,
    assetExts: assetExts.filter(
      extension =>
        extension !== 'svg' && //loaded via react-native-svg only
        extension !== 'scss' && // exclude scss as not used in lace-mobile
        extension !== 'sass', //  exclude sass as not used in lace-mobile
    ),
    sourceExts: [
      ...sourceExts,
      isWebContext ? 'web.tsx' : 'tsx',
      'cjs',
      'mjs',
      'svg',
    ],
    nodeModulesPaths: [
      path.resolve(projectRoot, 'node_modules'),
      path.resolve(workspaceRoot, 'node_modules'),
    ],
    extraNodeModules: {
      'get-port-please': require.resolve('empty-module'),
      net: require.resolve('empty-module'),
      fs: require.resolve('empty-module'),
      os: require.resolve('empty-module'),
      path: require.resolve('empty-module'),
      dns: require.resolve('empty-module'),
      tls: require.resolve('empty-module'),
      child_process: require.resolve('empty-module'),
      perf_hooks: require.resolve('empty-module'),
      // buffer: require.resolve('@craftzdog/react-native-buffer'),
      // crypto: require.resolve('react-native-quick-crypto'),
      stream: require.resolve('readable-stream'),
    },
  },
};

const withNxMetroResult = withNxMetro(
  mergeConfig(defaultConfig, customConfig),
  {
    // Change this to true to see debugging info.
    // Useful if you have issues resolving modules
    debug: true,
    // all the file extensions used for imports other than 'ts', 'tsx', 'js', 'jsx', 'json'
    extensions: [],
    // Specify folders to watch, in addition to Nx defaults (workspace libraries and node_modules)
    watchFolders: [workspaceRoot],
  },
);

const patchNxConfig = nxConfig => {
  // withNxMetro sets projectRoot to the workspace root, but Expo SDK 56's babel
  // transformer resolves the project's babel config relative to projectRoot. With
  // the workspace root it picks up the root babel.config.json (babelrcRoots), which
  // babel rejects inside an `extends`ed file, and looks for a non-existent root
  // .babelrc.js. Pointing projectRoot back at the app dir lets Expo resolve this
  // app's own .babelrc.js. Workspace libraries stay resolvable via watchFolders.
  nxConfig.projectRoot = projectRoot;
  const nxResolver = nxConfig.resolver.resolveRequest.bind(nxConfig.resolver);
  nxConfig.resolver.resolveRequest = (context, moduleName, platform) => {
    if (
      moduleName === './RCTNetworking' ||
      moduleName === 'react-native/Libraries/Network/RCTNetworking' ||
      moduleName.includes('Utilities/BackHandler') ||
      moduleName.includes('Utilities/Platform') ||
      moduleName.includes('PlatformColorValueTypes') ||
      moduleName.includes('BaseViewConfig') ||
      moduleName.includes('legacySendAccessibilityEvent')
    ) {
      return { type: 'empty' };
    }
    if (moduleName.startsWith('node:')) {
      return nxResolver(context, moduleName.replace('node:', ''), platform);
    }
    if (moduleName.endsWith('.scss') || moduleName.endsWith('.sass')) {
      return { type: 'empty' }; // Exclude styling entirely
    }
    // Stub the WASM-backed cip8 helpers in @cardano-sdk/key-management that
    // import @emurgo/cardano-message-signing-nodejs (fails to init in Metro).
    // The pure-TS cip8/coseUtils.js helpers we actually use stay reachable.
    if (
      context.originModulePath.includes('@cardano-sdk/key-management/dist') &&
      (moduleName === './util.js' ||
        moduleName === './cip30signData.js' ||
        moduleName === './util' ||
        moduleName === './cip30signData')
    ) {
      return { type: 'empty' };
    }
    // Stub the WASM-backed @emurgo/cardano-message-signing-* packages. Same root
    // cause as the key-management cip8 stub above: the package's entry statically
    // imports `cardano_message_signing_bg.wasm`, which Metro can't process (it
    // dies with "Failed to get the SHA-1" during `expo export`). @blaze-cardano/wallet
    // (pulled in transitively via @realfi-co/realfi-partner-sdk) dynamically imports it for
    // CIP-8 data signing, which is already non-functional in the Metro build. The
    // RealFi tx-building flow doesn't touch it, so stubbing removes the wasm from the graph.
    if (
      moduleName === '@emurgo/cardano-message-signing-browser' ||
      moduleName === '@emurgo/cardano-message-signing-nodejs'
    ) {
      return { type: 'empty' };
    }
    // Stub @blaze-cardano/vm's WASM-backed local UPLC evaluator. Same root cause
    // as the emurgo stub above: @blaze-cardano/uplc statically imports
    // `uplc_wasm_bg.wasm`, which Metro can't process (it dies resolving the
    // wasm during `expo export`). RealFi uses it only to evaluate execution
    // units for the order-CANCEL transaction, and that build runs in the
    // service worker (webpack, `asyncWebAssembly`), never in the Metro-bundled
    // tab UI — so stubbing removes the wasm from the graph without losing
    // function.
    if (moduleName === '@blaze-cardano/vm') {
      return { type: 'empty' };
    }
    // Stub the RealFi partner SDK's EVM subtree. Its main entry statically
    // imports `evm/partner.js` + `evm/index.js` (SDK 2.21+), which pull in `viem`
    // (and `viem/chains` via a dynamic import Metro resolves statically). Lace
    // only ever uses the Cardano surface (RealfiSDK.cardano / SundaeSwap), so the
    // EVM path is dead weight here and viem doesn't resolve cleanly in Metro —
    // excluding the whole evm/ subtree keeps viem out of the tab bundle. Same
    // rationale as the @blaze-cardano/vm stub above.
    if (
      context.originModulePath.includes('@realfi-co/realfi-partner-sdk') &&
      /(^|\/)evm\//.test(moduleName)
    ) {
      return { type: 'empty' };
    }
    // Exclude @sentry/browser's lazyLoadIntegration - it contains a hard-coded
    // "https://browser.sentry-cdn.com" string that Chrome Web Store flags as
    // remotely hosted code under MV3. Mirror of the webpack stub in
    // webpack/sentry-lazy-load-stub.js / base/serviceworker.webpack.config.js.
    if (
      context.originModulePath.includes('@sentry') &&
      moduleName.includes('lazyLoadIntegration')
    ) {
      return { type: 'empty' };
    }
    // Stub expo-camera's web QR scanner. Its module top-level synchronously spawns
    // a Web Worker that importScripts() jsQR from https://cdn.jsdelivr.net — remotely
    // hosted code, forbidden under MV3 CSP. QR scanning is mobile-only (the scan
    // button is gated `!isWeb` in RecipientInput), so on web this hook is never
    // invoked and CameraView never mounts. With EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH
    // the optimizer eager-evaluates the module at boot, firing the CDN load on app
    // load; stubbing removes both the dead code and the CSP violation. Mirror of the
    // @sentry lazyLoadIntegration stub above.
    if (
      context.originModulePath.includes('expo-camera') &&
      moduleName.includes('useWebQRScanner')
    ) {
      return { type: 'empty' };
    }
    // Exclude @effect/platform's HttpApiScalar module - it contains a CDN reference to
    // @scalar/api-reference (cdn.jsdelivr.net) that violates Chrome Web Store MV3 policy
    // which prohibits remotely hosted code. HttpApiScalar is server-side API docs tooling
    // with no role in a browser extension bundle.
    // Dependency chain: blockchain-midnight → wallet-sdk-facade → wallet-sdk-capabilities
    //   → wallet-sdk-prover-client → @effect/platform → HttpApiScalar (CDN reference)
    if (
      moduleName.includes('HttpApiScalar') &&
      context.originModulePath.includes('@effect/platform')
    ) {
      return { type: 'empty' };
    }
    // These are UI exclusions, not dependency imports. Keep both namespaces
    // while legacy dependencies still reference @midnight-ntwrk.
    const midnightUiExcludedImports = [
      './workaround-for-importing-midnight-ledger',
      '@midnight-ntwrk/ledger-v8',
      '@midnightntwrk/ledger-v8',
      '@midnightntwrk/ledger-v9',
      // Local proving runs in the webpack-bundled service worker. Metro's
      // tab UI must not import the engine's WebAssembly binary.
      '@midnight-ntwrk/zkir-v2',
      '@midnightntwrk/zkir-v2',
      '@midnightntwrk/wallet-sdk-indexer-client',
      '@midnightntwrk/wallet-sdk-node-client',
      '@midnightntwrk/wallet-sdk-runtime',
      '@midnightntwrk/wallet-sdk-shielded',
      '@midnightntwrk/wallet-sdk-utilities',
      '@midnight-ntwrk/onchain-runtime-v3',
      // compact-runtime 0.21 (via the Veritee verifier) moved to the v4
      // runtime under the @midnightntwrk scope. Attestation runs in the
      // webpack-bundled service worker; the tab UI must not import its wasm.
      '@midnightntwrk/onchain-runtime-v4',
    ];
    if (midnightUiExcludedImports.some(name => moduleName.startsWith(name))) {
      return { type: 'empty' };
    }
    // Load feature-flags.override instead if it exists
    if (
      moduleName.includes('feature-flags') ||
      moduleName.endsWith('feature-flags')
    ) {
      const fs = require('fs');
      const testFlags = path.resolve(
        projectRoot,
        'test/feature-flags.hermetic.ts',
      );
      if (context.originModulePath === testFlags) {
        return nxResolver(context, moduleName, platform);
      }
      if (process.env.LACE_E2E_FEATURE_FLAGS === '1') {
        return { type: 'sourceFile', filePath: testFlags };
      }

      // Check if the actual override file exists
      const overridePath = path.resolve(
        projectRoot,
        'src',
        'feature-flags.override.ts',
      );

      const exists = fs.existsSync(overridePath);

      if (exists) {
        // Use override file if it exists
        return { type: 'sourceFile', filePath: overridePath };
      }
    }
    const resolution = nxResolver(context, moduleName, platform);
    // RealFi partner-SDK graph: root-copy typebox ESM→CJS and the
    // @blaze-cardano/data entry that must follow it — shared with the
    // other metro config (rationale + nested-copy scoping in the helper).
    return rewriteRealfiEsmToCjs(resolution) ?? resolution;
  };
  return nxConfig;
};

module.exports =
  typeof withNxMetroResult?.then === 'function'
    ? withNxMetroResult.then(patchNxConfig)
    : patchNxConfig(withNxMetroResult);
