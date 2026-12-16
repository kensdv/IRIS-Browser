import { describe, it, expect } from 'vitest';
import { CookieParser } from '../../src/main/cookies/cookieParser';

describe('CookieParser', () => {
  const parser = new CookieParser();

  it('should parse Netscape cookies.txt format', async () => {
    const input = `# Netscape HTTP Cookie File
.example.com	TRUE	/	TRUE	9999999999	session_id	abc123
.test.com	FALSE	/	FALSE	9999999999	user_pref	dark_mode`;

    const result = await parser.parse(input);
    
    expect(result.cookies).toHaveLength(2);
    expect(result.cookies[0].domain).toBe('.example.com');
    expect(result.cookies[0].name).toBe('session_id');
    expect(result.cookies[0].value).toBe('abc123');
    expect(result.cookies[0].path).toBe('/');
    expect(result.cookies[0].httpOnly).toBe(false);
    expect(result.cookies[0].secure).toBe(true);
    expect(result.format).toBe('Netscape');
  });

  it('should handle CRLF and #HttpOnly_ Netscape files', async () => {
    const input = [
      '# Netscape HTTP Cookie File',
      '#HttpOnly_.google.com\tTRUE\t/\tTRUE\t1810960807\tSID\tvalue-with-no-cr',
      '.google.com\tTRUE\t/\tFALSE\t1810960807\tNID\tplain-value'
    ].join('\r\n');

    const result = await parser.parse(input);

    expect(result.cookies).toHaveLength(2);
    expect(result.cookies[0].domain).toBe('.google.com');
    expect(result.cookies[0].name).toBe('SID');
    expect(result.cookies[0].value).toBe('value-with-no-cr');
    expect(result.cookies[0].httpOnly).toBe(true);
    expect(result.cookies[1].value).toBe('plain-value');
    expect(result.cookies[1].httpOnly).toBe(false);
  });

  it('should parse EditThisCookie JSON format', async () => {
    const input = JSON.stringify([
      {
        domain: '.example.com',
        name: 'session_id',
        value: 'abc123',
        path: '/',
        expirationDate: Date.now() / 1000 + 86400,
        hostOnly: false,
        httpOnly: true,
        secure: true,
        sameSite: 'no_restriction'
      }
    ]);

    const result = await parser.parse(input);
    
    expect(result.cookies).toHaveLength(1);
    expect(result.cookies[0].domain).toBe('.example.com');
    expect(result.cookies[0].name).toBe('session_id');
    expect(result.cookies[0].httpOnly).toBe(true);
    expect(result.cookies[0].expires).toBeGreaterThan(Date.now());
    expect(result.cookies[0].sameSite).toBe('none');
    expect(result.format).toBe('EditThisCookie');
  });

  it('should parse Playwright storageState format', async () => {
    const input = JSON.stringify({
      cookies: [
        {
          domain: '.example.com',
          name: 'session_id',
          value: 'abc123',
          path: '/',
          expires: Date.now() / 1000 + 86400,
          httpOnly: true,
          secure: true,
          sameSite: 'Lax'
        }
      ],
      origins: []
    });

    const result = await parser.parse(input);
    
    expect(result.cookies).toHaveLength(1);
    expect(result.cookies[0].domain).toBe('.example.com');
    expect(result.cookies[0].name).toBe('session_id');
    expect(result.cookies[0].expires).toBeGreaterThan(Date.now());
    expect(result.format).toBe('Playwright');
  });

  it('should parse document.cookie string', async () => {
    const input = 'a=1; b=2; c=3';

    const result = await parser.parse(input);
    
    expect(result.cookies).toHaveLength(3);
    expect(result.cookies[0].name).toBe('a');
    expect(result.cookies[0].value).toBe('1');
    expect(result.format).toBe('Document.cookie');
  });

  it('should handle unicode values', async () => {
    const input = 'name=café; emoji=🎉';

    const result = await parser.parse(input);
    
    expect(result.cookies).toHaveLength(2);
    expect(result.cookies[0].value).toBe('café');
    expect(result.cookies[1].value).toBe('🎉');
  });

  it('should handle expired cookies', async () => {
    const input = `# Netscape HTTP Cookie File
.example.com	TRUE	/	FALSE	1234567890	expired	value`;

    const result = await parser.parse(input);
    
    expect(result.cookies).toHaveLength(1);
    expect(result.cookies[0].name).toBe('expired');
    expect(result.cookies[0].expires).toBeLessThan(Date.now());
  });

  it('should handle null sameSite', async () => {
    const input = JSON.stringify([
      {
        domain: '.example.com',
        name: 'test',
        value: 'val',
        path: '/',
        expirationDate: Date.now() / 1000 + 86400,
        hostOnly: false,
        httpOnly: false,
        secure: false,
        sameSite: null
      }
    ]);

    const result = await parser.parse(input);
    
    expect(result.cookies).toHaveLength(1);
    expect(result.cookies[0].sameSite).toBe('lax');
  });

  it('should parse ChromElevator raw cookies and restore Google SameSite=None', async () => {
    const input = JSON.stringify({
      cookies: [
        {
          host: '.google.com',
          name: '__Secure-3PSID',
          value: 'token',
          path: '/',
          expires: 13300000000000000,
          is_secure: true,
          is_httponly: true,
          same_site: 'lax'
        },
        {
          domain: '.google.com',
          name: '__Secure-OSID',
          value: 'osid',
          path: '/',
          is_secure: true,
          same_site: 'lax'
        },
        {
          domain: '.google.com',
          name: 'SID',
          value: 'sid',
          path: '/',
          secure: false,
          same_site: 'lax'
        }
      ],
      origins: []
    });

    const result = await parser.parse(input, 'cookies.json');
    expect(result.cookies).toHaveLength(3);
    expect(result.cookies[0].domain).toBe('.google.com');
    expect(result.cookies[0].secure).toBe(true);
    expect(result.cookies[0].httpOnly).toBe(true);
    expect(result.cookies[0].expires).toBeGreaterThan(0);
    expect(result.cookies[0].expires).toBeLessThan(Date.now() + 10 * 365 * 86400 * 1000);
    expect(result.cookies[0].sameSite).toBe('none');
    expect(result.cookies[1].sameSite).toBe('none');
    expect(result.cookies[2].sameSite).toBe('lax');
  });
});
