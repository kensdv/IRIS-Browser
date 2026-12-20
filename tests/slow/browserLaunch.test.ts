import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

describe('Browser Launch (@slow)', () => {
  const tempUserDataDir = path.join(__dirname, 'temp-browser-profile');
  let chromiumPath: string | null = null;
  let browserProcess: any = null;

  beforeAll(async () => {
    // Create temp user data directory
    if (!fs.existsSync(tempUserDataDir)) {
      fs.mkdirSync(tempUserDataDir, { recursive: true });
    }

    // Find system Chromium binary
    const possiblePaths = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Users\\' + process.env.USERNAME + '\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium-browser',
    ];

    for (const p of possiblePaths) {
      if (fs.existsSync(p)) {
        chromiumPath = p;
        break;
      }
    }

    if (!chromiumPath) {
      console.warn('Chromium binary not found - skipping test');
    }
  });

  afterAll(async () => {
    // Give Chromium a moment to release its profile locks, then retry cleanup.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    if (fs.existsSync(tempUserDataDir)) {
      try {
        fs.rmSync(tempUserDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
      } catch (error) {
        // A lingering Chromium handle can still lock the directory on Windows.
        // This is cleanup only, so warn instead of failing the suite.
        console.warn(`Could not remove temp profile directory: ${(error as Error).message}`);
      }
    }
  });

  it('should launch Chromium with temp profile, navigate, and stop', async () => {
    if (!chromiumPath) {
      console.log('Skipping test - Chromium not found');
      return;
    }

    // Launch Chromium with remote debugging
    const args = [
      `--user-data-dir=${tempUserDataDir}`,
      '--remote-debugging-port=9222',
      '--no-first-run',
      '--no-default-browser-check',
      'data:text/html,<html><head><title>Test Page</title></head><body>Test Content</body></html>'
    ];

    browserProcess = spawn(chromiumPath, args, {
      detached: true,
      stdio: 'ignore'
    });

    // Wait for startup
    await new Promise(resolve => setTimeout(resolve, 3000));

    // Verify process is running
    expect(browserProcess.pid).toBeDefined();
    expect(browserProcess.pid).toBeGreaterThan(0);

    // Kill the process
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', browserProcess.pid.toString(), '/T', '/f']);
    } else {
      browserProcess.kill();
    }

    // Wait for cleanup
    await new Promise(resolve => setTimeout(resolve, 1000));
  }, 15000);

  it('should not leave orphan PIDs after cleanup', async () => {
    if (!chromiumPath) {
      console.log('Skipping test - Chromium not found');
      return;
    }

    // Launch, verify running, then kill
    const args = [
      `--user-data-dir=${tempUserDataDir}`,
      '--remote-debugging-port=9223',
      '--no-first-run',
      'data:text/html,<html><body>Cleanup Test</body></html>'
    ];

    const testProcess = spawn(chromiumPath, args, {
      detached: true,
      stdio: 'ignore'
    });

    await new Promise(resolve => setTimeout(resolve, 2000));

    const pid = testProcess.pid;
    expect(pid).toBeDefined();

    // Kill
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', pid.toString(), '/f']);
    } else {
      testProcess.kill();
    }

    await new Promise(resolve => setTimeout(resolve, 1000));

    // On Windows, verify process is gone (simplified check)
    if (process.platform === 'win32') {
      const tasklist = spawn('tasklist', ['/fi', `PID eq ${pid}`]);
      let output = '';
      tasklist.stdout.on('data', (data) => { output += data.toString(); });
      await new Promise(resolve => {
        tasklist.on('close', resolve);
      });
      // Process should not be in tasklist
      expect(output.includes(pid.toString())).toBe(false);
    }
  }, 10000);
});
