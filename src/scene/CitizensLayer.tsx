import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  assetManager,
  createPerson,
  createProceduralNeutralPerson,
  type AnimationRole,
  type PersonInstance,
} from '../assets';
import type { CitizenActor, SceneActorStore } from './actorStore';
import { FootGroundDebugMarker } from './FootGroundDebugMarker';
import { SITE_CONFIG, getGroundHeightAt } from './siteConfig';

const SHARED_BAR_BG_GEO = new THREE.BoxGeometry(0.56, 0.06, 0.03);
const SHARED_BAR_FILL_GEO = new THREE.BoxGeometry(0.52, 0.04, 0.04);
const SHARED_SELECT_RING_GEO = new THREE.RingGeometry(0.32, 0.42, 24);
SHARED_SELECT_RING_GEO.rotateX(-Math.PI / 2);

const SHARED_BAR_BG_MAT = new THREE.MeshBasicMaterial({ color: '#0f172a' });
const SHARED_BAR_FILL_MAT = new THREE.MeshBasicMaterial({ color: '#22c55e' });
const SHARED_SELECT_RING_MAT = new THREE.MeshBasicMaterial({
  color: '#0284c7',
  side: THREE.DoubleSide,
});

const CAR_FALLBACK_COLORS = [
  '#334155',
  '#f8fafc',
  '#1e3a8a',
  '#475569',
  '#7f1d1d',
  '#0f766e',
] as const;

const DISTANT_LOD_SQ = 18 * 18;

function ProceduralMotorVehicle() {
  return (
    <group>
      <mesh position={[0, 0.44, 0]} castShadow>
        <boxGeometry args={[0.34, 0.36, 1.32]} />
        <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.3} />
      </mesh>
      <mesh position={[0, 0.78, 0.4]} rotation={[-0.35, 0, 0]}>
        <boxGeometry args={[0.56, 0.09, 0.14]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.6} />
      </mesh>
      {[-0.48, 0.48].map((wz, i) => (
        <mesh key={i} position={[0, 0.22, wz]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.22, 0.22, 0.11, 10]} />
          <meshStandardMaterial color="#0f172a" roughness={0.85} />
        </mesh>
      ))}
    </group>
  );
}

function ProceduralCarVehicle({ color }: { color: string }) {
  return (
    <group>
      <mesh position={[0, 0.46, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.72, 0.56, 3.9]} />
        <meshStandardMaterial color={color} roughness={0.4} metalness={0.25} />
      </mesh>
      {/* Kabin kaca gelap (pengemudi di dalam tidak terlihat) */}
      <mesh position={[0, 0.94, -0.15]} castShadow>
        <boxGeometry args={[1.46, 0.46, 1.95]} />
        <meshStandardMaterial color="#0f172a" roughness={0.18} metalness={0.35} />
      </mesh>
      {[
        [-0.84, 0.22, 1.22],
        [0.84, 0.22, 1.22],
        [-0.84, 0.22, -1.22],
        [0.84, 0.22, -1.22],
      ].map(([wx, wy, wz], idx) => (
        <mesh key={idx} position={[wx, wy, wz]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.22, 0.22, 0.16, 10]} />
          <meshStandardMaterial color="#0f172a" roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

interface VehicleSlotVisualProps {
  mode: 'motor' | 'car';
  seed: number;
  colorIndex: number;
  assetRevision: number;
}

function VehicleModelVisual({
  mode,
  seed,
  colorIndex,
  assetRevision,
}: VehicleSlotVisualProps) {
  const loaded = useMemo(() => {
    void assetRevision;
    return assetManager.getModel(mode === 'motor' ? 'vehicle:motor' : 'vehicle:car', seed);
  }, [mode, seed, assetRevision]);

  if (loaded) {
    return <primitive object={loaded.group} />;
  }

  if (mode === 'motor') {
    return <ProceduralMotorVehicle />;
  }
  const color = CAR_FALLBACK_COLORS[colorIndex % CAR_FALLBACK_COLORS.length] ?? '#334155';
  return <ProceduralCarVehicle color={color} />;
}

interface CitizenNodeProps {
  actor: CitizenActor;
  actorStore: SceneActorStore;
  simSpeed: number;
  isSelected: boolean;
  onSelectCitizen: (id: number) => void;
  assetRevision: number;
  allowAnimatedModel: boolean;
  showFootLines: boolean;
}

function CitizenNode({
  actor,
  actorStore,
  simSpeed,
  isSelected,
  onSelectCitizen,
  assetRevision,
  allowAnimatedModel,
  showFootLines,
}: CitizenNodeProps) {
  const groupRef = useRef<THREE.Group>(null);
  const bodyGroupRef = useRef<THREE.Group>(null);
  const personHolderRef = useRef<THREE.Group>(null);
  const drivingVehicleRef = useRef<THREE.Group>(null);
  const parkedVehicleRef = useRef<THREE.Group>(null);
  const progressGroupRef = useRef<THREE.Group>(null);
  const progressFillRef = useRef<THREE.Mesh>(null);
  const selectRingRef = useRef<THREE.Mesh>(null);

  const frameTickRef = useRef(actor.id % 3);
  const accumDeltaRef = useRef(0);
  const lastAnimRef = useRef<AnimationRole | null>(null);

  const personInstance: PersonInstance = useMemo(() => {
    void assetRevision;
    if (allowAnimatedModel) {
      const modelPerson = createPerson('citizen', actor.id);
      if (modelPerson) return modelPerson;
    }
    return createProceduralNeutralPerson('citizen', actor.id);
  }, [actor.id, assetRevision, allowAnimatedModel]);

  useEffect(() => {
    lastAnimRef.current = null;
    return () => {
      personInstance.dispose();
    };
  }, [personInstance]);

  useEffect(() => {
    personInstance.setGlideOnly(simSpeed > 30);
  }, [personInstance, simSpeed]);

  useFrame(({ camera }, delta) => {
    const group = groupRef.current;
    if (!group) return;

    const gy = getGroundHeightAt(actor.x, actor.z);
    group.position.set(actor.x, gy, actor.z);

    const isVehicleActive =
      actor.vehicleMode !== 'walk' &&
      (actor.state === 'drivingToPark' ||
        actor.state === 'parking' ||
        actor.state === 'boardingExit' ||
        actor.state === 'drivingToExit');

    const isDriverHiddenInCar = isVehicleActive && actor.vehicleMode === 'car';
    const isMotorRider = isVehicleActive && actor.vehicleMode === 'motor';

    if (bodyGroupRef.current) {
      bodyGroupRef.current.rotation.y = actor.rotY;
    }

    if (drivingVehicleRef.current) {
      drivingVehicleRef.current.visible = isVehicleActive;
    }

    if (parkedVehicleRef.current) {
      parkedVehicleRef.current.visible = !isVehicleActive && actor.parkingSlot !== null;
    }

    if (personHolderRef.current) {
      personHolderRef.current.visible = !isDriverHiddenInCar;
      if (isMotorRider) {
        // Duduk netral di sadel motor (tanpa helm/override gaya)
        personHolderRef.current.position.set(0, 0.24, -0.06);
      } else {
        personHolderRef.current.position.set(0, 0, 0);
      }
    }

    if (selectRingRef.current) {
      selectRingRef.current.visible = isSelected;
    }

    if (!isDriverHiddenInCar) {
      let desiredAnim: AnimationRole = 'idle';
      if (isMotorRider) {
        desiredAnim = 'sitIdle';
      } else if (actor.state === 'queuedSit' || actor.state === 'sittingDown') {
        desiredAnim = 'sitIdle';
      } else if (actor.isMoving) {
        desiredAnim = 'walk';
      } else if (actor.state === 'serving') {
        desiredAnim = 'talk';
      }

      if (lastAnimRef.current !== desiredAnim) {
        lastAnimRef.current = desiredAnim;
        personInstance.playState(desiredAnim);
      }

      const realDt = Math.min(delta, 0.1);
      // Klip animasi langkah dibatasi maks 3x sesuai spesifikasi
      const animDt = realDt * Math.min(3, Math.max(0.5, simSpeed));
      const distSq = camera.position.distanceToSquared(group.position);
      const isSeatedPose = desiredAnim === 'sitIdle';

      if (distSq > DISTANT_LOD_SQ) {
        accumDeltaRef.current += animDt;
        frameTickRef.current = (frameTickRef.current + 1) % 3;
        if (frameTickRef.current === 0) {
          personInstance.update(accumDeltaRef.current);
          accumDeltaRef.current = 0;
          if (!isMotorRider) {
            personInstance.groundToFloor(0, isSeatedPose, true);
          }
        }
      } else {
        if (accumDeltaRef.current > 0) {
          personInstance.update(animDt + accumDeltaRef.current);
          accumDeltaRef.current = 0;
        } else {
          personInstance.update(animDt);
        }
        if (!isMotorRider) {
          personInstance.groundToFloor(0, isSeatedPose, true);
        }
      }
    }

    const pGroup = progressGroupRef.current;
    const pFill = progressFillRef.current;
    if (pGroup && pFill) {
      // Progress bar hanya muncul setelah warga benar-benar sampai di depan loket
      if (
        actor.state === 'serving' &&
        actor.arrivedAtCounterSimTime !== null &&
        actor.serviceDurationSim > 0
      ) {
        pGroup.visible = true;
        const elapsed = Math.max(0, actorStore.visualTime - actor.serviceStartSimTime);
        const progress = Math.min(1, Math.max(0.02, elapsed / actor.serviceDurationSim));
        pFill.scale.x = progress;
        pFill.position.x = -0.26 * (1 - progress);
      } else {
        pGroup.visible = false;
      }
    }
  });

  const barY = 2.02;
  const slot = actor.parkingSlot;
  const extY = SITE_CONFIG.interior.exteriorGroundY;

  return (
    <>
      <group
        ref={groupRef}
        position={[actor.x, getGroundHeightAt(actor.x, actor.z), actor.z]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectCitizen(actor.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        <group ref={bodyGroupRef}>
          {/* Kendaraan saat sedang dikendarai masuk/keluar */}
          {actor.vehicleMode !== 'walk' && (
            <group ref={drivingVehicleRef} visible={false}>
              <VehicleModelVisual
                mode={actor.vehicleMode}
                seed={actor.id}
                colorIndex={actor.vehicleColorIndex}
                assetRevision={assetRevision}
              />
            </group>
          )}

          {/* Model manusia bentuk default (netral tanpa tint atau ikon kepala) */}
          <group ref={personHolderRef}>
            <primitive object={personInstance.root} />
            <FootGroundDebugMarker
              person={personInstance}
              visible={showFootLines}
              localFloorY={0}
            />
          </group>
        </group>

        {/* Cincin seleksi tanah saat warga diikuti kamera */}
        <mesh
          ref={selectRingRef}
          geometry={SHARED_SELECT_RING_GEO}
          material={SHARED_SELECT_RING_MAT}
          position={[0, 0.03, 0]}
          visible={isSelected}
        />

        {/* Progress bar tipis saat dilayani di loket */}
        <group ref={progressGroupRef} position={[0, barY, 0]} visible={false}>
          <mesh geometry={SHARED_BAR_BG_GEO} material={SHARED_BAR_BG_MAT} />
          <mesh
            ref={progressFillRef}
            geometry={SHARED_BAR_FILL_GEO}
            material={SHARED_BAR_FILL_MAT}
            position={[0, 0, 0.01]}
          />
        </group>
      </group>

      {/* Kendaraan terparkir rapi di slot parkir selama warga berada di dalam gedung */}
      {slot && actor.vehicleMode !== 'walk' && (
        <group
          ref={parkedVehicleRef}
          position={[slot.x, extY, slot.z]}
          rotation={[0, slot.rotY, 0]}
          visible={false}
          onClick={(e) => {
            e.stopPropagation();
            onSelectCitizen(actor.id);
          }}
        >
          <VehicleModelVisual
            mode={actor.vehicleMode}
            seed={actor.id}
            colorIndex={actor.vehicleColorIndex}
            assetRevision={assetRevision}
          />
        </group>
      )}
    </>
  );
}

interface CitizensLayerProps {
  actorStore: SceneActorStore;
  actorVersion: number;
  simSpeed: number;
  selectedCitizenId: number | null;
  onSelectCitizen: (id: number) => void;
  assetRevision: number;
  maxAnimatedCitizens: number;
  showFootLines: boolean;
}

export function CitizensLayer({
  actorStore,
  actorVersion,
  simSpeed,
  selectedCitizenId,
  onSelectCitizen,
  assetRevision,
  maxAnimatedCitizens,
  showFootLines,
}: CitizensLayerProps) {
  const actorList = useMemo(() => {
    void actorVersion;
    return Array.from(actorStore.actors.values());
  }, [actorStore, actorVersion]);

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  return (
    <group>
      {actorList.map((actor, idx) => (
        <CitizenNode
          key={actor.id}
          actor={actor}
          actorStore={actorStore}
          simSpeed={simSpeed}
          isSelected={selectedCitizenId === actor.id}
          onSelectCitizen={onSelectCitizen}
          assetRevision={assetRevision}
          allowAnimatedModel={idx < maxAnimatedCitizens}
          showFootLines={showFootLines}
        />
      ))}
    </group>
  );
}
