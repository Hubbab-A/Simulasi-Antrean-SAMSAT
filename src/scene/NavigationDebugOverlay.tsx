import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { NAVIGATION_GRAPH } from './navigation';
import { getGroundHeightAt } from './siteConfig';

/**
 * Komponen visualisasi debug graf navigasi di adegan 3D (toggle "Tampilkan graph jalur").
 * Biru = jalur pejalan kaki, Oranye = jalur kendaraan.
 */
export function NavigationDebugOverlay({ visible }: { visible: boolean }) {
  const { walkLineGeo, vehicleLineGeo, nodePointsGeo } = useMemo(() => {
    const walkVerts: number[] = [];
    const vehVerts: number[] = [];
    const nodeVerts: number[] = [];

    for (const edge of NAVIGATION_GRAPH.edges) {
      const a = NAVIGATION_GRAPH.nodes.get(edge.from);
      const b = NAVIGATION_GRAPH.nodes.get(edge.to);
      if (!a || !b) continue;

      const ay = getGroundHeightAt(a.x, a.z) + 0.14;
      const by = getGroundHeightAt(b.x, b.z) + 0.14;

      if (edge.access === 'walk' || edge.access === 'both') {
        walkVerts.push(a.x, ay, a.z, b.x, by, b.z);
      }
      if (edge.access === 'vehicle' || edge.access === 'both') {
        vehVerts.push(a.x, ay + 0.06, a.z, b.x, by + 0.06, b.z);
      }
    }

    for (const n of NAVIGATION_GRAPH.nodes.values()) {
      nodeVerts.push(n.x, getGroundHeightAt(n.x, n.z) + 0.18, n.z);
    }

    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.Float32BufferAttribute(walkVerts, 3));

    const vGeo = new THREE.BufferGeometry();
    vGeo.setAttribute('position', new THREE.Float32BufferAttribute(vehVerts, 3));

    const nGeo = new THREE.BufferGeometry();
    nGeo.setAttribute('position', new THREE.Float32BufferAttribute(nodeVerts, 3));

    return { walkLineGeo: wGeo, vehicleLineGeo: vGeo, nodePointsGeo: nGeo };
  }, []);

  useEffect(() => {
    return () => {
      walkLineGeo.dispose();
      vehicleLineGeo.dispose();
      nodePointsGeo.dispose();
    };
  }, [walkLineGeo, vehicleLineGeo, nodePointsGeo]);

  if (!visible) return null;

  return (
    <group>
      <lineSegments geometry={walkLineGeo}>
        <lineBasicMaterial color="#0284c7" transparent opacity={0.85} />
      </lineSegments>
      <lineSegments geometry={vehicleLineGeo}>
        <lineBasicMaterial color="#f59e0b" transparent opacity={0.85} />
      </lineSegments>
      <points geometry={nodePointsGeo}>
        <pointsMaterial color="#22c55e" size={0.22} sizeAttenuation />
      </points>
    </group>
  );
}
