/**
 * Sneakr.lab - DATASTALGO
 * 3D sneaker mockup with rotation and real-time design preview
 * Updated: Mesh-based coloring only
 */

import { useRef, useState, Suspense, useEffect, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Environment, Lightformer, useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { useDesign } from '../context/DesignContext';
import { getSneakerAsset } from '../data/sneakerModelAssets';
import { getDesignTexture, getDesignOverrides, makeMaterialGrain, projectPreset } from '../utils/designTextures';
import { FINISHES } from '../data/shoeMaterials';
import { getShoePart } from '../utils/shoeParts';
import { createShoeLogoGeometry } from '../utils/shoeLogo';

/** Target size so every model fits the viewport the same way */
const NORMALIZED_SIZE = 2;

function ShoeModel({ asset, modelId, designId, layerColors, layerMaterials, logoUrl, hasWatermark }) {
  const { scene } = useGLTF(asset.url);
  const groupRef = useRef(null);

  const { clonedScene, scaleFactor, parts, logoBounds } = useMemo(() => {
    const s = scene.clone();
    const bbox = new THREE.Box3().setFromObject(s);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    bbox.getCenter(center);
    bbox.getSize(size);
    s.position.sub(center);
    s.updateMatrixWorld(true);
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const scale = NORMALIZED_SIZE / maxDim;
    
    const parts = [];
    s.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const zone = getShoePart(mesh, modelId);
      const upper = zone === 'upper' || zone === 'LEATHER_MAIN';
      if (upper) mesh.geometry = projectPreset(mesh, size);
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const copies = materials.map((material) => material.clone());
      mesh.material = Array.isArray(mesh.material) ? copies : copies[0];
      parts.push({
        mesh, modelMatrix: mesh.matrixWorld.clone(), zone, upper,
        materials: copies, originals: materials,
      });
    });

    return { clonedScene: s, scaleFactor: scale, parts, logoBounds: bbox.translate(center.negate()) };
  }, [scene, modelId]);

  const pattern = useMemo(() => getDesignTexture(designId), [designId]);
  const grains = useMemo(() => {
    const selected = Object.values(layerMaterials || {});
    return Object.fromEntries(FINISHES
      .filter(f => f.grain && selected.includes(f.id))
      .map(f => [f.id, makeMaterialGrain(f.id)]));
  }, [layerMaterials]);
  useEffect(() => () => Object.values(grains).forEach(texture => texture.dispose()), [grains]);
  const { roughness = 0.6, tint } = useMemo(() => getDesignOverrides(designId), [designId]);

  useEffect(() => () => pattern?.dispose(), [pattern]);
  useEffect(() => () => {
    parts.forEach(({ materials, upper, mesh }) => {
      if (upper) mesh.geometry.dispose();
      materials.forEach(material => material.dispose());
    });
  }, [parts]);

  useEffect(() => {
    parts.forEach(({ zone, upper, materials, mesh, originals }) => {
      const finish = FINISHES.find(f => f.id === layerMaterials?.[zone]);
      materials.forEach((material, index) => {
        const original = originals[index];
        material.color.set(layerColors[zone] || '#ffffff');
        if (upper && tint) material.color.lerp(tint, 0.38);
        if (upper && pattern && material.color.getHex() === 0) material.color.setScalar(0.075);
        material.map = upper ? pattern : null;
        material.vertexColors = false;
        material.roughness = finish?.roughness ?? (upper ? roughness : 0.6);
        material.metalness = finish?.metalness ?? 0.1;
        const grain = mesh.geometry.attributes.uv && grains[finish?.id];
        material.normalMap = grain ? null : original.normalMap;
        material.bumpMap = grain || original.bumpMap;
        material.bumpScale = grain ? finish.grain : original.bumpScale;
        material.roughnessMap = finish ? null : original.roughnessMap;
        material.metalnessMap = finish ? null : original.metalnessMap;
        material.needsUpdate = true;
      });
    });
  }, [parts, pattern, layerColors, layerMaterials, grains, roughness, tint]);

  const rotX = asset.rotationX ?? 0;

  return (
    <group
      ref={groupRef}
      position={[0, 0, 0]}
      rotation={[rotX, asset.rotationY, 0]}
      scale={1}
    >
      <group scale={scaleFactor}>
        <primitive object={clonedScene} />
        {logoUrl && (
          <Suspense fallback={null}>
            <LogoDecal parts={parts} bounds={logoBounds} logoUrl={logoUrl} />
          </Suspense>
        )}
      </group>
      {hasWatermark && (
        <mesh position={[0, 0.15 * scaleFactor, 0.25 * scaleFactor]}>
          <planeGeometry args={[0.4, 0.1]} />
          <meshBasicMaterial color="#fff" opacity={0.5} transparent />
        </mesh>
      )}
    </group>
  );
}

function LogoDecal({ parts, bounds, logoUrl }) {
  const texture = useTexture(logoUrl);
  const geometries = useMemo(() => createShoeLogoGeometry(parts, bounds), [parts, bounds]);
  useEffect(() => () => geometries.forEach((geometry) => geometry.dispose()), [geometries]);
  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
  }, [texture]);

  return (
    <>
      {geometries.map((geometry) => (
        <mesh geometry={geometry} key={geometry.uuid} renderOrder={1}>
          <meshBasicMaterial map={texture} transparent depthWrite={false} alphaTest={0.03} polygonOffset polygonOffsetFactor={-2} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}

function Scene({ modelId, designId, layerColors, layerMaterials, logoUrl, showWatermark }) {
  const asset = getSneakerAsset(modelId);

  return (
    <>
      <ambientLight intensity={0.7} />
      <directionalLight position={[4, 6, 4]} intensity={1.2} castShadow />
      <Suspense
        fallback={
          <mesh>
            <boxGeometry args={[0.5, 0.5, 0.5]} />
            <meshStandardMaterial color="#888" wireframe />
          </mesh>
        }
      >
        <ShoeModel
          asset={asset}
          modelId={modelId}
          designId={designId}
          layerColors={layerColors}
          layerMaterials={layerMaterials}
          logoUrl={logoUrl}
          hasWatermark={showWatermark}
        />
      </Suspense>
      <OrbitControls
        enablePan
        enableRotate
        enableZoom
        screenSpacePanning
        minPolarAngle={0}
        maxPolarAngle={Math.PI}
      />
      <Environment resolution={128}>
        <Lightformer position={[0, 4, -3]} rotation={[Math.PI / 4, 0, 0]} scale={[4, 4, 1]} intensity={2} />
        <Lightformer position={[3, 1, 3]} rotation={[0, Math.PI / 4, 0]} scale={[3, 3, 1]} intensity={1} />
      </Environment>
    </>
  );
}

const STOCK_PREVIEW = { designId: 'plain', layerColors: { accent: '#FFFFFF' }, logoUrl: null };

export function Mockup3D({ onCaptureReady, minimal = false, embedded = false, modelId, stockPreview = false }) {
  const { design: currentDesign } = useDesign();
  const previewModelId = modelId ?? currentDesign.modelId;
  const design = stockPreview ? STOCK_PREVIEW : currentDesign;
  const showWatermark = false;
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  // Expose capture function via callback
  useEffect(() => {
    if (onCaptureReady && canvasRef.current) {
      const captureImage = () => {
        if (canvasRef.current) {
          const canvas = canvasRef.current.querySelector('canvas');
          if (canvas) {
            return canvas.toDataURL('image/png');
          }
        }
        return null;
      };
      onCaptureReady(captureImage);
    }
  }, [onCaptureReady]);

  const stage = (
    <>
      <div
        ref={(el) => {
          containerRef.current = el;
          canvasRef.current = el;
        }}
        className={`rounded overflow-hidden d-flex align-items-center justify-content-center mockup3d-stage ${minimal ? 'mockup3d-stage--minimal' : ''}`}
        style={{ height: minimal ? 500 : 320 }}
        onPointerDown={() => setIsDragging(true)}
        onPointerUp={() => setIsDragging(false)}
        onPointerLeave={() => setIsDragging(false)}
      >
        <Canvas
          camera={{ position: [1.8, 1, 1.8], fov: 42 }}
          gl={{ antialias: true, preserveDrawingBuffer: true }}
          style={{ width: '100%', height: '100%', cursor: isDragging ? 'grabbing' : 'grab' }}
        >
          <Suspense fallback={null} key={previewModelId}>
            <Scene
              modelId={previewModelId}
              designId={design.designId}
              layerColors={design.layerColors}
              layerMaterials={design.layerMaterials}
              logoUrl={design.logoUrl}
              showWatermark={showWatermark}
            />
          </Suspense>
        </Canvas>
      </div>

      {showWatermark && (
        <p className="text-muted small mt-2 mb-0">
          Watermark removed for premium users.
        </p>
      )}
    </>
  );

  if (embedded) {
    return stage;
  }

  return (
    <section className={`card shadow-sm mb-4 ${minimal ? 'customizer-panel-card customizer-panel-card--minimal' : ''}`}>
      <div className="card-body">
        {!minimal && (
          <>
            <h2 className="h5 mb-3">3D Preview</h2>
            <p className="text-muted small mb-3">
              Rotate the shoe to view your custom design from all angles. All layer colors update in real-time.
            </p>
          </>
        )}

        {stage}
      </div>
    </section>
  );
}


