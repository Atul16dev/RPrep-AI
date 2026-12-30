import { useEffect, useRef, useState } from "react";
import { useTheme } from "../../context/theme.context.js";
import { canUseWebGL, mountThreeScene } from "./threeUtils";

/**
 * Voice-reactive 3D energy sphere displayed while recording a mock interview answer.
 * Modulates vertex displacement from live mic AnalyserNode levels when allowed,
 * with a deterministic speech-pulse fallback if direct audio capture is unavailable.
 */
export default function VoiceOrb3D({ active = false, className = "" }) {
  const containerRef = useRef(null);
  const amplitudeRef = useRef(0.15);
  const [fallbackMode, setFallbackMode] = useState(() => !canUseWebGL());
  const { isLight } = useTheme();

  useEffect(() => {
    if (!active) {
      amplitudeRef.current = 0.08;
      return undefined;
    }

    let cancelled = false;
    let stream = null;
    let audioCtx = null;
    let analyser = null;
    let dataArray = null;
    let sampleRaf = null;

    const sampleMic = () => {
      if (cancelled) return;
      if (analyser && dataArray) {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i += 1) {
          sum += dataArray[i];
        }
        const normalized = sum / (dataArray.length * 180);
        amplitudeRef.current = Math.min(1, Math.max(0.18, normalized));
      } else {
        amplitudeRef.current = 0.35 + Math.abs(Math.sin(performance.now() * 0.006)) * 0.38;
      }
      sampleRaf = window.requestAnimationFrame(sampleMic);
    };

    const startAudioProbe = async () => {
      try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (navigator.mediaDevices?.getUserMedia && AudioContextClass) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          audioCtx = new AudioContextClass();
          const source = audioCtx.createMediaStreamSource(stream);
          analyser = audioCtx.createAnalyser();
          analyser.fftSize = 64;
          dataArray = new Uint8Array(analyser.frequencyBinCount);
          source.connect(analyser);
        }
      } catch {
        // Fallback speech animation still runs cleanly if AudioContext is locked.
      } finally {
        if (!cancelled) {
          sampleMic();
        }
      }
    };

    startAudioProbe();

    return () => {
      cancelled = true;
      if (sampleRaf !== null) window.cancelAnimationFrame(sampleRaf);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
      if (audioCtx && audioCtx.state !== "closed") {
        audioCtx.close().catch(() => {});
      }
    };
  }, [active]);

  useEffect(() => {
    if (!active || fallbackMode) return undefined;
    const container = containerRef.current;
    if (!container) return undefined;

    return mountThreeScene(
      container,
      ({ THREE, scene }) => {
        const baseGeo = new THREE.IcosahedronGeometry(1.08, 3);
        const origPositions = Float32Array.from(baseGeo.attributes.position.array);

        const coreMat = new THREE.MeshBasicMaterial({
          color: isLight ? 0x6366f1 : 0x38bdf8,
          transparent: true,
          opacity: isLight ? 0.2 : 0.28,
        });
        const coreMesh = new THREE.Mesh(baseGeo, coreMat);
        scene.add(coreMesh);

        const wireGeo = baseGeo.clone();
        const wireMat = new THREE.MeshBasicMaterial({
          color: isLight ? 0x4f46e5 : 0xa78bfa,
          wireframe: true,
          transparent: true,
          opacity: isLight ? 0.72 : 0.78,
        });
        const wireMesh = new THREE.Mesh(wireGeo, wireMat);
        scene.add(wireMesh);

        const cyan = new THREE.Color(isLight ? 0x6366f1 : 0x38bdf8);
        const emerald = new THREE.Color(isLight ? 0x16a34a : 0x34d399);

        return ({ elapsed, delta }) => {
          const amp = amplitudeRef.current;
          const posAttr = baseGeo.attributes.position;
          const wireAttr = wireGeo.attributes.position;

          for (let i = 0; i < posAttr.count; i += 1) {
            const ox = origPositions[i * 3];
            const oy = origPositions[i * 3 + 1];
            const oz = origPositions[i * 3 + 2];

            const wave =
              Math.sin(ox * 3.1 + elapsed * 5.2) *
              Math.cos(oy * 2.8 - elapsed * 4.1) *
              (0.08 + amp * 0.28);
            const scale = 1 + wave;

            posAttr.setXYZ(i, ox * scale, oy * scale, oz * scale);
            wireAttr.setXYZ(i, ox * (scale + 0.04), oy * (scale + 0.04), oz * (scale + 0.04));
          }
          posAttr.needsUpdate = true;
          wireAttr.needsUpdate = true;

          coreMesh.rotation.y += delta * (0.9 + amp * 1.4);
          wireMesh.rotation.y += delta * (0.9 + amp * 1.4);
          wireMesh.rotation.x += delta * 0.45;

          coreMat.color.lerpColors(cyan, emerald, Math.min(1, amp));
        };
      },
      { cameraZ: 3.4, fov: 44, onFallback: () => setFallbackMode(true) }
    );
  }, [active, fallbackMode, isLight]);

  if (!active) return null;

  if (fallbackMode) {
    return <span className={`${className} is-fallback`} aria-hidden="true" />;
  }

  return <div ref={containerRef} className={className} aria-hidden="true" />;
}
