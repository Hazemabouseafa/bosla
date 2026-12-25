'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './GraduateHero.module.css';

const assets = '/images/graduate';
const suit = [[193,485,455],[194,488,459],[194,489,460],[196,489,458],[196,499,469],[196,494,464],[171,502,475]];
const clamp = (v:number, lo=0, hi=1) => Math.min(hi, Math.max(lo,v));

function paint(canvas:HTMLCanvasElement, route:HTMLImageElement, atlas:HTMLImageElement, t:number) {
  const ctx=canvas.getContext('2d');
  const w=canvas.clientWidth, h=canvas.clientHeight;
  if (!ctx || !w || !h) return;
  const d=Math.min(window.devicePixelRatio, w < 768 ? 1.5 : 2);
  if (canvas.width!==Math.round(w*d) || canvas.height!==Math.round(h*d)) {
    canvas.width=Math.round(w*d);
    canvas.height=Math.round(h*d);
  }
  const walk=clamp((t-.035)/.855);
  const x=366+1370*walk, y=584+42*walk;
  const viewW=Math.min(clamp(655*w/h,660,1520),724*w/h);
  // Pan further toward the workers in the narrow mobile shot after the graduate arrives.
  const closingPan = viewW < 520 ? Math.max(0, 520 - viewW) * .34 * clamp((walk - .82) / .18) : 0;
  const cam=clamp(x-viewW*(.43-.18*walk)+closingPan,0,2172-viewW);
  const top=clamp(371-viewW*h/w/2,0,Math.max(0,724-viewW*h/w));
  const scale=d*w/viewW;
  ctx.setTransform(scale,0,0,scale,-cam*scale,-top*scale);
  ctx.drawImage(route,0,0);
  ctx.save();
  ctx.translate(x+26,y-1);
  ctx.scale(52,5);
  const shadow=ctx.createRadialGradient(0,0,0,0,0,1);
  shadow.addColorStop(0,'rgba(51,36,25,.48)');
  shadow.addColorStop(1,'rgba(51,36,25,0)');
  ctx.fillStyle=shadow;
  ctx.fillRect(-1,-1,2,2);
  ctx.restore();
  const pose=walk>0 && walk<1 ? Math.floor(walk*42)%6 : t>.94 ? 7 : 6;
  function sprite(index:number, head:number, feet:number, height:number, opacity:number) {
    if (!ctx || opacity<=0) return;
    const k=(305+28*walk)/height;
    ctx.globalAlpha=opacity;
    ctx.drawImage(atlas,(index%8)*362,Math.floor(index/8)*543,362,543,x-head*k,y-feet*k,362*k,543*k);
    ctx.globalAlpha=1;
  }
  if (x < 775) {
    const index = Math.min(pose, 6);
    sprite(8 + index, suit[index][0], suit[index][1], suit[index][2], 1);
  } else if (x < 1570) {
    sprite(16 + pose, 181, 498, 470, 1);
  } else {
    sprite(pose, 181, 498, 470, 1);
  }
}

type Props = { isEn: boolean; paused: boolean; title?: string; subtitle?: string };
export function GraduateHero({ isEn, paused, title, subtitle }: Props) {
  const section=useRef<HTMLElement>(null);
  const stage=useRef<HTMLDivElement>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const [ready,setReady]=useState(false);
  const [failed,setFailed]=useState(false);
  const [dataSaver, setDataSaver] = useState<boolean | null>(null);
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    setDataSaver(Boolean(connection?.saveData));
  }, []);
  const staticScene=paused || failed || dataSaver === true;

  useEffect(() => {
    const header = document.querySelector<HTMLElement>('.bosla-site-header');
    const frame = stage.current;
    if (!header || !frame) return;
    const update = () => {
      frame.style.setProperty('--bosla-header-height', header.getBoundingClientRect().height + 'px');
    };
    const observer = new ResizeObserver(update);
    observer.observe(header);
    update();
    return () => observer.disconnect();
  }, []);

  useEffect(()=>{
    if (staticScene || dataSaver === null) {
      setReady(false);
      return;
    }
    const root=section.current!, frame=stage.current!, screen=canvas.current!;
    const route=new Image(), atlas=new Image();
    let active=true, request=0;
    let displayed: number | undefined;
    let previousFrame = 0;
    const draw=(now: number)=>{
      request=0;
      const bounds=root.getBoundingClientRect();
      if(bounds.bottom<0 || bounds.top>innerHeight) return;
      const stickyTop = parseFloat(getComputedStyle(frame).top) || 0;
      const progress = clamp((stickyTop - bounds.top) / Math.max(1, root.offsetHeight - frame.offsetHeight));
      const elapsed = previousFrame ? clamp(now - previousFrame, 8, 40) : 16;
      previousFrame = now;
      displayed = displayed === undefined ? progress : displayed + (progress - displayed) * (1 - Math.exp(-elapsed / 60));
      if (Math.abs(progress - displayed) < .0002) displayed = progress;
      paint(screen, route, atlas, displayed);
      if (displayed !== progress) request = requestAnimationFrame(draw);
    };
    const schedule=()=>{if(active && !request && route.naturalWidth && atlas.naturalWidth) request=requestAnimationFrame(draw)};
    const resize=new ResizeObserver(schedule);
    route.decoding = atlas.decoding = 'async';
    route.src=assets+'/route.jpg';
    atlas.src=assets+'/graduate.webp';
    Promise.all([route.decode(),atlas.decode()]).then(()=>{
      if(!active)return;
      draw(performance.now()); setReady(true);
      resize.observe(frame); resize.observe(screen);
      window.addEventListener('scroll',schedule,{passive:true});
    }).catch(()=>{if(active)setFailed(true)});
    return ()=>{active=false;cancelAnimationFrame(request);resize.disconnect();window.removeEventListener('scroll',schedule)};
  },[staticScene, dataSaver]);

  return <section id="hero-stage" ref={section} className={styles.route} data-static={staticScene}>
    <div className={styles.stage} ref={stage}>
      <div className={styles.screen}><img src={assets+'/poster.jpg'} alt="" fetchPriority="high"/>
        <canvas ref={canvas} style={{opacity:ready?1:0}} role="img" aria-label={isEn?'A Bosla graduate walks from the academy to the farm to guide the team.':'خريج بوصلة يمشي من الأكاديمية للمزرعة ويوجّه فريق العمل.'}/>
        <div className={styles.copy}>
          <h1 data-bosla-live-field="hero.title">{title?.trim() || (isEn ? 'Turn knowledge into experience' : 'معرفة تتحوّل إلى خبرة')}</h1>
          <p data-bosla-live-field="hero.subtitle">{subtitle?.trim() || (isEn
            ? 'An applied learning platform offering courses, structured learning paths, and professional diplomas in poultry, veterinary medicine, nutrition, and business management.'
            : 'منصة تعليمية تطبيقية تجمع بين الكورسات المعتمدة، المسارات المتدرجة، والدبلومات المهنية في الدواجن والطب البيطري والتغذية وإدارة الأعمال.')}</p>
        </div>
      </div>
    </div>
  </section>
}

