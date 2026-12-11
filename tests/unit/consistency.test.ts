import { describe, it, expect } from 'vitest';
import { ConsistencyEngine } from '../../src/main/fingerprint/consistency';

describe('ConsistencyEngine', () => {
  const engine = new ConsistencyEngine();

  it('should pass a valid Windows Chrome fingerprint', () => {
    const validFingerprint = {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      platform: 'Win32',
      vendor: 'Google Inc.',
      language: 'en-US',
      languages: ['en-US', 'en'],
      timezone: 'America/New_York',
      locale: 'en-US',
      screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelRatio: 1 },
      hardware: { hardwareConcurrency: 8, deviceMemory: 8 },
      webgl: { vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA GeForce RTX 3060 Ti)' },
      canvasNoiseSeed: 0,
      audioNoiseSeed: 0,
      fonts: ['Arial', 'Times New Roman', 'Verdana'],
      webrtcMode: 'proxy'
    };

    const issues = engine.validateFingerprint(validFingerprint);
    const errors = issues.filter(i => i.severity === 'error');
    
    expect(errors).toHaveLength(0);
  });

  it('should fail on UA vs platform mismatch (Mac UA + Win32 platform)', () => {
    const invalidFingerprint = {
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
      platform: 'Win32',
      vendor: 'Google Inc.',
      language: 'en-US',
      languages: ['en-US'],
      timezone: 'America/New_York',
      locale: 'en-US',
      screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelRatio: 1 },
      hardware: { hardwareConcurrency: 8, deviceMemory: 8 },
      webgl: { vendor: 'Google Inc.', renderer: 'ANGLE' },
      canvasNoiseSeed: 0,
      audioNoiseSeed: 0,
      fonts: ['Arial'],
      webrtcMode: 'proxy'
    };

    const issues = engine.validateFingerprint(invalidFingerprint);
    const errors = issues.filter(i => i.severity === 'error');
    
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some(e => e.message.includes('platform'))).toBe(true);
  });

  it('should fail on Chrome with non-Google vendor', () => {
    const invalidFingerprint = {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0',
      platform: 'Win32',
      vendor: 'Apple Inc.',
      language: 'en-US',
      languages: ['en-US'],
      timezone: 'America/New_York',
      locale: 'en-US',
      screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelRatio: 1 },
      hardware: { hardwareConcurrency: 8, deviceMemory: 8 },
      webgl: { vendor: 'Google Inc.', renderer: 'ANGLE' },
      canvasNoiseSeed: 0,
      audioNoiseSeed: 0,
      fonts: ['Arial'],
      webrtcMode: 'proxy'
    };

    const issues = engine.validateFingerprint(invalidFingerprint);
    const errors = issues.filter(i => i.severity === 'error');
    
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some(e => e.message.includes('vendor'))).toBe(true);
  });

  it('should warn on implausible screen dimensions', () => {
    const invalidFingerprint = {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0',
      platform: 'Win32',
      vendor: 'Google Inc.',
      language: 'en-US',
      languages: ['en-US'],
      timezone: 'America/New_York',
      locale: 'en-US',
      screen: { width: 99999, height: 99999, availWidth: 99999, availHeight: 99999, colorDepth: 24, pixelRatio: 1 },
      hardware: { hardwareConcurrency: 8, deviceMemory: 8 },
      webgl: { vendor: 'Google Inc.', renderer: 'ANGLE' },
      canvasNoiseSeed: 0,
      audioNoiseSeed: 0,
      fonts: ['Arial'],
      webrtcMode: 'proxy'
    };

    const issues = engine.validateFingerprint(invalidFingerprint);
    const warnings = issues.filter(i => i.severity === 'warning');
    
    expect(warnings.length).toBeGreaterThan(0);
  });

  it('should warn on hardwareConcurrency outside valid range', () => {
    const invalidFingerprint = {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0',
      platform: 'Win32',
      vendor: 'Google Inc.',
      language: 'en-US',
      languages: ['en-US'],
      timezone: 'America/New_York',
      locale: 'en-US',
      screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelRatio: 1 },
      hardware: { hardwareConcurrency: 128, deviceMemory: 8 },
      webgl: { vendor: 'Google Inc.', renderer: 'ANGLE' },
      canvasNoiseSeed: 0,
      audioNoiseSeed: 0,
      fonts: ['Arial'],
      webrtcMode: 'proxy'
    };

    const issues = engine.validateFingerprint(invalidFingerprint);
    const warnings = issues.filter(i => i.severity === 'warning');
    
    expect(warnings.length).toBeGreaterThan(0);
  });

  it('should calculate consistency score correctly', () => {
    const validFingerprint = {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0',
      platform: 'Win32',
      vendor: 'Google Inc.',
      language: 'en-US',
      languages: ['en-US', 'en'],
      timezone: 'America/New_York',
      locale: 'en-US',
      screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelRatio: 1 },
      hardware: { hardwareConcurrency: 8, deviceMemory: 8 },
      webgl: { vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA GeForce RTX 3060 Ti)' },
      canvasNoiseSeed: 0,
      audioNoiseSeed: 0,
      fonts: ['Arial', 'Times New Roman', 'Verdana', 'Georgia'],
      webrtcMode: 'proxy'
    };

    const issues = engine.validateFingerprint(validFingerprint);
    const score = engine.calculateScore(issues);
    
    expect(score).toBeGreaterThan(90);
  });

  it('should return lower score for incomplete fingerprint', () => {
    const incompleteFingerprint = {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      platform: 'MacIntel', // Wrong platform for UA
      vendor: 'Apple Inc.', // Wrong vendor for Chrome
      language: 'en-US',
      languages: ['en-US'],
      timezone: 'America/New_York',
      locale: 'en-US',
      screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelRatio: 1 },
      hardware: { hardwareConcurrency: 8, deviceMemory: 8 },
      webgl: { vendor: '', renderer: '' },
      canvasNoiseSeed: 0,
      audioNoiseSeed: 0,
      fonts: [],
      webrtcMode: 'proxy'
    };

    const issues = engine.validateFingerprint(incompleteFingerprint);
    const score = engine.calculateScore(issues);
    
    expect(score).toBeLessThan(90);
  });
});
