import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EgressService } from '../../src/main/egress/egressService';

// Mock node-fetch
vi.mock('node-fetch', () => ({
  default: vi.fn()
}));

describe('EgressService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should infer IP type from known VPN ASNs', () => {
    expect(EgressService.inferIPType('AS13335', 'Cloudflare')).toBe('vpn');
    expect(EgressService.inferIPType('AS15169', 'Google Cloud')).toBe('vpn');
    expect(EgressService.inferIPType('AS24940', 'Hetzner')).toBe('datacenter');
    expect(EgressService.inferIPType('AS16509', 'Amazon')).toBe('vpn');
  });

  it('should infer residential for unknown ASNs', () => {
    expect(EgressService.inferIPType('AS12345', 'Some ISP')).toBe('residential');
  });

  it('should infer datacenter for known datacenter ASNs', () => {
    expect(EgressService.inferIPType('AS24940', 'Hetzner')).toBe('datacenter');
    expect(EgressService.inferIPType('AS51167', 'Contabo')).toBe('datacenter');
  });

  it('should detect VPN in ISP name', () => {
    expect(EgressService.inferIPType('AS12345', 'NordVPN')).toBe('vpn');
    expect(EgressService.inferIPType('AS12345', 'ExpressVPN')).toBe('vpn');
  });

  it('should return timezone from country mapping', () => {
    expect(EgressService.getTimezoneFromGeo('US', 'California')).toBe('America/New_York');
    expect(EgressService.getTimezoneFromGeo('GB', '')).toBe('Europe/London');
    expect(EgressService.getTimezoneFromGeo('AE', 'Dubai')).toBe('Asia/Dubai');
    expect(EgressService.getTimezoneFromGeo('XX', 'Unknown')).toBe('UTC');
  });

  const actualNigeria = {
    ip: '197.210.1.1',
    country: 'Nigeria',
    countryCode: 'NG',
    region: 'Lagos',
    city: 'Lagos',
    asn: 'AS29465',
    ipType: 'residential' as const,
    timezone: 'Africa/Lagos'
  };

  it('matches an ISO country code against the full name ip-api returns', async () => {
    vi.spyOn(EgressService, 'getCurrentEgress').mockResolvedValue(actualNigeria);

    const result = await EgressService.checkEgressMatch(
      'profile-1',
      'proxy',
      undefined,
      JSON.stringify({ country: 'NG', timezone: 'Africa/Lagos' })
    );

    expect(result.passed).toBe(true);
    expect(result.mismatches).toEqual([]);
  });

  it('does not compare a city or timezone the profile never specified', async () => {
    vi.spyOn(EgressService, 'getCurrentEgress').mockResolvedValue(actualNigeria);

    const result = await EgressService.checkEgressMatch(
      'profile-2',
      'proxy',
      undefined,
      JSON.stringify({ country: 'NG' })
    );

    expect(result.passed).toBe(true);
    expect(result.mismatches).toEqual([]);
  });

  it('still reports a real country mismatch', async () => {
    vi.spyOn(EgressService, 'getCurrentEgress').mockResolvedValue(actualNigeria);

    const result = await EgressService.checkEgressMatch(
      'profile-3',
      'proxy',
      undefined,
      JSON.stringify({ country: 'US', timezone: 'America/New_York' })
    );

    expect(result.passed).toBe(false);
    expect(result.mismatches.join(' ')).toContain('Country mismatch');
  });
});
