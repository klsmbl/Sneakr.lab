/**
 * Sneakr.lab - DATASTALGO
 * Generates canvas-based textures and material overrides for each design option
 */

import * as THREE from 'three';

const TEX_SIZE = 256;

// Project all upper panels in the same coordinates without touching the GLB's
// original UVs, which still drive the material grain.
export function projectPreset(mesh, size) {
  const geometry = mesh.geometry.clone();
  const positions = geometry.attributes.position;
  const uv = new THREE.BufferAttribute(new Float32Array(positions.count * 2), 2);
  const axis = size.x >= size.z ? 'x' : 'z';
  const point = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
    uv.setXY(i, point[axis] / (size[axis] || 1) + 0.5, point.y / (size.y || 1) + 0.5);
  }
  geometry.setAttribute('uv2', uv);
  return geometry;
}

// Repeatable grain keeps the same surface when reopening a saved design.
export function makeMaterialGrain(finish) {
  const size = finish === 'suede' ? 256 : 128;
  const pixels = new Uint8Array(size * size);
  let seed = 37;
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    pixels[i] = seed >>> 24;
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.setScalar(finish === 'suede' ? 4 : 2);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function makeCanvasTexture(draw) {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d context not available');
  draw(ctx, TEX_SIZE, TEX_SIZE);
  const tex = new THREE.CanvasTexture(canvas);
  tex.channel = 2;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Patterns multiply the selected upper color.
 * null for plain or vintage (vintage uses overrides only).
 */
export function getDesignTexture(designId) {
  switch (designId) {
    case 'plain':
    case 'vintage':
      return null;

    case 'stripes': {
      return makeCanvasTexture((ctx, w, h) => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#454e60';
        ctx.transform(1, 0, 0.25, 1, 0, 0);
        for (let x = -w; x < w; x += 32) {
          ctx.fillRect(x, 0, 14, h);
        }
      });
    }

    case 'camo': {
      return makeCanvasTexture((ctx, w, h) => {
        ctx.fillStyle = '#79896e';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#334947';
        const blobs = [
          [0.2, 0.2, 0.25], [0.6, 0.1, 0.2], [0.1, 0.6, 0.2], [0.7, 0.6, 0.15],
          [0.4, 0.5, 0.2], [0.8, 0.3, 0.18], [0.3, 0.8, 0.18],
        ];
        blobs.forEach(([x, y, radius]) => {
          ctx.beginPath();
          ctx.ellipse(x * w, y * h, radius * w * 0.55, radius * h, x * 3, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.fillStyle = '#c2c8ab';
        blobs.forEach(([x, y, radius]) => {
          ctx.beginPath();
          ctx.arc((x + 0.05) * w, (y + 0.05) * h, radius * w * 0.5, 0, Math.PI * 2);
          ctx.fill();
        });
      });
    }

    case 'gradient': {
      return makeCanvasTexture((ctx, w, h) => {
        const grd = ctx.createLinearGradient(0, 0, w, 0);
        grd.addColorStop(0, '#ffffff');
        grd.addColorStop(1, '#243b64');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, w, h);
      });
    }

    default:
      return null;
  }
}

/**
 * Optional material tweaks per design (e.g. vintage = higher roughness).
 */
export function getDesignOverrides(designId) {
  return designId === 'vintage' ? { roughness: 0.88, tint: new THREE.Color('#d5a572') } : {};
}
