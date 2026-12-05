import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { LAYOUT, warehouseLayout, type Loc } from "@/lib/almoxarifado-stock";

export type SlotState = "ok" | "low";
const COLORS = { ok: 0x64748b, low: 0xf59e0b, hit: 0xdc2626, rack: 0x94a3b8, shelf: 0xcbd5e1, floor: 0xf1f5f9 };

/**
 * Modelo 3D do almoxarifado gerado das localizações (rua = fileira de estantes, estante = coluna, nível = prateleira).
 * Caixa cinza = posição com saldo; âmbar = abaixo do mínimo; vermelho pulsando = resultado da busca (a câmera vai até ele).
 * Clique numa caixa chama onPick com o id da localização.
 */
export default function Warehouse3D({ locations, slots, highlight, onPick }: {
  locations: Loc[]; slots: Map<string, SlotState>; highlight: string[]; onPick?: (locationId: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ setHighlight: (ids: string[]) => void } | null>(null);
  const pick = useRef(onPick); pick.current = onPick;
  const hl = useRef(highlight); hl.current = highlight;

  useEffect(() => {
    const el = host.current!;
    const L = warehouseLayout(locations);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
    const span = Math.max(L.width, L.length, 4);
    camera.position.set(span * 0.7, span * 0.75, span * 0.95);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.maxPolarAngle = Math.PI / 2.05; controls.minDistance = 2; controls.maxDistance = span * 4;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(span, span * 2, span * 0.5); scene.add(sun);

    const disposables: { dispose: () => void }[] = [];
    const track = <T extends { dispose: () => void }>(x: T) => { disposables.push(x); return x; };
    const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(L.width + 4, L.length + 4)), track(new THREE.MeshStandardMaterial({ color: COLORS.floor })));
    floor.rotation.x = -Math.PI / 2; scene.add(floor);

    // Estrutura das estantes (montantes e prateleiras), uma fileira por rua.
    const rackMat = track(new THREE.MeshStandardMaterial({ color: COLORS.rack, metalness: 0.3, roughness: 0.6 }));
    const shelfMat = track(new THREE.MeshStandardMaterial({ color: COLORS.shelf, transparent: true }));
    const height = L.levels * LAYOUT.levelH;
    const postGeo = track(new THREE.BoxGeometry(0.05, height + 0.1, 0.05));
    const shelfGeo = track(new THREE.BoxGeometry(L.width, 0.03, LAYOUT.depth));
    L.aisles.forEach((a, i) => {
      const z = i * (LAYOUT.depth + LAYOUT.aisleGap) - L.length / 2 + LAYOUT.depth / 2;
      for (let b = 0; b <= L.bays; b++) for (const dz of [-1, 1]) {
        const p = new THREE.Mesh(postGeo, rackMat); p.position.set(b * LAYOUT.bayW - L.width / 2, (height + 0.1) / 2, z + dz * (LAYOUT.depth / 2 - 0.03)); scene.add(p);
      }
      for (let l = 0; l <= L.levels; l++) { const s = new THREE.Mesh(shelfGeo, shelfMat); s.position.set(0, l * LAYOUT.levelH + 0.015, z); scene.add(s); }
      const label = textSprite(`Rua ${a}`); track(label.material); track(label.material.map!);
      label.position.set(-L.width / 2 - 0.2, height + 0.35, z); scene.add(label);
    });

    // Caixas das posições com saldo (uma InstancedMesh: aguenta milhares de posições).
    const ids = locations.filter((l) => slots.has(l.id)).map((l) => l.id);
    const boxGeo = track(new THREE.BoxGeometry(LAYOUT.bayW * 0.78, LAYOUT.levelH * 0.62, LAYOUT.depth * 0.8));
    const boxMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true }));
    const boxes = new THREE.InstancedMesh(boxGeo, boxMat, Math.max(ids.length, 1)); boxes.count = ids.length;
    const m = new THREE.Matrix4(); const c = new THREE.Color();
    ids.forEach((id, k) => {
      const p = L.pos.get(id)!; m.makeTranslation(p.x, p.y - LAYOUT.levelH / 2 + 0.03 + LAYOUT.levelH * 0.31, p.z); boxes.setMatrixAt(k, m);
      boxes.setColorAt(k, c.setHex(COLORS[slots.get(id) ?? "ok"]));
    });
    scene.add(boxes);

    // Destaque da busca: caixa vermelha pulsando + seta acima da posição.
    const hitGeo = track(new THREE.BoxGeometry(LAYOUT.bayW * 0.92, LAYOUT.levelH * 0.9, LAYOUT.depth * 0.95));
    const hitMat = track(new THREE.MeshStandardMaterial({ color: COLORS.hit, transparent: true, opacity: 0.55, emissive: COLORS.hit, emissiveIntensity: 0.4 }));
    const coneGeo = track(new THREE.ConeGeometry(0.15, 0.35, 16));
    const hits = new THREE.Group(); scene.add(hits);
    const target = new THREE.Vector3(0, 0, 0); let moving = false;
    function setHighlight(list: string[]) {
      hits.clear();
      const pts = list.map((id) => L.pos.get(id)).filter(Boolean) as { x: number; y: number; z: number }[];
      for (const p of pts) {
        const h = new THREE.Mesh(hitGeo, hitMat); h.position.set(p.x, p.y, p.z); hits.add(h);
        const cone = new THREE.Mesh(coneGeo, hitMat); cone.rotation.x = Math.PI; cone.position.set(p.x, height + 0.45, p.z); hits.add(cone);
      }
      // Com busca, o resto fica translúcido para a posição aparecer mesmo atrás de outra estante.
      boxMat.opacity = pts.length ? 0.18 : 1; shelfMat.opacity = pts.length ? 0.35 : 1; boxMat.depthWrite = shelfMat.depthWrite = !pts.length;
      if (pts.length) { target.set(pts[0]!.x, pts[0]!.y, pts[0]!.z); moving = true; }
    }
    api.current = { setHighlight };
    setHighlight(hl.current);

    const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2(); let downAt = { x: 0, y: 0 };
    const onDown = (e: PointerEvent) => { downAt = { x: e.clientX, y: e.clientY }; moving = false; };
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 4) return; // arrastou: é giro da câmera
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObject(boxes)[0];
      if (hit?.instanceId != null) pick.current?.(ids[hit.instanceId]!);
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);

    const resize = () => { const w = el.clientWidth, h = el.clientHeight || 1; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();
    let raf = 0; const t0 = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (moving) { controls.target.lerp(target, 0.08); if (controls.target.distanceTo(target) < 0.01) moving = false; }
      hitMat.opacity = 0.35 + 0.3 * (0.5 + 0.5 * Math.sin((performance.now() - t0) / 250));
      controls.update(); renderer.render(scene, camera);
    };
    loop();
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onDown); renderer.domElement.removeEventListener("pointerup", onUp);
      boxes.dispose(); for (const d of disposables) d.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); api.current = null;
    };
    // O modelo é refeito quando muda a estrutura ou o saldo; a busca só troca o destaque.
  }, [locations, slots]);

  useEffect(() => { api.current?.setHighlight(highlight); }, [highlight]);

  return <div ref={host} className="h-full min-h-72 w-full cursor-grab overflow-hidden rounded-xl active:cursor-grabbing" role="img" aria-label="Modelo 3D do almoxarifado: arraste para girar, role para aproximar, clique numa caixa para ver os itens" />;
}

function textSprite(text: string) {
  const cv = document.createElement("canvas"); cv.width = 256; cv.height = 96;
  const g = cv.getContext("2d")!; g.font = "600 48px system-ui, sans-serif"; g.fillStyle = "#334155"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 128, 48);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true }));
  sp.scale.set(1.2, 0.45, 1); return sp;
}
