import { useConfig } from '../config-context';

export const useBuyProvider = () => {
  const provider = useConfig().appConfig?.buyProvider;
  if (!provider?.url) return undefined;
  try {
    const url = new URL(provider.url);
    if (url.protocol === 'https:' && !url.username && !url.password)
      return provider;
  } catch {
    return undefined;
  }
};
