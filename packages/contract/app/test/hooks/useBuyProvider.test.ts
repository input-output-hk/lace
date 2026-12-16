/** @vitest-environment jsdom */
import { renderHook } from '@testing-library/react';
import { createElement, type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import { ConfigProvider } from '../../src/config-context';
import { useBuyProvider } from '../../src/hooks/useBuyProvider';

import type { AppConfig, ViewId } from '@lace-contract/module';

const renderProvider = (url: string) => {
  const appConfig = { buyProvider: { name: 'Meld', url } } as AppConfig;
  return renderHook(useBuyProvider, {
    wrapper: ({ children }) =>
      createElement(ConfigProvider, {
        children: children as ReactElement,
        viewId: 'test' as ViewId,
        appConfig,
      }),
  });
};

describe('Buy provider configuration', () => {
  it.each([
    '',
    'not a url',
    'http://meld.invalid',
    'https://user@meld.invalid',
    'javascript:alert(1)',
  ])('rejects an unsafe or missing checkout service (%s)', url => {
    expect(renderProvider(url).result.current).toBeUndefined();
  });
  it('returns the configured HTTPS service', () => {
    const url = 'https://meld.invalid/buy/checkout';
    const { result } = renderProvider(url);
    expect(result.current).toEqual({ name: 'Meld', url });
  });
});
