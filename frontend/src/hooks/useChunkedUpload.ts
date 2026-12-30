import { useRef, useState, useCallback } from 'react';
import { api, getApiError } from '@/services/api';

const CHUNK_SIZE = 5 * 1024 * 1024; // 5 MB

export interface UploadTaskState {
  id: string;
  fileName: string;
  totalSize: number;
  progress: number;
  status: 'idle' | 'uploading' | 'paused' | 'completed' | 'error';
  error?: string;
  uploadId?: string;
}

export function useChunkedUpload() {
  const [tasks, setTasks] = useState<UploadTaskState[]>([]);
  const pausedMap = useRef<Record<string, boolean>>({});

  const updateTask = (id: string, patch: Partial<UploadTaskState>) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const uploadFile = useCallback(
    async (
      buktiCctvId: number,
      file: File,
      kategori: 'VIDEO' | 'DOKUMEN_PDF',
      subKategori: string,
      resumeUploadId?: string
    ) => {
      const taskId = resumeUploadId || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      pausedMap.current[taskId] = false;

      setTasks((prev) => [
        ...prev.filter((t) => t.id !== taskId),
        {
          id: taskId,
          fileName: file.name,
          totalSize: file.size,
          progress: 0,
          status: 'uploading',
          uploadId: resumeUploadId,
        },
      ]);

      try {
        let uploadId = resumeUploadId;
        let totalChunks = Math.ceil(file.size / CHUNK_SIZE);
        let uploadedChunks = new Set<number>();

        if (!uploadId) {
          const initRes = await api.post('/bukti-cctv/uploads/init', {
            buktiCctvId,
            kategori,
            subKategori,
            originalName: file.name,
            mimeType: file.type || (kategori === 'VIDEO' ? 'video/mp4' : 'application/pdf'),
            totalSize: file.size,
            chunkSize: CHUNK_SIZE,
          });
          uploadId = initRes.data.uploadId;
          totalChunks = initRes.data.totalChunks;
        } else {
          const statusRes = await api.get(`/bukti-cctv/uploads/${uploadId}/status`);
          uploadedChunks = new Set<number>(statusRes.data.uploadedChunks || []);
          totalChunks = statusRes.data.totalChunks;
        }

        updateTask(taskId, { uploadId });

        for (let i = 0; i < totalChunks; i++) {
          if (uploadedChunks.has(i)) continue;
          if (pausedMap.current[taskId]) {
            updateTask(taskId, { status: 'paused' });
            return { paused: true, uploadId };
          }

          const start = i * CHUNK_SIZE;
          const end = Math.min(file.size, start + CHUNK_SIZE);
          const blob = file.slice(start, end);
          const fd = new FormData();
          fd.append('chunk', blob, `${file.name}.part${i}`);

          // Retry 2x jika koneksi terputus sementara
          let attempt = 0;
          let ok = false;
          let lastErr: unknown;
          while (attempt < 3 && !ok) {
            try {
              const chunkRes = await api.put(`/bukti-cctv/uploads/${uploadId}/chunk/${i}`, fd, {
                headers: { 'Content-Type': 'multipart/form-data' },
              });
              updateTask(taskId, { progress: chunkRes.data.progress, status: 'uploading' });
              ok = true;
            } catch (e) {
              lastErr = e;
              attempt++;
              if (attempt < 3) await new Promise((r) => setTimeout(r, 800 * attempt));
            }
          }
          if (!ok) throw lastErr;
        }

        const doneRes = await api.post(`/bukti-cctv/uploads/${uploadId}/complete`);
        updateTask(taskId, { progress: 100, status: 'completed' });
        return { paused: false, file: doneRes.data.data };
      } catch (err) {
        updateTask(taskId, { status: 'error', error: getApiError(err) });
        throw err;
      }
    },
    []
  );

  const pauseTask = (taskId: string) => {
    pausedMap.current[taskId] = true;
  };

  const clearCompleted = () => {
    setTasks((prev) => prev.filter((t) => t.status !== 'completed'));
  };

  return { tasks, uploadFile, pauseTask, clearCompleted };
}
