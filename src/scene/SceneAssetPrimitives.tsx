import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import {
  assetManager,
  createPerson,
  createProceduralNeutralPerson,
  type AnimationRole,
  type AssetRole,
  type PersonInstance,
  type PersonRole,
} from '../assets';
import { FootGroundDebugMarker } from './FootGroundDebugMarker';

const DISTANT_LOD_SQ = 18 * 18;
const _tempPos = new THREE.Vector3();

export function useAssetRevision(): number {
  const [rev, setRev] = useState(0);
  useEffect(() => {
    return assetManager.subscribe(() => {
      setRev((r) => r + 1);
    });
  }, []);
  return rev;
}

interface ModelSlotProps {
  role: AssetRole;
  seed?: number;
  assetRevision: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  fallback?: ReactNode;
}

export function ModelSlot({
  role,
  seed = 0,
  assetRevision,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  fallback = null,
}: ModelSlotProps) {
  const loaded = useMemo(() => {
    void assetRevision;
    return assetManager.getModel(role, seed);
  }, [role, seed, assetRevision]);

  if (!loaded) {
    return (
      <group position={position} rotation={rotation}>
        {fallback}
      </group>
    );
  }

  return (
    <group position={position} rotation={rotation}>
      <primitive object={loaded.group} />
    </group>
  );
}

interface PersonSlotProps {
  role: PersonRole;
  seed: number;
  desiredAnim: AnimationRole;
  assetRevision: number;
  position?: [number, number, number];
  rotationY?: number;
  showFootLines?: boolean;
}

export function PersonSlot({
  role,
  seed,
  desiredAnim,
  assetRevision,
  position = [0, 0, 0],
  rotationY = 0,
  showFootLines = false,
}: PersonSlotProps) {
  const groupRef = useRef<THREE.Group>(null);
  const frameCountRef = useRef(seed % 3);
  const accumDeltaRef = useRef(0);

  const instance: PersonInstance = useMemo(() => {
    void assetRevision;
    return createPerson(role, seed) ?? createProceduralNeutralPerson(role, seed);
  }, [role, seed, assetRevision]);

  const isSeatedPose =
    desiredAnim === 'sitIdle' || desiredAnim === 'sit' || desiredAnim === 'type';

  useEffect(() => {
    instance.playState(desiredAnim);
    // Pastikan pose awal (mis. duduk di kursi) langsung diterapkan dan menempel lantai tanpa transisi T-pose
    instance.update(0.5);
    instance.groundToFloor(0, isSeatedPose, false);
  }, [instance, desiredAnim, isSeatedPose]);

  useEffect(() => {
    return () => {
      instance.dispose();
    };
  }, [instance]);

  useFrame(({ camera }, delta) => {
    if (!groupRef.current) return;
    const dt = Math.min(delta, 0.1);
    groupRef.current.getWorldPosition(_tempPos);
    const distSq = camera.position.distanceToSquared(_tempPos);

    if (distSq > DISTANT_LOD_SQ) {
      accumDeltaRef.current += dt;
      frameCountRef.current = (frameCountRef.current + 1) % 3;
      if (frameCountRef.current === 0) {
        instance.update(accumDeltaRef.current);
        accumDeltaRef.current = 0;
        instance.groundToFloor(0, isSeatedPose, true);
      }
    } else {
      if (accumDeltaRef.current > 0) {
        instance.update(dt + accumDeltaRef.current);
        accumDeltaRef.current = 0;
      } else {
        instance.update(dt);
      }
      instance.groundToFloor(0, isSeatedPose, true);
    }
  });

  return (
    <group ref={groupRef} position={position} rotation={[0, rotationY, 0]}>
      <primitive object={instance.root} />
      <FootGroundDebugMarker person={instance} visible={showFootLines} localFloorY={0} />
    </group>
  );
}
