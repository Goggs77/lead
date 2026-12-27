/*
 * Parametric curve drawing boilerplates.
 *
 * CENTERED_SPACE: normalized x and y in [-1, 1], origin at the center, +y up.
 * UNIT_SPACE:     normalized x and y in [0, 1], origin at top-left, +y down.
 *
 * Parametric curves are functions (t, options) => [x, y].
 */
(() => {
  "use strict";

  const TAU = Math.PI * 2;
  const CENTERED_SPACE = Object.freeze({ xMin: -1, xMax: 1, yMin: -1, yMax: 1, yUp: true });
  const UNIT_SPACE = Object.freeze({ xMin: 0, xMax: 1, yMin: 0, yMax: 1, yUp: false });

  function createViewport({
    width,
    height,
    xMin = -1,
    xMax = 1,
    yMin = -1,
    yMax = 1,
    yUp = true,
    padding = 0
  } = {}) {
    if (!(width > 0 && height > 0)) throw new RangeError("Viewport width and height must be positive.");
    if (!(xMax > xMin && yMax > yMin)) throw new RangeError("Normalized bounds must be increasing.");

    const innerWidth = width - padding * 2;
    const innerHeight = height - padding * 2;
    if (!(innerWidth > 0 && innerHeight > 0)) throw new RangeError("Viewport padding leaves no drawable area.");

    const spanX = xMax - xMin;
    const spanY = yMax - yMin;
    const map = (x, y) => [
      padding + ((x - xMin) / spanX) * innerWidth,
      yUp
        ? height - padding - ((y - yMin) / spanY) * innerHeight
        : padding + ((y - yMin) / spanY) * innerHeight
    ];
    const invert = (px, py) => [
      xMin + ((px - padding) / innerWidth) * spanX,
      yUp
        ? yMin + ((height - padding - py) / innerHeight) * spanY
        : yMin + ((py - padding) / innerHeight) * spanY
    ];

    return { width, height, xMin, xMax, yMin, yMax, yUp, padding, map, invert };
  }

  function readPoint(value) {
    if (Array.isArray(value)) return value;
    if (value && typeof value === "object") return [value.x, value.y];
    return [NaN, NaN];
  }

  function sampleCurve(curve, { tMin = 0, tMax = TAU, samples = 360 } = {}) {
    const count = Math.max(1, Math.floor(samples));
    const points = new Array(count + 1);
    for (let i = 0; i <= count; i += 1) {
      const t = tMin + (tMax - tMin) * (i / count);
      points[i] = curve(t);
    }
    return points;
  }

  function buildPath2D(curve, viewport, { tMin = 0, tMax = TAU, samples = 512, jump = Infinity, closed = false } = {}) {
    const path = new Path2D();
    const count = Math.max(1, Math.floor(samples));
    let previous = null;
    let drawing = false;

    for (let i = 0; i <= count; i += 1) {
      const t = tMin + (tMax - tMin) * (i / count);
      const [x, y] = readPoint(curve(t));
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        drawing = false;
        continue;
      }
      if (drawing && previous && Math.hypot(x - previous[0], y - previous[1]) > jump) {
        drawing = false;
      }

      const [px, py] = viewport.map(x, y);
      if (drawing) path.lineTo(px, py);
      else path.moveTo(px, py);
      drawing = true;
      previous = [x, y];
    }

    if (closed) path.closePath();
    return path;
  }

  function toSvgPath(curve, {
    width = 100,
    height = 100,
    decimals = 2,
    tMin = 0,
    tMax = TAU,
    samples = 360,
    jump = Infinity,
    closed = false,
    ...space
  } = {}) {
    const viewport = createViewport({ ...CENTERED_SPACE, ...space, width, height });
    const count = Math.max(1, Math.floor(samples));
    let d = "";
    let previous = null;
    let drawing = false;

    for (let i = 0; i <= count; i += 1) {
      const t = tMin + (tMax - tMin) * (i / count);
      const [x, y] = readPoint(curve(t));
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        drawing = false;
        continue;
      }
      if (drawing && previous && Math.hypot(x - previous[0], y - previous[1]) > jump) {
        drawing = false;
      }

      const [px, py] = viewport.map(x, y);
      d += `${drawing ? "L" : "M"}${px.toFixed(decimals)} ${py.toFixed(decimals)}`;
      drawing = true;
      previous = [x, y];
    }

    return closed ? `${d}Z` : d;
  }

  function createCanvasRenderer(canvas, options = {}) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D context unavailable.");
    const base = { ...CENTERED_SPACE, ...options };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, base.maxDpr ?? 2);
      const pixelWidth = Math.max(1, Math.round(width * dpr));
      const pixelHeight = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      return createViewport({ ...base, width, height });
    };

    let viewport = resize();

    let scene = null;
    const clearCanvas = () => {
      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.restore();
    };

    const clear = () => {
      scene = null;
      clearCanvas();
    };

    const stroke = (curve, style = {}) => {
      viewport = resize();
      const path = buildPath2D(curve, viewport, style);
      context.save();
      context.strokeStyle = style.stroke ?? style.strokeStyle ?? "#000";
      context.lineWidth = style.lineWidth ?? 1;
      context.lineCap = style.lineCap ?? "round";
      context.lineJoin = style.lineJoin ?? "round";
      context.setLineDash(style.dash ?? []);
      context.stroke(path);
      context.restore();
      return path;
    };

    const renderScene = () => {
      if (!scene) return [];
      const list = Array.isArray(scene.layers) ? scene.layers : [scene.layers];
      if (scene.options.clear !== false) clearCanvas();
      const paths = [];

      for (const entry of list) {
        const curve = typeof entry === "function" ? entry : entry.curve;
        if (typeof curve !== "function") continue;
        const style = typeof entry === "function" ? scene.options : { ...scene.options, ...entry };
        paths.push(stroke(curve, style));
      }

      return paths;
    };

    const draw = (layers, options = {}) => {
      scene = { layers, options };
      return renderScene();
    };

    const onResize = () => {
      resize();
      if (scene) renderScene();
    };

    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(onResize).observe(canvas);
    } else {
      window.addEventListener("resize", onResize);
    }

    return {
      canvas,
      context,
      resize,
      clear,
      stroke,
      draw,
      get viewport() {
        return viewport;
      }
    };
  }

  const boilerplates = Object.freeze({
    circle(t) {
      return [Math.cos(t), Math.sin(t)];
    },

    rose(t, { k = 77 } = {}) {
      const r = Math.cos(k * t);
      return [r * 0.93576 * (Math.cos(t) + 0.07 * Math.sin(Math.E * t)), r * 0.93576 * (Math.sin(t) - 0.07 * Math.cos(Math.E * t))];
    },

    lissajous(t, { a = 3, b = 2, phase = Math.PI / 2 } = {}) {
      return [Math.sin(a * t + phase), Math.sin(b * t)];
    },

    tanh(t, { a = 1, b = 1, c = -1, d = 0, e = 0 } = {}) {
      return [a * (t + c), b * Math.tanh(t + d) + e];
    },

    hypotrochoid(t, { fixedRadius = 5, rollingRadius = 3, distance = 1.5 } = {}) {
      const extent = Math.abs(fixedRadius - rollingRadius) + Math.abs(distance) || 1;
      const ratio = (fixedRadius - rollingRadius) / rollingRadius;
      return [
        ((fixedRadius - rollingRadius) * Math.cos(t) + distance * Math.cos(ratio * t)) / extent,
        ((fixedRadius - rollingRadius) * Math.sin(t) - distance * Math.sin(ratio * t)) / extent
      ];
    },

    spiral(t, { turns = 4 } = {}) {
      const radius = t / TAU;
      return [radius * Math.cos(t * turns), radius * Math.sin(t * turns)];
    },

    heart(t) {
      const s = Math.sin(t);
      return [
        (16 * s * s * s) / 17,
        (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17
      ];
    },

    logarithmic(t, { from = 0.125, to = 8 } = {}) {
      if (!(from > 0 && to > from)) throw new RangeError("Logarithmic domain must satisfy 0 < from < to.");
      const u = t / TAU;
      const x = from + (to - from) * u;
      const low = Math.log(from);
      const high = Math.log(to);
      return [2 * u - 1, (2 * (Math.log(x) - low)) / (high - low) - 1];
    }
  });

  const canvas = document.querySelector(".curve-field");
  const tanhCanvas = document.querySelector(".tanh-field");
  const dupCanvas = document.querySelector(".dup-field");
  const field = canvas ? createCanvasRenderer(canvas) : null;
  const tanhField = tanhCanvas ? createCanvasRenderer(tanhCanvas) : null;
  const dupField = dupCanvas ? createCanvasRenderer(dupCanvas) : null;
  window.ParametricCurves = Object.freeze({
    TAU,
    CENTERED_SPACE,
    UNIT_SPACE,
    createViewport,
    sampleCurve,
    buildPath2D,
    toSvgPath,
    createCanvasRenderer,
    boilerplates,
    field,
    tanhField,
    dupField
  });
})();
