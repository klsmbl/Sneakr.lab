import * as THREE from 'three';
import { DecalGeometry } from 'three-stdlib';

const LOGO_SURFACES = new Set(['upper', 'LEATHER_MAIN', 'logo', 'accent', 'midsoleRim']);

export function createShoeLogoGeometry(parts, bounds) {
  const surfaces = parts.filter(({ zone }) => LOGO_SURFACES.has(zone)).map(({ mesh, modelMatrix }) => {
    const projectionMesh = new THREE.Mesh(mesh.geometry, mesh.material);
    projectionMesh.matrixWorld.copy(modelMatrix);
    mesh.geometry.computeBoundingBox();
    return {
      projectionMesh,
      bounds: mesh.geometry.boundingBox.clone().applyMatrix4(modelMatrix),
    };
  });
  const meshes = surfaces.map(({ projectionMesh }) => projectionMesh);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const lengthAxis = size.x >= size.z ? 'x' : 'z';
  const sideAxis = lengthAxis === 'x' ? 'z' : 'x';
  const length = size[lengthAxis];
  const width = length * 0.22;
  const ray = new THREE.Raycaster();
  const geometries = [];

  for (const side of [1, -1]) {
    const origin = center.clone();
    origin[lengthAxis] += length * 0.12;
    origin.y -= size.y * 0.09;
    origin[sideAxis] += side * (size[sideAxis] + length);
    const direction = new THREE.Vector3();
    direction[sideAxis] = -side;
    ray.set(origin, direction);
    const hit = ray.intersectObjects(meshes, false)[0];
    if (!hit) continue;

    const normalMatrix = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);
    const normal = hit.face.normal.clone().applyNormalMatrix(normalMatrix);
    if (normal.dot(direction) > 0) normal.negate();
    const projector = new THREE.Object3D();
    projector.position.copy(hit.point);
    projector.lookAt(hit.point.clone().add(normal));

    const nearby = new THREE.Box3().setFromCenterAndSize(hit.point, new THREE.Vector3().setScalar(width * 1.55));
    const volume = new THREE.Vector3(width, width, width * 0.55);
    for (const surface of surfaces) {
      if (!nearby.intersectsBox(surface.bounds)) continue;
      const geometry = new DecalGeometry(surface.projectionMesh, hit.point, projector.rotation, volume);
      if (geometry.getAttribute('position').count) geometries.push(geometry);
      else geometry.dispose();
    }
  }
  return geometries;
}
