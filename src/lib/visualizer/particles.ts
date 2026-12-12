import type { FeatureFrame } from "@/lib/audio";
import { disperse, tintParticles } from "./prism";
import { drawResonance } from "./resonance";
import { drawField } from "./field";
import { drawSculpture, type Plot } from "./sculptures";
import { FULLSCREEN_VERTEX_SHADER } from "./shaders";
import type { VisualSettings } from "./types";

function compose(plot: Plot, aspect: number, frame: FeatureFrame, settings: VisualSettings, time: number) {
  const draw = settings.scene !== "field" ? drawSculpture : settings.prism ? drawResonance : drawField;
  draw(plot, aspect, frame, settings, time);
}

function blendWeight(settings: VisualSettings): number {
  const t = settings.blendProgress;
  if (settings.presentation !== "performance" || !settings.blendFrom ||
      settings.blendFrom === settings.scene || t === undefined || !Number.isFinite(t)) return 1;
  return Math.min(1, Math.max(0, t));
}

const vertex = `#version 300 es
layout(location=0) in vec4 particle;
uniform vec2 brush;
out float light;
void main(){
  gl_Position = vec4(particle.x*2.-1.,1.-particle.y*2.,0.,1.);
  gl_PointSize = max(1.35, particle.z * brush.x);
  light = particle.w * (particle.z > 6. ? brush.y : 1.);
}`;

const sprite = `#version 300 es
precision highp float;
in float light;
uniform vec2 channel;
out vec4 frag;
void main(){
  vec2 delta = gl_PointCoord - 0.5;
  float radius = dot(delta, delta);
  frag = vec4(channel * (max(0.,exp(-8.*radius) - 0.09)*light*0.25),0.,1.);
}`;

// R and G hold separate scalar light fields for incoming and outgoing scenes.
// Mix after tone mapping so a saturated crest doesn't linger or flash white.
const develop = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D exposure;
uniform vec4 finish;
uniform bool prism;
uniform sampler2D ramp;
out vec4 frag;
vec3 tone(float value) {
  float energy = 1.-exp(-value*1.7);
  float sheen = smoothstep(.80, 2.95, value)*finish.z;
  return mix(vec3(0.,140./255.,1.)*energy, vec3(1.), sheen);
}
void main() {
  vec2 local = texture(exposure, vUv).rg;
  vec2 halo = textureOffset(exposure, vUv, ivec2(2,0)).rg
            + textureOffset(exposure, vUv, ivec2(-2,0)).rg
            + textureOffset(exposure, vUv, ivec2(0,2)).rg
            + textureOffset(exposure, vUv, ivec2(0,-2)).rg;
  vec2 value = (local * 4. + halo * finish.y * .24) * finish.x;
  vec3 color = tone(value.r);
  if (finish.w < 1.) color = mix(tone(value.g), color, finish.w);
  if (prism) {
    vec2 p = vec2(vUv.x - .5, .5 - vUv.y);
    float t = 2.7*p.y*p.y - .55*p.y + 5.4*p.x*p.x + 2.9*p.x*p.y + .26*color.b;
    vec3 dye = texture(ramp, vec2(fract(t), .5)).rgb;
    float white = color.r * .76;
    color = white + dye * (color.b - white);
  }
  frag = vec4(color,1.);
}`;

// A typical Field fits in one upload. Flush larger streams in chunks so a
// dense frame or a second scene can never silently truncate the geometry.
const CAPACITY = 112_000;
type CreateProgram = (gl: WebGL2RenderingContext, vertex: string, fragment: string) => WebGLProgram;

export function createParticleRenderer(gl: WebGL2RenderingContext, createProgram: CreateProgram) {
  const points = createProgram(gl, vertex, sprite);
  const colors = createProgram(gl, FULLSCREEN_VERTEX_SHADER, develop);
  const brush = gl.getUniformLocation(points, "brush");
  const channel = gl.getUniformLocation(points, "channel");
  const finish = gl.getUniformLocation(colors, "finish");
  const prism = gl.getUniformLocation(colors, "prism");
  const palette = new Uint8Array(256 * 4);
  const ramp = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, ramp);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 256, 1);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.useProgram(colors);
  gl.uniform1i(gl.getUniformLocation(colors, "ramp"), 1);
  gl.activeTexture(gl.TEXTURE0);
  const framebuffer = gl.createFramebuffer();
  const exposure = gl.createTexture();
  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  const stream = new Float32Array(CAPACITY * 4);
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, stream.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  gl.bindTexture(gl.TEXTURE_2D, exposure);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  let width = 0;
  let height = 0;
  let cursor = 0;
  const flush = () => {
    if (!cursor) return;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, stream, 0, cursor);
    gl.drawArrays(gl.POINTS, 0, cursor / 4);
    cursor = 0;
  };
  const plot: Plot = (x, y, diameter, light) => {
    if (light <= 0 || x < 0 || x > 1 || y < 0 || y > 1) return;
    if (cursor === stream.length) flush();
    stream[cursor++] = x;
    stream[cursor++] = y;
    stream[cursor++] = diameter;
    stream[cursor++] = light;
  };
  return {
    render(frame: FeatureFrame, settings: VisualSettings, time: number) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, exposure);
      if (width !== gl.drawingBufferWidth || height !== gl.drawingBufferHeight) {
        width = gl.drawingBufferWidth;
        height = gl.drawingBufferHeight;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, width, height, 0, gl.RG, gl.UNSIGNED_BYTE, null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, exposure, 0);
      }
      cursor = 0;
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(points);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.uniform2f(brush, Math.max(0.57, Math.sqrt(width * height / 975000)), settings.bloom * 1.8);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      const progress = blendWeight(settings);
      if (progress < 1 && settings.blendFrom) {
        gl.uniform2f(channel, 0, 1);
        compose(plot, width / height, frame, { ...settings, scene: settings.blendFrom }, time);
        flush();
      }
      if (progress > 0) {
        gl.uniform2f(channel, 1, 0);
        compose(plot, width / height, frame, settings, time);
        flush();
      }
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(colors);
      gl.uniform1i(prism, settings.prism ? 1 : 0);
      if (settings.prism) {
        disperse(palette, frame, time);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, ramp);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE, palette);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.uniform4f(finish, settings.intensity * 1.55, settings.bloom, settings.highlightCompression ? 0.63 : 1, progress);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vao);
      gl.deleteFramebuffer(framebuffer);
      gl.deleteTexture(exposure);
      gl.deleteTexture(ramp);
      gl.deleteProgram(points);
      gl.deleteProgram(colors);
    },
  };
}

// A native-endian fill sets alpha once and lets both exposure paths skip
// empty pixels. A caller can also pass a non-aligned subarray of a frame.
const OPAQUE_BLACK = new Uint32Array(Uint8Array.of(0, 0, 0, 255).buffer)[0];
function clearFrame(data: Uint8ClampedArray, pixels: number) {
  if (data.byteOffset % 4 === 0) {
    new Uint32Array(data.buffer, data.byteOffset, pixels).fill(OPAQUE_BLACK);
  } else {
    data.fill(0, 0, pixels * 4);
    for (let i = 3; i < pixels * 4; i += 4) data[i] = 255;
  }
}

// Keep the common, single-scene pixel loop free of crossfade branches.
function expose(plane: Float32Array, data: Uint8ClampedArray, intensity: number, compression: number) {
  for (let i = 0; i < plane.length; i++) {
    if (plane[i] === 0) continue;
    const light = plane[i] * intensity;
    const energy = Math.min(1, light * 1.3);
    const sheen = Math.min(1, Math.max(0, light - 1) * compression);
    data[4 * i] = 255 * sheen;
    data[4 * i + 1] = 140 * energy + 115 * sheen;
    data[4 * i + 2] = 255 * energy;
  }
}

// Software fallback. Allocate a second exposure only when a dissolve starts.
export function createParticleRaster(width: number, height: number) {
  const palette = new Uint8Array(256 * 4);
  const incoming = new Float32Array(width * height);
  let outgoing: Float32Array | undefined;
  let plane: Float32Array = incoming;
  const scale = Math.max(0.57, Math.sqrt(plane.length / 975000));
  let bloom = 0;
  const plot: Plot = (u, v, diameter, light) => {
    const power = diameter > 6 ? light * bloom : light;
    if (power <= 0) return;
    const target = plane;
    const x = u * width;
    const y = v * height;
    const size = Math.max(1.45, diameter * scale);
    const radius = size * 0.5;
    if (x + radius < 0 || x - radius > width - 1) return;
    const yEnd = Math.min(height - 1, y + radius);
    const radiusSquared = radius * radius;
    const inv = 1 / radiusSquared;
    for (let j = Math.max(0, Math.ceil(y - radius)); j <= yEnd; j++) {
      const dy = (j - y) ** 2;
      // Clip each scanline to the disc. The old enclosing square did a
      // read-modify-write for every zero-weight pixel around large halos.
      const extent = Math.sqrt(radiusSquared - dy);
      const xStart = Math.max(0, Math.ceil(x - extent));
      const xEnd = Math.min(width - 1, x + extent);
      const offset = j * width;
      for (let i = xStart; i <= xEnd; i++) {
        const weight = 1 - (dy + (i - x) ** 2) * inv;
        target[offset + i] += weight * weight * power;
      }
    }
  };
  const render = (data: Uint8ClampedArray, frame: FeatureFrame, settings: VisualSettings, time: number) => {
    bloom = settings.bloom * 1.8;
    const progress = blendWeight(settings);
    if (progress < 1 && settings.blendFrom) {
      outgoing ??= new Float32Array(incoming.length);
      plane = outgoing;
      plane.fill(0);
      compose(plot, width / height, frame, { ...settings, scene: settings.blendFrom }, time);
    }
    if (progress > 0) {
      plane = incoming;
      plane.fill(0);
      compose(plot, width / height, frame, settings, time);
    }
    const intensity = settings.intensity * 1.55;
    const compression = settings.highlightCompression ? 0.31 : 0.5;
    if (!outgoing || progress === 0 || progress === 1) {
      expose(plane, data, intensity, compression);
      return;
    }
    for (let i = 0; i < incoming.length; i++) {
      if (incoming[i] === 0 && outgoing[i] === 0) continue;
      const light = incoming[i] * intensity;
      const previous = outgoing[i] * intensity;
      const energy = Math.min(1, light * 1.3) * progress + Math.min(1, previous * 1.3) * (1 - progress);
      const sheen = Math.min(1, Math.max(0, light - 1) * compression) * progress
        + Math.min(1, Math.max(0, previous - 1) * compression) * (1 - progress);
      data[4 * i] = 255 * sheen;
      data[4 * i + 1] = 140 * energy + 115 * sheen;
      data[4 * i + 2] = 255 * energy;
    }
  };
  return (data: Uint8ClampedArray, frame: FeatureFrame, settings: VisualSettings, time: number) => {
    clearFrame(data, incoming.length);
    if (settings.intensity === 0) return;
    render(data, frame, settings, time);
    if (settings.prism) {
      disperse(palette, frame, time);
      tintParticles(data, width, height, palette);
    }
  };
}

export function createSoftwareParticles(context: CanvasRenderingContext2D) {
  let pixels: ImageData;
  let rasterize: ReturnType<typeof createParticleRaster>;
  return (frame: FeatureFrame, settings: VisualSettings, time: number) => {
    const { width, height } = context.canvas;
    if (!pixels || pixels.width !== width || pixels.height !== height) {
      pixels = context.createImageData(width, height);
      rasterize = createParticleRaster(width, height);
    }
    rasterize(pixels.data, frame, settings, time);
    context.putImageData(pixels, 0, 0);
  };
}
