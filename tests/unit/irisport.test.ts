import { describe, it, expect, beforeAll } from 'vitest';
import { IrisportService } from '../../src/main/irisport/irisportService';
import admZip from 'adm-zip';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

describe('IrisportService', () => {
  const testOutputDir = path.join(__dirname, 'temp');
  
  beforeAll(() => {
    if (!fs.existsSync(testOutputDir)) {
      fs.mkdirSync(testOutputDir, { recursive: true });
    }
  });

  it('should parse a valid .irisport bundle', async () => {
    // Create a valid test bundle
    const zip = new admZip();
    const manifest = {
      formatVersion: "1.0",
      exportedAt: Date.now(),
      sourceBrowser: "Chrome",
      sourceOS: "Windows",
      sourceProfileName: "Test",
      machineHostname: "test",
      cookieCount: 1,
      isEncrypted: false
    };
    const cookies = [{ domain: ".test.com", name: "test", value: "val", path: "/", expires: 0, httpOnly: false, secure: false, sameSite: "no_restriction" }];
    const fingerprint = { platform: "Win32", userAgent: "Mozilla/5.0", screenWidth: 1920, screenHeight: 1080, timezone: "America/New_York", language: "en-US", webglVendor: "Google Inc.", webglRenderer: "ANGLE", fonts: [] };
    const egress = { observedPublicIp: "1.2.3.4", country: "US", region: "CA", city: "San Francisco", asn: "AS15169", ipType: "residential", timezone: "America/Los_Angeles", sourceVpnDetected: false };

    zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest)));
    zip.addFile('cookies.json', Buffer.from(JSON.stringify(cookies)));
    zip.addFile('fingerprint.json', Buffer.from(JSON.stringify(fingerprint)));
    zip.addFile('egress.json', Buffer.from(JSON.stringify(egress)));
    zip.addFile('localstorage.json', Buffer.from('[]'));
    zip.addFile('README.txt', Buffer.from('Test'));

    const bundlePath = path.join(testOutputDir, 'test-valid.irisport');
    zip.writeZip(bundlePath);

    const result = await IrisportService.import(bundlePath);
    
    expect(result.valid).toBe(true);
    expect(result.manifest).toBeDefined();
    expect(result.manifest.sourceBrowser).toBe('Chrome');
    expect(result.cookies).toHaveLength(1);
    expect(result.fingerprint).toBeDefined();
    expect(result.egress).toBeDefined();
  });

  it('should reject bundle with missing manifest', async () => {
    const zip = new admZip();
    zip.addFile('cookies.json', Buffer.from('[]'));
    zip.addFile('meta.json', Buffer.from('{}'));

    const bundlePath = path.join(testOutputDir, 'test-no-manifest.irisport');
    zip.writeZip(bundlePath);

    const result = await IrisportService.import(bundlePath);
    
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('manifest.json not found in bundle');
  });

  it('should reject bundle with unsupported format version', async () => {
    const zip = new admZip();
    const manifest = { formatVersion: "999.0", exportedAt: Date.now(), sourceBrowser: "Chrome", sourceOS: "Windows", sourceProfileName: "Test", machineHostname: "test", cookieCount: 0, isEncrypted: false };
    zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest)));
    zip.addFile('meta.json', Buffer.from('{}'));

    const bundlePath = path.join(testOutputDir, 'test-bad-version.irisport');
    zip.writeZip(bundlePath);

    const result = await IrisportService.import(bundlePath);
    
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toContain('Unsupported format version');
  });

  it('should require passphrase for encrypted bundle', async () => {
    const zip = new admZip();
    const manifest = { formatVersion: "1.0", exportedAt: Date.now(), sourceBrowser: "Chrome", sourceOS: "Windows", sourceProfileName: "Test", machineHostname: "test", cookieCount: 0, isEncrypted: true };
    zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest)));
    zip.addFile('cookies.json', Buffer.from('encrypted'));
    zip.addFile('meta.json', Buffer.from('{}'));

    const bundlePath = path.join(testOutputDir, 'test-encrypted.irisport');
    zip.writeZip(bundlePath);

    const result = await IrisportService.import(bundlePath);
    
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Bundle is encrypted but no passphrase provided');
  });

  it('should calculate fingerprint completeness score', () => {
    const completeFingerprint = {
      platform: "Win32",
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      screenWidth: 1920,
      screenHeight: 1080,
      timezone: "America/New_York",
      language: "en-US",
      webglVendor: "Google Inc.",
      webglRenderer: "ANGLE",
      fonts: ["Arial", "Times New Roman"]
    };

    const score = IrisportService.calculateFingerprintCompleteness(completeFingerprint);
    
    expect(score).toBeGreaterThan(80);
  });

  it('should generate consistent preset for OS/browser combination', () => {
    const preset = IrisportService.generateConsistentPreset("Windows", "Chrome");
    
    expect(preset.platform).toBe("Win32");
    expect(preset.userAgent).toContain("Windows NT 10.0");
    expect(preset.userAgent).toContain("Chrome");
    expect(preset.language).toBe("en-US");
  });
});
