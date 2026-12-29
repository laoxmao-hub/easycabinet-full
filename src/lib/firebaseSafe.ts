/**
 * firebaseSafe.ts — Bắt lỗi Firebase: mọi thao tác ghi/đọc nên đi qua các wrapper
 * dưới đây (hoặc ít nhất qua `reportFirebaseError`) để lỗi luôn được log ra
 * console kèm ngữ cảnh thay vì bị nuốt ngầm.
 */

/** Ghi log một lỗi Firebase kèm ngữ cảnh. */
export function reportFirebaseError(
  error: unknown,
  context?: { operation?: string; path?: string; silent?: boolean }
): void {
  let message = 'Lỗi Firestore không xác định';

  if (error && typeof error === 'object') {
    message = (error as { message?: string }).message || message;
  } else if (typeof error === 'string') {
    message = error;
  }

  // Log đầy đủ ra console (kèm stack khi có) để debug từ xa.
  console.error(`[Firebase ${context?.operation || 'operation'}${context?.path ? ` @ ${context.path}` : ''}]`, message, error);


  // Bản gốc của gói kho còn ghi lỗi vào collection error_logs. Draco ERP chưa có
  // collection đó (và không được tự mở rules), nên chỉ log console như trên.
}

// ── Bản dịch mã lỗi Firestore sang tiếng Việt ────────────────────────────────

const FIREBASE_ERROR_MESSAGES: Record<string, string> = {
  'permission-denied': 'Không có quyền truy cập dữ liệu.',
  unavailable: 'Mất kết nối tới máy chủ. Kiểm tra mạng và thử lại.',
  unauthenticated: 'Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.',
  'failed-precondition': 'Thao tác không hợp lệ trong trạng thái hiện tại.',
  aborted: 'Thao tác bị hủy do xung đột. Vui lòng thử lại.',
  'deadline-exceeded': 'Hết thời gian chờ máy chủ. Vui lòng thử lại.',
  'resource-exhausted': 'Vượt giới hạn hệ thống. Vui lòng thử lại sau.',
  'not-found': 'Không tìm thấy dữ liệu cần thao tác.',
  'already-exists': 'Dữ liệu đã tồn tại.',
  'invalid-argument': 'Dữ liệu gửi đi không hợp lệ.',
  'cancelled': 'Thao tác đã bị hủy.',
  'data-loss': 'Mất dữ liệu. Vui lòng liên hệ quản trị viên.',
  internal: 'Lỗi nội bộ máy chủ. Vui lòng thử lại.',
  'unimplemented': 'Chức năng chưa được hỗ trợ.',
  // Lỗi MẠNG tạm thời — không phải lỗi hệ thống thật, chỉ cần thử lại.
  'auth/network-request-failed': 'Mất kết nối mạng tạm thời. Đang tự thử lại — nếu vẫn lỗi, kiểm tra kết nối Internet rồi tải lại trang.',
  'network-request-failed': 'Mất kết nối mạng tạm thời. Đang tự thử lại — nếu vẫn lỗi, kiểm tra kết nối Internet rồi tải lại trang.',
  timeout: 'Yêu cầu quá thời gian chờ. Kiểm tra mạng rồi thử lại.',
};

export function translateFirebaseError(code?: string): string | undefined {
  if (!code) return undefined;
  return FIREBASE_ERROR_MESSAGES[code];
}

// ── Helper ghi đè lỗi gốc bằng thông điệp tiếng Việt dễ hiểu ────────────────

function enrichError(error: unknown): unknown {
  const translated = translateFirebaseError((error as any)?.code);
  if (translated && error && typeof error === 'object') {
    const wrapped = new Error(translated);
    (wrapped as any).code = (error as any).code;
    (wrapped as any).cause = error;
    return wrapped;
  }
  return error;
}

// ── Retry cho lỗi MẠNG tạm thời ────────────────────────────────────────────


// Lỗi NGỮ NGHĨA: thử lại cũng vô ích — chỉ làm chậm và che mất thông điệp
// thật (VD thiếu index, cursor sai, không đủ quyền).

// Firestore/gRPC nhúng status vào message: "9 FAILED_PRECONDITION: ..." hoặc
// "failed-precondition: ...". Kiểm tra cái này TRƯỚC khi đoán theo dấu hiệu
// mạng, nếu không lỗi ngữ nghĩa sẽ bị nhận nhầm là lỗi mạng rồi retry.

// Dấu hiệu MẠNG thật, dùng khi SDK không gắn `code`.

// ── Wrapper bất đồng bộ cho các thao tác ghi/đọc Firestore ──────────────────

/**
 * Bọc một promise Firestore: lỗi sẽ được report (console + UI) rồi rethrow
 * để code gọi có thể tự xử lý tiếp nếu muốn. Dùng cho `await` chuẩn.
 */
export function guardFirestore<T>(
  promise: Promise<T>,
  context?: { operation?: string; path?: string }
): Promise<T> {
  return promise.catch((error) => {
    reportFirebaseError(error, context);
    throw enrichError(error);
  });
}

/**
 * Bọc promise Firestore dạng "fire-and-forget": lỗi được report nhưng KHÔNG
 * rethrow — dành cho các lệnh không await (sync log, denormalize phụ...).
 */
export function guardFirestoreSilent<T>(
  promise: Promise<T>,
  context?: { operation?: string; path?: string }
): Promise<T> {
  return promise.catch((error) => {
    reportFirebaseError(error, context);
    return undefined as unknown as T;
  });
}

