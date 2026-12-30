const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

export function canUseWebGL() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  if (prefersReducedMotion()) {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true }) ||
        canvas.getContext("webgl", { failIfMajorPerformanceCaveat: true }) ||
        canvas.getContext("experimental-webgl")
    );
  } catch {
    return false;
  }
}

export function disposeThreeObject(object) {
  if (!object) return;
  object.traverse((child) => {
    if (child.geometry) {
      child.geometry.dispose();
    }
    if (child.material) {
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) {
        if (!material) continue;
        for (const value of Object.values(material)) {
          if (value && typeof value === "object" && typeof value.dispose === "function") {
            value.dispose();
          }
        }
        material.dispose();
      }
    }
  });
}

export function createSoftGlowTexture(THREE, innerColor = "rgba(255,255,255,1)", midColor = "rgba(56,189,248,0.45)") {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.35, midColor);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Mounts a lazy-loaded Three.js WebGL scene into `container` with automatic
 * ResizeObserver, tab-visibility & IntersectionObserver pause, capped DPR,
 * and deterministic GPU disposal on cleanup.
 */
export function mountThreeScene(container, setupScene, options = {}) {
  if (!container || !canUseWebGL()) {
    return () => {};
  }

  let disposed = false;
  let cleanupFns = [];
  let rafId = null;
  let renderer = null;
  let scene = null;
  let isVisible = true;
  let inViewport = true;

  const {
    fov = 48,
    near = 0.1,
    far = 100,
    cameraZ = 5,
    maxPixelRatio = 2,
    onFallback,
  } = options;

  import("three")
    .then((THREE) => {
      if (disposed || !container.isConnected) return;

      const width = container.clientWidth || 300;
      const height = container.clientHeight || 300;

      scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(fov, width / Math.max(1, height), near, far);
      camera.position.z = cameraZ;

      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
      renderer.setSize(width, height, false);
      renderer.setClearColor(0x000000, 0);

      const canvas = renderer.domElement;
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      canvas.style.display = "block";
      container.replaceChildren(canvas);

      const clock = new THREE.Clock();
      const userCleanup = setupScene({ THREE, scene, camera, renderer, container, width, height });
      const onFrame = typeof userCleanup === "function" ? userCleanup : userCleanup?.onFrame;
      const customDispose = typeof userCleanup === "object" ? userCleanup?.dispose : null;

      if (typeof customDispose === "function") {
        cleanupFns.push(customDispose);
      }

      const handleResize = () => {
        if (disposed || !renderer) return;
        const nextW = container.clientWidth;
        const nextH = container.clientHeight;
        if (!nextW || !nextH) return;
        camera.aspect = nextW / nextH;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
        renderer.setSize(nextW, nextH, false);
      };

      if (typeof ResizeObserver !== "undefined") {
        const ro = new ResizeObserver(handleResize);
        ro.observe(container);
        cleanupFns.push(() => ro.disconnect());
      } else {
        window.addEventListener("resize", handleResize);
        cleanupFns.push(() => window.removeEventListener("resize", handleResize));
      }

      const handleVisibility = () => {
        isVisible = !document.hidden;
        if (isVisible && inViewport && rafId === null && !disposed) {
          clock.getDelta();
          loop();
        }
      };
      document.addEventListener("visibilitychange", handleVisibility);
      cleanupFns.push(() => document.removeEventListener("visibilitychange", handleVisibility));

      if (typeof IntersectionObserver !== "undefined") {
        const io = new IntersectionObserver(
          (entries) => {
            inViewport = entries.some((entry) => entry.isIntersecting);
            if (isVisible && inViewport && rafId === null && !disposed) {
              clock.getDelta();
              loop();
            }
          },
          { threshold: 0.02 }
        );
        io.observe(container);
        cleanupFns.push(() => io.disconnect());
      }

      function loop() {
        if (disposed || !isVisible || !inViewport) {
          rafId = null;
          return;
        }
        const delta = Math.min(clock.getDelta(), 0.08);
        const elapsed = clock.elapsedTime;
        if (typeof onFrame === "function") {
          onFrame({ delta, elapsed, scene, camera, renderer });
        }
        renderer.render(scene, camera);
        rafId = window.requestAnimationFrame(loop);
      }

      loop();
    })
    .catch(() => {
      if (!disposed && typeof onFallback === "function") {
        onFallback();
      }
    });

  return () => {
    disposed = true;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    for (const fn of cleanupFns) {
      try {
        fn();
      } catch {
        // Ignore cleanup errors.
      }
    }
    cleanupFns = [];
    if (scene) {
      disposeThreeObject(scene);
      scene = null;
    }
    if (renderer) {
      renderer.dispose();
      renderer.domElement?.remove();
      renderer = null;
    }
  };
}
