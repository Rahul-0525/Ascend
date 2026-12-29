import { useEffect, useRef } from "react";
import type { AppSettings, Game } from "../types";
import { drawLockScreenToCanvas } from "./lockRenderer";

interface PerlinDissolveProps {
  direction: "unlock" | "lock";
  games: Game[];
  settings: AppSettings;
  connectedPadCount?: number;
  onReady?: () => void;
  onComplete: () => void;
}

const VERT_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_progress;
uniform float u_aspect;
out vec4 outColor;

vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float perlin(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
  float b = dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 0.5 + 0.5;
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.55;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += amp * perlin(p);
    p = rot * p * 1.9;
    amp *= 0.5;
  }
  return clamp(v, 0.0, 1.0);
}

void main() {
  float zoom = 1.0 + 0.022 * u_progress;
  vec2 uvScaled = (v_uv - 0.5) / zoom + 0.5;

  vec2 p = vec2(v_uv.x * u_aspect, v_uv.y) * 1.85;
  vec2 warp = vec2(
    fbm(p + vec2(1.7, 9.2) + u_progress * 0.16),
    fbm(p + vec2(8.3, 2.8) - u_progress * 0.13)
  );
  float n = fbm(p + 0.62 * warp);

  float edgeSoft = 0.16;
  float threshold = mix(-edgeSoft - 0.06, 1.0 + edgeSoft + 0.06, u_progress);
  float mask = smoothstep(threshold - edgeSoft, threshold + edgeSoft, n);

  float tailFade = 1.0 - smoothstep(0.86, 1.0, u_progress);
  float headBlend = smoothstep(0.0, 0.06, u_progress);
  float alpha = mask * mix(1.0, tailFade, step(0.5, u_progress));

  float activeMask = headBlend * (1.0 - smoothstep(0.88, 1.0, u_progress));
  float frontier = smoothstep(0.15, 0.0, abs(n - threshold)) * activeMask;

  vec2 uvDisp = clamp(uvScaled + (warp - 0.5) * 0.022 * activeMask, 0.001, 0.999);
  vec4 tex = texture(u_tex, uvDisp);
  vec3 col = tex.rgb + vec3(0.28, 0.30, 0.36) * frontier;

  outColor = vec4(col * alpha, alpha);
}`;

export function PerlinDissolve({
  direction,
  games,
  settings,
  connectedPadCount = 0,
  onReady,
  onComplete,
}: PerlinDissolveProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onCompleteRef = useRef(onComplete);
  const onReadyRef = useRef(onReady);
  onCompleteRef.current = onComplete;
  onReadyRef.current = onReady;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let rafId = 0;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.max(1, Math.floor(vw * dpr));
    const h = Math.max(1, Math.floor(vh * dpr));
    canvas.width = w;
    canvas.height = h;

    (async () => {
      const snapshot = document.createElement("canvas");
      await drawLockScreenToCanvas(snapshot, vw, vh, dpr, games, settings, connectedPadCount);
      if (cancelled) return;

      const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true });
      if (!gl) {
        onReadyRef.current?.();
        const duration = 2000;
        const start = performance.now();
        const ctx2d = canvas.getContext("2d");
        const step = (now: number) => {
          if (cancelled) return;
          const t = Math.min(1, (now - start) / duration);
          const alpha = direction === "unlock" ? 1 - t : t;
          if (ctx2d) {
            ctx2d.clearRect(0, 0, w, h);
            ctx2d.globalAlpha = alpha;
            ctx2d.drawImage(snapshot, 0, 0, w, h);
          }
          if (t < 1) rafId = requestAnimationFrame(step);
          else onCompleteRef.current();
        };
        rafId = requestAnimationFrame(step);
        return;
      }

      const compile = (type: number, src: string) => {
        const sh = gl.createShader(type)!;
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        return sh;
      };

      const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
      const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
      const prog = gl.createProgram()!;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.useProgram(prog);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );
      const loc = gl.getAttribLocation(prog, "a_pos");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, snapshot);

      const uProgress = gl.getUniformLocation(prog, "u_progress");
      const uAspect = gl.getUniformLocation(prog, "u_aspect");

      gl.viewport(0, 0, w, h);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const initialProgress = direction === "unlock" ? 0.0 : 1.0;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uProgress, initialProgress);
      gl.uniform1f(uAspect, w / Math.max(h, 1));
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      onReadyRef.current?.();

      const duration = 2200;
      const start = performance.now();
      const quintic = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

      const draw = (now: number) => {
        if (cancelled) return;
        const rawT = Math.min(1, (now - start) / duration);
        const eased = quintic(rawT);
        const progress = direction === "unlock" ? eased : 1 - eased;

        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(uProgress, progress);
        gl.uniform1f(uAspect, w / Math.max(h, 1));
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        if (rawT < 1) {
          rafId = requestAnimationFrame(draw);
        } else {
          onCompleteRef.current();
        }
      };

      rafId = requestAnimationFrame(draw);
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [direction, games, settings, connectedPadCount]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100%",
        zIndex: 90,
        pointerEvents: "none",
      }}
    />
  );
}
