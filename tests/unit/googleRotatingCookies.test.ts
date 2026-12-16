import { describe, it, expect } from 'vitest';
import { repairGoogleRotatingCookies } from '../../src/main/cookies/googleRotatingCookies';

describe('repairGoogleRotatingCookies', () => {
  const now = 1_800_000_000_000;
  const hour = 3600 * 1000;

  it('extends an expired RTS cookie from its matching PSIDTS cookie', () => {
    const cookies = [
      {
        domain: '.google.com',
        name: '__Secure-1PSIDRTS',
        value: 'fresh-value',
        path: '/',
        expires: now - hour,
      },
      {
        domain: '.google.com',
        name: '__Secure-1PSIDTS',
        value: 'fresh-value',
        path: '/',
        expires: now + 365 * 24 * hour,
      },
    ];

    const repaired = repairGoogleRotatingCookies(cookies, now);
    expect(repaired[0].expires).toBe(now + 365 * 24 * hour);
    expect(repaired[1].expires).toBe(now + 365 * 24 * hour);
  });

  it('extends both 1P and 3P RTS cookies independently', () => {
    const cookies = [
      { domain: '.google.com', name: '__Secure-1PSIDRTS', value: 'a', path: '/', expires: now - 1 },
      { domain: '.google.com', name: '__Secure-1PSIDTS', value: 'a', path: '/', expires: now + 2 * hour },
      { domain: '.google.com', name: '__Secure-3PSIDRTS', value: 'b', path: '/', expires: now + 5 * 60 * 1000 },
      { domain: '.google.com', name: '__Secure-3PSIDTS', value: 'b', path: '/', expires: now + 3 * hour },
    ];

    const repaired = repairGoogleRotatingCookies(cookies, now);
    expect(repaired[0].expires).toBe(now + 2 * hour);
    expect(repaired[2].expires).toBe(now + 3 * hour);
  });

  it('leaves a healthy RTS expiry and non-Google cookies alone', () => {
    const cookies = [
      { domain: '.google.com', name: '__Secure-1PSIDRTS', value: 'a', path: '/', expires: now + 24 * hour },
      { domain: '.google.com', name: '__Secure-1PSIDTS', value: 'a', path: '/', expires: now + 365 * 24 * hour },
      { domain: '.example.com', name: '__Secure-1PSIDRTS', value: 'b', path: '/', expires: now - hour },
      { domain: '.example.com', name: '__Secure-1PSIDTS', value: 'b', path: '/', expires: now + 365 * 24 * hour },
    ];

    const repaired = repairGoogleRotatingCookies(cookies, now);
    expect(repaired[0].expires).toBe(now + 24 * hour);
    expect(repaired[2].expires).toBe(now - hour);
  });

  it('does not extend an RTS cookie when its value is empty or PSIDTS is expired', () => {
    const cookies = [
      { domain: '.google.com', name: '__Secure-1PSIDRTS', value: '', path: '/', expires: now - hour },
      { domain: '.google.com', name: '__Secure-1PSIDTS', value: '', path: '/', expires: now + 24 * hour },
      { domain: '.google.com', name: '__Secure-3PSIDRTS', value: 'a', path: '/', expires: now - hour },
      { domain: '.google.com', name: '__Secure-3PSIDTS', value: 'a', path: '/', expires: now - hour },
    ];

    const repaired = repairGoogleRotatingCookies(cookies, now);
    expect(repaired[0].expires).toBe(now - hour);
    expect(repaired[2].expires).toBe(now - hour);
  });
});
