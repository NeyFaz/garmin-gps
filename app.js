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
  const url=URL.createObjectURL(new Blob(['S6 web 11 · UTC\n'+log.join('\n')],{type:'text/plain;charset=utf-8'}));
  el('export').href=url;
  setTimeout(()=>URL.revokeObjectURL(url),60000);
});
trace('Web 11 · Bluetooth '+(navigator.bluetooth?.requestDevice?'disponible':'indisponible'));
function typeErreur(e) {
  // Bluefy peut rejeter avec une chaîne. Ne pas enregistrer son contenu.
  const nom=e?.name;
  return ['NetworkError','NotFoundError','NotAllowedError','SecurityError','InvalidStateError',
    'NotSupportedError','AbortError','TypeError','Error'].includes(nom)?nom:'Erreur non précisée';
}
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
  const b=ancien||document.createElement('button');
  b.type='button';
  if(!ancien || verifie) b.textContent='Reconnecter · '+(device.name||'Appareil autorisé')+(verifie?' (service GPS détecté)':'');
  b.onclick=()=>{if(!session)demarrer(device);};
  autorises.set(cle,b);
  if(!ancien) el('connus').prepend(b);
}
async function connus(){
  if (!navigator.bluetooth?.getDevices) {trace('Liste des autorisations indisponible');return;}
  try {
    const appareils=await navigator.bluetooth.getDevices();
    trace('Appareils déjà autorisés pour cette page : '+appareils.length);
    if (!session) for (const device of appareils) proposer(device);
  } catch(e) {trace('Appareils autorisés · '+typeErreur(e));}
}
connus();
function etat(badge,titre,aide,classe='') {
  el('suivi').hidden=false;
  texte('suivi',titre+' · '+aide);
  texte('badge',badge);
  el('badge').className='badge '+classe;
  texte('titre',titre);
  texte('aide',aide);
}
function arreter(s,raison) {
  if (!s || session!==s) return;
  session=null;
  el('reprendre').hidden=true;
  trace('Arrêt · '+(raison||'manuel'));
  el('connus').hidden=false;
  clearInterval(s.timer);
  clearInterval(s.cadence);
  clearTimeout(s.limite);
  clearTimeout(s.reprise);
  if (s.watch!=null) navigator.geolocation.clearWatch(s.watch);
  if (s.verrou) s.verrou.release().catch(()=>{});
  s.fix=null;
  if (s.device) {
    try { s.device.removeEventListener('gattserverdisconnected',s.perte); }
    catch(e) { trace('Retrait écouteur · '+typeErreur(e)); }
    try { if (s.device.gatt?.connected) s.device.gatt.disconnect(); }
    catch(e) { trace('Fermeture Bluetooth · '+typeErreur(e)); }
  }
  el('recherche').disabled=false;
  el('action').className='';
  texte('action','Connecter ma S6');
  texte('montre','Non connectée');
  texte('gps','Inactif');
  texte('precision','—');
  texte('debit','—');
  texte('qualite','La précision affichée est celle de l’iPhone.');
  texte('delai','');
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
function debit(s) {
  const now=Date.now();
  s.envois=s.envois.filter(t=>now-t<10000);
  texte('debit',now-s.debut<10000?'Mesure…':(s.envois.length/10).toFixed(1).replace('.',',')+' Hz');
}
function perte(s) {
  if(session!==s)return;
  const tentative=Number(s.auto)||0, appareil=s.device;
  arreter(s,'Liaison perdue. Utilise Reconnecter pour reprendre le partage.');
  if(!appareil || tentative>=5)return;
  const secondes=[2,4,8,15,30][tentative];
  const attente=session={};
  el('connus').hidden=true;
  texte('action','Annuler la reconnexion');
  etat('Coupure','Reconnexion dans '+secondes+' s','Même S6 · essai '+(tentative+1)+'/5');
  trace('Coupure · reprise automatique '+(tentative+1)+'/5');
  attente.repartir=()=>{
    if(session!==attente)return;
    if(document.hidden){
      attente.suspendue=true;
      etat('Coupure','Reconnexion en attente','Reviens dans Bluefy pour reprendre.');
      return;
    }
    session=null;
    demarrer(appareil,tentative+1);
  };
  attente.limite=setTimeout(attente.repartir,secondes*1000);
}
async function envoyer(s) {
  if (session!==s || s.pause || s.occupe || !s.fix) return;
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
  s.limite=setTimeout(()=>perte(s),8000);
  try {
    await s.ecrire(paquet);
    if (session!==s) return;
    s.utc=seconde;
    s.confirme=Date.now();
    s.envois.push(s.confirme);
    debit(s);
    s.auto=false; s.pauses=0;
    if((s.nombre+1)%30===0)trace('Précision estimée ± '+Math.ceil(fix.coords.accuracy)+' m · '+s.envois.length+' confirmations sur 10 s');
    texte('delai','Dernier envoi confirmé il y a 0 s.');
    s.refus=0;
    texte('gps','Actif');
    texte('envois',++s.nombre);
    if (s.nombre===1 || s.nombre%60===0) trace('Écritures confirmées · '+s.nombre);
    texte('dernier',new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit',second:'2-digit'}));
    texte('diagnostic','Écriture Bluetooth confirmée · 20 octets. Vérifie la réception sur la montre.');
    etat('Connectée','Envois Bluetooth confirmés','Vérifie la distance sur ta S6 pour confirmer la réception GPS.','ok');
  } catch (e) {
    if (session!==s) return;
    const erreur=typeErreur(e);
    const message='Échec d’écriture '+(++s.refus)+'/6 · '+erreur;
    texte('diagnostic',message);
    trace(message);
    if (s.device.gatt.connected===false) {
      perte(s);
    } else if (s.refus>=6) {
      s.pause=true;
      s.demande=null;
      s.fix=null;
      if (s.watch!=null) navigator.geolocation.clearWatch(s.watch);
      s.watch=null;
      texte('gps','En pause');
      texte('debit','—');
      texte('delai','Envois suspendus.');
      texte('qualite','GPS suspendu.');
      texte('precision','—');
      el('reprendre').hidden=false;
      s.pauses=(s.pauses||0)+1;
      if(s.pauses<=8){
        const delai=Math.min(30,5*s.pauses);
        s.reprise=setTimeout(()=>reprendre(s),delai*1000);
        trace('Nouvel essai dans '+delai+' s');
        etat('Connectée','En attente de la montre','Lance Start Round. Reprise dans '+delai+' s ou touche Reprendre.','attention');
        return;
      }
      trace('Pause des envois · aucune déconnexion demandée');
      etat('Connectée','Envois en pause','Six écritures ont échoué. Lance Start Round puis touche Reprendre les envois. Si le refus persiste, conserve le jumelage.','attention');
    } else etat('Connectée','Envoi non confirmé',message+'. Nouvel essai automatique.','attention');
  } finally {clearTimeout(s.limite);s.occupe=false;}
}
async function demarrer(connu,auto=false) {
  if (session) return arreter(session);
  el('connus').hidden=true;
  const s=session={nombre:0,utc:0,essai:0,refus:0,auto,envois:[],filtre:S6.filtre()};
  el('recherche').disabled=true;
  el('action').className='stop';
  texte('action','Annuler');
  texte('envois','0');texte('dernier','—');
  texte('delai','Objectif de 1 envoi par seconde selon les mesures disponibles.');
  if(connu) etat('Connexion','Reconnexion demandée','Accès à la montre autorisée…');
  else etat('Connexion','Choisis ta S6','Sélectionne ta montre dans la liste Bluetooth.');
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
    if(connu?.id && navigator.bluetooth.getDevices){
      phase='actualisation';
      try {
        const liste=await Promise.race([navigator.bluetooth.getDevices(),
          new Promise(resolve=>setTimeout(()=>resolve([]),1500))]);
        if(session!==s)return;
        const actuel=liste.find(d=>d.id===connu.id);
        if(actuel && actuel.gatt && (!connu.gatt?.connected || auto)){
          connu=actuel;
          trace('Référence Bluetooth actualisée');
        }
      } catch(e){trace('Actualisation · '+typeErreur(e));}
    }
    const device=connu||await navigator.bluetooth.requestDevice(options);
    if (session!==s) return;
    trace('Sélection confirmée');
    proposer(device);
    s.device=device;
    s.perte=()=>perte(s);
    device.addEventListener('gattserverdisconnected',s.perte);
    phase='connexion';
    s.limite=setTimeout(()=>auto?perte(s):arreter(s,'Pas de réponse après 20 s à l’étape « '+phase+' ». Utilise Connecter ma S6 pour la sélectionner à nouveau.'),20000);
    texte('montre',device.name||'Appareil sélectionné');
    etat('Connexion','1/3 · Bluetooth','Ouverture de la liaison avec la S6…');
    const actif=!auto && device.gatt.connected===true;
    trace(actif?'Réutilisation de la liaison GATT':'Ouverture de la liaison GATT');
    const serveur=actif?device.gatt:await device.gatt.connect();
    if (session!==s) {if (session?.device!==device) serveur.disconnect();return;}
    phase='service GPS';
    trace('Connexion GATT établie');
    etat('Connexion','2/3 · Service GPS','Recherche du service sur la S6…');
    const service=await serveur.getPrimaryService(S6.service);
    if (session!==s) return;
    phase='caractéristique GPS';
    trace('Service GPS présent');
    etat('Connexion','3/3 · Canal GPS','Vérification du canal de position…');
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
    s.debut=Date.now();
    ecran(s);
    const optionsGPS={enableHighAccuracy:true,maximumAge:0,timeout:15000};
    function mesure(fix) {
      if (session!==s || s.pause || (s.fix && s.fix.timestamp>fix.timestamp)) return;
      const statut=S6.trame(fix,Date.now())?'GPS valide':fix.coords.altitude==null?'Altitude absente':'GPS hors limites';
      if(s.statut!==statut){trace(statut);s.statut=statut;}
      if(statut==='GPS valide' && Date.now()-fix.timestamp<=3500){
        const resultat=s.filtre(fix);
        if(resultat.ignore)return;
        if(resultat.saut){
          s.fix=null;
          trace('Saut de position écarté');
          texte('gps','En attente');
          texte('qualite','Déplacement inhabituel. Vérification à la prochaine mesure.');
          texte('precision','—');
          etat('Connectée','Position à confirmer','Envoi suspendu pour cette mesure.','attention');
          return;
        }
        fix=resultat.fix;
        texte('qualite',(resultat.lisse?'Position lissée':'Position directe')+
          (fix.coords.accuracy>8?' · Précision limitée, vérifie la distance.':' · Précision estimée par l’iPhone.'));
      } else texte('qualite','Mesure non transmise.');
      s.fix=fix;
      texte('precision',Number.isFinite(fix.coords.accuracy)?'± '+Math.ceil(fix.coords.accuracy)+' m':'—');
      envoyer(s);
    }
    function erreurGPS(e) {
      if (session!==s || s.pause) return;
      trace('Erreur GPS · '+e.code);
      s.fix=null;
      if (e.code===1) arreter(s,'Localisation refusée. Autorise la position précise dans les réglages de Bluefy.');
      else {texte('gps','Indisponible');etat('Connectée','Recherche GPS','Aucune mesure. Reste à ciel dégagé.','attention');}
    }
    s.relancer=()=>{
      s.dernierEssaiGPS=Date.now();
      s.watch=navigator.geolocation.watchPosition(mesure,erreurGPS,optionsGPS);
    };
    // Garder watchPosition actif. Ne jamais fabriquer une mesure entre deux fixes iOS.
    s.cadence=setInterval(()=>{
      if (session!==s || s.pause) return;
      debit(s);
      const age=s.confirme==null?null:Math.max(0,Math.floor((Date.now()-s.confirme)/1000));
      if(age!=null) texte('delai','Dernier envoi confirmé il y a '+age+' s.');
      if(s.fix && Date.now()-s.fix.timestamp>3500){
        texte('precision','—');
        texte('qualite','Dernière mesure trop ancienne. Attente du GPS.');
      }
      if (!navigator.geolocation.getCurrentPosition || s.demande ||
          (s.fix && Math.floor(s.fix.timestamp/1000)===Math.floor(Date.now()/1000))) return;
      const jeton=s.demande={};
      function fin(fix) {
        if (s.demande!==jeton) return;
        s.demande=null;
        if (fix) mesure(fix);
      }
      try {
        navigator.geolocation.getCurrentPosition(fin,()=>fin(),{...optionsGPS,timeout:950});
      } catch {fin();}
    },1000);
    s.timer=setInterval(()=>{
      if (session!==s || s.pause) return;
      envoyer(s);
      if ((!s.fix || Date.now()-s.fix.timestamp>15000) && Date.now()-s.dernierEssaiGPS>=16000) {
        s.dernierEssaiGPS=Date.now();
        s.fix=null;
        if (s.watch!=null) navigator.geolocation.clearWatch(s.watch);
        s.relancer();
      }
    },500);
    s.relancer();
  } catch(e) {
    if (session!==s) return;
    const erreur=typeErreur(e);
    trace(phase+' · '+erreur);
    if (phase==='sélection' && autorises.size) return arreter(s,'Aucune nouvelle sélection. Utilise le bouton Reconnecter de ta S6.');
    if (phase==='sélection' && erreur==='NotFoundError') return arreter(s,el('recherche').value==='ios'
      ? 'Aucune sélection. Le navigateur peut ne pas inclure les appareils déjà connectés à iOS.'
      : 'Aucun appareil choisi. Essaie la recherche par nom pendant la réactivation du Bluetooth de la montre.');
    if(auto && s.device && phase!=='localisation' && !['SecurityError','NotAllowedError'].includes(erreur))return perte(s);
    if(connu) el('recherche').value='relais';
    arreter(s,'Échec à l’étape « '+phase+' » ('+erreur+'). '+(connu?
      'Garde le jumelage. Choisis Relais S6-R puis Connecter ma S6 pour renouveler la sélection.':
      'Vérifie le Bluetooth et la présence du relais sur la S6.'));
  }
}
el('reprendre').addEventListener('click',()=>reprendre(session));
function reprendre(s) {
  if (!s?.pause || session!==s) return;
  clearTimeout(s.reprise);
  if (s.device.gatt.connected===false) return perte(s);
  s.pause=false;
  s.filtre=S6.filtre();
  s.debut=Date.now();
  s.envois=[];
  s.refus=0;
  s.statut=null;
  s.fix=null;
  el('reprendre').hidden=true;
  texte('gps','Recherche…');
  trace('Reprise · nouvelle mesure demandée');
  etat('Connectée','Recherche GPS','En attente d’une nouvelle position.');
  try { s.relancer(); } catch { arreter(s,'Localisation indisponible. Vérifie les autorisations.'); }
}
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden && session?.suspendue)return session.repartir();
  if (!document.hidden && !session) connus();
  if (!session?.ecrire || session.pause) return;
  session.fix=null;
  session.filtre=S6.filtre();
  session.demande=null;
  if (document.hidden) trace('Page masquée · relais sous réserve des mesures iOS');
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
