import { chromium } from 'playwright';

/**
 * Example: Connect to an IRIS profile via CDP
 * 
 * Prerequisites:
 * 1. IRIS Browser must be running
 * 2. API server must be enabled (default: http://127.0.0.1:50325)
 * 3. You need your API bearer token from Settings -> API
 */

const API_BASE = 'http://127.0.0.1:50325';
const API_TOKEN = 'your-api-token-here'; // Get this from IRIS Settings -> API

async function connectToIris(profileId: string) {
  try {
    // Start the profile via API
    console.log(`Starting profile ${profileId}...`);
    const startResponse = await fetch(`${API_BASE}/api/v1/profiles/${profileId}/start`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${API_TOKEN}`,
        'Content-Type': 'application/json'
      }
    });

    if (!startResponse.ok) {
      throw new Error(`Failed to start profile: ${startResponse.statusText}`);
    }

    const { wsEndpoint } = await startResponse.json();
    console.log(`Profile started. CDP endpoint: ${wsEndpoint}`);

    // Connect via Playwright's CDP
    const browser = await chromium.connectOverCDP(wsEndpoint);
    const context = browser.contexts()[0];
    const page = await context.newPage();

    // Navigate to a page
    console.log('Navigating to example.com...');
    await page.goto('https://example.com');

    // Get page title
    const title = await page.title();
    console.log(`Page title: ${title}`);

    // Your automation logic here
    // await page.fill('input[name="q"]', 'search query');
    // await page.press('input[name="q"]', 'Enter');
    // await page.waitForNavigation();

    // Close the browser
    await browser.close();
    console.log('Browser closed');

    // Stop the profile via API
    console.log('Stopping profile...');
    const stopResponse = await fetch(`${API_BASE}/api/v1/profiles/${profileId}/stop`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${API_TOKEN}`,
        'Content-Type': 'application/json'
      }
    });

    if (!stopResponse.ok) {
      console.error(`Failed to stop profile: ${stopResponse.statusText}`);
    } else {
      console.log('Profile stopped');
    }

  } catch (error) {
    console.error('Error:', error);
  }
}

// List all profiles
async function listProfiles() {
  const response = await fetch(`${API_BASE}/api/v1/profiles`, {
    headers: {
      'Authorization': `Bearer ${API_TOKEN}`
    }
  });

  if (response.ok) {
    const data = await response.json();
    console.log('Available profiles:');
    data.profiles.forEach((p: any) => {
      console.log(`  - ${p.name} (ID: ${p.id}, Running: ${p.running})`);
    });
  }
}

// Run the example
async function main() {
  // First, list available profiles
  await listProfiles();

  // Replace with your actual profile ID
  const profileId = 'your-profile-id';
  await connectToIris(profileId);
}

main().catch(console.error);
