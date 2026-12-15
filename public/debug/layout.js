// Static probe for real devices (plan 5.4 item 0). No build step, no game code.
      function webgl() {
        try {
          const c = document.createElement("canvas");
          const gl = c.getContext("webgl2");
          if (!gl) return "no webgl2";
          const ext = gl.getExtension("WEBGL_debug_renderer_info");
          return "webgl2 · " + (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
        } catch (e) { return "error " + e; }
      }
      const gl = webgl();
      function measure() {
        const p = getComputedStyle(document.getElementById("probe"));
        const vv = window.visualViewport;
        const box = document.getElementById("box").getBoundingClientRect();
        const lines = [
          "innerWidth x innerHeight      " + innerWidth + " x " + innerHeight,
          "clientWidth x clientHeight    " + document.documentElement.clientWidth + " x " + document.documentElement.clientHeight,
          "visualViewport w x h          " + (vv ? Math.round(vv.width) + " x " + Math.round(vv.height) + " (scale " + vv.scale.toFixed(2) + ", top " + Math.round(vv.offsetTop) + ")" : "none"),
          "fixed inset:0 box             " + Math.round(box.width) + " x " + Math.round(box.height),
          "100dvh                        " + Math.round(document.getElementById("dvh").getBoundingClientRect().height),
          "safe-area top/right/bot/left  " + [p.paddingTop, p.paddingRight, p.paddingBottom, p.paddingLeft].map(parseFloat).join(" / "),
          "devicePixelRatio              " + devicePixelRatio,
          "orientation portrait          " + matchMedia("(orientation: portrait)").matches,
          "display-mode standalone       " + (matchMedia("(display-mode: standalone)").matches || navigator.standalone === true),
          "pointer coarse / fine         " + matchMedia("(pointer: coarse)").matches + " / " + matchMedia("(pointer: fine)").matches,
          "structuredClone / locks       " + (typeof structuredClone) + " / " + (navigator.locks ? "yes" : "no"),
          "graphics                      " + gl,
          "userAgent                     " + navigator.userAgent,
        ];
        document.getElementById("out").textContent = lines.join("\n");
      }
      let raf = 0;
      const again = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure); };
      addEventListener("resize", again);
      if (window.visualViewport) visualViewport.addEventListener("resize", again);
      matchMedia("(orientation: portrait)").addEventListener?.("change", again);
      measure();
      document.getElementById("copy").addEventListener("click", () => {
        navigator.clipboard?.writeText(document.getElementById("out").textContent);
      });
