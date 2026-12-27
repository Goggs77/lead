(() => {
  "use strict";

  const output = document.querySelector(".inversion-field");
  const lens = document.querySelector(".curve-field");
  const api = window.ParametricCurves;
  if (!output || !lens || !api) return;
  const context = output.getContext("2d");

  const rose = api.boilerplates.rose;
  const samples = 9001;
  const points = api.sampleCurve(rose, { samples });
  const JUMP = 2.5;
  const LIMIT = 8;
  let lastValue = 0;
  let centerX = 0;
  let centerY = 0;
  let radius = 0;
  let pixelRatio = 1;

  const measure = () => {
    const box = lens.getBoundingClientRect();
    radius = box.width / 2;
    centerX = box.left + radius + window.scrollX;
    centerY = box.top + box.height / 2 + window.scrollY;
    const root = document.documentElement.style;
    root.setProperty("--fx-x", `${centerX}px`);
    root.setProperty("--fx-y", `${centerY}px`);
    root.setProperty("--fx-r", `${radius}px`);
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    output.width = Math.max(1, Math.round(window.innerWidth * pixelRatio));
    output.height = Math.max(1, Math.round(window.innerHeight * pixelRatio));
    output.style.width = `${window.innerWidth}px`;
    output.style.height = `${window.innerHeight}px`;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  };

  const render = (value) => {
    lastValue = value;
    const active = value > 0.00005;
    output.style.opacity = active ? "1" : "0";
    if (!active) return;
    measure();

    const a = Math.cos(value * Math.PI / 2);
    const s = Math.sin(value * Math.PI / 2);
    context.clearRect(0, 0, window.innerWidth, window.innerHeight);
    context.strokeStyle = "#000";
    context.lineWidth = 0.5;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();

    let drawing = false;
    let previousX = 0;
    let previousY = 0;
    for (const [zx, zy] of points) {
      const nr = a * zx;
      const ni = a * zy - s;
      const dr = a + s * zy;
      const di = -s * zx;
      const denominator = dr * dr + di * di;
      const wx = (nr * dr + ni * di) / denominator;
      const wy = (ni * dr - nr * di) / denominator;

      if (!Number.isFinite(wx) || !Number.isFinite(wy) || Math.abs(wx) > LIMIT || Math.abs(wy) > LIMIT) {
        drawing = false;
        continue;
      }
      if (drawing && Math.hypot(wx - previousX, wy - previousY) > JUMP) {
        drawing = false;
      }
      const x = centerX + wx * radius;
      const y = centerY - wy * radius;
      if (drawing) context.lineTo(x, y);
      else context.moveTo(x, y);
      drawing = true;
      previousX = wx;
      previousY = wy;
    }
    context.stroke();
  };

  measure();
  window.addEventListener("resize", () => {
    measure();
    if (lastValue > 0.00005) render(lastValue);
  });
  window.LensInversion = Object.freeze({ render });
})();
