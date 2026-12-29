'use strict';
const S6 = (() => {
  const service = '8b83d669-f15f-40aa-b9bb-85bd10b8fd00';
  const position = '8b83d669-f15f-40aa-b9bb-85bd10b8fd01';
  const fit = '9b012401-bc30-ce9a-e111-0f67e491abde';
  // UUID Garmin du paquet publicitaire de la S6 (distinct du service FIT).
  const annonce = '6a4e3e10-667b-11e3-949a-0800200c9a66';
  const arrondi = n => Math.sign(n) * Math.round(Math.abs(n));
  function trame(fix, maintenant) {
    const c = fix.coords, age = maintenant - fix.timestamp;
    const utc = Math.floor(fix.timestamp / 1000);
    if (![fix.timestamp,maintenant,c.latitude,c.longitude,c.accuracy,c.altitude].every(Number.isFinite)
        || Math.abs(c.latitude)>90 || Math.abs(c.longitude)>180
        || c.accuracy<=0 || c.accuracy>25 || c.altitude< -500 || c.altitude>9000
        || age< -2000 || age>5000 || utc<1483228800 || utc>4294967295) return null;
    const bytes = new Uint8Array(20);
    bytes.set([83,54,1,Math.ceil(Math.max(0,age)/100)]);
    const v = new DataView(bytes.buffer);
    v.setInt32(4,arrondi(c.latitude*1e7),true);
    v.setInt32(8,arrondi(c.longitude*1e7),true);
    v.setUint32(12,utc,true);
    v.setUint16(16,Math.ceil(c.accuracy*10),true);
    v.setInt16(18,arrondi(c.altitude),true);
    return bytes;
  }
  function filtre() {
    let points=[], suspect=null;
    const delta=(a,b)=>((a-b+540)%360)-180;
    function distance(a,b) {
      return 111195*Math.hypot(a.latitude-b.latitude,
        delta(a.longitude,b.longitude)*Math.cos(a.latitude*Math.PI/180));
    }
    return fix=>{
      const {latitude,longitude,accuracy,altitude,speed}=fix.coords;
      const p={latitude,longitude,accuracy,altitude,t:fix.timestamp};
      const prev=points.at(-1);
      if(prev && p.t<=prev.t || suspect && p.t<=suspect.t) return {ignore:true};
      const dt=prev?(p.t-prev.t)/1000:Infinity;
      if(dt>6) points=[];
      if(points.length && distance(p,prev)>12*dt+Math.max(8,accuracy+prev.accuracy)){
        if(!suspect || p.t-suspect.t>3000 ||
           distance(p,suspect)>Math.max(8,accuracy+suspect.accuracy)){
          suspect=p;
          return {saut:true};
        }
        points=[];
      }
      suspect=null;
      points=points.filter(q=>p.t-q.t<=3000).slice(-3);
      if(points.length && (speed>0.6 || dt>2 ||
          distance(p,points[0])>Math.min(4,accuracy) ||
          distance(p,prev)>Math.min(5,accuracy))) points=[];
      points.push(p);
      if(points.length===1)return {fix};
      let somme=0,lat=0,lon=0;
      for(const q of points){
        const w=1/(Math.max(3,q.accuracy)**2*(1+(p.t-q.t)/1500));
        somme+=w;lat+=w*q.latitude;lon+=w*delta(q.longitude,longitude);
      }
      return {lisse:true,fix:{timestamp:p.t,coords:{
        latitude:lat/somme,longitude:delta(longitude+lon/somme,0),accuracy,altitude}}};
    };
  }
  return {service,position,fit,annonce,trame,filtre};
})();
if (typeof module !== 'undefined') module.exports = S6;
