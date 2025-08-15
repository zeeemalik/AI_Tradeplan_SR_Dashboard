
// Auto-refresh main page every 5 seconds; trade plan table refreshes every 1 hour.
const FNG_URL = 'https://api.alternative.me/fng/?limit=1&format=json';
const CG_GLOBAL = 'https://api.coingecko.com/api/v3/global';
const BIN_KLINES = (sym, intv, limit=200) => `https://api.binance.com/api/v3/klines?symbol=${sym}&interval=${intv}&limit=${limit}`;
const BIN_TICKER = (sym) => `https://api.binance.com/api/v3/ticker/24hr?symbol=${sym}`;

let symbols = JSON.parse(localStorage.getItem('symbols') || '["BTCUSDT","ETHUSDT","SOLUSDT"]');
const TIMEFRAMES = ['1m','5m','15m','30m','1h'];
let defaultTF = localStorage.getItem('defaultTF') || '5m';
const MAIN_REFRESH_SEC = 5;
const PLAN_REFRESH_SEC = 3600; // 1 hour

// Helpers
const $ = s => document.querySelector(s);
const el = (tag, cls='') => { const d = document.createElement(tag); if(cls) d.className = cls; return d; };
const fmtUSD = n => '$' + (Number(n)||0).toLocaleString(undefined,{maximumFractionDigits:0});
const pct = n => (Number(n)||0).toFixed(2) + '%';

// Technical helpers
function calcEMA(data, period){
  const k = 2/(period+1);
  let ema = [], prev = data[0].close;
  for(let i=0;i<data.length;i++){
    const price = data[i].close;
    prev = i===0?price:price*k + prev*(1-k);
    ema.push(prev);
  }
  return ema;
}
function calcRSI(data, period=14){
  let rsis = new Array(data.length).fill(null);
  let gains=0, losses=0;
  for(let i=1;i<=period;i++){
    const ch = data[i].close - data[i-1].close;
    if(ch>=0) gains+=ch; else losses-=ch;
  }
  let avgG=gains/period, avgL=losses/period;
  rsis[period]= 100 - (100/(1 + (avgG/(avgL||1e-9))));
  for(let i=period+1;i<data.length;i++){
    const ch = data[i].close - data[i-1].close;
    const g = Math.max(ch,0), l = Math.max(-ch,0);
    avgG = (avgG*(period-1)+g)/period;
    avgL = (avgL*(period-1)+l)/period;
    const rs = avgL===0 ? 100 : avgG/avgL;
    rsis[i] = 100 - (100/(1+rs));
  }
  return rsis;
}
function calcMACD(data, fast=12, slow=26, signal=9){
  const emaF = calcEMA(data, fast);
  const emaS = calcEMA(data, slow);
  const macd = emaF.map((v,i)=> v - emaS[i]);
  const signalLine = calcEMA(macd.map(v=>({close:v})), signal);
  const hist = macd.map((v,i)=> v - (signalLine[i]||0));
  return {macd, signal: signalLine, hist};
}

// Simple SR from 24h high/low + local extremes
function calcSRFromTicker(ticker){
  // ticker has highPrice, lowPrice; compute S/R and minor levels
  const high = parseFloat(ticker.highPrice || 0);
  const low = parseFloat(ticker.lowPrice || 0);
  const range = high - low || 0;
  const s1 = (low + range*0.2).toFixed(6);
  const s2 = (low + range*0.5).toFixed(6);
  const r1 = (high - range*0.2).toFixed(6);
  const r2 = (high - range*0.5).toFixed(6);
  return {low: low.toFixed(6), high: high.toFixed(6), s1, s2, r1, r2};
}

// AI heuristic signal (same as earlier)
function aiSignal(data){
  const last = data[data.length-1];
  const ema12 = calcEMA(data, 12).slice(-1)[0];
  const ema26 = calcEMA(data, 26).slice(-1)[0];
  const rsi = calcRSI(data,14).slice(-1)[0];
  const macd = calcMACD(data).hist.slice(-1)[0];
  if(rsi<=30) return {label:'Oversold - Watch/DCA', cls:'buy', conf:'Medium'};
  if(ema12>ema26 && macd>0 && rsi>40 && rsi<70) return {label:'Buy (trend+mom)', cls:'buy', conf:'High'};
  if(ema12<ema26 && macd<0 && rsi>60) return {label:'Sell (weak)', cls:'sell', conf:'High'};
  if(rsi>=75) return {label:'Overbought - Take Profit', cls:'sell', conf:'High'};
  return {label:'Neutral', cls:'neutral', conf:'Low'};
}

// DOM builders
function buildCard(sym){
  const card = el('div','card');
  const head = el('div','cardHead');
  head.innerHTML = `<div class="sym">${sym}</div>
    <div class="right">
      <span id="badg-${sym}" class="badge neutral">Loading</span>
      <button class="remove" data-rm="${sym}">Remove</button>
    </div>`;
  card.appendChild(head);

  const body = el('div','cardBody');
  const chips = el('div','chips');
  TIMEFRAMES.forEach(tf=>{
    const c = el('button','chip'); c.textContent = tf; c.dataset.tf = tf;
    if(tf===defaultTF) c.classList.add('active');
    c.addEventListener('click', ()=> { card.querySelectorAll('.chip').forEach(x=>x.classList.remove('active')); c.classList.add('active'); loadAndRender(sym, tf, card); });
    chips.appendChild(c);
  });
  body.appendChild(chips);
  const chartBox = el('div','chartBox'); chartBox.id = `chart-${sym}`;
  body.appendChild(chartBox);
  const ind = el('div','indics'); ind.id = `ind-${sym}`; ind.textContent = 'RSI: -- | MACD Hist: -- | EMA12/26: --/--';
  body.appendChild(ind);
  const srBox = el('div','indics'); srBox.id = `sr-${sym}`; srBox.textContent = 'Support/Resistance: --';
  body.appendChild(srBox);

  card.appendChild(body);
  return card;
}

async def fetchKlines_python(): pass
