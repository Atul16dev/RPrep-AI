import { useEffect, useRef, useState } from "react";
import { useTheme } from "../../context/theme.context.js";
import { canUseWebGL, createSoftGlowTexture, mountThreeScene } from "./threeUtils";
import "./three-widgets.scss";

/**
 * Progress-reactive 3D AI Thinking Core for LoadingScreen.
 * Responds in real time to report generation progress (0-100) without remounting WebGL.
 */
export default function ThinkingCore3D({ progress = null, hasProgress = false }) {
  const containerRef = useRef(null);
  const progressRef = useRef(progress);
  const hasProgressRef = useRef(hasProgress);
  const [fallbackMode, setFallbackMode] = useState(() => !canUseWebGL());
  const { isLight } = useTheme();

  useEffect(() => {
    progressRef.current = progress;
    hasProgressRef.current = hasProgress;
  }, [progress, hasProgress]);

  useEffect(() => {
    if (fallbackMode) return undefined;
    const container = containerRef.current;
    if (!container) return undefined;

    return mountThreeScene(
      container,
      ({ THREE, scene }) => {
        const root = new THREE.Group();
        scene.add(root);

        const glowTexture = createSoftGlowTexture(
          THREE,
          isLight ? "rgba(79,70,229,0.9)" : "rgba(255,255,255,1)",
          isLight ? "rgba(99,102,241,0.36)" : "rgba(56,189,248,0.5)"
        );

        // Inner faceted core
        const innerGeo = new THREE.IcosahedronGeometry(0.72, 1);
        const innerMat = new THREE.MeshBasicMaterial({
          color: isLight ? 0x6366f1 : 0x38bdf8,
          transparent: true,
          opacity: isLight ? 0.16 : 0.22,
        });
        const innerCore = new THREE.Mesh(innerGeo, innerMat);
        root.add(innerCore);

        // Outer neural wireframe cage
        const cageGeo = new THREE.IcosahedronGeometry(1.06, 1);
        const cageMat = new THREE.MeshBasicMaterial({
          color: isLight ? 0x4f46e5 : 0x38bdf8,
          wireframe: true,
          transparent: true,
          opacity: isLight ? 0.78 : 0.72,
        });
        const cage = new THREE.Mesh(cageGeo, cageMat);
        root.add(cage);

        // Gyroscope orbital rings
        const ringGeoA = new THREE.TorusGeometry(1.42, 0.022, 12, 64);
        const ringMatA = new THREE.MeshBasicMaterial({
          color: isLight ? 0x6366f1 : 0x60a5fa,
          transparent: true,
          opacity: isLight ? 0.65 : 0.58,
        });
        const ringA = new THREE.Mesh(ringGeoA, ringMatA);
        ringA.rotation.x = Math.PI / 3;
        root.add(ringA);

        const ringGeoB = new THREE.TorusGeometry(1.62, 0.018, 12, 64);
        const ringMatB = new THREE.MeshBasicMaterial({
          color: isLight ? 0x4f46e5 : 0xa78bfa,
          transparent: true,
          opacity: isLight ? 0.45 : 0.44,
        });
        const ringB = new THREE.Mesh(ringGeoB, ringMatB);
        ringB.rotation.y = Math.PI / 2.6;
        root.add(ringB);

        // Orbiting telemetry particles
        const count = 44;
        const particlePositions = new Float32Array(count * 3);
        for (let i = 0; i < count; i += 1) {
          const theta = (i / count) * Math.PI * 2;
          const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
          const r = 1.95;
          particlePositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
          particlePositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
          particlePositions[i * 3 + 2] = r * Math.cos(phi);
        }
        const particleGeo = new THREE.BufferGeometry();
        particleGeo.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
        const particleMat = new THREE.PointsMaterial({
          size: 0.16,
          color: isLight ? 0x16a34a : 0x34d399,
          map: glowTexture,
          transparent: true,
          opacity: isLight ? 0.72 : 0.85,
          depthWrite: false,
          blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
        });
        const particles = new THREE.Points(particleGeo, particleMat);
        root.add(particles);

        const cyan = new THREE.Color(isLight ? 0x4f46e5 : 0x38bdf8);
        const violet = new THREE.Color(isLight ? 0x6366f1 : 0xa78bfa);
        const emerald = new THREE.Color(isLight ? 0x16a34a : 0x34d399);
        const blendedColor = new THREE.Color();

        return {
          onFrame: ({ delta, elapsed }) => {
            const pct = hasProgressRef.current ? Math.min(100, Math.max(0, Number(progressRef.current) || 0)) / 100 : 0.35;
            const speedBoost = 0.75 + pct * 1.15;

            cage.rotation.y += delta * 0.55 * speedBoost;
            cage.rotation.x += delta * 0.28 * speedBoost;
            innerCore.rotation.y -= delta * 0.45 * speedBoost;

            ringA.rotation.z += delta * 0.85 * speedBoost;
            ringA.rotation.y += delta * 0.25;
            ringB.rotation.x -= delta * 0.72 * speedBoost;
            ringB.rotation.z -= delta * 0.3;

            const pulse = 1 + Math.sin(elapsed * (2.6 + pct * 2.2)) * 0.055;
            innerCore.scale.setScalar(pulse);

            // Particles tighten steadily toward core as report builds
            const orbitRadiusScale = 1.08 - pct * 0.24;
            particles.scale.setScalar(orbitRadiusScale);
            particles.rotation.y += delta * (0.4 + pct * 0.6);
            particles.rotation.x = Math.sin(elapsed * 0.45) * 0.2;

            if (pct < 0.55) {
              blendedColor.lerpColors(cyan, violet, pct / 0.55);
            } else {
              blendedColor.lerpColors(violet, emerald, (pct - 0.55) / 0.45);
            }
            cageMat.color.copy(blendedColor);
            innerMat.color.copy(blendedColor);
          },
          dispose: () => {
            glowTexture?.dispose();
          },
        };
      },
      { cameraZ: 4.9, fov: 44, onFallback: () => setFallbackMode(true) }
    );
  }, [fallbackMode, isLight]);

  if (fallbackMode) {
    return (
      <div className="loading-orbit" aria-hidden="true">
        <span className="loading-orbit-dot" />
      </div>
    );
  }

  return <div ref={containerRef} className="loading-core-3d" aria-hidden="true" />;
}
