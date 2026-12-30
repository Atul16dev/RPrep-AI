import { useEffect, useRef } from "react";
import { useTheme } from "../../context/theme.context.js";
import { createSoftGlowTexture, mountThreeScene } from "./threeUtils";

/**
 * Subtle ambient 3D particle depth behind the AI Workspace form card,
 * synchronized gently with viewport mouse coordinates.
 */
export default function WorkspaceParticles3D({ className = "" }) {
  const containerRef = useRef(null);
  const { isLight } = useTheme();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const pointer = { x: 0, y: 0 };
    const handlePointerMove = (event) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      pointer.x = (event.clientX / w - 0.5) * 2;
      pointer.y = -(event.clientY / h - 0.5) * 2;
    };
    window.addEventListener("pointermove", handlePointerMove, { passive: true });

    const unmount = mountThreeScene(
      container,
      ({ THREE, scene, camera }) => {
        const glowTexture = createSoftGlowTexture(
          THREE,
          isLight ? "rgba(79,70,229,0.85)" : "rgba(255,255,255,0.95)",
          isLight ? "rgba(99,102,241,0.3)" : "rgba(56,189,248,0.42)"
        );
        const count = 34;
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const palette = isLight
          ? [new THREE.Color(0x6366f1), new THREE.Color(0x4f46e5), new THREE.Color(0x16a34a)]
          : [new THREE.Color(0x38bdf8), new THREE.Color(0xa78bfa), new THREE.Color(0x34d399)];

        for (let i = 0; i < count; i += 1) {
          positions[i * 3] = (((Math.sin(i * 19.13) * 14123.3) % 1 + 1) % 1) * 10 - 5;
          positions[i * 3 + 1] = (((Math.sin(i * 47.71) * 9143.7) % 1 + 1) % 1) * 6 - 3;
          positions[i * 3 + 2] = (((Math.cos(i * 31.37) * 6311.1) % 1 + 1) % 1) * 3 - 1.5;

          const col = palette[i % palette.length];
          colors[i * 3] = col.r;
          colors[i * 3 + 1] = col.g;
          colors[i * 3 + 2] = col.b;
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

        const mat = new THREE.PointsMaterial({
          size: isLight ? 0.18 : 0.22,
          map: glowTexture,
          vertexColors: true,
          transparent: true,
          opacity: isLight ? 0.36 : 0.52,
          depthWrite: false,
          blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
        });

        const points = new THREE.Points(geo, mat);
        scene.add(points);

        return {
          onFrame: ({ elapsed }) => {
            points.rotation.y = elapsed * 0.03 - pointer.x * 0.11;
            points.rotation.x = Math.sin(elapsed * 0.14) * 0.05 - pointer.y * 0.08;
            camera.position.x += (-pointer.x * 0.35 - camera.position.x) * 0.04;
            camera.position.y += (-pointer.y * 0.25 - camera.position.y) * 0.04;
            camera.lookAt(0, 0, 0);
          },
          dispose: () => {
            glowTexture?.dispose();
          },
        };
      },
      { cameraZ: 5.8, fov: 46 }
    );

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      unmount();
    };
  }, [isLight]);

  return <div ref={containerRef} className={className} aria-hidden="true" />;
}
