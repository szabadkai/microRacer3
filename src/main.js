import './style.css';

const canvas = document.querySelector('#gameCanvas');
const ctx = canvas.getContext('2d');

const ui = {
  menu: document.querySelector('#menu'), hud: document.querySelector('#hud'), pause: document.querySelector('#pause'), result: document.querySelector('#result'),
  start: document.querySelector('#startButton'), pauseButton: document.querySelector('#pauseButton'), resume: document.querySelector('#resumeButton'), restartPause: document.querySelector('#restartPauseButton'),
  again: document.querySelector('#raceAgainButton'), menuButton: document.querySelector('#menuButton'), position: document.querySelector('#position'), lap: document.querySelector('#lap'),
  raceTime: document.querySelector('#raceTime'), bestLap: document.querySelector('#bestLap'), speed: document.querySelector('#speed'), ersFill: document.querySelector('#ersFill'),
  ersPercent: document.querySelector('#ersPercent'), ersState: document.querySelector('#ersState'), message: document.querySelector('#raceMessage'), finalPosition: document.querySelector('#finalPosition'),
  finalTime: document.querySelector('#finalTime'), finalBest: document.querySelector('#finalBest'), resultTitle: document.querySelector('#resultTitle'), touch: document.querySelector('#touchControls'), audioButton: document.querySelector('#audioButton')
};

const TAU = Math.PI * 2;
const TOTAL_LAPS = 3;
const TRACK_WIDTH = 228;
const SAMPLE_COUNT = 840;
const keys = new Set();
const touch = { left: false, right: false, gas: false, brake: false, boost: false };
let dpr = 1;
let state = 'menu';
let selectedColor = '#dbff37';
let selectedTrackIndex = 0;
let cars = [];
let player = null;
let countdown = 0;
let countdownMark = 4;
let elapsed = 0;
let lastTime = performance.now();
let camera = { x: 0, y: 0, zoom: 1 };
let shake = 0;
let particles = [];
let skidMarks = [];

class RaceAudio {
  constructor(){this.ctx=null;this.muted=false;this.step=0;this.nextStepTime=0;}
  async init(){
    if(this.ctx){if(this.ctx.state==='suspended')await this.ctx.resume();return;}
    const AudioContextClass=window.AudioContext||window.webkitAudioContext;if(!AudioContextClass)return;
    this.ctx=new AudioContextClass();
    this.master=this.ctx.createGain();this.master.gain.value=.62;this.master.connect(this.ctx.destination);
    this.music=this.ctx.createGain();this.music.gain.value=.24;this.music.connect(this.master);
    this.sfx=this.ctx.createGain();this.sfx.gain.value=.7;this.sfx.connect(this.master);

    this.engineFilter=this.ctx.createBiquadFilter();this.engineFilter.type='lowpass';this.engineFilter.frequency.value=700;
    this.engineGain=this.ctx.createGain();this.engineGain.gain.value=.0001;this.engineFilter.connect(this.engineGain);this.engineGain.connect(this.sfx);
    this.engineA=this.ctx.createOscillator();this.engineA.type='sawtooth';this.engineA.frequency.value=55;this.engineA.connect(this.engineFilter);this.engineA.start();
    this.engineB=this.ctx.createOscillator();this.engineB.type='square';this.engineB.detune.value=7;this.engineB.frequency.value=110;
    const engineBLevel=this.ctx.createGain();engineBLevel.gain.value=.28;this.engineB.connect(engineBLevel);engineBLevel.connect(this.engineFilter);this.engineB.start();

    this.noiseBuffer=this.ctx.createBuffer(1,this.ctx.sampleRate*2,this.ctx.sampleRate);const data=this.noiseBuffer.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    this.roadSource=this.ctx.createBufferSource();this.roadSource.buffer=this.noiseBuffer;this.roadSource.loop=true;
    this.roadFilter=this.ctx.createBiquadFilter();this.roadFilter.type='bandpass';this.roadFilter.frequency.value=950;this.roadFilter.Q.value=.7;
    this.roadGain=this.ctx.createGain();this.roadGain.gain.value=.0001;this.roadSource.connect(this.roadFilter);this.roadFilter.connect(this.roadGain);this.roadGain.connect(this.sfx);this.roadSource.start();
    this.nextStepTime=this.ctx.currentTime+.05;await this.ctx.resume();
  }
  toggle(){this.init();this.muted=!this.muted;if(this.master)this.master.gain.setTargetAtTime(this.muted?0:.62,this.ctx.currentTime,.025);ui.audioButton.classList.toggle('muted',this.muted);ui.audioButton.textContent=this.muted?'×':'♪';ui.audioButton.setAttribute('aria-label',this.muted?'Unmute sound':'Mute sound');}
  tone(frequency,duration,type='sine',volume=.1,when=this.ctx?.currentTime,destination=this.sfx){if(!this.ctx||!destination)return;const osc=this.ctx.createOscillator(),gain=this.ctx.createGain();osc.type=type;osc.frequency.setValueAtTime(frequency,when);gain.gain.setValueAtTime(.0001,when);gain.gain.exponentialRampToValueAtTime(volume,when+.008);gain.gain.exponentialRampToValueAtTime(.0001,when+duration);osc.connect(gain);gain.connect(destination);osc.start(when);osc.stop(when+duration+.02);}
  filteredTone(frequency,duration,volume,when){if(!this.ctx)return;const osc=this.ctx.createOscillator(),filter=this.ctx.createBiquadFilter(),gain=this.ctx.createGain();osc.type='sawtooth';osc.frequency.value=frequency;filter.type='lowpass';filter.frequency.value=380;gain.gain.setValueAtTime(.0001,when);gain.gain.exponentialRampToValueAtTime(volume,when+.012);gain.gain.exponentialRampToValueAtTime(.0001,when+duration);osc.connect(filter);filter.connect(gain);gain.connect(this.music);osc.start(when);osc.stop(when+duration+.02);}
  noise(duration,volume,frequency,when=this.ctx?.currentTime){if(!this.ctx)return;const source=this.ctx.createBufferSource(),filter=this.ctx.createBiquadFilter(),gain=this.ctx.createGain();source.buffer=this.noiseBuffer;filter.type='bandpass';filter.frequency.value=frequency;filter.Q.value=.8;gain.gain.setValueAtTime(volume,when);gain.gain.exponentialRampToValueAtTime(.0001,when+duration);source.connect(filter);filter.connect(gain);gain.connect(this.sfx);source.start(when);source.stop(when+duration+.02);}
  kick(when){if(!this.ctx)return;const osc=this.ctx.createOscillator(),gain=this.ctx.createGain();osc.frequency.setValueAtTime(125,when);osc.frequency.exponentialRampToValueAtTime(42,when+.13);gain.gain.setValueAtTime(.13,when);gain.gain.exponentialRampToValueAtTime(.0001,when+.16);osc.connect(gain);gain.connect(this.music);osc.start(when);osc.stop(when+.18);}
  scheduleMusic(){if(!this.ctx)return;const now=this.ctx.currentTime;if(this.nextStepTime<now-.4)this.nextStepTime=now+.03;const stepLength=60/132/4,bass=[65.41,65.41,98,65.41,77.78,77.78,116.54,77.78];while(this.nextStepTime<now+.12){const s=this.step%16,t=this.nextStepTime;if(s===0||s===8)this.kick(t);if(s===4||s===12)this.noise(.11,.055,1250,t);if(s%2===0)this.noise(.035,.018,6500,t);if(s%2===0)this.filteredTone(bass[(s/2)%8],stepLength*1.65,.055,t);if(s%4===2)this.tone([261.63,311.13,392,349.23][((s-2)/4)%4],stepLength*.8,'triangle',.018,t,this.music);this.step++;this.nextStepTime+=stepLength;}}
  update(car,active){if(!this.ctx)return;const now=this.ctx.currentTime,speed=Math.max(0,car?.speed||0),load=active ? .8 : .16;this.engineA.frequency.setTargetAtTime(48+speed*.46,now,.045);this.engineB.frequency.setTargetAtTime(96+speed*.92,now,.045);this.engineFilter.frequency.setTargetAtTime(480+speed*3.1,now,.06);this.engineGain.gain.setTargetAtTime((.018+speed/520*.038)*load,now,.07);const rough=car?.offTrack ? .05 : (speed>260&&Math.abs(car?.steer||0)>.7 ? .018 : .001);this.roadGain.gain.setTargetAtTime(rough,now,.06);this.roadFilter.frequency.setTargetAtTime(car?.offTrack?620:1450,now,.08);this.scheduleMusic();}
  pause(paused){if(!this.ctx)return;this.engineGain.gain.setTargetAtTime(paused ? .001 : .018,this.ctx.currentTime,.05);if(!paused)this.nextStepTime=this.ctx.currentTime+.04;}
  countdown(go=false){if(!this.ctx)return;if(go){this.tone(660,.18,'square',.11);this.tone(990,.28,'square',.075,this.ctx.currentTime+.08);}else this.tone(330,.1,'square',.075);}
  boost(){if(!this.ctx)return;const osc=this.ctx.createOscillator(),gain=this.ctx.createGain();osc.type='sawtooth';osc.frequency.setValueAtTime(120,this.ctx.currentTime);osc.frequency.exponentialRampToValueAtTime(720,this.ctx.currentTime+.28);gain.gain.setValueAtTime(.0001,this.ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.08,this.ctx.currentTime+.03);gain.gain.exponentialRampToValueAtTime(.0001,this.ctx.currentTime+.3);osc.connect(gain);gain.connect(this.sfx);osc.start();osc.stop(this.ctx.currentTime+.32);}
  hit(){if(!this.ctx)return;this.noise(.13,.14,180);this.tone(62,.16,'square',.09);}
  curbs(){if(!this.ctx)return;this.noise(.22,.07,480);}
  finish(){if(!this.ctx)return;[523.25,659.25,783.99,1046.5].forEach((note,i)=>this.tone(note,.38,'square',.065,this.ctx.currentTime+i*.11));}
}
const audio=new RaceAudio();

const TRACKS = [
  {
    id: 'garden', name: 'Garden Ring', chip: 'Grand Prix 01', description: 'Fast sweepers, one brutal hairpin, and absolutely no room for excuses.',
    grass: '#315b35', grassStripe: '#89ad6c', road: '#454b48', curbA: '#ecf1df', curbB: '#e74b48', scenery: 'garden',
    points: [
      {x:-720,y:50},{x:-690,y:-390},{x:-330,y:-585},{x:100,y:-545},{x:520,y:-650},{x:790,y:-385},
      {x:635,y:-40},{x:790,y:330},{x:465,y:585},{x:80,y:460},{x:-225,y:630},{x:-585,y:490}
    ]
  },
  {
    id: 'harbour', name: 'Harbour Loop', chip: 'Night Race 02', description: 'Dockside straights, floodlit chicanes, and a tight final corner by the water.',
    grass: '#173f48', grassStripe: '#2c6971', road: '#343d43', curbA: '#f7f2df', curbB: '#29b9d0', scenery: 'harbour',
    points: [
      {x:-760,y:210},{x:-790,y:-210},{x:-540,y:-540},{x:-90,y:-610},{x:370,y:-570},{x:720,y:-420},
      {x:790,y:-90},{x:520,y:80},{x:760,y:360},{x:530,y:610},{x:120,y:500},{x:-210,y:610},
      {x:-520,y:430},{x:-380,y:160}
    ]
  },
  {
    id: 'alpine', name: 'Alpine Rush', chip: 'Sprint Cup 03', description: 'Elevation illusions, switchback rhythm, and a flat-out blast through the pines.',
    grass: '#334b39', grassStripe: '#637c57', road: '#4b4a48', curbA: '#f5efe2', curbB: '#ffb238', scenery: 'alpine',
    points: [
      {x:-760,y:50},{x:-680,y:-390},{x:-360,y:-550},{x:-70,y:-350},{x:260,y:-610},{x:650,y:-500},
      {x:790,y:-160},{x:560,y:80},{x:790,y:390},{x:420,y:610},{x:80,y:410},{x:-220,y:630},
      {x:-600,y:500},{x:-430,y:230}
    ]
  }
];
let activeTrack = TRACKS[0];

function buildTrack(controlPoints) {
  // Repeated corner cutting creates a C1-continuous closed curve without the
  // loops and cusps that uniform Catmull-Rom produces on uneven control points.
  let smooth = controlPoints.map(point=>({...point}));
  for(let pass=0;pass<4;pass++){
    const refined=[];
    for(let i=0;i<smooth.length;i++){
      const a=smooth[i],b=smooth[(i+1)%smooth.length];
      refined.push({x:a.x*.75+b.x*.25,y:a.y*.75+b.y*.25});
      refined.push({x:a.x*.25+b.x*.75,y:a.y*.25+b.y*.75});
    }
    smooth=refined;
  }

  // Resample by arc length so grip, AI lookahead, curbs, and rendering all see
  // equal physical distances instead of dense points in some corners.
  const cumulative=[0];
  for(let i=0;i<smooth.length;i++){
    const a=smooth[i],b=smooth[(i+1)%smooth.length];
    cumulative.push(cumulative[i]+Math.hypot(b.x-a.x,b.y-a.y));
  }
  const totalLength=cumulative[cumulative.length-1],spacing=totalLength/SAMPLE_COUNT,result=[];
  let segment=0;
  for(let sample=0;sample<SAMPLE_COUNT;sample++){
    const target=sample*spacing;
    while(segment<cumulative.length-2&&cumulative[segment+1]<target)segment++;
    const a=smooth[segment%smooth.length],b=smooth[(segment+1)%smooth.length];
    const span=cumulative[segment+1]-cumulative[segment]||1,t=(target-cumulative[segment])/span;
    result.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  }

  result.forEach((p, i) => {
    const next = result[(i+3)%result.length], prev = result[(i-3+result.length)%result.length];
    p.angle = Math.atan2(next.y-prev.y, next.x-prev.x);
    p.nx = -Math.sin(p.angle); p.ny = Math.cos(p.angle);
    p.spacing=spacing;
  });
  result.forEach((p, i) => {
    const before = result[(i-18+result.length)%result.length];
    const after = result[(i+18)%result.length];
    p.curvature = Math.abs(wrapAngle(after.angle-before.angle));
    p.turn = Math.sign(wrapAngle(after.angle-before.angle));
    p.racingOffset=-p.turn*Math.min(27,p.curvature*22);
    p.aiSpeed=Math.max(155,Math.min(520,520-p.curvature*315));
  });

  // Smooth the racing line laterally and propagate braking zones backwards.
  const rawOffsets=result.map(p=>p.racingOffset);
  result.forEach((p,i)=>{let sum=0,weight=0;for(let o=-15;o<=15;o++){const w=16-Math.abs(o);sum+=rawOffsets[(i+o+result.length)%result.length]*w;weight+=w;}p.racingOffset=sum/weight;});
  for(let pass=0;pass<4;pass++)for(let i=result.length-1;i>=0;i--){const next=result[(i+1)%result.length];result[i].aiSpeed=Math.min(result[i].aiSpeed,Math.sqrt(next.aiSpeed*next.aiSpeed+2*720*spacing));}
  // Put the grid at the calmest midpoint of a long straight. Starting directly
  // after a hairpin makes lap timing fragile and forces the whole field to
  // negotiate a corner while still sorting itself out.
  let gridIndex=0,bestStraight=Infinity;
  for(let i=0;i<result.length;i+=4){let score=0;for(let o=-32;o<=32;o+=8)score+=result[(i+o+result.length)%result.length].curvature;if(score<bestStraight){bestStraight=score;gridIndex=i;}}
  return [...result.slice(gridIndex),...result.slice(0,gridIndex)];
}

let track = buildTrack(activeTrack.points);
let scenery = [];

function distanceToTrack(x,y){let best=Infinity;for(const p of track){const dx=x-p.x,dy=y-p.y,d=dx*dx+dy*dy;if(d<best)best=d;}return Math.sqrt(best);}
function seededRandom(label){let seed=2166136261;for(const char of label){seed^=char.charCodeAt(0);seed=Math.imul(seed,16777619);}return()=>{seed+=0x6D2B79F5;let t=seed;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}

function rebuildScenery() {
  const random=seededRandom(activeTrack.id),occupied=[];scenery=[];
  const add=(type,x,y,size=22,angle=0,hue=0,force=false)=>{if(!force&&occupied.some(item=>Math.hypot(x-item.x,y-item.y)<size+item.size+12))return false;scenery.push({type,x,y,size,angle,hue});occupied.push({x,y,size});return true;};
  const safeSide=(p,distance)=>{const left={x:p.x+p.nx*distance,y:p.y+p.ny*distance,side:1},right={x:p.x-p.nx*distance,y:p.y-p.ny*distance,side:-1};return distanceToTrack(left.x,left.y)>distanceToTrack(right.x,right.y)?left:right;};
  const atTrack=(type,index,distance,size,hue=0,side=null)=>{const p=track[(index+track.length)%track.length];const chosen=side?{x:p.x+p.nx*distance*side,y:p.y+p.ny*distance*side}:safeSide(p,distance);if(distanceToTrack(chosen.x,chosen.y)<TRACK_WIDTH*.5+18)return false;return add(type,chosen.x,chosen.y,size,p.angle,hue);};

  // Intentional circuit furniture: a few aligned boards, marshal posts at
  // meaningful corners, and spectator structures on the safest side.
  [110,315,535,735].forEach((index,i)=>atTrack('adboard',index,150,34,i));
  const cornerCandidates=track.map((p,i)=>({i,bend:p.curvature})).filter(item=>item.i%20===0).sort((a,b)=>b.bend-a.bend),cornerPosts=[];
  for(const candidate of cornerCandidates){if(cornerPosts.every(index=>Math.min(Math.abs(index-candidate.i),track.length-Math.abs(index-candidate.i))>130)){cornerPosts.push(candidate.i);atTrack('marshal',candidate.i,158,18,cornerPosts.length);if(cornerPosts.length===3)break;}}
  const straightCandidates=track.map((p,i)=>({i,bend:p.curvature})).filter(item=>item.i%35===0&&item.i>70).sort((a,b)=>a.bend-b.bend),stands=[];
  for(const candidate of straightCandidates){if(stands.every(index=>Math.min(Math.abs(index-candidate.i),track.length-Math.abs(index-candidate.i))>230)){stands.push(candidate.i);atTrack('grandstand',candidate.i,225,58,stands.length);if(stands.length===2)break;}}

  // A coherent pit/paddock cluster lives beside the start straight instead of
  // scattering tent-shaped triangles around the whole world.
  const startSide=safeSide(track[0],205).side;
  atTrack('pit',track.length-22,205,65,0,startSide);
  [track.length-82,track.length-116,track.length-150].forEach((index,i)=>atTrack('canopy',index,245,30,i,startSide));

  if(activeTrack.scenery==='harbour')for(let i=0;i<7;i++)atTrack(i%3===0?'building':'crate',170+i*48,245+(i%2)*38,24+i%3*5,i);
  if(activeTrack.scenery==='alpine')for(let i=0;i<4;i++)atTrack('snowbank',245+i*145,170,28,i);

  // Natural/background props use rejection sampling, keeping a generous road
  // clearance and never overlapping existing structures or each other.
  const xs=activeTrack.points.map(p=>p.x),ys=activeTrack.points.map(p=>p.y),minX=Math.min(...xs)-430,maxX=Math.max(...xs)+430,minY=Math.min(...ys)-390,maxY=Math.max(...ys)+390;
  const target=activeTrack.scenery==='harbour'?75:115;
  for(let attempt=0,placed=0;attempt<1300&&placed<target;attempt++){
    const x=minX+random()*(maxX-minX),y=minY+random()*(maxY-minY),clearance=distanceToTrack(x,y);
    if(clearance<TRACK_WIDTH*.5+95)continue;
    let type,size;
    if(activeTrack.scenery==='harbour'){type=random()<.58?'crate':random()<.78?'lamp':'building';size=type==='building'?30+random()*16:type==='lamp'?13:14+random()*10;}
    else if(activeTrack.scenery==='alpine'){type=random()<.78?'pine':'rock';size=type==='pine'?17+random()*15:13+random()*12;}
    else{type='tree';size=16+random()*18;}
    if(add(type,x,y,size,random()*TAU,Math.floor(random()*4)))placed++;
  }
}
rebuildScenery();

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  canvas.style.width = `${innerWidth}px`; canvas.style.height = `${innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize); resize();

function nearestTrack(x, y, hint = 0, radius = 80) {
  let best = hint, bestDist = Infinity;
  for (let o = -radius; o <= radius; o++) {
    const i = (hint + o + track.length) % track.length;
    const dx = x-track[i].x, dy = y-track[i].y, dist = dx*dx+dy*dy;
    if (dist < bestDist) { bestDist = dist; best = i; }
  }
  if (bestDist > 260*260) {
    for (let i=0;i<track.length;i++) {
      const dx=x-track[i].x,dy=y-track[i].y,dist=dx*dx+dy*dy;
      if(dist<bestDist){bestDist=dist;best=i;}
    }
  }
  return { index: best, distance: Math.sqrt(bestDist), point: track[best] };
}

const DRIVER_PROFILES = [
  {name:'Vega',pace:1.01,aggression:.88,braking:1.04,consistency:.98,overtake:.92,ers:.9},
  {name:'Mako',pace:.985,aggression:.96,braking:.98,consistency:.94,overtake:1,ers:.96},
  {name:'Nova',pace:.972,aggression:.68,braking:1.07,consistency:1,overtake:.7,ers:.72},
  {name:'Rook',pace:.96,aggression:.82,braking:.94,consistency:.9,overtake:.84,ers:.84},
  {name:'Pip',pace:.945,aggression:.58,braking:1.02,consistency:.86,overtake:.6,ers:.64}
];

class Car {
  constructor(grid, color, isPlayer = false) {
    const gridGap = 11;
    const start = track[(track.length - grid*gridGap) % track.length];
    const lane = grid%2 ? -34 : 34;
    this.x = start.x + start.nx*lane; this.y = start.y + start.ny*lane;
    this.heading = start.angle; this.speed = 0; this.steer = 0; this.color = color; this.isPlayer = isPlayer;
    this.progress = (track.length-grid*gridGap)%track.length; this.prevProgress = this.progress; this.lap = 0; this.finished = false; this.finishTime = 0; this.hasStarted = grid===0; this.passedHalf=false;
    this.ers = 100; this.lapStarted = 0; this.bestLap = Infinity; this.lapTimes = []; this.grid = grid;
    this.driver=isPlayer?null:DRIVER_PROFILES[grid-1];this.aiOffset=(grid%2?-1:1)*(12+grid*2);this.aiTargetOffset=this.aiOffset;this.aiThrottle=0;this.aiBrake=0;this.aiIntent='start';this.aiIntentTimer=1.2+grid*.08;this.aiPhase=grid*1.713;
    this.wheelPhase = 0; this.drafting = false; this.offTrack = false; this.wasOffTrack=false; this.wasBoosting=false; this.stuckTimer=0; this.collisionSoundCooldown=0;this.number=[7,11,24,33,4,88][grid];
  }

  signedProgressTo(other){let delta=other.progress-this.progress+(other.lap-this.lap)*track.length;if(delta>track.length*.5)delta-=track.length;if(delta<-track.length*.5)delta+=track.length;return delta;}
  trackOffsetAt(point){return(this.x-point.x)*point.nx+(this.y-point.y)*point.ny;}

  calculateAIControls(dt,near){
    const profile=this.driver,currentOffset=this.trackOffsetAt(near.point),traffic=[];
    for(const other of cars){if(other===this)continue;const delta=this.signedProgressTo(other);if(Math.abs(delta)>58)continue;const otherPoint=track[other.progress],offset=(other.x-otherPoint.x)*otherPoint.nx+(other.y-otherPoint.y)*otherPoint.ny;traffic.push({car:other,delta,offset});}
    const aheadCars=traffic.filter(item=>item.delta>0).sort((a,b)=>a.delta-b.delta),carAhead=aheadCars[0]||null;
    const alongside=traffic.find(item=>Math.abs(item.delta)<9&&Math.abs(item.offset-currentOffset)<40);

    const passingZone=near.point.curvature<.14&&track[(this.progress+34)%track.length].curvature<.2;
    this.aiIntentTimer-=dt;
    if(!passingZone&&(this.aiIntent==='attack'||this.aiIntent==='defend'))this.aiIntentTimer=0;
    const baseLane=Math.sin(elapsed*.24+this.aiPhase)*(1-profile.consistency)*18;
    if(this.aiIntentTimer<=0){
      this.aiIntent='race';this.aiTargetOffset=baseLane;
      if(alongside&&passingZone){this.aiIntent='side-by-side';this.aiTargetOffset=Math.max(-50,Math.min(50,currentOffset+(currentOffset>=alongside.offset?26:-26)-near.point.racingOffset));this.aiIntentTimer=.56;}
      else if(alongside){this.aiIntent='hold';const safeAbsolute=currentOffset>=alongside.offset?42:-42;this.aiTargetOffset=Math.max(-52,Math.min(52,safeAbsolute-near.point.racingOffset));this.aiIntentTimer=.28;}
      else if(passingZone&&carAhead&&carAhead.delta<34&&this.speed>carAhead.car.speed-35){
        const laneOptions=[-46,46].map(offset=>{let score=0;for(const item of traffic){if(item.delta>-12&&item.delta<46){const clearance=Math.abs(item.offset-(track[(this.progress+Math.max(0,item.delta|0))%track.length].racingOffset+offset));if(clearance<42)score-=5.5-clearance/8;}}score+=offset===Math.sign(-carAhead.offset||1)*46 ? .6 : 0;score-=Math.abs(offset-currentOffset)*.006;return{offset,score};}).sort((a,b)=>b.score-a.score);
        if(laneOptions[0].score>-2.2&&profile.overtake>.62){this.aiIntent='attack';this.aiTargetOffset=laneOptions[0].offset;this.aiIntentTimer=.75+(.2/profile.aggression);}
        else{this.aiIntent='follow';this.aiTargetOffset=Math.max(-32,Math.min(32,carAhead.offset-near.point.racingOffset));this.aiIntentTimer=.38;}
      }else{
        const behind=traffic.find(item=>item.delta<0&&item.delta>-30);
        if(passingZone&&behind&&profile.aggression>.78){this.aiIntent='defend';this.aiTargetOffset=near.point.turn?near.point.turn*25:Math.sign(behind.offset||1)*22;this.aiIntentTimer=.7;}
        else this.aiIntentTimer=.45+profile.consistency*.45;
      }
    }
    if(this.offTrack){this.aiIntent='recover';this.aiTargetOffset=0;}
    const laneResponse=1.5+profile.aggression*.8;this.aiOffset+=(this.aiTargetOffset-this.aiOffset)*Math.min(1,dt*laneResponse);

    const curveFactor=track[(this.progress+18)%track.length].curvature;
    const look=this.offTrack?8:Math.max(12,Math.floor(11+this.speed*(curveFactor>.3 ? .027 : .041)));
    const target=track[(this.progress+look)%track.length],racingOffset=this.offTrack?0:Math.max(-55,Math.min(55,target.racingOffset+this.aiOffset));
    const tx=target.x+target.nx*racingOffset,ty=target.y+target.ny*racingOffset,diff=wrapAngle(Math.atan2(ty-this.y,tx-this.x)-this.heading);
    const currentLine=this.offTrack?0:near.point.racingOffset+this.aiOffset,lateralError=currentOffset-currentLine,feedForward=target.turn*Math.min(.34,target.curvature*.3);
    let trafficAvoidance=0;
    for(const item of traffic){if(item.delta<-6||item.delta>25)continue;const gap=Math.hypot(item.car.x-this.x,item.car.y-this.y);if(gap<90){const side=Math.sign(item.offset-currentOffset)||1;trafficAvoidance-=side*(1-gap/90)*(passingZone ? .82 : .42);}}
    const steering=Math.max(-1,Math.min(1,diff*(this.offTrack?3.4:2.8)-lateralError*(this.offTrack ? .011 : .007)+feedForward+trafficAvoidance));

    let targetSpeed=track[(this.progress+4)%track.length].aiSpeed*profile.pace;
    targetSpeed*=1+(1-profile.consistency)*.035*Math.sin(elapsed*.7+this.aiPhase);
    if(this.offTrack||Math.abs(diff)>1.12)targetSpeed=near.distance>TRACK_WIDTH*.62?72:120;
    if(carAhead){const gap=carAhead.delta*near.point.spacing,safeGap=34+this.speed*.115,laneGap=Math.abs(carAhead.offset-currentOffset);if(laneGap<39&&gap<165){const trafficSpeed=carAhead.car.speed+(gap-safeGap)*1.25;targetSpeed=Math.min(targetSpeed,Math.max(90,trafficSpeed));}}
    const speedError=targetSpeed-this.speed,rawThrottle=Math.max(0,Math.min(1,.22+speedError/58)),rawBrake=Math.max(0,Math.min(1,-speedError/72*profile.braking));
    const response=5.5+profile.consistency*2;this.aiThrottle+=(rawThrottle-this.aiThrottle)*Math.min(1,dt*response);this.aiBrake+=(rawBrake-this.aiBrake)*Math.min(1,dt*(response+2));
    if(this.aiBrake>.08)this.aiThrottle*=Math.max(0,1-this.aiBrake*2.4);
    const boosting=target.curvature<.13&&this.ers>32+(1-profile.ers)*35&&this.speed>350&&this.aiBrake<.05&&(this.aiIntent==='attack'||(!carAhead&&profile.ers>.78));
    return{throttle:this.aiThrottle,brake:this.aiBrake,steering,boosting};
  }

  update(dt) {
    if (this.finished) { this.speed *= Math.pow(.985, dt*60); this.move(dt); return; }
    const near = nearestTrack(this.x, this.y, this.progress, 60);
    this.prevProgress = this.progress; this.progress = near.index; this.offTrack = near.distance > TRACK_WIDTH*.46;
    this.collisionSoundCooldown=Math.max(0,this.collisionSoundCooldown-dt);
    if(this.isPlayer&&this.offTrack&&!this.wasOffTrack)audio.curbs();
    this.wasOffTrack=this.offTrack;
    if(this.hasStarted&&this.progress>track.length*.43&&this.progress<track.length*.57)this.passedHalf=true;
    let throttle = 0, brake = 0, steerInput = 0, boosting = false;
    if (this.isPlayer) {
      throttle = keys.has('ArrowUp') || keys.has('KeyW') || touch.gas ? 1 : 0;
      brake = keys.has('ArrowDown') || keys.has('KeyS') || touch.brake ? 1 : 0;
      steerInput = (keys.has('ArrowRight') || keys.has('KeyD') || touch.right ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') || touch.left ? 1 : 0);
      boosting = (keys.has('Space') || touch.boost) && this.ers > 1 && throttle;
    } else {const controls=this.calculateAIControls(dt,near);throttle=controls.throttle;brake=controls.brake;steerInput=controls.steering;boosting=controls.boosting;}

    const speedRatio = Math.min(Math.abs(this.speed)/480, 1);
    this.steer += (steerInput-this.steer) * Math.min(1, dt*10);
    const steeringRate = (1.92 - speedRatio*.48) * (.22 + speedRatio*.78);
    this.heading += this.steer * steeringRate * dt * (this.speed >= -5 ? 1 : -1);

    let maxSpeed = this.offTrack ? 225 : 515;
    let acceleration = this.offTrack ? 250 : 460;
    if (boosting && !this.offTrack) { acceleration += 380; maxSpeed = 580; this.ers = Math.max(0, this.ers-dt*27); }
    else this.ers = Math.min(100, this.ers+dt*(brake ? 14 : 4.2));
    if (throttle) this.speed += acceleration*dt*(1-Math.max(0,this.speed)/maxSpeed*.55);
    if (brake) this.speed -= (this.speed > 0 ? 760 : 300)*brake*dt;
    if(!this.isPlayer&&this.speed<0)this.speed=0;
    this.speed *= Math.pow(this.offTrack ? .973 : .996, dt*60);
    this.speed = Math.max(-105, Math.min(maxSpeed, this.speed));
    if(!this.isPlayer){if(this.offTrack&&near.distance>TRACK_WIDTH*.6){this.x+=(near.point.x-this.x)*dt*.42;this.y+=(near.point.y-this.y)*dt*.42;}this.stuckTimer=this.speed<38&&throttle>.5?this.stuckTimer+dt:Math.max(0,this.stuckTimer-dt*2);if(this.stuckTimer>1.5){this.x+=(near.point.x-this.x)*.7;this.y+=(near.point.y-this.y)*.7;this.heading=near.point.angle;this.speed=105;this.stuckTimer=0;}}
    if(this.isPlayer&&boosting&&!this.wasBoosting)audio.boost();
    this.wasBoosting=boosting;
    if (this.offTrack && Math.abs(this.speed)>170 && Math.random()<dt*28) spawnParticle(this.x,this.y,'grass');
    if (boosting && Math.random()<dt*40) spawnParticle(this.x-Math.cos(this.heading)*23,this.y-Math.sin(this.heading)*23,'boost');
    if (brake && this.speed>260 && Math.abs(this.steer)>.55 && Math.random()<dt*18) skidMarks.push({x:this.x,y:this.y,life:1});
    this.move(dt);
    this.handleCars();

    if (this.prevProgress > track.length*.82 && this.progress < track.length*.18 && this.speed > 0) {
      if(!this.hasStarted){this.hasStarted=true;this.lapStarted=elapsed;}
      else if(this.passedHalf) {
        this.passedHalf=false;
        this.lap++;
        const lapTime=elapsed-this.lapStarted;this.lapTimes.push(lapTime);this.bestLap=Math.min(this.bestLap,lapTime);this.lapStarted=elapsed;
        if (this.lap >= TOTAL_LAPS) finishCar(this);
      }
    }
  }

  move(dt) { this.x += Math.cos(this.heading)*this.speed*dt; this.y += Math.sin(this.heading)*this.speed*dt; this.wheelPhase += this.speed*dt; }

  handleCars() {
    this.drafting = false;
    for (const other of cars) {
      if (other===this) continue;
      const dx=other.x-this.x,dy=other.y-this.y,d=Math.hypot(dx,dy);
      if (d<31 && d>0) { const push=(31-d)*.28,newContact=this.collisionSoundCooldown<=0;this.x-=dx/d*push;this.y-=dy/d*push;this.speed*=.985;if(newContact)this.collisionSoundCooldown=.22;if(this.isPlayer){shake=Math.max(shake,4);if(newContact)audio.hit();} }
      if (d<115 && d>35 && Math.abs(wrapAngle(Math.atan2(dy,dx)-this.heading))<.24 && other.speed>this.speed*.75) this.drafting=true;
    }
    if(this.drafting) this.speed+=.45;
    if(!this.isPlayer){const point=track[this.progress],offset=this.trackOffsetAt(point),limit=TRACK_WIDTH*.42;if(Math.abs(offset)>limit){const correction=(Math.abs(offset)-limit)*.92*Math.sign(offset);this.x-=point.nx*correction;this.y-=point.ny*correction;this.speed*=.992;}}
  }

  draw() {
    ctx.save();ctx.translate(this.x,this.y);ctx.rotate(this.heading);const s=this.isPlayer?1.1:1;ctx.scale(s,s);
    ctx.fillStyle='rgba(0,0,0,.3)';ctx.beginPath();ctx.ellipse(3,5,31,15,0,0,TAU);ctx.fill();
    const dark=shadeColor(this.color,-42),light=shadeColor(this.color,34);
    // Exposed wheels with hubs and suspension arms.
    ctx.strokeStyle='#222b28';ctx.lineWidth=2;for(const [x,y] of [[-12,-13],[-12,13],[14,-12],[14,12]]){ctx.beginPath();ctx.moveTo(x,y*.42);ctx.lineTo(x,y);ctx.stroke();ctx.fillStyle='#080b0a';ctx.fillRect(x-6,y-4,12,8);ctx.fillStyle='#78817a';ctx.fillRect(x-3,y-3,6,6);}
    // Rear wing, floor and diffuser.
    roundRect(-27,-16,8,32,2,dark);ctx.fillStyle='#111714';ctx.fillRect(-23,-11,43,22);ctx.fillStyle=dark;ctx.fillRect(-23,-8,15,16);
    // Sculpted body and sidepods.
    ctx.beginPath();ctx.moveTo(-19,-7);ctx.bezierCurveTo(-10,-10,1,-8,11,-5);ctx.lineTo(30,-3);ctx.lineTo(30,3);ctx.lineTo(11,5);ctx.bezierCurveTo(1,8,-10,10,-19,7);ctx.closePath();ctx.fillStyle=this.color;ctx.fill();
    roundRect(-10,-11,20,22,6,dark);ctx.fillStyle=light;ctx.fillRect(-14,-6,25,3);ctx.fillStyle='rgba(255,255,255,.2)';ctx.fillRect(-19,-5,8,2);
    // Nose, front wing and endplates.
    ctx.beginPath();ctx.moveTo(7,-5);ctx.lineTo(31,-2.5);ctx.lineTo(31,2.5);ctx.lineTo(7,5);ctx.fillStyle=this.color;ctx.fill();
    roundRect(25,-15,6,30,1,dark);ctx.fillStyle=light;ctx.fillRect(27,-12,2,24);
    // Cockpit, driver helmet and halo.
    ctx.fillStyle='#101716';ctx.beginPath();ctx.ellipse(0,0,8,6,0,0,TAU);ctx.fill();ctx.fillStyle='#f5f0df';ctx.beginPath();ctx.arc(1,0,3.5,0,TAU);ctx.fill();ctx.strokeStyle='#171d1a';ctx.lineWidth=1.7;ctx.beginPath();ctx.arc(2,0,6,-2.3,2.3);ctx.moveTo(3,-5);ctx.lineTo(8,0);ctx.lineTo(3,5);ctx.stroke();
    // Livery stripe and race number.
    ctx.fillStyle='rgba(255,255,255,.92)';ctx.fillRect(-20,-1.2,47,2.4);ctx.save();ctx.translate(-13,0);ctx.rotate(Math.PI/2);ctx.fillStyle='#111';ctx.font='700 6px Space Mono';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(this.number,0,0);ctx.restore();
    ctx.restore();
  }
}

function roundRect(x,y,w,h,r,fill){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();}
function shadeColor(hex,amount){const n=parseInt(hex.slice(1),16),r=Math.max(0,Math.min(255,(n>>16)+amount)),g=Math.max(0,Math.min(255,((n>>8)&255)+amount)),b=Math.max(0,Math.min(255,(n&255)+amount));return`rgb(${r},${g},${b})`;}
function wrapAngle(a){while(a>Math.PI)a-=TAU;while(a<-Math.PI)a+=TAU;return a;}
function spawnParticle(x,y,type){particles.push({x,y,type,life:1,vx:(Math.random()-.5)*25,vy:(Math.random()-.5)*25});if(particles.length>220)particles.shift();}

function createRace() {
  audio.init();
  activeTrack=TRACKS[selectedTrackIndex];track=buildTrack(activeTrack.points);rebuildScenery();
  const colors=[selectedColor,'#ff4f7b','#45d9ff','#ffb238','#bf7cff','#f3f3ef'];
  cars=colors.map((color,i)=>new Car(i,color,i===0)); player=cars[0]; elapsed=0; countdown=3.9; countdownMark=4; particles=[];skidMarks=[];
  camera.x=player.x;camera.y=player.y;camera.zoom=1;
  state='countdown'; ui.menu.classList.add('hidden');ui.result.classList.add('hidden');ui.pause.classList.add('hidden');ui.hud.classList.remove('hidden');ui.touch.classList.remove('hidden');
  updateHud();
}

function finishCar(car) {
  car.finished=true;car.finishTime=elapsed;
  if(car.isPlayer){state='finished';audio.finish();setTimeout(showResults,900);}
}

function showResults(){
  const pos=getPosition(player); ui.finalPosition.textContent=pos; ui.finalPosition.nextElementSibling.textContent=ordinal(pos);ui.finalTime.textContent=formatTime(player.finishTime);ui.finalBest.textContent=formatTime(player.bestLap);
  ui.resultTitle.textContent=pos===1?'Pocket champion!':pos<=3?'Podium finish!':'Race complete';ui.result.classList.remove('hidden');ui.touch.classList.add('hidden');
}
function ordinal(n){return n===1?'st':n===2?'nd':n===3?'rd':'th';}
function getPosition(car){const sorted=[...cars].sort((a,b)=>raceScore(b)-raceScore(a));return sorted.indexOf(car)+1;}
function raceScore(car){return car.finished?10000000-car.finishTime:(car.lap*track.length+car.progress+(car.hasStarted?0:-track.length));}

function pathTrack() { ctx.beginPath();track.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath(); }
function drawTrack() {
  ctx.fillStyle=activeTrack.grass;ctx.fillRect(-2000,-1500,4000,3000);
  ctx.save();ctx.globalAlpha=.16;ctx.strokeStyle=activeTrack.grassStripe;ctx.lineWidth=22;for(let x=-2400;x<2000;x+=82){ctx.beginPath();ctx.moveTo(x,-1500);ctx.lineTo(x+900,1500);ctx.stroke();}ctx.restore();
  if(activeTrack.scenery==='harbour'){ctx.fillStyle='#0b2935';ctx.fillRect(-2000,-1500,520,3000);ctx.fillStyle='rgba(130,220,235,.12)';for(let y=-1450;y<1500;y+=34)ctx.fillRect(-1980,y,470,2);}
  for(const item of scenery) drawScenery(item);
  // Deep verge shadow lifts the circuit above the environment.
  ctx.save();ctx.translate(9,13);pathTrack();ctx.strokeStyle='rgba(5,10,7,.42)';ctx.lineWidth=TRACK_WIDTH+48;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke();ctx.restore();
  pathTrack();ctx.strokeStyle='#18201b';ctx.lineWidth=TRACK_WIDTH+38;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke();
  pathTrack();ctx.strokeStyle=activeTrack.curbA;ctx.lineWidth=TRACK_WIDTH+20;ctx.setLineDash([18,18]);ctx.stroke();ctx.setLineDash([]);
  pathTrack();ctx.strokeStyle=activeTrack.curbB;ctx.lineWidth=TRACK_WIDTH+20;ctx.setLineDash([18,18]);ctx.lineDashOffset=18;ctx.stroke();ctx.setLineDash([]);
  pathTrack();ctx.strokeStyle=activeTrack.road;ctx.lineWidth=TRACK_WIDTH;ctx.stroke();
  // Asphalt grain and a dark rubbered-in racing line.
  ctx.save();ctx.globalAlpha=.13;for(let i=0;i<track.length;i+=5){const p=track[i];const seed=(i*47)%31-15;ctx.fillStyle=i%3?'#fff':'#000';ctx.fillRect(p.x+p.nx*seed,p.y+p.ny*seed,2,2);}ctx.restore();
  pathTrack();ctx.strokeStyle='rgba(18,22,20,.12)';ctx.lineWidth=32;ctx.stroke();
  pathTrack();ctx.strokeStyle='rgba(255,255,255,.075)';ctx.lineWidth=2;ctx.setLineDash([12,26]);ctx.stroke();ctx.setLineDash([]);
  drawRunoff();
  drawGrid();
}

function drawRunoff(){
  for(let i=0;i<track.length;i+=10){const p=track[i];if(p.curvature<.42)continue;const side=-p.turn;ctx.save();ctx.translate(p.x+p.nx*side*(TRACK_WIDTH*.62+19),p.y+p.ny*side*(TRACK_WIDTH*.62+19));ctx.rotate(p.angle);ctx.fillStyle=((i/10)|0)%2?activeTrack.curbB:activeTrack.curbA;ctx.globalAlpha=.72;ctx.fillRect(-8,-7,18,14);ctx.restore();}
}

function drawGrid(){
  const p=track[0],a=p.angle,nx=p.nx,ny=p.ny;ctx.save();ctx.translate(p.x,p.y);ctx.rotate(a);
  for(let row=-5;row<6;row++){for(let col=-4;col<5;col++){ctx.fillStyle=(row+col)%2?'#f4f3eb':'#161a18';ctx.fillRect(row*10,col*10,10,10);}}
  ctx.fillStyle='rgba(255,255,255,.34)';for(let i=1;i<=3;i++){ctx.fillRect(-i*34-10,-55,22,3);ctx.fillRect(-i*34-25,20,22,3);}ctx.restore();
}

function drawScenery(o){
  ctx.save();ctx.translate(o.x,o.y);ctx.rotate(o.angle||0);
  ctx.fillStyle='rgba(0,0,0,.23)';ctx.beginPath();ctx.ellipse(7,9,o.size*1.04,o.size*.58,0,0,TAU);ctx.fill();
  if(o.type==='pine'){ctx.fillStyle=['#132f25','#183a2a','#21452e'][o.hue%3];for(let j=0;j<3;j++){ctx.beginPath();ctx.moveTo(0,-o.size+j*8);ctx.lineTo(-o.size*.7,10+j*6);ctx.lineTo(o.size*.7,10+j*6);ctx.fill();}}
  else if(o.type==='rock'){ctx.fillStyle='#667069';ctx.beginPath();ctx.moveTo(-o.size,8);ctx.lineTo(-o.size*.4,-o.size*.7);ctx.lineTo(o.size*.55,-o.size*.45);ctx.lineTo(o.size,10);ctx.closePath();ctx.fill();ctx.strokeStyle='rgba(255,255,255,.18)';ctx.stroke();}
  else if(o.type==='lamp'){ctx.fillStyle='#748b8c';ctx.fillRect(-2,-2,4,20);ctx.fillStyle='#d9ffff';ctx.shadowBlur=13;ctx.shadowColor='#72e7ff';ctx.beginPath();ctx.arc(0,0,5,0,TAU);ctx.fill();ctx.shadowBlur=0;}
  else if(o.type==='crate'){ctx.fillStyle=['#d67a35','#357586','#b9a66d'][o.hue%3];ctx.fillRect(-o.size,-o.size*.6,o.size*2,o.size*1.2);ctx.strokeStyle='rgba(255,255,255,.38)';ctx.strokeRect(-o.size,-o.size*.6,o.size*2,o.size*1.2);ctx.beginPath();ctx.moveTo(-o.size,-o.size*.6);ctx.lineTo(o.size,o.size*.6);ctx.moveTo(o.size,-o.size*.6);ctx.lineTo(-o.size,o.size*.6);ctx.stroke();}
  else if(o.type==='building'){ctx.fillStyle='#26343a';ctx.fillRect(-o.size,-o.size,o.size*2,o.size*2);ctx.fillStyle='#81dbe7';for(let x=-o.size+6;x<o.size;x+=11)for(let y=-o.size+6;y<o.size;y+=11)ctx.fillRect(x,y,4,4);ctx.strokeStyle='#61747a';ctx.strokeRect(-o.size,-o.size,o.size*2,o.size*2);}
  else if(o.type==='adboard'){ctx.fillStyle='#e8ebe3';ctx.fillRect(-o.size,-5,o.size*2,10);ctx.fillStyle=[activeTrack.curbB,'#dbff37','#45d9ff'][o.hue%3];ctx.fillRect(-o.size+3,-3,o.size*2-6,6);ctx.fillStyle='#101410';ctx.font='700 5px Space Mono';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(o.hue%2?'MICRO RACER':'WAFFLE GP',0,0);}
  else if(o.type==='marshal'){ctx.fillStyle='#f0f2eb';ctx.fillRect(-11,-10,22,20);ctx.fillStyle='#ff9b35';ctx.fillRect(-9,-8,18,12);ctx.fillStyle='#181d1a';ctx.fillRect(-7,-6,14,5);ctx.fillStyle='#f4d95a';ctx.beginPath();ctx.moveTo(9,-8);ctx.lineTo(23,-14);ctx.lineTo(23,-5);ctx.closePath();ctx.fill();}
  else if(o.type==='grandstand'){ctx.fillStyle='#cbd1cb';ctx.fillRect(-o.size,-22,o.size*2,44);for(let row=-17;row<=17;row+=7){ctx.fillStyle=row%2?'#8d9790':'#aab2ac';ctx.fillRect(-o.size+4,row,o.size*2-8,4);}for(let x=-o.size+8;x<o.size-5;x+=9){ctx.fillStyle=['#ff4f7b','#45d9ff','#dbff37','#f3f3ef'][(x+o.hue+200)%4|0];ctx.beginPath();ctx.arc(x,-12+(x%4)*7,2,0,TAU);ctx.fill();}}
  else if(o.type==='pit'){ctx.fillStyle='#e6e9e2';ctx.fillRect(-o.size,-20,o.size*2,40);ctx.fillStyle='#252d29';ctx.fillRect(-o.size+5,-15,o.size*2-10,25);for(let x=-o.size+10;x<o.size-8;x+=20){ctx.fillStyle='#68716b';ctx.fillRect(x,-12,14,20);}ctx.fillStyle='#dbff37';ctx.fillRect(-o.size,15,o.size*2,5);ctx.fillStyle='#111';ctx.font='700 7px Space Mono';ctx.textAlign='center';ctx.fillText('PIT LANE',0,-7);}
  else if(o.type==='canopy'){const colors=['#dbff37','#ff4f7b','#45d9ff'];ctx.fillStyle='#f3f1e9';ctx.fillRect(-o.size,-o.size*.65,o.size*2,o.size*1.3);ctx.fillStyle=colors[o.hue%3];for(let x=-o.size;x<o.size;x+=10)ctx.fillRect(x,-o.size*.65,5,o.size*1.3);ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.strokeRect(-o.size,-o.size*.65,o.size*2,o.size*1.3);}
  else if(o.type==='snowbank'){ctx.fillStyle='#e7eef0';ctx.beginPath();ctx.ellipse(0,0,o.size,o.size*.46,0,0,TAU);ctx.fill();ctx.fillStyle='#b8d5df';ctx.beginPath();ctx.ellipse(5,2,o.size*.58,o.size*.22,0,0,TAU);ctx.fill();}
  else{ctx.fillStyle=['#173d25','#1d4a2b','#28582f','#254426'][o.hue];ctx.beginPath();ctx.arc(0,0,o.size,0,TAU);ctx.fill();ctx.fillStyle='rgba(255,255,255,.07)';ctx.beginPath();ctx.arc(-o.size*.3,-o.size*.35,o.size*.45,0,TAU);ctx.fill();}
  ctx.restore();
}

function drawParticles(dt){for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt*1.7;p.x+=p.vx*dt;p.y+=p.vy*dt;if(p.life<=0){particles.splice(i,1);continue;}ctx.globalAlpha=p.life;ctx.fillStyle=p.type==='boost'?'#dbff37':'#b2a47e';ctx.beginPath();ctx.arc(p.x,p.y,p.type==='boost'?3:5*(1-p.life)+2,0,TAU);ctx.fill();}ctx.globalAlpha=1;for(let i=skidMarks.length-1;i>=0;i--){const s=skidMarks[i];s.life-=dt*.12;if(s.life<=0){skidMarks.splice(i,1);continue;}ctx.globalAlpha=s.life*.22;ctx.fillStyle='#111';ctx.fillRect(s.x-2,s.y-7,4,14);}ctx.globalAlpha=1;}

function update(dt) {
  if(state==='countdown'){countdown-=dt;const cue=Math.max(0,Math.ceil(countdown));if(cue<countdownMark){countdownMark=cue;audio.countdown(cue===0);}if(countdown<=0){state='racing';countdown=0;}setMessage(countdown>3?'':countdown>2?'3':countdown>1?'2':countdown>0?'1':'GO!',countdown<=0);}
  else if(state==='racing'||state==='finished'){elapsed+=dt;cars.forEach(c=>c.update(dt));setMessage('');}
  if(player){const leadX=player.x+Math.cos(player.heading)*Math.min(105,Math.max(0,player.speed)*.20);const leadY=player.y+Math.sin(player.heading)*Math.min(105,Math.max(0,player.speed)*.20);camera.x+=(leadX-camera.x)*Math.min(1,dt*4.8);camera.y+=(leadY-camera.y)*Math.min(1,dt*4.8);const targetZoom=Math.max(.64,Math.min(.92,innerWidth/1250))-(Math.max(0,player.speed)/520)*.08;camera.zoom+=(targetZoom-camera.zoom)*dt*2.3;}
  audio.update(player,state==='racing'||state==='finished');
  updateHud();
}

function draw(dt) {
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,innerWidth,innerHeight);ctx.save();
  const sx=(Math.random()-.5)*shake,sy=(Math.random()-.5)*shake;shake*=.84;
  ctx.translate(innerWidth/2+sx,innerHeight/2+sy);ctx.scale(camera.zoom,camera.zoom);ctx.translate(-camera.x,-camera.y);
  drawTrack();drawParticles(dt);[...cars].sort((a,b)=>a.y-b.y).forEach(c=>c.draw());ctx.restore();
  const vignette=ctx.createRadialGradient(innerWidth/2,innerHeight/2,innerHeight*.25,innerWidth/2,innerHeight/2,innerWidth*.75);vignette.addColorStop(0,'transparent');vignette.addColorStop(1,'rgba(4,9,5,.28)');ctx.fillStyle=vignette;ctx.fillRect(0,0,innerWidth,innerHeight);
}

function updateHud(){if(!player)return;ui.position.textContent=getPosition(player);ui.lap.textContent=Math.min(TOTAL_LAPS,player.lap+1);ui.raceTime.textContent=formatTime(elapsed);ui.bestLap.textContent=formatTime(player.bestLap);ui.speed.textContent=Math.max(0,Math.round(player.speed*.62));const ers=Math.round(player.ers);ui.ersPercent.textContent=`${ers}%`;ui.ersFill.style.width=`${ers}%`;const deploying=(keys.has('Space')||touch.boost)&&player.ers>0;ui.ersState.textContent=deploying?'DEPLOY':player.drafting?'DRAFT':'READY';}
function setMessage(text,go=false){ui.message.textContent=text;ui.message.classList.toggle('go',go);}
function formatTime(t){if(!Number.isFinite(t))return'--:--.---';const m=Math.floor(t/60),s=Math.floor(t%60),ms=Math.floor((t%1)*1000);return`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(ms).padStart(3,'0')}`;}

function togglePause(){if(state==='racing'){state='paused';audio.pause(true);ui.pause.classList.remove('hidden');ui.touch.classList.add('hidden');}else if(state==='paused'){state='racing';audio.pause(false);ui.pause.classList.add('hidden');ui.touch.classList.remove('hidden');lastTime=performance.now();}}
function backToMenu(){state='menu';audio.pause(true);ui.result.classList.add('hidden');ui.hud.classList.add('hidden');ui.touch.classList.add('hidden');ui.menu.classList.remove('hidden');}

addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();keys.add(e.code);if(e.code==='Escape')togglePause();if(e.code==='KeyM'&&!e.repeat)audio.toggle();if(e.code==='Enter'&&(state==='menu'||state==='finished'))createRace();});
addEventListener('keyup',e=>keys.delete(e.code));
addEventListener('blur',()=>{keys.clear();if(state==='racing')togglePause();});
document.querySelectorAll('.paint').forEach(button=>button.addEventListener('click',()=>{selectedColor=button.dataset.color;document.documentElement.style.setProperty('--acid',selectedColor);document.querySelectorAll('.paint').forEach(b=>b.classList.toggle('active',b===button));}));
document.querySelectorAll('.track-option').forEach(button=>button.addEventListener('click',()=>{
  selectedTrackIndex=Number(button.dataset.track);activeTrack=TRACKS[selectedTrackIndex];track=buildTrack(activeTrack.points);rebuildScenery();
  document.querySelector('#trackChip').textContent=activeTrack.chip;document.querySelector('#trackName').textContent=activeTrack.name;document.querySelector('#trackDescription').textContent=activeTrack.description;
  document.querySelectorAll('.track-option').forEach(b=>b.classList.toggle('active',b===button));
}));
document.querySelectorAll('[data-touch]').forEach(button=>{const name=button.dataset.touch;for(const event of ['pointerdown','pointerenter'])button.addEventListener(event,e=>{if(e.buttons||event==='pointerdown'){e.preventDefault();touch[name]=true;button.setPointerCapture?.(e.pointerId);}});for(const event of ['pointerup','pointercancel','pointerleave'])button.addEventListener(event,e=>{e.preventDefault();touch[name]=false;});});
ui.start.addEventListener('click',createRace);ui.pauseButton.addEventListener('click',togglePause);ui.audioButton.addEventListener('click',()=>audio.toggle());ui.resume.addEventListener('click',togglePause);ui.restartPause.addEventListener('click',createRace);ui.again.addEventListener('click',createRace);ui.menuButton.addEventListener('click',backToMenu);

function frame(now){const dt=Math.min(.033,(now-lastTime)/1000);lastTime=now;if(state!=='paused'&&state!=='menu')update(dt);else if(state==='menu'){camera.x+=(0-camera.x)*dt;camera.y+=(0-camera.y)*dt;camera.zoom=.62;}draw(dt);requestAnimationFrame(frame);}
requestAnimationFrame(frame);
