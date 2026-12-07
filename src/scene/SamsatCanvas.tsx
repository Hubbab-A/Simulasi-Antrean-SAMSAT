import { Sky } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { assetManager, type AssetLoadProgress } from '../assets';
import type { LiveSimStats, Simulation } from '../sim';
import type { CitizenHudSnapshot, SceneActorStore } from './actorStore';
import { BackgroundParkingLayer, type ParkingDebugStats } from './BackgroundParkingLayer';
import { CameraRig, type TouchWalkInput } from './CameraRig';
import { CitizensLayer } from './CitizensLayer';
import { formatMMSS, formatSimClock, type CameraPresetId } from './layout';
import { HumanModelGallery } from './HumanModelGallery';
import { NavigationDebugOverlay } from './NavigationDebugOverlay';
import { SamsatBuilding } from './SamsatBuilding';
import { SamsatOutdoors } from './SamsatOutdoors';
import { useAssetRevision } from './SceneAssetPrimitives';
import type { QualityLevel } from './vehicleVariants';

const _sunMorning = new THREE.Color('#ffd3a1');
const _sunNoon = new THREE.Color('#fffcf2');
const _sunAfternoon = new THREE.Color('#ffc896');

const detectSoftwareWebGL = (): boolean => {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
};

function createDingPlayer() {
  let ctx: AudioContext | null = null;
  let lastPlayedMs = 0;

  return (stage: number) => {
    const nowMs = performance.now();
    if (nowMs - lastPlayedMs < 450) return;
    lastPlayedMs = nowMs;

    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      if (!ctx) ctx = new AudioCtor();
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const t = ctx.currentTime;
      const freqs = stage === 0 ? [784, 1046.5] : stage === 1 ? [880, 1174.6] : [987.8, 1318.5];

      freqs.forEach((f, idx) => {
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t + idx * 0.09);
        gain.gain.setValueAtTime(0.001, t + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.045, t + idx * 0.09 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0005, t + idx * 0.09 + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t + idx * 0.09);
        osc.stop(t + idx * 0.09 + 0.25);
      });
    } catch {
      // Abaikan bila Web Audio diblokir browser
    }
  };
}

interface EnvironmentRigProps {
  selectedHdri: string;
  assetRevision: number;
  simMinutesRef: MutableRefObject<number>;
}

function EnvironmentRig({
  selectedHdri,
  assetRevision,
  simMinutesRef,
}: EnvironmentRigProps) {
  const { gl, scene } = useThree();
  const fallbackEnvRef = useRef<THREE.Texture | null>(null);

  const hdriTexture = useMemo(() => {
    void assetRevision;
    if (!selectedHdri || selectedHdri === 'sky') return null;
    return assetManager.getHdriEnvironmentTexture(selectedHdri, gl);
  }, [selectedHdri, assetRevision, gl]);

  useEffect(() => {
    if (hdriTexture) {
      scene.environment = hdriTexture;
      scene.background = hdriTexture;
      scene.backgroundBlurriness = 0.08;
      scene.environmentIntensity = 0.85;
      return;
    }

    if (!fallbackEnvRef.current) {
      const pmrem = new THREE.PMREMGenerator(gl);
      const room = new RoomEnvironment();
      fallbackEnvRef.current = pmrem.fromScene(room, 0.04).texture;
      room.dispose();
      pmrem.dispose();
    }

    scene.environment = fallbackEnvRef.current;
    scene.background = null;
    scene.backgroundBlurriness = 0;
    scene.environmentIntensity = 0.55;
  }, [hdriTexture, gl, scene]);

  useEffect(() => {
    return () => {
      if (fallbackEnvRef.current) {
        fallbackEnvRef.current.dispose();
        fallbackEnvRef.current = null;
      }
    };
  }, []);

  if (hdriTexture) {
    return null;
  }

  const u = THREE.MathUtils.clamp(simMinutesRef.current / 420, 0, 1);
  const theta = 0.36 + u * 2.15;
  const sunPos: [number, number, number] = [
    Math.cos(theta) * 50,
    Math.sin(theta) * 45,
    18,
  ];

  return (
    <>
      <color attach="background" args={['#dbeafe']} />
      <Sky
        distance={450000}
        sunPosition={sunPos}
        inclination={0.49}
        azimuth={0.25}
        turbidity={4.2}
        rayleigh={1.1}
      />
    </>
  );
}

function SolarDirectionalLight({
  simMinutesRef,
  shadowsEnabled,
  isSoftwareGl,
}: {
  simMinutesRef: MutableRefObject<number>;
  shadowsEnabled: boolean;
  isSoftwareGl: boolean;
}) {
  const lightRef = useRef<THREE.DirectionalLight>(null);

  useFrame(() => {
    const light = lightRef.current;
    if (!light) return;

    const u = THREE.MathUtils.clamp(simMinutesRef.current / 420, 0, 1);
    const theta = 0.36 + u * 2.15;
    const radius = 48;

    light.position.set(
      Math.cos(theta) * radius,
      Math.sin(theta) * radius,
      16 + Math.sin(theta) * 4,
    );

    if (u < 0.57) {
      const k = u / 0.57;
      light.color.copy(_sunMorning).lerp(_sunNoon, k);
      light.intensity = THREE.MathUtils.lerp(1.15, 1.75, k);
    } else {
      const k = (u - 0.57) / 0.43;
      light.color.copy(_sunNoon).lerp(_sunAfternoon, k);
      light.intensity = THREE.MathUtils.lerp(1.75, 1.22, k);
    }
  });

  return (
    <directionalLight
      ref={lightRef}
      position={[42, 20, 18]}
      intensity={1.35}
      color="#ffe8cc"
      castShadow={shadowsEnabled}
      shadow-mapSize={isSoftwareGl ? [1024, 1024] : [2048, 2048]}
      shadow-camera-left={-68}
      shadow-camera-right={54}
      shadow-camera-top={48}
      shadow-camera-bottom={-46}
      shadow-camera-near={4}
      shadow-camera-far={175}
      shadow-bias={-0.0005}
      shadow-normalBias={0.025}
      shadow-radius={3}
    />
  );
}

interface SimulationLoopProps {
  simRef: MutableRefObject<Simulation>;
  actorStore: SceneActorStore;
  tSimRef: MutableRefObject<number>;
  isPlaying: boolean;
  isMaxSpeed: boolean;
  speed: number;
  soundEnabled: boolean;
  selectedCitizenId: number | null;
  liveStatsRef: MutableRefObject<LiveSimStats>;
  onStatsTick: (stats: LiveSimStats) => void;
  onDashboardTick: (stats: LiveSimStats) => void;
  onActorsVersionChange: (version: number) => void;
  onHudSync: (lagSec: number, visualTime: number, selectedSnap: CitizenHudSnapshot | null) => void;
  onSimFinished: () => void;
}

function SimulationLoop({
  simRef,
  actorStore,
  tSimRef,
  isPlaying,
  isMaxSpeed,
  speed,
  soundEnabled,
  selectedCitizenId,
  liveStatsRef,
  onStatsTick,
  onDashboardTick,
  onActorsVersionChange,
  onHudSync,
  onSimFinished,
}: SimulationLoopProps) {
  const lastUiSyncRef = useRef(-1);
  const lastDashboardSyncRef = useRef(-1);
  const lastActorVersionRef = useRef(-1);
  const visualFinishedFiredRef = useRef(false);
  const dingPlayer = useMemo(() => createDingPlayer(), []);

  useFrame(({ clock }, delta) => {
    const sim = simRef.current;
    const dt = Math.min(delta, 0.1);

    if (!liveStatsRef.current.isFinished) {
      visualFinishedFiredRef.current = false;
    }

    const handleCallDing = soundEnabled
      ? (stage: number) => {
          if (!isMaxSpeed) dingPlayer(stage);
        }
      : undefined;

    if (isPlaying) {
      // 1x = 1 detik simulasi per 1 detik nyata -> (dt * speed) / 60 menit simulasi
      const dtSimMin = isMaxSpeed ? 50 : (dt * speed) / 60;

      if (!liveStatsRef.current.isFinished) {
        tSimRef.current += dtSimMin;
        sim.advanceTo(tSimRef.current);

        const latestStats = sim.getLiveStats();
        tSimRef.current = latestStats.time;
        liveStatsRef.current = latestStats;
        actorStore.engineTime = latestStats.time;
        actorStore.engineFinished = latestStats.isFinished;

        if (latestStats.isFinished) {
          lastUiSyncRef.current = clock.elapsedTime;
          lastDashboardSyncRef.current = clock.elapsedTime;
          onStatsTick(latestStats);
          onDashboardTick(latestStats);
        } else {
          if (clock.elapsedTime - lastUiSyncRef.current >= 0.12) {
            lastUiSyncRef.current = clock.elapsedTime;
            onStatsTick(latestStats);
          }
          if (clock.elapsedTime - lastDashboardSyncRef.current >= 1.0) {
            lastDashboardSyncRef.current = clock.elapsedTime;
            onDashboardTick(latestStats);
          }
        }
      }

      if (isMaxSpeed && actorStore.engineFinished) {
        actorStore.drainFastForward();
      } else {
        actorStore.stepVisualSimulation(dtSimMin, dt, isMaxSpeed ? 60 : speed, handleCallDing);
      }

      if (actorStore.isAllVisualFinished() && !visualFinishedFiredRef.current) {
        visualFinishedFiredRef.current = true;
        onSimFinished();
      }
    }

    if (clock.elapsedTime - lastUiSyncRef.current >= 0.15) {
      lastUiSyncRef.current = clock.elapsedTime;
      onHudSync(
        actorStore.getVisualLagSeconds(),
        actorStore.visualTime,
        selectedCitizenId !== null ? actorStore.getCitizenHudSnapshot(selectedCitizenId) : null,
      );
    }

    if (actorStore.actorListVersion !== lastActorVersionRef.current) {
      lastActorVersionRef.current = actorStore.actorListVersion;
      onActorsVersionChange(actorStore.actorListVersion);
    }
  });

  return null;
}

interface SamsatCanvasProps {
  simRef: MutableRefObject<Simulation>;
  actorStore: SceneActorStore;
  actorVersion: number;
  runSeed: number;
  tSimRef: MutableRefObject<number>;
  isPlaying: boolean;
  isMaxSpeed: boolean;
  speed: number;
  presetId: CameraPresetId;
  presetTrigger: number;
  selectedHdri: string;
  quality: QualityLevel;
  parkingDensity: number;
  shadowsEnabled: boolean;
  showNavGraph: boolean;
  showFootLines: boolean;
  showHumanGallery: boolean;
  soundEnabled: boolean;
  selectedCitizenId: number | null;
  liveStats: LiveSimStats;
  liveStatsRef: MutableRefObject<LiveSimStats>;
  onStatsTick: (stats: LiveSimStats) => void;
  onDashboardTick: (stats: LiveSimStats) => void;
  onActorsVersionChange: (version: number) => void;
  onSelectCitizen: (id: number | null) => void;
  onSimFinished: () => void;
  onPresetChange: (presetId: CameraPresetId) => void;
  onCloseHumanGallery: () => void;
  onToggleFootLines: () => void;
}

export function SamsatCanvas({
  simRef,
  actorStore,
  actorVersion,
  runSeed,
  tSimRef,
  isPlaying,
  isMaxSpeed,
  speed,
  presetId,
  presetTrigger,
  selectedHdri,
  quality,
  parkingDensity,
  shadowsEnabled,
  showNavGraph,
  showFootLines,
  showHumanGallery,
  soundEnabled,
  selectedCitizenId,
  liveStats,
  liveStatsRef,
  onStatsTick,
  onDashboardTick,
  onActorsVersionChange,
  onSelectCitizen,
  onSimFinished,
  onPresetChange,
  onCloseHumanGallery,
  onToggleFootLines,
}: SamsatCanvasProps) {
  const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);
  const [contextLost, setContextLost] = useState(false);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hudLagSec, setHudLagSec] = useState<number>(0);
  const [hudVisualTime, setHudVisualTime] = useState<number>(0);
  const [selectedSnapshot, setSelectedSnapshot] = useState<CitizenHudSnapshot | null>(null);
  const [parkingDebug, setParkingDebug] = useState<ParkingDebugStats | null>(null);

  const assetRevision = useAssetRevision();
  const [assetProgress, setAssetProgress] = useState<AssetLoadProgress>(() =>
    assetManager.getProgress(),
  );

  const touchInputRef = useRef<TouchWalkInput>({
    moveX: 0,
    moveY: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
  });

  const joystickOriginRef = useRef<{ x: number; y: number } | null>(null);
  const lookTouchRef = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const unsub = assetManager.subscribeProgress(setAssetProgress);
    void assetManager.preloadAll();
    return unsub;
  }, []);

  useEffect(() => {
    setSelectedSnapshot(
      selectedCitizenId !== null ? actorStore.getCitizenHudSnapshot(selectedCitizenId) : null,
    );
  }, [actorStore, selectedCitizenId, actorVersion]);

  const handleHudSync = useCallback(
    (lagSec: number, visualTime: number, snap: CitizenHudSnapshot | null) => {
      setHudLagSec(lagSec);
      setHudVisualTime(visualTime);
      setSelectedSnapshot(snap);
    },
    [],
  );

  const handleAutoEnterWalk = useCallback(() => {
    onPresetChange('jelajah');
  }, [onPresetChange]);

  const handleClearSelectedCitizen = useCallback(() => {
    onSelectCitizen(null);
  }, [onSelectCitizen]);

  const isWalkMode = presetId === 'jelajah' || presetId === 'masuk-gedung';
  const hideRoofAndFront = presetId === 'potong-atap';

  const activeStaffCount = liveStats.activeCountersPerStage.reduce(
    (acc: number, n: number) => acc + n,
    0,
  );
  const maxAnimatedCitizens = Math.max(10, 60 - activeStaffCount - 1);

  if (contextLost) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-900 text-sm text-slate-200">
        Konteks WebGL terhenti. Muat ulang halaman untuk memulihkan tampilan 3D.
      </div>
    );
  }

  const pct =
    assetProgress.total > 0
      ? Math.round((assetProgress.loaded / assetProgress.total) * 100)
      : 100;

  return (
    <div className="relative h-full w-full select-none">
      {/* Container kanvas terisolasi */}
      <div id="samsat-webgl-surface" className="h-full w-full">
        <Canvas
          shadows={shadowsEnabled && !isSoftwareGl ? 'soft' : false}
          dpr={isSoftwareGl ? 1 : [1, 2]}
          camera={{ position: [30, 19, 54], fov: 45, near: 0.15, far: 340 }}
          gl={{
            antialias: !isSoftwareGl,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.0,
            powerPreference: 'high-performance',
          }}
          onCreated={({ gl }) => {
            gl.outputColorSpace = THREE.SRGBColorSpace;
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            gl.shadowMap.type = THREE.PCFSoftShadowMap;
            gl.domElement.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
              setContextLost(true);
            });
            gl.domElement.addEventListener('webglcontextrestored', () => {
              setContextLost(false);
            });
          }}
        >
          <SimulationLoop
            simRef={simRef}
            actorStore={actorStore}
            tSimRef={tSimRef}
            isPlaying={isPlaying && !showHumanGallery}
            isMaxSpeed={isMaxSpeed}
            speed={speed}
            soundEnabled={soundEnabled}
            selectedCitizenId={selectedCitizenId}
            liveStatsRef={liveStatsRef}
            onStatsTick={onStatsTick}
            onDashboardTick={onDashboardTick}
            onActorsVersionChange={onActorsVersionChange}
            onHudSync={handleHudSync}
            onSimFinished={onSimFinished}
          />

          {showHumanGallery ? (
            <HumanModelGallery
              assetRevision={assetRevision}
              showFootLines={showFootLines}
              isSoftwareGl={isSoftwareGl}
            />
          ) : (
            <>
              <fog attach="fog" args={['#dbeafe', 95, 235]} />

              <EnvironmentRig
                selectedHdri={selectedHdri}
                assetRevision={assetRevision}
                simMinutesRef={tSimRef}
              />

              <ambientLight intensity={0.45} />
              <hemisphereLight args={['#f8fafc', '#cbd5e1', 0.55]} />
              <SolarDirectionalLight
                simMinutesRef={tSimRef}
                shadowsEnabled={shadowsEnabled && !isSoftwareGl}
                isSoftwareGl={isSoftwareGl}
              />

              <CameraRig
                presetId={presetId}
                presetTrigger={presetTrigger}
                isSoftwareGl={isSoftwareGl}
                touchInputRef={touchInputRef}
                actorStore={actorStore}
                selectedCitizenId={selectedCitizenId}
                onClearSelectedCitizen={handleClearSelectedCitizen}
                onAutoEnterWalk={handleAutoEnterWalk}
                onPointerLockChange={setPointerLocked}
              />

              <SamsatOutdoors assetRevision={assetRevision} />

              <SamsatBuilding
                liveStats={liveStats}
                liveStatsRef={liveStatsRef}
                actorStore={actorStore}
                assetRevision={assetRevision}
                hideRoofAndFront={hideRoofAndFront}
                showFootLines={showFootLines}
              />

              <BackgroundParkingLayer
                actorStore={actorStore}
                runSeed={runSeed}
                quality={quality}
                density={parkingDensity}
                shadowsEnabled={shadowsEnabled && !isSoftwareGl}
                assetRevision={assetRevision}
                simSpeed={isMaxSpeed ? 60 : speed}
                isPlaying={isPlaying && !showHumanGallery}
                onDebugStats={setParkingDebug}
              />

              <CitizensLayer
                actorStore={actorStore}
                actorVersion={actorVersion}
                simSpeed={isMaxSpeed ? 60 : speed}
                selectedCitizenId={selectedCitizenId}
                onSelectCitizen={(id) => onSelectCitizen(id)}
                assetRevision={assetRevision}
                maxAnimatedCitizens={maxAnimatedCitizens}
                showFootLines={showFootLines}
              />

              <NavigationDebugOverlay visible={showNavGraph} />
            </>
          )}
        </Canvas>
      </div>

      {/* HUD Galeri Model Manusia */}
      {showHumanGallery && (
        <>
          <div className="pointer-events-none absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-[11px] text-white shadow-md">
            <span className="font-semibold text-emerald-300">Galeri Model Manusia</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-200">
              Garis hijau y = 0 · Baris: Idle / Berjalan / Duduk 0.45 m
            </span>
          </div>
          <div className="pointer-events-auto absolute top-3 right-3 z-20 flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleFootLines}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold shadow cursor-pointer ${
                showFootLines
                  ? 'border-emerald-500 bg-emerald-600 text-white'
                  : 'border-slate-600 bg-slate-900/90 text-white hover:bg-slate-800'
              }`}
            >
              Garis telapak (G)
            </button>
            <button
              type="button"
              onClick={onCloseHumanGallery}
              className="rounded-lg border border-slate-600 bg-slate-900/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 shadow cursor-pointer"
            >
              Tutup Galeri
            </button>
          </div>
        </>
      )}

      {/* Indikator sinkronisasi jam visual 3D vs dasbor mesin (non-walk mode) */}
      {!showHumanGallery && !isWalkMode && (
        <div className="pointer-events-none absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-[11px] text-white shadow-md">
          <span className="font-mono font-semibold tabular-nums text-sky-300">
            Jam 3D: {formatSimClock(hudVisualTime)}
          </span>
          <span className="text-slate-500">·</span>
          <span className="font-mono tabular-nums text-slate-200">
            3D tertinggal {formatMMSS(hudLagSec)} dari dasbor
          </span>
        </div>
      )}

      {/* Readout debug parkir & FPS (non-walk mode) */}
      {!showHumanGallery && !isWalkMode && parkingDebug && (
        <div className="pointer-events-none absolute bottom-3 right-3 z-20 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-2 font-mono text-[10px] leading-snug tabular-nums text-slate-100 shadow-md">
          <div className="flex items-center justify-between gap-3 border-b border-slate-700/80 pb-1">
            <span>
              Latar: <strong className="text-sky-300">{parkingDebug.bgVehicleCount}</strong> · Warga:{' '}
              <strong className="text-emerald-300">{parkingDebug.citizenVehicleCount}</strong>
            </span>
            <span
              className={`font-bold ${
                parkingDebug.fps >= 30
                  ? 'text-emerald-400'
                  : parkingDebug.fps >= 20
                    ? 'text-amber-300'
                    : 'text-red-400'
              }`}
            >
              {parkingDebug.fps} FPS
            </span>
          </div>
          <div className="mt-1 space-y-0.5 text-slate-300">
            <div>
              Kanopi Motor: {parkingDebug.areas.canopy.occupied}/{parkingDebug.areas.canopy.total}{' '}
              <span className="text-emerald-300">(kosong {parkingDebug.areas.canopy.free})</span>
            </div>
            <div>
              Motor Terbuka: {parkingDebug.areas.openMotor.occupied}/{parkingDebug.areas.openMotor.total}{' '}
              <span className="text-emerald-300">(kosong {parkingDebug.areas.openMotor.free})</span>
            </div>
            <div>
              Mobil: {parkingDebug.areas.car.occupied}/{parkingDebug.areas.car.total}{' '}
              <span className="text-emerald-300">(kosong {parkingDebug.areas.car.free})</span>
            </div>
          </div>
        </div>
      )}

      {/* Kartu Info Warga yang sedang diikuti kamera */}
      {selectedSnapshot && !isWalkMode && (
        <div className="pointer-events-auto absolute bottom-3 left-3 z-20 w-72 rounded-xl border border-slate-300 bg-white/95 p-3.5 text-xs shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <span className="font-bold text-slate-900">
              Warga Antrean #{selectedSnapshot.queueNumber}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                selectedSnapshot.incompleteDoc
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {selectedSnapshot.incompleteDoc ? 'Tidak lengkap' : 'Lengkap'}
            </span>
          </div>
          <dl className="mt-2 space-y-1 text-[11px] text-slate-700">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Moda kendaraan:</dt>
              <dd className="font-semibold text-slate-900">
                {selectedSnapshot.vehicleMode === 'motor'
                  ? 'Sepeda motor'
                  : selectedSnapshot.vehicleMode === 'car'
                    ? 'Mobil'
                    : 'Jalan kaki'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Tahap saat ini:</dt>
              <dd className="text-right font-semibold text-slate-900">
                {selectedSnapshot.stageLabel}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Waktu tunggu:</dt>
              <dd className="font-mono font-semibold tabular-nums text-slate-900">
                {selectedSnapshot.waitMinutes.toFixed(1)} mnt
              </dd>
            </div>
          </dl>
          <button
            type="button"
            onClick={handleClearSelectedCitizen}
            className="mt-2.5 w-full rounded-lg border border-slate-300 bg-slate-50 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Berhenti mengikuti
          </button>
        </div>
      )}

      {/* HUD ringkas & kontrol virtual saat Mode Jelajah / Masuk ke Gedung */}
      {isWalkMode && (
        <>
          <div className="pointer-events-none absolute top-3 left-3 z-20 flex flex-wrap items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/90 px-3.5 py-2 text-xs text-white shadow-md">
            <span className="font-mono font-bold tabular-nums text-sky-300">
              {formatSimClock(hudVisualTime)}
            </span>
            <span className="text-slate-500">|</span>
            <span className="font-mono tabular-nums">
              Antrean Z1:{actorStore.visualQueueLengths[0] ?? 0} · Z2:{actorStore.visualQueueLengths[1] ?? 0} · Z3:{actorStore.visualQueueLengths[2] ?? 0}
            </span>
            <span className="hidden sm:inline text-slate-400">
              {presetId === 'masuk-gedung'
                ? 'Memasuki aula SAMSAT...'
                : pointerLocked
                  ? 'WASD jalan · Shift lari · Esc lepas kursor'
                  : 'Klik area 3D untuk putar kamera · WASD jalan · Shift lari'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onPresetChange('eksterior')}
            className="pointer-events-auto absolute top-3 right-3 z-20 rounded-lg border border-slate-600 bg-slate-900/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            Keluar Jelajah
          </button>

          <div
            className="pointer-events-auto absolute inset-y-0 right-0 z-10 w-1/2 touch-none sm:hidden"
            onTouchStart={(e) => {
              const t = e.changedTouches[0];
              if (t) lookTouchRef.current = { id: t.identifier, x: t.clientX, y: t.clientY };
            }}
            onTouchMove={(e) => {
              const tracked = lookTouchRef.current;
              if (!tracked) return;
              for (let i = 0; i < e.changedTouches.length; i++) {
                const t = e.changedTouches[i];
                if (t.identifier === tracked.id) {
                  touchInputRef.current.lookDeltaX += (t.clientX - tracked.x) * 0.0055;
                  touchInputRef.current.lookDeltaY += (t.clientY - tracked.y) * 0.0045;
                  tracked.x = t.clientX;
                  tracked.y = t.clientY;
                  break;
                }
              }
            }}
            onTouchEnd={() => {
              lookTouchRef.current = null;
            }}
          />

          {presetId === 'jelajah' && (
            <div
              className="pointer-events-auto absolute bottom-4 left-4 z-20 flex h-24 w-24 touch-none items-center justify-center rounded-full border-2 border-slate-500/70 bg-slate-900/75 shadow-lg"
              aria-label="Joystick gerak"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                const rect = e.currentTarget.getBoundingClientRect();
                joystickOriginRef.current = {
                  x: rect.left + rect.width / 2,
                  y: rect.top + rect.height / 2,
                };
              }}
              onPointerMove={(e) => {
                const origin = joystickOriginRef.current;
                if (!origin) return;
                const maxR = 34;
                const dx = e.clientX - origin.x;
                const dy = e.clientY - origin.y;
                const dist = Math.hypot(dx, dy);
                const clampedDist = Math.min(maxR, dist);
                const angle = Math.atan2(dy, dx);
                const kx = Math.cos(angle) * clampedDist;
                const ky = Math.sin(angle) * clampedDist;
                setKnobOffset({ x: kx, y: ky });
                touchInputRef.current.moveX = kx / maxR;
                touchInputRef.current.moveY = -ky / maxR;
              }}
              onPointerUp={() => {
                joystickOriginRef.current = null;
                setKnobOffset({ x: 0, y: 0 });
                touchInputRef.current.moveX = 0;
                touchInputRef.current.moveY = 0;
              }}
              onPointerCancel={() => {
                joystickOriginRef.current = null;
                setKnobOffset({ x: 0, y: 0 });
                touchInputRef.current.moveX = 0;
                touchInputRef.current.moveY = 0;
              }}
            >
              <div
                className="h-9 w-9 rounded-full border border-sky-300 bg-sky-500/80 shadow"
                style={{
                  transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
                }}
              />
            </div>
          )}
        </>
      )}

      {/* Layar pemuatan aset asinkron dengan progress bar */}
      {!assetProgress.done && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-900/90 px-6 text-white">
          <div className="w-full max-w-sm rounded-xl border border-slate-700 bg-slate-800 p-5 shadow-xl">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>Memuat Aset 3D &amp; Lingkungan...</span>
              <span className="font-mono tabular-nums text-sky-300">
                {assetProgress.loaded}/{assetProgress.total} ({pct}%)
              </span>
            </div>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-700">
              <div
                className="h-full bg-sky-500 transition-all duration-150"
                style={{ width: `${Math.max(4, pct)}%` }}
              />
            </div>
            {assetProgress.currentFile && (
              <p className="mt-2.5 truncate font-mono text-[11px] text-slate-300">
                {assetProgress.currentFile}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
