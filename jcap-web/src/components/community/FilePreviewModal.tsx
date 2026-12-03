import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, IconButton } from '../jcap';
import { formatFileSize } from '../../services/feedbackService';
import type { ForumAttachment } from '../../types/community';

const TEXT_EXTS = new Set(['csv', 'txt', 'log', 'json', 'md']);
const PREVIEWABLE_EXTS = new Set([...TEXT_EXTS, 'pdf']);

export function getFileExtension(fileName: string): string {
  return fileName.split('.').pop()?.toLowerCase() ?? '';
}

export function isPreviewableFile(fileName: string): boolean {
  return PREVIEWABLE_EXTS.has(getFileExtension(fileName));
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      // ignore CR
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export interface FilePreviewModalProps {
  file: ForumAttachment | null;
  theme: string;
  onClose: () => void;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({ file, theme, onClose }) => {
  const [status, setStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [textContent, setTextContent] = useState('');

  const ext = file ? getFileExtension(file.fileName) : '';
  const isPdf = ext === 'pdf';
  const isCsv = ext === 'csv';
  const isJson = ext === 'json';

  useEffect(() => {
    if (!file) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [file, onClose]);

  useEffect(() => {
    if (!file || isPdf) {
      setStatus('idle');
      setTextContent('');
      return;
    }
    if (!TEXT_EXTS.has(ext)) {
      setStatus('error');
      setTextContent('');
      return;
    }

    let cancelled = false;
    setStatus('loading');
    fetch(file.url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((raw) => {
        if (cancelled) return;
        if (isJson) {
          try {
            setTextContent(JSON.stringify(JSON.parse(raw), null, 2));
          } catch {
            setTextContent(raw);
          }
        } else {
          setTextContent(raw);
        }
        setStatus('ok');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [file, ext, isPdf, isJson]);

  if (!file) return null;

  const csvRows = isCsv && status === 'ok' ? parseCsvRows(textContent) : [];

  return createPortal(
    <div className="fm" data-theme={theme}>
      <div
        onClick={onClose}
        className="jc-overlay fm-lightbox-overlay"
        role="dialog"
        aria-modal="true"
        aria-label={`Xem trước ${file.fileName}`}
      >
        <div onClick={(e) => e.stopPropagation()} className="fm-lightbox fm-fprev">
          <div className="fm-lightbox-head">
            <div className="fm-fprev-title">
              <Icon name={isPdf ? 'picture_as_pdf' : 'description'} size={18} />
              <span title={file.fileName}>{file.fileName}</span>
              <span className="fm-fprev-meta">
                {ext ? ext.toUpperCase() : 'Tệp'} · {formatFileSize(file.fileSize)}
              </span>
            </div>
            <div className="fm-fprev-actions">
              <a
                className="jc-btn jc-btn--secondary jc-btn--sm"
                href={file.url}
                download={file.fileName}
                target="_blank"
                rel="noreferrer"
              >
                <Icon name="download" size={16} />
                Tải về
              </a>
              <IconButton icon="close" label="Đóng xem trước" onClick={onClose} />
            </div>
          </div>

          <div className="fm-fprev-body">
            {isPdf ? (
              <iframe src={file.url} title={file.fileName} className="fm-fprev-pdf" />
            ) : status === 'loading' ? (
              <div className="fm-fprev-state">Đang tải nội dung xem trước...</div>
            ) : status === 'error' ? (
              <div className="fm-fprev-state">
                Không thể hiển thị xem trước tệp này trực tiếp. Bạn hãy bấm <strong>Tải về</strong> ở góc trên để mở.
              </div>
            ) : isCsv && csvRows.length > 0 ? (
              <div className="fm-fprev-table-wrap">
                <table className="fm-fprev-table">
                  <thead>
                    <tr>
                      {csvRows[0].map((cell, idx) => (
                        <th key={idx}>{cell}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {csvRows.slice(1).map((row, rIdx) => (
                      <tr key={rIdx}>
                        {csvRows[0].map((_, cIdx) => (
                          <td key={cIdx}>{row[cIdx] ?? ''}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <pre className="fm-fprev-pre">
                <code>{textContent}</code>
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
