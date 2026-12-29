import React, { useEffect, Suspense, useState, useRef, useMemo } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import { isGlassMaterial, applyGlassMaterial } from '../../lib/glassMaterials';
import { normalizeGlbUrl } from '../../lib/glbUrl';
import { Focus, AlertCircle } from 'lucide-react';export interface MatchLogEntry {
 name: string;
  /** Tên object đã bỏ "/" và "." để hiển thị/đối chiếu key: "BAT.T1" → "BATT1" */
  displayName?: string;
 state: 'clear' | 'faded' | 'hidden';
 matchedKey?: string;
 fadedKey?: string;
 clearKey?: string;
}

interface ModelProps {
 url: string;
 moduleName: string | string[];
 onLoad: (scene: THREE.Group) => void;
 onMatchLog?: (logs: MatchLogEntry[]) => void;
 customFadedKeys?: string[];
 customClearKeys?: string[];
 clearKeyExcludes?: string[];
 fadedKeyExcludes?: string[];
 /** Trạng thái gán tay theo tên mesh: có → bỏ khớp key theo tên, mesh không có trong map = faded */
 stateOverrides?: Record<string, 'clear' | 'faded' | 'hidden'> | null;
}

interface ModuleThreeViewerProps {
 url: string;
 moduleName: string | string[];
 cameraAngle?: number;
 onMatchLog?: (logs: MatchLogEntry[]) => void;
 customFadedKeys?: string[];
 customClearKeys?: string[];
 clearKeyExcludes?: string[];
 fadedKeyExcludes?: string[];
 /** Trạng thái gán tay theo tên mesh: có → bỏ khớp key theo tên, mesh không có trong map = faded */
 stateOverrides?: Record<string, 'clear' | 'faded' | 'hidden'> | null;
}

// ----------------------------------------------------------------------
// HELPER FUNCTIONS FOR CLEANING AND COMPARING
// ----------------------------------------------------------------------

export function cleanBlenderAndThreeSuffix(name: string): string {
 if (!name) return '';
 let clean = name.trim();
 clean = clean.replace(/^([A-Z])[-_]/, '');
 // Bỏ suffix hướng: -Phải, -Trái, -Trên, -Dưới, -Giữa, -Đầu, ...
 clean = clean.replace(/-\p{L}+$/u, '');
 clean = clean.replace(/\.\d+$/, '');
 clean = clean.replace(/_primitive\d+$/i, '');
 clean = clean.replace(/_\d+$/, '');
 // Bỏ 3 ký tự cuối nếu là số (đuôi instance/padding): BUITT3001→BUITT3, KITT1000→KITT1
 clean = clean.replace(/\d{3}$/, '');
 return clean;
}

/**
 * Khoá so khớp: bỏ dấu, bỏ mọi ký tự phân cách.
 * Tên mesh trong file GLB hay có dấu chấm: "G-CRM026_Bạ tăng dày_BLV3.K1 (Loose Mesh)".
 * Clear key của module là "BLV3K1" (bỏ dấu chấm) nên phải so trên dạng đã bỏ phân cách.
 */
export function cleanKeyToCompare(str: string): string {
 if (!str) return '';
 return str
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .replace(/[^a-z0-9]/g, '');
}

export function cleanAndNormalize(str: string): string {
 if (!str) return '';
 return str
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .replace(/[^a-z0-9]/g, '');
}

export function extractGroupSuffixCleaned(name: string): string {
 const cleanedName = cleanBlenderAndThreeSuffix(name);
 if (!cleanedName) return '';
 const norm = cleanedName.toLowerCase();
 const entIdx = norm.indexOf('ent');
 if (entIdx !== -1) {
  const rawSuffix = norm.substring(entIdx);
  return rawSuffix.replace(/[^a-z0-9]/g, '');
 }
 const lastUnderscore = norm.lastIndexOf('_');
 if (lastUnderscore !== -1 && lastUnderscore < norm.length - 1) {
  const rawSuffix = norm.substring(lastUnderscore);
  return rawSuffix.replace(/[^a-z0-9]/g, '');
 }
 return '';
}

export function cleanCoreName(fullName: string): string {
 const cleanedName = cleanBlenderAndThreeSuffix(fullName);
 if (!cleanedName) return '';
 const norm = cleanedName.toLowerCase();
 let core = norm;
 const entIdx = norm.indexOf('ent');
 if (entIdx !== -1) {
  core = norm.substring(0, entIdx);
 } else {
  const lastUnderscore = norm.lastIndexOf('_');
  if (lastUnderscore !== -1) {
   core = norm.substring(0, lastUnderscore);
  }
 }
 if (core.endsWith('_')) {
  core = core.substring(0, core.length - 1);
 }
 return core
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .replace(/[^a-z0-9]/g, '');
}

export function isMainComponent(meshName: string, targetModuleName: string | string[]): boolean {
 if (Array.isArray(targetModuleName)) {
  return targetModuleName.some(name => isMainComponent(meshName, name));
 }

 const cleanMesh = cleanBlenderAndThreeSuffix(meshName);
 const cleanTarget = cleanBlenderAndThreeSuffix(targetModuleName);

 const normMesh = cleanAndNormalize(cleanMesh);
 const normTarget = cleanAndNormalize(cleanTarget);

 if (!normMesh || !normTarget) return false;

 if (normMesh === normTarget) return true;

 const suffixMesh = extractGroupSuffixCleaned(cleanMesh);
 const suffixTarget = extractGroupSuffixCleaned(cleanTarget);

 if (suffixMesh && suffixTarget && suffixMesh !== suffixTarget) {
  return false;
 }

 const coreMesh = cleanCoreName(cleanMesh);
 const coreTarget = cleanCoreName(cleanTarget);

 if (!coreMesh || !coreTarget) return false;

 if (coreTarget.length <= 8) {
  if (coreMesh === coreTarget) return true;
  if (!coreMesh.startsWith(coreTarget)) return false;
  // Sau key còn chữ số là module khác (T1 ≠ T11/T10); đuôi số đã được bỏ 3 ký tự ở trên
  return !/^\d/.test(coreMesh.substring(coreTarget.length));
 }

 return coreMesh.includes(coreTarget) || coreTarget.includes(coreMesh);
}

// ----------------------------------------------------------------------
// PRE-CHECK: verify module exists in GLB (headless, no React)
// ----------------------------------------------------------------------

// ----------------------------------------------------------------------
// THREE.JS MODEL COMPONENT
// ----------------------------------------------------------------------

/** Phần không được chọn: xám nhạt, gần trong suốt để làm nền */
const DO_MO_NEN = 0.06;
const MAU_NEN = 0x94a3b8;
/** Viền của cấu kiện đang xem */
const MAU_VIEN_CHON = 0xea580c;

function Model({ url, moduleName, onLoad, onMatchLog, customFadedKeys = [], customClearKeys = [], clearKeyExcludes = [], fadedKeyExcludes = [], stateOverrides = null }: ModelProps) {
  const { scene } = useGLTF(normalizeGlbUrl(url));

  // useGLTF cache scene theo URL và trả về CÙNG object cho mọi viewer/remount.
  // Tuyệt đối KHÔNG mutate scene gốc (ẩn mesh, thay material, thêm wireframe...) —
  // nếu không nhiều viewer/remount cùng URL sẽ đè trạng thái lẫn nhau → object mất material/ẩn sai.
  // Mỗi viewer dùng 1 bản clone riêng.
  const workScene = useMemo(() => {
   if (!scene) return null;
   const clone = scene.clone(true);
   // Object3D.clone() JSON-clone userData (Material không serializable đúng) → dọn để
   // traverse capture lại material gốc sạch sẽ.
   clone.traverse((o: any) => {
    delete o.userData.originalMaterial;
   });
   return clone;
  }, [scene]);

  useEffect(() => {
   if (!workScene) return;

   onLoad(workScene);

    const moduleNames = Array.isArray(moduleName) ? moduleName : [moduleName];

     // Parse tên module:
     // 1 underscore + dot: JINB1_KIT.T1 → faded=KIT, clear=KITT1
     // Nhiều underscore + dot: NBT026_Cánh phải_FB19.T1 → faded=FB19T1, clear=Cánh_phải_FB19T1
     // Không dot: CFS026_BQT → faded=BQT, clear=BQT
     const parseModuleName = (name: string): { fadedKey: string; clearKey: string; underscoreCount: number } => {
      const firstUnderscore = name.indexOf('_');
      const rightPart = firstUnderscore !== -1 ? name.substring(firstUnderscore + 1) : name;

      let fadedKey = '';
      let clearKey = '';

      const rightSegments = rightPart.split('_');
      const underscoreCount = rightSegments.length - 1;
      const lastSeg = rightSegments[rightSegments.length - 1] || '';
      const lastDotIdx = lastSeg.indexOf('.');

      if (lastDotIdx !== -1) {
        const segPrefix = lastSeg.substring(0, lastDotIdx);
        const segSuffix = lastSeg.substring(lastDotIdx + 1);
        if (rightSegments.length <= 1) {
          // 1 underscore + dot: JINB1_KIT.T1 → faded=KIT, clear=KITT1
          fadedKey = segPrefix;
          clearKey = segPrefix + segSuffix;
        } else {
          // Nhiều underscore + dot: NBT026_Cánh phải_FB19.T1 → faded=FB19T1, clear=Cánh_phải_FB19T1
          fadedKey = segPrefix + segSuffix;
          const prefixSegments = rightSegments.slice(0, -1).join('_');
          clearKey = prefixSegments ? prefixSegments + '_' + segPrefix + segSuffix : segPrefix + segSuffix;
        }
      } else {
        fadedKey = lastSeg;
        // Module không có dot: faded = lastSeg, clear = ghép đủ phần
        if (rightSegments.length > 1) {
          const prefixSegments = rightSegments.slice(0, -1).join('_');
          clearKey = prefixSegments ? prefixSegments + '_' + lastSeg : lastSeg;
        } else {
          clearKey = lastSeg;
        }
      }

      return { fadedKey: fadedKey.replace(/\s+/g, '_'), clearKey: clearKey.replace(/\s+/g, '_'), underscoreCount };
     };

    // Lấy fadedKey, clearKey từ custom hoặc parsed
    const parsedModules = moduleNames.map(name => parseModuleName(name));
    // Nhiều tên module (vd kiện CTHT chứa nhiều cấu kiện) → gộp khoá của tất cả để clear đủ các object
    const parsedFadedList = parsedModules.map(m => (m.fadedKey || '').toLowerCase()).filter(Boolean);
    const parsedClearList = parsedModules.map(m => (m.clearKey || '').toLowerCase()).filter(Boolean);
    const parsedFaded = parsedFadedList[0] || '';
    const parsedClear = parsedClearList[0] || '';

    const customFadedOrig = customFadedKeys.map(k => k.trim()).filter(Boolean);
    const customClearOrig = customClearKeys.map(k => k.trim()).filter(Boolean);
    const hasCustomFaded = customFadedOrig.length > 0;
    const hasCustomClear = customClearOrig.length > 0;

    // Ưu tiên logic áp dụng key:
    // 1. Có custom faded + custom clear → faded = custom faded, clear = custom faded + custom clear
    // 2. Có custom faded, không có custom clear → faded = custom faded, clear = parse key tự động
    // 3. Không có custom faded, có custom clear → faded = parse key, clear = custom clear
    // 4. Không có custom nào → faded & clear từ parse key tự động
    let fadedKeys: string[] = [];
    let clearKeyParts: string[] = [];
    let moduleFadedKey = '';
    let moduleClearKey = '';

    if (hasCustomFaded && hasCustomClear) {
      // 1. Có cả custom faded + custom clear → clear = faded + clear ghép nối
      fadedKeys = customFadedOrig.map(k => k.toLowerCase());
      const combinedL: string[] = [];
      const combinedDisp: string[] = [];
      customFadedOrig.forEach(fk => {
        customClearOrig.forEach(ck => {
          combinedL.push((fk + ck).toLowerCase());
          combinedDisp.push(fk + ck);
        });
      });
      clearKeyParts = combinedL;
      moduleFadedKey = customFadedOrig.join(', ');
      moduleClearKey = combinedDisp.join(', ');
    } else if (hasCustomFaded) {
      // 2. Chỉ có custom faded → clear từ parse key
      fadedKeys = customFadedOrig.map(k => k.toLowerCase());
      clearKeyParts = parsedClearList;
      moduleFadedKey = customFadedOrig.join(', ');
      moduleClearKey = parsedClearList.join(', ');
    } else if (hasCustomClear) {
      // Chỉ có custom clear → faded từ parse key, clear = custom clear
      fadedKeys = parsedFadedList;
      clearKeyParts = customClearOrig.map(k => k.toLowerCase());
      moduleFadedKey = parsedFadedList.join(', ');
      moduleClearKey = customClearOrig.join(', ');
    } else {
      // Không có custom nào → parse key cả hai
      fadedKeys = parsedFadedList;
      clearKeyParts = parsedClearList;
      moduleFadedKey = parsedFadedList.join(', ');
      moduleClearKey = parsedClearList.join(', ');
    }

    // Phòng hờ: custom bị lọc sạch → fallback về parse key để không mất matching
    if (fadedKeys.length === 0) fadedKeys = parsedFadedList;
    if (clearKeyParts.length === 0) clearKeyParts = parsedClearList;

    // Nếu fadedKey === clearKey → KHÔNG set state faded, chỉ cho clear/hidden
    // Ví dụ: CFS026_BQT → faded=BQT, clear=BQT → mesh chứa BQT sẽ là clear
    // PHẢI giữ fadedKeys để loop matching vẫn chạy, chỉ skip state 'faded'
    const fadedEqualsClear = fadedKeys.length > 0 && clearKeyParts.length > 0
      && fadedKeys.every(fk => clearKeyParts.includes(fk));

    const excludes: string[] = clearKeyExcludes.map(k => k.toLowerCase()).filter(Boolean);
    const fadedExcludes: string[] = fadedKeyExcludes.map(k => k.toLowerCase()).filter(Boolean);
    const hasMultiUnderscore = (parsedModules[0]?.underscoreCount ?? 0) >= 2;

    // Khoá đã bỏ dấu + bỏ ký tự phân cách để so với tên mesh thật trong GLB
    const fadedKeysCmp = fadedKeys.map(cleanKeyToCompare).filter(Boolean);
    const clearKeysCmp = clearKeyParts.map(cleanKeyToCompare).filter(Boolean);
    const excludesCmp = excludes.map(cleanKeyToCompare).filter(Boolean);
    const fadedExcludesCmp = fadedExcludes.map(cleanKeyToCompare).filter(Boolean);

    const matchLogs: MatchLogEntry[] = [];

    workScene.traverse((child: any) => {
     if (child.isMesh) {
      if (child.userData.isWireframe) return;

      const meshName = child.name || '';

      if (child.material) {
       if (!child.userData.originalMaterial) {
        child.userData.originalMaterial = child.material.clone();
       }
       const freshMat = child.userData.originalMaterial.clone();
       freshMat.uuid = THREE.MathUtils.generateUUID();
       child.material = freshMat;
      }

       const meshLower = meshName.toLowerCase();
       const meshCmp = cleanKeyToCompare(meshName);

       // Mặc định FADED (hiển thị mờ) thay vì HIDDEN (ẩn hẳn): đảm bảo MỌI material luôn
       // nhìn thấy trong CAD view — module đang xem hiện rõ (clear), các phần còn lại hiện mờ.
       // Chỉ các mesh bị LOẠI TRỪ (excludes) mới ẩn hẳn.
       let normalState: 'clear' | 'faded' | 'hidden' = 'faded';
       let matchedKey = '';

       // Loại trừ độc lập theo clear key:
       // Mesh chứa clear key VÀ chứa tên loại trừ (vd T10, T11) → KHÔNG clear VÀ KHÔNG faded (giữ hidden)
       // Ví dụ: clearKey=KITT1, loại trừ=T10 → mesh KITT10 bị ẩn hoàn toàn
       const meshContainsExclude = excludesCmp.some(ex => meshCmp.includes(ex));
       const clearExcluded =
        meshContainsExclude &&
        clearKeysCmp.some(ck => ck && meshCmp.includes(ck));

       // Loại trừ độc lập theo faded key:
       // Mesh khớp faded key (sẽ bị faded) VÀ chứa tên loại trừ (nhiều key, phân cách dấu phẩy/xuống dòng)
       // → bị ẩn hoàn toàn (hidden) — KHÔNG faded VÀ KHÔNG clear
       // Ví dụ: faded key=BẾP, loại trừ=BẾP10 → mesh BẾP10 bị ẩn hẳn
       const meshContainsFadedExclude = fadedExcludesCmp.some(ex => meshCmp.includes(ex));
       const fadedExcluded =
        meshContainsFadedExclude &&
        fadedKeysCmp.some(fk => fk && meshCmp.includes(fk));

       // Logic đơn giản:
       // faded: mesh chứa fadedKey → faded (nếu 2+ underscore thì also check exclude)
       // clear: mesh chứa clearKeyPart → clear
       // loại trừ (faded): mesh chứa fadedKey + exclude → KHÔNG clear
       // loại trừ độc lập (clear key): mesh chứa clearKey + exclude → KHÔNG clear, KHÔNG faded
       // loại trừ độc lập (faded key): mesh khớp fadedKey + chứa tên loại trừ → hidden (KHÔNG faded, KHÔNG clear)
       // loại trừ tự động: clear key kết thúc bằng số, ký tự kế tiếp là số ≠ 0 → KHÔNG clear
       for (const fk of fadedKeysCmp) {
        if (!fk) continue;

        // Check exclude (faded): fadedKey + excludeName → nếu mesh chứa → skip
        const isExcluded = excludesCmp.some(ex => meshCmp.includes(fk + ex));

        // Check faded: mesh contains fadedKey (skip nếu excluded và 2+ underscore)
        const isFaded = meshCmp.includes(fk) && !(hasMultiUnderscore && isExcluded);

        if (isFaded) matchedKey = fk;

        // Check clear: mesh chứa clearKeyPart → clear (skip nếu bị loại trừ)
        if (!isExcluded && !clearExcluded && !fadedExcluded) {
         for (const ck of clearKeysCmp) {
          if (!ck) continue;
          const idx = meshCmp.indexOf(ck);
          if (idx !== -1) {
           // Tự động loại trừ: ký tự sau clearKey là số ≠ 0 → skip
           const afterIdx = idx + ck.length;
           const autoExcluded = afterIdx < meshCmp.length && /[1-9]/.test(meshCmp[afterIdx]);
           if (!autoExcluded) {
            normalState = 'clear';
            matchedKey = ck;
            break;
           }
          }
         }
        }

        if (normalState === 'clear') break;

        // Nếu faded mà chưa clear → faded
        // NHƯNG nếu fadedEqualsClear → KHÔNG set faded, chỉ clear/hidden
        // NHƯNG nếu clearExcluded → KHÔNG faded, giữ hidden
        // NHƯNG nếu fadedExcluded → KHÔNG faded, giữ hidden
        if (isFaded && !fadedEqualsClear && !clearExcluded && !fadedExcluded) {
         normalState = 'faded';
        }
       }

       // Loại trừ (clear key / faded key) → ẩn hẳn, ghi đè mặc định faded
       if (clearExcluded || fadedExcluded) {
        normalState = 'hidden';
       }

       // Trạng thái gán tay (tab Match Log): có override → KHÔNG dùng cách khớp theo tên nữa.
       // Mesh có trong map lấy đúng trạng thái đã gán, mesh còn lại = faded.
       const overrideCount = stateOverrides ? Object.keys(stateOverrides).length : 0;
       if (overrideCount > 0) {
        normalState = stateOverrides![meshName] || 'faded';
        matchedKey = '';
       }

      matchLogs.push({ name: meshName, state: normalState, matchedKey: matchedKey || undefined, fadedKey: moduleFadedKey, clearKey: moduleClearKey });

     // Vật liệu kính (mặt kính) → giữ/áp trong suốt thay vì ép thành đặc
     const isGlassMesh = isGlassMaterial(child.userData.originalMaterial || child.material, child.name || '');

     if (normalState === 'clear') {
      child.visible = true;
      if (child.material) {
       if (isGlassMesh) {
        applyGlassMaterial(child.material, child.userData.originalMaterial);
       } else {
        // Xếp cùng lượt vẽ với phần nền (transparent) nhưng vẽ SAU nó, nên cấu kiện
        // đang xem luôn hiện rõ dù nằm khuất sau tấm khác. Vẫn đặc: opacity = 1.
        child.material.transparent = true;
        child.material.opacity = 1.0;
        child.material.depthWrite = true;
       }
       child.renderOrder = isGlassMesh ? 3 : 2;
      }
     } else if (normalState === 'faded') {
      child.visible = true;
      if (child.material) {
       if (isGlassMesh) applyGlassMaterial(child.material, child.userData.originalMaterial);
       child.material.transparent = true;
       child.material.opacity = DO_MO_NEN;
       // Không ghi độ sâu: nền không che cấu kiện đang xem
       child.material.depthWrite = false;
       // Bỏ vân và màu thật để chỉ cấu kiện đang xem còn màu
       if (child.material.map) child.material.map = null;
       if (child.material.color) child.material.color.setHex(MAU_NEN);
       if ('vertexColors' in child.material) child.material.vertexColors = false;
       child.material.needsUpdate = true;
       child.renderOrder = 0;
      }
     } else {
      child.visible = false;
     }

     // Wireframe edges
     if (child.visible) {
      // Kính KHÔNG vẽ outline: thân kính là transparent (cùng render pass, cùng vị trí với viền)
      // → thứ tự render bất định, viền đen vẽ đè lên thân trong suốt → trông như
      // "chỉ thấy outline đen, không thấy vật thể". Bỏ viền để thân kính hiện rõ.
      const shouldShowOutline = normalState === 'clear' && !isGlassMesh;
      const edgeOpacity = shouldShowOutline ? 1 : 0;
      const hasWireframe = child.children.some((c: any) => c.userData.isWireframe);

      if (shouldShowOutline) {
       if (!hasWireframe) {
        const edges = new THREE.EdgesGeometry(child.geometry);
        const lineMaterial = new THREE.LineBasicMaterial({
         color: MAU_VIEN_CHON,
         transparent: true,
         opacity: edgeOpacity,
        });
        const lineSegments = new THREE.LineSegments(edges, lineMaterial);
        lineSegments.userData.isWireframe = true;
        lineSegments.renderOrder = 4;
        lineSegments.position.copy(child.position);
        lineSegments.rotation.copy(child.rotation);
        lineSegments.scale.copy(child.scale);
        child.add(lineSegments);
       } else {
        child.children.forEach((c: any) => {
         if (c.userData.isWireframe) {
          c.visible = true;
          if (c.material) {
           c.material.transparent = true;
           c.material.opacity = edgeOpacity;
          }
         }
        });
       }
      } else {
       if (hasWireframe) {
        child.children.forEach((c: any) => {
         if (c.userData.isWireframe) {
          c.visible = false;
         }
        });
       }
      }
     }
    }
   });

   if (onMatchLog) onMatchLog(matchLogs);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workScene, url, moduleName, JSON.stringify(customFadedKeys), JSON.stringify(customClearKeys), JSON.stringify(clearKeyExcludes), JSON.stringify(fadedKeyExcludes), JSON.stringify(stateOverrides)]);

 if (!workScene) return null;

 return (
  <group>
   <primitive object={workScene} />
  </group>
 );
}

// Simple Error Boundary
class ErrorBoundary extends React.Component<{ children: React.ReactNode, onError: (error: string) => void }, { hasError: boolean }> {
 constructor(props: any) {
  super(props);
  this.state = { hasError: false };
 }

 static getDerivedStateFromError() {
  return { hasError: true };
 }

 componentDidCatch(error: Error) {
  this.props.onError(error.message);
 }

 render() {
  if (this.state.hasError) return null;
  return this.props.children;
 }
}

// ----------------------------------------------------------------------
// MAIN EXPORTED THREE VIEWER
// ----------------------------------------------------------------------

export function ModuleThreeViewer({ url, moduleName, cameraAngle, onMatchLog, customFadedKeys = [], customClearKeys = [], clearKeyExcludes = [], fadedKeyExcludes = [], stateOverrides = null }: ModuleThreeViewerProps) {
 const [error, setError] = useState<string | null>(null);
 const [scene, setScene] = useState<THREE.Group | null>(null);
 const controlsRef = useRef<any>(null);
 /** Không mesh nào khớp cấu kiện (không có object clear) → báo lỗi, không hiện mô hình */
 const [khongKhop, setKhongKhop] = useState(false);

 const xuLyMatchLog = (logs: MatchLogEntry[]) => {
  if (onMatchLog) onMatchLog(logs);
  setKhongKhop(logs.length > 0 && !logs.some((l) => l.state === 'clear'));
 };

 const resetView = () => {
  if (!controlsRef.current || !scene) return;

  const box = new THREE.Box3();
  let hasTarget = false;

  scene.traverse((child: any) => {
   if (child.isMesh && child.visible && !child.userData.isWireframe) {
    if (child.material && Math.abs(child.material.opacity - 1.0) < 0.01) {
     box.expandByObject(child);
     hasTarget = true;
    }
   }
  });

  if (!hasTarget) {
   scene.traverse((child: any) => {
    if (child.isMesh && child.visible && !child.userData.isWireframe) {
     box.expandByObject(child);
     hasTarget = true;
    }
   });
  }

  if (hasTarget) {
   const center = box.getCenter(new THREE.Vector3());
   const size = box.getSize(new THREE.Vector3());
   const maxDim = Math.max(size.x, size.y, size.z);
   const targetZoom = Math.min(300, Math.max(20, 180 / maxDim));

   // Camera offset mặc định: (150, 150, 150) — góc isometric
   // Xoay quanh trục Y (qua center) theo góc camera nếu được đặt.
   // three.js right-handed Y-up: quay dương quanh +Y (right-hand rule) = theo chiều
   // kim đồng hồ khi nhìn từ trên (ngón cái +Y, ngón cong +X→+Z: 3h→6h).
   // ⇒ +cameraAngle = +90° = xoay camera theo chiều kim đồng hồ nhìn từ trên. ✓
   const offset = new THREE.Vector3(150, 150, 150);
   if (cameraAngle) {
    offset.applyAxisAngle(
     new THREE.Vector3(0, 1, 0),
     THREE.MathUtils.degToRad(cameraAngle),
    );
   }

   controlsRef.current.object.zoom = targetZoom;
   controlsRef.current.object.position.set(center.x + offset.x, center.y + offset.y, center.z + offset.z);
   controlsRef.current.target.copy(center);
   controlsRef.current.object.updateProjectionMatrix();
   controlsRef.current.update();
  }
 };

 useEffect(() => {
  if (scene) {
   const timer = setTimeout(() => { resetView(); }, 120);
   return () => clearTimeout(timer);
  }
 }, [scene, moduleName, cameraAngle]);

 if (error) {
  return (
   <div className="w-full h-44 bg-slate-100 rounded-lg flex flex-col items-center justify-center text-center p-4 border border-slate-200">
    <AlertCircle size={22} className="text-rose-500 mb-1" />
    <span className="text-[10px] font-black text-slate-800 uppercase tracking-widest">Không thể tải mô hình 3D</span>
    <span className="text-[8px] text-slate-400 mt-0.5 max-w-xs truncate">{error}</span>
   </div>
  );
 }

 if (khongKhop) {
  const ten = Array.isArray(moduleName) ? moduleName.join(', ') : moduleName;
  return (
   <div className="w-full h-100 bg-slate-100 rounded-lg flex flex-col items-center justify-center text-center p-4 border border-slate-200">
    <AlertCircle size={22} className="text-rose-500 mb-1" />
    <span className="text-[10px] font-black text-slate-800 uppercase tracking-widest">Không tìm thấy object trong file 3D</span>
    <span className="text-[9px] font-bold text-slate-500 mt-0.5 max-w-xs break-all">{ten}</span>
    <span className="text-[9px] text-slate-400 mt-1 max-w-xs">Kiểm tra lại tên object hoặc file .glb của dự án.</span>
   </div>
  );
 }

 return (
  <div
   className="w-full h-100 bg-slate-100 rounded-lg overflow-hidden border border-slate-200 relative group"
  >
   <Canvas
    orthographic
    camera={{ zoom: 55, position: [100, 100, 100] }}
    shadows={{ type: THREE.PCFShadowMap }}
    gl={{ antialias: true }}
   >
    <ambientLight intensity={0.65} />
    <directionalLight position={[20, 40, 20]} intensity={1.2} />
    <Suspense fallback={null}>
     <ErrorBoundary onError={setError}>
               <Model url={url} moduleName={moduleName} onLoad={setScene} onMatchLog={xuLyMatchLog} customFadedKeys={customFadedKeys} customClearKeys={customClearKeys} clearKeyExcludes={clearKeyExcludes} fadedKeyExcludes={fadedKeyExcludes} stateOverrides={stateOverrides} />
     </ErrorBoundary>
    </Suspense>
    <OrbitControls ref={controlsRef} enableRotate enableZoom enablePan={false} makeDefault />
   </Canvas>

   <div className="absolute bottom-3 right-3 flex items-center space-x-2">
    <button type="button" onClick={resetView} title="Tự động căn góc Isometric"
     className="p-2 bg-white/95 backdrop-blur-sm text-slate-700 rounded-lg shadow-lg hover:text-indigo-600 transition-all border border-slate-200 cursor-pointer">
     <Focus size={14} />
    </button>

   </div>

   <div className="absolute top-3 left-3 pointer-events-none">
    <div className="bg-slate-900/80 backdrop-blur-sm px-2 py-1 rounded-lg text-[8px] font-black text-white uppercase tracking-widest border border-slate-800">
     Isometric & Orthographic
    </div>
   </div>
  </div>
 );
}
