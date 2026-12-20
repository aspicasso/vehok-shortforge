/**
 * พรีวิว 9:16 ด้วย HTML/CSS บนแคนวาส 1080x1920 แล้วย่อให้พอดีพื้นที่
 * ทุกอย่างวาดจาก Blueprint (styling + timeline + info_cards) เหมือนที่ตัวเรนเดอร์จริงจะใช้
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { CANVAS_HEIGHT, CANVAS_WIDTH, type Blueprint, type SubtitleLine } from '@vehok/blueprint';
import type { Shot } from '../data/sample';
import { t } from '../i18n';
import { PLAINSIGHT } from '../lib/blueprint';
import { visibleLength } from '../lib/thai';
import { ShotArt } from './ShotArt';

const P = PLAINSIGHT;
const SUBTITLE_SIZE = 64;
const SUBTITLE_MAX_WIDTH = CANVAS_WIDTH - 120;

function readableOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.55 ? '#000000' : '#FFFFFF';
}

function locate(bp: Blueprint, timeMs: number) {
  const voice = bp.audio.voice_duration_ms;
  const inHold = timeMs >= voice;
  const tt = Math.min(timeMs, voice - 1);
  const seg = bp.timeline.find((s) => tt >= s.start_ms && tt < s.end_ms) ?? bp.timeline[bp.timeline.length - 1];
  const shotRef = seg.shots.find((s) => tt >= s.out_start_ms && tt < s.out_end_ms) ?? seg.shots[seg.shots.length - 1];
  const line = [...seg.subtitle_lines].reverse().find((l) => l.start_ms <= tt) ?? seg.subtitle_lines[0];
  // คำที่กำลังพูดเท่านั้นที่เป็นสีไฮไลต์ พูดจบแล้วกลับเป็นสีขาว
  const activeWord = inHold ? -1 : line.words.findIndex((w) => tt >= w.start_ms && tt < w.end_ms);
  const cards = inHold ? [] : bp.info_cards.filter((c) => tt >= c.start_ms && tt < c.end_ms);
  const shotProgress = (tt - shotRef.out_start_ms) / Math.max(1, shotRef.out_end_ms - shotRef.out_start_ms);
  return { seg, shotRef, line, activeWord, cards, shotProgress };
}

/** ซับคาราโอเกะบรรทัดเดียว วาดด้วย SVG เพื่อวาง baseline ได้ตรงพิกเซลและมีขอบดำคมชัด */
function KaraokeLine({
  line,
  activeWord,
  cc,
  fontFamily,
}: {
  line: SubtitleLine;
  activeWord: number;
  cc: Blueprint['styling']['cc'];
  fontFamily: string;
}) {
  const ref = useRef<SVGTextElement>(null);

  // ถ้าบรรทัดกว้างเกินกรอบ ให้ย่อฟอนต์ลงแทนการขึ้นบรรทัดใหม่ (ต้องอยู่บรรทัดเดียวเสมอ)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = `${SUBTITLE_SIZE}px`;
      const width = el.getComputedTextLength();
      if (width > SUBTITLE_MAX_WIDTH) {
        el.style.fontSize = `${Math.floor((SUBTITLE_SIZE * SUBTITLE_MAX_WIDTH) / width)}px`;
      }
    };
    fit();
    document.fonts?.ready.then(fit).catch(() => undefined);
  }, [line, fontFamily]);

  return (
    <svg
      width={CANVAS_WIDTH}
      height={CANVAS_HEIGHT}
      viewBox={`0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}`}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      <text
        ref={ref}
        x={CANVAS_WIDTH / 2}
        y={cc.baseline_y}
        textAnchor="middle"
        style={{
          fontFamily,
          fontWeight: 700,
          whiteSpace: 'pre',
          paintOrder: 'stroke',
          stroke: cc.outline_color,
          strokeWidth: 10,
          strokeLinejoin: 'round',
        }}
      >
        {line.words.map((w, i) => (
          <tspan key={i} fill={i === activeWord && cc.style === 'word_highlight' ? cc.highlight_color : cc.base_color}>
            {w.text}
          </tspan>
        ))}
      </text>
    </svg>
  );
}

function TopicCard({ text, color, fontFamily }: { text: string; color: string; fontFamily: string }) {
  const maxWidth = P.topicCard.maxRight - P.topicCard.x;
  const textRoom = maxWidth - P.topicCard.barWidth - 64;
  const fontSize = Math.max(30, Math.min(52, Math.floor(textRoom / (Math.max(1, visibleLength(text)) * 0.6))));
  return (
    <div
      style={{
        position: 'absolute',
        left: P.topicCard.x,
        top: P.topicCard.y,
        height: P.topicCard.height,
        maxWidth,
        display: 'flex',
        alignItems: 'center',
        background: 'rgba(0,0,0,0.85)',
        borderRadius: 18,
        overflow: 'hidden',
      }}
    >
      <div style={{ width: P.topicCard.barWidth, alignSelf: 'stretch', background: color, flexShrink: 0 }} />
      <div
        style={{
          padding: '0 32px',
          color: '#FFFFFF',
          fontFamily,
          fontWeight: 700,
          fontSize,
          lineHeight: 1.25,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {text}
      </div>
    </div>
  );
}

function LogoPlaceholder() {
  return (
    <div
      style={{
        position: 'absolute',
        left: P.logo.x,
        top: P.logo.y,
        width: P.logo.width,
        height: P.logo.height,
        borderRadius: '50%',
        background: 'radial-gradient(circle at 35% 30%, #2a3345, #0b0e15)',
        border: '6px solid #FFFFFF',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#FFFFFF',
        fontFamily: "'Kanit', sans-serif",
        fontWeight: 700,
        fontSize: 44,
        letterSpacing: 2,
      }}
    >
      {t.style.logoPlaceholder}
    </div>
  );
}

/** พื้นหลังคงที่ของ Plainsight (ภาพแทน — แอปจริงใช้ไฟล์ภาพพื้นหลังของช่อง) */
function StaticBackground() {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background:
          'repeating-linear-gradient(135deg, rgba(255,255,255,0.035) 0 2px, transparent 2px 46px), radial-gradient(90% 50% at 50% 0%, #1d2740 0%, transparent 70%), linear-gradient(180deg, #111725 0%, #07090e 100%)',
      }}
    />
  );
}

function Picture({ shot, box, progress, motion }: { shot: Shot | undefined; box: CSSProperties; progress: number; motion: string }) {
  const scale = motion === 'zoom_in' ? 1 + 0.06 * progress : motion === 'zoom_out' ? 1.06 - 0.06 * progress : 1.03;
  const shift = motion === 'pan_left_to_right' ? -1.5 + 3 * progress : motion === 'pan_right_to_left' ? 1.5 - 3 * progress : 0;
  return (
    <div style={{ position: 'absolute', overflow: 'hidden', background: '#000', ...box }}>
      {shot && (
        <div style={{ position: 'absolute', inset: 0, transform: `scale(${scale}) translateX(${shift}%)` }}>
          <ShotArt shot={shot} showMeta={false} className="h-full w-full" />
        </div>
      )}
      {shot && (
        <div
          style={{
            position: 'absolute',
            left: 24,
            top: 20,
            right: 24,
            color: 'rgba(255,255,255,0.75)',
            fontFamily: "'Noto Sans Thai', sans-serif",
            fontSize: 26,
            lineHeight: 1.4,
          }}
        >
          <span style={{ fontFamily: 'ui-monospace, monospace', opacity: 0.8 }}>
            {t.style.placeholderShot} #{shot.number}
          </span>
          <br />
          {shot.description}
        </div>
      )}
    </div>
  );
}

function Guides() {
  const line = (style: CSSProperties, label: string) => (
    <div style={{ position: 'absolute', borderColor: 'rgba(56,189,248,0.9)', borderStyle: 'dashed', borderWidth: 0, ...style }}>
      <span
        style={{
          position: 'absolute',
          left: 4,
          top: 2,
          background: 'rgba(56,189,248,0.9)',
          color: '#000',
          fontFamily: 'ui-monospace, monospace',
          fontSize: 22,
          padding: '0 8px',
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </span>
    </div>
  );
  return (
    <>
      {line({ left: 0, right: 0, top: P.picture.y, borderTopWidth: 3 }, `y${P.picture.y}`)}
      {line({ left: 0, right: 0, top: P.picture.y + P.picture.height, borderTopWidth: 3 }, `y${P.picture.y + P.picture.height}`)}
      {line({ left: 0, right: 0, top: P.subtitleBaselineY, borderTopWidth: 3 }, `baseline y${P.subtitleBaselineY}`)}
      {line({ left: 0, right: 0, top: P.safeBottomY, borderTopWidth: 3 }, `y${P.safeBottomY}`)}
      {line({ top: 0, bottom: 0, left: P.topicCard.x, borderLeftWidth: 3 }, `x${P.topicCard.x}`)}
      {line({ top: 0, height: 290, left: P.topicCard.maxRight, borderLeftWidth: 3 }, `x${P.topicCard.maxRight}`)}
    </>
  );
}

export function ShortFrame({
  bp,
  shots,
  timeMs,
  guides = false,
}: {
  bp: Blueprint;
  shots: Map<string, Shot>;
  timeMs: number;
  guides?: boolean;
}) {
  const { styling } = bp;
  const { shotRef, line, activeWord, cards, shotProgress } = locate(bp, timeMs);
  const shot = shots.get(shotRef.shot_id);
  const fontFamily = `'${styling.font_family}', 'Sarabun', sans-serif`;
  const color = styling.primary_color;
  const topic = styling.topic_card.enabled ? styling.topic_card.text : '';
  const picture = { shot, progress: shotProgress, motion: shotRef.motion };

  let body: ReactNode;
  switch (styling.layout) {
    case 'plainsight_v3_3':
      body = (
        <>
          <StaticBackground />
          <Picture {...picture} box={{ left: P.picture.x, top: P.picture.y, width: P.picture.width, height: P.picture.height }} />
          {topic && <TopicCard text={topic} color={color} fontFamily={fontFamily} />}
          {styling.logo && <LogoPlaceholder />}
        </>
      );
      break;
    case 'full_crop':
      body = (
        <>
          <Picture {...picture} box={{ inset: 0 }} />
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 55%, rgba(0,0,0,0.75) 85%)' }} />
          {topic && <TopicCard text={topic} color={color} fontFamily={fontFamily} />}
        </>
      );
      break;
    case 'blur_background':
      body = (
        <>
          {shot && (
            <div style={{ position: 'absolute', inset: -120, filter: 'blur(60px) brightness(0.6)' }}>
              <ShotArt shot={shot} showMeta={false} className="h-full w-full" />
            </div>
          )}
          <Picture {...picture} box={{ left: 0, top: 656, width: 1080, height: 608 }} />
          {topic && (
            <div
              style={{
                position: 'absolute',
                left: 60,
                right: 60,
                top: 440,
                textAlign: 'center',
                color: '#FFFFFF',
                fontFamily,
                fontWeight: 700,
                fontSize: 68,
                lineHeight: 1.3,
                textShadow: '0 4px 24px rgba(0,0,0,0.8)',
              }}
            >
              {topic}
            </div>
          )}
        </>
      );
      break;
    case 'top_title_bar':
      body = (
        <>
          <Picture {...picture} box={{ left: 0, top: 300, width: 1080, height: 1620 }} />
          <div style={{ position: 'absolute', left: 0, right: 0, top: 1300, bottom: 0, background: 'linear-gradient(180deg, transparent, rgba(0,0,0,0.75) 60%)' }} />
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 0,
              height: 300,
              background: color,
              color: readableOn(color),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 60px',
              textAlign: 'center',
              fontFamily,
              fontWeight: 700,
              fontSize: 72,
              lineHeight: 1.25,
            }}
          >
            {topic || bp.title}
          </div>
        </>
      );
      break;
  }

  return (
    <div style={{ position: 'relative', width: CANVAS_WIDTH, height: CANVAS_HEIGHT, overflow: 'hidden', background: '#000' }}>
      {body}

      {cards.map((card) => (
        <div
          key={card.id}
          className="fade-up"
          style={{
            position: 'absolute',
            left: card.anchor.x,
            top: card.anchor.y,
            maxWidth: 760,
            display: 'flex',
            background: 'rgba(0,0,0,0.85)',
            borderRadius: 18,
            overflow: 'hidden',
          }}
        >
          <div style={{ width: 8, background: color, flexShrink: 0 }} />
          <div style={{ padding: '22px 36px 26px 30px', fontFamily, textAlign: 'left' }}>
            {card.heading && <div style={{ color, fontWeight: 700, fontSize: 76, lineHeight: 1.15 }}>{card.heading}</div>}
            <div style={{ color: '#FFFFFF', fontWeight: 700, fontSize: 40, lineHeight: 1.35 }}>{card.body}</div>
          </div>
        </div>
      ))}

      {styling.watermark.enabled && (
        <div
          style={{
            position: 'absolute',
            right: 28,
            top: styling.layout === 'blur_background' ? 1200 : 1316,
            color: 'rgba(255,255,255,0.7)',
            fontFamily: "'Kanit', sans-serif",
            fontSize: 30,
            textShadow: '0 2px 6px rgba(0,0,0,0.8)',
          }}
        >
          {styling.watermark.text}
        </div>
      )}

      {styling.cc.enabled && <KaraokeLine line={line} activeWord={activeWord} cc={styling.cc} fontFamily={fontFamily} />}
      {guides && styling.layout === 'plainsight_v3_3' && <Guides />}
    </div>
  );
}

/** ย่อแคนวาส 1080x1920 ให้พอดีกับพื้นที่ที่มี */
export function ScaledPreview(props: Parameters<typeof ShortFrame>[0]) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const update = () => {
      const { width, height } = host.getBoundingClientRect();
      setScale(Math.max(0.05, Math.min(width / CANVAS_WIDTH, height / CANVAS_HEIGHT)));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={hostRef} className="flex h-full w-full items-center justify-center">
      <div
        className="overflow-hidden rounded-xl shadow-2xl ring-1 ring-white/15"
        style={{ width: CANVAS_WIDTH * scale, height: CANVAS_HEIGHT * scale }}
      >
        <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>
          <ShortFrame {...props} />
        </div>
      </div>
    </div>
  );
}
