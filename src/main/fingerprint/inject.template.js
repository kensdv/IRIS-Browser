(function() {
  'use strict';
  if (window.__IRIS_FINGERPRINT_APPLIED__) return;
  window.__IRIS_FINGERPRINT_APPLIED__ = true;

  const FINGERPRINT = /*{{{FINGERPRINT}}}*/ {};

  // CDP emulation supplies UA, Client Hints, locale, timezone, hardware
  // concurrency, screen size and DPR natively. This script only patches the
  // few values CDP cannot emulate, and masks every replacement as native code
  // so anti-bot scripts (Kasada, Akamai) do not see JavaScript-looking
  // built-ins.
  const nativeToString = Function.prototype.toString;
  const fakeNative = new WeakMap();
  const markNative = (fn, name, isGetter) => {
    if (typeof fn !== 'function') return fn;
    const prefix = isGetter === 'set' ? 'set ' : isGetter ? 'get ' : '';
    try {
      Object.defineProperty(fn, 'name', { value: `${prefix}${name}`, configurable: true });
    } catch (e) {}
    fakeNative.set(fn, isGetter
      ? `function ${prefix}${name}() { [native code] }`
      : `function ${name}() { [native code] }`);
    return fn;
  };
  const fakeToString = function toString() {
    const mapped = fakeNative.get(this);
    if (mapped) return mapped;
    return nativeToString.call(this);
  };
  markNative(fakeToString, 'toString', false);
  Object.defineProperty(Function.prototype, 'toString', {
    value: fakeToString,
    writable: true,
    enumerable: false,
    configurable: true
  });

  const defineGetter = (target, name, getter) => {
    markNative(getter, name, true);
    Object.defineProperty(target, name, {
      get: getter,
      configurable: true,
      enumerable: true
    });
  };
  const defineMethod = (target, name, fn) => {
    markNative(fn, name, false);
    Object.defineProperty(target, name, {
      value: fn,
      writable: true,
      enumerable: true,
      configurable: true
    });
  };

  // Screen metrics and DPR (no CDP device metrics, so window resizing still works).
  if (FINGERPRINT.screen) {
    defineGetter(Screen.prototype, 'width', () => FINGERPRINT.screen.width);
    defineGetter(Screen.prototype, 'height', () => FINGERPRINT.screen.height);
    defineGetter(Screen.prototype, 'availWidth', () => FINGERPRINT.screen.availWidth);
    defineGetter(Screen.prototype, 'availHeight', () => FINGERPRINT.screen.availHeight);
    defineGetter(Screen.prototype, 'colorDepth', () => FINGERPRINT.screen.colorDepth);
    defineGetter(window, 'devicePixelRatio', () => FINGERPRINT.screen.pixelRatio);
  }

  // Navigator.deviceMemory has no CDP override.
  if (FINGERPRINT.hardware && FINGERPRINT.hardware.deviceMemory) {
    defineGetter(Navigator.prototype, 'deviceMemory', () => FINGERPRINT.hardware.deviceMemory);
  }

  class SeededRandom {
    constructor(seed) { this.seed = seed; }
    next() {
      this.seed = (this.seed * 9301 + 49297) % 233280;
      return this.seed / 233280;
    }
    nextInt(min, max) {
      return Math.floor(this.next() * (max - min + 1)) + min;
    }
  }

  // Canvas noise.
  try {
    const originalGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    const patchedGetImageData = ({ getImageData(sx, sy, sw, sh) {
      const imageData = originalGetImageData.apply(this, arguments);
      const rng = new SeededRandom(FINGERPRINT.canvasNoiseSeed);
      for (let i = 0; i < imageData.data.length; i += 4) {
        const noise = rng.nextInt(-1, 1);
        imageData.data[i] = Math.min(255, Math.max(0, imageData.data[i] + noise));
        imageData.data[i + 1] = Math.min(255, Math.max(0, imageData.data[i + 1] + noise));
        imageData.data[i + 2] = Math.min(255, Math.max(0, imageData.data[i + 2] + noise));
      }
      return imageData;
    } }).getImageData;
    defineMethod(CanvasRenderingContext2D.prototype, 'getImageData', patchedGetImageData);

    const originalToDataURL = HTMLCanvasElement.prototype.toDataURL;
    const patchedToDataURL = ({ toDataURL(...args) {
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
    } }).toDataURL;
    defineMethod(HTMLCanvasElement.prototype, 'toDataURL', patchedToDataURL);
  } catch (e) {}

  // WebGL vendor/renderer. UNMASKED_* constants are only valid after the
  // WEBGL_debug_renderer_info extension has been enabled; return the native
  // value before that, otherwise the spoof itself is a detectable tell.
  try {
    const debugRendererEnabled = new WeakMap();
    const contexts = [window.WebGLRenderingContext, window.WebGL2RenderingContext].filter(Boolean);
    for (const Context of contexts) {
      const originalGetExtension = Context.prototype.getExtension;
      const patchedGetExtension = ({ getExtension(name) {
        const extension = originalGetExtension.call(this, name);
        if (extension && typeof name === 'string' && name.toLowerCase() === 'webgl_debug_renderer_info') {
          let enabled = debugRendererEnabled.get(this);
          if (!enabled) {
            enabled = new Set();
            debugRendererEnabled.set(this, enabled);
          }
          enabled.add('webgl_debug_renderer_info');
        }
        return extension;
      } }).getExtension;
      defineMethod(Context.prototype, 'getExtension', patchedGetExtension);

      const originalGetParameter = Context.prototype.getParameter;
      const patchedGetParameter = ({ getParameter(param) {
        if (param === 37445 || param === 37446) {
          const enabled = debugRendererEnabled.get(this);
          if (enabled && enabled.has('webgl_debug_renderer_info')) {
            return param === 37445 ? FINGERPRINT.webgl.vendor : FINGERPRINT.webgl.renderer;
          }
        }
        return originalGetParameter.call(this, param);
      } }).getParameter;
      defineMethod(Context.prototype, 'getParameter', patchedGetParameter);
    }
  } catch (e) {}

  // Audio fingerprint noise.
  try {
    const baseProto = (window.BaseAudioContext && BaseAudioContext.prototype) || AudioContext.prototype;
    const originalCreateOscillator = baseProto.createOscillator;
    const patchedCreateOscillator = ({ createOscillator(...args) {
      return originalCreateOscillator.apply(this, args);
    } }).createOscillator;
    defineMethod(baseProto, 'createOscillator', patchedCreateOscillator);

    const sourceProto = (window.AudioScheduledSourceNode && AudioScheduledSourceNode.prototype) || null;
    if (sourceProto && sourceProto.start) {
      const originalStart = sourceProto.start;
      const patchedStart = ({ start(...args) {
        try {
          if (this instanceof OscillatorNode && this.detune) {
            const rng = new SeededRandom(FINGERPRINT.audioNoiseSeed);
            this.detune.value = this.detune.value + rng.nextInt(-2, 2);
          }
        } catch (e) {}
        return originalStart.apply(this, args);
      } }).start;
      defineMethod(sourceProto, 'start', patchedStart);
    }

    const originalGetFloatFrequencyData = AnalyserNode.prototype.getFloatFrequencyData;
    const patchedGetFloatFrequencyData = ({ getFloatFrequencyData(array) {
      originalGetFloatFrequencyData.call(this, array);
      const rng = new SeededRandom(FINGERPRINT.audioNoiseSeed);
      for (let i = 0; i < array.length; i++) {
        array[i] = array[i] + (rng.next() - 0.5) * 0.001;
      }
    } }).getFloatFrequencyData;
    defineMethod(AnalyserNode.prototype, 'getFloatFrequencyData', patchedGetFloatFrequencyData);
  } catch (e) {}

  // WebRTC. SOCKS proxies do not carry WebRTC UDP, so even with
  // --force-webrtc-ip-handling-policy=disable_non_proxied_udp a STUN request
  // can expose the real public IPv4/IPv6 address. Keep the native constructor
  // and only hide candidates behind native-looking prototype patches.
  try {
    const webrtcMode = FINGERPRINT.webrtcMode;
    const RTC = window.RTCPeerConnection || window.webkitRTCPeerConnection;
    if (RTC && webrtcMode === 'disabled') {
      defineGetter(window, 'RTCPeerConnection', () => undefined);
    } else if (RTC && webrtcMode === 'proxy') {
      const originalAddEventListener = EventTarget.prototype.addEventListener;
      const stripped = new WeakSet();
      const stripCandidates = (description) => {
        if (!description || typeof description.sdp !== 'string') return description;
        if (description.sdp.indexOf('a=candidate:') === -1) return description;
        const sdp = description.sdp
          .split(/\r?\n/)
          .filter((line) => !line.startsWith('a=candidate:'))
          .join('\r\n');
        try {
          return new RTCSessionDescription({ type: description.type, sdp });
        } catch (e) {
          return { type: description.type, sdp };
        }
      };
      const ensureStopper = (pc) => {
        if (!stripped.has(pc)) {
          stripped.add(pc);
          originalAddEventListener.call(pc, 'icecandidate', function (event) {
            if (event && event.candidate) event.stopImmediatePropagation();
          });
        }
      };
      const patchedAddEventListener = ({ addEventListener(type, listener, options) {
        if (type === 'icecandidate' && this instanceof RTC) ensureStopper(this);
        return originalAddEventListener.call(this, type, listener, options);
      } }).addEventListener;
      defineMethod(EventTarget.prototype, 'addEventListener', patchedAddEventListener);

      const iceDescriptor = Object.getOwnPropertyDescriptor(RTC.prototype, 'onicecandidate');
      if (iceDescriptor && iceDescriptor.set) {
        const originalGet = iceDescriptor.get;
        const originalSet = iceDescriptor.set;
        const getter = function () { return originalGet ? originalGet.call(this) : null; };
        const setter = function (value) {
          ensureStopper(this);
          return originalSet.call(this, value);
        };
        markNative(getter, 'onicecandidate', true);
        markNative(setter, 'onicecandidate', 'set');
        Object.defineProperty(RTC.prototype, 'onicecandidate', {
          get: getter,
          set: setter,
          configurable: true,
          enumerable: true
        });
      }

      for (const property of ['localDescription', 'currentLocalDescription', 'pendingLocalDescription']) {
        const descriptor = Object.getOwnPropertyDescriptor(RTC.prototype, property);
        if (descriptor && descriptor.get) {
          const originalGet = descriptor.get;
          const getter = function () { return stripCandidates(originalGet.call(this)); };
          markNative(getter, property, true);
          Object.defineProperty(RTC.prototype, property, {
            get: getter,
            configurable: true,
            enumerable: true
          });
        }
      }
    }
  } catch (e) {}
})();
