import { apiClient } from './client';

/**
 * Upload a sales CSV file to POST /api/data/upload/ using multipart/form-data.
 * Field name must be `file`.
 */
export async function uploadSalesCsv(file, { onProgress, signal } = {}) {
  const formData = new FormData();
  formData.append('file', file);

  const response = await apiClient.post('/api/data/upload/', formData, {
    headers: {
      'Content-Type': undefined,
    },
    timeout: 60000,
    signal,
    onUploadProgress: (progressEvent) => {
      if (!onProgress || !progressEvent.total) return;
      const percent = Math.min(
        100,
        Math.round((progressEvent.loaded * 100) / progressEvent.total)
      );
      onProgress(percent);
    },
  });

  return response.data;
}
