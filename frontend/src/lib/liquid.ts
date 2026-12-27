import { useEffect, useRef } from "react";

const NS = "http://www.w3.org/2000/svg";
let made = 0;

/** Only Chrome-based browsers can bend a backdrop with an SVG filter. The rest keep the plain blur from hero.css. */
const canBend = () => /Chrome\//.test(navigator.userAgent) && !matchMedia("(prefers-reduced-transparency: reduce)").matches;

/** Which way to push each pixel, drawn as a picture: red is sideways, blue is up and down, and the flat middle stays put. */
function lens(w: number, h: number, corner: number, edge: number) {
  const radius = Math.min(corner, w / 2, h / 2);      // a capsule asks for more than fits
  const inner = `x="${edge}" y="${edge}" width="${w - edge * 2}" height="${h - edge * 2}" rx="${Math.max(radius - edge / 2, 0)}"`;
  return "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="${NS}" width="${w}" height="${h}"><defs>
<linearGradient id="x"><stop stop-color="#000"/><stop offset="1" stop-color="#f00"/></linearGradient>
<linearGradient id="y" x2="0" y2="1"><stop stop-color="#000"/><stop offset="1" stop-color="#00f"/></linearGradient>
<filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${edge / 2}"/></filter></defs>
<rect width="100%" height="100%"/><rect width="100%" height="100%" fill="url(#x)"/><rect width="100%" height="100%" fill="url(#y)" style="mix-blend-mode:screen"/>
<rect ${inner} fill="#800080" filter="url(#b)"/></svg>`);
}

/** Bends what's behind an element at its edges, the way thick glass does. */
export function useLiquid<T extends HTMLElement>({ edge = 16, bend = 46, blur = 4 } = {}) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !canBend()) return;
    const id = `liquid-${++made}`;
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("aria-hidden", "true");
    svg.style.cssText = "position:absolute;width:0;height:0";
    document.body.append(svg);
    const draw = () => {
      const w = el.offsetWidth, h = el.offsetHeight;      // the resting size, whatever the entrance is doing
      if (!w || !h) return;
      svg.innerHTML = `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
<feImage href="${lens(w, h, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, edge)}" width="${w}" height="${h}" result="map"/>
<feDisplacementMap in="SourceGraphic" in2="map" scale="${-bend}" xChannelSelector="R" yChannelSelector="B"/></filter>`;
      // Blur first: blurring last would fade the edges out and let sharp text through at the rim.
      el.style.backdropFilter = `blur(${blur}px) saturate(1.6) url(#${id})`;
    };
    const size = new ResizeObserver(draw);
    size.observe(el);
    return () => { size.disconnect(); svg.remove(); el.style.backdropFilter = ""; };
  }, [edge, bend, blur]);
  return ref;
}
