import { useRef, useState } from 'react';
import { CircleCheck, FileText, Film, HardDrive, Link2, RefreshCw, ShieldCheck, Upload, X } from 'lucide-react';
import { Badge, Button, Page, PageHeader, Panel, ProgressBar, SectionLabel, StepFooter } from '../components/ui';
import { RESOLUTIONS, SAMPLE_PROJECT } from '../data/sample';
import { t } from '../i18n';
import { clock, cx } from '../lib/format';
import { useStagedProgress } from '../lib/useStagedProgress';
import { useStore } from '../state/store';

const VIDEO_EXT = /\.(mp4|mov|mkv)$/i;
const SCRIPT_EXT = /\.(txt|md|srt)$/i;
const YOUTUBE_URL = /^https?:\/\/(www\.|m\.)?(youtube\.com\/(watch\?|shorts\/|live\/)|youtu\.be\/)\S+/i;

function fileSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  return `${Math.max(0.1, bytes / 1024 ** 2).toFixed(1)} MB`;
}

export function ImportScreen() {
  const { s, a } = useStore();
  const [tab, setTab] = useState<'file' | 'youtube'>('file');
  const [video, setVideo] = useState<{ name: string; size: string } | null>(null);
  const [script, setScript] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [url, setUrl] = useState('');
  const [resolution, setResolution] = useState<string>('1080p');
  const [rights, setRights] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const fetchProgress = useStagedProgress([1400, 2600], () =>
    a.setSource({ kind: 'youtube', url: url.trim(), resolution, rightsConfirmed: true }),
  );

  // อ่านแค่ชื่อและขนาดไฟล์ ไม่อ่านเนื้อหา ไม่อัปโหลด
  const addFiles = (files: FileList | null) => {
    for (const file of Array.from(files ?? [])) {
      if (VIDEO_EXT.test(file.name)) setVideo({ name: file.name, size: fileSize(file.size) });
      else if (SCRIPT_EXT.test(file.name)) setScript(file.name);
    }
  };
  const useSample = () => {
    setVideo({ name: SAMPLE_PROJECT.videoFile, size: SAMPLE_PROJECT.videoSize });
    setScript(SAMPLE_PROJECT.scriptFile);
  };

  const urlOk = YOUTUBE_URL.test(url.trim());
  const canFetch = urlOk && rights && !fetchProgress.running;
  const canNext = s.source !== null || (tab === 'file' && video !== null);

  const next = () => {
    if (!s.source && video) a.setSource({ kind: 'local_file', videoName: video.name, videoSize: video.size, scriptName: script });
    a.go('indexing');
  };

  return (
    <Page footer={<StepFooter onNext={next} nextDisabled={!canNext} nextLabel={t.import.toIndexing} note={t.import.localNote} />}>
      <PageHeader step={1} title={t.import.title} subtitle={t.import.subtitle} />

      {s.source ? (
        <Panel className="fade-up max-w-3xl p-6">
          <div className="flex items-center gap-2 text-emerald-300">
            <CircleCheck size={18} />
            <span className="text-sm font-semibold">{t.import.readyTitle}</span>
          </div>
          <div className="mt-4 flex gap-4">
            <div className="flex h-20 w-36 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-700 to-ink-900">
              <Film size={26} className="text-white/70" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-base font-semibold text-white">{SAMPLE_PROJECT.title}</div>
              <div className="mt-1 truncate font-mono text-xs text-slate-400">
                {s.source.kind === 'youtube' ? s.source.url : s.source.videoName}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Badge tone="blue">{s.source.kind === 'youtube' ? t.import.sourceYoutube : t.import.sourceFile}</Badge>
                <Badge>
                  {t.import.duration} {clock(SAMPLE_PROJECT.durationMs)}
                </Badge>
                <Badge>{s.source.kind === 'youtube' ? s.source.resolution : s.source.videoSize}</Badge>
                {(s.source.kind === 'youtube' || s.source.scriptName) && (
                  <Badge tone="green">{t.import.transcriptWords(SAMPLE_PROJECT.wordCount)}</Badge>
                )}
                {s.source.kind === 'youtube' && (
                  <Badge tone="green">
                    <ShieldCheck size={11} />
                    {t.import.rights}
                  </Badge>
                )}
              </div>
            </div>
          </div>
          <Button className="mt-5" size="sm" onClick={() => a.setSource(null)}>
            <RefreshCw size={14} />
            {t.import.change}
          </Button>
        </Panel>
      ) : (
        <div className="max-w-3xl">
          <div className="mb-4 inline-flex rounded-lg border border-white/8 bg-ink-900 p-1" role="tablist">
            {(['file', 'youtube'] as const).map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={cx(
                  'flex h-9 items-center gap-2 rounded-md px-4 text-sm font-medium',
                  tab === id ? 'bg-ink-700 text-white' : 'text-slate-400 hover:text-white',
                )}
              >
                {id === 'file' ? <HardDrive size={15} /> : <Link2 size={15} />}
                {id === 'file' ? t.import.tabFile : t.import.tabYoutube}
              </button>
            ))}
          </div>

          {tab === 'file' ? (
            <div className="fade-up space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  addFiles(e.dataTransfer.files);
                }}
                className={cx(
                  'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-8 py-12 text-center transition-colors',
                  dragging ? 'border-brand bg-brand/8' : 'border-white/15 bg-ink-850',
                )}
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-ink-700">
                  <Upload size={24} className="text-brand" />
                </div>
                <p className="mt-4 text-base font-semibold text-white">{dragging ? t.import.dropActive : t.import.dropTitle}</p>
                <p className="mt-1 text-xs text-slate-400">{t.import.dropHint}</p>
                <div className="mt-5 flex gap-3">
                  <Button onClick={() => inputRef.current?.click()}>{t.import.browse}</Button>
                  <Button variant="primary" onClick={useSample}>
                    {t.import.useSample}
                  </Button>
                </div>
                <input
                  ref={inputRef}
                  type="file"
                  multiple
                  accept=".mp4,.mov,.mkv,.txt,.md,.srt"
                  className="hidden"
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>

              <Panel className="divide-y divide-white/8">
                <FileRow
                  icon={<Film size={16} />}
                  label={t.import.videoFile}
                  value={video ? `${video.name} · ${video.size}` : null}
                  empty={t.import.needVideo}
                  onRemove={() => setVideo(null)}
                />
                <FileRow
                  icon={<FileText size={16} />}
                  label={t.import.scriptFile}
                  value={script}
                  empty={t.import.noScript}
                  onRemove={() => setScript(null)}
                />
              </Panel>
            </div>
          ) : (
            <Panel className="fade-up space-y-5 p-6">
              <div>
                <SectionLabel
                  hint={
                    <button type="button" className="text-brand hover:underline" onClick={() => setUrl(SAMPLE_PROJECT.youtubeUrl)}>
                      {t.import.useSampleUrl}
                    </button>
                  }
                >
                  <label htmlFor="yt-url">{t.import.urlLabel}</label>
                </SectionLabel>
                <input
                  id="yt-url"
                  type="url"
                  value={url}
                  disabled={fetchProgress.running}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder={t.import.urlPlaceholder}
                  className="h-10 w-full rounded-lg border border-white/10 bg-ink-900 px-3 font-mono text-sm text-white placeholder:text-slate-600"
                />
                {url.trim() !== '' && !urlOk && <p className="mt-1.5 text-xs text-red-300">{t.import.urlInvalid}</p>}
              </div>

              <div>
                <SectionLabel>{t.import.resolution}</SectionLabel>
                <div className="flex gap-2">
                  {RESOLUTIONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={resolution === r}
                      disabled={fetchProgress.running}
                      onClick={() => setResolution(r)}
                      className={cx(
                        'h-9 rounded-lg border px-4 text-sm font-medium',
                        resolution === r ? 'border-brand bg-brand/10 text-brand' : 'border-white/10 text-slate-300 hover:bg-white/5',
                      )}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/10 bg-ink-900 p-3.5">
                <input
                  type="checkbox"
                  checked={rights}
                  disabled={fetchProgress.running}
                  onChange={(e) => setRights(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#FFD400]"
                />
                <span>
                  <span className="block text-sm font-medium text-white">{t.import.rights}</span>
                  <span className="block text-xs text-slate-400">{t.import.rightsHint}</span>
                </span>
              </label>

              {fetchProgress.running ? (
                <div className="space-y-3">
                  {[t.import.stageTranscript, t.import.stageVideo].map((label, i) => (
                    <div key={label}>
                      <div className="mb-1.5 flex justify-between text-xs">
                        <span className="text-slate-300">
                          {label}
                          {i === 1 && ` · ${resolution}`}
                        </span>
                        <span className="text-slate-400 tabular-nums">{fetchProgress.progress[i]}%</span>
                      </div>
                      <ProgressBar value={fetchProgress.progress[i]} />
                    </div>
                  ))}
                </div>
              ) : (
                <Button variant="primary" disabled={!canFetch} onClick={fetchProgress.start}>
                  {t.import.fetch}
                </Button>
              )}
            </Panel>
          )}
        </div>
      )}
    </Page>
  );
}

function FileRow({
  icon,
  label,
  value,
  empty,
  onRemove,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | null;
  empty: string;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className={value ? 'text-emerald-300' : 'text-slate-500'}>{icon}</span>
      <span className="w-20 shrink-0 text-[13px] font-medium text-slate-300">{label}</span>
      <span className={cx('min-w-0 flex-1 truncate text-[13px]', value ? 'font-mono text-white' : 'text-slate-500')}>
        {value ?? empty}
      </span>
      {value && (
        <Button variant="ghost" size="sm" onClick={onRemove} aria-label={t.import.remove} title={t.import.remove}>
          <X size={14} />
        </Button>
      )}
    </div>
  );
}
