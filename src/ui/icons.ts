// Own pixel symbols, 16 x 16 grid with 2-pixel lines (plan 4.2), drawn as crisp SVG rectangles in currentColor.
const NS = "http://www.w3.org/2000/svg";

type R = [number, number, number, number];
const SHAPES: Record<string, R[]> = {
  menu: [
    [2, 3, 12, 2],
    [2, 7, 12, 2],
    [2, 11, 12, 2],
  ],
  more: [
    [2, 2, 4, 4],
    [10, 2, 4, 4],
    [2, 10, 4, 4],
    [10, 10, 4, 4],
  ],
  close: [
    [2, 2, 2, 2],
    [4, 4, 2, 2],
    [6, 6, 4, 4],
    [10, 10, 2, 2],
    [12, 12, 2, 2],
    [12, 2, 2, 2],
    [10, 4, 2, 2],
    [4, 10, 2, 2],
    [2, 12, 2, 2],
  ],
  plus: [
    [7, 2, 2, 12],
    [2, 7, 12, 2],
  ],
  minus: [[2, 7, 12, 2]],
  down: [
    [2, 5, 2, 2],
    [4, 7, 2, 2],
    [6, 9, 4, 2],
    [10, 7, 2, 2],
    [12, 5, 2, 2],
  ],
  copy: [
    [2, 2, 8, 2],
    [2, 2, 2, 8],
    [6, 6, 8, 2],
    [6, 6, 2, 8],
    [12, 6, 2, 8],
    [6, 12, 8, 2],
  ],
};

export function icon(name: keyof typeof SHAPES | string, size = 16): SVGSVGElement {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "px-icon");
  for (const [x, y, w, h] of SHAPES[name] ?? []) {
    const r = document.createElementNS(NS, "rect");
    r.setAttribute("x", String(x));
    r.setAttribute("y", String(y));
    r.setAttribute("width", String(w));
    r.setAttribute("height", String(h));
    r.setAttribute("fill", "currentColor");
    svg.append(r);
  }
  return svg;
}
