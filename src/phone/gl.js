// A little WebGL 2, enough for the phones' scene (scene.js): programs whose uniforms are set by name, textures, targets.

const TRI = `#version 300 es
out vec2 vUv;
void main() { vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0); }`;

/** Asks for a program; ready() (later: the browser builds several side by side) returns { use(values) }. */
export function program(gl, frag, vert = TRI) {
  const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]].map(([type, text]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s);
    return s;
  });
  gl.linkProgram(p);
  const ready = () => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      if (gl.isContextLost()) return null;
      throw new Error(parts.map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p));
    }
    const at = new Map();
    let unit = 0;
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const { name, type } = gl.getActiveUniform(p, i), loc = gl.getUniformLocation(p, name);
      if (type === gl.SAMPLER_2D) {
        const u = unit++;
        at.set(name, (t) => { gl.uniform1i(loc, u); gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); });
      } else {
        const set = { [gl.FLOAT]: 'uniform1f', [gl.FLOAT_VEC2]: 'uniform2fv', [gl.FLOAT_VEC3]: 'uniform3fv', [gl.FLOAT_VEC4]: 'uniform4fv' }[type];
        at.set(name, set ? (v) => gl[set](loc, v) : (v) => gl.uniformMatrix4fv(loc, false, v));
      }
    }
    return {
      program: p,
      /** Makes it the program in use, with these uniforms (a sampler takes a texture). Names it doesn't have are passed over. */
      use(values) { gl.useProgram(p); for (const k in values) { const set = at.get(k); if (set) set(values[k]); } },
    };
  };
  /** Whether it is built (beside: the extension KHR_parallel_shader_compile). */
  ready.done = (beside) => gl.getProgramParameter(p, beside.COMPLETION_STATUS_KHR);
  return ready;
}

export function texture(gl, { filter = gl.LINEAR, min = filter, wrap = gl.CLAMP_TO_EDGE } = {}) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return t;
}

let between = null; // (a canvas, where the browser won't put a decoded picture straight into a texture)
function viaCanvas(shot) {
  between ??= document.createElement('canvas');
  if (between.width !== shot.displayWidth || between.height !== shot.displayHeight) { between.width = shot.displayWidth; between.height = shot.displayHeight; }
  between.getContext('2d', { alpha: false }).drawImage(shot, 0, 0);
  return between;
}

/** Puts a picture, a canvas or a video's current frame into a texture (or a decoded film's: decoded.js). */
export function upload(gl, t, source, { premultiply = false, mips = false } = {}) {
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
  const put = (from) => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from);
  if (!source.shot) put(source);
  else if (between) put(viaCanvas(source.shot));
  else try { put(source.shot); } catch { put(viaCanvas(source.shot)); }
  if (mips) gl.generateMipmap(gl.TEXTURE_2D);
}

/** A picture to draw into: { tex, size(w, h), into() }. */
export function target(gl) {
  const tex = texture(gl), fb = gl.createFramebuffer();
  const T = {
    tex, fb, w: 0, h: 0,
    size(w, h) {
      if (T.w === w && T.h === h) return;
      T.w = w; T.h = h;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    },
    into() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, T.w, T.h);
      gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]); // (all of it is drawn: nothing to load back)
    },
  };
  return T;
}
