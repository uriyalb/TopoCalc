import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { motion } from "framer-motion";
import { Footprints, Maximize, RotateCcw } from "lucide-react";
import { STRUCTURE, landingLevel } from "@/lib/stairPlan";

// Plan headings: east, north, west, south (plan y points north)
const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const COLORS = {
  flight: "#84cc16",
  landing: "#bef264",
  top: "#d9f99d",
  ground: "#f7fee7",
  grid: "#bef264",
  figure: "#1a2e05",
  edge: "#000000",
  low: "#f87171",
};
const TOP_LENGTH = 120; // cm of upper level drawn past the last riser
const GROUND = -4; // blocks reach just below the ground, so a thin sloping landing has a body
const LEAD = 80; // cm of ground before the first riser where the figure waits
const SECONDS_PER_STEP = 0.42;

/** Plan point (cm) → world (m). Plan north becomes −z, so the stair is seen from the south. */
const world = (x, y, h = 0) => new THREE.Vector3(x / 100, h / 100, -y / 100);
const at = (c, h, s, t) => ({ x: c.x + DIRS[h][0] * s + DIRS[(h + 1) % 4][0] * t, y: c.y + DIRS[h][1] * s + DIRS[(h + 1) % 4][1] * t });

/** An axis-aligned block between two plan corners and two heights (cm), with black edges. */
function block(a, b, bottom, top, color) {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  const w = (maxX - minX) / 100;
  const d = (maxY - minY) / 100;
  const h = Math.max(0.001, (top - bottom) / 100);
  if (w <= 0.0005 || d <= 0.0005) return null;
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const g = new THREE.Group();
  g.add(mesh);
  g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: COLORS.edge })));
  g.position.copy(world((minX + maxX) / 2, (minY + maxY) / 2, (bottom + top) / 2));
  return g;
}

/** A landing: a block whose top follows its slope. `level` gives the surface at a plan point (cm). */
function slopedBlock(box, bottomAt, level, color) {
  const mid = (level({ x: box.minX, y: box.minY }) + level({ x: box.maxX, y: box.maxY })) / 2;
  const bottom = bottomAt(mid);
  const g = block({ x: box.minX, y: box.minY }, { x: box.maxX, y: box.maxY }, bottom, mid, color);
  if (!g) return null;
  const mesh = g.children[0];
  const pos = mesh.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) <= 0) continue;
    const z = level({ x: (g.position.x + pos.getX(i)) * 100, y: -(g.position.z + pos.getZ(i)) * 100 });
    pos.setY(i, z / 100 - g.position.y);
  }
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
  g.children[1].geometry.dispose();
  g.children[1].geometry = new THREE.EdgesGeometry(mesh.geometry, 20);
  return g;
}

/** A blocky 1.75 m figure, like the one in the section, standing at the origin facing +x. */
function makeFigure() {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: COLORS.figure });
  const part = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  const legL = part(0.16, 0.85, 0.15, 0, 0.425, -0.1);
  const legR = part(0.16, 0.85, 0.15, 0, 0.425, 0.1);
  part(0.22, 0.6, 0.42, 0, 1.15, 0);
  part(0.12, 0.52, 0.09, 0, 1.17, -0.26);
  part(0.12, 0.52, 0.09, 0, 1.17, 0.26);
  part(0.06, 0.06, 0.08, 0, 1.48, 0);
  part(0.22, 0.24, 0.22, 0, 1.63, 0);
  g.userData.legs = [legL, legR];
  return g;
}

/**
 * Where the figure walks: the middle of every tread at its height, through each landing,
 * up to the upper level. Points are in cm (plan x, y, height).
 */
function walkPath(pieces) {
  const first = pieces[0];
  const pts = [{ ...at(first.c, first.h, -LEAD, 0), z: 0 }];
  for (const p of pieces) {
    if (p.kind === "flight") {
      pts.push({ ...at(p.c, p.h, -Math.min(16, first === p ? 16 : 10), 0), z: p.z0 });
      for (const t of p.treads) pts.push({ ...at(p.c, p.h, (t.s0 + t.s1) / 2, 0), z: t.z });
    } else {
      const enter = at(p.c, p.h, Math.min(30, p.depth / 4), 0);
      pts.push({ ...enter, z: landingLevel(p, enter) });
      for (const q of p.walk) pts.push({ ...q, z: landingLevel(p, q) });
    }
  }
  const last = pieces[pieces.length - 1];
  const len = last.length;
  pts.push({ ...at(last.c, last.h, len + 16, 0), z: last.z1 });
  pts.push({ ...at(last.c, last.h, len + TOP_LENGTH * 0.6, 0), z: last.z1 });
  return pts;
}

/**
 * The stair in 3D, to scale, with a 1.75 m figure that can walk it.
 * Drag to orbit, scroll or pinch to zoom.
 */
export default function Stairs3D({ stair, pieces, crossings, width }) {
  const mountRef = useRef(null);
  const three = useRef(null); // { renderer, scene, camera, controls, group, figure, render, fit }
  const [failed, setFailed] = useState(false);
  const [walking, setWalking] = useState(false);
  const walkRef = useRef({ raf: 0 });

  // Renderer, camera, lights and ground: once
  useEffect(() => {
    const mount = mountRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setFailed(true);
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(COLORS.ground);
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight("#ffffff", "#a3e635", 1.1));
    const sun = new THREE.DirectionalLight("#ffffff", 1.6);
    sun.position.set(-6, 12, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 0.5, far: 50 });
    scene.add(sun);
    scene.add(sun.target);

    // The ground keeps the page's paper colour (unlit); shadows fall on a see-through layer above it
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: COLORS.ground }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.004;
    scene.add(ground);
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.18 }));
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = -0.002;
    shade.receiveShadow = true;
    scene.add(shade);
    const grid = new THREE.GridHelper(40, 40, COLORS.grid, COLORS.grid);
    grid.position.y = 0.001;
    scene.add(grid);

    const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 500);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.maxPolarAngle = Math.PI / 2 - 0.03; // stay above the ground
    controls.minDistance = 1.5;
    controls.maxDistance = 80;

    const group = new THREE.Group();
    scene.add(group);
    const figure = makeFigure();
    scene.add(figure);

    const render = () => renderer.render(scene, camera);
    controls.addEventListener("change", render);

    const fit = () => {
      const box = new THREE.Box3().setFromObject(group).union(new THREE.Box3().setFromObject(figure));
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3());
      // from the front, a little above, on the side the stair starts from
      const dir = new THREE.Vector3(three.current?.startHeading === 2 ? 0.75 : -0.75, 0.62, 1).normalize();
      // as close as every part of the stair, and the whole figure, still fits with a margin
      const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
      const up = dir.clone().cross(right);
      const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.88;
      const tanH = tanV * camera.aspect;
      let dist = 4;
      const corner = new THREE.Vector3();
      for (const part of [...group.children, figure]) {
        const b = new THREE.Box3().setFromObject(part);
        if (b.isEmpty()) continue;
        for (let i = 0; i < 8; i++) {
          corner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).sub(center);
          dist = Math.max(dist, corner.dot(dir) + Math.max(Math.abs(corner.dot(right)) / tanH, Math.abs(corner.dot(up)) / tanV));
        }
      }
      camera.position.copy(center).addScaledVector(dir, dist);
      controls.target.copy(center);
      sun.target.position.copy(center);
      controls.update();
      render();
    };

    const resize = () => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      render();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    three.current = { renderer, scene, camera, controls, group, figure, render, fit, resize, lastSize: null };
    resize();
    return () => {
      cancelAnimationFrame(walkRef.current.raf);
      ro.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        o.geometry?.dispose?.();
        o.material?.dispose?.();
      });
      renderer.dispose();
      renderer.domElement.remove();
      three.current = null;
    };
  }, []);

  // The stair itself: rebuilt whenever it changes
  const key = `${stair.key}|${stair.tread}|${stair.topTread}|${stair.slope}|${width}|${pieces.map((p) => `${p.id}${p.h}${p.turn ?? ""}${p.depth ?? ""}${p.flow ?? ""}${p.risers ?? ""}`).join(",")}|${crossings.map((c) => `${c.upper.id}${c.ok}`).join(",")}`;

  useEffect(() => {
    const t = three.current;
    if (!t) return;
    cancelAnimationFrame(walkRef.current.raf);
    setWalking(false);
    // clear
    t.group.traverse((o) => {
      o.geometry?.dispose?.();
      o.material?.dispose?.();
    });
    t.group.clear();

    // A piece that passes over another stands on a slab; everything else sits on the ground
    const overhead = new Set(crossings.map((c) => c.upper.id));
    const low = new Set(crossings.filter((c) => !c.ok).map((c) => c.upper.id));
    const add = (o) => o && t.group.add(o);
    const w = width;

    for (const p of pieces) {
      const colour = low.has(p.id) ? COLORS.low : p.kind === "flight" ? COLORS.flight : COLORS.landing;
      if (p.kind === "flight") {
        for (const st of p.treads) {
          const bottom = overhead.has(p.id) ? st.z - stair.riser - STRUCTURE : GROUND;
          add(block(at(p.c, p.h, st.s0, -w / 2), at(p.c, p.h, st.s1, w / 2), bottom, st.z, colour));
        }
      } else {
        add(slopedBlock(p.box, (z) => (overhead.has(p.id) ? z - STRUCTURE : GROUND), (q) => landingLevel(p, q), colour));
      }
    }
    // The upper level the stair arrives at
    const last = pieces[pieces.length - 1];
    const topLevel = last.z1;
    add(block(at(last.c, last.h, last.length, -w / 2), at(last.c, last.h, last.length + TOP_LENGTH, w / 2), overhead.has(last.id) ? topLevel - STRUCTURE : GROUND, topLevel, COLORS.top));

    // The figure waits at the bottom, facing up the stair
    const path = walkPath(pieces);
    t.figure.position.copy(world(path[0].x, path[0].y, path[0].z));
    t.figure.rotation.y = (pieces[0].h * Math.PI) / 2;
    t.path = path;
    t.startHeading = pieces[0].h;

    // Re-frame when the stair has changed shape noticeably, otherwise keep the user's view
    const box = new THREE.Box3().setFromObject(t.group);
    const size = box.getSize(new THREE.Vector3());
    const mid = box.getCenter(new THREE.Vector3());
    const prev = t.lastSize;
    const moved = t.lastMid && mid.distanceTo(t.lastMid) > 0.6; // e.g. flipped to climb the other way
    if (!prev || moved || Math.abs(size.x - prev.x) > 0.6 || Math.abs(size.z - prev.z) > 0.6 || Math.abs(size.y - prev.y) > 0.4) t.fit();
    else t.render();
    t.lastSize = size;
    t.lastMid = mid;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const walk = () => {
    const t = three.current;
    if (!t || !t.path) return;
    cancelAnimationFrame(walkRef.current.raf);
    const pts = t.path.map((p) => world(p.x, p.y, p.z));
    // time per segment: one step's worth for each tread, more for long flat stretches
    const durs = pts.slice(1).map((p, i) => Math.max(SECONDS_PER_STEP, (Math.hypot(p.x - pts[i].x, p.z - pts[i].z) / 0.3) * SECONDS_PER_STEP));
    const total = durs.reduce((a, b) => a + b, 0);
    setWalking(true);
    const t0 = performance.now();
    const tick = (now) => {
      let el = (now - t0) / 1000;
      if (el >= total) {
        el = total - 1e-6;
      }
      let i = 0;
      while (i < durs.length - 1 && el > durs[i]) el -= durs[i++];
      const f = Math.min(1, el / durs[i]);
      const a = pts[i];
      const b = pts[i + 1];
      t.figure.position.set(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f);
      if (Math.hypot(b.x - a.x, b.z - a.z) > 1e-4) t.figure.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x);
      const swing = Math.sin((now - t0) / 1000 * Math.PI * 2 / (SECONDS_PER_STEP * 2)) * 0.45;
      t.figure.userData.legs[0].rotation.z = swing;
      t.figure.userData.legs[1].rotation.z = -swing;
      t.render();
      if ((now - t0) / 1000 < total) walkRef.current.raf = requestAnimationFrame(tick);
      else {
        t.figure.userData.legs.forEach((l) => (l.rotation.z = 0));
        t.render();
        setWalking(false);
      }
    };
    walkRef.current.raf = requestAnimationFrame(tick);
  };

  const resetFigure = () => {
    const t = three.current;
    if (!t || !t.path) return;
    cancelAnimationFrame(walkRef.current.raf);
    setWalking(false);
    const p = t.path[0];
    t.figure.position.copy(world(p.x, p.y, p.z));
    t.figure.rotation.y = (t.startHeading * Math.PI) / 2;
    t.figure.userData.legs.forEach((l) => (l.rotation.z = 0));
    t.render();
  };

  if (failed) {
    return <div className="border-4 border-dashed border-black bg-lime-100 p-6 text-center text-sm font-bold uppercase text-lime-800">3D needs WebGL, which this browser has turned off</div>;
  }

  return (
    <div className="relative w-full min-w-0 border-4 border-black bg-lime-50 shadow-[4px_4px_0px_#000] overflow-hidden">
      <div ref={mountRef} className="h-[360px] sm:h-[440px] w-full cursor-grab active:cursor-grabbing touch-none" aria-label="The stair in 3D, with a 1.75 m figure" role="img" />
      <div className="absolute left-2 top-2 flex gap-2">
        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          onClick={walk}
          disabled={walking}
          className="flex h-9 items-center gap-1.5 border-4 border-black bg-lime-500 px-3 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-lime-400 disabled:opacity-60"
        >
          <Footprints className="h-4 w-4" strokeWidth={3} />
          {walking ? "Walking…" : "Walk up"}
        </motion.button>
        <button
          type="button"
          onClick={resetFigure}
          title="Back to the bottom"
          aria-label="Figure back to the bottom"
          className="flex h-9 w-9 items-center justify-center border-4 border-black bg-white shadow-[3px_3px_0px_#000] hover:bg-lime-100"
        >
          <RotateCcw className="h-4 w-4" strokeWidth={3} />
        </button>
        <button
          type="button"
          onClick={() => three.current?.fit()}
          title="Fit the view"
          aria-label="Fit the view"
          className="flex h-9 w-9 items-center justify-center border-4 border-black bg-white shadow-[3px_3px_0px_#000] hover:bg-lime-100"
        >
          <Maximize className="h-4 w-4" strokeWidth={3} />
        </button>
      </div>
      <div className="pointer-events-none absolute bottom-2 left-2 border-2 border-black bg-white px-1.5 py-0.5 text-[10px] font-black uppercase">Figure 1.75 m · grid 1 m</div>
      <div className="pointer-events-none absolute bottom-2 right-2 hidden border-2 border-black bg-white px-1.5 py-0.5 text-[10px] font-black uppercase sm:block">Drag to turn · scroll to zoom</div>
    </div>
  );
}
