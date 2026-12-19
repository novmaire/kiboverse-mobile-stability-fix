import type { FaceAnimState } from './faceEngine';

export const NPC_FACES = [
  { id: 'npc_female', label: 'NPC Female Universal Face', subtitle: 'Universal NPC Face', defaultIrisHex: '#000000' },
  { id: 'npc_male', label: 'NPC Male Universal Face', subtitle: 'Universal NPC Face', defaultIrisHex: '#010216' },
] as const;
export type NpcFace = typeof NPC_FACES[number]['id'];
export const isNpcFace = (id: unknown): id is NpcFace => NPC_FACES.some(f => f.id === id);
export const NPC_EXPRESSIONS = [
  'netral','senyum','senang','tertawa','sedih','menangis','marah','takut',
  'terkejut','bingung','kesal','malu','mengantuk','berkedip','berbicara',
] as const;

// Reference-space measurements. Offsets are not mirrored: both catchlights
// stay on the same side of each eye, including on the far eye in profile.
export function drawNpcLayer(g: CanvasRenderingContext2D, id: NpcFace, a: FaceAnimState, aspect = 1) {
  const female = id === 'npc_female';
  const ink = NPC_FACES[female ? 0 : 1].defaultIrisHex;
  const ellipse = (x: number,y: number,w: number,h: number,color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x,y,w,h,0,0,Math.PI*2);
    g.fill();
  };
  g.save();
  g.translate(512, 512);
  // Counteract the rectangular planar UV projection in headEngine.
  const scale = Math.min(1, 1.22 / aspect);
  g.scale(scale, scale * aspect);
  g.translate(-368, female ? -399 : -352);
  g.strokeStyle = ink;
  g.lineCap = 'round';
  for (const side of [-1,1]) {
    const left = side < 0;
    const x = female ? (left ? 178 : 560) : (left ? 123 : 613);
    const y = female ? 411 : 298;
    const w = female ? 96.5 : 111;
    const h = female ? 108 : 111;
    const open = Math.max(0, a.lidOpen * (left ? 1-a.winkAmount : 1));
    g.save();
    g.translate(x + a.gazeX*18, y + a.gazeY*14);
    g.rotate(-side*a.upperDroop*0.38);
    g.scale(1, Math.max(0.08,open*(1-side*a.browAsym*0.16)));
    if (open > 0.12) {
      // A sloping upper lid conveys anger without adding eyebrows.
      if (a.upperDroop > 0) {
        const cut = h * (1 - a.upperDroop*.65);
        g.beginPath();
        g.moveTo(-w,-cut+side*30*a.upperDroop);
        g.lineTo(w,-cut-side*30*a.upperDroop);
        g.lineTo(w,h); g.lineTo(-w,h); g.closePath(); g.clip();
      }
      ellipse(0,0,w,h,ink);
      if (female) {
        ellipse(left?-12:-15,left?-31:-28,44,49,'white');
        ellipse(left?39:32,52,17,19,'white');
      } else {
        ellipse(41,-32,41,41,'white');
        ellipse(-57,53,20,20,'white');
      }
    }
    g.restore();
    g.save();
    g.translate(x+a.gazeX*18,y+a.gazeY*14);
    g.scale(side,1);
    g.lineWidth = 19;
    const bend = 34-98*a.closedCurve;
    if (open <= 0.12) {
      g.beginPath();g.moveTo(-w*.86,0);g.quadraticCurveTo(0,bend,w*.86,0);g.stroke();
    }
    if (female) {
      g.lineWidth = 22;
      const t = Math.min(1,open);
      g.beginPath();
      g.moveTo(77,-45*t);g.quadraticCurveTo(130,-49*t-2,133,-78*t-25);
      g.moveTo(55,-66*t);g.quadraticCurveTo(92,-84*t-4,83,-94*t-24);
      g.stroke();
    }
    g.restore();
    if (a.tearAmount > .6 && open > .12) {
      ellipse(x+side*44,y+h*open+14,11,25*a.tearAmount,'rgba(104,190,241,.88)');
    }
  }

  const smile = a.mouthSmile;
  const round = a.mouthO;
  const width = (female?67:103)*(1+0.32*(smile-.42))*(1-round*.68)*(1-a.mouthPinch*.38);
  const gap = Math.max(a.mouthOpen,round*.85)*79;
  const curve = (female?59:47)*Math.tanh(smile*3);
  g.translate((female?374:355)+a.mouthPinch*28, (female?510:456)+Math.max(0,-smile)*40);
  g.rotate(a.browAsym*.18);
  if (round > .8) {
    ellipse(0,0,30,41,ink);
    g.restore();
    return;
  }
  g.lineWidth = female?19:21;
  g.lineCap = female?'round':'butt';
  g.beginPath();
  g.moveTo(-width,0);
  if (female) g.bezierCurveTo(-width*.72,curve*1.13,width*.63,curve*1.13,width,0);
  else g.bezierCurveTo(-width*.46,curve*1.5,width*.47,curve*1.5,width,-5);
  if (gap > 1) {
    g.quadraticCurveTo(0,curve*2+(smile < 0 ? 2 : -2)*gap,-width,0);
    g.fillStyle=ink;g.fill();
  }
  g.stroke();
  g.restore();
}

// Deterministic curves for seeking, export and interactive playback.
export function animateNpcFace(a: FaceAnimState, key: string, seconds: number, intensity: number, audio: boolean) {
  if (key === 'berkedip') {
    const phase = seconds % 2.6;
    const u = Math.min(1,phase < .08 ? phase/.08 : (phase-.08)/.14);
    const eased = u*u*(3-2*u);
    a.lidOpen = 1-intensity*(phase < .08 ? eased : 1-eased);
  }
  if (!audio && key === 'tertawa') a.mouthOpen *= .77+.23*Math.cos(seconds*18);
}
