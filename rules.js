// rules.js: zoning numbers and the plan check. No DOM, no network.
// Every number here carries its Anchorage Municipal Code (AMC) citation. When the code
// changes, the citation is how you find what to update. Do not change a number without
// reading the current section.
//
// Results are screening only. Zoning staff make the determination.

import {area,inside,polySeg,polyPoly,crosses,closest,rectPoly,f1} from "./geometry.js";

export const TYPES=["front","side","rear","alley"];
export const TNAME={front:"Front",side:"Side",rear:"Rear",alley:"Alley"};
// A, B, ... Z, then AA, AB, ... so a lot with many lines never repeats a letter
export const L=i=>(i>=26?String.fromCharCode(64+Math.floor(i/26)):"")+String.fromCharCode(65+i%26);

// AMC 21.06.020, Table 21.06-1,
// rows for a single-family detached dwelling, Anchorage Bowl only.
// [front setback ft, side setback ft, rear setback ft, max lot coverage %]
// Not included: Chugiak-Eagle River (AMC 21.10), Girdwood (AMC 21.09), Downtown.
export const DIST={"R-1":[20,5,10,40],"R-1A":[20,5,10,40],"R-2A":[20,5,10,40],"R-2D":[20,5,10,40],"R-2M":[20,5,10,40],"R-3":[20,5,10,40],"R-5":[20,5,10,30],"R-6":[25,15,25,30],"R-7":[25,10,20,30],"R-8":[25,15,25,5],"R-9":[25,15,25,10]};

// The assessor's Zoning_District field is not normalised: "R1" and "R-1" both occur.
export function normZone(z){return String(z||"").trim().toUpperCase().replace(/^R-?(\d+)([A-Z]?)$/,"R-$1$2")}

// AMC 21.05.070D.1 (accessory dwelling units): floor area up to 900 sq ft or 40% of the
// main house, whichever is greater, never over 1,200 sq ft. With no house size given,
// only the 1,200 sq ft ceiling is applied.
export function maxAduArea(house){return house?Math.min(1200,Math.max(900,0.4*house)):1200}

// Setback required from one lot line.
// AMC 21.05.070D.1: an ADU has the same setbacks as the district (Table 21.06-1), no setback
// on a side or rear line next to an alley, and a 10 ft side setback when the ADU is taller
// than 15 ft and next to an R-1 or R-1A lot.
export function reqFor(t,R){return t==="front"?R.front:t==="rear"?R.rear:t==="alley"?0:(R.tall?Math.max(R.side,10):R.side)}

// Label lot lines from one front line: the front, the line most parallel to it as rear,
// the rest as side. With no front given, the line lowest on the drawing is the front.
// AMC 21.15.040: the rear lot line is the boundary most parallel to the front lot line
// that does not intersect it. So a line that meets the front line at a corner is never a
// rear, however nearly parallel it is: a front line traced with a bend in it would otherwise
// have its other half checked at the smaller rear setback.
export function autoTypes(lot,front){const n=lot.length,mid=i=>({x:(lot[i].x+lot[(i+1)%n].x)/2,y:(lot[i].y+lot[(i+1)%n].y)/2});
  let fi=0;for(let i=1;i<n;i++)if(mid(i).y>mid(fi).y)fi=i;if(Number.isInteger(front)&&front>=0&&front<n)fi=front;
  const ang=i=>{const a=lot[i],b=lot[(i+1)%n];return Math.atan2(b.y-a.y,b.x-a.x)};
  return lot.map((_,i)=>{if(i===fi)return "front";const meets=i===(fi+1)%n||i===(fi+n-1)%n;let d=Math.abs(ang(i)-ang(fi))%Math.PI;d=Math.min(d,Math.PI-d);return d<Math.PI/4&&!meets?"rear":"side"})}

// Label lot lines from what the map says is outside each one (geometry.js classifyEdges).
//
// AMC 21.15.040 "Lot line, front": any boundary line of a lot along the edge of a
// right-of-way of a dedicated street, private street or road easement. So every edge on a
// street is a front lot line.
//
// One street: the line most parallel to the front is the rear, the rest are sides.
//
// Two or more streets (corner and double-frontage lots):
//   AMC 21.06.030C.4.a: the director determines the setbacks. At least one front setback
//   has the full depth required in the district, and no other front setback is less than
//   half that depth.
//   AMC 21.06 setback illustration, note 7: "Until such determination, full-depth setbacks
//   apply on all frontages." So every street line gets the full front setback here.
//   AMC 21.06 setback illustration, note 3: "On corner, double-frontage, and three-sided
//   lots, there are no rear setbacks, but only front and side setbacks." So every line that
//   is not on a street or alley is a side.
// Streets are told apart by name, so a lot with two frontages on one looping street is
// treated as having one.
//
// Returns {types, streets:[labels, longest frontage first], multi:boolean, front:index|null}
export function typesFromEdges(lot,edges){
  const n=lot.length,len=i=>Math.hypot(lot[(i+1)%n].x-lot[i].x,lot[(i+1)%n].y-lot[i].y);
  const tot={};edges.forEach((e,i)=>{if(e.kind==="street")tot[e.label]=(tot[e.label]||0)+len(i)});
  const streets=Object.keys(tot).sort((a,b)=>tot[b]-tot[a]),multi=streets.length>1;
  if(!streets.length){const types=autoTypes(lot);edges.forEach((e,i)=>{if(e.kind==="alley"&&types[i]!=="front")types[i]="alley"});return {types,streets,multi,front:null}}
  let fi=-1;edges.forEach((e,i)=>{if(e.kind==="street"&&e.label===streets[0]&&(fi<0||len(i)>len(fi)))fi=i});
  const types=multi?lot.map(()=>"side"):autoTypes(lot,fi);
  edges.forEach((e,i)=>{if(e.kind==="street")types[i]="front";else if(e.kind==="alley")types[i]="alley";else if(types[i]==="front")types[i]="side"});
  return {types,streets,multi,front:fi};
}

// Label lot lines from an AI tracing of a survey (lambda/handler.py), with the same rules as
// typesFromEdges. streets is [{edge, street}] with the main street first; alleys is a list of
// line numbers. Streets with no printed name are told apart by direction: two unnamed street
// lines that turn more than 45 degrees from each other count as two streets. An older reader
// sent one front line only (front), which is used when no street list comes.
export function typesFromTrace(lot,streets,alleys,front){
  const n=lot.length,ok=i=>Number.isInteger(i)&&i>=0&&i<n,edges=lot.map(()=>({kind:"lot"}));
  const ang=i=>{const a=lot[i],b=lot[(i+1)%n];return Math.atan2(b.y-a.y,b.x-a.x)},turn=(i,j)=>{let d=Math.abs(ang(i)-ang(j))%Math.PI;return Math.min(d,Math.PI-d)};
  const list=(Array.isArray(streets)?streets:[]).filter(s=>s&&ok(s.edge)),unnamed=[];
  if(!list.length&&ok(front))list.push({edge:front,street:""});
  list.forEach(s=>{const i=s.edge;if(edges[i].kind==="street")return;let label=String(s.street||"").trim().toUpperCase();
    if(!label){let k=unnamed.findIndex(j=>turn(i,j)<Math.PI/4);if(k<0){unnamed.push(i);k=unnamed.length-1}label="unnamed street "+(k+1)}
    edges[i]={kind:"street",label}});
  (Array.isArray(alleys)?alleys:[]).forEach(i=>{if(ok(i)&&edges[i].kind!=="street")edges[i]={kind:"alley",label:"alley"}});
  return typesFromEdges(lot,edges)}

// The plan check.
//   scene  {ftPerPx, lot, types, bldgs, nb:[{pts,label}], bldgArea (sq ft or null),
//           adu:{w,d, floorArea (sq ft, only for a catalog plan)}}
//   poly   the ADU outline in scene units
//   R      {front, side, rear, cov, sep, tall, maxA, house}
//   quick  stop at the first failure and return {ok:false} (used for the fit map)
// Checks, in order:
//   inside the lot lines
//   setback from each lot line                 AMC 21.06.020 Table 21.06-1, 21.05.070D.1
//   no overlap with existing buildings         (the gap, R.sep, is not a zoning rule)
//   no overlap with no-build areas
//   lot coverage, house plus all accessory buildings   AMC 21.05.070D.1, Table 21.06-1
//   ADU floor area                             AMC 21.05.070D.1
export function check(scene,poly,R,quick){
  const S=scene,f=S.ftPerPx,rows=[],why=[];let ok=true;
  const fail=(msg)=>{ok=false;if(!quick)why.push(msg)};
  const inLot=poly.every(p=>inside(p,S.lot))&&!crosses(poly,S.lot);
  if(!inLot){fail("Part of the ADU is outside the property lines.");if(quick)return {ok:false}}
  for(let i=0;i<S.lot.length;i++){
    // a line with no label yet is checked as a side
    const t=S.types[i]||"side",req=reqFor(t,R),d=inLot?polySeg(poly,S.lot[i],S.lot[(i+1)%S.lot.length])*f:0;
    const pass=inLot&&d>=req-0.05;
    if(!pass&&inLot)fail("Too close to the "+TNAME[t].toLowerCase()+" lot line "+L(i)+": "+f1(d)+" ft away. It must be at least "+req+" ft away"+(t==="side"&&R.tall&&R.side<10?", because an ADU taller than 15 ft next to an R-1 or R-1A lot needs more room":"")+".");
    if(quick&&!pass)return {ok:false};
    rows.push({name:TNAME[t]+" lot line "+L(i),m:inLot?f1(d)+" ft":"outside",r:t==="alley"?"none":"≥ "+req+" ft",ok:pass,seg:inLot?closest(poly,S.lot[i],S.lot[(i+1)%S.lot.length]):null});
  }
  S.bldgs.forEach((b,i)=>{const d=polyPoly(poly,b)*f,pass=d>0&&d>=R.sep-0.05;
    if(!pass)fail(d===0?"It overlaps existing building "+(i+1)+".":"Only "+f1(d)+" ft from existing building "+(i+1)+". You asked for "+R.sep+" ft of space.");
    rows.push({name:"Existing building "+(i+1),m:d===0?"overlaps":f1(d)+" ft",r:R.sep>0?"≥ "+R.sep+" ft":"no overlap",ok:pass})});
  if(quick&&!ok)return {ok:false};
  S.nb.forEach(z=>{const hit=polyPoly(poly,z.pts)===0;if(hit)fail("It sits on the "+z.label.toLowerCase()+", where you cannot build.");
    rows.push({name:z.label,m:hit?"overlaps":"clear",r:"no overlap",ok:!hit})});
  let aA=S.adu.w*S.adu.d;
  const lotA=area(S.lot)*f*f,bA=S.bldgArea!=null?S.bldgArea:S.bldgs.reduce((s,b)=>s+area(b),0)*f*f,cov=(bA+aA)/lotA*100,covOk=cov<=R.cov+0.05;
  if(!covOk)fail("All the buildings together would cover "+f1(cov)+"% of the lot. The limit is "+R.cov+"%. A smaller ADU could fit.");
  rows.push({name:"Lot coverage with ADU",m:f1(cov)+"%",r:"≤ "+R.cov+"%",ok:covOk});
  // AMC 21.05.070D.1.b.iii(B)(4): the size limit is on the gross floor area of the ADU, "not
  // including any related garage". A catalog plan gives its own floor area (plans.json), which
  // can differ from its footprint: a unit over a garage, or two stories. A hand-entered size
  // is taken as one story, so its floor area is its footprint.
  const own=S.adu.floorArea!=null;if(own)aA=S.adu.floorArea;
  const szOk=aA<=R.maxA+0.5;if(!szOk)fail("The ADU has "+Math.round(aA).toLocaleString()+" sq ft of floor space. The most allowed on this lot is "+Math.round(R.maxA).toLocaleString()+" sq ft"+(R.house?" (900 sq ft or 40% of the main house, whichever is greater, up to 1,200)":"")+".");
  rows.push({name:own?"ADU floor area (from the plan sheet)":"ADU floor area (one story)",m:aA+" sq ft",r:"≤ "+Math.round(R.maxA).toLocaleString()+" sq ft",ok:szOk});
  return {ok,rows,why,lotA,cov};
}

// Smallest amount of room to spare, in feet, across lot lines, buildings and no-build areas.
export function margin(scene,poly,R){const S=scene,f=S.ftPerPx;let m=Infinity;
  for(let i=0;i<S.lot.length;i++)m=Math.min(m,polySeg(poly,S.lot[i],S.lot[(i+1)%S.lot.length])*f-reqFor(S.types[i],R));
  S.bldgs.forEach(b=>m=Math.min(m,polyPoly(poly,b)*f-R.sep));S.nb.forEach(z=>m=Math.min(m,polyPoly(poly,z.pts)*f));return m}

// ---------- where an ADU fits ----------
// Used by the page (ui.js) and by the survey reader's evaluation (tools/verdict.mjs), so both
// reach a "could fit" or "no room found" the same way.

// Points to try the ADU's centre at: a grid over the lot, at least minFt feet apart.
export function gridPts(scene,minFt,about){const S=scene,xs=S.lot.map(p=>p.x),ys=S.lot.map(p=>p.y),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const stepFt=Math.max(minFt||2,Math.sqrt(area(S.lot)*S.ftPerPx*S.ftPerPx/(about||5000))),st=stepFt/S.ftPerPx,pts=[];
  for(let y=y0+st/2;y<y1;y+=st)for(let x=x0+st/2;x<x1;x+=st)if(inside({x,y},S.lot))pts.push({x,y});return {pts,st}}

// The two checks that do not depend on where the ADU sits: lot coverage and floor area.
export function sizeOk(scene,R){const a=scene.adu,g=check(scene,rectPoly(a,a.x,a.y,scene.ftPerPx),R,false);return !g.rows.slice(-2).some(r=>!r.ok)}

// Best position for scene.adu: the spot with the most room to spare, as {m (ft to spare), x, y, rot},
// or null when no spot was found. scene is not changed.
// It first tries a coarse grid at the current turn and a quarter turn from it. If nothing
// fits it looks harder before saying so: a 1 ft grid, and the ADU turned to line up with the
// longest lot line. A spot with less than about a foot to spare can still be missed, which is
// why the page says "No room found" and not "does not fit".
export function findSpot(scene,R){const adu={...scene.adu},S={...scene,adu};if(!sizeOk(S,R))return null;const keep=adu.rot,n=S.lot.length;let best=null;
  const scan=(g,rots)=>{for(const rot of rots){adu.rot=rot;for(const p of g.pts){const poly=rectPoly(adu,p.x,p.y,S.ftPerPx);if(!check(S,poly,R,true).ok)continue;const m=margin(S,poly,R);if(!best||m>best.m+(rot===keep?0:0.5))best={m,x:p.x,y:p.y,rot}}}};
  const quarter=[keep,(keep+90)%180];scan(gridPts(S),quarter);
  if(!best){let li=0,ll=0;for(let i=0;i<n;i++){const a=S.lot[i],b=S.lot[(i+1)%n],l=Math.hypot(b.x-a.x,b.y-a.y);if(l>ll){ll=l;li=i}}
    const a=S.lot[li],b=S.lot[(li+1)%n],e=((Math.round(Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI/5)*5)%180+180)%180;
    scan(gridPts(S,1,8000),[...new Set(quarter.concat([e,(e+90)%180]))])}
  return best}

// Turn the survey reader's answer (lambda/handler.py, points on a 0 to 1000 grid) into the
// page's own shapes for an image iw by ih pixels. Throws when there is no usable lot, before
// anything is changed. Returns {lot, bldgs, nb:[{pts,label}], types, multi, ftPerPx (null when
// no length could be read), zone ("" when the district is not one this page has rules for)}.
export function sceneFromTrace(o,iw,ih){
  const P=q=>({x:Math.max(0,Math.min(1000,+q[0]))*iw/1000,y:Math.max(0,Math.min(1000,+q[1]))*ih/1000}),poly=a=>Array.isArray(a)&&a.length>=3&&a.every(q=>Array.isArray(q)&&isFinite(q[0])&&isFinite(q[1]))?a.map(P):null;
  const shapes=a=>(Array.isArray(a)?a:[]).filter(x=>x&&typeof x==="object");
  if(!o||typeof o!=="object")throw new Error("no answer");
  const lot=poly(o.lot);if(!lot)throw new Error("no lot");
  const bldgs=shapes(o.buildings).map(b=>poly(b.pts)).filter(Boolean),nb=shapes(o.no_build).map(z=>({pts:poly(z.pts),label:String(z.label||"No-build area").slice(0,40)})).filter(z=>z.pts);
  // Every line on a street is a front lot line, so a corner lot gets a front setback on both streets:
  // the same labelling an address lookup gets (typesFromEdges).
  const tr=typesFromTrace(lot,o.street_edges,o.alley_edges,o.front_edge);
  const sc=o.scale;let ftPerPx=null;if(sc&&Array.isArray(sc.p1)&&Array.isArray(sc.p2)&&sc.feet>0){const a=P(sc.p1),b=P(sc.p2),d=Math.hypot(a.x-b.x,a.y-b.y);if(d>5)ftPerPx=sc.feet/d}
  // surveys print the district in many ways ("R-6", "R6", "ZONING: R-6 (example)"): take the district out of it
  const z=typeof o.zoning==="string"?normZone((o.zoning.toUpperCase().match(/[A-Z]+-?\d+[A-Z]?/)||[""])[0]):"";
  return {lot,bldgs,nb,types:tr.types,multi:tr.multi,ftPerPx,zone:DIST[z]?z:""}}

// ---------- other reviews this lot may need ----------
// Source for every threshold below: Municipality of Anchorage, Pre-Approved ADU Plans permit
// checklist (March 2026), www.muni.org/ADU.
//   Geotechnical report: seismic hazard zone 4 or 5
//   Flood review: in a flood zone or within 300 ft of one
//   Steep slope: average lot slope over 20%
//   Well and septic review: lot on a well or septic system
export const FLAG_RULES={seismicCodes:[4,5],floodBufferFt:300,slopeOverPct:20};

const MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
export function fmtDate(ms){if(typeof ms!=="number"||!isFinite(ms))return "date not given";const d=new Date(ms);return d.getUTCDate()+" "+MON[d.getUTCMonth()]+" "+d.getUTCFullYear()}

// Turn the map lookups (data.js loadFlags) into what each checkbox should do.
// For each of seis, flood, slope, septic: {tick, text, source}
//   tick true   the map says this review applies: tick the box
//   tick false  the map says it does not: untick the box
//   tick null   the map cannot tell: leave the box as the person set it
// Choices made here, pending word from Development Services:
//   Flood: the floodway and the 100 Year Floodplain tick the box. The 500 Year Floodplain
//   is reported but does not tick it; the checklist says "flood zone" without defining it.
//   Well and septic: never ticked from the map. The AWWU layer records access to and use
//   of public water and sewer, not whether a lot has a well or septic system.
export function flagResults(f){
  const out={},src=(name,date)=>name+", data dated "+fmtDate(date);
  // seismic
  const s=f.seis||{error:true};
  if(s.error)out.seis={tick:null,text:"The seismic zone map could not be read. Tick this yourself if it applies.",source:""};
  else if(s.code==null)out.seis={tick:null,text:"The seismic zone map shows no zone for this lot.",source:src("MOA Seismic Zones map layer (titled historical)",s.date)};
  else{const yes=FLAG_RULES.seismicCodes.includes(s.code);
    out.seis={tick:yes,text:"Map: seismic zone "+s.code+(s.type?" ("+String(s.type).toLowerCase().replace(/-/g," ")+")":"")+"."+(yes?"":" Only zones 4 and 5 need the report."),source:src("MOA Seismic Zones map layer (titled historical)",s.date)}}
  // flood
  const fl=f.flood||{error:true},strong=z=>z==="Floodway"||z==="100 Year Floodplain",list=a=>a.slice().sort().join(" and ");
  if(fl.error)out.flood={tick:null,text:"The flood map could not be read. Tick this yourself if it applies.",source:""};
  else{const fsrc=src("FEMA flood hazard areas as held by MOA",fl.date),on=fl.onLot.filter(strong),near=fl.near.filter(strong),has500=fl.near.includes("500 Year Floodplain");
    if(on.length)out.flood={tick:true,text:"Map: part of this lot is in the "+list(on)+".",source:fsrc};
    else if(near.length)out.flood={tick:true,text:"Map: this lot is within "+FLAG_RULES.floodBufferFt+" ft of the "+list(near)+".",source:fsrc};
    else if(has500)out.flood={tick:false,text:"Map: the 500 Year Floodplain is on or within "+FLAG_RULES.floodBufferFt+" ft of this lot. This page does not tick the box for the 500 year area; ask the flood reviewer whether it counts.",source:fsrc};
    else out.flood={tick:false,text:"Map: no mapped flood zone on or within "+FLAG_RULES.floodBufferFt+" ft of this lot.",source:fsrc}}
  // slope
  const sl=f.slope||{error:true};
  if(sl.error||sl.pct==null)out.slope={tick:null,text:"The parcel record has no average slope for this lot. Tick this yourself if it applies.",source:""};
  else out.slope={tick:sl.pct>FLAG_RULES.slopeOverPct,text:"Map: average slope "+f1(sl.pct)+"%.",source:"MOA parcel record, mean percent slope. The record does not say when or how the slope was worked out"};
  // well and septic
  const a=f.awwu||{error:true};
  if(a.error)out.septic={tick:null,text:"The water and sewer record could not be read. Tick this yourself if the lot is on a well or septic system.",source:""};
  else if(!a.service)out.septic={tick:null,text:"AWWU has no record for this lot. Tick this yourself if the lot is on a well or septic system.",source:src("AWWU properties map layer",a.date)};
  else if(a.service==="Has Active Water and Sewer Service")out.septic={tick:null,text:"AWWU lists active water and sewer service for this lot. Not ticked from the map.",source:src("AWWU properties map layer",a.date)};
  else out.septic={tick:null,text:"AWWU lists this lot as \""+a.service+"\". That does not say whether there is a well or septic system. Confirm with AWWU and tick this yourself if it applies.",source:src("AWWU properties map layer",a.date)};
  return out;
}
