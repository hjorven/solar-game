// Earth instrument for the header (plan 2.5, M4): 16 x 16 pixel disc, outline in ink, day crescent as 50 % raster,
// night-side lights in the accent colour, lit in a fixed order from Kiruna outwards by earthLights (0..1).
const NS = "http://www.w3.org/2000/svg";

interface Px {
  x: number;
  y: number;
}

function disc(): { edge: Px[]; day: Px[]; night: Px[] } {
  const edge: Px[] = [];
  const day: Px[] = [];
  const night: Px[] = [];
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x + 0.5 - 8, y + 0.5 - 8);
      if (d > 7.6) continue;
      if (d > 6.4) edge.push({ x, y });
      else if (x >= 10) {
        if ((x + y) % 2 === 0) day.push({ x, y });
      } else night.push({ x, y });
    }
  // fixed order: Kiruna (upper left of the night side) first, then by distance from it
  const k = { x: 5, y: 4 };
  night.sort((a, b) => Math.hypot(a.x - k.x, a.y - k.y) - Math.hypot(b.x - k.x, b.y - k.y) || a.y - b.y || a.x - b.x);
  return { edge, day, night };
}

export function createEarthGauge(size = 16) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("class", "earth-gauge");
  svg.setAttribute("role", "img");
  const { edge, day, night } = disc();
  const rect = (p: Px, cls: string) => {
    const r = document.createElementNS(NS, "rect");
    r.setAttribute("x", String(p.x));
    r.setAttribute("y", String(p.y));
    r.setAttribute("width", "1");
    r.setAttribute("height", "1");
    r.setAttribute("class", cls);
    svg.append(r);
    return r;
  };
  for (const p of edge) rect(p, "eg-ink");
  for (const p of day) rect(p, "eg-ink");
  // only every second night pixel can light up, so dark gaps stay between the lights
  const lights = night.filter((p) => (p.x + p.y) % 2 === 1).map((p) => rect(p, "eg-off"));
  let shown = -1;
  return {
    el: svg as SVGSVGElement,
    set(v: number, label: string) {
      const n = Math.max(1, Math.round(Math.max(0, Math.min(1, v)) * lights.length));
      if (n === shown) return;
      shown = n;
      lights.forEach((r, i) => r.setAttribute("class", i < n ? "eg-on" : "eg-off"));
      svg.setAttribute("aria-label", label);
    },
  };
}
