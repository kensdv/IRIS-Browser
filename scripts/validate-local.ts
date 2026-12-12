// This script is executed with `ts-node scripts/validate-local.ts`.
// The repository tsconfig emits ES modules, which ts-node 10 does not execute
// correctly on Node 26 for files with top-level `import` statements. Use
// CommonJS `require` so the script runs under the default ts-node setup, and
// load the compiled service when available (falling back to the TS source).
const path: typeof import('path') = require('path');
const fs: typeof import('fs') = require('fs');
const os: typeof import('os') = require('os');

type IrisportServiceModule = typeof import('../src/main/irisport/irisportService');
let IrisportService: IrisportServiceModule['IrisportService'];
try {
  ({ IrisportService } = require('../dist/main/irisport/irisportService.js') as IrisportServiceModule);
} catch {
  ({ IrisportService } = require('../src/main/irisport/irisportService') as IrisportServiceModule);
}

const OUTPUT_DIR = path.join(os.tmpdir(), 'iris-validation');
const REPORT_PATH = path.join(OUTPUT_DIR, 'report.json');

function findIrisportFixtures(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findIrisportFixtures(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.irisport')) {
      results.push(fullPath);
    }
  }
  return results;
}

function resolveFixture(): string | undefined {
  const preferred = path.join(__dirname, '..', 'tests', 'fixtures', 'irisport', 'valid.irisport');
  if (fs.existsSync(preferred)) return preferred;

  const searchDirs = [
    path.join(__dirname, '..', 'tests', 'unit', 'temp'),
    path.join(__dirname, '..', 'tests', 'fixtures')
  ];

  for (const dir of searchDirs) {
    const found = findIrisportFixtures(dir);
    if (found.length === 0) continue;
    // Prefer a bundle whose name suggests it is valid, otherwise use the first.
    const preferredByName = found.find((p) => /valid/i.test(path.basename(p)) && !/invalid/i.test(path.basename(p)));
    return preferredByName ?? found[0];
  }

  return undefined;
}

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
  const testBundlePath = resolveFixture();

  if (testBundlePath) {
    console.log(`Testing import of fixture bundle: ${testBundlePath}`);
    const result = await IrisportService.import(testBundlePath);

    report.profiles.push({
      source: testBundlePath,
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
    console.log('No fixture bundle found under tests/fixtures or tests/unit/temp - skipping import test');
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

  if (report.summary.total === 0) {
    console.log('\n✓ No fixture available; pipeline check skipped');
  } else if (report.summary.failed === 0) {
    console.log('\n✓ All fixture bundles imported successfully');
  } else {
    console.log('\n✗ One or more fixture imports failed');
    process.exitCode = 1;
  }
}

runValidation().catch((error) => {
  console.error('Validation failed:', error);
  process.exitCode = 1;
});
