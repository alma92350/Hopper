import * as THREE from 'three';

// Translucent stand-in for the recorded hopper: body, nose marker and four legs.
export function createGhostMesh(hopper) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x66ddff, transparent: true, opacity: 0.38, depthWrite: false });
  const s = hopper.legSpan, h = hopper.legHeight;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.55, s * 0.7, h * 0.9, 12), mat);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(s * 0.25, s * 0.6, 8).rotateX(-Math.PI / 2), mat);
  nose.position.set(0, 0, -s * 0.8);
  g.add(body, nose);
  for (let i = 0; i < 4; i++) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, h, 5), mat);
    leg.position.set(i & 1 ? s : -s, -h / 2, i & 2 ? s : -s);
    g.add(leg);
  }
  g.visible = false;
  return g;
}
