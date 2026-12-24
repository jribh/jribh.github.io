// The scene's sparks on phones: embers.js's own (their look, paths and colours, embersGLSL.js), one layer of them behind the
// head, laid over the finished picture.
import { LOOK, COUNT_TOUCH, HOT, WARM, COOL, HOT_I, COOL_I, vert, frag, seeds } from '../embersGLSL.js';
import { program } from './gl.js';

const N = COUNT_TOUCH.back;
const rgb = (hex) => [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
const VERT = `#version 300 es
#define attribute in
#define varying out
uniform mat4 projectionMatrix, viewMatrix;
attribute vec3 position;
` + vert;
// (What hides them is the picture's own depth, in its alpha.)
const FRAG = `#version 300 es
precision highp float;
#define varying in
#define texture2D texture
#define gl_FragColor fragColor
out vec4 fragColor;
` + frag.replace('#include <packing>', '').replace(/float d = -orthographic[^\n]*\n\s*if \(d < uDist\) discard;/, 'if (texture(tDepth, vScreen).a > 0.12) discard;');
const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export function createSparks(gl) {
  const ready = program(gl, FRAG, VERT), look = LOOK.back;
  let prog = null, vao = null;
  function build() {
    prog = ready();
    if (!prog) return;
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const { aA, aB } = seeds(N, look, 7);
    const put = (name, data, size, each) => {
      const at = gl.getAttribLocation(prog.program, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(at, each);
    };
    put('position', new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0]), 3, 0);
    put('aA', aA, 4, 1); put('aB', aB, 4, 1);
    gl.bindVertexArray(null);
  }
  const P = new Float32Array(IDENTITY);
  return {
    build,
    /** view: { cx, cy, w, h } in the scene's units; lift: how far the page has moved, in them; shared: the sun's uniforms. */
    draw({ time, amount, view, lift, px, depth, shared }) {
      if (!prog || amount < 0.004) return;
      P[0] = 2 / view.w; P[5] = 2 / view.h; P[12] = -2 * view.cx / view.w; P[13] = -2 * view.cy / view.h; P[10] = 0;
      prog.use({
        ...shared, projectionMatrix: P, viewMatrix: IDENTITY,
        uTime: time, uLift: lift * look.lift, uWind: 0.6 * Math.sin(time * 0.7), uWindAmp: look.wind, uSpread: look.spread, uWander: look.wander, uFlutter: look.flutter,
        uCenter: [view.cx, view.cy], uView: [view.w, view.h], uWidth: look.width, uLength: look.length, uPx: px,
        uHot: rgb(HOT), uWarm: rgb(WARM), uCool: rgb(COOL), uHotI: rgb(HOT_I), uCoolI: rgb(COOL_I),
        uOpacity: amount * look.alpha, uSoft: look.soft, uHasDepth: 1, tDepth: depth,
      });
      gl.bindVertexArray(vao);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N);
      gl.disable(gl.BLEND); gl.bindVertexArray(null);
    },
  };
}
