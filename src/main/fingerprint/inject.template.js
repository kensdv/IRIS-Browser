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

  // User Agent spoofing.
  //
  // Native values are accessors on the prototype, not own properties of the
  // instance. Defining them on `navigator` leaves an own property behind, and
  // bot checks such as lodash `_.has(navigator, "webdriver")` detect exactly
  // that. Patch the prototypes so the shape matches a real browser.
  const defineGetter = (target, name, getter) => {
    Object.defineProperty(target, name, {
      get: getter,
      configurable: true,
      enumerable: true
    });
  };

  defineGetter(Navigator.prototype, 'userAgent', () => FINGERPRINT.userAgent);
  defineGetter(Navigator.prototype, 'appVersion', () => FINGERPRINT.appVersion);
  defineGetter(Navigator.prototype, 'platform', () => FINGERPRINT.platform);
  defineGetter(Navigator.prototype, 'vendor', () => FINGERPRINT.vendor);

  // Language spoofing
  defineGetter(Navigator.prototype, 'language', () => FINGERPRINT.language);
  defineGetter(Navigator.prototype, 'languages', () => FINGERPRINT.languages.slice());

  // Hardware spoofing
  defineGetter(Navigator.prototype, 'hardwareConcurrency', () => FINGERPRINT.hardware.hardwareConcurrency);
  defineGetter(Navigator.prototype, 'deviceMemory', () => FINGERPRINT.hardware.deviceMemory);

  // Screen spoofing
  defineGetter(Screen.prototype, 'width', () => FINGERPRINT.screen.width);
  defineGetter(Screen.prototype, 'height', () => FINGERPRINT.screen.height);
  defineGetter(Screen.prototype, 'availWidth', () => FINGERPRINT.screen.availWidth);
  defineGetter(Screen.prototype, 'availHeight', () => FINGERPRINT.screen.availHeight);
  defineGetter(Screen.prototype, 'colorDepth', () => FINGERPRINT.screen.colorDepth);

  // Device pixel ratio is natively an own property of window (not on
  // Window.prototype), so it must be defined on the instance.
  defineGetter(window, 'devicePixelRatio', () => FINGERPRINT.screen.pixelRatio);

  // Locale and timezone spoofing.
  //
  // Default locales matter here: analyzers compare navigator.language(s),
  // Intl resolved locales and date/number formatting. Leaving Intl on the
  // real UI locale makes those disagree with the spoofed navigator values.
  const timezone = FINGERPRINT.timezone;
  const defaultLocale = FINGERPRINT.locale || FINGERPRINT.language || 'en-US';
  const defaultLocales = (Array.isArray(FINGERPRINT.languages) && FINGERPRINT.languages.length)
    ? FINGERPRINT.languages.slice()
    : [defaultLocale];

  const originalDateTimeFormat = Intl.DateTimeFormat;
  const IRISDateTimeFormat = function(...args) {
    let locales = args[0];
    const options = Object.assign({}, args[1] || {});
    if (locales === undefined || locales === null) {
      locales = defaultLocale;
    } else if (Array.isArray(locales) && locales.length === 0) {
      locales = defaultLocales.slice();
    }
    options.timeZone = options.timeZone || timezone;
    return new originalDateTimeFormat(locales, options);
  };
  IRISDateTimeFormat.prototype = originalDateTimeFormat.prototype;
  IRISDateTimeFormat.supportedLocalesOf = originalDateTimeFormat.supportedLocalesOf.bind(originalDateTimeFormat);
  Object.defineProperty(IRISDateTimeFormat, 'name', {
    value: originalDateTimeFormat.name
  });
  Intl.DateTimeFormat = IRISDateTimeFormat;

  // resolvedOptions must agree with the constructor default. This patches the
  // real prototype, so instances created before the wrapper are covered too.
  const originalResolvedOptions = originalDateTimeFormat.prototype.resolvedOptions;
  originalDateTimeFormat.prototype.resolvedOptions = function() {
    const options = originalResolvedOptions.call(this);
    options.locale = defaultLocale;
    options.timeZone = timezone;
    return options;
  };

  // Other Intl constructors also default to the browser UI locale.
  ['NumberFormat', 'Collator', 'PluralRules', 'RelativeTimeFormat', 'ListFormat', 'DisplayNames', 'Segmenter'].forEach((name) => {
    const Original = Intl[name];
    if (typeof Original !== 'function') return;
    const Patched = function(...args) {
      let locales = args[0];
      if (locales === undefined || locales === null) {
        locales = defaultLocale;
      } else if (Array.isArray(locales) && locales.length === 0) {
        locales = defaultLocales.slice();
      }
      args[0] = locales;
      return new Original(...args);
    };
    Patched.prototype = Original.prototype;
    if (typeof Original.supportedLocalesOf === 'function') {
      Patched.supportedLocalesOf = Original.supportedLocalesOf.bind(Original);
    }
    Object.defineProperty(Patched, 'name', { value: Original.name });
    Intl[name] = Patched;
  });

  // toLocale* methods use the UI locale when no locale is passed.
  const patchLocaleMethod = (proto, name) => {
    const original = proto && proto[name];
    if (typeof original !== 'function') return;
    proto[name] = function(...args) {
      if (args[0] === undefined || args[0] === null) args[0] = defaultLocale;
      return original.apply(this, args);
    };
  };
  patchLocaleMethod(Number.prototype, 'toLocaleString');
  patchLocaleMethod(BigInt.prototype, 'toLocaleString');
  patchLocaleMethod(String.prototype, 'localeCompare');
  patchLocaleMethod(Array.prototype, 'toLocaleString');

  // Date formatting must use the spoofed timezone too. Date.toString() uses
  // the real system zone natively, so a spoofed Intl + getTimezoneOffset
  // without this produced "GMT-0800 (PST)" next to "America/Chicago".
  const timezoneParts = (date, options) => {
    const parts = {};
    const formatter = new originalDateTimeFormat(
      'en-US',
      Object.assign({ timeZone: timezone }, options)
    );
    for (const part of formatter.formatToParts(date)) {
      parts[part.type] = part.value;
    }
    return parts;
  };

  const timezoneOffsetMinutes = (date) => {
    try {
      const name = timezoneParts(date, { timeZoneName: 'longOffset' }).timeZoneName || 'GMT';
      const match = /GMT([+-])(\d{1,2})(?::?(\d{2}))?/.exec(name);
      if (!match) return 0;
      const sign = match[1] === '-' ? -1 : 1;
      return sign * (parseInt(match[2], 10) * 60 + parseInt(match[3] || '0', 10));
    } catch (e) {
      return 0;
    }
  };

  const pad2 = (value) => String(value).padStart(2, '0');
  const dateFields = (date) => timezoneParts(date, {
    weekday: 'short',
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });
  const gmtString = (date) => {
    const offset = timezoneOffsetMinutes(date);
    const abs = Math.abs(offset);
    return `GMT${offset < 0 ? '-' : '+'}${pad2(Math.floor(abs / 60))}${pad2(abs % 60)}`;
  };
  const zoneName = (date) => timezoneParts(date, { timeZoneName: 'long' }).timeZoneName || '';

  Date.prototype.getTimezoneOffset = function() {
    return -timezoneOffsetMinutes(this);
  };
  Date.prototype.toString = function() {
    if (isNaN(this.getTime())) return 'Invalid Date';
    const f = dateFields(this);
    return `${f.weekday} ${f.month} ${f.day} ${f.year} ${f.hour}:${f.minute}:${f.second} ${gmtString(this)} (${zoneName(this)})`;
  };
  Date.prototype.toTimeString = function() {
    if (isNaN(this.getTime())) return 'Invalid Date';
    const f = dateFields(this);
    return `${f.hour}:${f.minute}:${f.second} ${gmtString(this)} (${zoneName(this)})`;
  };
  Date.prototype.toDateString = function() {
    if (isNaN(this.getTime())) return 'Invalid Date';
    const f = dateFields(this);
    return `${f.weekday} ${f.month} ${f.day} ${f.year}`;
  };

  const patchDateLocaleMethod = (name) => {
    const original = Date.prototype[name];
    if (typeof original !== 'function') return;
    Date.prototype[name] = function(...args) {
      if (args[0] === undefined || args[0] === null) args[0] = defaultLocale;
      const options = args[1] && typeof args[1] === 'object'
        ? Object.assign({}, args[1])
        : {};
      if (!options.timeZone) options.timeZone = timezone;
      args[1] = options;
      return original.apply(this, args);
    };
  };
  patchDateLocaleMethod('toLocaleString');
  patchDateLocaleMethod('toLocaleDateString');
  patchDateLocaleMethod('toLocaleTimeString');

  // Navigator.webdriver is intentionally left native.
  //
  // Real Chrome already reports false because we do not pass
  // --enable-automation. Redefining the getter replaced a native accessor with
  // a JavaScript one, and Google's sign-in rejected the browser with "This
  // browser or app may not be secure" whenever the getter was present. The
  // value was identical; the tell was the replaced accessor. Leave it alone.
  if (navigator.webdriver === true) {
    // Only patch the value if a launch flag ever turns automation on.
    defineGetter(Navigator.prototype, 'webdriver', () => false);
  }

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

    // Corrupting the base64 string itself returned invalid image data and
    // could break challenge widgets. Add the same pixel noise to a copy and
    // serialize that instead, so the output is a valid image.
    const originalToDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function(...args) {
      try {
        const width = this.width;
        const height = this.height;
        if (!width || !height || width * height > 4000000) {
          return originalToDataURL.apply(this, args);
        }
        const copy = document.createElement('canvas');
        copy.width = width;
        copy.height = height;
        const context = copy.getContext('2d');
        if (!context) return originalToDataURL.apply(this, args);
        context.drawImage(this, 0, 0);
        const imageData = originalGetImageData.call(context, 0, 0, width, height);
        const rng = new SeededRandom(FINGERPRINT.canvasNoiseSeed);
        for (let i = 0; i < imageData.data.length; i += 4) {
          const noise = rng.nextInt(-1, 1);
          imageData.data[i] = Math.min(255, Math.max(0, imageData.data[i] + noise));
          imageData.data[i + 1] = Math.min(255, Math.max(0, imageData.data[i + 1] + noise));
          imageData.data[i + 2] = Math.min(255, Math.max(0, imageData.data[i + 2] + noise));
        }
        context.putImageData(imageData, 0, 0);
        return originalToDataURL.apply(copy, args);
      } catch (e) {
        return originalToDataURL.apply(this, args);
      }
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

  // WebGL spoofing.
  //
  // CreepJS and others read the renderer from a WebGL2 context. Patching only
  // WebGLRenderingContext left the real Windows GPU visible through WebGL2.
  try {
    const contexts = [window.WebGLRenderingContext, window.WebGL2RenderingContext].filter(Boolean);
    for (const Context of contexts) {
      const getParameter = Context.prototype.getParameter;
      Context.prototype.getParameter = function(param) {
        if (param === 37445) { // UNMASKED_VENDOR_WEBGL
          return FINGERPRINT.webgl.vendor;
        }
        if (param === 37446) { // UNMASKED_RENDERER_WEBGL
          return FINGERPRINT.webgl.renderer;
        }
        return getParameter.call(this, param);
      };
    }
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

  // ClientRects are intentionally left native. Jittering them fakes button
  // geometry, which can move click targets and break challenge widgets such
  // as Cloudflare Turnstile without adding a meaningful fingerprint signal.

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
      const isAndroid = platform === 'Linux armv8l';
      const isLinux = !isMac && !isAndroid && platform.indexOf('Linux') === 0;
      const platformName = isMac ? 'macOS' : isAndroid ? 'Android' : isLinux ? 'Linux' : 'Windows';
      const platformVersion = isMac ? '14.0.0' : isAndroid ? '14.0.0' : isLinux ? '6.5.0' : '10.0.0';
      const uaVersion = (FINGERPRINT.userAgent.match(/Chrome\/(\d+)/) || [])[1] || '131';
      const fullVersion = FINGERPRINT.engineVersion || `${uaVersion}.0.0.0`;
      const brands = [
        { brand: 'Chromium', version: uaVersion },
        { brand: 'Not.A/Brand', version: '24' },
        { brand: 'Google Chrome', version: uaVersion }
      ];
      const uaData = {
        brands,
        mobile: isAndroid,
        platform: platformName,
        getHighEntropyValues: async (hints) => {
          const values = {
            architecture: isMac || isAndroid ? 'arm' : 'x86',
            bitness: '64',
            brands,
            fullVersionList: brands.map((b) => ({ brand: b.brand, version: fullVersion })),
            mobile: isAndroid,
            model: '',
            platform: platformName,
            platformVersion,
            uaFullVersion: fullVersion
          };
          const result = {};
          for (const hint of hints || []) {
            if (hint in values) result[hint] = values[hint];
          }
          return result;
        },
        toJSON: () => ({ brands, mobile: isAndroid, platform: platformName })
      };
      defineGetter(Navigator.prototype, 'userAgentData', () => uaData);
    }
  } catch (e) {
    console.log('[IRIS] Client Hints spoofing error:', e);
  }

  console.log('[IRIS] Fingerprint v2 injected');
})();
