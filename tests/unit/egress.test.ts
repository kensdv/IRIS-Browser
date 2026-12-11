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
});
