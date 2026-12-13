import { useEffect, useState } from 'react';
import { Eye, FileText, Loader2, X } from 'lucide-react';
import { ApiClientError, fetchPrivateAssetBlobUrl } from '../lib/api.ts';

interface PrivateAssetViewerProps {
  apiPath: string;
  label?: string;
  title?: string;
  compact?: boolean;
  onClose?: () => void;
}

export function PrivateAssetViewer({
  apiPath,
  label = 'View Document',
  title,
  compact = false,
  onClose,
}: PrivateAssetViewerProps) {
  const isControlledModal = typeof onClose === 'function';
  const displayLabel = title || label;
  const [open, setOpen] = useState(isControlledModal);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asset, setAsset] = useState<{ url: string; contentType: string } | null>(null);

  useEffect(() => {
    return () => {
      if (asset?.url) {
        URL.revokeObjectURL(asset.url);
      }
    };
  }, [asset]);

  async function loadAsset() {
    setLoading(true);
    setError(null);
    try {
      const loaded = await fetchPrivateAssetBlobUrl(apiPath);
      setAsset(loaded);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to retrieve private file.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (isControlledModal) {
      void loadAsset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiPath, isControlledModal]);

  async function handleOpen() {
    setOpen(true);
    if (asset) return;
    await loadAsset();
  }

  function handleClose() {
    setOpen(false);
    onClose?.();
  }

  return (
    <>
      {!isControlledModal && (
        <button
          type="button"
          onClick={handleOpen}
          className={
            compact
              ? 'inline-flex items-center gap-1 rounded border border-[#D4D4CE] px-2 py-1 text-[11px] font-medium text-[#0F5E4D] hover:bg-[#F2F8F6] dark:border-[#323A44] dark:text-[#34C69F] dark:hover:bg-[#1B2025] cursor-pointer'
              : 'inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#D4D4CE] px-3 py-1.5 text-xs font-medium text-[#111315] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] cursor-pointer'
          }
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{displayLabel}</span>
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={displayLabel}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4"
        >
          <div className="w-full max-w-2xl rounded-xl border border-[#E5E5E0] bg-white p-5 shadow-2xl dark:border-[#262C33] dark:bg-[#15191C]">
            <div className="flex items-center justify-between border-b border-[#EFEFEA] pb-3 dark:border-[#20262C]">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#111315] dark:text-[#F3F4F2]">
                <FileText className="h-4 w-4 text-[#0F5E4D] dark:text-[#34C69F]" />
                <span>{displayLabel} (Private Authenticated Stream)</span>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-lg p-1.5 text-[#525860] hover:bg-[#F3F3EF] dark:text-[#A3AAB2] dark:hover:bg-[#1E242A] cursor-pointer"
                aria-label="Close document preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 min-h-[240px] flex items-center justify-center rounded-lg border border-[#E5E5E0] bg-[#F8F8F6] p-3 dark:border-[#262C33] dark:bg-[#1B2025]">
              {loading ? (
                <div className="flex items-center gap-2 text-xs text-[#525860] dark:text-[#A3AAB2]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Fetching authenticated private object...</span>
                </div>
              ) : error ? (
                <p className="text-xs text-[#991B1B] dark:text-[#FCA5A5]">{error}</p>
              ) : asset ? (
                asset.contentType.includes('pdf') ? (
                  <iframe
                    src={asset.url}
                    title={displayLabel}
                    className="h-[460px] w-full rounded bg-white"
                  />
                ) : (
                  <img
                    src={asset.url}
                    alt={displayLabel}
                    className="max-h-[460px] w-auto rounded object-contain"
                  />
                )
              ) : null}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
