/**
 * Thao tác dùng chung cho các khung 3D: xoay, kéo (pan), thu phóng.
 * - Chuột: trái xoay, phải kéo, lăn để phóng. Ngón tay: 1 ngón xoay, 2 ngón kéo và phóng.
 * - Bật nút bàn tay: chuột trái / 1 ngón chuyển thành kéo.
 */
import * as THREE from 'three';
import { Hand } from 'lucide-react';

export const thaoTac3D = (cheDoKeo: boolean) => ({
  enableRotate: true,
  enableZoom: true,
  enablePan: true,
  zoomToCursor: true,
  mouseButtons: {
    LEFT: cheDoKeo ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: cheDoKeo ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN,
  },
  touches: {
    ONE: cheDoKeo ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE,
    TWO: THREE.TOUCH.DOLLY_PAN,
  },
});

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
