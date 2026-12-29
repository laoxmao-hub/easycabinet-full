/**
 * Thao tác dùng chung cho các khung 3D, theo cách của SketchUp:
 * - Xoay quanh ĐIỂM TRÊN MÔ HÌNH nằm dưới con trỏ (điểm đó đứng yên trên màn hình), không trôi theo quán tính.
 * - Chuột: trái hoặc nút giữa xoay, phải hoặc Shift + nút giữa kéo, lăn để phóng vào con trỏ.
 * - Ngón tay: 1 ngón xoay, 2 ngón kéo và phóng. Nút bàn tay: đổi chuột trái / 1 ngón thành kéo.
 */
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Hand } from 'lucide-react';

/** Camera trực giao: lấy cả phần phía sau camera để xoay gần không bị cắt mất mô hình */
export const CAT_GAN = -500;

/** Xoay camera và điểm nhìn quanh `tam`, giữ trục đứng (không nghiêng màn hình). */
export function xoayQuanhDiem(camera: THREE.Camera, target: THREE.Vector3, tam: THREE.Vector3, ngang: number, doc: number) {
  const huong = camera.position.clone().sub(target);
  const goc = new THREE.Spherical().setFromVector3(huong);
  const phi = THREE.MathUtils.clamp(goc.phi + doc, 0.01, Math.PI - 0.01);
  const phai = new THREE.Vector3(Math.cos(goc.theta), 0, -Math.sin(goc.theta));
  const q = new THREE.Quaternion().setFromAxisAngle(phai, phi - goc.phi);
  q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ngang));
  camera.position.sub(tam).applyQuaternion(q).add(tam);
  target.sub(tam).applyQuaternion(q).add(tam);
}

function XoayNhuSketchUp({ controlsRef, cheDoKeo }: { controlsRef: React.RefObject<any>; cheDoKeo: boolean }) {
  const { gl, scene, events, invalidate } = useThree();
  const keo = useRef(cheDoKeo);
  keo.current = cheDoKeo;

  useEffect(() => {
    const el = ((events.connected as HTMLElement | undefined) || gl.domElement) as HTMLElement;
    const tay = new Set<number>();
    let dang: { id: number; x: number; y: number; tam: THREE.Vector3 } | null = null;

    const diemTren = (x: number, y: number): THREE.Vector3 | null => {
      const camera = controlsRef.current.object as THREE.Camera;
      const tia = new THREE.Raycaster();
      tia.setFromCamera(new THREE.Vector2(x, y), camera);
      if ((camera as THREE.OrthographicCamera).isOrthographicCamera) tia.ray.origin.addScaledVector(tia.ray.direction, CAT_GAN);
      const ds: THREE.Object3D[] = [];
      scene.traverseVisible((o: any) => { if (o.isMesh) ds.push(o); });
      return tia.intersectObjects(ds, false)[0]?.point ?? null;
    };

    const xuong = (e: PointerEvent) => {
      const c = controlsRef.current;
      if (!c) return;
      if (e.pointerType === 'touch') {
        tay.add(e.pointerId);
        // Ngón thứ hai: nhường cho kéo / phóng
        if (tay.size > 1) { dang = null; return; }
        if (keo.current) return;
      } else {
        const nutXoay = e.button === 1 || e.button === (keo.current ? 2 : 0);
        if (!nutXoay || e.shiftKey || e.ctrlKey || e.metaKey) return;
      }
      const k = el.getBoundingClientRect();
      const tam = diemTren(((e.clientX - k.left) / k.width) * 2 - 1, 1 - ((e.clientY - k.top) / k.height) * 2)
        || diemTren(0, 0) || c.target.clone();
      dang = { id: e.pointerId, x: e.clientX, y: e.clientY, tam };
    };

    const di = (e: PointerEvent) => {
      const c = controlsRef.current;
      if (!dang || !c || e.pointerId !== dang.id) return;
      const v = (2 * Math.PI) / Math.max(600, el.clientHeight);
      xoayQuanhDiem(c.object, c.target, dang.tam, -(e.clientX - dang.x) * v, -(e.clientY - dang.y) * v);
      dang.x = e.clientX;
      dang.y = e.clientY;
      c.update();
      invalidate();
    };

    const len = (e: PointerEvent) => {
      tay.delete(e.pointerId);
      if (dang?.id === e.pointerId) dang = null;
    };

    // Nút giữa: chặn chế độ tự cuộn trang của trình duyệt
    const chanCuon = (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); };

    el.addEventListener('pointerdown', xuong);
    el.addEventListener('pointermove', di);
    el.addEventListener('mousedown', chanCuon);
    window.addEventListener('pointerup', len);
    window.addEventListener('pointercancel', len);
    return () => {
      el.removeEventListener('pointerdown', xuong);
      el.removeEventListener('pointermove', di);
      el.removeEventListener('mousedown', chanCuon);
      window.removeEventListener('pointerup', len);
      window.removeEventListener('pointercancel', len);
    };
  }, [gl, scene, events.connected, invalidate, controlsRef]);

  return null;
}

/** Đặt trong <Canvas>. Kéo và phóng do OrbitControls lo, xoay do `XoayNhuSketchUp`. */
export function DieuKhien3D({ controlsRef, cheDoKeo }: { controlsRef: React.RefObject<any>; cheDoKeo: boolean }) {
  return (
    <>
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableRotate={false}
        enableZoom
        enablePan
        enableDamping={false}
        zoomToCursor
        zoomSpeed={1.8}
        mouseButtons={{
          LEFT: cheDoKeo ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.ROTATE,
          RIGHT: cheDoKeo ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN,
        }}
        touches={{
          ONE: cheDoKeo ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE,
          TWO: THREE.TOUCH.DOLLY_PAN,
        }}
      />
      <XoayNhuSketchUp controlsRef={controlsRef} cheDoKeo={cheDoKeo} />
    </>
  );
}

export function NutKeo3D({ bat, onDoi }: { bat: boolean; onDoi: () => void }) {
  const nhan = bat ? 'Đang kéo. Bấm để chuyển về xoay' : 'Đang xoay. Bấm để chuyển sang kéo';
  return (
    <button type="button" onClick={onDoi} title={nhan} aria-label={nhan} aria-pressed={bat}
      className={`p-2 backdrop-blur-sm rounded-lg shadow-lg transition-all border cursor-pointer ${
        bat ? 'text-indigo-600 bg-indigo-100 border-indigo-200' : 'bg-white/95 text-slate-700 hover:text-indigo-600 border-slate-200'
      }`}>
      <Hand size={14} />
    </button>
  );
}
