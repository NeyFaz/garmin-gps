'use strict';
const el = id => document.getElementById(id);
const texte = (id,valeur) => { el(id).textContent=valeur; };
let session=null;
const log=[];
function trace(info) {
  log.push(new Date().toISOString().slice(11,19)+' '+info);
  if(log.length>120)log.shift();
  texte('journal',log.join('\n'));
  el('journal').scrollTop=el('journal').scrollHeight;
}
el('export').addEventListener('click',()=>{
  const url=URL.createObjectURL(new Blob(['S6 web 6 · UTC\n'+log.join('\n')],{type:'text/plain;charset=utf-8'}));
  el('export').href=url;
  setTimeout(()=>URL.revokeObjectURL(url),60000);
});
trace('Web 6 · Bluetooth '+(navigator.bluetooth?.requestDevice?'disponible':'indisponible'));
el('recherche').addEventListener('change',()=>{
  el('ios').hidden=el('recherche').value!=='ios';
  el('astuce').hidden=!el('ios').hidden;
});
// Certains navigateurs ne rendent pas les périphériques autorisés via getDevices.
// Conserver la référence GATT dans cet onglet seulement, sans identifiant sur disque.
const autorises=new Map();
function proposer(device,verifie=false){
  const cle=device.id||device;
  const ancien=autorises.get(cle);
  if(ancien && !verifie)return;
  const b=ancien||document.createElement('button');
  b.textContent='Reconnecter · '+(device.name||'Appareil autorisé')+(verifie?' (relais vérifié)':'');
  b.onclick=()=>{if(!session)demarrer(device);};
  autorises.set(cle,b);
  el('connus').prepend(b);
}
async function connus(){
  if (!navigator.bluetooth?.getDevices) {trace('Liste des autorisations indisponible');return;}
  try {
    const appareils=await navigator.bluetooth.getDevices();
    trace('Appareils déjà autorisés pour cette page : '+appareils.length);
    for (const device of appareils) proposer(device);
  } catch(e) {trace('Appareils autorisés · '+e.name);}
}
connus();
function etat(badge,titre,aide,classe='') {
  texte('badge',badge);
  el('badge').className='badge '+classe;
  texte('titre',titre);
  texte('aide',aide);
}
function arreter(s,raison) {
  if (!s || session!==s) return;
  session=null;
  trace('Arrêt · '+(raison||'manuel'));
  el('connus').hidden=false;
  clearInterval(s.timer);
  clearTimeout(s.limite);
  if (s.watch!=null) navigator.geolocation.clearWatch(s.watch);
  if (s.verrou) s.verrou.release().catch(()=>{});
  s.fix=null;
  if (s.device) {
    s.device.removeEventListener('gattserverdisconnected',s.perte);
    if (s.device.gatt && s.device.gatt.connected) s.device.gatt.disconnect();
  }
  el('recherche').disabled=false;
  el('action').className='';
  texte('action','Connecter ma S6');
  texte('montre','Non connectée');
  texte('gps','Inactif');
  texte('precision','—');
  texte('veille','Garde Bluefy au premier plan et l’écran allumé pendant la partie.');
  if (raison) {
    etat('Interrompu','Partage arrêté',raison,'attention');
    texte('diagnostic',raison);
  } else etat('En attente','Partage arrêté','La localisation et les envois sont arrêtés. Tu peux te reconnecter.');
}
async function ecran(s) {
  if (!navigator.wakeLock || document.hidden || s.verrou) return;
  try {
    const verrou=await navigator.wakeLock.request('screen');
    if (session!==s) return verrou.release();
    s.verrou=verrou;
    texte('veille','Écran maintenu allumé. Laisse Bluefy au premier plan.');
    verrou.addEventListener('release',()=>{
      if (s.verrou===verrou) s.verrou=null;
      if (session===s) texte('veille','Garde Bluefy au premier plan et l’écran allumé.');
    });
  } catch { /* Le verrouillage automatique dépend du navigateur. */ }
}
async function envoyer(s) {
  if (session!==s || s.occupe || !s.fix || document.hidden) return;
  const maintenant=Date.now(), fix=s.fix;
  const paquet=S6.trame(fix,maintenant);
  if (!paquet || maintenant-fix.timestamp>3500) {
    const raison=fix.coords.altitude==null?'Altitude indisponible. Vérifie la localisation précise dans Bluefy.':
      fix.coords.accuracy>25?'Attends une précision de 25 m ou mieux à ciel dégagé.':
      'En attente d’une mesure GPS récente et valide.';
    texte('gps','En attente');
    etat('Connectée','GPS en attente',raison,'attention');
    return;
  }
  const seconde=Math.floor(fix.timestamp/1000);
  if (seconde<=s.utc || maintenant-s.essai<950) return;
  s.occupe=true;
  s.essai=maintenant;
  s.limite=setTimeout(()=>arreter(s,'La S6 ne répond plus. Rapproche-la puis reconnecte-la.'),8000);
  try {
    await s.ecrire(paquet);
    if (session!==s) return;
    s.utc=seconde;
    s.refus=0;
    texte('gps','Actif');
    texte('envois',++s.nombre);
    if (s.nombre===1 || s.nombre%60===0) trace('Écritures confirmées · '+s.nombre);
    texte('dernier',new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit',second:'2-digit'}));
    texte('diagnostic','Écriture Bluetooth confirmée · 20 octets. Vérifie la réception sur la montre.');
    etat('Connectée','Relais actif','Envois Bluetooth confirmés. Vérifie les distances sur ta S6.','ok');
  } catch (e) {
    if (session!==s) return;
    texte('diagnostic','Écriture refusée · '+e.name);
    trace('Écriture refusée · '+e.name);
    if (!s.device.gatt.connected || ++s.refus>=6) {
      arreter(s,'Échec Bluetooth. Vérifie le jumelage de la S6 et la recherche de parcours avant de réessayer.');
    } else etat('Connectée','Relais en attente','La montre refuse la mesure. Vérifie le mode golf. Nouvel essai automatique.','attention');
  } finally {clearTimeout(s.limite);s.occupe=false;}
}
async function demarrer(connu) {
  if (session) return arreter(session);
  el('connus').hidden=true;
  const s=session={nombre:0,utc:0,essai:0,refus:0};
  el('recherche').disabled=true;
  el('action').className='stop';
  texte('action','Annuler');
  texte('envois','0');texte('dernier','—');
  etat('Connexion','Choisis ta S6','Sélectionne ta montre dans la liste Bluetooth.');
  let phase='sélection';
  try {
    const options={optionalServices:[S6.service,S6.fit]};
    const mode=el('recherche').value;
    if(mode==='services') options.filters=[S6.annonce,S6.service,S6.fit].map(uuid=>({services:[uuid]}));
    else if(mode==='ios') {
      // Les navigateurs qui interrogent CoreBluetooth peuvent retrouver la
      // montre via le service de batterie déjà connu avant la mise à jour.
      options.optionalServices.push('0000180f-0000-1000-8000-00805f9b34fb');
      options.filters=[{namePrefix:'Approach S6'},{namePrefix:'S6-R'},
        {services:[S6.service]},{services:[S6.fit]}];
    }
    else if(mode==='relais') options.filters=[{namePrefix:'S6-R'},{services:[S6.service]}];
    else if(mode==='nom') options.filters=['Approach','Garmin','GARMIN','S6'].map(namePrefix=>({namePrefix}));
    else options.acceptAllDevices=true;
    trace(connu?'Reconnexion autorisée':'Recherche · '+mode);
    const device=connu||await navigator.bluetooth.requestDevice(options);
    if (session!==s) return;
    trace('Sélection confirmée');
    proposer(device);
    s.device=device;
    s.perte=()=>arreter(s,'Connexion perdue. Rapproche la montre et relance le partage.');
    device.addEventListener('gattserverdisconnected',s.perte);
    phase='connexion';
    s.limite=setTimeout(()=>arreter(s,'Délai de connexion dépassé. Réessaie près de la montre.'),20000);
    texte('montre',device.name||'Appareil sélectionné');
    etat('Connexion','Vérification','Recherche du service GPS de la S6…');
    const serveur=await device.gatt.connect();
    if (session!==s) {if (session?.device!==device) serveur.disconnect();return;}
    phase='service GPS';
    trace('Connexion GATT établie');
    const service=await serveur.getPrimaryService(S6.service);
    if (session!==s) return;
    phase='caractéristique GPS';
    trace('Service GPS présent');
    const canal=await service.getCharacteristic(S6.position);
    if (session!==s) return;
    if (canal.properties?.write===false) throw new Error('Canal non inscriptible');
    const methode=canal.writeValueWithResponse || canal.writeValue;
    if (!methode) throw new Error('Écriture indisponible');
    proposer(device,true);
    s.ecrire=paquet=>methode.call(canal,paquet);
    clearTimeout(s.limite);
    texte('diagnostic','Service GPS et canal de position trouvés.');
    trace('Canal GPS prêt');
    texte('action','Arrêter le partage');
    texte('gps','Recherche…');
    etat('Connectée','Recherche GPS','Autorise la localisation précise et attends une mesure en extérieur.');
    phase='localisation';
    ecran(s);
    const optionsGPS={enableHighAccuracy:true,maximumAge:0,timeout:15000};
    function mesure(fix) {
      if (session!==s || document.hidden || (s.fix && s.fix.timestamp>fix.timestamp)) return;
      const statut=S6.trame(fix,Date.now())?'GPS valide':fix.coords.altitude==null?'Altitude absente':'GPS hors limites';
      if(s.statut!==statut){trace(statut);s.statut=statut;}
      s.fix=fix;
      texte('precision',Number.isFinite(fix.coords.accuracy)?'± '+Math.ceil(fix.coords.accuracy)+' m':'—');
      envoyer(s);
    }
    function erreurGPS(e) {
      if (session!==s) return;
      trace('Erreur GPS · '+e.code);
      s.fix=null;
      if (e.code===1) arreter(s,'Localisation refusée. Autorise la position précise dans les réglages de Bluefy.');
      else {texte('gps','Indisponible');etat('Connectée','Recherche GPS','Aucune mesure. Reste à ciel dégagé.','attention');}
    }
    s.dernierEssaiGPS=Date.now();
    s.timer=setInterval(()=>{
      if (document.hidden || session!==s) return;
      envoyer(s);
      if ((!s.fix || Date.now()-s.fix.timestamp>3000) && Date.now()-s.dernierEssaiGPS>=(s.fix?5000:16000)) {
        s.dernierEssaiGPS=Date.now();
        s.fix=null;
        if (s.watch!=null) navigator.geolocation.clearWatch(s.watch);
        s.watch=navigator.geolocation.watchPosition(mesure,erreurGPS,optionsGPS);
      }
    },500);
    s.watch=navigator.geolocation.watchPosition(mesure,erreurGPS,optionsGPS);
  } catch(e) {
    if (session!==s) return;
    trace(phase+' · '+e.name);
    if (phase==='sélection' && e.name==='NotFoundError') return arreter(s,el('recherche').value==='ios'
      ? 'Aucune sélection. Le navigateur peut ne pas inclure les appareils déjà connectés à iOS.'
      : 'Aucun appareil choisi. Essaie la recherche par nom pendant la réactivation du Bluetooth de la montre.');
    arreter(s,'Échec à l’étape « '+phase+' » ('+e.name+'). Vérifie le Bluetooth et la présence du relais sur la S6.');
  }
}
document.addEventListener('visibilitychange',()=>{
  if (!document.hidden && !session) connus();
  if (!session?.ecrire) return;
  session.fix=null;
  if (document.hidden) etat('Pause','Page masquée','Reviens dans Bluefy pour reprendre le partage.','attention');
  else {ecran(session);etat('Connectée','Recherche GPS','En attente d’une nouvelle position.');}
});
window.addEventListener('pagehide',()=>arreter(session));
if (!window.isSecureContext || !navigator.bluetooth?.requestDevice || !navigator.geolocation) {
  etat('Indisponible','Ouvre dans Bluefy','Utilise le lien HTTPS dans Bluefy avec le Bluetooth et la localisation activés.','attention');
  el('action').disabled=true;
} else el('action').addEventListener('click',()=>demarrer());
texte('cache','Accès hors ligne indisponible dans ce navigateur.');
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready)
    .then(()=>texte('cache','Cache installé. Teste la réouverture hors ligne avant le départ.'))
    .catch(()=>texte('cache','Mise en cache indisponible. Charge la page avec une connexion Internet.'));
}
