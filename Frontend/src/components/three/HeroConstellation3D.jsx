import { useEffect, useRef } from "react";
import { useTheme } from "../../context/theme.context.js";
import { createSoftGlowTexture, mountThreeScene } from "./threeUtils";

/**
 * Ambient 3D neural constellation for the landing Hero: maps candidate skill
 * nodes (left) to target role requirement nodes (right) with cursor parallax.
 */
export default function HeroConstellation3D({ className = "" }) {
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
        const group = new THREE.Group();
        scene.add(group);

        const glowTexture = createSoftGlowTexture(
          THREE,
          isLight ? "rgba(79,70,229,0.92)" : "rgba(255,255,255,1)",
          isLight ? "rgba(99,102,241,0.34)" : "rgba(56,189,248,0.45)"
        );

        const leftNodes = [];
        const rightNodes = [];
        for (let i = 0; i < 16; i += 1) {
          const angle = (i / 16) * Math.PI * 2;
          const radius = 0.75 + (i % 4) * 0.48;
          leftNodes.push(
            new THREE.Vector3(
              -3.0 + Math.cos(angle) * radius * 0.95,
              Math.sin(angle * 1.3) * radius * 0.85 + ((i % 3) - 1) * 0.35,
              ((i % 5) - 2) * 0.45
            )
          );
          rightNodes.push(
            new THREE.Vector3(
              3.0 + Math.cos(angle + 0.6) * radius * 0.95,
              Math.sin(angle * 1.1 + 0.8) * radius * 0.85 + (((i + 1) % 3) - 1) * 0.35,
              (((i + 2) % 5) - 2) * 0.45
            )
          );
        }

        const allNodes = [...leftNodes, ...rightNodes];
        const pointPositions = new Float32Array(allNodes.length * 3);
        const pointColors = new Float32Array(allNodes.length * 3);
        const cyan = new THREE.Color(isLight ? 0x4f46e5 : 0x38bdf8);
        const emerald = new THREE.Color(isLight ? 0x16a34a : 0x34d399);
        const violet = new THREE.Color(isLight ? 0x6366f1 : 0xa78bfa);

        allNodes.forEach((node, idx) => {
          pointPositions[idx * 3] = node.x;
          pointPositions[idx * 3 + 1] = node.y;
          pointPositions[idx * 3 + 2] = node.z;
          const col = idx < leftNodes.length ? (idx % 3 === 0 ? emerald : cyan) : violet;
          pointColors[idx * 3] = col.r;
          pointColors[idx * 3 + 1] = col.g;
          pointColors[idx * 3 + 2] = col.b;
        });

        const blendingMode = isLight ? THREE.NormalBlending : THREE.AdditiveBlending;

        const nodeGeo = new THREE.BufferGeometry();
        nodeGeo.setAttribute("position", new THREE.BufferAttribute(pointPositions, 3));
        nodeGeo.setAttribute("color", new THREE.BufferAttribute(pointColors, 3));

        const nodeMat = new THREE.PointsMaterial({
          size: isLight ? 0.2 : 0.24,
          map: glowTexture,
          vertexColors: true,
          transparent: true,
          opacity: isLight ? 0.55 : 0.78,
          depthWrite: false,
          blending: blendingMode,
        });
        group.add(new THREE.Points(nodeGeo, nodeMat));

        const lineVerts = [];
        const lineCols = [];
        const pushSegment = (a, b, colA, colB) => {
          lineVerts.push(a.x, a.y, a.z, b.x, b.y, b.z);
          lineCols.push(colA.r, colA.g, colA.b, colB.r, colB.g, colB.b);
        };

        for (let i = 0; i < leftNodes.length; i += 1) {
          pushSegment(leftNodes[i], leftNodes[(i + 1) % leftNodes.length], cyan, cyan);
          pushSegment(rightNodes[i], rightNodes[(i + 1) % rightNodes.length], violet, violet);
          if (i % 2 === 0) {
            const target = rightNodes[(i * 3) % rightNodes.length];
            pushSegment(leftNodes[i], target, emerald, violet);
          }
        }

        const lineGeo = new THREE.BufferGeometry();
        lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(lineVerts, 3));
        lineGeo.setAttribute("color", new THREE.Float32BufferAttribute(lineCols, 3));
        const lineMat = new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: isLight ? 0.16 : 0.22,
          blending: blendingMode,
        });
        group.add(new THREE.LineSegments(lineGeo, lineMat));

        // Subtle drifting background specks
        const dustCount = 38;
        const dustPositions = new Float32Array(dustCount * 3);
        for (let i = 0; i < dustCount; i += 1) {
          dustPositions[i * 3] = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 11 - 5.5;
          dustPositions[i * 3 + 1] = (Math.sin(i * 78.233) * 19341.123 % 1) * 6.5 - 3.25;
          dustPositions[i * 3 + 2] = (Math.cos(i * 37.719) * 12451.91 % 1) * 3 - 2.2;
        }
        const dustGeo = new THREE.BufferGeometry();
        dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
        const dustMat = new THREE.PointsMaterial({
          size: 0.14,
          color: isLight ? 0x94a3b8 : 0x60a5fa,
          map: glowTexture,
          transparent: true,
          opacity: isLight ? 0.3 : 0.45,
          depthWrite: false,
          blending: blendingMode,
        });
        const dust = new THREE.Points(dustGeo, dustMat);
        scene.add(dust);

        return {
          onFrame: ({ elapsed }) => {
            group.rotation.y = Math.sin(elapsed * 0.22) * 0.12 + pointer.x * 0.09;
            group.rotation.x = Math.cos(elapsed * 0.18) * 0.06 + pointer.y * 0.06;
            dust.rotation.y = elapsed * 0.025;
            camera.position.x += (pointer.x * 0.45 - camera.position.x) * 0.04;
            camera.position.y += (pointer.y * 0.28 - camera.position.y) * 0.04;
            camera.lookAt(0, 0, 0);
          },
          dispose: () => {
            glowTexture?.dispose();
          },
        };
      },
      { cameraZ: 6.4, fov: 46 }
    );

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      unmount();
    };
  }, [isLight]);

  return <div ref={containerRef} className={className} aria-hidden="true" />;
}
