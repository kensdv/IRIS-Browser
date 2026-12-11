// IRIS Fingerprint Injection Script
// This script is injected via Page.addScriptToEvaluateOnNewDocument

(function() {
  'use strict';

  // {{{PLACEHOLDERS}}}
  const FINGERPRINT = /*{{{FINGERPRINT}}}*/ {};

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
  const originalScreen = {...screen};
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
  const getTimezoneOffset = Date.prototype.getTimezoneOffset;
  Date.prototype.getTimezoneOffset = function() {
    // Map timezone to offset (simplified for common timezones)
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
  const originalLocale = Intl.DateTimeFormat.prototype.resolvedOptions;
  Intl.DateTimeFormat.prototype.resolvedOptions = function() {
    const options = originalLocale.call(this);
    options.locale = FINGERPRINT.locale;
    options.timeZone = FINGERPRINT.timezone;
    return options;
  };

  // Navigator.webdriver removal
  Object.defineProperty(navigator, 'webdriver', {
    get: () => undefined,
    configurable: false
  });

  // WebGL spoofing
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

  // Canvas noise seed (simple implementation)
  const originalGetImageData = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = function(...args) {
    const imageData = originalGetImageData.apply(this, args);
    const seed = FINGERPRINT.canvasNoiseSeed;
    for (let i = 0; i < imageData.data.length; i += 4) {
      imageData.data[i] = (imageData.data[i] + (seed % 10)) % 256;
    }
    return imageData;
  };

  // Audio noise seed (simple implementation)
  const originalCreateOscillator = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function(...args) {
    const oscillator = originalCreateOscillator.apply(this, args);
    const seed = FINGERPRINT.audioNoiseSeed;
    const originalStart = oscillator.start;
    oscillator.start = function(...startArgs) {
      if (oscillator.detune) {
        oscillator.detune.value = (oscillator.detune.value + (seed % 5)) % 100;
      }
      return originalStart.apply(this, startArgs);
    };
    return oscillator;
  };

  // Fonts detection (basic list)
  const originalFonts = FINGERPRINT.fonts;
  window.IRIS_FONTS = originalFonts;

  // WebRTC mode
  const originalGetUserMedia = navigator.mediaDevices?.getUserMedia;
  if (originalGetUserMedia && FINGERPRINT.webrtcMode === 'disabled') {
    navigator.mediaDevices.getUserMedia = () => {
      return Promise.reject(new DOMException('WebRTC is disabled', 'NotAllowedError'));
    };
  }

  console.log('[IRIS] Fingerprint injected');
})();
