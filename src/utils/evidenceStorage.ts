export interface UploadedEvidenceResult {
  url: string;
  fileName: string;
  path: string;
  mode: 'external' | 'inline-fallback';
}

const MAX_WIDTH = 1024;
const JPEG_QUALITY = 0.72;
const MAX_INPUT_BYTES = 8 * 1024 * 1024;
// Menjaga data URL tetap di bawah batas aman guard RTDB
const MAX_INLINE_DATA_URL_CHARS = 110_000;

function getUploadEndpoint(): string {
  return (import.meta.env.VITE_EVIDENCE_UPLOAD_URL as string | undefined)?.trim() || '';
}

function getUploadToken(): string {
  return (import.meta.env.VITE_EVIDENCE_UPLOAD_TOKEN as string | undefined)?.trim() || '';
}

function sanitizeSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_') || 'unknown';
}

export function isExternalEvidenceUploadConfigured(): boolean {
  const endpoint = getUploadEndpoint();
  return endpoint.startsWith('https://');
}

export async function compressEvidenceImage(
  file: File,
  maxWidth = MAX_WIDTH,
  quality = JPEG_QUALITY
): Promise<Blob> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File bukti harus berupa gambar.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Ukuran file bukti melebihi batas 8 MB.');
  }

  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxWidth / bitmap.width);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(bitmap, 0, 0, width, height);

    return await new Promise<Blob>((resolve) => {
      canvas.toBlob((blob) => resolve(blob ?? file), 'image/jpeg', quality);
    });
  } finally {
    bitmap.close();
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file bukti.'));
    reader.readAsDataURL(blob);
  });
}

export async function uploadOrderEvidence(params: {
  file: File;
  storeCode: string;
  orderId: string;
  allowInlineFallback?: boolean;
}): Promise<UploadedEvidenceResult> {
  const compressed = await compressEvidenceImage(params.file);
  const safeStore = sanitizeSegment(params.storeCode);
  const safeOrder = sanitizeSegment(params.orderId);
  const fileName = `${Date.now()}-${safeOrder}.jpg`;
  const fallbackPath = `evidence/${safeStore}/${safeOrder}/${fileName}`;

  const endpoint = getUploadEndpoint();
  if (!endpoint) {
    if (!params.allowInlineFallback) {
      throw new Error('VITE_EVIDENCE_UPLOAD_URL belum diatur.');
    }
    const dataUrl = await blobToDataUrl(compressed);
    if (dataUrl.length > MAX_INLINE_DATA_URL_CHARS) {
      throw new Error(
        'Foto terlalu besar untuk mode inline RTDB. Aktifkan VITE_EVIDENCE_UPLOAD_URL.'
      );
    }
    return {
      url: dataUrl,
      fileName,
      path: fallbackPath,
      mode: 'inline-fallback',
    };
  }

  if (!endpoint.startsWith('https://')) {
    throw new Error('VITE_EVIDENCE_UPLOAD_URL harus menggunakan HTTPS.');
  }

  const formData = new FormData();
  formData.append('file', compressed, fileName);
  formData.append('storeCode', safeStore);
  formData.append('orderId', safeOrder);

  const headers: Record<string, string> = {};
  const token = getUploadToken();
  if (token) {
    headers['X-Evidence-Token'] = token;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: formData,
  });

  const payload = (await res.json().catch(() => ({}))) as {
    url?: string;
    fileName?: string;
    path?: string;
    error?: string;
  };

  if (!res.ok || !payload.url || !payload.url.startsWith('https://')) {
    throw new Error(
      payload.error || 'Endpoint upload tidak mengembalikan URL HTTPS yang valid.'
    );
  }

  return {
    url: payload.url,
    fileName: payload.fileName || fileName,
    path: payload.path || fallbackPath,
    mode: 'external',
  };
}
