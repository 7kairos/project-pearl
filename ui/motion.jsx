import { useEffect, useRef, useState } from "react";

const reduceMotion = "(prefers-reduced-motion: reduce)";
const vertex = `
  attribute vec2 position;
  varying vec2 uv;
  void main() {
    uv = position * .5 + .5;
    gl_Position = vec4(position, 0., 1.);
  }
`;

const fragment = `
  precision mediump float;
  varying vec2 uv;
  uniform float clock;
  uniform float aspect;

  float glow(vec2 position, vec2 center, vec2 spread) {
    vec2 distance = (position - center) / spread;
    return exp(-dot(distance, distance));
  }

  void main() {
    float t = clock;
    vec2 shape = vec2(clamp(aspect, .75, 2.), 1.);
    vec2 p = uv * shape;
    vec2 roseCenter = vec2(.24 + .18 * sin(t * .71), .34 + .15 * cos(t * .63)) * shape;
    vec2 pinkCenter = vec2(.78 + .14 * cos(t * .49), .72 + .18 * sin(t * .57)) * shape;
    vec2 lilacCenter = vec2(.65 + .16 * sin(t * .47 + 1.), .12 + .12 * cos(t * .38)) * shape;
    vec2 lightCenter = vec2(.48 + .15 * cos(t * .61), .56 + .1 * sin(t * .43)) * shape;
    vec3 color = vec3(.998, .993, .989);
    color = mix(color, vec3(.974, .693, .805), .78 * glow(p, roseCenter, vec2(.63, .49)));
    color = mix(color, vec3(1., .799, .863), .83 * glow(p, pinkCenter, vec2(.55, .44)));
    color = mix(color, vec3(.911, .793, .931), .59 * glow(p, lilacCenter, vec2(.53, .34)));
    color = mix(color, vec3(1., .998, .993), .75 * glow(p, lightCenter, vec2(.48, .37)));
    gl_FragColor = vec4(color, 1.);
  }
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

export function AmbientGlow() {
  const canvas = useRef(null);
  useEffect(() => {
    const element = canvas.current;
    const gl = element.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!gl) return;
    const vs = compile(gl, gl.VERTEX_SHADER, vertex);
    const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return;
    }
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }
    const position = gl.getAttribLocation(program, "position");
    const time = gl.getUniformLocation(program, "clock");
    const aspect = gl.getUniformLocation(program, "aspect");
    const buffer = gl.createBuffer();
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const media = matchMedia(reduceMotion);
    let frame;
    let last = 0;
    let elapsed = 0.8;
    let running = true;
    function paint() {
      gl.uniform1f(time, elapsed);
      gl.uniform1f(aspect, element.width / element.height);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    function resize() {
      const scale = Math.min(1, 900 / innerWidth, 650 / innerHeight);
      element.width = Math.max(1, Math.round(innerWidth * scale));
      element.height = Math.max(1, Math.round(innerHeight * scale));
      gl.viewport(0, 0, element.width, element.height);
      paint();
    }
    function loop(now) {
      if (!running || media.matches || document.hidden) return;
      const interval = last ? now - last : 34;
      if (interval >= 31) {
        elapsed += Math.min(interval, 62) / 3400;
        last = now;
        paint();
      }
      frame = requestAnimationFrame(loop);
    }
    function sync() {
      cancelAnimationFrame(frame);
      last = 0;
      if (media.matches) {
        elapsed = 0.8;
        paint();
      } else if (!document.hidden && running) frame = requestAnimationFrame(loop);
    }
    function contextLost() {
      running = false;
      cancelAnimationFrame(frame);
      element.hidden = true;
    }
    element.hidden = false;
    resize();
    sync();
    addEventListener("resize", resize, { passive: true });
    document.addEventListener("visibilitychange", sync);
    media.addEventListener("change", sync);
    element.addEventListener("webglcontextlost", contextLost);
    return () => {
      running = false;
      cancelAnimationFrame(frame);
      removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", sync);
      media.removeEventListener("change", sync);
      element.removeEventListener("webglcontextlost", contextLost);
      gl.deleteProgram(program);
      gl.deleteBuffer(buffer);
    };
  }, []);
  return (
    <div className="ambient-glow" aria-hidden="true">
      <canvas ref={canvas} hidden />
    </div>
  );
}

const greeting = "hi, i'm pearl!";

export function Wordmark() {
  const canvas = useRef(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const element = canvas.current;
    const brush = element.getContext("2d");
    const mask = document.createElement("canvas");
    const stamp = mask.getContext("2d", { willReadFrequently: true });
    if (!brush || !stamp) return;
    let points = [];
    let frame;
    let last;
    let pointer;
    let cancelled = false;
    let size = 1;
    let width = 0,
      height = 0;
    const media = matchMedia(reduceMotion);
    function rebuild() {
      if (cancelled) return;
      const box = element.getBoundingClientRect();
      width = box.width;
      height = box.height;
      if (!width || !height) return;
      const density = Math.min(Math.max(devicePixelRatio || 1, 2), 3);
      element.width = Math.round(width * density);
      element.height = Math.round(height * density);
      brush.setTransform(density, 0, 0, density, 0, 0);
      mask.width = Math.ceil(width);
      mask.height = Math.ceil(height);
      const font = (size) => `700 ${size}px "DM Sans Variable", sans-serif`;
      stamp.font = font(100);
      stamp.font = font(Math.min(height * 1.02, ((width - 20) * 100) / stamp.measureText(greeting).width));
      const metrics = stamp.measureText(greeting);
      stamp.fillText(
        greeting,
        (mask.width - metrics.width) / 2,
        (mask.height + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2,
      );
      const { data } = stamp.getImageData(0, 0, mask.width, mask.height);
      const step = Math.max(2.45, Math.min(5.3, width / 200));
      size = step * 0.335;
      points = [];
      for (let y = step / 2; y < height; y += step) {
        for (let x = step / 2; x < width; x += step) {
          if (data[(Math.floor(y) * mask.width + Math.floor(x)) * 4 + 3] > 150) {
            points.push({ x, y, dx: 0, dy: 0, vx: 0, vy: 0 });
          }
        }
      }
      setReady(points.length > 0);
      start();
    }
    function draw(now) {
      frame = undefined;
      const delta = Math.min(2, last === undefined ? 1 : (now - last) / 16.67);
      last = now;
      const active = !media.matches && !document.hidden;
      if (pointer && now - pointer.time > 120) pointer = undefined;
      let moving = false;
      const radius = Math.max(48, Math.min(94, width * 0.105));
      brush.clearRect(0, 0, width, height);
      brush.beginPath();
      for (const dot of points) {
        const vx = pointer ? dot.x - pointer.x : 0;
        const vy = pointer ? dot.y - pointer.y : 0;
        const distance = Math.hypot(vx, vy);
        const strength =
          active && pointer && distance < radius ? (1 - distance / radius) ** 2 * radius * 0.38 : 0;
        const goalX = distance ? ((vx - vy * 0.38) / distance) * strength : 0;
        const goalY = distance ? ((vy + vx * 0.38) / distance) * strength : 0;
        if (active) {
          dot.vx = (dot.vx + (goalX - dot.dx) * 0.044 * delta) * Math.pow(0.82, delta);
          dot.vy = (dot.vy + (goalY - dot.dy) * 0.044 * delta) * Math.pow(0.82, delta);
          dot.dx += dot.vx * delta;
          dot.dy += dot.vy * delta;
          if (Math.abs(dot.dx) + Math.abs(dot.dy) + Math.abs(dot.vx) + Math.abs(dot.vy) > 0.08) {
            moving = true;
          } else if (!pointer) {
            dot.dx = dot.dy = dot.vx = dot.vy = 0;
          }
        } else {
          dot.dx = dot.dy = dot.vx = dot.vy = 0;
        }
        brush.moveTo(dot.x + dot.dx + size, dot.y + dot.dy);
        brush.arc(dot.x + dot.dx, dot.y + dot.dy, size, 0, Math.PI * 2);
      }
      brush.fillStyle = "#4d2440";
      brush.fill();
      if (active && !cancelled && (pointer || moving)) frame = requestAnimationFrame(draw);
    }
    function start() {
      cancelAnimationFrame(frame);
      last = undefined;
      draw(performance.now());
    }
    function move(event) {
      if (media.matches) return;
      const bounds = element.getBoundingClientRect();
      pointer = { x: event.clientX - bounds.left, y: event.clientY - bounds.top, time: performance.now() };
      if (frame === undefined) start();
    }
    function leave() {
      pointer = undefined;
    }
    const observer = new ResizeObserver(rebuild);
    observer.observe(element);
    element.addEventListener("pointermove", move, { passive: true });
    element.addEventListener("pointerleave", leave, { passive: true });
    element.addEventListener("pointercancel", leave, { passive: true });
    media.addEventListener("change", start);
    document.addEventListener("visibilitychange", start);
    document.fonts
      .load('700 32px "DM Sans Variable"')
      .then(rebuild)
      .catch(() => {});
    return () => {
      cancelled = true;
      observer.disconnect();
      cancelAnimationFrame(frame);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerleave", leave);
      element.removeEventListener("pointercancel", leave);
      document.removeEventListener("visibilitychange", start);
      media.removeEventListener("change", start);
    };
  }, []);
  return (
    <div className="wordmark">
      <h1 id="hello" className={ready ? "sr-only" : "wordmark-fallback"}>
        {greeting}
      </h1>
      <canvas
        ref={canvas}
        aria-hidden="true"
        className={ready ? "wordmark-canvas ready" : "wordmark-canvas"}
      />
    </div>
  );
}

export function PointerCircle() {
  const container = useRef(null);
  const cursor = useRef(null);
  const ripple = useRef(null);
  useEffect(() => {
    const layer = container.current;
    const circle = cursor.current;
    const ring = ripple.current;
    const media = matchMedia(
      "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
    );
    let animation;
    function hide() {
      layer.removeAttribute("data-visible");
      document.documentElement.removeAttribute("data-pearl-pointer");
      animation?.cancel();
    }
    function show(event) {
      const node = event.target instanceof Element ? event.target : null;
      if (
        !media.matches ||
        event.pointerType !== "mouse" ||
        node?.closest("input, textarea, select, [contenteditable], dialog")
      ) {
        hide();
        return false;
      }
      circle.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
      layer.toggleAttribute("data-link", Boolean(node?.closest("a, button:not(:disabled), summary")));
      layer.setAttribute("data-visible", "");
      document.documentElement.setAttribute("data-pearl-pointer", "");
      return true;
    }
    function click(event) {
      if (event.button !== 0 || !show(event)) return;
      const position = `translate3d(${event.clientX}px, ${event.clientY}px, 0) translate(-50%, -50%)`;
      animation?.cancel();
      animation = ring.animate(
        [
          { opacity: 0.58, transform: `${position} scale(.45)` },
          { opacity: 0, transform: `${position} scale(1.65)` },
        ],
        { duration: 400, easing: "cubic-bezier(.18,.65,.28,1)" },
      );
    }
    addEventListener("pointermove", show, { passive: true });
    addEventListener("pointerdown", click, { passive: true });
    document.documentElement.addEventListener("pointerleave", hide, { passive: true });
    addEventListener("blur", hide);
    media.addEventListener("change", hide);
    return () => {
      hide();
      removeEventListener("pointermove", show);
      removeEventListener("pointerdown", click);
      document.documentElement.removeEventListener("pointerleave", hide);
      removeEventListener("blur", hide);
      media.removeEventListener("change", hide);
    };
  }, []);
  return (
    <div className="pointer-effect" ref={container} aria-hidden="true">
      <span className="pointer-circle" ref={cursor}>
        <i />
      </span>
      <span className="pointer-ripple" ref={ripple} />
    </div>
  );
}
