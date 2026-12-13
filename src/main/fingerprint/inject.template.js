// IRIS Fingerprint Injection Script v2
// This script is injected via Page.addScriptToEvaluateOnNewDocument

(function() {
  'use strict';

  // The injector may evaluate this script in the current document and also
  // register it for new documents. Apply only once per document.
  if (window.__IRIS_FINGERPRINT_APPLIED__) return;
  window.__IRIS_FINGERPRINT_APPLIED__ = true;

  // {{{PLACEHOLDERS}}}
  const FINGERPRINT = /*{{{FINGERPRINT}}}*/ {};
  const VERSION = FINGERPRINT.fingerprintVersion || 1;

  // Simple seeded random generator for deterministic output
  class SeededRandom {
    constructor(seed) {
      this.seed = seed;
    }
    next() {
      this.seed = (this.seed * 9301 + 49297) % 233280;
      return this.seed / 233280;
    }
    nextInt(min, max) {
      return Math.floor(this.next() * (max - min + 1)) + min;
    }
  }

  const canvasRng = new SeededRandom(FINGERPRINT.canvasNoiseSeed);
  const audioRng = new SeededRandom(FINGERPRINT.audioNoiseSeed);

  // User Agent spoofing
  Object.defineProperty(navigator, 'userAgent', {
    get: () => FINGERPRINT.userAgent,
    configurable: false
  });

  Object.defineProperty(navigator, 'appVersion', {
    get: () => FINGERPRINT.appVersion,
    configurable: false
  });

  Object.defineProperty(navigator, 'platform', {
    get: () => FINGERPRINT.platform,
    configurable: false
  });

  Object.defineProperty(navigator, 'vendor', {
    get: () => FINGERPRINT.vendor,
    configurable: false
  });

  // Language spoofing
  Object.defineProperty(navigator, 'language', {
    get: () => FINGERPRINT.language,
    configurable: false
  });

  Object.defineProperty(navigator, 'languages', {
    get: () => FINGERPRINT.languages,
    configurable: false
  });

  // Hardware spoofing
  Object.defineProperty(navigator, 'hardwareConcurrency', {
    get: () => FINGERPRINT.hardware.hardwareConcurrency,
    configurable: false
  });

  Object.defineProperty(navigator, 'deviceMemory', {
    get: () => FINGERPRINT.hardware.deviceMemory,
    configurable: false
  });

  // Screen spoofing
  Object.defineProperty(screen, 'width', {
    get: () => FINGERPRINT.screen.width,
    configurable: false
  });
  Object.defineProperty(screen, 'height', {
    get: () => FINGERPRINT.screen.height,
    configurable: false
  });
  Object.defineProperty(screen, 'availWidth', {
    get: () => FINGERPRINT.screen.availWidth,
    configurable: false
  });
  Object.defineProperty(screen, 'availHeight', {
    get: () => FINGERPRINT.screen.availHeight,
    configurable: false
  });
  Object.defineProperty(screen, 'colorDepth', {
    get: () => FINGERPRINT.screen.colorDepth,
    configurable: false
  });

  // Device pixel ratio spoofing
  Object.defineProperty(window, 'devicePixelRatio', {
    get: () => FINGERPRINT.screen.pixelRatio,
    configurable: false
  });

  // Timezone spoofing via Intl.DateTimeFormat
  const originalDateTimeFormat = Intl.DateTimeFormat;
  const timezone = FINGERPRINT.timezone;
  
  Intl.DateTimeFormat = function(...args) {
    const options = args[1] || {};
    options.timeZone = options.timeZone || timezone;
    return new originalDateTimeFormat(args[0], options);
  };
  Object.defineProperty(Intl.DateTimeFormat, 'name', {
    value: originalDateTimeFormat.name
  });

  // Timezone offset spoofing via Date
  const originalGetTimezoneOffset = Date.prototype.getTimezoneOffset;
  Date.prototype.getTimezoneOffset = function() {
    const timezoneOffsets = {
      'America/New_York': -300,
      'America/Chicago': -360,
      'America/Denver': -420,
      'America/Los_Angeles': -480,
      'Europe/London': 0,
      'Europe/Paris': 60,
      'Europe/Berlin': 60,
      'Asia/Tokyo': 540,
      'Asia/Shanghai': 480,
      'Australia/Sydney': 600
    };
    return (timezoneOffsets[timezone] || 0) * 60000;
  };

  // Locale spoofing
  const originalResolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
  Intl.DateTimeFormat.prototype.resolvedOptions = function() {
    const options = originalResolvedOptions.call(this);
    options.locale = FINGERPRINT.locale;
    options.timeZone = FINGERPRINT.timezone;
    return options;
  };

  // Navigator.webdriver: real Chrome reports false when it is not automated.
  Object.defineProperty(navigator, 'webdriver', {
    get: () => false,
    configurable: false
  });

  // Canvas spoofing - seed-based perturbation
  try {
    const originalGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function(...args) {
      const imageData = originalGetImageData.apply(this, args);
      const seed = FINGERPRINT.canvasNoiseSeed;
      const rng = new SeededRandom(seed);
      for (let i = 0; i < imageData.data.length; i += 4) {
        const noise = rng.nextInt(-1, 1);
        imageData.data[i] = Math.min(255, Math.max(0, imageData.data[i] + noise));
        imageData.data[i + 1] = Math.min(255, Math.max(0, imageData.data[i + 1] + noise));
        imageData.data[i + 2] = Math.min(255, Math.max(0, imageData.data[i + 2] + noise));
      }
      return imageData;
    };

    const originalToDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function(...args) {
      const originalResult = originalToDataURL.apply(this, args);
      const seed = FINGERPRINT.canvasNoiseSeed;
      const rng = new SeededRandom(seed);
      if (originalResult.length > 100) {
        const arr = originalResult.split('');
        for (let i = 0; i < Math.min(10, arr.length); i++) {
          const idx = rng.nextInt(50, originalResult.length - 10);
          if (arr[idx] >= 'A' && arr[idx] <= 'Z') {
            arr[idx] = String.fromCharCode(((arr[idx].charCodeAt(0) - 65 + rng.nextInt(0, 25)) % 26) + 65);
          }
        }
        return arr.join('');
      }
      return originalResult;
    };

    const originalToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function(...args) {
      const originalCallback = args[0];
      const seed = FINGERPRINT.canvasNoiseSeed;
      args[0] = function(blob) {
        originalCallback(blob);
      };
      return originalToBlob.apply(this, args);
    };
  } catch (e) {
    console.log('[IRIS] Canvas spoofing error:', e);
  }

  // WebGL spoofing
  try {
    const getParameter = WebGLRenderingContext.prototype.getParameter;
    const getParameterWrapper = function(param) {
      if (param === 37445) { // UNMASKED_VENDOR_WEBGL
        return FINGERPRINT.webgl.vendor;
      }
      if (param === 37446) { // UNMASKED_RENDERER_WEBGL
        return FINGERPRINT.webgl.renderer;
      }
      return getParameter.call(this, param);
    };
    WebGLRenderingContext.prototype.getParameter = getParameterWrapper;

    const originalGetExtension = WebGLRenderingContext.prototype.getExtension;
    WebGLRenderingContext.prototype.getExtension = function(name) {
      const allowed = ['WEBGL_debug_renderer_info', 'EXT_texture_filter_anisotropic'];
      if (allowed.includes(name)) {
        return originalGetExtension.call(this, name);
      }
      return null;
    };

    const originalGetSupportedExtensions = WebGLRenderingContext.prototype.getSupportedExtensions;
    WebGLRenderingContext.prototype.getSupportedExtensions = function() {
      const extensions = originalGetSupportedExtensions.call(this) || [];
      const allowed = ['WEBGL_debug_renderer_info', 'EXT_texture_filter_anisotropic', 'OES_texture_float', 'OES_texture_float_linear'];
      return extensions.filter(ext => allowed.includes(ext));
    };
  } catch (e) {
    console.log('[IRIS] WebGL spoofing error:', e);
  }

  // AudioContext spoofing
  try {
    const originalCreateOscillator = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function(...args) {
      const oscillator = originalCreateOscillator.apply(this, args);
      const seed = FINGERPRINT.audioNoiseSeed;
      const rng = new SeededRandom(seed);
      const originalStart = oscillator.start;
      oscillator.start = function(...startArgs) {
        if (oscillator.detune !== undefined) {
          oscillator.detune.value = (oscillator.detune.value + rng.nextInt(-2, 2));
        }
        return originalStart.apply(this, startArgs);
      };
      return oscillator;
    };

    const originalGetFloatFrequencyData = AnalyserNode.prototype.getFloatFrequencyData;
    AnalyserNode.prototype.getFloatFrequencyData = function(array) {
      originalGetFloatFrequencyData.call(this, array);
      const seed = FINGERPRINT.audioNoiseSeed;
      const rng = new SeededRandom(seed);
      for (let i = 0; i < array.length; i++) {
        array[i] = array[i] + (rng.next() - 0.5) * 0.001;
      }
    };
  } catch (e) {
    console.log('[IRIS] Audio spoofing error:', e);
  }

  // Fonts spoofing
  try {
    const configuredFonts = new Set(FINGERPRINT.fonts);
    
    if (document.fonts && document.fonts.check) {
      const originalFontCheck = document.fonts.check;
      document.fonts.check = function(font, text) {
        const fontName = font.split(' ')[0];
        return configuredFonts.has(fontName) || originalFontCheck.call(this, font, text);
      };
    }

    const originalMeasureText = CanvasRenderingContext2D.prototype.measureText;
    CanvasRenderingContext2D.prototype.measureText = function(text) {
      const result = originalMeasureText.call(this, text);
      const seed = FINGERPRINT.canvasNoiseSeed;
      const rng = new SeededRandom(seed);
      result.width = result.width + (rng.next() - 0.5) * 0.1;
      return result;
    };
  } catch (e) {
    console.log('[IRIS] Fonts spoofing error:', e);
  }

  // ClientRects jitter
  try {
    const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function(...args) {
      const rect = originalGetBoundingClientRect.apply(this, args);
      const seed = FINGERPRINT.canvasNoiseSeed;
      const rng = new SeededRandom(seed);
      rect.left = rect.left + (rng.next() - 0.5) * 0.5;
      rect.top = rect.top + (rng.next() - 0.5) * 0.5;
      rect.width = rect.width + (rng.next() - 0.5) * 0.5;
      rect.height = rect.height + (rng.next() - 0.5) * 0.5;
      return rect;
    };

    const originalGetClientRects = Element.prototype.getClientRects;
    Element.prototype.getClientRects = function(...args) {
      const rects = originalGetClientRects.apply(this, args);
      const seed = FINGERPRINT.canvasNoiseSeed;
      const rng = new SeededRandom(seed);
      for (const rect of rects) {
        rect.left = rect.left + (rng.next() - 0.5) * 0.5;
        rect.top = rect.top + (rng.next() - 0.5) * 0.5;
        rect.width = rect.width + (rng.next() - 0.5) * 0.5;
        rect.height = rect.height + (rng.next() - 0.5) * 0.5;
      }
      return rects;
    };
  } catch (e) {
    console.log('[IRIS] ClientRects spoofing error:', e);
  }

  // Media devices spoofing
  try {
    const originalEnumerateDevices = navigator.mediaDevices?.enumerateDevices;
    if (originalEnumerateDevices) {
      navigator.mediaDevices.enumerateDevices = async function() {
        const seed = FINGERPRINT.canvasNoiseSeed;
        const rng = new SeededRandom(seed);
        const devices = [];
        
        const mediaCount = FINGERPRINT.mediaDevices || {
          audioInput: 1,
          audioOutput: 1,
          videoInput: 1
        };

        for (let i = 0; i < mediaCount.audioInput; i++) {
          devices.push({
            deviceId: `audio-input-${seed}-${i}`,
            kind: 'audioinput',
            label: i === 0 ? 'Default - Microphone' : `Microphone ${i + 1}`,
            groupId: `audio-group-${seed}`
          });
        }

        for (let i = 0; i < mediaCount.audioOutput; i++) {
          devices.push({
            deviceId: `audio-output-${seed}-${i}`,
            kind: 'audiooutput',
            label: i === 0 ? 'Default - Speakers' : `Speakers ${i + 1}`,
            groupId: `audio-group-${seed}`
          });
        }

        for (let i = 0; i < mediaCount.videoInput; i++) {
          devices.push({
            deviceId: `video-input-${seed}-${i}`,
            kind: 'videoinput',
            label: i === 0 ? 'Default - Camera' : `Camera ${i + 1}`,
            groupId: `video-group-${seed}`
          });
        }

        return devices;
      };
    }
  } catch (e) {
    console.log('[IRIS] Media devices spoofing error:', e);
  }

  // WebRTC mode handling
  try {
    const webrtcMode = FINGERPRINT.webrtcMode;
    
    if (webrtcMode === 'disabled') {
      window.RTCPeerConnection = undefined;
      window.webkitRTCPeerConnection = undefined;
      window.mozRTCPeerConnection = undefined;
    } else if (webrtcMode === 'proxy') {
      const OriginalRTCPeerConnection = window.RTCPeerConnection || window.webkitRTCPeerConnection;
      if (OriginalRTCPeerConnection) {
        // Strip every ICE candidate from an SDP. Filtering only "host"
        // candidates still leaks the real public IP through STUN (srflx).
        const stripCandidates = (description) => {
          if (!description || !description.sdp) return description;
          const sdp = description.sdp
            .split(/\r?\n/)
            .filter((line) => !line.startsWith('a=candidate:'))
            .join('\r\n');
          try {
            return new RTCSessionDescription({ type: description.type, sdp });
          } catch {
            return { type: description.type, sdp };
          }
        };

        class IRISRTCPeerConnection extends OriginalRTCPeerConnection {
          constructor(...args) {
            super(...args);
            // Added before the page can subscribe, so stopImmediatePropagation
            // hides every candidate from the page's own handlers.
            this.addEventListener('icecandidate', (event) => {
              if (event.candidate) event.stopImmediatePropagation();
            });
          }
          get localDescription() { return stripCandidates(super.localDescription); }
          get currentLocalDescription() { return stripCandidates(super.currentLocalDescription); }
          get pendingLocalDescription() { return stripCandidates(super.pendingLocalDescription); }
        }

        window.RTCPeerConnection = IRISRTCPeerConnection;
        if (window.webkitRTCPeerConnection) {
          window.webkitRTCPeerConnection = IRISRTCPeerConnection;
        }
      }
    }
  } catch (e) {
    console.log('[IRIS] WebRTC spoofing error:', e);
  }

  // Client Hints must agree with the spoofed UA/platform, otherwise sites see
  // "Windows" in the UA and "Linux" in navigator.userAgentData.platform.
  try {
    if (navigator.userAgentData && FINGERPRINT.platform) {
      const platform = FINGERPRINT.platform;
      const isMac = platform === 'MacIntel';
      const isLinux = platform.indexOf('Linux') === 0;
      const platformName = isMac ? 'macOS' : isLinux ? 'Linux' : 'Windows';
      const platformVersion = isMac ? '14.0.0' : isLinux ? '6.5.0' : '10.0.0';
      const uaVersion = (FINGERPRINT.userAgent.match(/Chrome\/(\d+)/) || [])[1] || '131';
      const brands = [
        { brand: 'Chromium', version: uaVersion },
        { brand: 'Google Chrome', version: uaVersion },
        { brand: 'Not_A Brand', version: '24' }
      ];
      const uaData = {
        brands,
        mobile: false,
        platform: platformName,
        getHighEntropyValues: async (hints) => {
          const values = {
            architecture: isMac ? 'arm' : 'x86',
            bitness: '64',
            brands,
            fullVersionList: brands.map((b) => ({ brand: b.brand, version: `${uaVersion}.0.0.0` })),
            mobile: false,
            model: '',
            platform: platformName,
            platformVersion,
            uaFullVersion: `${uaVersion}.0.0.0`
          };
          const result = {};
          for (const hint of hints || []) {
            if (hint in values) result[hint] = values[hint];
          }
          return result;
        },
        toJSON: () => ({ brands, mobile: false, platform: platformName })
      };
      Object.defineProperty(navigator, 'userAgentData', {
        get: () => uaData,
        configurable: false
      });
    }
  } catch (e) {
    console.log('[IRIS] Client Hints spoofing error:', e);
  }

  console.log('[IRIS] Fingerprint v2 injected');
})();
