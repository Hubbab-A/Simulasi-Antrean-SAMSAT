import { OrbitControls, PointerLockControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { SceneActorStore } from './actorStore';
import { CAMERA_PRESETS, type CameraPresetId } from './layout';
import { getGroundHeightAt, WALK_COLLIDERS, type AABBCollider } from './siteConfig';

const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

const PLAYER_RADIUS = 0.35;
const EYE_HEIGHT = 1.65;
const WALK_SPEED = 4.2;
const SPRINT_SPEED = 7.4;

export interface TouchWalkInput {
  /** Joystick kiri: -1..1 kanan/kiri */
  moveX: number;
  /** Joystick kiri: -1..1 mundur/maju (positif = maju) */
  moveY: number;
  /** Akumulator geser kanan untuk menoleh horizontal (radian) */
  lookDeltaX: number;
  /** Akumulator geser kanan untuk menoleh vertikal (radian) */
  lookDeltaY: number;
}

function collidesWithAny(x: number, z: number, colliders: readonly AABBCollider[]): boolean {
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (
      x + PLAYER_RADIUS > c.minX &&
      x - PLAYER_RADIUS < c.maxX &&
      z + PLAYER_RADIUS > c.minZ &&
      z - PLAYER_RADIUS < c.maxZ
    ) {
      return true;
    }
  }
  return false;
}

interface CameraRigProps {
  presetId: CameraPresetId;
  presetTrigger: number;
  isSoftwareGl: boolean;
  touchInputRef: MutableRefObject<TouchWalkInput>;
  actorStore: SceneActorStore;
  selectedCitizenId: number | null;
  onClearSelectedCitizen: () => void;
  onAutoEnterWalk: () => void;
  onPointerLockChange: (locked: boolean) => void;
}

export function CameraRig({
  presetId,
  presetTrigger,
  isSoftwareGl,
  touchInputRef,
  actorStore,
  selectedCitizenId,
  onClearSelectedCitizen,
  onAutoEnterWalk,
  onPointerLockChange,
}: CameraRigProps) {
  const orbitRef = useRef<OrbitControlsImpl | null>(null);
  const { camera } = useThree();

  const animatingRef = useRef(false);
  const flyElapsedRef = useRef(0);
  const preserveWalkStartRef = useRef(false);
  const prevPresetRef = useRef<CameraPresetId>(presetId);

  const keysRef = useRef<Record<string, boolean>>({});

  // Kurva masuk gedung (~3 detik): luar halaman -> tangga -> pintu masuk tonjolan (-4.8, 12.88) -> tengah aula (0, 2.2)
  const enterCurve = useRef(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.8, EYE_HEIGHT + getGroundHeightAt(-4.8, 20.8), 20.8),
      new THREE.Vector3(-4.8, EYE_HEIGHT + getGroundHeightAt(-4.8, 15.6), 15.6),
      new THREE.Vector3(-4.8, EYE_HEIGHT, 12.88),
      new THREE.Vector3(-4.8, EYE_HEIGHT, 10.5),
      new THREE.Vector3(-3.8, EYE_HEIGHT, 6.2),
      new THREE.Vector3(0.0, EYE_HEIGHT, 2.2),
    ]),
  );

  // Pantau keyboard WASD / Shift saat mode Jelajah aktif
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Keluar dari pointer lock bila berpindah dari mode Jelajah ke preset kamera lain
  useEffect(() => {
    const prev = prevPresetRef.current;
    prevPresetRef.current = presetId;

    if (presetId === 'masuk-gedung') {
      flyElapsedRef.current = 0;
      animatingRef.current = false;
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
      return;
    }

    if (presetId === 'jelajah') {
      animatingRef.current = false;
      if (preserveWalkStartRef.current) {
        preserveWalkStartRef.current = false;
      } else if (prev !== 'jelajah') {
        camera.position.set(0, EYE_HEIGHT, 6.0);
        camera.lookAt(0, EYE_HEIGHT, -2.5);
      }
      return;
    }

    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    animatingRef.current = true;
  }, [presetId, presetTrigger, camera]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);

    // 1. Mode Terbang Masuk ke Gedung (~3.0 detik lalu otomatis masuk mode Jelajah)
    if (presetId === 'masuk-gedung') {
      const duration = 3.0;
      flyElapsedRef.current = Math.min(duration, flyElapsedRef.current + dt);
      const t = flyElapsedRef.current / duration;
      const smoothT = t * t * (3 - 2 * t);

      enterCurve.current.getPoint(smoothT, _targetPos);
      camera.position.copy(_targetPos);

      const lookT = Math.min(1, smoothT + 0.14);
      if (lookT < 0.99) {
        enterCurve.current.getPoint(lookT, _targetLook);
      } else {
        _targetLook.set(0, EYE_HEIGHT, -4.5);
      }
      camera.lookAt(_targetLook);

      if (flyElapsedRef.current >= duration) {
        preserveWalkStartRef.current = true;
        onAutoEnterWalk();
      }
      return;
    }

    // 2. Mode Jelajah Orang Pertama (WASD + Shift + Virtual Joystick + AABB Wall Collision)
    if (presetId === 'jelajah') {
      const touch = touchInputRef.current;
      if (touch.lookDeltaX !== 0 || touch.lookDeltaY !== 0) {
        _euler.setFromQuaternion(camera.quaternion, 'YXZ');
        _euler.y -= touch.lookDeltaX;
        _euler.x = THREE.MathUtils.clamp(
          _euler.x - touch.lookDeltaY,
          -Math.PI / 2 + 0.08,
          Math.PI / 2 - 0.08,
        );
        camera.quaternion.setFromEuler(_euler);
        touch.lookDeltaX = 0;
        touch.lookDeltaY = 0;
      }

      const keys = keysRef.current;
      const keyForward = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
      const keyStrafe = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);

      const inputForward = THREE.MathUtils.clamp(keyForward + touch.moveY, -1, 1);
      const inputStrafe = THREE.MathUtils.clamp(keyStrafe + touch.moveX, -1, 1);

      if (Math.abs(inputForward) > 0.02 || Math.abs(inputStrafe) > 0.02) {
        camera.getWorldDirection(_forward);
        _forward.y = 0;
        if (_forward.lengthSq() > 1e-6) _forward.normalize();

        _right.crossVectors(_forward, camera.up).normalize();

        _move
          .set(0, 0, 0)
          .addScaledVector(_forward, inputForward)
          .addScaledVector(_right, inputStrafe);

        if (_move.lengthSq() > 1) _move.normalize();

        const isSprint = Boolean(keys['ShiftLeft'] || keys['ShiftRight']);
        const speed = isSprint ? SPRINT_SPEED : WALK_SPEED;
        const stepX = _move.x * speed * dt;
        const stepZ = _move.z * speed * dt;

        // Resolusi kolisi AABB terpisah per sumbu X dan Z agar tetap meluncur mulus di dinding
        const curX = camera.position.x;
        const curZ = camera.position.z;

        let nextX = curX + stepX;
        if (collidesWithAny(nextX, curZ, WALK_COLLIDERS)) {
          nextX = curX;
        }
        let nextZ = curZ + stepZ;
        if (collidesWithAny(nextX, nextZ, WALK_COLLIDERS)) {
          nextZ = curZ;
        }

        camera.position.x = nextX;
        camera.position.z = nextZ;
      }

      const targetY = getGroundHeightAt(camera.position.x, camera.position.z) + EYE_HEIGHT;
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetY, 14, dt);
      return;
    }

    // 3. Mode Orbit Preset atau Ikuti Warga
    const controls = orbitRef.current;
    if (!controls) return;

    if (selectedCitizenId !== null) {
      const actor = actorStore.actors.get(selectedCitizenId);
      if (!actor) {
        onClearSelectedCitizen();
        return;
      }

      const isDrivingCar =
        actor.vehicleMode === 'car' &&
        (actor.state === 'drivingToPark' ||
          actor.state === 'parking' ||
          actor.state === 'boardingExit' ||
          actor.state === 'drivingToExit');
      const followDist = isDrivingCar ? 5.2 : 3.2;
      const followHeight = isDrivingCar ? 2.6 : 1.95;
      const gy = getGroundHeightAt(actor.x, actor.z);

      _targetPos.set(
        actor.x - Math.sin(actor.rotY) * followDist,
        Math.max(0.45, gy + followHeight),
        actor.z - Math.cos(actor.rotY) * followDist,
      );
      _targetLook.set(actor.x, gy + 1.15, actor.z);

      const lambda = 6.5;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, lambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, lambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, lambda, dt);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, lambda, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, lambda, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, lambda, dt);
      controls.update();
      return;
    }

    if (animatingRef.current) {
      const preset = CAMERA_PRESETS.find((p) => p.id === presetId) ?? CAMERA_PRESETS[0];
      _targetPos.set(preset.position[0], preset.position[1], preset.position[2]);
      _targetLook.set(preset.target[0], preset.target[1], preset.target[2]);

      const lambda = 7;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, lambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, lambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, lambda, dt);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, lambda, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, lambda, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, lambda, dt);

      controls.update();

      if (
        camera.position.distanceToSquared(_targetPos) < 0.008 &&
        controls.target.distanceToSquared(_targetLook) < 0.008
      ) {
        camera.position.copy(_targetPos);
        controls.target.copy(_targetLook);
        controls.update();
        animatingRef.current = false;
      }
    }

    // Pastikan kamera orbit tidak pernah menembus permukaan tanah
    if (camera.position.y < 0.35) {
      camera.position.y = 0.35;
    }
  });

  if (presetId === 'jelajah') {
    return (
      <PointerLockControls
        onLock={() => onPointerLockChange(true)}
        onUnlock={() => onPointerLockChange(false)}
      />
    );
  }

  if (presetId === 'masuk-gedung') {
    return null;
  }

  const isExteriorOrAerial =
    presetId === 'eksterior' || presetId === 'udara' || presetId === 'parkiran';

  return (
    <OrbitControls
      ref={orbitRef}
      makeDefault
      enableDamping={!isSoftwareGl}
      dampingFactor={0.08}
      minDistance={isExteriorOrAerial ? 10 : 2.5}
      maxDistance={isExteriorOrAerial ? 135 : 55}
      maxPolarAngle={Math.PI / 2 - 0.04}
      onStart={() => {
        animatingRef.current = false;
      }}
    />
  );
}
