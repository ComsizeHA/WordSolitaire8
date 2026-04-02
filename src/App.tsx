import React, { useState, useRef, useCallback, useEffect } from 'react';
import type { GameCard, GameState } from './types';
import { ALL_DATA } from './data';
import './index.css';

const FD = 14;
const FU = 30;

function shuffle<T>(a: T[]): T[] {
  const arr = [...a];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function createGame(): GameState {
  const selectedThemes = shuffle([...ALL_DATA]).slice(0, 8);
  const colors = '#f1edeeff';

  const counts = Array(8).fill(2);
  let remainingWords = 12;
  while (remainingWords > 0) {
    const r = (Math.random() * 8) | 0;
    if (counts[r] < 6) {
      counts[r]++;
      remainingWords--;
    }
  }

  let uid = 0;
  const deck: GameCard[] = [];
  selectedThemes.forEach((t, i) => {
    const themeId = `T${i}`;
    deck.push({
      id: `c${uid++}`, themeId, type: 'theme', label: t.theme,
      color: colors, targetCount: counts[i], faceUp: false
    });
    const themeWords = shuffle([...t.words]).slice(0, counts[i]);
    themeWords.forEach(w =>
      deck.push({ id: `c${uid++}`, themeId, type: 'word', label: w, color: colors, faceUp: false })
    );
  });

  const shuffled = shuffle(deck);
  const columns: GameCard[][] = [[], [], [], []];
  [3, 4, 5, 6].forEach((n, c) => {
    for (let i = 0; i < n; i++) {
      const card = shuffled.pop()!;
      columns[c].push(card);
    }
    const top = shuffled.pop()!;
    top.faceUp = true;
    columns[c].push(top);
  });

  return {
    columns,
    foundations: Array(3).fill(null).map(() => []),
    stock: shuffled,
    waste: [],
    cleared: 0
  };
}

const CardView = React.memo(({ card, width, height, marginTop, zIndex, completing, dragging, onPD, currentCount }: {
  card: GameCard; width: number; height: number;
  marginTop?: number; zIndex?: number; completing?: boolean; dragging?: boolean;
  onPD?: (e: React.PointerEvent) => void;
  currentCount?: number;
}) => {
  const base: React.CSSProperties = {
    width, height, flexShrink: 0, zIndex, position: 'relative',
    opacity: dragging ? 0.2 : 1,
    transition: 'opacity 0.1s',
  };
  if (marginTop !== undefined) base.marginTop = marginTop;

  if (!card.faceUp) return <div className="card card-back" style={base} onPointerDown={onPD} />;

  const isTheme = card.type === 'theme';
  const cls = `card ${isTheme ? 'card-theme' : 'card-word'} ${completing ? 'completing' : ''}`;
  const bg = isTheme ? `color-mix(in srgb, ${card.color} 40%, #1a2535)` : card.color;

  return (
    <div className={cls} style={{ ...base, backgroundColor: bg }} onPointerDown={onPD}>
      <span className="card-label">{card.label}</span>
      {isTheme && (
        <span className="card-progress-top">
          {currentCount !== undefined ? `${currentCount}/${card.targetCount}` : `0/${card.targetCount}`}
        </span>
      )}
    </div>
  );
});

export default function App() {
  const [gs, setGs] = useState<GameState>(createGame);
  const [clearing, setClearing] = useState<Set<string>>(new Set());
  const [draggingIds, setDraggingIds] = useState<Set<string>>(new Set());
  const [won, setWon] = useState(false);
  const [cardW, setCardW] = useState(80);
  const cardH = Math.round(cardW * 1.4);

  const measureRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const update = () => {
      const w = el.offsetWidth;
      const cw = Math.floor((w - 40) / 4);
      setCardW(Math.max(60, Math.min(cw, 110)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
  }, []);

  const drawStock = useCallback(() => {
    setGs(s => {
      if (s.stock.length === 0) {
        if (s.waste.length === 0) return s;
        const recycled = [...s.waste].reverse().map(c => ({ ...c, faceUp: false }));
        return { ...s, stock: recycled, waste: [] };
      }
      const stock = [...s.stock];
      const card = { ...stock.pop()!, faceUp: true };
      return { ...s, stock, waste: [...s.waste, card] };
    });
  }, []);

  const dragRef = useRef<{
    subStack: GameCard[];
    src: { zone: 'waste' | 'col' | 'found'; idx: number; from: number };
    ghosts: HTMLElement[];
    ox: number; oy: number;
    moved: boolean;
  } | null>(null);

  const startDrag = useCallback((e: React.PointerEvent, subStack: GameCard[], src: { zone: 'waste' | 'col' | 'found'; idx: number; from: number }) => {
    if (e.button !== 0) return;
    if (!subStack[0].faceUp) return;

    const el = e.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();

    const ghosts = subStack.map((c, i) => {
      const g = document.createElement('div');
      g.className = `card ${c.type === 'theme' ? 'card-theme' : 'card-word'}`;
      g.innerHTML = `<span class="card-label">${c.label}</span>`;
      g.style.cssText = `
        position: fixed; width: ${r.width}px; height: ${r.height}px;
        left: ${r.left}px; top: ${r.top + i * FU}px;
        z-index: 9999; pointer-events: none; border-radius: 8px;
        background-color: ${c.type === 'theme' ? `color-mix(in srgb, ${c.color} 40%, #1a2535)` : c.color};
        box-shadow: 0 12px 24px rgba(0,0,0,0.4); transform: scale(1.05);
      `;
      document.body.appendChild(g);
      return g;
    });

    dragRef.current = { subStack, src, ghosts, ox: e.clientX, oy: e.clientY, moved: false };

    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      const dx = ev.clientX - dragRef.current.ox;
      const dy = ev.clientY - dragRef.current.oy;

      if (!dragRef.current.moved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
        dragRef.current.moved = true;
        setDraggingIds(new Set(subStack.map(c => c.id)));
      }

      dragRef.current.ghosts.forEach((g, i) => {
        g.style.left = (r.left + dx) + 'px';
        g.style.top = (r.top + dy + i * FU) + 'px';
      });
    };

    const onUp = (ev: PointerEvent) => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);

      if (!dragRef.current) return;
      const { moved, subStack: ds, src: dSrc, ghosts: dGhosts } = dragRef.current;
      dGhosts.forEach(g => g.remove());
      setDraggingIds(new Set());

      if (!moved) {
        dragRef.current = null;
        return;
      }

      const cx = ev.clientX, cy = ev.clientY;
      let target: { zone: 'col' | 'found'; idx: number } | null = null;

      for (let i = 0; i < 3; i++) {
        const br = document.getElementById(`fslot-${i}`)?.getBoundingClientRect();
        if (br && cx >= br.left && cx <= br.right && cy >= br.top && cy <= br.bottom) {
          target = { zone: 'found', idx: i }; break;
        }
      }
      if (!target) {
        for (let i = 0; i < 4; i++) {
          const br = document.getElementById(`col-${i}`)?.getBoundingClientRect();
          if (br && cx >= br.left && cx <= br.right && cy >= br.top && cy <= br.bottom) {
            target = { zone: 'col', idx: i }; break;
          }
        }
      }

      if (target) {
        setGs(prev => {
          if (target.zone === 'col' && dSrc.zone === 'col' && target.idx === dSrc.idx) {
            return prev;
          }

          const s: GameState = JSON.parse(JSON.stringify(prev));
          const first = ds[0];

          if (target!.zone === 'found') {
            if (ds.length > 1) return prev;
            const f = s.foundations[target!.idx];
            if (f.length === 0) { if (first.type !== 'theme') return prev; }
            else { if (f[0].themeId !== first.themeId) return prev; }
          } else {
            const col = s.columns[target!.idx];
            if (col.length > 0) {
              const bot = col[col.length - 1];
              if (!bot.faceUp || bot.themeId !== first.themeId) return prev;
            }
          }

          if (dSrc.zone === 'waste') s.waste.pop();
          else if (dSrc.zone === 'found') s.foundations[dSrc.idx].splice(dSrc.from, 1);
          else s.columns[dSrc.idx].splice(dSrc.from, ds.length);

          if (dSrc.zone === 'col') {
            const sc = s.columns[dSrc.idx];
            if (sc.length > 0) sc[sc.length - 1].faceUp = true;
          }

          if (target!.zone === 'found') s.foundations[target!.idx].push({ ...first });
          else s.columns[target!.idx].push(...ds.map(c => ({ ...c })));

          let cleared = s.cleared;
          const completingIds: string[] = [];
          s.foundations = s.foundations.map(f => {
            if (f.length === 0) return f;
            const theme = f.find(c => c.type === 'theme');
            if (theme && f.length - 1 === theme.targetCount) {
              completingIds.push(...f.map(c => c.id));
              cleared++;
              return [];
            }
            return f;
          });

          if (completingIds.length > 0) {
            setClearing(new Set(completingIds));
            setTimeout(() => {
              setClearing(new Set());
              if (cleared >= 8) setWon(true);
            }, 500);
          }
          s.cleared = cleared;
          return s;
        });
      }
      dragRef.current = null;
    };

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
  }, []);

  const restart = () => { setGs(createGame()); setClearing(new Set()); setWon(false); };

  const topWaste = gs.waste[gs.waste.length - 1];

  return (
    <div id="app">
      <div id="topbar">
        <span>🃏 ワードソリティア <b>{gs.cleared}/8</b> 完了</span>
        <button onClick={restart}>↺ Restart</button>
      </div>

      <div id="board" ref={measureRef}>
        {/* Upper Row: Stock/Waste (Left) & Foundations (Right) */}
        <div id="upper-row" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '20px' }}>

          {/* Stock & Waste Area - Fixed Width to prevent jumping */}
          <div id="stock-waste" style={{ display: 'flex', gap: '8px', minWidth: cardW * 2 + 8 }}>
            <div className="stock-slot" onClick={drawStock} style={{ width: cardW, height: cardH }}>
              {gs.stock.length > 0 ? (
                <div className="card card-back" style={{ width: cardW, height: cardH }} />
              ) : (
                <div className="empty-slot" style={{ width: cardW, height: cardH }}>♻</div>
              )}
            </div>
            <div className="stock-slot" style={{ width: cardW, height: cardH }}>
              {topWaste ? (
                <CardView
                  card={topWaste} width={cardW} height={cardH}
                  onPD={e => startDrag(e, [topWaste], { zone: 'waste', idx: 0, from: gs.waste.length - 1 })}
                />
              ) : (
                <div className="empty-slot" style={{ width: cardW, height: cardH }} />
              )}
            </div>
          </div>

          {/* Foundations (Goal Slots) */}
          <div id="foundation-row" style={{ display: 'flex', gap: '8px' }}>
            {gs.foundations.map((f, i) => {
              const theme = f[0]; // Theme card is always the first in foundation
              return (
                <div key={i} id={`fslot-${i}`} className="fslot">
                  {f.length === 0 ? (
                    <div className="empty-slot" style={{ width: cardW * 0.65, height: cardH * 0.65 }}>＋</div>
                  ) : (
                    <CardView
                      card={theme} width={cardW * 0.65} height={cardH * 0.65}
                      currentCount={f.length - 1}
                      onPD={e => startDrag(e, [f[f.length - 1]], { zone: 'found', idx: i, from: f.length - 1 })}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Tableau (Playing Columns) */}
        <div id="tableau" style={{ display: 'flex', gap: '8px' }}>
          {gs.columns.map((col, ci) => (
            <div key={ci} id={`col-${ci}`} className="tableau-col" style={{ width: cardW, minHeight: cardH + 100 }}>
              {col.length === 0 ? (
                <div className="empty-slot" style={{ width: cardW, height: cardH }} />
              ) : (
                col.map((card, si) => {
                  const mt = si === 0 ? 0 : (col[si - 1].faceUp ? -cardH + FU : -cardH + FD);
                  return (
                    <CardView
                      key={card.id} card={card} width={cardW} height={cardH}
                      marginTop={mt} zIndex={si + 1} completing={clearing.has(card.id)}
                      dragging={draggingIds.has(card.id)}
                      onPD={card.faceUp ? e => startDrag(e, col.slice(si), { zone: 'col', idx: ci, from: si }) : undefined}
                    />
                  );
                })
              )}
            </div>
          ))}
        </div>
      </div>

      {won && (
        <div id="win-overlay">
          <div id="win-box">
            <h1 style={{ fontSize: '3rem' }}>🎉</h1>
            <h2>全テーマ クリア！</h2>
            <p>お見事です！</p>
            <button onClick={restart}>もう一度プレイ</button>
          </div>
        </div>
      )}
    </div>
  );
}