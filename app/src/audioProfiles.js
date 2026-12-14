const effectKeys = ['surround','fidelity','spatial','ambience','night','bass','clarity'];
const clamp = (x, lo, hi, fallback = 0) => typeof x === 'number' && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : fallback;
const boundedText = (x, n) => typeof x === 'string' ? x.trim().slice(0,n) : '';
export function signaturePreferences(raw) {
  return {
    contentIntent: ['general','auto','music','movie','game','voice'].includes(raw?.contentIntent)?raw.contentIntent:'general',
    interactive: raw?.interactive===true,
    listenerItd: clamp(raw?.listenerItd,0.8,1.2,1),
    listenerCrossfeed: clamp(raw?.listenerCrossfeed,0.7,1.2,1),
  };
}
export const speakerNames = ['Front left','Front right','Center','LFE / subwoofer','Surround / back left','Surround / back right','Side left (7.1)','Side right (7.1)'];
export const eqAnchors = [0,5,8,11,14,17,20,23,26,29];
export function speakerValues(value) {
  return Array.from({length:8}, (_,i) => clamp(value?.[i],0,1,1));
}
export function setCoarseBand(eq, index, gain) {
  if (!Number.isInteger(index) || index < 0 || index >= eqAnchors.length) return [...eq];
  const result = [...eq];
  const anchor = eqAnchors[index];
  const before = index ? eqAnchors[index-1] : 0;
  const after = index+1 < eqAnchors.length ? eqAnchors[index+1] : 30;
  const delta = clamp(gain,-12,12) - eq[anchor];
  for (let i=before; i<=after; i++) {
    const weight = i===anchor ? 1 : i<anchor ? (i-before)/(anchor-before) :
      index===eqAnchors.length-1 ? 1 : (after-i)/(after-anchor);
    result[i] = Math.round(clamp(eq[i]+delta*weight,-12,12)*10)/10;
  }
  return result;
}
export function normalizeProfile(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== 1) return null;
  const id = boundedText(raw.id,100), name = boundedText(raw.name,80);
  if (!id || !name || !Array.isArray(raw.eq) || raw.eq.length !== 31) return null;
  const effectEnabled = Object.fromEntries(effectKeys.map(k => [k, raw.effectEnabled?.[k] === true]));
  // Match native spatial precedence for malformed/imported settings.
  if (effectEnabled.surround) { effectEnabled.spatial=false; effectEnabled.ambience=false; }
  else if (effectEnabled.ambience) effectEnabled.spatial=false;
  const headphoneModelPath = boundedText(raw.headphoneModelPath,1024);
  return {version:1,id,name,mode:raw.mode==='signature'?'signature':'manual',
    preamp:clamp(raw.preamp,-12,9),pitch:clamp(raw.pitch,-5,5),
    eq:raw.eq.map(x=>clamp(x,-12,12)),preset:boundedText(raw.preset,40)||'Custom',
    effectEnabled,effectAmounts:Object.fromEntries(effectKeys.map(k=>[k,clamp(raw.effectAmounts?.[k],0,100)])),
    speakerGains:speakerValues(raw.speakerGains),...signaturePreferences(raw),headphoneModelPath,
    headphoneModelName:boundedText(raw.headphoneModelName,200),headphoneEq:!!headphoneModelPath && raw.headphoneEq===true};
}
export function normalizeProfiles(raw) {
  if (!Array.isArray(raw)) return [];
  const seen=new Set();
  return raw.slice(0,50).map(normalizeProfile).filter(p=>{
    if (!p || seen.has(p.id)) return false;
    seen.add(p.id); return true;
  });
}
