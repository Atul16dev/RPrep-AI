import { useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "../../context/theme.context.js";
import { canUseWebGL, mountThreeScene } from "./threeUtils";
import "./three-widgets.scss";

const SEVERITY_CONFIG = {
  high: { color: 0xf87171, lightColor: 0xdc2626, ringRadius: 2.35, speed: 0.34, band: "low", label: "High priority" },
  medium: { color: 0xfbbf24, lightColor: 0xd97706, ringRadius: 1.72, speed: 0.46, band: "mid", label: "Medium priority" },
  low: { color: 0x34d399, lightColor: 0x16a34a, ringRadius: 1.18, speed: 0.58, band: "good", label: "Low priority" },
};

/**
 * Interactive 3D orbital view of recurring skill gaps around a central Target Role core.
 * Projects live 3D coordinates onto accessible HTML badges for crisp typography and DOM testing.
 */
export default function SkillGapOrbit3D({ gaps = [], className = "" }) {
  const containerRef = useRef(null);
  const labelRefs = useRef([]);
  const [selectedSkill, setSelectedSkill] = useState(null);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [webglSupported, setWebglSupported] = useState(() => canUseWebGL());
  const { isLight } = useTheme();

  const nodes = useMemo(() => {
    const list = Array.isArray(gaps) ? gaps.slice(0, 8) : [];
    return list.map((gap, index) => {
      const cfg = SEVERITY_CONFIG[gap.highestSeverity] || SEVERITY_CONFIG.medium;
      const baseAngle = (index / Math.max(1, list.length)) * Math.PI * 2;
      return {
        ...gap,
        cfg,
        baseAngle,
        tiltY: ((index % 3) - 1) * 0.48,
      };
    });
  }, [gaps]);

  const activeNode = useMemo(() => {
    if (!nodes.length) return null;
    return nodes.find((n) => n.skill === selectedSkill) || nodes[0];
  }, [nodes, selectedSkill]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    if (!webglSupported || !nodes.length) return undefined;
    const container = containerRef.current;
    if (!container) return undefined;
    const labelNodes = labelRefs.current;

    let orbitAngle = 0;

    return mountThreeScene(
      container,
      ({ THREE, scene, camera }) => {
        const root = new THREE.Group();
        scene.add(root);

        // Central Target Role core
        const centerGeo = new THREE.IcosahedronGeometry(0.56, 1);
        const centerMat = new THREE.MeshBasicMaterial({
          color: isLight ? 0x6366f1 : 0x38bdf8,
          wireframe: true,
          transparent: true,
          opacity: isLight ? 0.65 : 0.78,
        });
        const centerCore = new THREE.Mesh(centerGeo, centerMat);
        root.add(centerCore);

        const coreGlowGeo = new THREE.SphereGeometry(0.38, 16, 16);
        const coreGlowMat = new THREE.MeshBasicMaterial({
          color: isLight ? 0x4f46e5 : 0x38bdf8,
          transparent: true,
          opacity: isLight ? 0.14 : 0.24,
        });
        root.add(new THREE.Mesh(coreGlowGeo, coreGlowMat));

        // Concentric severity orbit rings
        [1.18, 1.72, 2.35].forEach((r, idx) => {
          const ringGeo = new THREE.TorusGeometry(r, 0.012, 8, 72);
          const ringMat = new THREE.MeshBasicMaterial({
            color: isLight
              ? idx === 2
                ? 0xdc2626
                : idx === 1
                  ? 0xd97706
                  : 0x16a34a
              : idx === 2
                ? 0xf87171
                : idx === 1
                  ? 0xfbbf24
                  : 0x34d399,
            transparent: true,
            opacity: isLight ? 0.34 : 0.24,
          });
          const ring = new THREE.Mesh(ringGeo, ringMat);
          ring.rotation.x = Math.PI / 2.2;
          root.add(ring);
        });

        // Skill nodes
        const meshes = nodes.map((node) => {
          const size = Math.min(0.24, 0.13 + (node.count || 1) * 0.025);
          const geo = new THREE.SphereGeometry(size, 18, 18);
          const mat = new THREE.MeshBasicMaterial({
            color: isLight ? node.cfg.lightColor : node.cfg.color,
            transparent: true,
            opacity: 0.92,
          });
          const mesh = new THREE.Mesh(geo, mat);
          root.add(mesh);
          return { mesh, node };
        });

        const tempVec = new THREE.Vector3();

        return ({ delta }) => {
          if (!pausedRef.current) {
            orbitAngle += delta * 0.42;
          }
          centerCore.rotation.y += delta * 0.4;
          centerCore.rotation.x += delta * 0.18;

          const width = container.clientWidth || 300;
          const height = container.clientHeight || 220;

          meshes.forEach(({ mesh, node }, idx) => {
            const angle = node.baseAngle + orbitAngle * node.cfg.speed * 1.4;
            const r = node.cfg.ringRadius;
            const x = Math.cos(angle) * r;
            const z = Math.sin(angle) * r;
            const y = Math.sin(angle * 0.8 + node.tiltY) * 0.52;

            mesh.position.set(x, y, z);

            const labelEl = labelNodes[idx];
            if (labelEl) {
              tempVec.copy(mesh.position);
              tempVec.project(camera);
              const px = (tempVec.x * 0.5 + 0.5) * width;
              const py = (-tempVec.y * 0.5 + 0.5) * height;
              const clampedX = Math.max(42, Math.min(width - 42, px));
              const clampedY = Math.max(18, Math.min(height - 18, py));
              labelEl.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0) translate(-50%, -135%)`;
              labelEl.style.opacity = tempVec.z < 1 ? (tempVec.z > 0.72 ? "0.62" : "1") : "0";
            }
          });
        };
      },
      { cameraZ: 5.7, fov: 44, onFallback: () => setWebglSupported(false) }
    );
  }, [nodes, webglSupported, isLight]);

  if (!nodes.length) return null;

  return (
    <div
      className={className}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="orbit-stage-wrap">
        {webglSupported && <div ref={containerRef} className="orbit-canvas-host" aria-hidden="true" />}

        <div className={webglSupported ? "orbit-overlay-labels" : "orbit-static-chips"}>
          {webglSupported && <span className="orbit-core-badge">Target Role</span>}
          {nodes.map((gap, index) => (
            <button
              key={gap.skill}
              type="button"
              ref={(el) => {
                labelRefs.current[index] = el;
              }}
              onClick={() => setSelectedSkill(gap.skill)}
              onFocus={() => setSelectedSkill(gap.skill)}
              className={`orbit-skill-pill band-${gap.cfg.band} ${
                activeNode?.skill === gap.skill ? "is-selected" : ""
              }`}
            >
              <span>{gap.skill}</span>
              <strong>{gap.count}x</strong>
            </button>
          ))}
        </div>
      </div>

      {activeNode && (
        <div className="orbit-inspector" aria-live="polite">
          <span className={`orbit-severity-dot band-${activeNode.cfg.band}`} aria-hidden="true" />
          <strong>{activeNode.skill}</strong>
          <span>
            {activeNode.cfg.label} · Appeared in {activeNode.count} report
            {activeNode.count === 1 ? "" : "s"}
          </span>
        </div>
      )}
    </div>
  );
}
