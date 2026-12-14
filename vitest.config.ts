import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/unit/**/*.test.ts', 'tests/slow/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**', 'dist/**', 'release/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: [
        'src/main/browserData/locale.ts',
        'src/main/cookies/cookieParser.ts',
        'src/main/egress/egressService.ts',
        'src/main/fingerprint/consistency.ts',
        'src/main/irisport/**/*.ts',
        'src/main/wallets/vaultCrypto.ts',
        'src/shared/fingerprint.ts'
      ],
      exclude: ['**/*.test.ts', '**/*.spec.ts', '**/node_modules/**'],
      thresholds: {
        lines: 60,
        functions: 60,
        branches: 60,
        statements: 60
      }
    }
  }
});
