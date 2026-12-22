export const resolveApiUrls = ({
  envBase,
  isDev,
  origin,
  useCrossOriginApi = false,
}) => {
  const explicitBase = envBase?.trim() || '';
  const useExplicitApi = isDev || useCrossOriginApi;
  const rawApiBase = useExplicitApi && explicitBase ? explicitBase : '/api/v1';
  const apiBaseUrl = rawApiBase.endsWith('/api')
    ? `${rawApiBase}/v1`
    : rawApiBase;

  let socketBaseUrl = origin;
  if (explicitBase) {
    const explicitSocketBase = explicitBase
      .replace(/\/api\/v1\/?$/, '')
      .replace(/\/api\/?$/, '');
    if (explicitSocketBase && explicitSocketBase !== apiBaseUrl) {
      socketBaseUrl = explicitSocketBase;
    }
  }

  return { apiBaseUrl, socketBaseUrl };
};
