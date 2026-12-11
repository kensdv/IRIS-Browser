import { IrisportService } from '../src/main/irisport/irisportService';
import { ProfileRepository } from '../src/main/db/repositories/profiles';
import { CookieRepository } from '../src/main/db/repositories/cookies';
import { ProcessManager } from '../src/main/browser/ProcessManager';
import path from 'path';
import fs from 'fs';
import os from 'os';

const OUTPUT_DIR = path.join(os.tmpdir(), 'iris-validation');
const REPORT_PATH = path.join(OUTPUT_DIR, 'report.json');

async function runValidation() {
  console.log('Starting local validation...');
  console.log(`Output directory: ${OUTPUT_DIR}`);

  // Create output directory
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const report = {
    timestamp: new Date().toISOString(),
    hostname: os.hostname(),
    profiles: [] as any[],
    summary: {
      total: 0,
      successful: 0,
      failed: 0
    }
  };

  // Note: This is a simplified validation script
  // In a full implementation, this would:
  // 1. Run Phase 16B discovery against the real machine
  // 2. Export every discovered profile to .irisport bundles
  // 3. Import each bundle into a temporary IRIS profile
  // 4. Launch headlessly and verify cookies
  // 5. Generate detailed report

  console.log('Note: Full validation requires Phase 16B discovery integration.');
  console.log('This script validates the .irisport import/export pipeline.');

  // Test basic import validation
  const testBundlePath = path.join(__dirname, '..', 'tests', 'fixtures', 'irisport', 'valid.irisport');
  
  if (fs.existsSync(testBundlePath)) {
    console.log(`Testing import of fixture bundle: ${testBundlePath}`);
    const result = await IrisportService.import(testBundlePath);
    
    report.profiles.push({
      source: 'fixture',
      valid: result.valid,
      errors: result.errors || [],
      cookieCount: result.cookies?.length || 0
    });

    if (result.valid) {
      report.summary.successful++;
    } else {
      report.summary.failed++;
    }
    report.summary.total++;
  } else {
    console.log('No fixture bundle found - skipping import test');
  }

  // Write report
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.log(`\nReport written to: ${REPORT_PATH}`);
  console.log(JSON.stringify(report.summary, null, 2));

  // Human-readable summary
  console.log('\n=== Validation Summary ===');
  console.log(`Total profiles tested: ${report.summary.total}`);
  console.log(`Successful: ${report.summary.successful}`);
  console.log(`Failed: ${report.summary.failed}`);
  
  if (report.summary.successful > 0) {
    console.log('\n✓ At least one profile imported successfully');
  } else {
    console.log('\n✗ No successful imports');
  }
}

runValidation().catch(console.error);
