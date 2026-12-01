export class ApiError extends Error {
    constructor(message, status = 0, fields = {}, code) { super(message); this.name = 'ApiError'; this.status = status; this.fields = fields; this.code = code; }
}
export function createHttpClient({ baseUrl = '/api', fetcher = globalThis.fetch, csrfToken, csrfHeader = 'X-CSRF-TOKEN', timeout = 15000, onUnauthorized } = {}) {
    return async (path, { method = 'GET', body, headers: extraHeaders = {}, signal, timeoutMs = timeout, allowEmpty = false } = {}) => {
        const controller = new AbortController();
        const abort = () => controller.abort();
        if (signal?.aborted) abort();
        signal?.addEventListener('abort', abort, { once: true });
        const timer = setTimeout(abort, timeoutMs);
        try {
            const headers = { ...extraHeaders, Accept: 'application/json' };
            const multipart = typeof FormData !== 'undefined' && body instanceof FormData;
            if (body !== undefined && !multipart) headers['Content-Type'] = 'application/json';
            const token = typeof csrfToken === 'function' ? csrfToken() : csrfToken;
            const headerName = typeof csrfHeader === 'function' ? csrfHeader() : csrfHeader;
            if (token && method !== 'GET') headers[headerName] = token;
            const response = await fetcher(`${baseUrl.replace(/\/$/, '')}${path}`, {
                method, headers, credentials: 'same-origin', signal: controller.signal,
                ...(body !== undefined ? { body: multipart ? body : JSON.stringify(body) } : {})
            });
            if (!response.ok) {
                if (response.status === 401) onUnauthorized?.();
                const message = response.status === 401 ? (path === '/auth/login' ? 'Email hoặc mật khẩu chưa đúng.' : 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.') : response.status === 403 ? 'Bạn không có quyền thực hiện thao tác này.' : response.status === 409 ? 'Dữ liệu đã thay đổi. Tải lại thông tin trước khi thử lại.' : response.status === 410 ? 'Liên kết không còn hiệu lực. Yêu cầu một liên kết mới để tiếp tục.' : response.status === 413 ? 'Tệp vượt quá dung lượng máy chủ cho phép.' : response.status === 429 ? 'Bạn thao tác quá nhanh. Chờ một chút rồi thử lại.' : 'Chưa thể tải hoặc lưu dữ liệu. Vui lòng thử lại.';
                let details;
                try { details = await response.json(); } catch { /* Error pages can be HTML. */ }
                const fields = details?.fieldErrors && typeof details.fieldErrors === 'object' ? details.fieldErrors : {};
                throw new ApiError(message, response.status, fields, typeof details?.code === 'string' ? details.code : undefined);
            }
            if (response.status === 204) return null;
            const contentType = response.headers.get('content-type') || '';
            if (allowEmpty) {
                const value = await response.text();
                if (!value.trim()) return null;
                if (contentType.includes('application/json')) return JSON.parse(value);
            }
            if (!contentType.includes('application/json')) throw new ApiError('Máy chủ trả về dữ liệu không hợp lệ.', response.status);
            return await response.json();
        } catch (error) {
            if (error instanceof ApiError) throw error;
            throw new ApiError(error.name === 'AbortError' ? (signal?.aborted ? 'Đã dừng chờ phản hồi. Kiểm tra lịch sử trước khi gửi lại.' : 'Kết nối quá lâu. Vui lòng thử lại.') : 'Không kết nối được máy chủ. Kiểm tra kết nối và thử lại.');
        } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
    };
}
