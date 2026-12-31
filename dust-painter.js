(() => {
'use strict';

// Draws the grains of dust, thousands of them a frame, all at once on the graphics card: one by one with a pencil they
// took a third of every frame. Where the card is not to be had they are drawn with the pencil all the same.
const MOST = 32000, EACH = 4;
const POINT = `attribute vec4 grain; uniform vec2 room; uniform float dense; varying float ink; varying float wide;
void main() { wide = grain.z * dense; ink = grain.w; gl_PointSize = wide + 2.0; gl_Position = vec4(grain.x / room.x * 2.0 - 1.0, 1.0 - grain.y / room.y * 2.0, 0.0, 1.0); }`;
// A round grain with an edge one pixel soft; one smaller than a pixel is fainter instead.
const FILL = `precision mediump float; uniform vec3 color; varying float ink; varying float wide;
void main() { float far = length(gl_PointCoord - 0.5) * (wide + 2.0); float a = ink * clamp(wide * 0.5 - far + 0.5, 0.0, 1.0); gl_FragColor = vec4(color * a, a); }`;

class DustPainter {
 constructor() {
  this.canvas = Object.assign(document.createElement('canvas'), { className: 'voice-air' });
  this.canvas.setAttribute('aria-hidden', 'true');
  this.list = new Float32Array(MOST * EACH);
  this.count = 0;
  this.canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); this.gl = null; });
  this.canvas.addEventListener('webglcontextrestored', () => this.prepare());
  this.prepare();
 }

 prepare() {
  const gl = this.gl = this.canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
  if (!gl) { this.pen = this.canvas.getContext('2d'); return; }
  const program = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, POINT], [gl.FRAGMENT_SHADER, FILL]]) { const shader = gl.createShader(kind); gl.shaderSource(shader, text); gl.compileShader(shader); gl.attachShader(program, shader); }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, this.list.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(program, 'grain'));
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'grain'), EACH, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  this.at = Object.fromEntries(['room', 'dense', 'color'].map(name => [name, gl.getUniformLocation(program, name)]));
 }

 // The size of the canvas as it is laid out now; `ink`: "r, g, b".
 begin(ink) {
  const { canvas } = this, dense = Math.min(2, window.devicePixelRatio || 1), w = canvas.offsetWidth, h = canvas.offsetHeight, wide = Math.round(w * dense), tall = Math.round(h * dense);
  if (canvas.width !== wide || canvas.height !== tall) { canvas.width = wide; canvas.height = tall; }
  Object.assign(this, { w, h, dense, ink, count: 0 });
 }

 // `wide`: across, px.
 dot(x, y, wide, ink) {
  if (this.count >= MOST) return;
  const k = this.count++ * EACH, { list } = this;
  list[k] = x; list[k + 1] = y; list[k + 2] = wide; list[k + 3] = ink;
 }

 end() {
  const { gl, pen, canvas, list, count, w, h, dense } = this;
  if (gl) {
   const [r, g, b] = this.ink.split(',').map(Number);
   gl.viewport(0, 0, canvas.width, canvas.height);
   gl.clearColor(0, 0, 0, 0);
   gl.clear(gl.COLOR_BUFFER_BIT);
   if (!count || !w) return;
   gl.uniform2f(this.at.room, canvas.width / dense, canvas.height / dense);
   gl.uniform1f(this.at.dense, dense);
   gl.uniform3f(this.at.color, r / 255, g / 255, b / 255);
   gl.bufferSubData(gl.ARRAY_BUFFER, 0, list.subarray(0, count * EACH));
   gl.drawArrays(gl.POINTS, 0, count);
  } else if (pen) {
   pen.setTransform(dense, 0, 0, dense, 0, 0);
   pen.clearRect(0, 0, w + 2, h + 2);
   pen.fillStyle = `rgb(${this.ink})`;
   for (let k = 0; k < count * EACH; k += EACH) { pen.globalAlpha = list[k + 3]; pen.fillRect(list[k] - list[k + 2] / 2, list[k + 1] - list[k + 2] / 2, list[k + 2], list[k + 2]); }
   pen.globalAlpha = 1;
  }
 }
}

// One for all the scenes, as one of them is on at a time.
let painter = null;
window.DustPainter = { get: () => painter ||= new DustPainter() };
})();
