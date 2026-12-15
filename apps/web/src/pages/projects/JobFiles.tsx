import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FILE_MAX_BYTES, type UploadResult } from '@grids/schema';
import { Button, Dialog, ErrorNotice, Input, Listbox, confirmDialog, dateTime, useToast } from '@grids/ui';
import { Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api';
import { SettingRow } from './fields';
import { useProject } from './context';

const bytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** The file a step reads: pick one already uploaded, or upload it here. The latest upload is the one read. */
export function FileField({ value, onChange }: { value: string; onChange(key: string): void }) {
  const { tenantId, project } = useProject();
  const qc = useQueryClient();
  const toast = useToast();
  const files = useQuery({ queryKey: ['files', tenantId, project.key], queryFn: () => api.files(tenantId, project.key) });
  const [uploading, setUploading] = useState<'new' | 'replace' | null>(null);
  const remove = useMutation({
    mutationFn: (key: string) => api.deleteFile(tenantId, project.key, key),
    onSuccess: (data) => {
      qc.setQueryData(['files', tenantId, project.key], data);
      onChange('');
    },
  });
  const file = files.data?.find((f) => f.key === value);

  const uploaded = (r: UploadResult) => {
    setUploading(null);
    onChange(r.file.key);
    void qc.invalidateQueries({ queryKey: ['files', tenantId, project.key] });
    void qc.invalidateQueries({ queryKey: ['runs', tenantId, project.key] });
    void qc.invalidateQueries({ queryKey: ['jobs', tenantId, project.key] });
    toast(r.runs.length ? `${r.file.name} uploaded · ${r.runs.length} automation${r.runs.length > 1 ? 's' : ''} queued` : `${r.file.name} uploaded`);
  };

  return (
    <div className="space-y-2">
      <ErrorNotice error={files.error ?? remove.error} />
      {!!files.data?.length && (
        <Listbox searchable label="File" placeholder="Choose a file" value={value || null} options={files.data.map((f) => ({ value: f.key, label: f.name, description: f.key }))} onChange={onChange} />
      )}
      {file && (
        <p className="text-xs text-zinc-500">
          {[bytes(file.size), `uploaded ${dateTime(file.uploadedAt)}`, file.uploadedBy, file.versions > 1 ? `${file.versions} versions` : ''].filter(Boolean).join(' · ')}
          {file.jobs.length > 1 && ` · used by ${file.jobs.map((j) => j.name).join(', ')}`}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {file && (
          <Button size="sm" variant="secondary" icon={Upload} onClick={() => setUploading('replace')}>
            Replace
          </Button>
        )}
        <Button size="sm" variant="secondary" icon={Upload} onClick={() => setUploading('new')}>
          Upload {files.data?.length ? 'another' : 'a'} file
        </Button>
        {file && (
          <Button size="sm" variant="ghost" icon={Trash2} onClick={async () => (await confirmDialog(`Delete ${file.name} and all its versions?${file.jobs.length ? ` Used by ${file.jobs.map((j) => j.name).join(', ')}.` : ''}`, { confirmLabel: 'Delete', danger: true })) && remove.mutate(file.key)}>
            Delete
          </Button>
        )}
      </div>
      {uploading && <UploadDialog fileKey={uploading === 'replace' ? value : null} onClose={() => setUploading(null)} onDone={uploaded} />}
    </div>
  );
}

function UploadDialog({ fileKey, onClose, onDone }: { fileKey: string | null; onClose(): void; onDone(r: UploadResult): void }) {
  const { tenantId, project } = useProject();
  const [key, setKey] = useState(fileKey ?? '');
  const [file, setFile] = useState<File | null>(null);
  const upload = useMutation({ mutationFn: () => api.uploadFile(tenantId, project.key, key, file!), onSuccess: onDone });
  const tooBig = !!file && file.size > FILE_MAX_BYTES;
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={fileKey ? `Replace ${fileKey}` : 'Upload file'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => upload.mutate()} loading={upload.isPending} disabled={!file || !key || tooBig}>
            Upload
          </Button>
        </>
      }
    >
      <div className="@container space-y-5">
        <ErrorNotice error={upload.error} />
        {!fileKey && (
          <SettingRow title="Key" required help="Automations refer to the file by this">
            <Input aria-label="Key" placeholder="asset_register" value={key} onChange={(e) => setKey(e.target.value.toLowerCase().replace(/[^a-z0-9_]+/g, '_'))} className="font-mono" />
          </SettingRow>
        )}
        <SettingRow title="File" required help="CSV, JSON or NDJSON, up to 20 MB">
          <input
            type="file"
            aria-label="File"
            accept=".csv,.tsv,.txt,.json,.ndjson,.jsonl,text/csv,application/json"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              if (f && !key) setKey(f.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^[^a-z]+/, '') || 'file');
            }}
            className="block w-full text-sm file:me-3 file:border file:border-zinc-300 file:bg-zinc-50 file:px-3 file:py-1.5 file:text-sm"
          />
          {tooBig && <p className="mt-1 text-xs text-red-700">This file is larger than 20 MB</p>}
        </SettingRow>
      </div>
    </Dialog>
  );
}
