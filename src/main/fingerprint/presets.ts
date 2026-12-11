import type { FingerprintPreset } from "@shared/fingerprint";

export const fingerprintPresets: FingerprintPreset[] = [
  {
    id: "win11-chrome131",
    name: "Windows 11 + Chrome 131",
    description: "Latest Windows with current Chrome",
    fingerprint: {
      fingerprintVersion: 2,
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      platform: "Win32",
      appVersion: "5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      vendor: "Google Inc.",
      language: "en-US",
      languages: ["en-US", "en"],
      timezone: "America/New_York",
      locale: "en-US",
      screen: {
        width: 1920,
        height: 1080,
        availWidth: 1920,
        availHeight: 1040,
        colorDepth: 24,
        pixelRatio: 1
      },
      hardware: {
        hardwareConcurrency: 8,
        deviceMemory: 8
      },
      webgl: {
        vendor: "Google Inc. (NVIDIA)",
        renderer: "ANGLE (NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)"
      },
      canvasNoiseSeed: 12345,
      audioNoiseSeed: 54321,
      fonts: [
        "Arial",
        "Times New Roman",
        "Calibri",
        "Verdana",
        "Segoe UI",
        "Tahoma",
        "Trebuchet MS",
        "Georgia"
      ],
      webrtcMode: "proxy",
      mediaDevices: {
        audioInput: 2,
        audioOutput: 2,
        videoInput: 1
      }
    }
  },
  {
    id: "win10-chrome129",
    name: "Windows 10 + Chrome 129",
    description: "Windows 10 with Chrome 129",
    fingerprint: {
      fingerprintVersion: 2,
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36",
      platform: "Win32",
      appVersion: "5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36",
      vendor: "Google Inc.",
      language: "en-US",
      languages: ["en-US", "en"],
      timezone: "America/Chicago",
      locale: "en-US",
      screen: {
        width: 1920,
        height: 1080,
        availWidth: 1920,
        availHeight: 1040,
        colorDepth: 24,
        pixelRatio: 1
      },
      hardware: {
        hardwareConcurrency: 4,
        deviceMemory: 8
      },
      webgl: {
        vendor: "Google Inc. (Intel)",
        renderer: "ANGLE (Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0)"
      },
      canvasNoiseSeed: 23456,
      audioNoiseSeed: 65432,
      fonts: [
        "Arial",
        "Times New Roman",
        "Calibri",
        "Verdana",
        "Segoe UI",
        "Tahoma"
      ],
      webrtcMode: "proxy",
      mediaDevices: {
        audioInput: 1,
        audioOutput: 1,
        videoInput: 1
      }
    }
  },
  {
    id: "macos-sonoma-chrome131",
    name: "macOS Sonoma + Chrome 131",
    description: "Latest macOS with current Chrome",
    fingerprint: {
      fingerprintVersion: 2,
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      platform: "MacIntel",
      appVersion: "5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      vendor: "Google Inc.",
      language: "en-US",
      languages: ["en-US", "en"],
      timezone: "America/Los_Angeles",
      locale: "en-US",
      screen: {
        width: 2560,
        height: 1440,
        availWidth: 2560,
        availHeight: 1415,
        colorDepth: 24,
        pixelRatio: 2
      },
      hardware: {
        hardwareConcurrency: 8,
        deviceMemory: 16
      },
      webgl: {
        vendor: "Apple Inc.",
        renderer: "Apple M3"
      },
      canvasNoiseSeed: 34567,
      audioNoiseSeed: 76543,
      fonts: [
        "Arial",
        "Helvetica",
        "San Francisco",
        "Geneva",
        "Verdana",
        "Courier New"
      ],
      webrtcMode: "proxy",
      mediaDevices: {
        audioInput: 2,
        audioOutput: 2,
        videoInput: 1
      }
    }
  },
  {
    id: "macos-ventura-chrome128",
    name: "macOS Ventura + Chrome 128",
    description: "macOS Ventura with Chrome 128",
    fingerprint: {
      fingerprintVersion: 2,
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
      platform: "MacIntel",
      appVersion: "5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
      vendor: "Google Inc.",
      language: "en-US",
      languages: ["en-US", "en"],
      timezone: "America/Los_Angeles",
      locale: "en-US",
      screen: {
        width: 1920,
        height: 1080,
        availWidth: 1920,
        availHeight: 1055,
        colorDepth: 24,
        pixelRatio: 2
      },
      hardware: {
        hardwareConcurrency: 4,
        deviceMemory: 8
      },
      webgl: {
        vendor: "Apple Inc.",
        renderer: "Apple M2"
      },
      canvasNoiseSeed: 45678,
      audioNoiseSeed: 87654,
      fonts: [
        "Arial",
        "Helvetica",
        "San Francisco",
        "Geneva"
      ],
      webrtcMode: "proxy",
      mediaDevices: {
        audioInput: 1,
        audioOutput: 1,
        videoInput: 1
      }
    }
  },
  {
    id: "ubuntu-22-chrome130",
    name: "Ubuntu 22.04 + Chrome 130",
    description: "Ubuntu Linux with Chrome 130",
    fingerprint: {
      fingerprintVersion: 2,
      userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
      platform: "Linux x86_64",
      appVersion: "5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
      vendor: "Google Inc.",
      language: "en-US",
      languages: ["en-US", "en"],
      timezone: "America/New_York",
      locale: "en-US",
      screen: {
        width: 1920,
        height: 1080,
        availWidth: 1920,
        availHeight: 1080,
        colorDepth: 24,
        pixelRatio: 1
      },
      hardware: {
        hardwareConcurrency: 4,
        deviceMemory: 8
      },
      webgl: {
        vendor: "Mesa",
        renderer: "Mesa Intel(R) UHD Graphics 770 (TGL GT2)"
      },
      canvasNoiseSeed: 56789,
      audioNoiseSeed: 98765,
      fonts: [
        "Ubuntu",
        "Arial",
        "DejaVu Sans",
        "Liberation Sans",
        "FreeSans"
      ],
      webrtcMode: "proxy",
      mediaDevices: {
        audioInput: 1,
        audioOutput: 1,
        videoInput: 1
      }
    }
  },
  {
    id: "android14-chrome131",
    name: "Android 14 + Chrome 131 (Mobile)",
    description: "Android 14 mobile user agent",
    fingerprint: {
      fingerprintVersion: 2,
      userAgent: "Mozilla/5.0 (Linux; Android 14; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      platform: "Linux armv8l",
      appVersion: "5.0 (Linux; Android 14; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      vendor: "Google Inc.",
      language: "en-US",
      languages: ["en-US", "en"],
      timezone: "America/Los_Angeles",
      locale: "en-US",
      screen: {
        width: 360,
        height: 800,
        availWidth: 360,
        availHeight: 800,
        colorDepth: 24,
        pixelRatio: 3
      },
      hardware: {
        hardwareConcurrency: 8,
        deviceMemory: 8
      },
      webgl: {
        vendor: "Qualcomm",
        renderer: "Adreno 730"
      },
      canvasNoiseSeed: 67890,
      audioNoiseSeed: 10987,
      fonts: [
        "Roboto",
        "Arial",
        "Noto Sans",
        "Droid Sans"
      ],
      webrtcMode: "proxy",
      mediaDevices: {
        audioInput: 1,
        audioOutput: 1,
        videoInput: 2
      }
    }
  }
];
