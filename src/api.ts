let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }

  const response = await fetch(url, { ...options, headers });
  const text = await response.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || 'Unexpected server response.' };
  }

  if (!response.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${response.status})`,
      response.status
    );
  }
  return data as T;
}

export interface UploadedFileMeta {
  file_name: string;
  mime_type: string;
  file_size: number;
  file_path: string;
}

export async function uploadEvidenceFiles(files: File[]): Promise<UploadedFileMeta[]> {
  if (!files.length) return [];
  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file);
  }
  const result = await apiFetch<{ files: UploadedFileMeta[] }>('/api/uploads', {
    method: 'POST',
    body: formData,
  });
  return result.files;
}
