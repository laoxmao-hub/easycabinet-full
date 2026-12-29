/**
 * Ghép nhanh cấu kiện con vào thùng cha — logic dùng chung.
 *
 * Dùng cho:
 *  - Modal "Ghép nhanh liên kết thông minh" ở chi tiết dự án (xem trước rồi xác nhận)
 *  - Tự động chạy sau khi Nhập Excel BOM / Cập nhật Excel dự án
 */
import { addDoc, collection, getDocs, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase';
import { batchUpdateProjectModules, findProjectConfigId } from './dualWrite';
import { ProjectEntry } from '../types';

/** Bộ từ khoá mặc định đang bật sẵn trong modal Ghép nhanh. */
export const DEFAULT_QUICK_MERGE_KEYWORDS = ['Cánh', 'Cửa', 'Mặt học kéo', 'Đợt'];

/** Khử dấu tiếng Việt: "Mặt hộc kéo" → "mat hoc keo" (hộc và học cùng khớp) */
export const normalizeMergeText = (value: string): string =>
  (value || '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export type MergeEntryType =
  | 'Thùng'
  | 'Cánh'
  | 'Đợt'
  | 'Mặt HK'
  | 'CTHT'
  | 'Gia công ngoài';

/** Phân loại cấu kiện phục vụ ghép: chỉ module "Thùng" mới làm cha. */
export const getMergeEntryType = (entry: ProjectEntry): MergeEntryType => {
  if (entry.classification) {
    if (
      entry.classification === 'Gia Công Ngoài' ||
      (entry.classification as string) === 'Gia công ngoài'
    ) {
      return 'Gia công ngoài';
    }
    return entry.classification as any;
  }
  const code = entry.moduleCode || '';
  const codeLower = normalizeMergeText(code);

  if (
    codeLower.includes('-gcn') ||
    codeLower.includes('gcn') ||
    codeLower.includes('gia cong ngoai') ||
    codeLower.includes('giacongngoai') ||
    codeLower.includes('outsource')
  ) {
    return 'Gia công ngoài';
  }

  const isOriginalCanhMatHK =
    codeLower.includes('mat hoc keo') ||
    codeLower.includes('mat hk') ||
    codeLower.includes('cua');
  const isOriginalCTHT =
    codeLower.includes('tam hoan thien') ||
    codeLower.includes('hoan thien') ||
    codeLower.includes('ctht') ||
    code.split('_').length >= 3;

  if (!isOriginalCanhMatHK && !isOriginalCTHT) {
    if (codeLower.includes('dot')) return 'Đợt';
    return 'Thùng';
  }

  if (codeLower.includes('canh') || codeLower.includes('cua')) return 'Cánh';
  if (codeLower.includes('dot')) return 'Đợt';
  if (codeLower.includes('mat')) return 'Mặt HK';
  return 'CTHT';
};

/**
 * Tìm thùng cha cho một cấu kiện con.
 * So khớp không phân biệt dấu, theo phân đoạn cuối của mã cha (vd "KITB.T5"),
 * bắt buộc trùng cả tiền tố dự án để "COT.T1" không dính "COT.T10".
 */
export function matchChildToParent(
  child: ProjectEntry,
  parents: ProjectEntry[],
  keywords: string[]
): ProjectEntry | null {
  const childCode = (child.moduleCode || '').trim();
  const childName = ((child as any).name || child.classification || '').trim();
  const childCodeNorm = normalizeMergeText(childCode);
  const childNameNorm = normalizeMergeText(childName);

  let matchedKeyword = '';
  for (const kw of keywords) {
    const kwLower = normalizeMergeText(kw);
    if (kwLower && (childCodeNorm.includes(kwLower) || childNameNorm.includes(kwLower))) {
      matchedKeyword = kw;
      break;
    }
  }

  if (!matchedKeyword) return null;

  const childSegments = childCode.split(/[\s\-_]+/);

  for (const p of parents) {
    const parentCode = (p.moduleCode || '').trim();
    const parentSegments = parentCode.split(/[\s\-_]+/);
    const parentSuffix = parentSegments[parentSegments.length - 1];
    if (!parentSuffix) continue;

    const parentSuffixLower = parentSuffix.toLowerCase();
    const hasExactSuffix = childSegments.some(
      seg => seg.toLowerCase() === parentSuffixLower
    );

    const samePrefix = () => {
      if (parentSegments.length > 1 && childSegments.length > 1) {
        return (
          parentSegments[0].toLowerCase() === childSegments[0].toLowerCase()
        );
      }
      return true;
    };

    if (hasExactSuffix) {
      if (!samePrefix()) continue;
      return p;
    }

    const escapedSuffix = parentSuffix.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    const suffixRegex = new RegExp(
      `(^|[_\\s\\-])${escapedSuffix}($|[_\\s\\-])`,
      'i'
    );

    if (suffixRegex.test(childCode)) {
      if (!samePrefix()) continue;
      return p;
    }
  }

  return null;
}

export interface QuickMergeUpdate {
  moduleId: string;
  data: Record<string, any>;
  projectCode?: string;
}

/**
 * Tính danh sách cập nhật liên kết cha cho các cấu kiện con của dự án.
 * Chỉ lấy cấu kiện con CHƯA có parentId → chạy lại nhiều lần vẫn không ghi đè
 * các liên kết đã có sẵn.
 */
export function buildQuickMergeUpdates(
  entries: ProjectEntry[],
  projectCode: string,
  keywords: string[] = DEFAULT_QUICK_MERGE_KEYWORDS
): QuickMergeUpdate[] {
  if (!projectCode) return [];

  const scoped = entries.filter(e => e.projectCode === projectCode);
  const parents = scoped.filter(e => getMergeEntryType(e) === 'Thùng');
  const children = scoped.filter(
    e => getMergeEntryType(e) !== 'Thùng' && !(e as any).parentId
  );

  const updates: QuickMergeUpdate[] = [];
  for (const child of children) {
    const parent = matchChildToParent(child, parents, keywords);
    if (!parent) continue;
    const ratio =
      Math.round(
        ((child.quantity || 1) / (parent.quantity || 1)) * 100
      ) / 100;
    updates.push({
      moduleId: child.id,
      projectCode: child.projectCode,
      data: {
        parentId: parent.id,
        parentModuleCode: parent.moduleCode,
        parentInstanceId: parent.id,
        assemblyQuantity: ratio,
        cluster: parent.cluster || child.cluster,
      },
    });
  }
  return updates;
}

/**
 * Tự động ghép nhanh cho một dự án, đọc dữ liệu mới nhất từ Firestore.
 * Trả về số cấu kiện con vừa được liên kết (0 nếu không có gì để ghép).
 */
export async function runAutoQuickMerge(
  projectCode: string,
  keywords: string[] = DEFAULT_QUICK_MERGE_KEYWORDS
): Promise<number> {
  if (!projectCode) return 0;

  const configId = await findProjectConfigId(projectCode);
  if (!configId) return 0;

  const snap = await getDocs(
    collection(db, 'projectConfigs', configId, 'modules')
  );
  const entries = snap.docs.map(d => ({
    ...(d.data() as any),
    id: d.id,
  })) as ProjectEntry[];

  const updates = buildQuickMergeUpdates(entries, projectCode, keywords);
  if (updates.length === 0) return 0;

  await batchUpdateProjectModules(updates);

  const user = auth.currentUser;
  await addDoc(collection(db, 'activities'), {
    userId: user?.uid || 'system',
    userName: user?.displayName || 'Hệ thống',
    userEmail: user?.email || '',
    action: 'Ghép Nhanh tự động',
    details: `Tự động ghép nhanh sau khi nhập/cập nhật Excel BOM, liên kết ${updates.length} cấu kiện con vào thùng thuộc dự án: ${projectCode}`,
    projectCode,
    timestamp: serverTimestamp(),
  }).catch(() => {});

  return updates.length;
}
