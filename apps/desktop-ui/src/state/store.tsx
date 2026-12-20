/**
 * สถานะทั้งหมดของม็อกอัป เก็บในหน่วยความจำเท่านั้น (รีเฟรชแล้วหาย ไม่มี backend / localStorage)
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AudioMode, Template } from '@vehok/blueprint';
import {
  PLAINSIGHT_BRAND,
  SAMPLE_PROJECT,
  SAMPLE_SHOTS,
  SAMPLE_STORIES,
  VOICES,
  type Shot,
  type Story,
} from '../data/sample';
import { buildAndValidate, type StylingState } from '../lib/blueprint';

export type Plan = 'free' | 'creator' | 'pro';
export type Screen = 'import' | 'indexing' | 'script' | 'review' | 'style' | 'export' | 'settings';
export const STEP_SCREENS = ['import', 'indexing', 'script', 'review', 'style', 'export'] as const;
export type StepScreen = (typeof STEP_SCREENS)[number];

export const PLAN_CREDITS: Record<Plan, number> = { free: 3, creator: 100, pro: 0 };

export type Source =
  | { kind: 'local_file'; videoName: string; videoSize: string; scriptName: string | null }
  | { kind: 'youtube'; url: string; resolution: string; rightsConfirmed: boolean };

export interface Job {
  status: 'queued' | 'rendering' | 'done';
  progress: number;
}

export interface AppState {
  account: { loggedIn: boolean; email: string; plan: Plan; credits: number };
  screen: Screen;
  source: Source | null;
  indexed: boolean;
  gen: { template: Template; audioMode: AudioMode; voiceId: string; count: number };
  generated: boolean;
  stories: Story[];
  activeStoryId: string | null;
  styling: StylingState;
  exportCfg: { folder: string; fps: 30 | 60 };
  jobs: Record<string, Job>;
}

const initialState: AppState = {
  account: { loggedIn: false, email: '', plan: 'creator', credits: 0 },
  screen: 'import',
  source: null,
  indexed: false,
  gen: { template: 'viral_hook', audioMode: 'ai_rewrite_tts', voiceId: VOICES[0].id, count: 8 },
  generated: false,
  stories: [],
  activeStoryId: null,
  styling: { layout: 'plainsight_v3_3', brandColor: PLAINSIGHT_BRAND, font: 'Sarabun', ccEnabled: true },
  exportCfg: { folder: 'D:\\Vehok\\Exports\\PS012', fps: 30 },
  jobs: {},
};

function cloneStories(count: number, previous: Story[]): Story[] {
  const prev = new Map(previous.map((s) => [s.id, s]));
  return SAMPLE_STORIES.slice(0, count).map((s) => {
    const old = prev.get(s.id);
    // เรื่องที่ปลดล็อกไปแล้วจะไม่ถูกเขียนทับ (ไม่เสียเครดิตซ้ำ)
    if (old?.unlocked) return old;
    return { ...s, paragraphs: s.paragraphs.map((p) => ({ ...p, shotIds: [...p.shotIds] })) };
  });
}

function useStoreValue() {
  const [s, setS] = useState<AppState>(initialState);

  const patch = (p: Partial<AppState>) => setS((prev) => ({ ...prev, ...p }));
  const mapStory = (id: string, fn: (story: Story) => Story) =>
    setS((prev) => ({ ...prev, stories: prev.stories.map((st) => (st.id === id ? fn(st) : st)) }));

  const shots = SAMPLE_SHOTS;
  const shotsById = useMemo(() => new Map<string, Shot>(shots.map((x) => [x.id, x])), [shots]);

  /** ช็อตไหนถูกใช้ในชอร์ตไหนแล้วบ้าง (นับเฉพาะเรื่องที่ปลดล็อกแล้ว) */
  const shotUsage = useMemo(() => {
    const usage = new Map<string, number[]>();
    for (const story of s.stories) {
      if (!story.unlocked) continue;
      for (const p of story.paragraphs)
        for (const id of p.shotIds) {
          const list = usage.get(id) ?? [];
          if (!list.includes(story.index)) list.push(story.index);
          usage.set(id, list);
        }
    }
    return usage;
  }, [s.stories]);

  /** คลิปที่พร้อมผลิต = ปลดล็อกแล้วและติ๊กเลือกไว้ */
  const clips = useMemo(() => s.stories.filter((st) => st.unlocked && st.selected), [s.stories]);

  const blueprintFor = (story: Story) =>
    buildAndValidate({
      story,
      shots: shotsById,
      template: s.gen.template,
      audioMode: s.gen.audioMode,
      voiceId: s.gen.voiceId,
      styling: s.styling,
      fps: s.exportCfg.fps,
      watermark: s.account.plan === 'free',
      source:
        s.source?.kind === 'youtube'
          ? { kind: 'youtube', uri: s.source.url, rightsConfirmed: s.source.rightsConfirmed }
          : { kind: 'local_file', uri: s.source?.videoName ?? SAMPLE_PROJECT.videoFile, rightsConfirmed: true },
    });

  const canEnter = (screen: Screen): boolean => {
    switch (screen) {
      case 'import':
      case 'settings':
        return true;
      case 'indexing':
        return s.source !== null;
      case 'script':
        return s.indexed;
      case 'review':
        return s.generated;
      case 'style':
      case 'export':
        return s.generated && clips.length > 0;
    }
  };

  // คิวเรนเดอร์จำลอง: ทำทีละคลิป เดินต่อแม้ผู้ใช้เปลี่ยนหน้า
  const hasActiveJobs = Object.values(s.jobs).some((j) => j.status !== 'done');
  useEffect(() => {
    if (!hasActiveJobs) return;
    const timer = setInterval(() => {
      setS((prev) => {
        const entries = Object.entries(prev.jobs);
        const rendering = entries.find(([, j]) => j.status === 'rendering');
        const jobs = { ...prev.jobs };
        if (rendering) {
          const [id, job] = rendering;
          const progress = Math.min(100, job.progress + 3 + Math.random() * 5);
          jobs[id] = progress >= 100 ? { status: 'done', progress: 100 } : { status: 'rendering', progress };
        } else {
          const queued = entries.find(([, j]) => j.status === 'queued');
          if (!queued) return prev;
          jobs[queued[0]] = { status: 'rendering', progress: 0 };
        }
        return { ...prev, jobs };
      });
    }, 140);
    return () => clearInterval(timer);
  }, [hasActiveJobs]);

  const actions = {
    login: (email: string, plan: Plan) =>
      patch({ account: { loggedIn: true, email, plan, credits: PLAN_CREDITS[plan] } }),
    logout: () => setS(initialState),
    setPlan: (plan: Plan) =>
      setS((prev) => ({ ...prev, account: { ...prev.account, plan, credits: PLAN_CREDITS[plan] } })),
    addCredits: (n: number) =>
      setS((prev) => ({ ...prev, account: { ...prev.account, credits: prev.account.credits + n } })),
    go: (screen: Screen) => patch({ screen }),
    setSource: (source: Source | null) =>
      // เปลี่ยนต้นฉบับ = เริ่มโปรเจกต์ใหม่
      setS((prev) => ({
        ...prev,
        source,
        indexed: false,
        generated: false,
        stories: [],
        activeStoryId: null,
        jobs: {},
      })),
    setIndexed: () => patch({ indexed: true }),
    setGen: (g: Partial<AppState['gen']>) => setS((prev) => ({ ...prev, gen: { ...prev.gen, ...g } })),
    generate: () =>
      setS((prev) => {
        const stories = cloneStories(prev.gen.count, prev.stories);
        return { ...prev, generated: true, stories, activeStoryId: stories[0]?.id ?? null };
      }),
    setActiveStory: (id: string) => patch({ activeStoryId: id }),
    toggleSelected: (id: string) => mapStory(id, (st) => ({ ...st, selected: !st.selected })),
    /** ปลดล็อกเรื่อง: หัก 1 เครดิต (แผน Pro BYOK ไม่หัก) คืน false ถ้าเครดิตไม่พอ */
    unlock: (id: string): boolean => {
      const story = s.stories.find((st) => st.id === id);
      if (!story || story.unlocked) return true;
      const isPro = s.account.plan === 'pro';
      if (!isPro && s.account.credits < 1) return false;
      setS((prev) => ({
        ...prev,
        account: { ...prev.account, credits: isPro ? prev.account.credits : prev.account.credits - 1 },
        stories: prev.stories.map((st) => (st.id === id ? { ...st, unlocked: true, selected: true } : st)),
      }));
      return true;
    },
    editParagraph: (storyId: string, paragraphId: string, text: string) =>
      mapStory(storyId, (st) => ({
        ...st,
        paragraphs: st.paragraphs.map((p) => (p.id === paragraphId ? { ...p, text } : p)),
      })),
    swapShot: (storyId: string, paragraphId: string, slot: number, shotId: string) =>
      mapStory(storyId, (st) => ({
        ...st,
        paragraphs: st.paragraphs.map((p) =>
          p.id === paragraphId ? { ...p, shotIds: p.shotIds.map((x, i) => (i === slot ? shotId : x)) } : p,
        ),
      })),
    setTopic: (storyId: string, topic: string) => mapStory(storyId, (st) => ({ ...st, topic })),
    setStyling: (p: Partial<StylingState>) => setS((prev) => ({ ...prev, styling: { ...prev.styling, ...p } })),
    setExportCfg: (p: Partial<AppState['exportCfg']>) =>
      setS((prev) => ({ ...prev, exportCfg: { ...prev.exportCfg, ...p } })),
    enqueue: (ids: string[]) =>
      setS((prev) => {
        const jobs = { ...prev.jobs };
        for (const id of ids) if (!jobs[id] || jobs[id].status === 'done') jobs[id] = { status: 'queued', progress: 0 };
        return { ...prev, jobs };
      }),
  };

  return { s, a: actions, shots, shotsById, shotUsage, clips, blueprintFor, canEnter };
}

type Store = ReturnType<typeof useStoreValue>;
const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const value = useStoreValue();
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore ต้องใช้ภายใน StoreProvider');
  return ctx;
}
