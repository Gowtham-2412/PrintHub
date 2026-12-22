import { describe, expect, it } from 'vitest';
import { resolveApiUrls } from '../services/apiUrlConfig';

describe('API URL resolution', () => {
  it('uses same-origin API proxy in production while preserving direct Socket.IO URL', () => {
    const urls = resolveApiUrls({
      envBase: 'https://printhub-server-bkvq.onrender.com/api/v1',
      isDev: false,
      origin: 'https://printhub-sigma.vercel.app',
      useCrossOriginApi: false,
    });

    expect(urls.apiBaseUrl).toBe('/api/v1');
    expect(urls.socketBaseUrl).toBe('https://printhub-server-bkvq.onrender.com');
  });

  it('uses explicit cross-origin API when opted in', () => {
    const urls = resolveApiUrls({
      envBase: 'https://api.example.com/api/v1',
      isDev: false,
      origin: 'https://app.example.com',
      useCrossOriginApi: true,
    });

    expect(urls.apiBaseUrl).toBe('https://api.example.com/api/v1');
    expect(urls.socketBaseUrl).toBe('https://api.example.com');
  });
});
