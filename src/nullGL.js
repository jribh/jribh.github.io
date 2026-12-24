// A WebGL context that draws nothing, for a browser that has none to give (switched off, or no graphics driver): three.js
// throws without one, and the page stayed behind its loading screen for good. With this the scene's code runs as it is,
// nothing is drawn, and the still head stands in (stillScene.js).

/** Whether this context is worked out by the processor: tens of times too slow for the scene. */
export function isSoftware(gl) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

export function nullContext(canvas) {
  const GL = window.WebGL2RenderingContext, proto = GL ? GL.prototype : {};
  const c = proto; // (its constants)
  const answers = {
    canvas,
    getContextAttributes: () => ({ alpha: true, antialias: false, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false }),
    getExtension: () => null,
    getSupportedExtensions: () => [],
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getParameter: (what) => {
      if (what === 0x1F02) return 'WebGL 2.0 (none)';                    // VERSION
      if (what === 0x8B8C) return 'WebGL GLSL ES 3.00 (none)';           // SHADING_LANGUAGE_VERSION
      if (what === 0x1F00 || what === 0x1F01) return 'none';             // VENDOR, RENDERER
      if (what === 0x0C10 || what === 0x0BA2) return new Int32Array([0, 0, canvas.width, canvas.height]); // SCISSOR_BOX, VIEWPORT
      if (what === 0x0D33 || what === 0x851C) return 4096;               // MAX_TEXTURE_SIZE, MAX_CUBE_MAP_TEXTURE_SIZE
      return 1024;                                                       // the other limits
    },
    getProgramParameter: (_p, what) => (what === 0x8B86 || what === 0x8B89 ? 0 : true), // no ACTIVE_UNIFORMS, no ACTIVE_ATTRIBUTES; all else is well
    getShaderParameter: () => true,
    getProgramInfoLog: () => '', getShaderInfoLog: () => '', getShaderSource: () => '',
    checkFramebufferStatus: () => 0x8CD5,                                // FRAMEBUFFER_COMPLETE
    getAttribLocation: () => -1,
    getError: () => 0,
    isContextLost: () => false,
  };
  const nothing = () => null, thing = () => ({});
  return new Proxy(Object.create(proto), {
    get(own, name) {
      if (name in answers) return answers[name];
      if (name === 'drawingBufferWidth') return canvas.width;
      if (name === 'drawingBufferHeight') return canvas.height;
      if (Object.prototype.hasOwnProperty.call(own, name)) return own[name];
      if (typeof name !== 'string') return undefined;
      if (/^[A-Z][A-Z0-9_]*$/.test(name)) return c[name];
      return name.startsWith('create') ? thing : nothing;
    },
  });
}
