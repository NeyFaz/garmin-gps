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
  return {service,position,fit,annonce,trame};
})();
if (typeof module !== 'undefined') module.exports = S6;
