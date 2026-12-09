import * as THREE from 'three';

// Harmless sky spectacles: shooting stars and a rare UFO.
export class SkyFx {
  constructor(scene) { this.scene = scene; this.items = []; }

  meteor(cam) {
    const a = Math.random() * Math.PI * 2, el = 0.25 + Math.random() * 0.5, R = 6000;
    const p = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).multiplyScalar(R).add(cam);
    const dir = new THREE.Vector3(Math.random() - 0.5, -0.35, Math.random() - 0.5).normalize();
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 0)]);
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, fog: false }));
    line.frustumCulled = false;
    this.scene.add(line);
    this.items.push({ kind: 'meteor', line, p, dir, age: 0, life: 1.1 });
  }

  ufo(cam) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.SphereGeometry(14, 20, 10).scale(1, 0.28, 1), new THREE.MeshBasicMaterial({ color: 0x9aa4b0, fog: false }));
    const dome = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7dffd0, fog: false }));
    dome.position.y = 2;
    g.add(hull, dome);
    for (let i = 0; i < 6; i++) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.9, 6, 6), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xff4060 : 0xffe040, fog: false }));
      l.position.set(Math.cos(i * 1.047) * 12, -1.5, Math.sin(i * 1.047) * 12);
      g.add(l);
    }
    const side = Math.random() < 0.5 ? -1 : 1;
    g.position.set(cam.x - 900 * side, cam.y + 250 + Math.random() * 100, cam.z - 700);
    this.scene.add(g);
    this.items.push({ kind: 'ufo', g, vel: new THREE.Vector3(side * 130, 0, 0), age: 0, life: 16 });
  }

  update(dt) {
    for (const it of this.items) {
      it.age += dt;
      if (it.kind === 'meteor') {
        it.p.addScaledVector(it.dir, 3200 * dt);
        const pos = it.line.geometry.attributes.position;
        pos.setXYZ(0, it.p.x, it.p.y, it.p.z); pos.setXYZ(1, it.p.x - it.dir.x * 500, it.p.y - it.dir.y * 500, it.p.z - it.dir.z * 500);
        pos.needsUpdate = true; it.line.material.opacity = Math.max(0, 1 - it.age / it.life);
      } else {
        it.g.position.addScaledVector(it.vel, dt);
        it.g.rotation.y += dt * 3;
        it.g.position.y += Math.sin(it.age * 2) * dt * 8;
      }
    }
    this.items = this.items.filter((it) => {
      if (it.age < it.life) return true;
      this.scene.remove(it.kind === 'meteor' ? it.line : it.g); return false;
    });
  }
}
