/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

async function compressImageToBlob(file: File, maxW = 1920, maxH = 1080, quality = 0.85): Promise<Blob> {
  return new Promise((resolve) => {
    const isImage = file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|heic|heif)$/i.test(file.name);
    if (!isImage) {
      resolve(file);
      return;
    }
    
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        
        // Dynamic orientation-aware limits for Full HD
        let targetMaxW = maxW;
        let targetMaxH = maxH;
        
        // If portrait/vertical orientation: swap dimensions to allow full 1080x1920 vertical format
        if (height > width) {
          targetMaxW = maxH;
          targetMaxH = maxW;
        }
        
        // Calculate new dimensions keeping the aspect ratio
        if (width > targetMaxW || height > targetMaxH) {
          const ratio = Math.min(targetMaxW / width, targetMaxH / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        
        canvas.width = width;
        canvas.height = height;
        
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }
        
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve(blob);
            } else {
              resolve(file);
            }
          },
          'image/jpeg',
          quality
        );
      };
      img.onerror = () => {
        resolve(file);
      };
      img.src = event.target?.result as string;
    };
    reader.onerror = () => {
      resolve(file);
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadToCloudinary(file: File, folder?: string, publicId?: string): Promise<string> {
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName || !uploadPreset) {
    throw new Error("Lỗi hệ thống: Hoàn toàn không được lưu ảnh dưới dạng Base64 vào Firestore để tránh vượt quá giới hạn payload 11MB. Vui lòng cấu hình đầy đủ VITE_CLOUDINARY_CLOUD_NAME và VITE_CLOUDINARY_UPLOAD_PRESET trên môi trường điều hành.");
  }

  // Nén ảnh xuống full HD (1920x1080) trước khi tải lên Cloudinary
  let fileToUpload: File | Blob = file;
  try {
    fileToUpload = await compressImageToBlob(file, 1920, 1080, 0.85);
  } catch (compressErr) {
    console.warn("Lỗi nén ảnh, chuyển sang upload file gốc:", compressErr);
  }

  const formData = new FormData();
  formData.append('file', fileToUpload, file.name);
  formData.append('upload_preset', uploadPreset);
  if (folder) formData.append('folder', folder);
  if (publicId) formData.append('public_id', publicId);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    {
      method: 'POST',
      body: formData,
    }
  );

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const detailMsg = errorData?.error?.message || response.statusText;
    throw new Error(`Tải ảnh lên Cloudinary thất bại: ${detailMsg}`);
  }

  const data = await response.json();
  if (!data?.secure_url) {
    throw new Error('Tải ảnh thành công nhưng Cloudinary không phản hồi đường dẫn secure_url.');
  }
  return data.secure_url;
}

/** Giới hạn dung lượng cho mỗi file tải lên kho Cloudinary của xưởng. */
/** Tên 2 biến môi trường bắt buộc để tải file lên Cloudinary. */
export const CLOUDINARY_ENV_VARS = 'VITE_CLOUDINARY_CLOUD_NAME, VITE_CLOUDINARY_UPLOAD_PRESET';

/** true khi đã cấu hình đủ 2 biến môi trường Cloudinary. */
export function hasCloudinaryConfig(): boolean {
  return !!import.meta.env.VITE_CLOUDINARY_CLOUD_NAME && !!import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;
}

export const CLOUDINARY_MAX_FILE_BYTES = 10 * 1024 * 1024;

/** Thư mục gốc lưu tài liệu phân hệ Quản lý sản xuất trên Cloudinary. */
export const CLOUDINARY_QLSX_FOLDER = 'Home/QLSX';

/**
 * Thư mục riêng của từng dự án: Home/QLSX/<mã dự án> — ví dụ Home/QLSX/NTAP_BTAP.
 * Bỏ dấu "/" trong mã để không tạo thư mục lồng ngoài ý muốn.
 */
export function projectCloudinaryFolder(projectCode?: string | null): string {
  const code = String(projectCode || '').trim().replace(/[\\/]+/g, '-').replace(/\s+/g, ' ');
  return code ? `${CLOUDINARY_QLSX_FOLDER}/${code}` : CLOUDINARY_QLSX_FOLDER;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export type CloudinaryResourceType = 'image' | 'raw';

export interface CloudinaryFileResult {
  /** Đường dẫn tải file (secure_url). */
  url: string;
  /** public_id — cần để xoá file về sau. */
  publicId: string;
  /** Loại tài nguyên Cloudinary: ảnh đi đường image, mọi file khác (PDF, Excel, DWG…) đi đường raw. */
  resourceType: CloudinaryResourceType;
  bytes: number;
}

/**
 * Upload 1 file bất kỳ (ảnh, PDF, Excel, DWG…) lên Cloudinary.
 *
 * - Ảnh: nén về full HD rồi đẩy vào `/image/upload`.
 * - File khác: đẩy nguyên bản vào `/raw/upload`.
 * - File nặng hơn 10 MB bị chặn ngay tại trình duyệt kèm thông báo rõ ràng.
 */
export async function uploadFileToCloudinary(
  file: File,
  folder: string = CLOUDINARY_QLSX_FOLDER
): Promise<CloudinaryFileResult> {
  if (file.size > CLOUDINARY_MAX_FILE_BYTES) {
    throw new Error(
      `"${file.name}" nặng ${formatFileSize(file.size)} — vượt giới hạn ${formatFileSize(CLOUDINARY_MAX_FILE_BYTES)} mỗi file. Vui lòng nén hoặc chia nhỏ file rồi tải lại.`
    );
  }

  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName || !uploadPreset) {
    throw new Error(`Chưa cấu hình Cloudinary: thiếu ${CLOUDINARY_ENV_VARS}. Thêm 2 biến này vào file .env (xem .env.example) rồi khởi động lại máy chủ dev / build lại ứng dụng.`);
  }

  const isImage =
    file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|bmp|heic|heif|avif)$/i.test(file.name);
  const resourceType: CloudinaryResourceType = isImage ? 'image' : 'raw';

  let body: File | Blob = file;
  if (isImage) {
    try {
      body = await compressImageToBlob(file, 1920, 1080, 0.85);
    } catch (compressErr) {
      console.warn('Lỗi nén ảnh, chuyển sang upload file gốc:', compressErr);
    }
  }

  const formData = new FormData();
  formData.append('file', body, file.name);
  formData.append('upload_preset', uploadPreset);
  if (folder) formData.append('folder', folder);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const detailMsg = errorData?.error?.message || response.statusText;
    throw new Error(`Tải "${file.name}" lên Cloudinary thất bại: ${detailMsg}`);
  }

  const data = await response.json();
  if (!data?.secure_url || !data?.public_id) {
    throw new Error(`Tải "${file.name}" lên Cloudinary xong nhưng không nhận được đường dẫn lưu trữ.`);
  }

  return {
    url: data.secure_url as string,
    publicId: data.public_id as string,
    resourceType,
    bytes: Number(data.bytes) || file.size,
  };
}

/** Đặt tên ảnh (public_id) theo mã/tên: bỏ ký tự đường dẫn, gộp khoảng trắng thành "_" */
export function cloudinaryPublicIdFromName(name: string, index = 1): string {
  const base = String(name || '')
    .replace(/[\\/]+/g, '-')
    .replace(/[#?&%]+/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .trim() || 'Kien_dong_goi';
  return index > 1 ? `${base}-${index}` : base;
}

/** Thư mục lưu mô hình 3D (.glb) trên Cloudinary. */
export const CLOUDINARY_3D_FOLDER = 'Home/3D';

/**
 * Tên lưu mô hình 3D = tên file gốc (bỏ đuôi .glb).
 * Chỉ bỏ ký tự đường dẫn và ký tự cấm, không thêm hậu tố ngẫu nhiên.
 */
export function tenMoHinh3D(fileName: string): string {
  return (
    String(fileName || '')
      .replace(/\.[^.]+$/, '')
      .replace(/[\/]+/g, '-')
      .replace(/[#?&%]+/g, ' ')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .trim() || 'mo-hinh-3D'
  );
}

/**
 * Tải 1 file mô hình 3D (.glb) lên Cloudinary.
 * File luôn vào thư mục Home/3D và giữ đúng tên file (Cloudinary tự gắn đuôi .glb).
 */
export async function uploadMoHinh3D(file: File): Promise<string> {
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName || !uploadPreset) {
    throw new Error(`Chưa cấu hình Cloudinary: thiếu ${CLOUDINARY_ENV_VARS}.`);
  }

  const formData = new FormData();
  formData.append('file', file, file.name);
  formData.append('upload_preset', uploadPreset);
  formData.append('folder', CLOUDINARY_3D_FOLDER);
  formData.append('public_id', tenMoHinh3D(file.name));

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData?.error?.message || response.statusText || 'Tải mô hình 3D thất bại');
  }

  const data = await response.json();
  if (!data?.secure_url) {
    throw new Error('Tải mô hình 3D xong nhưng không nhận được đường dẫn lưu trữ.');
  }
  return data.secure_url as string;
}
