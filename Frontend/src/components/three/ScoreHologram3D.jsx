import { useEffect, useRef } from "react";
import { useTheme } from "../../context/theme.context.js";
import { mountThreeScene } from "./threeUtils";

const DARK_BAND_COLORS = {
  good: { primary: 0x34d399, secondary: 0x38bdf8 },
  mid: { primary: 0xfbbf24, secondary: 0x38bdf8 },
  low: { primary: 0xf87171, secondary: 0xa78bfa },
};

const LIGHT_BAND_COLORS = {
  good: { primary: 0x16a34a, secondary: 0x6366f1 },
  mid: { primary: 0xd97706, secondary: 0x6366f1 },
  low: { primary: 0xdc2626, secondary: 0x4f46e5 },
};

/**
 * Interactive 3D holographic gyroscope rings framed around ScoreDial.
 */
export default function ScoreHologram3D({ band = "good", score = 0, className = "" }) {
  const containerRef = useRef(null);
  const { isLight } = useTheme();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const pointer = { x: 0, y: 0 };
    const parent = container.parentElement;
    const handlePointerMove = (event) => {
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.x = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      pointer.y = -((event.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    const handlePointerLeave = () => {
      pointer.x = 0;
      pointer.y = 0;
    };

    parent?.addEventListener("pointermove", handlePointerMove, { passive: true });
    parent?.addEventListener("pointerleave", handlePointerLeave, { passive: true });

    const paletteSet = isLight ? LIGHT_BAND_COLORS : DARK_BAND_COLORS;
    const palette = paletteSet[band] || paletteSet.good;

    const unmount = mountThreeScene(
      container,
      ({ THREE, scene }) => {
        const group = new THREE.Group();
        scene.add(group);

        const outerGeo = new THREE.TorusGeometry(1.78, 0.022, 12, 72);
        const outerMat = new THREE.MeshBasicMaterial({
          color: palette.secondary,
          transparent: true,
          opacity: isLight ? 0.35 : 0.42,
        });
        const outerRing = new THREE.Mesh(outerGeo, outerMat);
        group.add(outerRing);

        const innerGeo = new THREE.TorusGeometry(1.52, 0.018, 10, 64);
        const innerMat = new THREE.MeshBasicMaterial({
          color: palette.primary,
          transparent: true,
          opacity: isLight ? 0.44 : 0.52,
        });
        const innerRing = new THREE.Mesh(innerGeo, innerMat);
        innerRing.rotation.x = Math.PI / 3;
        group.add(innerRing);

        const beadCount = 18;
        const beadPositions = new Float32Array(beadCount * 3);
        for (let i = 0; i < beadCount; i += 1) {
          const theta = (i / beadCount) * Math.PI * 2;
          beadPositions[i * 3] = Math.cos(theta) * 1.92;
          beadPositions[i * 3 + 1] = Math.sin(theta) * 1.92;
          beadPositions[i * 3 + 2] = Math.sin(theta * 3) * 0.18;
        }
        const beadGeo = new THREE.BufferGeometry();
        beadGeo.setAttribute("position", new THREE.BufferAttribute(beadPositions, 3));
        const beadMat = new THREE.PointsMaterial({
          size: 0.08,
          color: palette.primary,
          transparent: true,
          opacity: isLight ? 0.65 : 0.72,
        });
        const beads = new THREE.Points(beadGeo, beadMat);
        group.add(beads);

        const ratio = Math.min(100, Math.max(0, Number(score) || 0)) / 100;

        return ({ delta, elapsed }) => {
          outerRing.rotation.x = Math.sin(elapsed * 0.65) * 0.35 + pointer.y * 0.25;
          outerRing.rotation.y += delta * (0.42 + ratio * 0.35);

          innerRing.rotation.y -= delta * 0.65;
          innerRing.rotation.z += delta * 0.35;

          beads.rotation.z -= delta * 0.28;
          group.rotation.y += (pointer.x * 0.28 - group.rotation.y) * 0.08;
          group.rotation.x += (pointer.y * 0.24 - group.rotation.x) * 0.08;
        };
      },
      { cameraZ: 5.2, fov: 42 }
    );

    return () => {
      parent?.removeEventListener("pointermove", handlePointerMove);
      parent?.removeEventListener("pointerleave", handlePointerLeave);
      unmount();
    };
  }, [band, score, isLight]);

  return <div ref={containerRef} className={className} aria-hidden="true" />;
}
