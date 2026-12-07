import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { PersonInstance } from '../assets';

const SOLE_LINE_GEO = new THREE.BoxGeometry(0.72, 0.014, 0.028);
const SOLE_CROSS_GEO = new THREE.BoxGeometry(0.028, 0.014, 0.42);
const SOLE_LINE_MAT = new THREE.MeshBasicMaterial({
  color: '#22c55e',
  transparent: true,
  opacity: 0.95,
  depthTest: false,
});

const _parentPos = new THREE.Vector3();

function drawCorrectionLabel(
  canvas: HTMLCanvasElement,
  correctionCm: number,
  soleOffsetRelFloorCm: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Latar gelap kontras agar angka cm terbaca jelas di atas bangunan & langit
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.strokeStyle = Math.abs(correctionCm) > 5 ? '#f59e0b' : '#22c55e';
  ctx.lineWidth = 4;

  const r = 12;
  const w = canvas.width - 8;
  const h = canvas.height - 8;
  ctx.beginPath();
  ctx.moveTo(4 + r, 4);
  ctx.lineTo(4 + w - r, 4);
  ctx.quadraticCurveTo(4 + w, 4, 4 + w, 4 + r);
  ctx.lineTo(4 + w, 4 + h - r);
  ctx.quadraticCurveTo(4 + w, 4 + h, 4 + w - r, 4 + h);
  ctx.lineTo(4 + r, 4 + h);
  ctx.quadraticCurveTo(4, 4 + h, 4, 4 + h - r);
  ctx.lineTo(4, 4 + r);
  ctx.quadraticCurveTo(4, 4, 4 + r, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const sign = correctionCm >= 0 ? '+' : '';
  const soleSign = soleOffsetRelFloorCm >= 0 ? '+' : '';
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 26px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`ΔY ${sign}${correctionCm.toFixed(1)} cm`, canvas.width / 2, 26);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`telapak ${soleSign}${soleOffsetRelFloorCm.toFixed(1)} cm`, canvas.width / 2, 52);
}

interface FootGroundDebugMarkerProps {
  person: PersonInstance;
  visible: boolean;
  localFloorY?: number;
}

export function FootGroundDebugMarker({
  person,
  visible,
  localFloorY = 0,
}: FootGroundDebugMarkerProps) {
  if (!visible) return null;
  return <FootGroundDebugMarkerInner person={person} localFloorY={localFloorY} />;
}

function FootGroundDebugMarkerInner({
  person,
  localFloorY,
}: {
  person: PersonInstance;
  localFloorY: number;
}) {
  const holderRef = useRef<THREE.Group>(null);
  const lineGroupRef = useRef<THREE.Group>(null);
  const spriteRef = useRef<THREE.Sprite>(null);
  const lastSigRef = useRef('');

  const { canvas, texture, spriteMat } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 264;
    c.height = 74;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
    });
    return { canvas: c, texture: tex, spriteMat: mat };
  }, []);

  useEffect(() => {
    return () => {
      texture.dispose();
      spriteMat.dispose();
    };
  }, [texture, spriteMat]);

  useFrame(() => {
    const holder = holderRef.current;
    if (!holder) return;

    const parentY = holder.parent ? holder.parent.getWorldPosition(_parentPos).y : 0;
    const soleWorldY = person.getLowestSoleWorldY();
    const headWorldY = person.getHeadWorldY();
    const corrCm = person.getLastCorrectionCm();
    const soleRelFloorCm = (soleWorldY - (parentY + localFloorY)) * 100;

    if (lineGroupRef.current) {
      lineGroupRef.current.position.y = soleWorldY - parentY;
    }
    if (spriteRef.current) {
      spriteRef.current.position.y = headWorldY - parentY + 0.25;
    }

    const sig = `${corrCm.toFixed(1)}|${soleRelFloorCm.toFixed(1)}`;
    if (sig !== lastSigRef.current) {
      lastSigRef.current = sig;
      drawCorrectionLabel(canvas, corrCm, soleRelFloorCm);
      texture.needsUpdate = true;
    }
  });

  return (
    <group ref={holderRef}>
      <group ref={lineGroupRef} renderOrder={20}>
        <mesh geometry={SOLE_LINE_GEO} material={SOLE_LINE_MAT} renderOrder={20} />
        <mesh geometry={SOLE_CROSS_GEO} material={SOLE_LINE_MAT} renderOrder={20} />
      </group>
      <sprite
        ref={spriteRef}
        material={spriteMat}
        scale={[0.92, 0.26, 1]}
        position={[0, 1.98, 0]}
        renderOrder={21}
      />
    </group>
  );
}
