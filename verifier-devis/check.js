/* Contrôles d'un devis de travaux reçu par un particulier. Tout se passe dans le navigateur.
   OVC.check(texte, {lieu:'chez-moi'|'entreprise'|'distance', age:'plus'|'moins'}) -> [{id,st,t,d,ask}]
   st : ok (trouvé), ask (pas trouvé, à demander), warn (à vérifier). */
(function (root) {
  function norm(s) { return s.normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'").replace(/œ/g, 'oe').replace(/[ \t\u00a0\u202f]+/g, ' '); }
  function luhn(n) { if (!+n) return false; var s = 0; for (var i = 0; i < n.length; i++) { var d = +n[n.length - 1 - i]; if (i % 2) { d *= 2; if (d > 9) d -= 9; } s += d; } return s % 10 === 0; }
  function euro(s) { return parseFloat(s.replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); }
  function fmt(n) { return n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' €'; }
  var AMT = '(\\d{1,3}(?:[ .]\\d{3})+(?:[.,]\\d{2})?|\\d+(?:[.,]\\d{2})?)(?![\\d,.]*\\s*%)';
  // Montant qui suit un libellé, sur la même ligne ou au début de la suivante. null si absent ou ambigu.
  function amount(t, label) {
    var re = new RegExp('(?:' + label + ')[^\\d\\n]{0,40}\\n?[^\\d\\n]{0,12}' + AMT, 'g'), m, seen = [];
    while ((m = re.exec(t))) { var v = euro(m[1]); if (v > 0 && seen.indexOf(v) < 0) seen.push(v); }
    return seen.length === 1 ? seen[0] : null;
  }
  function ids(t) {
    var out = { ok: null, bad: null }, m, re = /(siret|siren|rcs|r\.c\.s|rm|rne)\b[^\d\n]{0,30}((?:\d[ .]?){8,13}\d)/g;
    while ((m = re.exec(t))) { var n = m[2].replace(/\D/g, ''); if (n.length > 9 && n.length < 14) n = n.slice(0, 9); if (n.length !== 9 && n.length !== 14) continue; if (luhn(n)) out.ok = out.ok || n.slice(0, 9); else out.bad = out.bad || n; }
    if (!out.ok && !out.bad) { re = /(?:^|[^\d])(\d{3} ?\d{3} ?\d{3} ?\d{5})(?!\d)/g; while ((m = re.exec(t))) { var k = m[1].replace(/\D/g, ''); if (luhn(k)) { out.ok = k.slice(0, 9); break; } } }
    return out;
  }
  function deposit(t) {
    var m = t.match(/(?:acompte|arrhes)[^%\n]{0,45}?(\d{1,3})(?:[.,]\d+)? ?%/) || t.match(/(\d{1,3})(?:[.,]\d+)? ?%[^%\n.]{0,35}(?:acompte|a la commande|a la signature)/);
    return m && +m[1] <= 100 ? +m[1] : null;
  }
  function check(text, o) {
    o = o || {}; var t = norm(text || ''), r = [], manual = !t.trim();
    function has(re) { return re.test(t); }
    function add(id, st, title, d, ask) { r.push({ id: id, st: st, t: title, d: d, ask: ask || '' }); }
    function want(id, re, title, okd, no, ask) { if (!manual && has(re)) add(id, 'ok', title, okd); else add(id, 'ask', title, no, ask); }

    var n = ids(t);
    if (n.ok) { add('siren', 'ok', 'Numéro SIREN', 'Numéro ' + n.ok + ' trouvé, et sa clé de contrôle est juste. Vérifiez que l’entreprise est bien active et que le nom correspond.'); r[r.length - 1].siren = n.ok; }
    else if (n.bad) add('siren', 'warn', 'Numéro SIREN', 'Le numéro ' + n.bad + ' ne passe pas la clé de contrôle : chiffre mal lu dans le PDF, ou erreur sur le devis.', 'Pouvez-vous me confirmer votre numéro SIRET ?');
    else add('siren', 'ask', 'Numéro SIREN ou SIRET', 'Il permet de vérifier que l’entreprise existe et qu’elle est active.', 'votre numéro SIRET');

    want('assurance', /decennale|assurance|assureur|rc pro/, 'Assurance de l’artisan', 'Une assurance est citée. Demandez l’attestation : elle doit couvrir vos travaux, à la date du chantier.', 'Le devis doit citer l’assurance professionnelle quand elle est obligatoire (la décennale pour les travaux concernés), l’assureur et la zone couverte.', 'votre attestation d’assurance (décennale si les travaux sont concernés), en cours de validité');
    want('detail', /\d ?(m2|ml|m3|m²|m³|unites?|u|h|heures?|forfaits?|ens|pces?|pieces?)\b|\bforfait\b|\bqte\b|\bquantite/, 'Détail des travaux', 'Des quantités ou des unités apparaissent. Relisez chaque ligne : marque, modèle, dimensions, dépose et évacuation.', 'Chaque prestation doit avoir une description, une quantité et un prix unitaire. Sans cela, deux devis ne se comparent pas.', 'le détail des prestations avec quantités et prix unitaires');
    want('dates', /(debut|demarrage|date|duree|delai|execution|realisation|livraison)[^\n]{0,30}(travaux|chantier|execution|intervention|pose|jours|semaines)|(travaux|chantier)[^\n]{0,30}(debut|duree|semaines?|jours)/, 'Début et durée du chantier', 'Une date ou une durée semble indiquée. Vérifiez qu’elle est précise.', 'Sans date ni durée écrites, un retard est bien plus difficile à contester.', 'la date de début et la durée estimée des travaux');
    want('validite', /valab|validite|valide (jusqu|pendant)/, 'Durée de validité de l’offre', 'Elle est indiquée : c’est le temps dont vous disposez pour comparer.', 'Elle dit jusqu’à quand le prix est tenu.', 'la durée de validité du devis');

    var ht = amount(t, 'total (?:general )?(?:net )?h\\.?t\\.?|montant (?:total )?h\\.?t\\.?'), ttc = amount(t, 'total (?:general )?(?:net )?t\\.?t\\.?c\\.?|montant (?:total )?t\\.?t\\.?c\\.?|net a payer'), tva = amount(t, 'total (?:de la )?t\\.?v\\.?a\\.?|montant (?:de la )?t\\.?v\\.?a\\.?');
    if (ht && ttc && ttc >= ht) {
      var tx = (ttc / ht - 1) * 100;
      if (tva && Math.abs(ht + tva - ttc) > 1) add('total', 'warn', 'Addition HT + TVA', fmt(ht) + ' + ' + fmt(tva) + ' ne donne pas ' + fmt(ttc) + '. Il peut y avoir une remise, une prime déduite ou une erreur.', 'Pouvez-vous m’expliquer le passage du total HT au total TTC ?');
      else if (tx > 20.1) add('total', 'warn', 'Addition HT + TVA', 'Entre ' + fmt(ht) + ' HT et ' + fmt(ttc) + ' TTC, l’écart est de ' + tx.toFixed(1).replace('.', ',') + ' %, plus que la TVA maximale de 20 %.', 'Pouvez-vous m’expliquer le passage du total HT au total TTC ?');
      else add('total', 'ok', 'Addition HT + TVA', fmt(ht) + ' HT et ' + fmt(ttc) + ' TTC : l’écart (' + tx.toFixed(1).replace('.', ',') + ' %) est compatible avec les taux de TVA.');
    } else if (!manual && has(/t\.?t\.?c/) && has(/\bh\.?t\b/)) add('total', 'warn', 'Totaux HT et TTC', 'Les totaux sont là, mais l’outil n’a pas pu les lire avec certitude. Refaites l’addition : HT + TVA = TTC.');
    else add('total', 'ask', 'Totaux HT, TVA et TTC', 'Le devis doit afficher les trois, avec le taux de TVA.', 'le total HT, le taux de TVA et le total TTC');

    var red = has(/(?:tva|taux)[^\n%]{0,25}(?:5[.,]50?|10(?:[.,]00?)?) ?%|(?:5[.,]50?|10(?:[.,]00?)?) ?%[^\n%]{0,15}tva/);
    if (red && o.age === 'moins') add('tva', 'warn', 'Taux de TVA', 'Un taux réduit apparaît, alors que votre logement a moins de 2 ans. Dans ce cas, le taux est en principe de 20 %.', 'Pouvez-vous vérifier le taux de TVA ? Mon logement est achevé depuis moins de 2 ans.');
    else if (red && has(/chaudiere[^\n]{0,40}(gaz|fioul)/) ) add('tva', 'warn', 'Taux de TVA', 'Un taux réduit et une chaudière gaz ou fioul apparaissent. Depuis le 1er mars 2025, sa fourniture et sa pose sont à 20 % en métropole. Si le devis prévoit seulement de la déposer, ce n’est pas le même cas.', 'Pouvez-vous me confirmer le taux de TVA appliqué ligne par ligne ?');
    else if (red) add('tva', 'ok', 'Taux de TVA', 'Un taux réduit apparaît. Il vaut pour un logement de plus de 2 ans, et vous devrez certifier que les conditions sont remplies.');
    else add('tva', 'warn', 'Taux de TVA', manual || !has(/20(?:[.,]00?)? ?%/) ? 'Regardez le taux appliqué. Pour rénover un logement de plus de 2 ans, il est souvent de 10 %, et de 5,5 % pour certains travaux d’économie d’énergie.' : 'Seul le taux de 20 % a été repéré. Pour rénover un logement de plus de 2 ans, un taux de 10 ou 5,5 % est souvent possible : cela vaut la question.', o.age === 'moins' ? '' : 'Mes travaux peuvent-ils bénéficier d’un taux de TVA réduit ?');

    var dep = deposit(t);
    if (dep !== null && dep > 30) add('acompte', 'warn', 'Acompte de ' + dep + ' %', 'L’usage dans le bâtiment est d’environ 30 %. La loi ne fixe pas de plafond général, donc cela se négocie. Ne payez pas la totalité avant la fin du chantier.', 'Pouvons-nous ramener l’acompte à 30 % et payer le reste selon l’avancement ?');
    else if (dep !== null) add('acompte', 'ok', 'Acompte de ' + dep + ' %', 'C’est dans l’usage du bâtiment (environ 30 %).');
    else want('acompte', /acompte|arrhes|conditions? de (paiement|reglement)|modalites? de (paiement|reglement)|echeancier/, 'Acompte et paiement', 'Les conditions de paiement sont citées. Vérifiez le montant demandé au départ : l’usage est d’environ 30 %.', 'Vous devez savoir combien payer, et quand. L’usage est d’environ 30 % au départ, le solde à la réception.', 'le montant de l’acompte et les dates de paiement');

    if (o.lieu === 'chez-moi') {
      want('retract', /retractation|retracter/, 'Droit de rétractation', 'Il est mentionné. Vérifiez que le formulaire de rétractation est joint.', 'Si vous signez chez vous en présence de l’artisan, vous avez en principe 14 jours pour changer d’avis, et le contrat doit vous le dire, formulaire joint. Une réparation urgente que vous avez demandée fait exception.', 'l’information sur mon droit de rétractation et le formulaire');
      add('jours7', 'warn', 'Aucun paiement pendant 7 jours', 'Pour un devis signé chez vous, l’artisan ne peut en principe recevoir aucun paiement avant la fin d’un délai de 7 jours, même un chèque à encaisser plus tard. Une réparation urgente fait exception.');
    }
    return r;
  }
  function message(list) {
    var ask = list.filter(function (x) { return x.st === 'ask' && x.ask; }), q = list.filter(function (x) { return x.st === 'warn' && x.ask; });
    if (!ask.length && !q.length) return '';
    var s = 'Bonjour,\n\nMerci pour votre devis. Avant de le signer, ';
    if (ask.length) s += 'pouvez-vous le compléter avec :\n' + ask.map(function (x) { return '- ' + x.ask; }).join('\n') + '\n';
    if (q.length) s += (ask.length ? '\nJ’ai aussi ' : 'j’ai ') + (q.length > 1 ? 'ces questions' : 'cette question') + ' :\n' + q.map(function (x) { return '- ' + x.ask; }).join('\n') + '\n';
    return s + '\nMerci d’avance,';
  }
  function brief(p) {
    return 'Bonjour,\n\nJe souhaite un devis pour : ' + p.objet + '.\n\nPour que je puisse comparer, merci de chiffrer séparément :\n' + p.lines.map(function (l) { return '- ' + l.l.replace(/ \(offerte?\)/, ''); }).join('\n') + '\n\nMerci d’indiquer les quantités, les marques, le taux de TVA, la date de début, la durée du chantier, l’acompte, et de joindre votre attestation d’assurance.\n\nAdresse du chantier : …\nDisponible pour une visite : …\n\nMerci,';
  }
  root.OVC = { check: check, message: message, brief: brief };
})(typeof window === 'undefined' ? module.exports : window);
