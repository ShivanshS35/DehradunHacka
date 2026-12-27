const KEY = "hackcheck:no-3d";

/** Whether this device should get the 3D start page. Decided before anything loads, so the rest never download it. */
export function can3d(): boolean {
  try { if (sessionStorage.getItem(KEY)) return false; } catch { /* storage is blocked: carry on */ }
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
  if (n.connection?.saveData || /2g|3g/.test(n.connection?.effectiveType ?? "")) return false;
  if ((n.deviceMemory ?? 8) < 4 || (n.hardwareConcurrency ?? 8) < 4) return false;
  try {
    // The browser refuses this when it would have to draw without a real graphics chip.
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const chip = info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl && !/swiftshader|llvmpipe|software|basic render/i.test(chip);
  } catch { return false; }
}

/** It turned out too slow after all: remember for this visit. */
export function no3d() { try { sessionStorage.setItem(KEY, "1"); } catch { /* it will find out again next time */ } }
