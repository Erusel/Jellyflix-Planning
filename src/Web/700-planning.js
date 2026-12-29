/* ============================================================
   JELLYFLIX PLANNING - séances entre amis (ex. Adventure Time tous les vendredis)
   - séances répétables : une fois, chaque semaine (un ou plusieurs jours), une semaine sur N,
     avec date de début / de fin, heure
   - durée calculée automatiquement à partir de la vraie durée des épisodes / films de chaque séance
     (+ pause facultative entre deux épisodes), ou durée fixe
   - nombre d'épisodes : fixe, ou « autant que le créneau le permet » (calculé séance par séance)
   - contenu : une série (on suit les épisodes dans l'ordre, N épisodes par séance),
     une liste à la carte (films / épisodes), ou une séance libre
   - séries et films HORS médiathèque : recherche sur TMDB / IMDb (via les fournisseurs du serveur,
     ou un lien / identifiant collé), épisodes récupérés sur TVmaze (gratuit) ou TMDB (clé facultative,
     titres en français) ; dès que le titre arrive dans la médiathèque, il devient jouable automatiquement
   - vue CALENDRIER (mois, clic sur un jour = ses séances) + vue liste + séances passées
   - épisode précis facultatif : « suivre les épisodes » ou « pas d'épisode précis » (Lancer = reprendre
     la série là où on en est), et « pas d'épisode précis ce jour-là » pour une seule date
   - « quel épisode on regarde » calculé automatiquement pour chaque séance à venir
     (mode auto : avance tout seul après chaque séance ; mode manuel : bouton « Séance faite »)
   - par date : annuler / rétablir, changer l'heure, le nombre d'épisodes, une note,
     « commencer cette séance à l'épisode X » (la suite se recale)
   - pour tout le monde : page Planning (à venir / passées), bloc « Au programme » sur l'accueil,
     rappel avant la séance, bouton Lancer (met tous les épisodes de la séance en file)
   - export .ics (Google Agenda, Outlook, téléphone)
   - fiche du film / de la série / de l'épisode en un clic (titre, bouton Fiche, chaque épisode de la séance)
   - suppression définitive d'une date (elle disparaît partout, le suivi des épisodes l'ignore), rétablissable
     depuis l'onglet Séances ; nettoyage des séances terminées
   - journal (admins) : qui a changé quoi et quand, noté par le serveur
   - accès (admins) : liste noire de profils privés de planning (ni page, ni bloc « Au programme », ni rappels ;
     le serveur refuse aussi de leur envoyer le planning)
   - modifiable par les administrateurs : page Planning, menu du tableau de bord
   Stockage : sur le serveur, par le plugin Jellyflix Planning (/Jellyflix/Planning) :
   lisible par les utilisateurs connectés, modifiable par les admins. Un ancien planning rangé
   dans la « mention de connexion » est déplacé tout seul à la première visite d'un admin.
   Jellyfin 10.11 à 12.3.
   ============================================================ */
(function () {
  "use strict";

  /* ---------- Utilitaires ---------- */
  function api() { return window.ApiClient; }
  function uid() { var a = api(); return a && a.getCurrentUserId && a.getCurrentUserId(); }
  function esc(t) { var d = document.createElement("div"); d.textContent = t == null ? "" : String(t); return d.innerHTML; }
  function escA(t) { return esc(t).replace(/"/g, "&quot;"); }
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function getJ(path, q) { var a = api(); return a.getJSON(a.getUrl(path, q || {})); }
  function send(type, path, q, body, json) {
    var a = api(), o = { type: type, url: a.getUrl(path, q || {}) };
    if (body !== undefined) { o.data = JSON.stringify(body); o.contentType = "application/json"; }
    if (json) o.dataType = "json";
    return a.ajax(o);
  }
  function errMsg(e) { return !e ? "erreur" : e.status ? "HTTP " + e.status : (e.message || String(e)); }
  function b64enc(s) { return btoa(unescape(encodeURIComponent(s))); }
  function b64dec(s) { return decodeURIComponent(escape(atob(s))); }
  function newId() { return "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ---------- Dates ---------- */
  var JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  var JOURS_C = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
  var MOIS = ["janv.", "f\u00e9vr.", "mars", "avr.", "mai", "juin", "juil.", "ao\u00fbt", "sept.", "oct.", "nov.", "d\u00e9c."];
  var ICS_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  function dkey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function pkey(k) { var p = String(k).split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function atTime(k, hm) { var d = pkey(k), t = (hm || "20:00").split(":"); d.setHours(+t[0] || 0, +t[1] || 0, 0, 0); return d; }
  function monday(d) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; }
  function weeksBetween(a, b) { return Math.round((monday(b) - monday(a)) / 6048e5); }
  function hm(d) { return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function dayLabel(d) {
    var today = dkey(new Date()), k = dkey(d);
    if (k === today) return d.getHours() >= 18 ? "Ce soir" : "Aujourd\u2019hui";
    if (k === dkey(addDays(new Date(), 1))) return "Demain";
    if (k === dkey(addDays(new Date(), -1))) return "Hier";
    var s = JOURS[d.getDay()] + " " + d.getDate() + " " + MOIS[d.getMonth()];
    if (d.getFullYear() !== new Date().getFullYear()) s += " " + d.getFullYear();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function untilLabel(ms) {
    var m = Math.round(ms / 60000);
    if (m < 60) return "dans " + m + " min";
    var h = Math.round(m / 60);
    if (h < 24) return "dans " + h + " h";
    var j = Math.round(h / 24);
    return "dans " + j + " jour" + (j > 1 ? "s" : "");
  }

  /* ---------- Stockage : plugin Jellyflix Planning (/Jellyflix/Planning) ---------- */
  var plan = { v: 1, events: [] }, planP = null, planT = 0, loaded = false, planVer = 0, planJson = "";
  // denied : ce profil est sur la liste noire du planning (le serveur répond 403)
  var denied = false;
  function setDenied(v) {
    if (denied === v) return;
    denied = v;
    planVer++;
    document.documentElement.classList.toggle("nfpl-denied", v);
  }
  function setPlan(d) {
    var j = JSON.stringify(d);
    if (j !== planJson) { planJson = j; planVer++; }
    plan = d;
  }
  function valid(d) { return d && Array.isArray(d.events) ? d : { v: 1, events: [] }; }

  // Ancien emplacement : commentaire invisible dans la « mention de connexion » (Branding).
  // Lu tant que le serveur n'a pas encore de planning, puis déplacé par le premier admin qui passe.
  var RE = /\n?<!--\s*JELLYFLIX-PLANNING:([A-Za-z0-9+/=]*)\s*-->/g;
  function parse(s) {
    RE.lastIndex = 0;
    var m = RE.exec(s || "");
    RE.lastIndex = 0;
    if (!m) return { v: 1, events: [] };
    try {
      var d = JSON.parse(b64dec(m[1]));
      if (!d || !Array.isArray(d.events)) return { v: 1, events: [] };
      return d;
    } catch (e) { return { v: 1, events: [] }; }
  }

  var migP = null;
  function migrate() {
    if (!migP) migP = checkAdmin().then(function (ad) {
      if (!ad) return;
      return getJ("System/Configuration/branding").then(function (cfg) {
        var d = parse(cfg.LoginDisclaimer);
        if (!d.events.length) return;
        // migrate=true : le serveur n'écrase jamais un planning déjà enregistré
        return send("POST", "Jellyflix/Planning", { migrate: true }, d).then(function () {
          return getJ("Jellyflix/Planning", { nfpl: Date.now() });
        }).then(function (r) {
          if (!r || !r.exists) return;
          cfg.LoginDisclaimer = (cfg.LoginDisclaimer || "").replace(RE, "").replace(/\s+$/, "");
          RE.lastIndex = 0;
          return send("POST", "System/Configuration/branding", null, cfg);
        });
      });
    }).catch(function (e) { migP = null; console.warn("[Jellyflix planning] migration", e); });
    return migP;
  }

  function fetchPlan() {
    return getJ("Jellyflix/Planning", { nfpl: Date.now() }).then(function (r) {
      setDenied(false);
      if (r && r.exists) return valid(r.plan);
      return getJ("Branding/Configuration", { nfpl: Date.now() }).then(function (cfg) {
        var d = parse(cfg && cfg.LoginDisclaimer);
        if (!d.events.length) return d;
        return migrate().then(function () { return d; }, function () { return d; });
      });
    }, function (e) {
      if (e && e.status === 403) { setDenied(true); return { v: 1, events: [] }; }
      throw e;
    });
  }

  function loadPlan(force) {
    if (!force && planP && Date.now() - planT < 120000) return planP;
    planT = Date.now();
    planP = fetchPlan().then(function (d) {
      setPlan(d);
      loaded = true;
      return plan;
    }).catch(function () { loaded = true; return plan; });
    return planP;
  }

  // relit le planning à jour, applique la modification, enregistre (admins).
  // note : la modification en clair, pour le journal (le serveur ajoute qui et quand)
  function savePlan(mut, note) {
    return fetchPlan().then(function (d) {
      if (mut(d) === false) return d;
      return send("POST", "Jellyflix/Planning", note ? { note: String(note).slice(0, 380) } : null, d).then(function () {
        journalDirty = true;
        setPlan(d); planP = Promise.resolve(d); planT = Date.now();
        refreshAll();
        return d;
      });
    });
  }

  var journalDirty = true;
  function dateTxt(k) { return dayLabel(pkey(k)).toLowerCase(); }
  function noteFor(ev, what, k) { return what + " : « " + titleOf(ev) + " »" + (k ? " (" + dateTxt(k) + ")" : ""); }

  /* ---------- Administrateur ? ---------- */
  var adminP = null, adminUid = null, isAdmin = false;
  function checkAdmin() {
    var a = api(), u = uid();
    if (!a || !u) return Promise.resolve(false);
    if (adminP && adminUid === u) return adminP;
    adminUid = u;
    adminP = Promise.resolve(a.getCurrentUser ? a.getCurrentUser() : getJ("Users/" + u)).then(function (usr) {
      isAdmin = !!(usr && usr.Policy && usr.Policy.IsAdministrator);
      return isAdmin;
    }).catch(function () { adminP = null; return false; });
    return adminP;
  }

  /* ---------- Récurrence ---------- */
  function ovOf(ev, k) { return (ev.ov && ev.ov[k]) || null; }
  function perOf(ev, k) { var o = ovOf(ev, k); return Math.max(1, (o && o.per) || ev.per || 1); }

  function isDel(ev, k) { return !!(ev.ov && ev.ov[k] && ev.ov[k].del); }
  // jours (clés AAAA-MM-JJ) où la séance a lieu, dans [fromKey, toKey) ; les dates supprimées n'existent plus
  function occKeys(ev, fromKey, toKey) {
    return occKeysAll(ev, fromKey, toKey).filter(function (k) { return !isDel(ev, k); });
  }
  function occKeysAll(ev, fromKey, toKey) {
    var r = ev.rec || {}, out = [];
    if (r.type === "once") {
      if (r.date && r.date >= fromKey && r.date < toKey) out.push(r.date);
      return out;
    }
    var start = r.start || r.date || dkey(new Date());
    var from = fromKey > start ? fromKey : start;
    var to = r.until && r.until < toKey ? dkey(addDays(pkey(r.until), 1)) : toKey;
    var days = r.days && r.days.length ? r.days : [pkey(start).getDay()];
    var every = Math.max(1, r.every || 1), s0 = pkey(start);
    var d = pkey(from), n = 0;
    while (dkey(d) < to && n++ < 3000) {
      if (days.indexOf(d.getDay()) >= 0 && ((weeksBetween(s0, d) % every) + every) % every === 0) out.push(dkey(d));
      d = addDays(d, 1);
    }
    return out;
  }

  // cheap = durée enregistrée (évite un calcul circulaire)
  function occObj(ev, k, cheap) {
    var o = ovOf(ev, k);
    var start = atTime(k, (o && o.time) || ev.time);
    var mins = cheap ? (ev.dur || 120) : sessionMin(ev, k);
    return { ev: ev, key: k, start: start, end: new Date(start.getTime() + mins * 60000), mins: mins, ov: o,
      cancelled: !!(o && (o.cancel || o.hide)), hidden: !!(o && o.hide) };
  }

  function occurrences(ev, fromD, toD) {
    return occKeys(ev, dkey(addDays(fromD, -1)), dkey(addDays(toD, 1))).map(function (k) { return occObj(ev, k); })
      .filter(function (o) { return o.end > fromD && o.start < toD; });
  }

  function firstKey(ev) {
    var r = ev.rec || {};
    return r.type === "once" ? r.date : (occKeys(ev, r.start || dkey(new Date()), dkey(addDays(new Date(), 800)))[0] || r.start);
  }
  function delCount(ev) { return Object.keys(ev.ov || {}).filter(function (k) { return ev.ov[k] && ev.ov[k].del; }).length; }
  // séance terminée : date unique passée, ou date de fin passée
  function isOver(ev) {
    var r = ev.rec || {}, today = dkey(new Date());
    if (r.type === "once") return !!r.date && r.date < today;
    return !!r.until && r.until < today;
  }

  // prochaine séance non annulée pas encore terminée
  function nextUpcomingKey(ev) {
    var now = new Date(), list = occKeys(ev, dkey(addDays(now, -1)), dkey(addDays(now, 800)));
    for (var i = 0; i < list.length; i++) {
      var o = occObj(ev, list[i], true);
      if (!o.cancelled && o.end > now) return list[i];
    }
    return list.length ? list[list.length - 1] : firstKey(ev);
  }

  function anchorKey(ev) {
    if (ev.auto === false) return nextUpcomingKey(ev);
    return (ev.anchor && ev.anchor.date) || firstKey(ev);
  }

  /* ---------- Contenu (épisodes de la série / liste) ---------- */
  var listCache = {}, matchCache = {};

  function libEpisodes(id, specials) {
    return getJ("Shows/" + id + "/Episodes", { UserId: uid(), Fields: "Overview", ImageTypeLimit: 1, EnableImageTypes: "Primary" })
      .then(function (r) { return (r.Items || []).filter(function (e) { return specials || e.ParentIndexNumber !== 0; }); })
      .catch(function () { return []; });
  }

  // un titre TMDB / IMDb est-il (maintenant) dans la médiathèque ?
  function libMatch(x, type) {
    var ck = type + ":" + (x.tmdb || "") + ":" + (x.imdb || "") + ":" + (x.tvdb || "") + ":" + x.name;
    if (matchCache[ck] && Date.now() - matchCache[ck].t < 600000) return matchCache[ck].p;
    var p = getJ("Users/" + uid() + "/Items", { SearchTerm: x.name, IncludeItemTypes: type, Recursive: true, Fields: "ProviderIds,ProductionYear", Limit: 25 })
      .then(function (r) {
        var items = r.Items || [], hit = null;
        items.forEach(function (it) {
          var q = it.ProviderIds || {};
          if (!hit && ((x.tmdb && String(q.Tmdb) === String(x.tmdb)) || (x.imdb && q.Imdb === x.imdb) || (x.tvdb && String(q.Tvdb) === String(x.tvdb)))) hit = it;
        });
        if (!hit && !x.tmdb && !x.imdb && !x.tvdb) {
          hit = items.filter(function (it) { return it.Name === x.name && (!x.year || it.ProductionYear === x.year); })[0] || null;
        }
        return hit;
      }).catch(function () { return null; });
    matchCache[ck] = { t: Date.now(), p: p };
    return p;
  }

  function extEntries(ext, specials) {
    return (ext.eps || []).filter(function (x) { return specials || x[0] !== 0; }).map(function (x) {
      return { Id: "x:" + x[0] + ":" + x[1], Name: x[2] || ("\u00c9pisode " + x[1]), Type: "Episode", ParentIndexNumber: x[0], IndexNumber: x[1], PremiereDate: x[3] || "",
        ext: true, _rt: x[4] || ext.rt || 0 };
    });
  }

  /* ---------- Durées : calculées à partir des vrais épisodes / films ---------- */
  function avgRt(list) {
    if (!list) return 0;
    if (list._avg != null) return list._avg;
    var t = 0, n = 0;
    list.forEach(function (e) { var r = e.RunTimeTicks ? e.RunTimeTicks / 6e8 : e._rt; if (r > 0) { t += r; n++; } });
    try { Object.defineProperty(list, "_avg", { value: n ? t / n : 0, configurable: true }); } catch (x) {}
    return n ? t / n : 0;
  }
  function rtMin(e, list) {
    var r = e && (e.RunTimeTicks ? e.RunTimeTicks / 6e8 : e._rt);
    return r > 0 ? r : (avgRt(list) || (e && e.Type === "Movie" ? 110 : 25));
  }
  function ceil5(m) { return Math.max(15, Math.ceil(m / 5) * 5); }
  function fmtDur(m) { m = Math.round(m); var h = Math.floor(m / 60), r = m % 60; return h ? h + " h" + (r ? " " + pad(r) : "") : r + " min"; }
  function durAuto(ev) { return ev.kind !== "free" && ev.durMode !== "fixed" && ev.epMode !== "fit"; }

  // nombre d'éléments de la séance qui commence à l'index idx
  function perAt(ev, list, idx, k) {
    var o = ovOf(ev, k);
    if (o && o.per) return Math.max(1, o.per);
    if (ev.epMode === "fit" && list && list.length) {
      var cap = ev.dur || 120, t = 0, n = 0;
      for (var i = Math.max(0, idx); i < list.length; i++) {
        var r = rtMin(list[i], list) + (n ? (ev.pause || 0) : 0);
        if (n > 0 && t + r > cap + 3) break;
        t += r; n++;
      }
      return Math.max(1, n);
    }
    return Math.max(1, ev.per || 1);
  }
  // même chose en remontant le temps (séances passées)
  function perBack(ev, list, idx, k) {
    var o = ovOf(ev, k);
    if (o && o.per) return Math.max(1, o.per);
    if (ev.epMode === "fit" && list && list.length) {
      var cap = ev.dur || 120, t = 0, n = 0;
      for (var i = Math.min(idx, list.length) - 1; i >= 0; i--) {
        var r = rtMin(list[i], list) + (n ? (ev.pause || 0) : 0);
        if (n > 0 && t + r > cap + 3) break;
        t += r; n++;
      }
      return Math.max(1, n);
    }
    return Math.max(1, ev.per || 1);
  }

  // durée d'une séance (minutes) à partir de ses vrais épisodes
  function sessionMinWith(ev, list, k) {
    if (!durAuto(ev) || !list || !list.length) return ev.dur || 120;
    if (isFreeEp(ev, k)) return ceil5(avgRt(list) * Math.max(1, ev.per || 1) + (ev.pause || 0) * Math.max(0, (ev.per || 1) - 1)) || (ev.dur || 120);
    var en = sessionEntries(ev, list, k);
    if (!en.length) return ev.dur || 120;
    var t = 0;
    en.forEach(function (e) { t += rtMin(e, list); });
    return ceil5(t + (ev.pause || 0) * (en.length - 1));
  }
  var resolved = {}, resolvedSig = {}, durVer = 0, durT = null;
  function sessionMin(ev, k) { return sessionMinWith(ev, ev.id ? resolved[ev.id] : null, k); }

  function contentList(ev) {
    return contentListRaw(ev).then(function (list) {
      if (ev.id) {
        var sig = (ev.specials ? "sp" : "") + list.length + ":" + list.map(function (e) { return e.Id + "/" + (e.RunTimeTicks || e._rt || 0); }).join(",");
        resolved[ev.id] = list;
        if (resolvedSig[ev.id] !== sig) {
          resolvedSig[ev.id] = sig;
          durVer++;
          clearTimeout(durT);
          durT = setTimeout(function () { render(); }, 60);
        }
      }
      return list;
    });
  }

  function contentListRaw(ev) {
    var sp = !!ev.specials;
    if (ev.kind === "series" && (ev.seriesId || ev.ext)) {
      var x = ev.ext || {};
      var ck = (ev.seriesId || "x:" + (x.tmdb || x.imdb || x.tvdb || x.name) + ":" + (x.fetched || "") + ":" + (x.eps || []).length) + (sp ? ":sp" : "");
      if (!listCache[ck] || Date.now() - listCache[ck].t > 300000) {
        var p = ev.seriesId ? libEpisodes(ev.seriesId, sp).then(function (l) { return { list: l }; }) :
          libMatch(x, "Series").then(function (m) {
            if (!m) return { list: extEntries(x, sp) };
            return libEpisodes(m.Id, sp).then(function (l) { return l.length ? { list: l, lib: m.Id } : { list: extEntries(x, sp) }; });
          });
        listCache[ck] = { t: Date.now(), p: p };
      }
      return listCache[ck].p.then(function (r) { if (r.lib) ev._lib = r.lib; return r.list; });
    }
    if (ev.kind === "list") {
      var items = ev.items || [], libIds = items.filter(function (it) { return !it.ext; }).map(function (it) { return it.id; });
      var ck2 = "l:" + items.map(function (it) { return it.id; }).join(",");
      if (!listCache[ck2] || Date.now() - listCache[ck2].t > 300000) {
        var fullP = libIds.length ? getJ("Users/" + uid() + "/Items", { Ids: libIds.join(","), Fields: "ProviderIds" }).then(function (r) {
          var m = {};
          (r.Items || []).forEach(function (x) { m[x.Id] = x; });
          return m;
        }).catch(function () { return {}; }) : Promise.resolve({});
        listCache[ck2] = { t: Date.now(), p: fullP.then(function (m) {
          return Promise.all(items.map(function (it) {
            if (!it.ext) {
              var f = m[it.id] || {};
              return { Id: it.id, Name: it.name, Type: it.type, SeriesName: it.series, RunTimeTicks: f.RunTimeTicks, UserData: f.UserData,
                ParentIndexNumber: f.ParentIndexNumber, IndexNumber: f.IndexNumber };
            }
            return libMatch(it, "Movie").then(function (mm) {
              return mm ? { Id: mm.Id, Name: mm.Name, Type: "Movie", _xid: it.id, RunTimeTicks: mm.RunTimeTicks, UserData: mm.UserData } :
                { Id: it.id, Name: it.name + (it.year ? " (" + it.year + ")" : ""), Type: "Movie", ext: true, _xid: it.id, _rt: it.rt || 0 };
            });
          }));
        }).then(function (l) { return { list: l }; }) };
      }
      return listCache[ck2].p.then(function (r) { return r.list; });
    }
    return Promise.resolve([]);
  }

  function baseIndex(ev, list) {
    var a = ev.anchor || {}, i;
    if (a.id) for (i = 0; i < list.length; i++) if (list[i].Id === a.id || list[i]._xid === a.id) return i;
    if (a.s != null && a.e != null) for (i = 0; i < list.length; i++) if ((list[i].ParentIndexNumber || 0) === a.s && list[i].IndexNumber === a.e) return i;
    return Math.max(0, a.idx || 0);
  }

  // point de départ « épisode X » (id + saison/épisode, pour survivre au passage dans la médiathèque)
  function anchorFor(entry, idx, date) {
    var a = { id: entry ? (entry._xid || entry.Id) : null, idx: idx };
    if (entry && entry.Type === "Episode" && entry.IndexNumber != null) { a.s = entry.ParentIndexNumber || 0; a.e = entry.IndexNumber; }
    if (date) a.date = date;
    return a;
  }

  /* ---------- Hors médiathèque : TMDB (clé facultative) ou TVmaze (gratuit, sans clé) ---------- */
  var langP = null;
  function metaLang() {
    if (!langP) langP = getJ("System/Configuration").then(function (c) {
      return (c.PreferredMetadataLanguage || "fr").toLowerCase() + "-" + (c.MetadataCountryCode || "FR").toUpperCase();
    }).catch(function () { return "fr-FR"; });
    return langP;
  }
  function tmdbKey() { return lsGet("nf_tmdb_key", "").trim(); }
  function tmdbGet(path, q) {
    var key = tmdbKey(), bearer = key.length > 60;
    var qs = Object.keys(q || {}).map(function (k) { return k + "=" + encodeURIComponent(q[k]); }).join("&");
    var url = "https://api.themoviedb.org/3/" + path + "?" + (bearer ? "" : "api_key=" + encodeURIComponent(key) + "&") + qs;
    return fetch(url, bearer ? { headers: { Authorization: "Bearer " + key } } : undefined).then(function (r) { if (!r.ok) throw r; return r.json(); });
  }
  function tvmaze(path) { return fetch("https://api.tvmaze.com/" + path).then(function (r) { if (!r.ok) throw r; return r.json(); }); }
  var PLACEHOLDER = /^(\u00e9pisode|episode|folge|episodio|\u00e9p\.?|ep\.?)\s*\d+$/i;

  function fetchTmdb(ext) {
    var idP = ext.tmdb ? Promise.resolve(ext.tmdb) :
      ext.imdb ? tmdbGet("find/" + ext.imdb, { external_source: "imdb_id" }).then(function (r) { return ((r.tv_results || [])[0] || {}).id; }) :
      ext.tvdb ? tmdbGet("find/" + ext.tvdb, { external_source: "tvdb_id" }).then(function (r) { return ((r.tv_results || [])[0] || {}).id; }) :
      Promise.resolve(null);
    return Promise.all([idP, metaLang()]).then(function (v) {
      var id = v[0], lang = v[1];
      if (!id) throw new Error("introuvable sur TMDB");
      ext.tmdb = String(id);
      return tmdbGet("tv/" + id, { language: lang }).then(function (tv) {
        if (tv.backdrop_path) ext.backdrop = "https://image.tmdb.org/t/p/w780" + tv.backdrop_path;
        if (tv.episode_run_time && tv.episode_run_time[0]) ext.rt = tv.episode_run_time[0];
        if (tv.poster_path && !ext.poster) ext.poster = "https://image.tmdb.org/t/p/w342" + tv.poster_path;
        return Promise.all((tv.seasons || []).map(function (season) {
          var n = season.season_number;
          return Promise.all([
            tmdbGet("tv/" + id + "/season/" + n, { language: lang }),
            lang.indexOf("en") === 0 ? null : tmdbGet("tv/" + id + "/season/" + n, { language: "en-US" }).catch(function () { return null; })
          ]).then(function (r) {
            var en = {};
            ((r[1] && r[1].episodes) || []).forEach(function (e) { en[e.episode_number] = e.name; });
            return (r[0].episodes || []).map(function (e) {
              var name = (e.name || "").trim();
              // pas de traduction ? on prend le titre anglais
              if ((!name || PLACEHOLDER.test(name)) && en[e.episode_number] && !PLACEHOLDER.test(en[e.episode_number])) name = en[e.episode_number];
              return [n, e.episode_number, name, e.air_date || "", e.runtime || 0];
            });
          }).catch(function () { return []; });
        }));
      }).then(function (all) { return { eps: [].concat.apply([], all), src: "tmdb" }; });
    });
  }

  function fetchTvmaze(ext) {
    function no() { return Promise.reject(new Error("x")); }
    return (ext.imdb ? tvmaze("lookup/shows?imdb=" + ext.imdb) : no())
      .catch(function () { return ext.tvdb ? tvmaze("lookup/shows?thetvdb=" + ext.tvdb) : no(); })
      .catch(function () { return tvmaze("singlesearch/shows?q=" + encodeURIComponent(ext.name)); })
      .then(function (show) {
        ext.tvmaze = show.id;
        if (!ext.poster && show.image) ext.poster = show.image.original || show.image.medium || "";
        if (show.averageRuntime || show.runtime) ext.rt = show.averageRuntime || show.runtime;
        if (!ext.imdb && show.externals && show.externals.imdb) ext.imdb = show.externals.imdb;
        return Promise.all([tvmaze("shows/" + show.id + "/episodes?specials=1"), tvmaze("shows/" + show.id + "/images").catch(function () { return []; })]);
      }).then(function (r) {
        var bgs = (r[1] || []).filter(function (im) { return im.type === "background"; });
        if (bgs.length && !ext.backdrop) ext.backdrop = ((bgs[0].resolutions || {}).original || (bgs[0].resolutions || {}).medium || {}).url || "";
        var sp = 0;
        return {
          eps: (r[0] || []).map(function (e) {
            var special = e.number == null || /special/.test(e.type || "");
            return special ? [0, ++sp, e.name || "", e.airdate || "", e.runtime || 0] : [e.season, e.number, e.name || "", e.airdate || "", e.runtime || 0];
          }), src: "tvmaze"
        };
      });
  }

  function fetchExtEpisodes(ext) {
    var p = tmdbKey() ? fetchTmdb(ext).catch(function () { return fetchTvmaze(ext); }) : fetchTvmaze(ext);
    return p.then(function (r) {
      ext.eps = r.eps.map(function (x) { return [x[0], x[1], String(x[2] || "").slice(0, 90), x[3] || "", x[4] || 0]; }).sort(function (a, b) {
        if ((a[0] === 0) !== (b[0] === 0)) return a[0] === 0 ? 1 : -1;
        return a[0] - b[0] || a[1] - b[1];
      });
      ext.src = r.src;
      ext.fetched = dkey(new Date());
      return ext;
    });
  }

  function extUrl(x, kind) {
    if (x.tmdb) return "https://www.themoviedb.org/" + (kind === "Movie" ? "movie" : "tv") + "/" + x.tmdb;
    if (x.imdb) return "https://www.imdb.com/title/" + x.imdb + "/";
    if (x.tvmaze) return "https://www.tvmaze.com/shows/" + x.tvmaze;
    return "https://www.themoviedb.org/search?query=" + encodeURIComponent(x.name || "");
  }
  function extOf(ev) { return ev.kind === "series" && !ev.seriesId && ev.ext ? ev.ext : null; }
  function extInfo(x) {
    return "\ud83c\udf10 Hors m\u00e9diath\u00e8que \u00b7 " + (x.eps ? x.eps.length + " \u00e9pisodes (" + (x.src === "tmdb" ? "TMDB" : "TVmaze") + ", mis \u00e0 jour le " +
      (x.fetched ? dayLabel(pkey(x.fetched)).toLowerCase() : "?") + ")" : "chargement des \u00e9pisodes\u2026");
  }

  // index du premier élément regardé à la séance du jour k
  function startIndex(ev, list, k) {
    var base = baseIndex(ev, list), aK = anchorKey(ev);
    if (!aK || k === aK) return base;
    var idx = base, keys;
    if (k > aK) {
      keys = occKeys(ev, aK, k);
      keys.forEach(function (x) { var o = ovOf(ev, x) || {}; if (!o.cancel && !o.hide && !o.free) idx += perAt(ev, list, idx, x); });
    } else {
      keys = occKeys(ev, k, aK).reverse();
      keys.forEach(function (x) { var o = ovOf(ev, x) || {}; if (!o.cancel && !o.hide && !o.free) idx -= perBack(ev, list, idx, x); });
    }
    return idx;
  }

  function tracks(ev) { return ev.kind === "list" || (ev.kind === "series" && ev.track !== false); }
  // pas d'épisode imposé : la séance entière (track = false) ou seulement ce jour-là (ov.free)
  function isFreeEp(ev, k) { return ev.kind !== "free" && (!tracks(ev) || !!(ovOf(ev, k) || {}).free); }

  function nextUpId(sid) {
    return getJ("Shows/NextUp", { SeriesId: sid, UserId: uid(), Limit: 1 }).then(function (r) {
      if (r.Items && r.Items[0]) return r.Items[0].Id;
      return getJ("Shows/" + sid + "/Episodes", { UserId: uid(), Limit: 1 }).then(function (r2) { return r2.Items && r2.Items[0] ? r2.Items[0].Id : null; });
    }).catch(function () { return null; });
  }

  function sessionEntries(ev, list, k) {
    if (ev.kind === "free" || isFreeEp(ev, k)) return [];
    var s = startIndex(ev, list, k), n = perAt(ev, list, s, k), out = [];
    for (var i = s; i < s + n; i++) if (i >= 0 && i < list.length) out.push(list[i]);
    return out;
  }

  function entryLabel(e) {
    if (!e) return "";
    if (e.Type === "Episode" && e.IndexNumber != null) {
      return "S" + pad(e.ParentIndexNumber || 0) + "E" + pad(e.IndexNumber) + " \u00b7 " + (e.Name || "");
    }
    return (e.SeriesName ? e.SeriesName + " \u00b7 " : "") + (e.Name || "");
  }

  function recLabel(ev) {
    var r = ev.rec || {}, t = " \u00e0 " + (ev.time || "20:00");
    if (r.type === "once") return "Le " + dayLabel(pkey(r.date)).toLowerCase() + t;
    var days = (r.days && r.days.length ? r.days : [pkey(r.start || dkey(new Date())).getDay()]).slice().sort(function (a, b) {
      return ((a + 6) % 7) - ((b + 6) % 7);
    }).map(function (x) { return JOURS[x]; });
    var dl = days.length > 1 ? days.slice(0, -1).join(", ") + " et " + days[days.length - 1] : days[0];
    var every = r.every || 1;
    var s = every === 1 ? (days.length > 1 ? "Chaque " + dl : "Tous les " + dl + "s") :
      every === 2 ? "Un " + dl + " sur deux" : "Toutes les " + every + " semaines (" + dl + ")";
    if (r.until) s += ", jusqu\u2019au " + dayLabel(pkey(r.until)).toLowerCase();
    return s + t;
  }

  function titleOf(ev) { return ev.title || ev.seriesName || ((ev.items || [])[0] || {}).name || "S\u00e9ance"; }
  // « jf:Items/…/Images/… » = image hébergée sur le serveur Jellyfin (adresse résolue sur chaque appareil)
  function resolveImg(s, maxW) {
    if (!s) return "";
    if (s.indexOf("jf:") !== 0) return s;
    var a = api(), path = s.slice(3);
    if (maxW) path += (path.indexOf("?") >= 0 ? "&" : "?") + "maxWidth=" + maxW;
    return a.getUrl(path);
  }

  function visuals(ev) {
    var v = baseVisuals(ev), im = ev.img || {};
    if (im.bg) v.bg = resolveImg(im.bg, 1600);
    if (im.poster) v.poster = resolveImg(im.poster, 400);
    if (im.logo) v.logo = resolveImg(im.logo, 600);
    if (im.bg && !v.poster) v.poster = resolveImg(im.bg, 400);
    return v;
  }

  function baseVisuals(ev) {
    var a = api();
    var id = ev.seriesId || ev._lib || (ev.kind === "list" && ev.items && ev.items[0] && !ev.items[0].ext ? (ev.items[0].sid || ev.items[0].id) : null);
    if (id) return { bg: a.getImageUrl(id, { type: "Backdrop", maxWidth: 1280 }), logo: a.getImageUrl(id, { type: "Logo", maxWidth: 500 }),
      poster: a.getImageUrl(id, { type: "Primary", maxHeight: 240 }) };
    var x = ev.ext || (ev.items && ev.items[0]) || {};
    return { bg: x.backdrop || x.poster || "", logo: "", poster: x.poster || "" };
  }

  /* ---------- Lecture : toute la séance en file d'attente ---------- */
  // ouvre la fiche (fenêtre Jellyflix si disponible, sinon la page de Jellyfin)
  function openFiche(id) {
    if (!id) return false;
    if (window.nfOpenModal && window.nfOpenModal(id)) return true;
    window.location.hash = "#/details?id=" + id;
    return true;
  }
  // la fiche d'une séance : la série, sinon le premier élément de cette séance (ou de la liste) présent dans la médiathèque
  function openEvFiche(ev, k) {
    if (ev.kind === "series") {
      var sid = ev.seriesId || ev._lib;
      if (sid) return Promise.resolve(openFiche(sid));
      if (ev.ext) { window.open(extUrl(ev.ext, "Series"), "_blank", "noopener"); return Promise.resolve(true); }
    }
    if (ev.kind !== "list") { toast("Pas de fiche pour une séance libre"); return Promise.resolve(false); }
    return contentList(ev).then(function (list) {
      var en = k ? sessionEntries(ev, list, k) : [];
      var pick = en.filter(function (e) { return !e.ext; })[0] || list.filter(function (e) { return !e.ext; })[0];
      if (pick) return openFiche(pick.Id);
      toast("Pas (encore) dans la médiathèque");
      return false;
    });
  }
  function hasFiche(ev) { return ev.kind === "list" || (ev.kind === "series" && !!(ev.seriesId || ev._lib)); }

  function playIds(ids) {
    if (!ids.length) return;
    var a = api();
    a.getJSON(a.getUrl("Sessions", { DeviceId: a.deviceId() })).then(function (list) {
      var s = (list || [])[0];
      if (!s) throw new Error("no session");
      return a.ajax({ type: "POST", url: a.getUrl("Sessions/" + s.Id + "/Playing", { playCommand: "PlayNow", itemIds: ids.join(","), startPositionTicks: 0 }) });
    }).catch(function () { if (window.nfPlay) window.nfPlay(ids[0]); });
  }

  /* ---------- Styles ---------- */
  var css = `
  .disclaimer:empty { display: none; }
  html.nfpl-page-on, html.nfpl-page-on body { overflow: hidden !important; }
  html.nfpl-page-on #nf-mroot, html.nfpl-page-on .homePage, html.nfpl-page-on .nfpl-home { display: none !important; }
  html.nfpl-page-on .skinHeader { z-index: 1001 !important; }
  #nfpl { --nfpl-top: 68px; position: fixed; inset: 0; z-index: 950; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain;
    background: #0f0f0f; color: #eee; font: 14px/1.45 "Inter", "Helvetica Neue", Arial, sans-serif; }
  #nfpl[hidden] { display: none; }
  #nfpl *, .nfpl-dlg-wrap * { box-sizing: border-box; }
  #nfpl button, #nfpl input, #nfpl select, #nfpl textarea { font: inherit; }

  /* Bandeau « prochaine séance » */
  .nfpl-hero { position: relative; min-height: min(72vh, 660px); display: flex; align-items: flex-end; padding: 120px 4% 4.5rem; overflow: hidden; isolation: isolate; }
  .nfpl-hero-bg { position: absolute; inset: -2%; z-index: -2; background: #141414 center 25% / cover no-repeat; animation: nfplKen 40s ease-in-out infinite alternate; }
  .nfpl-hero.empty .nfpl-hero-bg { animation: none;
    background: radial-gradient(ellipse at 15% 120%, rgba(229,9,20,.5), transparent 60%), radial-gradient(ellipse at 95% -20%, rgba(91,43,255,.38), transparent 55%), #121212; }
  .nfpl-hero::after { content: ""; position: absolute; inset: 0; z-index: -1;
    background: linear-gradient(90deg, rgba(15,15,15,.96) 0%, rgba(15,15,15,.72) 38%, rgba(15,15,15,.1) 75%),
      linear-gradient(0deg, #0f0f0f 0%, rgba(15,15,15,0) 42%),
      linear-gradient(180deg, rgba(15,15,15,.8) 0%, rgba(15,15,15,0) 26%),
      radial-gradient(ellipse at 0% 100%, color-mix(in srgb, var(--c, #e50914) 38%, transparent), transparent 55%); }
  @keyframes nfplKen { from { transform: scale(1.02); } to { transform: scale(1.12) translateX(-1.5%); } }
  @keyframes nfplRise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
  @keyframes nfplFade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  .nfpl-hero-in { max-width: 700px; animation: nfplRise .7s cubic-bezier(.2,.8,.2,1) both; }
  .nfpl-kicker { display: inline-flex; align-items: center; gap: .45rem; padding: .35rem .85rem; border-radius: 999px; font-size: .74rem; font-weight: 800;
    letter-spacing: 1.5px; text-transform: uppercase; color: #fff; background: color-mix(in srgb, var(--c, #e50914) 85%, #000);
    box-shadow: 0 6px 24px color-mix(in srgb, var(--c, #e50914) 45%, transparent); }
  .nfpl-dotlive { width: 8px; height: 8px; border-radius: 50%; background: #fff; animation: nfplPulse 1.2s ease-in-out infinite; }
  .nfpl-hero h1 { margin: .9rem 0 .3rem; font-size: clamp(2.2rem, 5vw, 3.8rem); line-height: 1.02; font-weight: 800; letter-spacing: -.5px; text-shadow: 0 4px 24px rgba(0,0,0,.7); }
  .nfpl-hero-logo { display: block; max-width: min(460px, 85%); max-height: 150px; margin: 1.1rem 0 .7rem; object-fit: contain; object-position: left bottom;
    filter: drop-shadow(0 4px 18px rgba(0,0,0,.8)); }
  .nfpl-hero-sub { color: #bbb; font-weight: 600; margin-bottom: .3rem; }
  .nfpl-hero-when { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem .6rem; font-size: 1.12rem; font-weight: 600; color: #f1f1f1; margin: .3rem 0 .2rem; }
  .nfpl-hero-when .material-icons { font-size: 1.3rem; color: var(--c, #e50914); }
  .nfpl-hero-rec { font-size: .85rem; font-weight: 500; color: #aaa; padding-left: .6rem; border-left: 1px solid #555; }
  .nfpl-hero.empty .nfpl-hero-when { font-weight: 400; color: #bbb; }
  .nfpl-eps.big { margin: .9rem 0 .6rem; font-size: 1.05rem; }
  .nfpl-eps.big li { padding: .2rem 0; }
  .nfpl-hero .nfpl-note { font-size: .95rem; margin-bottom: .4rem; }
  .nfpl-avs { display: flex; align-items: center; margin: .8rem 0 1.1rem; }
  .nfpl-av { width: 34px; height: 34px; margin-left: -9px; border-radius: 50%; border: 2px solid #0f0f0f; display: inline-flex; align-items: center;
    justify-content: center; font-size: .72rem; font-weight: 800; color: #fff; box-shadow: 0 2px 8px rgba(0,0,0,.5); }
  .nfpl-av:first-child { margin-left: 0; }
  .nfpl-av.more { background: #333; }
  .nfpl-avn { margin-left: .7rem; color: #bbb; font-size: .88rem; }
  .nfpl-hero .nfpl-acts { gap: .6rem; margin-top: .4rem; }
  .nfpl-hero .nfpl-btn { padding: .7rem 1.3rem; font-size: 1rem; }

  /* Onglets */
  .nfpl-wrap { position: relative; padding: 0 4% 5rem; }
  .nfpl-bar { position: sticky; top: var(--nfpl-top); z-index: 6; display: flex; flex-wrap: wrap; align-items: center; gap: .8rem;
    margin: 0 -4.2% 1.4rem; padding: .8rem 4.2%; background: rgba(15,15,15,.88); backdrop-filter: blur(14px); border-bottom: 1px solid rgba(255,255,255,.06); }
  .nfpl-tabs { display: flex; gap: .25rem; flex-wrap: wrap; background: rgba(255,255,255,.06); padding: .25rem; border-radius: 999px; }
  .nfpl-tab { display: inline-flex; align-items: center; gap: .35rem; background: none; border: 0; color: #bbb; border-radius: 999px; padding: .45rem 1rem;
    cursor: pointer; font-weight: 600; transition: background .2s, color .2s; }
  .nfpl-tab .material-icons { font-size: 1.1rem; }
  .nfpl-tab:hover { color: #fff; }
  .nfpl-tab.on { background: #fff; color: #000; }
  .nfpl-sp { flex: 1; }
  .nfpl-btn { display: inline-flex; align-items: center; gap: .35rem; padding: .45rem .85rem; border-radius: 6px; border: 1px solid #3a3a3a;
    background: #222; color: #eee; cursor: pointer; white-space: nowrap; }
  .nfpl-btn:hover { background: #2d2d2d; border-color: #555; }
  .nfpl-btn.pri { background: var(--nf-red, #e50914); border-color: var(--nf-red, #e50914); color: #fff; }
  .nfpl-btn.white { background: #fff; border-color: #fff; color: #000; font-weight: 700; }
  .nfpl-btn.danger { background: #5a1414; border-color: #8a1f1f; color: #fff; }
  .nfpl-btn.sm { padding: .28rem .6rem; font-size: .82rem; }
  .nfpl-btn .material-icons { font-size: 1.15rem; }
  .nfpl-x { width: 38px; height: 38px; border-radius: 50%; border: 0; background: #222; color: #fff; cursor: pointer; display: inline-flex;
    align-items: center; justify-content: center; }
  .nfpl-dlg-b .nfpl-body { padding: 0; }
  .nfpl-btn.glass { background: rgba(109,109,110,.55); border-color: transparent; color: #fff; backdrop-filter: blur(8px); }
  .nfpl-btn.glass:hover { background: rgba(109,109,110,.8); }
  .nfpl-round { width: 38px; height: 38px; border-radius: 50%; border: 1px solid #333; background: #1c1c1c; color: #fff; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center; transition: background .2s, border-color .2s; }
  .nfpl-round:hover { background: #2a2a2a; border-color: #555; }
  .nfpl-week { margin: 1.2rem 0 .6rem; font-size: .75rem; text-transform: uppercase; letter-spacing: 1px; color: #888; }
  .nfpl-week:first-child { margin-top: .2rem; }
  .nfpl-empty { padding: 3rem 1rem; text-align: center; color: #888; }

  .nfpl-occ { display: grid; grid-template-columns: 320px 1fr; gap: 1.1rem; background: #181818; border: 1px solid #262626; border-radius: 12px; overflow: hidden;
    margin-bottom: .9rem; box-shadow: inset 4px 0 0 var(--c, #e50914); transition: transform .2s, box-shadow .2s, border-color .2s; }
  #nfpl.nfpl-anim .nfpl-occ, #nfpl.nfpl-anim .nfpl-ev { animation: nfplRise .45s ease both; }
  .nfpl-occ:hover { border-color: #333; transform: translateY(-2px); box-shadow: inset 4px 0 0 var(--c, #e50914), 0 14px 34px rgba(0,0,0,.45); }
  .nfpl-occ.cancel { opacity: .55; }
  .nfpl-occ.cancel h3 { text-decoration: line-through; }
  .nfpl-occ.live { box-shadow: 0 0 0 2px var(--c, #e50914), 0 0 40px rgba(229,9,20,.25); }
  .nfpl-img { position: relative; aspect-ratio: 16 / 9; background: #222 center / cover no-repeat; }
  .nfpl-img::after { content: ""; position: absolute; inset: 0; background: linear-gradient(to top, rgba(0,0,0,.75), transparent 60%); }
  .nfpl-logo { position: absolute; left: 12px; bottom: 10px; z-index: 1; max-width: 70%; max-height: 54px; object-fit: contain;
    filter: drop-shadow(0 2px 6px rgba(0,0,0,.9)); }
  .nfpl-info { padding: .8rem 1rem .9rem 0; min-width: 0; display: flex; flex-direction: column; gap: .35rem; }
  .nfpl-when { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; color: #ccc; font-weight: 600; }
  .nfpl-badge { font-size: .7rem; font-weight: 700; padding: .1rem .45rem; border-radius: 4px; background: #2a2a2a; color: #bbb; text-transform: uppercase; letter-spacing: .5px; }
  .nfpl-badge.live { background: var(--nf-red, #e50914); color: #fff; animation: nfplPulse 1.6s ease-in-out infinite; }
  .nfpl-badge.soon { background: #3a2a10; color: #ffb74d; }
  .nfpl-badge.cancel { background: #3d1515; color: #ff8a80; }
  @keyframes nfplPulse { 50% { opacity: .55; } }
  .nfpl-info h3 { margin: 0; font-size: 1.25rem; }
  .nfpl-eps { margin: 0; padding: 0; list-style: none; color: #ddd; }
  .nfpl-eps li { padding: .12rem 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nfpl-eps li::before { content: "\\25B8  "; color: var(--c, #e50914); }
  .nfpl-eps .done { color: #9be29b; }
  .nfpl-meta { color: #999; font-size: .85rem; }
  .nfpl-note { color: #ffd27a; font-size: .88rem; }
  .nfpl-acts { display: flex; flex-wrap: wrap; gap: .4rem; margin-top: .3rem; }

  .nfpl-evs { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(440px, 100%), 1fr)); gap: .9rem; }
  .nfpl-ev { display: flex; align-items: flex-start; gap: 1rem; padding: .9rem; border: 1px solid #262626; border-radius: 12px; background: #181818;
    transition: border-color .2s; }
  .nfpl-ev:hover { border-color: #383838; }
  .nfpl-evp { flex: none; width: 72px; height: 108px; border-radius: 6px; background: color-mix(in srgb, var(--c, #e50914) 40%, #222) center / cover no-repeat;
    box-shadow: 0 0 0 2px var(--c, #e50914), 0 6px 16px rgba(0,0,0,.5); }
  .nfpl-ev .nfpl-acts { margin-top: .7rem; }
  .nfpl-ev.off { opacity: .5; }
  .nfpl-dot { width: 12px; height: 12px; border-radius: 50%; background: var(--c, #e50914); flex: none; }
  .nfpl-ev > div { flex: 1; min-width: 0; }
  .nfpl-ev b { font-size: 1.05rem; }
  .nfpl-ev .nfpl-acts { margin: 0; }

  .nfpl-dlg-wrap { position: fixed; inset: 0; z-index: 100004; background: rgba(0,0,0,.65); display: flex; align-items: flex-start; justify-content: center;
    padding: 3vh 1rem; overflow-y: auto; }
  .nfpl-dlg { width: min(680px, 100%); background: #181818; border: 1px solid #333; border-radius: 10px; box-shadow: 0 24px 80px rgba(0,0,0,.8); }
  .nfpl-dlg-h { display: flex; align-items: center; justify-content: space-between; padding: .8rem 1rem; border-bottom: 1px solid #2a2a2a; font-size: 1.05rem; }
  .nfpl-dlg-b { padding: 1rem; }
  .nfpl-dlg-f { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: .5rem; padding: .8rem 1rem; border-top: 1px solid #2a2a2a; }
  .nfpl-h { margin: 1.1rem 0 .5rem; font-size: .72rem; text-transform: uppercase; letter-spacing: 1px; color: #888; }
  .nfpl-h:first-child { margin-top: 0; }
  .nfpl-grid { display: grid; grid-template-columns: 1fr 1fr; gap: .55rem .8rem; }
  .nfpl-f { display: flex; flex-direction: column; gap: .2rem; min-width: 0; }
  .nfpl-f.full { grid-column: 1 / -1; }
  .nfpl-f > span { color: #999; font-size: .78rem; }
  #nfpl input[type=text], #nfpl input[type=number], #nfpl input[type=date], #nfpl input[type=time], #nfpl input[type=search], #nfpl select, #nfpl textarea,
  .nfpl-dlg input[type=text], .nfpl-dlg input[type=number], .nfpl-dlg input[type=date], .nfpl-dlg input[type=time], .nfpl-dlg input[type=search], .nfpl-dlg select, .nfpl-dlg textarea {
    width: 100%; background: #1d1d1d; border: 1px solid #3a3a3a; color: #eee; border-radius: 6px; padding: .45rem .6rem; font: inherit; }
  .nfpl-dlg input:focus, .nfpl-dlg select:focus, .nfpl-dlg textarea:focus { outline: 0; border-color: var(--nf-red, #e50914); }
  .nfpl-dlg textarea { min-height: 70px; resize: vertical; }
  .nfpl-dlg input[type=checkbox], .nfpl-dlg input[type=radio] { accent-color: var(--nf-red, #e50914); }
  .nfpl-seg { display: flex; flex-wrap: wrap; gap: .35rem; }
  .nfpl-seg button { flex: 1; min-width: 90px; padding: .45rem .5rem; border-radius: 6px; border: 1px solid #444; background: #222; color: #ccc; cursor: pointer; }
  .nfpl-seg button.on { background: var(--nf-red, #e50914); border-color: var(--nf-red, #e50914); color: #fff; }
  .nfpl-days { display: flex; gap: .3rem; flex-wrap: wrap; }
  .nfpl-days label { flex: 1; min-width: 46px; text-align: center; padding: .4rem 0; border-radius: 6px; border: 1px solid #444; background: #222; cursor: pointer; color: #ccc; }
  .nfpl-days label.on { background: #fff; color: #000; border-color: #fff; font-weight: 600; }
  .nfpl-days input { display: none; }
  .nfpl-res { max-height: 260px; overflow-y: auto; margin-top: .4rem; }
  .nfpl-res > div { display: flex; align-items: center; gap: .6rem; padding: .4rem; border-radius: 6px; cursor: pointer; }
  .nfpl-res > div:hover { background: #262626; }
  .nfpl-res .nfpl-wait, .nfpl-res .nfpl-wait:hover { color: #888; cursor: default; background: none; }
  .nfpl-group { font-size: .7rem; text-transform: uppercase; letter-spacing: 1px; color: #888; margin: .7rem 0 .2rem; }
  .nfpl-pick small { font-weight: 400; }
  .nfpl-res img { width: 34px; height: 50px; object-fit: cover; border-radius: 3px; background: #222; }
  .nfpl-pick { display: flex; align-items: center; gap: .7rem; padding: .5rem; border: 1px solid #333; border-radius: 8px; background: #1d1d1d; }
  .nfpl-pick img { width: 42px; height: 62px; object-fit: cover; border-radius: 4px; background: #222; }
  .nfpl-pick b { flex: 1; }
  .nfpl-items > div { display: flex; align-items: center; gap: .4rem; padding: .3rem 0; border-bottom: 1px solid #222; }
  .nfpl-items > div span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nfpl-ic { width: 30px; height: 30px; border-radius: 50%; border: 0; background: none; color: #bbb; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
  .nfpl-ic:hover { background: #2a2a2a; color: #fff; }
  .nfpl-checks { display: flex; flex-wrap: wrap; gap: .35rem .9rem; }
  .nfpl-checks label { display: flex; gap: .35rem; align-items: center; color: #ccc; cursor: pointer; }
  .nfpl-colors { display: flex; gap: .4rem; }
  .nfpl-colors button { width: 28px; height: 28px; border-radius: 50%; border: 2px solid transparent; cursor: pointer; }
  .nfpl-colors button.on { border-color: #fff; }
  .nfpl-hint { color: #999; font-size: .82rem; margin: .35rem 0 0; }
  .nfpl-toastmsg { position: fixed; left: 50%; bottom: 30px; transform: translateX(-50%); z-index: 100010; background: #fff; color: #000; font-weight: 600;
    padding: .55rem 1.1rem; border-radius: 6px; box-shadow: 0 8px 30px rgba(0,0,0,.6); }

  .nfpl-inl { display: flex; gap: .4rem; }
  .nfpl-inl select { flex: 1; min-width: 0; }
  .nfpl-inl input[type=number] { width: 90px; flex: none; }
  .nfpl-durprev { display: flex; align-items: flex-start; gap: .45rem; margin-top: .7rem; padding: .6rem .75rem; border-radius: 8px; background: rgba(255,255,255,.04);
    border: 1px solid #2c2c2c; color: #ccc; font-size: .88rem; line-height: 1.45; }
  .nfpl-durprev .material-icons { font-size: 1.15rem; color: var(--nf-red, #e50914); margin-top: .05rem; }

  /* Images personnalisées (éditeur) */
  .nfpl-slots { display: grid; grid-template-columns: 1.5fr 1fr 1.2fr; gap: .8rem; }
  .nfpl-slot { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
  .nfpl-slot b { font-size: .9rem; }
  .nfpl-slot small { color: #777; font-size: .75rem; margin-top: -.2rem; }
  .nfpl-slotprev { position: relative; border-radius: 8px; border: 1px dashed #3a3a3a; background: #111 center / cover no-repeat; display: flex;
    align-items: center; justify-content: center; color: #666; font-size: .8rem; overflow: hidden; }
  .nfpl-slotprev.wide { aspect-ratio: 16 / 9; }
  .nfpl-slotprev.tall { aspect-ratio: 16 / 9; background-size: contain; }
  .nfpl-slotprev.logo { aspect-ratio: 16 / 9; background-size: contain; background-origin: content-box; padding: .6rem; background-color: #1b1b1b; }
  .nfpl-slotprev.custom { border: 1px solid var(--nf-red, #e50914); }
  .nfpl-slotprev.busy { opacity: .6; }
  .nfpl-slottag { position: absolute; top: 6px; left: 6px; font-size: .62rem; font-weight: 800; letter-spacing: .5px; text-transform: uppercase; padding: .1rem .35rem;
    border-radius: 3px; background: var(--nf-red, #e50914); color: #fff; }
  .nfpl-slottag.auto { background: rgba(0,0,0,.7); color: #bbb; }
  .nfpl-slotacts { display: flex; flex-wrap: wrap; gap: .3rem; }
  .nfpl-slotacts .nfpl-btn { padding: .25rem .5rem; font-size: .76rem; }
  .nfpl-urlrow { display: flex; gap: .3rem; }
  .nfpl-urlrow input { flex: 1; min-width: 0; }
  .nfpl-pickgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: .6rem; }
  .nfpl-pickgrid.poster { grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); }
  .nfpl-pickgrid button { position: relative; aspect-ratio: 16 / 9; border: 2px solid transparent; border-radius: 6px; background: #111 center / cover no-repeat; cursor: pointer; }
  .nfpl-pickgrid.poster button { aspect-ratio: 2 / 3; }
  .nfpl-pickgrid.logo button { background-size: contain; background-color: #222; }
  .nfpl-pickgrid button:hover { border-color: var(--nf-red, #e50914); }
  .nfpl-pickgrid span { position: absolute; left: 0; right: 0; bottom: 0; padding: .2rem .4rem; font-size: .7rem; color: #ddd; background: rgba(0,0,0,.7); text-align: left; }
  @media (max-width: 760px) { .nfpl-slots { grid-template-columns: 1fr 1fr; } .nfpl-slot:first-child { grid-column: 1 / -1; } }

  /* Calendrier */
  .nfpl-callay { display: grid; grid-template-columns: minmax(0, 1fr) 390px; gap: 1.6rem; align-items: start; }
  .nfpl-calh { display: flex; align-items: center; gap: .6rem; margin-bottom: 1rem; }
  .nfpl-calh h3 { margin: 0 .4rem; font-size: 1.7rem; font-weight: 800; text-transform: capitalize; min-width: 12rem; text-align: center; letter-spacing: -.3px; }
  .nfpl-calcount { color: #888; font-size: .9rem; }
  .nfpl-calh .nfpl-btn { margin-left: auto; }
  .nfpl-cal { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
  .nfpl-dow { text-align: center; font-size: .72rem; text-transform: uppercase; letter-spacing: 1px; color: #777; padding: .2rem 0 .4rem; font-weight: 700; }
  .nfpl-dow.we { color: #9a9a9a; }
  .nfpl-day { position: relative; min-height: 126px; padding: .4rem; border-radius: 10px; background: #171717; border: 1px solid #222; cursor: pointer;
    display: flex; flex-direction: column; gap: 4px; overflow: hidden; isolation: isolate; transition: border-color .2s, transform .2s, box-shadow .2s; }
  #nfpl.nfpl-anim .nfpl-day { animation: nfplFade .45s ease both; }
  .nfpl-day.we { background: #141414; }
  .nfpl-day:hover { border-color: #3d3d3d; transform: translateY(-2px); box-shadow: 0 10px 26px rgba(0,0,0,.45); }
  .nfpl-day.out { opacity: .35; }
  .nfpl-day.has { border-color: color-mix(in srgb, var(--c, #e50914) 45%, #222); }
  .nfpl-day.has::before { content: ""; position: absolute; inset: 0; z-index: -2; background: var(--bg, none) center / cover no-repeat; opacity: .45;
    transition: opacity .35s, transform .6s; }
  .nfpl-day.has::after { content: ""; position: absolute; inset: 0; z-index: -1;
    background: linear-gradient(0deg, rgba(12,12,12,.97) 12%, rgba(12,12,12,.55) 68%, rgba(12,12,12,.3)),
      linear-gradient(90deg, color-mix(in srgb, var(--c, #e50914) 32%, transparent), transparent 65%); }
  .nfpl-day.has:hover::before { opacity: .7; transform: scale(1.07); }
  .nfpl-day.past { filter: saturate(.5) brightness(.85); }
  .nfpl-day.sel { border-color: #fff; box-shadow: 0 0 0 1px #fff, 0 12px 30px rgba(0,0,0,.55); }
  .nfpl-dn { align-self: flex-start; min-width: 1.75rem; height: 1.75rem; display: inline-flex; align-items: center; justify-content: center; padding: 0 .35rem;
    border-radius: 999px; font-size: .85rem; font-weight: 800; color: #ddd; }
  .nfpl-day.today .nfpl-dn { background: var(--nf-red, #e50914); color: #fff; box-shadow: 0 0 0 3px rgba(229,9,20,.25); }
  .nfpl-chip { display: flex; align-items: center; gap: .4rem; min-width: 0; padding: .2rem .4rem .2rem .25rem; border-radius: 6px; font-size: .74rem; line-height: 1.25;
    color: #fff; background: rgba(0,0,0,.55); border-left: 3px solid var(--c, #e50914); backdrop-filter: blur(6px); }
  .nfpl-chip i { flex: none; width: 20px; height: 30px; border-radius: 3px; background: color-mix(in srgb, var(--c, #e50914) 50%, #222) center / cover no-repeat;
    box-shadow: 0 2px 6px rgba(0,0,0,.5); }
  .nfpl-chip > span { min-width: 0; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .nfpl-chip b { display: block; font-size: .68rem; color: color-mix(in srgb, var(--c, #e50914) 35%, #fff); }
  .nfpl-chip.cancel { opacity: .5; }
  .nfpl-chip.cancel > span { text-decoration: line-through; }
  .nfpl-more { font-size: .7rem; color: #aaa; padding-left: .3rem; font-weight: 600; }

  /* Panneau du jour */
  .nfpl-dayp { position: sticky; top: calc(var(--nfpl-top) + 78px); max-height: calc(100vh - var(--nfpl-top) - 96px); overflow-y: auto; padding: 1rem;
    background: #151515; border: 1px solid #242424; border-radius: 14px; scrollbar-width: thin; scroll-margin-top: calc(var(--nfpl-top) + 76px); }
  .nfpl-dayh { display: flex; align-items: center; gap: .8rem; margin-bottom: 1rem; }
  .nfpl-dayn { font-size: 2.6rem; font-weight: 800; line-height: 1; color: var(--nf-red, #e50914); min-width: 3rem; }
  .nfpl-dayh b { display: block; font-size: 1.1rem; }
  .nfpl-dayh small { color: #888; }
  .nfpl-dayp .nfpl-occ { grid-template-columns: 1fr; gap: .2rem; margin-bottom: .9rem; box-shadow: inset 0 4px 0 var(--c, #e50914); }
  .nfpl-dayp .nfpl-occ:hover { transform: none; box-shadow: inset 0 4px 0 var(--c, #e50914); }
  .nfpl-dayp .nfpl-img { aspect-ratio: 16 / 8; }
  .nfpl-dayp .nfpl-info { padding: .5rem 1rem 1rem; }
  .nfpl-dayp .nfpl-info h3 { font-size: 1.15rem; }
  .nfpl-dayempty { text-align: center; color: #777; padding: 1.8rem 0 1rem; }
  .nfpl-dayempty .material-icons { font-size: 2.6rem; color: #3a3a3a; }
  .nfpl-dayempty p { margin: .3rem 0 0; }
  .nfpl-hidden { margin: .2rem 0 .8rem; padding: .7rem; border: 1px dashed #333; border-radius: 10px; background: rgba(255,255,255,.02); }
  .nfpl-hiddenh { display: flex; align-items: center; gap: .4rem; color: #999; font-size: .85rem; margin-bottom: .5rem; }
  .nfpl-hiddenh .material-icons { font-size: 1.1rem; }
  .nfpl-hiddenh small { color: #666; }
  .nfpl-hiddenrow { display: flex; align-items: center; gap: .5rem; padding: .3rem 0; color: #888; font-size: .88rem; }
  .nfpl-hiddenrow > span:nth-child(2) { flex: 1; min-width: 0; text-decoration: line-through; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nfpl-btn.add { width: 100%; justify-content: center; padding: .7rem; border-style: dashed; background: transparent; color: #bbb; margin-top: .3rem; }
  .nfpl-btn.add:hover { color: #fff; border-color: #888; background: rgba(255,255,255,.04); }

  @media (max-width: 1100px) {
    .nfpl-callay { grid-template-columns: 1fr; }
    .nfpl-dayp { position: static; max-height: none; }
  }
  @media (max-width: 760px) {
    #nfpl { --nfpl-top: 56px; }
    .nfpl-hero { min-height: 76vh; padding: 90px 5% 3rem; }
    .nfpl-hero .nfpl-btn { padding: .6rem .9rem; font-size: .9rem; }
    .nfpl-hero-rec { display: block; width: 100%; border: 0; padding: 0; }
    .nfpl-wrap { padding: 0 3% 4rem; }
    .nfpl-bar { margin-left: -3.2%; margin-right: -3.2%; padding-left: 3.2%; padding-right: 3.2%; }
    .nfpl-tab { padding: .4rem .7rem; font-size: .85rem; }
    .nfpl-tab .material-icons { display: none; }
    .nfpl-calh h3 { font-size: 1.2rem; min-width: 0; }
    .nfpl-calcount { display: none; }
    .nfpl-cal { gap: 3px; }
    .nfpl-day { min-height: 62px; padding: .25rem; border-radius: 7px; gap: 2px; }
    .nfpl-day:hover { transform: none; }
    .nfpl-dn { min-width: 1.4rem; height: 1.4rem; font-size: .75rem; }
    .nfpl-chip { height: 6px; padding: 0; border: 0; border-radius: 3px; background: var(--c, #e50914); }
    .nfpl-chip i, .nfpl-chip > span { display: none; }
    .nfpl-more { display: none; }
  }

  /* Bloc « Au programme » (accueil) */
  .nfpl-home { position: relative; z-index: 5; padding: 0 3.3% 1.2rem; }
  .nfpl-home h2 { display: flex; align-items: center; gap: .6rem; font-size: 1.4rem; font-weight: 600; color: #e5e5e5; margin: .4rem 0 .6rem; }
  .nfpl-home h2 a { font-size: .9rem; font-weight: 500; color: #54b9c5; cursor: pointer; }
  .nfpl-hrow { display: flex; gap: .8rem; overflow-x: auto; scrollbar-width: none; padding-bottom: .3rem; }
  .nfpl-hrow::-webkit-scrollbar { display: none; }
  .nfpl-hcard { position: relative; flex: 0 0 auto; width: clamp(280px, 30vw, 420px); aspect-ratio: 16 / 8; border-radius: 8px; overflow: hidden; cursor: pointer;
    background: #222 center / cover no-repeat; border-bottom: 3px solid var(--c, #e50914); }
  .nfpl-hcard::after { content: ""; position: absolute; inset: 0; background: linear-gradient(to top, rgba(0,0,0,.92) 10%, rgba(0,0,0,.2) 70%); }
  .nfpl-hcard > div { position: absolute; left: 0; right: 0; bottom: 0; z-index: 1; padding: .8rem 1rem; }
  .nfpl-hcard .nfpl-when { font-size: .85rem; }
  .nfpl-hcard b { display: block; font-size: 1.15rem; margin: .15rem 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nfpl-hcard small { display: block; color: #ccc; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nfpl-hcard .nfpl-btn { position: absolute; right: .8rem; bottom: .8rem; z-index: 2; }

  /* Rappel */
  #nfpl-remind { position: fixed; left: 22px; bottom: calc(22px + env(safe-area-inset-bottom, 0px)); z-index: 99960; width: min(380px, 92vw); padding: .9rem 1rem;
    background: #181818; border: 1px solid #333; border-left: 4px solid var(--c, #e50914); border-radius: 8px; color: #fff;
    box-shadow: 0 16px 50px rgba(0,0,0,.85); font: .9rem/1.4 "Inter", Arial, sans-serif; }
  #nfpl-remind .k { color: var(--c, #e50914); font-weight: 700; font-size: .72rem; letter-spacing: 1px; text-transform: uppercase; }
  #nfpl-remind b { display: block; font-size: 1.05rem; margin: .1rem 0; }
  #nfpl-remind small { display: block; color: #bbb; }
  #nfpl-remind .nfpl-acts { margin-top: .6rem; }
  #nfpl-remind .x { position: absolute; top: 4px; right: 8px; background: none; border: 0; color: #888; font-size: 1.3rem; cursor: pointer; }
  #nfpl-launch { position: fixed; right: 76px; bottom: calc(76px + env(safe-area-inset-bottom, 0px)); z-index: 9998; display: none; align-items: center; gap: .4rem;
    padding: .6rem 1rem; border-radius: 999px; border: 0; background: #fff; color: #000; font-weight: 700; cursor: pointer;
    box-shadow: 0 6px 20px rgba(0,0,0,.6); font-family: "Inter", Arial, sans-serif; }
  #nfpl-launch.on { display: inline-flex; }

  @media (max-width: 760px) {
    .nfpl-occ { grid-template-columns: 1fr; }
    .nfpl-info { padding: 0 .9rem .9rem; }
    .nfpl-grid { grid-template-columns: 1fr; }
    .nfpl-ev { flex-wrap: wrap; }
    #nfpl-remind { left: 3vw; right: 3vw; width: auto; bottom: calc(80px + env(safe-area-inset-bottom, 0px)); }
  }
  `;
  css += `
  /* liste noire : rien du planning pour ce profil */
  html.nfpl-denied .nf-link[data-kind="planning"], html.nfpl-denied .nfpl-home, html.nfpl-denied #nfpl-remind { display: none !important; }
  /* liens vers les fiches */
  .nfpl-tlink { cursor: pointer; }
  .nfpl-tlink:hover { text-decoration: underline; text-underline-offset: 3px; }
  img.nfpl-hero-logo.nfpl-tlink:hover { filter: drop-shadow(0 0 12px rgba(255,255,255,.35)); }
  .nfpl-eps li.lnk { cursor: pointer; }
  .nfpl-eps li.lnk:hover { color: #fff; text-decoration: underline; text-underline-offset: 2px; }
  .nfpl-evp.nfpl-tlink:hover { box-shadow: 0 0 0 2px #fff; }
  .nfpl-hcard .nfpl-hinfo { position: absolute; top: .5rem; right: .5rem; z-index: 2; width: 32px; height: 32px; padding: 0; border-radius: 50%;
    border: 1px solid rgba(255,255,255,.35); background: rgba(0,0,0,.45); color: #fff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
    opacity: 0; transition: opacity .2s, background .2s; }
  .nfpl-hcard:hover .nfpl-hinfo, .nfpl-hcard .nfpl-hinfo:focus-visible { opacity: 1; }
  .nfpl-hcard .nfpl-hinfo:hover { background: rgba(255,255,255,.2); }
  .nfpl-hcard .nfpl-hinfo .material-icons { font-size: 1.15rem; }
  @media (hover: none) { .nfpl-hcard .nfpl-hinfo { opacity: 1; } }
  /* onglets admin : Journal et Accès */
  .nfpl-tab.adm { color: #9a9a9a; }
  .nfpl-panelh { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem 1rem; margin-bottom: 1rem; }
  .nfpl-panelh h2 { margin: 0; font-size: 1.25rem; }
  .nfpl-panelh p { flex-basis: 100%; margin: 0; color: #999; font-size: .88rem; }
  .nfpl-panelh .nfpl-sp { flex: 1; }
  #nfpl .nfpl-panelh .nfpl-search { flex: 0 1 300px; width: auto; min-width: 200px; }
  .nfpl-search:focus { outline: none; border-color: #777; }
  .nfpl-log { border: 1px solid #262626; border-radius: 12px; background: #181818; overflow: hidden; }
  .nfpl-logday { padding: .55rem 1rem; background: #1e1e1e; color: #888; font-size: .75rem; letter-spacing: 1px; text-transform: uppercase; }
  .nfpl-logrow { display: grid; grid-template-columns: 52px 150px 1fr; gap: .8rem; align-items: baseline; padding: .6rem 1rem; border-top: 1px solid #222; font-size: .9rem; }
  .nfpl-logrow time { color: #888; font-variant-numeric: tabular-nums; }
  .nfpl-logrow b { overflow: hidden; color: #ddd; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
  .nfpl-logrow span { color: #e5e5e5; overflow-wrap: anywhere; }
  .nfpl-acc { display: flex; flex-direction: column; border: 1px solid #262626; border-radius: 12px; background: #181818; overflow: hidden; }
  .nfpl-accrow { display: flex; align-items: center; gap: .9rem; padding: .75rem 1rem; border-top: 1px solid #222; }
  .nfpl-accrow:first-child { border-top: 0; }
  .nfpl-accav { flex: none; width: 40px; height: 40px; border-radius: 6px; background: #333 center / cover no-repeat; color: #fff; font-weight: 700;
    display: inline-flex; align-items: center; justify-content: center; }
  .nfpl-accrow > div { flex: 1; min-width: 0; }
  .nfpl-accrow b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nfpl-accrow small { color: #888; }
  .nfpl-accrow.off b { color: #999; text-decoration: line-through; text-decoration-color: rgba(229,9,20,.7); }
  .nfpl-sw { position: relative; flex: none; display: inline-flex; align-items: center; gap: .55rem; color: #bbb; font-size: .85rem; cursor: pointer; }
  .nfpl-sw input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .nfpl-sw i { position: relative; width: 42px; height: 24px; border-radius: 999px; background: #444; transition: background .2s; }
  .nfpl-sw i::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: transform .2s; }
  .nfpl-sw input:checked + i { background: var(--nf-red, #e50914); }
  .nfpl-sw input:checked + i::after { transform: translateX(18px); }
  .nfpl-sw input:focus-visible + i { outline: 2px solid #fff; outline-offset: 2px; }
  .nfpl-sw input:disabled + i { opacity: .5; }
  .nfpl-sw.busy { opacity: .6; pointer-events: none; }
  .nfpl-dlg-f .nfpl-btn.danger:first-child { margin-right: auto; }
  .nfpl-linkbtn { padding: 0; border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; cursor: pointer; }
  .nfpl-denied-msg { max-width: 520px; margin: 3rem auto; text-align: center; color: #aaa; }
  .nfpl-denied-msg .material-icons { font-size: 3rem; color: #555; }
  @media (max-width: 700px) {
    .nfpl-logrow { grid-template-columns: 44px 1fr; }
    .nfpl-logrow span { grid-column: 1 / -1; }
    #nfpl .nfpl-panelh .nfpl-search { flex: 1 1 100%; min-width: 0; }
  }
  `;
  var st = document.createElement("style");
  st.id = "nfpl-style";
  st.textContent = css;
  document.head.appendChild(st);

  function toast(msg) {
    var t = document.createElement("div");
    t.className = "nfpl-toastmsg";
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2600);
  }

  /* ---------- Petites fenêtres ---------- */
  function dialog(title, body, buttons) {
    var w = document.createElement("div");
    w.className = "nfpl-dlg-wrap";
    w.innerHTML = '<div class="nfpl-dlg"><div class="nfpl-dlg-h"><b>' + esc(title) + '</b><button class="nfpl-x" data-close aria-label="Fermer"><span class="material-icons">close</span></button></div>' +
      '<div class="nfpl-dlg-b">' + body + '</div><div class="nfpl-dlg-f"></div></div>';
    var d = { el: w, body: w.querySelector(".nfpl-dlg-b"), foot: w.querySelector(".nfpl-dlg-f"), close: function () { w.remove(); } };
    (buttons || []).forEach(function (b) {
      var e = document.createElement("button");
      e.className = "nfpl-btn" + (b.pri ? " pri" : "") + (b.danger ? " danger" : "");
      e.innerHTML = b.label;
      e.addEventListener("click", function () {
        if (!b.act) { d.close(); return; }
        var r = b.act(d, e);
        if (r === false) return;
        if (r && r.then) { e.disabled = true; r.then(function (ok) { if (ok === false) e.disabled = false; else d.close(); }, function (err) { e.disabled = false; toast("Erreur : " + errMsg(err)); }); return; }
        d.close();
      });
      d.foot.appendChild(e);
    });
    w.addEventListener("click", function (e) { if (e.target === w || (e.target.closest && e.target.closest("[data-close]"))) d.close(); });
    document.body.appendChild(w);
    return d;
  }

  /* ---------- Page Planning (vraie page : #/home?nfp=planning, sous la barre du haut) ---------- */
  var PAGE_RE = /[?&]nfp=planning/;
  var root = null, tab = "cal", calMonth = null, calSel = null;

  function onPage() { return PAGE_RE.test(location.hash); }

  function buildOverlay() {
    if (root) return;
    root = document.createElement("div");
    root.id = "nfpl";
    root.hidden = true;
    root.innerHTML = '<section class="nfpl-hero"></section>' +
      '<div class="nfpl-wrap"><div class="nfpl-bar"><div class="nfpl-tabs">' +
        '<button class="nfpl-tab" data-tab="cal"><span class="material-icons">calendar_month</span>Calendrier</button>' +
        '<button class="nfpl-tab" data-tab="agenda"><span class="material-icons">view_agenda</span>\u00c0 venir</button>' +
        '<button class="nfpl-tab" data-tab="past"><span class="material-icons">history</span>Pass\u00e9es</button>' +
        '<button class="nfpl-tab" data-tab="events"><span class="material-icons">tune</span>S\u00e9ances</button>' +
        '<button class="nfpl-tab adm" data-tab="journal"><span class="material-icons">receipt_long</span>Journal</button>' +
        '<button class="nfpl-tab adm" data-tab="access"><span class="material-icons">block</span>Acc\u00e8s</button></div>' +
        '<span class="nfpl-sp"></span><span class="nfpl-adm"></span></div>' +
      '<div class="nfpl-body"></div></div>';
    document.body.appendChild(root);
    root.addEventListener("click", function (e) {
      var t = e.target.closest("[data-tab]");
      if (t) {
        var nt = t.getAttribute("data-tab");
        if (nt !== tab) { tab = nt; render(true); }
        return;
      }
      var cb = e.target.closest("[data-cal]");
      if (cb) {
        var c = cb.getAttribute("data-cal"), now = new Date();
        if (c === "today") {
          var tk = dkey(now), sameDay = calSel === tk, sameMonth = calMonth && calMonth.getMonth() === now.getMonth() && calMonth.getFullYear() === now.getFullYear();
          calMonth = new Date(now.getFullYear(), now.getMonth(), 1);
          calSel = tk;
          if (!sameMonth) updateCalCol(); else paintSel();
          if (!sameDay) updateDayPanel();
        } else {
          calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + (c === "next" ? 1 : -1), 1);
          updateCalCol();
        }
        return;
      }
      var dc = e.target.closest("[data-day]");
      if (dc) {
        var nk = dc.getAttribute("data-day"), dd = pkey(nk);
        var monthChange = !calMonth || dd.getMonth() !== calMonth.getMonth() || dd.getFullYear() !== calMonth.getFullYear();
        var changed = nk !== calSel;
        calSel = nk;
        if (monthChange) calMonth = new Date(dd.getFullYear(), dd.getMonth(), 1);
        if (tab !== "cal") { tab = "cal"; render(true); }
        else {
          if (monthChange) updateCalCol(); else paintSel();
          if (changed) updateDayPanel();
        }
        var p = root.querySelector(".nfpl-dayp");
        if (p && (window.innerWidth < 1100 || dc.closest(".nfpl-hero"))) p.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      var b = e.target.closest("[data-act]");
      if (b) onAct(b.getAttribute("data-act"), b.getAttribute("data-ev"), b.getAttribute("data-k"), b);
    });
  }

  // ouvre la page (navigation Jellyfin normale : bouton retour, lien partageable)
  function openOverlay(opts) {
    opts = opts || {};
    if (opts.tab) tab = opts.tab;
    if (opts.day) { calSel = opts.day; var od = pkey(opts.day); calMonth = new Date(od.getFullYear(), od.getMonth(), 1); }
    pendingCreate = !!opts.create;
    if (window.nfStudio) window.nfStudio.close();
    if (window.nfClosePop) window.nfClosePop();
    if (!onPage()) window.location.hash = "#/home?nfp=planning";
    else syncRoute(true);
  }
  var pendingCreate = false;

  function closeOverlay() {
    if (onPage()) window.location.hash = "#/home";
    else hidePage();
  }

  function hidePage() {
    if (root) root.hidden = true;
    document.documentElement.classList.remove("nfpl-page-on");
  }

  var animT = null;
  function syncRoute(force) {
    if (!onPage() || !uid()) { hidePage(); return; }
    buildOverlay();
    var wasHidden = root.hidden;
    root.hidden = false;
    document.documentElement.classList.add("nfpl-page-on");
    if (wasHidden) {
      root.scrollTop = 0;
      root.classList.add("nfpl-anim");
      clearTimeout(animT);
      animT = setTimeout(function () { if (root) root.classList.remove("nfpl-anim"); }, 1500);
    }
    if (wasHidden || force) {
      render(true);
      loadPlan(true).then(function () {
        return Promise.all(plan.events.map(function (ev) { return ev.enabled === false ? null : contentList(ev).catch(function () {}); }));
      }).then(function () {
        render();
        checkAdmin().then(function (ad) {
          render();
          if (ad) refreshStaleExt();
          if (ad && pendingCreate) { pendingCreate = false; editEvent(null); }
        });
      });
    }
  }
  window.addEventListener("hashchange", function () { syncRoute(false); });

  var staleBusy = false;
  function refreshStaleExt() {
    if (staleBusy) return;
    var cutoff = dkey(addDays(new Date(), -7));
    var stale = plan.events.filter(function (ev) { return extOf(ev) && ev.enabled !== false && (!ev.ext.fetched || ev.ext.fetched < cutoff); });
    if (!stale.length) return;
    staleBusy = true;
    Promise.all(stale.map(function (ev) {
      return fetchExtEpisodes(JSON.parse(JSON.stringify(ev.ext))).then(function (nx) { return { id: ev.id, ext: nx }; }, function () { return null; });
    })).then(function (res) {
      res = res.filter(Boolean);
      if (!res.length) return;
      return savePlan(function (d) {
        res.forEach(function (r) { var e2 = d.events.filter(function (x) { return x.id === r.id; })[0]; if (e2) e2.ext = r.ext; });
      }, "Mise \u00e0 jour automatique des \u00e9pisodes (hors m\u00e9diath\u00e8que)");
    }).catch(function () {}).then(function () { staleBusy = false; });
  }

  function evById(id) { return plan.events.filter(function (e) { return e.id === id; })[0]; }

  var lastSig = "";
  function curSig() {
    return [tab, calMonth ? dkey(calMonth) : "", calSel, isAdmin, loaded, denied, planVer, durVer, Math.floor(Date.now() / 600000)].join("|");
  }
  function render(force) {
    if (!root || root.hidden) return;
    var sig = curSig();
    if (!force && sig === lastSig) { renderHero(); return; }
    lastSig = sig;
    root.querySelectorAll(".nfpl-tab").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-tab") === tab); });
    ["events", "journal", "access"].forEach(function (k) { root.querySelector('[data-tab="' + k + '"]').style.display = isAdmin ? "" : "none"; });
    root.querySelector(".nfpl-tabs").style.display = denied ? "none" : "";
    root.querySelector(".nfpl-adm").innerHTML = isAdmin ? '<button class="nfpl-btn pri" data-act="new"><span class="material-icons">add</span>Nouvelle s\u00e9ance</button>' : "";
    renderHero();
    var body = root.querySelector(".nfpl-body");
    if (!loaded) { body.innerHTML = '<div class="nfpl-empty">Chargement\u2026</div>'; return; }
    if (denied && !isAdmin) {
      body.innerHTML = '<div class="nfpl-denied-msg"><span class="material-icons">lock</span><h2>Planning non disponible</h2>' +
        "<p>Ton profil n\u2019a pas acc\u00e8s au planning des s\u00e9ances. Demande \u00e0 un administrateur si c\u2019est une erreur.</p></div>";
      return;
    }
    if (tab === "events" && isAdmin) { renderEvents(body); return; }
    if (tab === "journal" && isAdmin) { renderJournal(body); return; }
    if (tab === "access" && isAdmin) { renderAccess(body); return; }
    if (tab === "events" || tab === "journal" || tab === "access") tab = "cal";
    if (tab === "cal") { renderCalendar(body); return; }
    renderAgenda(body, tab === "past");
  }

  // withHidden : inclure les séances annulées et masquées (pour les admins)
  function dayOccurrences(from, to, withHidden) {
    var out = [];
    plan.events.forEach(function (ev) {
      if (ev.enabled === false) return;
      occurrences(ev, from, to).forEach(function (o) { if (o.start >= from && o.start < to && (withHidden || !o.hidden)) out.push(o); });
    });
    return out.sort(function (a, b) { return a.start - b.start; });
  }

  /* --- Bandeau : la prochaine séance, en grand --- */
  function countdown(ms) {
    if (ms <= 0) return "en cours";
    var m = Math.floor(ms / 60000), j = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mn = m % 60;
    if (j > 0) return "dans " + j + " j" + (h ? " " + h + " h" : "");
    if (h > 0) return "dans " + h + " h " + pad(mn);
    return "dans " + mn + " min";
  }
  function avatars(who) {
    var list = [].concat(who || []).filter(Boolean);
    if (!list.length) return "";
    return '<div class="nfpl-avs">' + list.slice(0, 8).map(function (n) {
      var hsh = 0;
      for (var i = 0; i < n.length; i++) hsh = (hsh * 31 + n.charCodeAt(i)) % 360;
      var ini = n.split(/[\s._-]+/).filter(Boolean).map(function (x) { return x.charAt(0); }).join("").slice(0, 2).toUpperCase();
      return '<span class="nfpl-av" style="background:hsl(' + hsh + ',55%,42%)" title="' + escA(n) + '">' + esc(ini) + "</span>";
    }).join("") + (list.length > 8 ? '<span class="nfpl-av more">+' + (list.length - 8) + "</span>" : "") +
      '<span class="nfpl-avn">' + esc(list.slice(0, 3).join(", ") + (list.length > 3 ? "\u2026" : "")) + "</span></div>";
  }

  function ficheAttr(ev, k) {
    return hasFiche(ev) ? ' class="nfpl-tlink" data-act="info" data-ev="' + ev.id + '"' + (k ? ' data-k="' + k + '"' : "") + ' title="Voir la fiche"' : "";
  }

  function renderHero() {
    var hero = root.querySelector(".nfpl-hero");
    var now = new Date(), o = loaded && !denied ? upcoming(90, 1)[0] : null;
    if (!o) {
      hero.className = "nfpl-hero empty";
      hero.removeAttribute("style");
      hero.innerHTML = '<div class="nfpl-hero-bg"></div><div class="nfpl-hero-in"><div class="nfpl-kicker">\ud83d\udcc5 Planning</div>' +
        "<h1>" + (!loaded ? "Chargement\u2026" : denied && !isAdmin ? "Planning non disponible" : "Rien de pr\u00e9vu pour l\u2019instant") + "</h1>" +
        '<p class="nfpl-hero-when">' + (isAdmin ? "Cr\u00e9e une s\u00e9ance r\u00e9guli\u00e8re (ex. tous les vendredis) ou une soir\u00e9e ponctuelle." :
          denied ? "" : "Les prochaines soir\u00e9es appara\u00eetront ici.") + "</p>" +
        (isAdmin && loaded ? '<div class="nfpl-acts"><button class="nfpl-btn white" data-act="new"><span class="material-icons">add</span>Nouvelle s\u00e9ance</button></div>' : "") + "</div>";
      return;
    }
    var ev = o.ev, vis = visuals(ev), live = o.start <= now;
    var sig = ev.id + o.key + JSON.stringify(o.ov || {}) + (ev._lib || "") + isAdmin;
    var cnt = hero.querySelector(".nfpl-count");
    if (hero.getAttribute("data-sig") === sig && cnt) { cnt.textContent = countdown(o.start - now); return; }
    hero.setAttribute("data-sig", sig);
    hero.className = "nfpl-hero" + (live ? " live" : "");
    hero.style.setProperty("--c", ev.color || "#e50914");
    hero.innerHTML = '<div class="nfpl-hero-bg" style="' + (vis.bg ? "background-image:url('" + vis.bg + "')" : "") + '"></div>' +
      '<div class="nfpl-hero-in">' +
        '<div class="nfpl-kicker">' + (live ? '<span class="nfpl-dotlive"></span>En cours' : "Prochaine s\u00e9ance") +
          ' \u00b7 <span class="nfpl-count" data-start="' + o.start.getTime() + '">' + countdown(o.start - now) + "</span></div>" +
        (vis.logo ? '<img class="nfpl-hero-logo' + (hasFiche(ev) ? ' nfpl-tlink" data-act="info" data-ev="' + ev.id + '" data-k="' + o.key + '" title="Voir la fiche' : "") +
            '" src="' + vis.logo + '" alt="" onerror="this.nextElementSibling.hidden=false;this.remove()"><h1 hidden' + ficheAttr(ev, o.key) + ">" + esc(titleOf(ev)) + "</h1>" :
          "<h1" + ficheAttr(ev, o.key) + ">" + esc(titleOf(ev)) + "</h1>") +
        (ev.title && (ev.seriesName || "") && ev.title !== ev.seriesName ? '<div class="nfpl-hero-sub">' + esc(ev.seriesName) + "</div>" : "") +
        '<div class="nfpl-hero-when"><span class="material-icons">event</span>' + esc(dayLabel(o.start)) + " \u00b7 " + hm(o.start) + "\u2013" + hm(o.end) +
          '<span class="nfpl-hero-rec">' + esc(recLabel(ev)) + "</span></div>" +
        (ev.kind !== "free" ? '<ul class="nfpl-eps big" data-fill="' + ev.id + '" data-k="' + o.key + '"><li>\u2026</li></ul>' : "") +
        (o.ov && o.ov.note ? '<div class="nfpl-note">\ud83d\udcdd ' + esc(o.ov.note) + "</div>" : ev.note ? '<div class="nfpl-note">' + esc(ev.note) + "</div>" : "") +
        avatars(ev.who) +
        '<div class="nfpl-acts">' +
          (ev.kind !== "free" ? '<button class="nfpl-btn white" data-act="play" data-ev="' + ev.id + '" data-k="' + o.key + '"><span class="material-icons">play_arrow</span>Lancer la s\u00e9ance</button>' : "") +
          (hasFiche(ev) ? '<button class="nfpl-btn glass" data-act="info" data-ev="' + ev.id + '" data-k="' + o.key + '"><span class="material-icons">info</span>Fiche</button>' : "") +
          (extOf(ev) ? '<a class="nfpl-btn glass" target="_blank" rel="noopener" href="' + escA(extUrl(ev.ext, "Series")) + '"><span class="material-icons">open_in_new</span>' +
            (ev.ext.tmdb ? "TMDB" : ev.ext.imdb ? "IMDb" : "TVmaze") + "</a>" : "") +
          '<button class="nfpl-btn glass" data-day="' + o.key + '"><span class="material-icons">calendar_month</span>Voir le jour</button>' +
          '<button class="nfpl-btn glass" data-act="ics" data-ev="' + ev.id + '"><span class="material-icons">event_available</span>Ajouter \u00e0 mon agenda</button>' +
        "</div></div>";
    fillEpisodes(hero);
  }

  /* --- Calendrier --- */
  function calColHtml() {
    var now = new Date();
    var first = calMonth, last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    var gStart = monday(first), gEnd = addDays(monday(last), 7), today = dkey(now);
    var byDay = {}, monthCount = 0;
    dayOccurrences(gStart, gEnd).forEach(function (o) {
      var k = dkey(o.start);
      (byDay[k] = byDay[k] || []).push(o);
      if (o.start.getMonth() === first.getMonth() && !o.cancelled) monthCount++;
    });
    var title = first.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    var h = '<div class="nfpl-calcol">' +
      '<div class="nfpl-calh"><button class="nfpl-round" data-cal="prev" aria-label="Mois pr\u00e9c\u00e9dent"><span class="material-icons">chevron_left</span></button>' +
        "<h3>" + esc(title) + '</h3><button class="nfpl-round" data-cal="next" aria-label="Mois suivant"><span class="material-icons">chevron_right</span></button>' +
        '<span class="nfpl-calcount">' + monthCount + " s\u00e9ance" + (monthCount > 1 ? "s" : "") + "</span>" +
        '<button class="nfpl-btn sm" data-cal="today">Aujourd\u2019hui</button></div>' +
      '<div class="nfpl-cal">' + ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."].map(function (x, i) {
        return '<div class="nfpl-dow' + (i > 4 ? " we" : "") + '">' + x + "</div>";
      }).join("");
    var i = 0;
    for (var d = gStart; d < gEnd; d = addDays(d, 1), i++) {
      var k = dkey(d), list = byDay[k] || [];
      var main = list.filter(function (o) { return !o.cancelled; })[0] || list[0];
      var bg = main ? visuals(main.ev).bg : "";
      h += '<div class="nfpl-day' + (d.getMonth() !== first.getMonth() ? " out" : "") + (k === today ? " today" : "") + (k === calSel ? " sel" : "") +
        (k < today ? " past" : "") + (list.length ? " has" : "") + (d.getDay() === 0 || d.getDay() === 6 ? " we" : "") + '" data-day="' + k + '"' +
        ' style="animation-delay:' + Math.min(i * 12, 400) + "ms;" + (main ? "--c:" + escA(main.ev.color || "#e50914") + ";" : "") + (bg ? "--bg:url('" + bg + "')" : "") + '">' +
        '<span class="nfpl-dn">' + d.getDate() + "</span>" +
        list.slice(0, 3).map(function (o) {
          var v = visuals(o.ev);
          return '<span class="nfpl-chip' + (o.cancelled ? " cancel" : "") + '" style="--c:' + escA(o.ev.color || "#e50914") + '" title="' +
            escA(hm(o.start) + " \u00b7 " + titleOf(o.ev) + (o.cancelled ? " (annul\u00e9e)" : "")) + '">' +
            '<i style="' + (v.poster ? "background-image:url('" + v.poster + "')" : "") + '"></i><span><b>' + hm(o.start) + "</b>" + esc(titleOf(o.ev)) + "</span></span>";
        }).join("") + (list.length > 3 ? '<span class="nfpl-more">+' + (list.length - 3) + " autre" + (list.length > 4 ? "s" : "") + "</span>" : "") + "</div>";
    }
    return h + "</div></div>";
  }

  function dayPanelHtml() {
    var now = new Date(), today = dkey(now);
    var sel = pkey(calSel), all = dayOccurrences(sel, addDays(sel, 1), true);
    var dayOcc = all.filter(function (o) { return !o.hidden; }), hid = all.filter(function (o) { return o.hidden; });
    var long = sel.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    return '<div class="nfpl-dayh"><span class="nfpl-dayn">' + sel.getDate() + "</span><div><b>" + esc(long.charAt(0).toUpperCase() + long.slice(1)) +
      "</b><small>" + (calSel === today ? "Aujourd\u2019hui" : esc(dayLabel(sel))) + " \u00b7 " + dayOcc.length + " s\u00e9ance" + (dayOcc.length > 1 ? "s" : "") + "</small></div></div>" +
      (dayOcc.length ? dayOcc.map(function (o) { return occHtml(o, now); }).join("") :
        '<div class="nfpl-dayempty"><span class="material-icons">weekend</span><p>Rien de pr\u00e9vu ce jour-l\u00e0.</p></div>') +
      (isAdmin && hid.length ? '<div class="nfpl-hidden"><div class="nfpl-hiddenh"><span class="material-icons">visibility_off</span>' + hid.length +
        " s\u00e9ance" + (hid.length > 1 ? "s" : "") + " annul\u00e9e" + (hid.length > 1 ? "s" : "") + " masqu\u00e9e" + (hid.length > 1 ? "s" : "") +
        ' <small>(invisible pour tout le monde)</small></div>' + hid.map(function (o) {
          return '<div class="nfpl-hiddenrow" style="--c:' + escA(o.ev.color || "#e50914") + '"><span class="nfpl-dot"></span><span>' + hm(o.start) + " \u00b7 " + esc(titleOf(o.ev)) + "</span>" +
            '<button class="nfpl-btn sm" data-act="unhide" data-ev="' + o.ev.id + '" data-k="' + o.key + '"><span class="material-icons">visibility</span>R\u00e9afficher</button>' +
            '<button class="nfpl-btn sm" data-act="restore" data-ev="' + o.ev.id + '" data-k="' + o.key + '"><span class="material-icons">undo</span>R\u00e9tablir</button>' +
            '<button class="nfpl-btn sm danger" data-act="deldate" data-ev="' + o.ev.id + '" data-k="' + o.key + '" title="Supprimer d\u00e9finitivement"><span class="material-icons">delete_forever</span></button></div>';
        }).join("") + "</div>" : "") +
      (isAdmin ? '<button class="nfpl-btn add" data-act="newday" data-k="' + calSel + '"><span class="material-icons">add</span>Ajouter une s\u00e9ance ce jour-l\u00e0</button>' : "");
  }

  function renderCalendar(body) {
    var now = new Date();
    if (!calMonth) calMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    if (!calSel) calSel = dkey(now);
    body.innerHTML = '<div class="nfpl-callay">' + calColHtml() + '<aside class="nfpl-dayp">' + dayPanelHtml() + "</aside></div>";
    fillEpisodes(body);
  }

  // seulement la grille du mois (changement de mois)
  function updateCalCol() {
    var c = root && root.querySelector(".nfpl-calcol");
    if (!c) { render(true); return; }
    c.outerHTML = calColHtml();
    lastSig = curSig();
  }
  // seulement le panneau du jour sélectionné
  function updateDayPanel() {
    var p = root && root.querySelector(".nfpl-dayp");
    if (!p) { render(true); return; }
    p.innerHTML = dayPanelHtml();
    p.scrollTop = 0;
    fillEpisodes(p);
    lastSig = curSig();
  }
  // seulement le jour entouré
  function paintSel() {
    root.querySelectorAll(".nfpl-day").forEach(function (d) { d.classList.toggle("sel", d.getAttribute("data-day") === calSel); });
    lastSig = curSig();
  }

  function renderAgenda(body, past) {
    var now = new Date();
    var from = past ? addDays(now, -63) : addDays(now, -1);
    var to = past ? now : addDays(now, 63);
    var occ = [];
    plan.events.forEach(function (ev) {
      if (ev.enabled === false) return;
      occurrences(ev, from, to).forEach(function (o) {
        if (!o.hidden && (past ? o.end <= now : o.end > now)) occ.push(o);
      });
    });
    occ.sort(function (a, b) { return past ? b.start - a.start : a.start - b.start; });
    if (!occ.length) {
      body.innerHTML = '<div class="nfpl-empty">' + (past ? "Aucune s\u00e9ance pass\u00e9e ces deux derniers mois." :
        plan.events.length ? "Aucune s\u00e9ance pr\u00e9vue dans les deux prochains mois." :
          "Rien de pr\u00e9vu pour l\u2019instant." + (isAdmin ? "<br><br><button class=\"nfpl-btn pri\" data-act=\"new\">Cr\u00e9er une s\u00e9ance</button>" : "")) + "</div>";
      return;
    }
    var html = "", lastWeek = null, thisMon = dkey(monday(now));
    occ.forEach(function (o) {
      var wk = dkey(monday(o.start));
      if (wk !== lastWeek) {
        lastWeek = wk;
        var diff = Math.round((monday(o.start) - monday(now)) / 6048e5);
        var lbl = wk === thisMon ? "Cette semaine" : diff === 1 ? "La semaine prochaine" : diff === -1 ? "La semaine derni\u00e8re" :
          "Semaine du " + monday(o.start).getDate() + " " + MOIS[monday(o.start).getMonth()];
        html += '<div class="nfpl-week">' + lbl + "</div>";
      }
      html += occHtml(o, now);
    });
    body.innerHTML = html;
    fillEpisodes(body);
  }

  function occHtml(o, now) {
    var ev = o.ev, live = !o.cancelled && o.start <= now && o.end > now, soon = !o.cancelled && !live && o.start > now && o.start - now < 6 * 3600000;
    var vis = visuals(ev), bg = vis.bg, logo = vis.logo, xt = extOf(ev);
    var badge = o.cancelled ? '<span class="nfpl-badge cancel">Annul\u00e9e</span>' : live ? '<span class="nfpl-badge live">En cours</span>' :
      soon ? '<span class="nfpl-badge soon">' + untilLabel(o.start - now) + "</span>" : "";
    var adm = isAdmin ? (
      (o.cancelled ? '<button class="nfpl-btn sm" data-act="restore" data-ev="' + ev.id + '" data-k="' + o.key + '"><span class="material-icons">undo</span>R\u00e9tablir</button>' +
        '<button class="nfpl-btn sm" data-act="hide" data-ev="' + ev.id + '" data-k="' + o.key + '" title="Ne plus afficher cette s\u00e9ance annul\u00e9e (pour tout le monde)"><span class="material-icons">visibility_off</span>Masquer</button>' +
        '<button class="nfpl-btn sm danger" data-act="deldate" data-ev="' + ev.id + '" data-k="' + o.key + '" title="Supprimer d\u00e9finitivement cette date"><span class="material-icons">delete_forever</span>Supprimer</button>' :
        (tracks(ev) ? '<button class="nfpl-btn sm" data-act="startat" data-ev="' + ev.id + '" data-k="' + o.key + '"><span class="material-icons">playlist_play</span>Choisir les \u00e9pisodes</button>' : "") +
        '<button class="nfpl-btn sm" data-act="occedit" data-ev="' + ev.id + '" data-k="' + o.key + '"><span class="material-icons">tune</span>Cette date</button>' +
        (ev.auto === false && tracks(ev) && !isFreeEp(ev, o.key) && o.key === anchorKey(ev) ? '<button class="nfpl-btn sm" data-act="done" data-ev="' + ev.id + '" data-k="' + o.key + '"><span class="material-icons">task_alt</span>S\u00e9ance faite</button>' : "") +
        '<button class="nfpl-btn sm" data-act="cancel" data-ev="' + ev.id + '" data-k="' + o.key + '"><span class="material-icons">event_busy</span>Annuler</button>') +
      '<button class="nfpl-btn sm" data-act="edit" data-ev="' + ev.id + '"><span class="material-icons">edit</span>S\u00e9ance</button>') : "";
    return '<div class="nfpl-occ' + (o.cancelled ? " cancel" : "") + (live ? " live" : "") + '" style="--c:' + escA(ev.color || "#e50914") + '" data-ev="' + ev.id + '" data-k="' + o.key + '">' +
      '<div class="nfpl-img" style="' + (bg ? "background-image:url('" + bg + "')" : "") + '">' +
        (logo ? '<img class="nfpl-logo" src="' + logo + '" alt="" onerror="this.remove()">' : "") + "</div>" +
      '<div class="nfpl-info"><div class="nfpl-when">' + esc(dayLabel(o.start)) + " \u00b7 " + hm(o.start) + "\u2013" + hm(o.end) + badge + "</div>" +
        "<h3" + ficheAttr(ev, o.key) + ">" + esc(titleOf(ev)) + "</h3>" +
        (ev.kind !== "free" ? '<ul class="nfpl-eps" data-fill="' + ev.id + '" data-k="' + o.key + '"><li>\u2026</li></ul>' : "") +
        (o.ov && o.ov.note ? '<div class="nfpl-note">\ud83d\udcdd ' + esc(o.ov.note) + "</div>" : "") +
        '<div class="nfpl-meta">' + esc(recLabel(ev)) + (ev.who && ev.who.length ? " \u00b7 \ud83d\udc65 " + esc([].concat(ev.who).join(", ")) : "") +
          (ev.note ? " \u00b7 " + esc(ev.note) : "") + "</div>" +
        '<div class="nfpl-acts">' + (!o.cancelled && ev.kind !== "free" ? '<button class="nfpl-btn white sm" data-act="play" data-ev="' + ev.id + '" data-k="' + o.key + '"><span class="material-icons">play_arrow</span>Lancer la s\u00e9ance</button>' : "") +
          (hasFiche(ev) ? '<button class="nfpl-btn sm" data-act="info" data-ev="' + ev.id + '" data-k="' + o.key + '"><span class="material-icons">info</span>Fiche</button>' : "") +
          (xt ? '<a class="nfpl-btn sm" target="_blank" rel="noopener" href="' + escA(extUrl(xt, "Series")) + '"><span class="material-icons">open_in_new</span>' +
            (xt.tmdb ? "TMDB" : xt.imdb ? "IMDb" : "TVmaze") + "</a>" : "") +
          '<button class="nfpl-btn sm" data-act="ics" data-ev="' + ev.id + '"><span class="material-icons">event</span>.ics</button>' + adm + "</div>" +
      "</div></div>";
  }

  function fillEpisodes(scope) {
    scope.querySelectorAll("[data-fill]").forEach(function (ul) {
      var ev = evById(ul.getAttribute("data-fill")), k = ul.getAttribute("data-k");
      if (!ev) return;
      contentList(ev).then(function (list) {
        if (isFreeEp(ev, k)) {
          ul.innerHTML = "<li>\ud83c\udfb2 \u00c9pisode au choix" + (tracks(ev) ? " ce jour-l\u00e0" : "") + "</li>";
          var c0 = ul.closest(".nfpl-occ, .nfpl-hero"), pb0 = c0 && c0.querySelector('[data-act="play"]');
          if (pb0) {
            if (ev.kind === "series" && (ev.seriesId || ev._lib)) pb0.innerHTML = '<span class="material-icons">play_arrow</span>Reprendre la s\u00e9rie';
            else pb0.remove();
          }
          return;
        }
        var en = sessionEntries(ev, list, k);
        if (!list.length) { ul.innerHTML = "<li>Contenu introuvable</li>"; return; }
        if (!en.length) { ul.innerHTML = "<li>" + (startIndex(ev, list, k) >= list.length ? "Tout est vu \ud83c\udf89 (fin de la liste)" : "\u2014") + "</li>"; return; }
        var today = dkey(new Date());
        ul.innerHTML = en.map(function (e) {
          var played = e.UserData && e.UserData.Played;
          var later = e.ext && e.PremiereDate && String(e.PremiereDate).slice(0, 10) > today;
          return '<li class="' + (played ? "done" : "") + (e.ext ? "" : " lnk") + '"' + (e.ext ? "" : ' data-act="fiche" data-id="' + escA(e.Id) + '"') +
            ' title="' + escA(entryLabel(e)) + (e.ext ? "" : " \u2014 voir la fiche") + '">' + (e.ext ? "\ud83c\udf10 " : "") + esc(entryLabel(e)) +
            (played ? " \u2713" : "") + (later ? ' <small style="color:#ffb74d">(sortie le ' + esc(dayLabel(pkey(String(e.PremiereDate).slice(0, 10))).toLowerCase()) + ")</small>" : "") + "</li>";
        }).join("");
        // rien de jouable sur le serveur : pas de bouton Lancer
        var card = ul.closest(".nfpl-occ, .nfpl-hero");
        if (card && en.every(function (x) { return x.ext; })) {
          var pb = card.querySelector('[data-act="play"]');
          if (pb) pb.remove();
          var acts = card.querySelector(".nfpl-acts");
          if (acts && !acts.querySelector(".nfpl-extnote")) acts.insertAdjacentHTML("afterbegin", '<span class="nfpl-meta nfpl-extnote" style="align-self:center">\ud83c\udf10 Pas (encore) dans la m\u00e9diath\u00e8que</span>');
        }
      });
    });
  }

  function renderEvents(body) {
    if (!plan.events.length) {
      body.innerHTML = '<div class="nfpl-empty">Aucune s\u00e9ance.<br><br><button class="nfpl-btn pri" data-act="new">Cr\u00e9er une s\u00e9ance</button></div>';
      return;
    }
    var over = plan.events.filter(isOver).length;
    body.innerHTML = '<div style="display:flex;flex-wrap:wrap;gap:.5rem;justify-content:flex-end;margin-bottom:.9rem">' +
      (over ? '<button class="nfpl-btn sm" data-act="purge"><span class="material-icons">cleaning_services</span>Supprimer les s\u00e9ances termin\u00e9es (' + over + ")</button>" : "") +
      '<button class="nfpl-btn sm" data-act="icsall"><span class="material-icons">event</span>Tout exporter (.ics)</button></div><div class="nfpl-evs">' +
      plan.events.map(function (ev) {
        var nk = ev.enabled === false ? null : nextUpcomingKey(ev);
        var pv = visuals(ev).poster;
        var nDel = delCount(ev);
        return '<div class="nfpl-ev' + (ev.enabled === false ? " off" : "") + '" style="--c:' + escA(ev.color || "#e50914") + '"><div class="nfpl-evp' +
          (hasFiche(ev) ? ' nfpl-tlink" data-act="info" data-ev="' + ev.id + '" title="Voir la fiche' : "") + '" style="' +
          (pv ? "background-image:url('" + pv + "')" : "") + '"></div><div><b' + ficheAttr(ev) + ">" + esc(titleOf(ev)) + "</b>" +
          '<div class="nfpl-meta">' + esc(recLabel(ev)) + " \u00b7 " + (durAuto(ev) ? "\u2248 " + fmtDur(nk ? sessionMin(ev, nk) : (ev.dur || 120)) + " (auto)" :
            ev.epMode === "fit" ? "cr\u00e9neau de " + fmtDur(ev.dur || 120) : fmtDur(ev.dur || 120)) +
            (tracks(ev) ? " \u00b7 " + (ev.epMode === "fit" ? "\u00e9pisodes selon le cr\u00e9neau" : (ev.per || 1) + " par s\u00e9ance") + " \u00b7 " + (ev.auto === false ? "avance manuelle" : "avance automatique") :
              ev.kind === "series" ? " \u00b7 \u00e9pisode au choix" : "") + "</div>" +
          (extOf(ev) ? '<div class="nfpl-meta">' + esc(extInfo(ev.ext)) + "</div>" : "") +
          (nk ? '<div class="nfpl-meta">Prochaine : ' + esc(dayLabel(atTime(nk, ev.time))) + " \u00e0 " + esc(ev.time || "20:00") +
            (tracks(ev) ? ' \u00b7 <span data-next="' + ev.id + '" data-k="' + nk + '">\u2026</span>' : "") + "</div>" : '<div class="nfpl-meta">' + (ev.enabled === false ? "D\u00e9sactiv\u00e9e" : "Termin\u00e9e") + "</div>") +
          (nDel ? '<div class="nfpl-meta">' + nDel + " date" + (nDel > 1 ? "s" : "") + " supprim\u00e9e" + (nDel > 1 ? "s" : "") +
            ' \u00b7 <button type="button" class="nfpl-linkbtn" data-act="undel" data-ev="' + ev.id + '">tout r\u00e9tablir</button></div>' : "") +
          '<div class="nfpl-acts">' +
            '<button class="nfpl-btn sm" data-act="edit" data-ev="' + ev.id + '"><span class="material-icons">edit</span>Modifier</button>' +
            (extOf(ev) ? '<button class="nfpl-btn sm" data-act="extupd" data-ev="' + ev.id + '" title="Mettre \u00e0 jour la liste des \u00e9pisodes"><span class="material-icons">sync</span></button>' : "") +
            '<button class="nfpl-btn sm" data-act="toggle" data-ev="' + ev.id + '">' + (ev.enabled === false ? "Activer" : "D\u00e9sactiver") + "</button>" +
            '<button class="nfpl-btn sm" data-act="dup" data-ev="' + ev.id + '"><span class="material-icons">content_copy</span></button>' +
            '<button class="nfpl-btn sm" data-act="ics" data-ev="' + ev.id + '"><span class="material-icons">event</span></button>' +
            '<button class="nfpl-btn sm danger" data-act="del" data-ev="' + ev.id + '"><span class="material-icons">delete</span></button></div></div></div>';
      }).join("") + "</div>";
    body.querySelectorAll("[data-next]").forEach(function (sp) {
      var ev = evById(sp.getAttribute("data-next")), k = sp.getAttribute("data-k");
      contentList(ev).then(function (list) {
        var en = sessionEntries(ev, list, k);
        sp.textContent = isFreeEp(ev, k) ? "\u00e9pisode au choix" : en.length ? entryLabel(en[0]) + (en.length > 1 ? " (+" + (en.length - 1) + ")" : "") : "fin de la liste";
      });
    });
  }

  /* ---------- Actions ---------- */
  function setOv(evId, k, patch, note) {
    return savePlan(function (d) {
      var ev = d.events.filter(function (e) { return e.id === evId; })[0];
      if (!ev) return false;
      ev.ov = ev.ov || {};
      var o = Object.assign({}, ev.ov[k] || {}, patch);
      Object.keys(o).forEach(function (x) { if (o[x] === null || o[x] === "" || o[x] === false) delete o[x]; });
      if (Object.keys(o).length) ev.ov[k] = o; else delete ev.ov[k];
    }, note);
  }

  function onAct(act, evId, k, btn) {
    var ev = evById(evId);
    if (act === "fiche") { openFiche(btn && btn.getAttribute("data-id")); return; }
    if (act === "new") { editEvent(null); return; }
    if (act === "purge") { purgeDialog(); return; }
    if (act === "clearlog") { clearJournal(); return; }
    if (act === "newday") { editEvent(null, { date: k }); return; }
    if (act === "icsall") { downloadIcs(plan.events.filter(function (e) { return e.enabled !== false; }), "jellyflix-planning.ics"); return; }
    if (!ev) return;
    if (act === "play") {
      contentList(ev).then(function (list) {
        if (isFreeEp(ev, k)) {
          var sid = ev.kind === "series" && (ev.seriesId || ev._lib);
          if (!sid) { toast(ev.kind === "series" ? "Pas (encore) dans la m\u00e9diath\u00e8que" : "\u00c9pisode au choix : lancez ce que vous voulez !"); return; }
          nextUpId(sid).then(function (id) { if (id) playIds([id]); else toast("Rien \u00e0 reprendre"); });
          return;
        }
        var en = sessionEntries(ev, list, k), ids = en.filter(function (e) { return !e.ext; }).map(function (e) { return e.Id; });
        if (ids.length) playIds(ids);
        else toast(en.length ? "Pas (encore) dans la m\u00e9diath\u00e8que" : "Rien \u00e0 lancer pour cette s\u00e9ance");
      });
    } else if (act === "info") openEvFiche(ev, k);
    else if (act === "extupd" && ev.ext) {
      toast("Mise \u00e0 jour des \u00e9pisodes\u2026");
      fetchExtEpisodes(JSON.parse(JSON.stringify(ev.ext))).then(function (nx) {
        return savePlan(function (d) { var e2 = d.events.filter(function (x) { return x.id === ev.id; })[0]; if (!e2) return false; e2.ext = nx; }, noteFor(ev, "\u00c9pisodes mis \u00e0 jour"));
      }).then(function () { toast("\u00c9pisodes mis \u00e0 jour"); }, function (e) { toast("Erreur : " + errMsg(e)); });
    }
    else if (act === "ics") downloadIcs([ev], (titleOf(ev) || "seance").replace(/[\\/:*?"<>|]/g, "_") + ".ics");
    else if (act === "edit") editEvent(ev);
    else if (act === "cancel") setOv(ev.id, k, { cancel: true }, noteFor(ev, "S\u00e9ance annul\u00e9e", k)).then(function () { toast("S\u00e9ance annul\u00e9e"); }, function (e) { toast("Erreur : " + errMsg(e)); });
    else if (act === "restore") setOv(ev.id, k, { cancel: null, hide: null }, noteFor(ev, "S\u00e9ance r\u00e9tablie", k)).then(function () { toast("S\u00e9ance r\u00e9tablie"); }, function (e) { toast("Erreur : " + errMsg(e)); });
    else if (act === "hide") setOv(ev.id, k, { cancel: true, hide: true }, noteFor(ev, "S\u00e9ance annul\u00e9e masqu\u00e9e", k)).then(function () { toast("S\u00e9ance annul\u00e9e masqu\u00e9e"); }, function (e) { toast("Erreur : " + errMsg(e)); });
    else if (act === "unhide") setOv(ev.id, k, { hide: null, cancel: true }, noteFor(ev, "S\u00e9ance annul\u00e9e r\u00e9affich\u00e9e", k)).then(function () { toast("S\u00e9ance r\u00e9affich\u00e9e (toujours annul\u00e9e)"); }, function (e) { toast("Erreur : " + errMsg(e)); });
    else if (act === "occedit") occDialog(ev, k);
    else if (act === "deldate") delDateDialog(ev, k);
    else if (act === "undel") {
      savePlan(function (d) {
        var e = d.events.filter(function (x) { return x.id === ev.id; })[0];
        if (!e || !e.ov) return false;
        Object.keys(e.ov).forEach(function (x) { if (e.ov[x] && e.ov[x].del) delete e.ov[x]; });
      }, noteFor(ev, "Dates supprim\u00e9es r\u00e9tablies")).then(function () { toast("Dates r\u00e9tablies"); }, function (e) { toast("Erreur : " + errMsg(e)); });
    }
    else if (act === "startat") startAtDialog(ev, k);
    else if (act === "done") {
      contentList(ev).then(function (list) {
        var st = startIndex(ev, list, k), next = st + perAt(ev, list, st, k);
        return savePlan(function (d) {
          var e = d.events.filter(function (x) { return x.id === ev.id; })[0];
          if (!e) return false;
          e.anchor = anchorFor(list[next], next);
        }, noteFor(ev, "S\u00e9ance faite", k));
      }).then(function () { toast("C\u2019est not\u00e9, on passe \u00e0 la suite !"); }, function (e) { toast("Erreur : " + errMsg(e)); });
    } else if (act === "toggle") {
      savePlan(function (d) { var e = d.events.filter(function (x) { return x.id === ev.id; })[0]; if (!e) return false; e.enabled = e.enabled === false; },
        noteFor(ev, ev.enabled === false ? "S\u00e9ance activ\u00e9e" : "S\u00e9ance d\u00e9sactiv\u00e9e"));
    } else if (act === "dup") {
      savePlan(function (d) { var c = JSON.parse(JSON.stringify(ev)); c.id = newId(); c.title = titleOf(ev) + " (copie)"; c.ov = {}; delete c._lib; d.events.push(c); }, noteFor(ev, "S\u00e9ance dupliqu\u00e9e"));
    } else if (act === "del") {
      dialog("Supprimer la s\u00e9ance", "<p>Supprimer \u00ab <b>" + esc(titleOf(ev)) + "</b> \u00bb et toutes ses dates ?</p>", [
        { label: "Annuler" },
        { label: "Supprimer", danger: true, act: function () { return savePlan(function (d) { d.events = d.events.filter(function (x) { return x.id !== ev.id; }); }, noteFor(ev, "S\u00e9ance supprim\u00e9e")); } }
      ]);
    }
  }

  // supprime une date pour de bon (une séance unique : la séance entière)
  function delDateDialog(ev, k) {
    var once = (ev.rec || {}).type === "once";
    dialog("Supprimer d\u00e9finitivement", once ?
      "<p>\u00ab <b>" + esc(titleOf(ev)) + "</b> \u00bb n\u2019a qu\u2019une date : la s\u00e9ance enti\u00e8re sera supprim\u00e9e.</p>" :
      "<p>Supprimer la s\u00e9ance du <b>" + esc(dateTxt(k)) + "</b> de \u00ab <b>" + esc(titleOf(ev)) + "</b> \u00bb ?</p>" +
      '<p class="nfpl-hint">Elle dispara\u00eet du calendrier, de l\u2019accueil et des rappels, pour tout le monde. Le suivi des \u00e9pisodes l\u2019ignore ' +
      "(rien n\u2019est d\u00e9cal\u00e9). Elle reste r\u00e9tablissable depuis l\u2019onglet S\u00e9ances.</p>", [
      { label: "Annuler" },
      { label: "Supprimer", danger: true, act: function () {
        return savePlan(function (d) {
          if (once) { d.events = d.events.filter(function (x) { return x.id !== ev.id; }); return; }
          var e = d.events.filter(function (x) { return x.id === ev.id; })[0];
          if (!e) return false;
          e.ov = e.ov || {};
          e.ov[k] = { del: true };
        }, once ? noteFor(ev, "S\u00e9ance supprim\u00e9e") : noteFor(ev, "Date supprim\u00e9e", k)).then(function () { toast(once ? "S\u00e9ance supprim\u00e9e" : "Date supprim\u00e9e"); });
      } }
    ]);
  }

  // séances terminées (date unique passée ou date de fin passée) : supprimées d'un coup
  function purgeDialog() {
    var list = plan.events.filter(isOver);
    if (!list.length) { toast("Aucune s\u00e9ance termin\u00e9e"); return; }
    dialog("Supprimer les s\u00e9ances termin\u00e9es", "<p>Ces s\u00e9ances n\u2019ont plus de date \u00e0 venir :</p><ul>" +
      list.map(function (ev) { return "<li><b>" + esc(titleOf(ev)) + "</b> \u2014 " + esc(recLabel(ev)) + "</li>"; }).join("") +
      '</ul><p class="nfpl-hint">Elles disparaissent aussi de l\u2019onglet \u00ab Pass\u00e9es \u00bb. Action d\u00e9finitive.</p>', [
      { label: "Annuler" },
      { label: "Tout supprimer (" + list.length + ")", danger: true, act: function () {
        var ids = list.map(function (ev) { return ev.id; });
        return savePlan(function (d) {
          var n0 = d.events.length;
          d.events = d.events.filter(function (x) { return ids.indexOf(x.id) < 0; });
          if (d.events.length === n0) return false;
        }, "S\u00e9ances termin\u00e9es supprim\u00e9es : " + list.map(titleOf).join(", ")).then(function () { toast("S\u00e9ances termin\u00e9es supprim\u00e9es"); });
      } }
    ]);
  }

  /* ---------- Onglet Journal (admins) ---------- */
  var journal = null, journalErr = "", journalQ = "";
  function loadJournal() {
    return getJ("Jellyflix/Planning/Journal", { nfpl: Date.now() }).then(function (r) {
      journal = Array.isArray(r) ? r : []; journalErr = ""; journalDirty = false;
    }, function (e) {
      journal = []; journalDirty = false;
      journalErr = e && e.status === 404 ? "Le journal arrive avec Jellyflix Planning 1.1 c\u00f4t\u00e9 serveur : mets le plugin \u00e0 jour et red\u00e9marre Jellyfin." : "Journal illisible (" + errMsg(e) + ").";
    });
  }
  function renderJournal(body) {
    body.innerHTML = '<div class="nfpl-panelh"><h2>Journal</h2><span class="nfpl-sp"></span>' +
      '<input type="search" class="nfpl-search" placeholder="Filtrer (titre, personne\u2026)" value="' + escA(journalQ) + '">' +
      '<button class="nfpl-btn sm" data-act="clearlog"><span class="material-icons">delete_sweep</span>Vider</button>' +
      "<p>Chaque modification du planning, avec qui l\u2019a faite et quand (les 1000 derni\u00e8res).</p></div><div class=\"nfpl-logbox\"></div>";
    var box = body.querySelector(".nfpl-logbox"), inp = body.querySelector(".nfpl-search");
    inp.addEventListener("input", function () { journalQ = inp.value; paintJournal(box); });
    if (journal && !journalDirty) { paintJournal(box); return; }
    box.innerHTML = '<div class="nfpl-empty">Chargement\u2026</div>';
    loadJournal().then(function () { if (box.isConnected) paintJournal(box); });
  }
  function paintJournal(box) {
    if (journalErr) { box.innerHTML = '<div class="nfpl-empty">' + esc(journalErr) + "</div>"; return; }
    var q = journalQ.trim().toLowerCase();
    var list = (journal || []).filter(function (e) { return !q || ((e.user || "") + " " + (e.text || "")).toLowerCase().indexOf(q) >= 0; });
    if (!list.length) { box.innerHTML = '<div class="nfpl-empty">' + (q ? "Rien ne correspond." : "Rien pour l\u2019instant : les prochaines modifications seront not\u00e9es ici.") + "</div>"; return; }
    var html = "", last = "";
    list.slice(0, 400).forEach(function (e) {
      var d = new Date(e.at), dk = isNaN(d) ? "" : dkey(d);
      if (dk !== last) {
        last = dk;
        var lbl = isNaN(d) ? "Date inconnue" : d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
        html += '<div class="nfpl-logday">' + esc(lbl) + "</div>";
      }
      html += '<div class="nfpl-logrow"><time>' + (isNaN(d) ? "" : hm(d)) + "</time><b>" + esc(e.user || "?") + "</b><span>" + esc(e.text || "") + "</span></div>";
    });
    box.innerHTML = '<div class="nfpl-log">' + html + "</div>" + (list.length > 400 ? '<p class="nfpl-hint">Seules les 400 plus r\u00e9centes sont affich\u00e9es : filtre pour retrouver les autres.</p>' : "");
  }
  function clearJournal() {
    dialog("Vider le journal", "<p>Effacer tout l\u2019historique des modifications ? Le vidage, lui, restera not\u00e9.</p>", [
      { label: "Annuler" },
      { label: "Vider", danger: true, act: function () {
        return send("DELETE", "Jellyflix/Planning/Journal").then(function () { journalDirty = true; render(true); toast("Journal vid\u00e9"); });
      } }
    ]);
  }

  /* ---------- Onglet Accès (admins) : liste noire ---------- */
  function renderAccess(body) {
    body.innerHTML = '<div class="nfpl-panelh"><h2>Acc\u00e8s au planning</h2>' +
      "<p>D\u00e9coche un profil pour lui retirer le planning : plus de page Planning, plus de bloc \u00ab Au programme \u00bb, plus de rappels, " +
      "et le serveur refuse de lui envoyer les s\u00e9ances. Les administrateurs gardent toujours l\u2019acc\u00e8s.</p></div>" +
      '<div class="nfpl-accbox"><div class="nfpl-empty">Chargement\u2026</div></div>';
    var box = body.querySelector(".nfpl-accbox");
    Promise.all([getJ("Users"), getJ("Jellyflix/Planning/Access", { nfpl: Date.now() })]).then(function (r) {
      var users = (r[0] || []).slice().sort(function (a, b) { return (a.Name || "").localeCompare(b.Name || "", "fr"); });
      var blocked = (r[1] && r[1].blocked) || [];
      var norm = function (id) { return String(id || "").replace(/-/g, "").toLowerCase(); };
      var a = api();
      box.innerHTML = '<div class="nfpl-acc">' + users.map(function (u) {
        var ad = !!(u.Policy && u.Policy.IsAdministrator), off = !ad && blocked.indexOf(norm(u.Id)) >= 0;
        var img = u.PrimaryImageTag ? a.getUrl("Users/" + u.Id + "/Images/Primary", { tag: u.PrimaryImageTag, maxHeight: 80 }) : "";
        var sub = ad ? "Administrateur \u00b7 acc\u00e8s toujours autoris\u00e9" : off ? "Pas d\u2019acc\u00e8s au planning" : "Acc\u00e8s au planning";
        if (u.Policy && u.Policy.IsDisabled) sub += " \u00b7 compte d\u00e9sactiv\u00e9";
        return '<div class="nfpl-accrow' + (off ? " off" : "") + '" data-uid="' + escA(norm(u.Id)) + '"><span class="nfpl-accav" style="' + (img ? "background-image:url('" + img + "')" : "") + '">' +
          (img ? "" : esc((u.Name || "?").charAt(0).toUpperCase())) + "</span><div><b>" + esc(u.Name || "") + "</b><small>" + sub + "</small></div>" +
          '<label class="nfpl-sw"><input type="checkbox"' + (off ? "" : " checked") + (ad ? " disabled" : "") + ' aria-label="Acc\u00e8s au planning pour ' + escA(u.Name || "") + '"><i></i></label></div>';
      }).join("") + "</div>";
      box.querySelectorAll(".nfpl-accrow input").forEach(function (cb) {
        cb.addEventListener("change", function () {
          var row = cb.closest(".nfpl-accrow"), id = row.getAttribute("data-uid"), sw = cb.closest(".nfpl-sw"), name = row.querySelector("b").textContent;
          var next = blocked.filter(function (x) { return x !== id; });
          if (!cb.checked) next.push(id);
          sw.classList.add("busy");
          send("POST", "Jellyflix/Planning/Access", null, { blocked: next }).then(function () {
            blocked = next;
            journalDirty = true;
            row.classList.toggle("off", !cb.checked);
            row.querySelector("small").textContent = cb.checked ? "Acc\u00e8s au planning" : "Pas d\u2019acc\u00e8s au planning";
            toast(cb.checked ? "Acc\u00e8s rendu \u00e0 " + name : "Planning retir\u00e9 \u00e0 " + name);
          }, function (e) {
            cb.checked = !cb.checked;
            toast(e && e.status === 404 ? "Mets \u00e0 jour Jellyflix Planning sur le serveur" : "Erreur : " + errMsg(e));
          }).then(function () { sw.classList.remove("busy"); });
        });
      });
    }, function (e) {
      box.innerHTML = '<div class="nfpl-empty">' + (e && e.status === 404 ? "La liste noire arrive avec Jellyflix Planning 1.1 c\u00f4t\u00e9 serveur : mets le plugin \u00e0 jour et red\u00e9marre Jellyfin." :
        "Impossible de lire les utilisateurs (" + esc(errMsg(e)) + ").") + "</div>";
    });
  }

  function occDialog(ev, k) {
    var o = ovOf(ev, k) || {};
    dialog(titleOf(ev) + " \u2014 " + dayLabel(pkey(k)),
      '<div class="nfpl-grid"><label class="nfpl-f"><span>Heure (cette date seulement)</span><input type="time" class="o-time" value="' + escA(o.time || ev.time || "20:00") + '"></label>' +
      (ev.kind !== "free" ? '<label class="nfpl-f"><span>Nombre d\u2019\u00e9pisodes / \u00e9l\u00e9ments</span><input type="number" min="1" max="50" class="o-per" value="' +
        (o.per || "") + '" placeholder="' + (ev.epMode === "fit" ? "auto (selon le cr\u00e9neau)" : "normal : " + (ev.per || 1)) + '"></label>' : "") +
      '<label class="nfpl-f full"><span>Note pour cette date</span><input type="text" class="o-note" value="' + escA(o.note || "") + '" placeholder="ex. chez L\u00e9o, pizza \ud83c\udf55"></label></div>' +
      (tracks(ev) ? '<div class="nfpl-checks" style="margin-top:.7rem"><label><input type="checkbox" class="o-free"' + (o.free ? " checked" : "") +
        "> Pas d\u2019\u00e9pisode pr\u00e9cis ce jour-l\u00e0 (le suivi reprend \u00e0 la s\u00e9ance suivante)</label></div>" : "") +
      '<p class="nfpl-hint">Changer le nombre d\u2019\u00e9pisodes d\u00e9cale automatiquement les s\u00e9ances suivantes.</p>',
      [{ label: '<span class="material-icons">delete_forever</span>Supprimer cette date', danger: true, act: function (d) { d.close(); delDateDialog(ev, k); return false; } },
       { label: "Annuler" }, { label: "Enregistrer", pri: true, act: function (d) {
        var b = d.body, time = b.querySelector(".o-time").value, per = b.querySelector(".o-per");
        return setOv(ev.id, k, {
          time: time && time !== ev.time ? time : null,
          per: per && parseInt(per.value, 10) > 0 && (ev.epMode === "fit" || parseInt(per.value, 10) !== (ev.per || 1)) ? parseInt(per.value, 10) : null,
          note: b.querySelector(".o-note").value.trim() || null,
          free: b.querySelector(".o-free") && b.querySelector(".o-free").checked ? true : null
        }, noteFor(ev, "Date modifi\u00e9e", k)).then(function () { toast("Enregistr\u00e9"); });
      } }]);
  }

  function startAtDialog(ev, k) {
    var d = dialog("Choisir les \u00e9pisodes \u2014 " + dayLabel(pkey(k)), '<div class="nfpl-empty" style="padding:1rem">Chargement\u2026</div>', [
      { label: "Annuler" },
      { label: "Appliquer", pri: true, act: function (dd) {
        var sel = dd.body.querySelector(".s-ep");
        if (!sel) return false;
        var idx = parseInt(sel.value, 10);
        return savePlan(function (dt) {
          var e = dt.events.filter(function (x) { return x.id === ev.id; })[0];
          if (!e) return false;
          e.anchor = anchorFor(saList[idx], idx, k);
        }, noteFor(ev, "\u00c9pisodes choisis (" + entryLabel(saList[idx]) + ")", k)).then(function () { toast("La suite du planning a \u00e9t\u00e9 recal\u00e9e"); });
      } }
    ]);
    var saList = [];
    contentList(ev).then(function (list) {
      saList = list;
      if (!list.length) { d.body.innerHTML = '<div class="nfpl-empty">Contenu introuvable.</div>'; return; }
      var cur = Math.min(Math.max(0, startIndex(ev, list, k)), list.length - 1);
      d.body.innerHTML = '<label class="nfpl-f"><span>Cette s\u00e9ance commence \u00e0</span><select class="s-ep">' + list.map(function (e, i) {
        return '<option value="' + i + '" data-id="' + e.Id + '"' + (i === cur ? " selected" : "") + ">" + esc(entryLabel(e)) + (e.UserData && e.UserData.Played ? " \u2713" : "") + "</option>";
      }).join("") + '</select></label><p class="nfpl-hint">' + (ev.epMode === "fit" ? "Autant d\u2019\u00e9pisodes que le cr\u00e9neau le permet" : perOf(ev, k) + " \u00e9l\u00e9ment(s) par s\u00e9ance") +
        ". Les s\u00e9ances suivantes continuent \u00e0 la suite.</p>";
    });
  }


  /* ---------- Images personnalisées : stockage sur le serveur (playlist privée de l'admin) ---------- */
  var STORE_NAME = "Jellyflix \u00b7 images du planning";
  function ensureStore() {
    function create() {
      return send("POST", "Playlists", null, { Name: STORE_NAME, UserId: uid(), MediaType: "Video", IsPublic: false, Ids: [] }, true).then(function (r) {
        var id = r && (r.Id || r.id);
        if (!id) throw new Error("cr\u00e9ation impossible");
        return savePlan(function (d) { d.imgStore = id; }, "Rangement des images du planning cr\u00e9\u00e9").then(function () { return id; });
      });
    }
    return loadPlan(true).then(function (d) {
      if (!d.imgStore) return create();
      return getJ("Users/" + uid() + "/Items/" + d.imgStore).then(function () { return d.imgStore; }, create);
    });
  }

  function resizeImage(file, maxW, maxH, png) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var r = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
        var c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * r));
        c.height = Math.max(1, Math.round(img.naturalHeight * r));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        var type = png ? "image/png" : "image/jpeg";
        res({ b64: c.toDataURL(type, 0.86).split(",")[1], type: type });
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error("image illisible")); };
      img.src = url;
    });
  }

  // envoie l'image sur le serveur, renvoie « jf:Items/<store>/Images/Backdrop/<n>?v=… »
  function uploadImage(file, slot) {
    var size = slot === "poster" ? [800, 1200] : slot === "logo" ? [1000, 400] : [1920, 1080];
    return Promise.all([ensureStore(), resizeImage(file, size[0], size[1], slot === "logo" || /png|webp|svg/i.test(file.type))]).then(function (v) {
      var pid = v[0], img = v[1], a = api();
      return a.ajax({ type: "POST", url: a.getUrl("Items/" + pid + "/Images/Backdrop"), data: img.b64, contentType: img.type }).then(function () {
        return getJ("Users/" + uid() + "/Items/" + pid);
      }).then(function (it) {
        var n = Math.max(0, ((it && it.BackdropImageTags) || []).length - 1);
        return "jf:Items/" + pid + "/Images/Backdrop/" + n + "?v=" + Date.now().toString(36);
      });
    });
  }

  var SLOTS = [["bg", "Image de fond", "Bandeau, calendrier, cartes", "wide"], ["poster", "Affiche", "Vignettes du calendrier", "tall"], ["logo", "Logo", "Remplace le titre", "logo"]];
  var SLOT_TYPES = { bg: ["Backdrop", "Thumb", "Banner"], poster: ["Primary"], logo: ["Logo"] };

  function pickFromSeries(libId, slot, done) {
    var d = dialog("Choisir une image de la s\u00e9rie", '<div class="nfpl-empty" style="padding:1.5rem">Chargement\u2026</div>', [{ label: "Annuler" }]);
    getJ("Items/" + libId + "/Images").then(function (list) {
      var a = api(), types = SLOT_TYPES[slot];
      var imgs = (list || []).filter(function (x) { return types.indexOf(x.ImageType) >= 0; });
      if (!imgs.length) { d.body.innerHTML = '<div class="nfpl-empty" style="padding:1.5rem">Aucune image de ce type pour cette s\u00e9rie.</div>'; return; }
      d.body.innerHTML = '<div class="nfpl-pickgrid ' + slot + '">' + imgs.map(function (x, i) {
        var path = "Items/" + libId + "/Images/" + x.ImageType + (x.ImageIndex != null ? "/" + x.ImageIndex : "");
        return '<button type="button" data-pi="' + i + '" style="background-image:url(\'' + a.getUrl(path, { maxWidth: 480, tag: x.ImageTag }) + '\')"><span>' + esc(x.ImageType) +
          (x.Width ? " \u00b7 " + x.Width + "\u00d7" + x.Height : "") + "</span></button>";
      }).join("") + "</div>";
      d.body.querySelectorAll("[data-pi]").forEach(function (el) {
        el.addEventListener("click", function () {
          var x = imgs[parseInt(el.getAttribute("data-pi"), 10)];
          done("jf:Items/" + libId + "/Images/" + x.ImageType + (x.ImageIndex != null ? "/" + x.ImageIndex : "") + "?tag=" + x.ImageTag);
          d.close();
        });
      });
    }).catch(function (e) { d.body.innerHTML = '<div class="nfpl-empty" style="padding:1.5rem">Erreur : ' + esc(errMsg(e)) + "</div>"; });
  }

  /* ---------- Création / modification d'une séance ---------- */
  var COLORS = ["#e50914", "#2e7cf6", "#1db954", "#9b5cff", "#ff7a1a", "#ff3d8b", "#00bcd4", "#f2c94c"];

  function editEvent(ev, preset) {
    var isNew = !ev;
    var e = ev ? JSON.parse(JSON.stringify(ev)) : {
      id: newId(), kind: "series", title: "", time: "21:00", dur: 120, per: 1, auto: true, specials: false,
      rec: { type: "weekly", days: [5], every: 1, start: dkey(new Date()) }, color: COLORS[0], who: [], note: "", ov: {}, items: []
    };
    e.rec = e.rec || { type: "weekly", days: [5], every: 1, start: dkey(new Date()) };
    if (isNew && preset && preset.date) e.rec = { type: "once", date: preset.date, days: [pkey(preset.date).getDay()], every: 1, start: preset.date };
    var a = api();
    var body =
      '<div class="nfpl-h">Contenu</div><div class="nfpl-seg" data-g="kind">' +
        '<button data-v="series">Une s\u00e9rie</button><button data-v="list">Films / \u00e9pisodes au choix</button><button data-v="free">S\u00e9ance libre</button></div>' +
      '<div class="e-content" style="margin-top:.7rem"></div>' +
      '<div class="nfpl-grid" style="margin-top:.7rem"><label class="nfpl-f full"><span>Titre (facultatif)</span><input type="text" class="e-title" value="' + escA(e.title || "") + '" placeholder="ex. Vendredi Adventure Time"></label></div>' +
      '<div class="nfpl-h">Quand</div><div class="nfpl-seg" data-g="rec"><button data-v="weekly">Toutes les semaines</button><button data-v="once">Une seule fois</button></div>' +
      '<div class="e-rec" style="margin-top:.7rem"></div>' +
      '<div class="nfpl-grid" style="margin-top:.6rem"><label class="nfpl-f"><span>Heure</span><input type="time" class="e-time" value="' + escA(e.time || "21:00") + '"></label>' +
        '<label class="nfpl-f e-durf"><span>Dur\u00e9e</span><div class="nfpl-inl"><select class="e-durmode"><option value="auto">Automatique (selon les \u00e9pisodes)</option>' +
          '<option value="fixed">Fixe</option></select><input type="number" min="15" step="5" class="e-dur" value="' + (e.dur || 120) + '" title="minutes"></div></label>' +
        '<label class="nfpl-f e-pausef"><span>Pause entre deux \u00e9pisodes (min)</span><input type="number" min="0" max="60" class="e-pause" value="' + (e.pause || 0) + '"></label></div>' +
      '<div class="nfpl-durprev"><span class="material-icons">schedule</span><span class="e-durprev">\u2026</span></div>' +
      '<div class="nfpl-h">Qui</div><div class="e-who nfpl-checks"></div>' +
      '<label class="nfpl-f" style="margin-top:.5rem"><span>Autres participants (s\u00e9par\u00e9s par des virgules)</span><input type="text" class="e-whox"></label>' +
      '<div class="nfpl-h">D\u00e9tails</div><div class="nfpl-grid"><label class="nfpl-f full"><span>Note</span><input type="text" class="e-note" value="' + escA(e.note || "") + '" placeholder="ex. sur Discord, VF"></label></div>' +
      '<div class="nfpl-f" style="margin-top:.6rem"><span>Couleur</span><div class="nfpl-colors">' + COLORS.map(function (c) {
        return '<button type="button" data-color="' + c + '" style="background:' + c + '"></button>';
      }).join("") + "</div></div>" +
      '<div class="nfpl-h">Images personnalisées <small style="text-transform:none;letter-spacing:0;color:#666">(facultatif — sinon celles de la série)</small></div>' +
      '<div class="e-imgs nfpl-slots"></div>';

    var d = dialog(isNew ? "Nouvelle s\u00e9ance" : "Modifier la s\u00e9ance", body, [
      { label: "Annuler" },
      { label: '<span class="material-icons">save</span>Enregistrer', pri: true, act: function (dd) { return save(dd); } }
    ]);
    var b = d.body;
    var epList = [], origAnchor = JSON.stringify(e.anchor || null);
    if (isNew) { e.durMode = "auto"; e.epMode = "count"; e.pause = 0; }

    /* --- durée et nombre d'épisodes : interface + aperçu exact --- */
    function readDur(t) {
      var em = b.querySelector(".e-epmode"), dm = b.querySelector(".e-durmode"), pe = b.querySelector(".e-per");
      t.epMode = em ? em.value : (t.epMode || "count");
      t.durMode = t.kind === "free" || t.epMode === "fit" ? "fixed" : (dm ? dm.value : "auto");
      t.dur = Math.max(15, parseInt(b.querySelector(".e-dur").value, 10) || 120);
      t.pause = Math.max(0, parseInt(b.querySelector(".e-pause").value, 10) || 0);
      if (pe) t.per = Math.max(1, parseInt(pe.value, 10) || 1);
      return t;
    }
    function syncDurUi() {
      var em = b.querySelector(".e-epmode"), dm = b.querySelector(".e-durmode"), pe = b.querySelector(".e-per");
      var fit = !!(em && em.value === "fit"), free = e.kind === "free" || (e.kind === "series" && e.track === false && false);
      if (pe) pe.style.display = fit ? "none" : "";
      if (fit || free) dm.value = "fixed";
      else if (!dm.getAttribute("data-init")) { dm.value = e.durMode === "fixed" ? "fixed" : "auto"; }
      dm.setAttribute("data-init", "1");
      dm.disabled = fit || e.kind === "free";
      dm.style.display = e.kind === "free" ? "none" : "";
      b.querySelector(".e-dur").style.display = dm.value === "fixed" ? "" : "none";
      b.querySelector(".e-durf > span").textContent = fit ? "Dur\u00e9e du cr\u00e9neau" : "Dur\u00e9e";
      b.querySelector(".e-pausef").style.display = e.kind === "free" || !tracks(e) && e.kind !== "series" ? "none" : "";
      previewDur();
    }
    var prevT = null;
    function previewDur() {
      clearTimeout(prevT);
      prevT = setTimeout(function () {
        var out = b.querySelector(".e-durprev");
        if (!out) return;
        readRec();
        var t = readDur(JSON.parse(JSON.stringify(e)));
        delete t.id;
        var sel = b.querySelector(".e-ep");
        if (sel && sel.selectedIndex >= 0 && sel.options[sel.selectedIndex] && sel.options[sel.selectedIndex].getAttribute("data-id")) {
          var ix = parseInt(sel.value, 10);
          t.anchor = { id: sel.options[sel.selectedIndex].getAttribute("data-id"), idx: ix, date: nextUpcomingKey(t) };
        }
        var k = nextUpcomingKey(t), st = atTime(k, t.time);
        if (t.kind === "free" || !(t.seriesId || t.ext || (t.items || []).length)) {
          out.textContent = "Prochaine s\u00e9ance : " + dayLabel(st).toLowerCase() + " \u00b7 " + hm(st) + " \u2192 " + hm(new Date(st.getTime() + t.dur * 60000)) + " (" + fmtDur(t.dur) + ")";
          return;
        }
        if (t.kind === "series" && t.track !== false && t.ext && !(t.ext.eps || []).length) { out.textContent = "Chargement des \u00e9pisodes\u2026"; return; }
        contentList(t).then(function (list) {
          var en = sessionEntries(t, list, k), mins = sessionMinWith(t, list, k);
          var known = en.filter(function (x) { return x.RunTimeTicks || x._rt; }).length;
          out.innerHTML = "Prochaine s\u00e9ance : <b>" + esc(dayLabel(st).toLowerCase()) + " \u00b7 " + hm(st) + " \u2192 " + hm(new Date(st.getTime() + mins * 60000)) + "</b> \u00b7 " +
            (isFreeEp(t, k) ? "\u00e9pisode au choix (\u2248 " + fmtDur(mins) + ")" :
              en.length ? en.length + " " + (t.kind === "series" ? "\u00e9pisode" : "\u00e9l\u00e9ment") + (en.length > 1 ? "s" : "") + " \u00b7 " + fmtDur(mins) +
                (en.length ? ' <small style="color:#888">(' + esc(entryLabel(en[0]).split(" \u00b7 ")[0]) + (en.length > 1 ? " \u2192 " + esc(entryLabel(en[en.length - 1]).split(" \u00b7 ")[0]) : "") + ")</small>" : "") +
                (known < en.length ? ' <small style="color:#ffb74d">' + (en.length - known) + " dur\u00e9e(s) estim\u00e9e(s)</small>" : "") : "fin de la liste");
        });
      }, 200);
    }
    e.img = e.img || {};

    function libIdOf() { return e.kind === "series" ? (e.seriesId || e._lib || null) : null; }
    function renderImgs() {
      var box = b.querySelector(".e-imgs"), auto = baseVisuals(e);
      box.innerHTML = SLOTS.map(function (sl) {
        var cur = e.img[sl[0]], prev = cur ? resolveImg(cur, 600) : (auto[sl[0]] || "");
        return '<div class="nfpl-slot" data-slot="' + sl[0] + '"><div class="nfpl-slotprev ' + sl[3] + (cur ? " custom" : "") + '" style="' +
          (prev ? "background-image:url('" + escA(prev) + "')" : "") + '">' + (cur ? '<span class="nfpl-slottag">Perso</span>' : prev ? '<span class="nfpl-slottag auto">Auto</span>' : "<em>Aucune</em>") +
          '</div><b>' + sl[1] + "</b><small>" + sl[2] + '</small><div class="nfpl-slotacts">' +
          '<button type="button" class="nfpl-btn sm" data-im="up"><span class="material-icons">upload</span>Importer</button>' +
          '<button type="button" class="nfpl-btn sm" data-im="url"><span class="material-icons">link</span>Lien</button>' +
          (libIdOf() ? '<button type="button" class="nfpl-btn sm" data-im="pick"><span class="material-icons">collections</span>Série</button>' : "") +
          (cur ? '<button type="button" class="nfpl-btn sm" data-im="rm" title="Revenir à l’image automatique"><span class="material-icons">close</span></button>' : "") +
          '</div><div class="nfpl-urlrow" hidden><input type="text" placeholder="https://…/image.jpg"><button type="button" class="nfpl-btn sm pri" data-im="urlok">OK</button></div>' +
          '<input type="file" accept="image/*" hidden></div>';
      }).join("");
    }
    b.addEventListener("click", function (ev3) {
      var btn = ev3.target.closest("[data-im]");
      if (!btn) return;
      var slotEl = btn.closest("[data-slot]"), slot = slotEl.getAttribute("data-slot"), what = btn.getAttribute("data-im");
      if (what === "up") slotEl.querySelector('input[type="file"]').click();
      else if (what === "url") { var r = slotEl.querySelector(".nfpl-urlrow"); r.hidden = !r.hidden; if (!r.hidden) r.querySelector("input").focus(); }
      else if (what === "urlok") {
        var v = slotEl.querySelector(".nfpl-urlrow input").value.trim();
        if (!/^https?:\/\/\S+$/i.test(v)) { toast("Colle une adresse d’image (https://…)"); return; }
        e.img[slot] = v; renderImgs();
      }
      else if (what === "rm") { delete e.img[slot]; renderImgs(); }
      else if (what === "pick") pickFromSeries(libIdOf(), slot, function (val) { e.img[slot] = val; renderImgs(); });
    });
    b.addEventListener("change", function (ev3) {
      var inp = ev3.target;
      if (!(inp.type === "file" && inp.closest("[data-slot]")) || !inp.files || !inp.files[0]) return;
      var slotEl = inp.closest("[data-slot]"), slot = slotEl.getAttribute("data-slot"), prev = slotEl.querySelector(".nfpl-slotprev");
      prev.classList.add("busy");
      prev.innerHTML = "<em>Envoi…</em>";
      uploadImage(inp.files[0], slot).then(function (val) { e.img[slot] = val; renderImgs(); toast("Image importée"); },
        function (err) { toast("Envoi impossible : " + errMsg(err)); renderImgs(); });
    });
    b.addEventListener("keydown", function (ev3) {
      if (ev3.key === "Enter" && ev3.target.closest(".nfpl-urlrow")) { ev3.preventDefault(); ev3.target.closest(".nfpl-urlrow").querySelector("[data-im=urlok]").click(); }
    });

    function seg(g, v) { b.querySelectorAll('[data-g="' + g + '"] button').forEach(function (x) { x.classList.toggle("on", x.getAttribute("data-v") === v); }); }
    function paintColor() { b.querySelectorAll("[data-color]").forEach(function (x) { x.classList.toggle("on", x.getAttribute("data-color") === e.color); }); }

    /* --- contenu --- */
    function renderContent() {
      seg("kind", e.kind);
      var box = b.querySelector(".e-content");
      if (e.kind === "free") { box.innerHTML = '<p class="nfpl-hint">S\u00e9ance sans contenu pr\u00e9cis (film choisi sur place, jeu, etc.).</p>'; return; }
      var picked = "";
      if (e.kind === "series" && e.seriesId) {
        picked = '<div class="nfpl-pick"><img src="' + a.getImageUrl(e.seriesId, { type: "Primary", maxHeight: 120 }) + '" alt="" onerror="this.style.visibility=\'hidden\'"><b>' +
          esc(e.seriesName || "") + '<br><small class="nfpl-hint">\u2714 Dans la m\u00e9diath\u00e8que</small></b><button type="button" class="nfpl-btn sm" data-x="unpick">Changer</button></div>';
      } else if (e.kind === "series" && e.ext) {
        picked = '<div class="nfpl-pick"><img src="' + escA(e.ext.poster || "") + '" alt="" onerror="this.style.visibility=\'hidden\'"><b>' + esc(e.ext.name) +
          (e.ext.year ? " (" + e.ext.year + ")" : "") + '<br><small class="nfpl-hint e-extinfo">' + esc(extInfo(e.ext)) + "</small></b>" +
          '<button type="button" class="nfpl-btn sm" data-x="extupd" title="Re-t\u00e9l\u00e9charger la liste des \u00e9pisodes"><span class="material-icons">sync</span></button>' +
          '<button type="button" class="nfpl-btn sm" data-x="unpick">Changer</button></div>';
      }
      box.innerHTML = (e.kind === "series" && (e.seriesId || e.ext) ? picked :
          '<label class="nfpl-f"><span>' + (e.kind === "series" ? "Rechercher une s\u00e9rie (m\u00e9diath\u00e8que, TMDB, IMDb)" : "Ajouter des films ou des \u00e9pisodes (m\u00e9diath\u00e8que, TMDB, IMDb)") +
            '</span><input type="search" class="e-q" placeholder="Titre, lien TMDB / IMDb, tt1234567\u2026"></label><div class="nfpl-res"></div>') +
        (e.kind === "list" ? '<div class="nfpl-items" style="margin-top:.6rem"></div>' : "") +
        (e.kind === "series" ? '<div class="nfpl-seg" data-g="track" style="margin-top:.8rem"><button data-v="1">Suivre les \u00e9pisodes dans l\u2019ordre</button>' +
          '<button data-v="0">Pas d\u2019\u00e9pisode pr\u00e9cis</button></div>' : "") +
        (e.kind === "series" && e.track === false ? '<p class="nfpl-hint">On d\u00e9cide sur place. \u00ab Lancer \u00bb reprendra la s\u00e9rie l\u00e0 o\u00f9 vous en \u00eates (si elle est dans la m\u00e9diath\u00e8que).</p>' :
        '<div class="nfpl-grid" style="margin-top:.7rem">' +
          (e.kind === "series" && (e.seriesId || e.ext) ? '<label class="nfpl-f full"><span>Prochain \u00e9pisode \u00e0 regarder</span><select class="e-ep"><option>Chargement\u2026</option></select></label>' : "") +
          (e.kind === "list" ? '<label class="nfpl-f full"><span>Prochain \u00e9l\u00e9ment \u00e0 regarder</span><select class="e-ep"></select></label>' : "") +
          '<label class="nfpl-f"><span>' + (e.kind === "series" ? "\u00c9pisodes par s\u00e9ance" : "\u00c9l\u00e9ments par s\u00e9ance") + '</span><div class="nfpl-inl">' +
            '<select class="e-epmode"><option value="count"' + (e.epMode !== "fit" ? " selected" : "") + '>Nombre fixe</option><option value="fit"' + (e.epMode === "fit" ? " selected" : "") +
            '>Autant que le cr\u00e9neau le permet</option></select><input type="number" min="1" max="50" class="e-per" value="' + (e.per || 1) + '"></div></label>' +
          '<label class="nfpl-f"><span>Apr\u00e8s chaque s\u00e9ance</span><select class="e-auto"><option value="1"' + (e.auto !== false ? " selected" : "") +
            '>Avancer automatiquement</option><option value="0"' + (e.auto === false ? " selected" : "") + ">J\u2019indique \u00ab S\u00e9ance faite \u00bb</option></select></label>" +
        "</div>" +
        (e.kind === "series" ? '<div class="nfpl-checks" style="margin-top:.5rem"><label><input type="checkbox" class="e-sp"' + (e.specials ? " checked" : "") + "> Inclure les \u00e9pisodes sp\u00e9ciaux (saison 0)</label></div>" : "")) +
        '<details class="nfpl-hint" style="margin-top:.7rem"><summary style="cursor:pointer">Titres hors m\u00e9diath\u00e8que : ' +
          (tmdbKey() ? "TMDB (cl\u00e9 enregistr\u00e9e, titres en fran\u00e7ais)" : "TVmaze (gratuit, titres en anglais)") + "</summary>" +
          '<label class="nfpl-f" style="margin-top:.5rem"><span>Cl\u00e9 API TMDB (facultative, gratuite sur themoviedb.org \u2192 Param\u00e8tres \u2192 API). ' +
          "Enregistr\u00e9e sur cet appareil seulement ; les amis n\u2019en ont pas besoin.</span>" +
          '<input type="text" class="e-tmdbkey" autocomplete="off" spellcheck="false" value="' + escA(tmdbKey()) + '" placeholder="cl\u00e9 API (v3) ou jeton de lecture (v4)"></label></details>';
      if (e.kind === "list") renderItems();
      if (e.kind === "series") seg("track", e.track === false ? "0" : "1");
      if (e.kind === "series" && e.track !== false && (e.seriesId || e.ext)) loadEpisodesSel();
      var q = box.querySelector(".e-q");
      if (q) {
        var t = null;
        q.addEventListener("input", function () { clearTimeout(t); t = setTimeout(function () { search(q.value.trim()); }, 300); });
        q.focus();
      }
    }

    function parseIds(t) {
      var m, ids = {};
      if ((m = /\b(tt\d{5,})\b/i.exec(t))) ids.Imdb = m[1].toLowerCase();
      if ((m = /themoviedb\.org\/(?:tv|movie)\/(\d+)/i.exec(t))) ids.Tmdb = m[1];
      else if ((m = /^tmdb[:\s#-]*(\d+)$/i.exec(t))) ids.Tmdb = m[1];
      if ((m = /^tvdb[:\s#-]*(\d+)$/i.exec(t))) ids.Tvdb = m[1];
      return Object.keys(ids).length ? ids : null;
    }

    function pickExtSeries(r) {
      var ids = r.ProviderIds || {};
      var x = { name: r.Name, year: r.ProductionYear || null, tmdb: ids.Tmdb || "", imdb: ids.Imdb || "", tvdb: ids.Tvdb || "", poster: r.ImageUrl || "" };
      libMatch(x, "Series").then(function (m) {
        if (m) { e.seriesId = m.Id; e.seriesName = m.Name; e.ext = null; e.anchor = null; toast("D\u00e9j\u00e0 dans ta m\u00e9diath\u00e8que !"); renderContent(); return; }
        e.seriesId = null; e.seriesName = x.name; e.ext = x; e.anchor = null;
        renderContent();
        fetchExtEpisodes(x).then(function () { if (e.ext === x) renderContent(); }, function () {
          if (e.ext !== x) return;
          x.eps = [];
          var inf = b.querySelector(".e-extinfo");
          if (inf) inf.textContent = "\u26a0 Liste des \u00e9pisodes introuvable (TVmaze / TMDB). Ajoute une cl\u00e9 TMDB ou essaie un autre r\u00e9sultat.";
        });
      });
    }

    function pickExtMovie(r) {
      var ids = r.ProviderIds || {};
      var x = { name: r.Name, year: r.ProductionYear || null, tmdb: ids.Tmdb || "", imdb: ids.Imdb || "", poster: r.ImageUrl || "" };
      libMatch(x, "Movie").then(function (m) {
        e.items = e.items || [];
        if (m) e.items.push({ id: m.Id, name: m.Name, type: "Movie" });
        else e.items.push({ id: "x:" + (x.tmdb ? "tmdb:" + x.tmdb : x.imdb ? "imdb:" + x.imdb : "n:" + x.name), name: x.name, type: "Movie", ext: true,
          year: x.year, tmdb: x.tmdb, imdb: x.imdb, poster: x.poster });
        renderItems();
      });
    }

    var sTok = 0;
    function search(term) {
      var res = b.querySelector(".nfpl-res");
      if (!term) { res.innerHTML = ""; return; }
      var tk = ++sTok, ids = parseIds(term), kindR = e.kind === "series" ? "Series" : "Movie";
      res.innerHTML = '<div class="nfpl-group">Dans la m\u00e9diath\u00e8que</div><div class="g-lib"><div class="nfpl-wait">\u2026</div></div>' +
        '<div class="nfpl-group">Sur TMDB / IMDb</div><div class="g-ext"><div class="nfpl-wait">Recherche\u2026</div></div>';

      (ids ? Promise.resolve({ Items: [] }) : getJ("Users/" + uid() + "/Items", {
        SearchTerm: term, Recursive: true, Limit: 10, IncludeItemTypes: e.kind === "series" ? "Series" : "Movie,Episode",
        ImageTypeLimit: 1, EnableImageTypes: "Primary", Fields: "ProductionYear"
      })).then(function (r) {
        if (tk !== sTok) return;
        var items = r.Items || [], g = b.querySelector(".g-lib");
        g.innerHTML = items.length ? items.map(function (it, i) {
          var img = it.ImageTags && it.ImageTags.Primary ? a.getImageUrl(it.Id, { type: "Primary", maxHeight: 100, tag: it.ImageTags.Primary }) :
            it.SeriesId ? a.getImageUrl(it.SeriesId, { type: "Primary", maxHeight: 100 }) : "";
          return '<div data-i="' + i + '"><img src="' + img + '" alt="" onerror="this.style.visibility=\'hidden\'"><span>' + esc(entryLabel(it) || it.Name) +
            (it.SeriesName && it.Type === "Episode" ? ' <small style="color:#888">(' + esc(it.SeriesName) + ")</small>" : "") +
            (it.ProductionYear ? ' <small style="color:#888">' + it.ProductionYear + "</small>" : "") + "</span></div>";
        }).join("") : '<div class="nfpl-wait">' + (ids ? "\u2014" : "Aucun r\u00e9sultat") + "</div>";
        g.querySelectorAll("[data-i]").forEach(function (el) {
          el.addEventListener("click", function () {
            var it = items[parseInt(el.getAttribute("data-i"), 10)];
            if (e.kind === "series") { e.seriesId = it.Id; e.seriesName = it.Name; e.ext = null; e.anchor = null; renderContent(); }
            else {
              e.items = e.items || [];
              e.items.push({ id: it.Id, name: it.Type === "Episode" ? entryLabel(it) : it.Name, type: it.Type, series: it.Type === "Episode" ? it.SeriesName : "", sid: it.SeriesId || "" });
              renderItems();
            }
          });
        });
      }).catch(function () {});

      send("POST", "Items/RemoteSearch/" + kindR, null, { SearchInfo: { Name: ids ? "" : term, ProviderIds: ids || {} }, IncludeDisabledProviders: false }, true)
        .then(function (list) {
          if (tk !== sTok) return;
          list = (list || []).slice(0, 12);
          var g = b.querySelector(".g-ext");
          g.innerHTML = list.length ? list.map(function (r, i) {
            var pid = r.ProviderIds || {};
            return '<div data-x-i="' + i + '"><img src="' + escA(r.ImageUrl || "") + '" alt="" onerror="this.style.visibility=\'hidden\'"><span>' + esc(r.Name) +
              (r.ProductionYear ? ' <small style="color:#888">' + r.ProductionYear + "</small>" : "") +
              ' <small style="color:#666">' + esc([pid.Tmdb ? "TMDB" : "", pid.Imdb ? "IMDb" : "", r.SearchProviderName || ""].filter(Boolean).join(" \u00b7 ")) + "</small></span></div>";
          }).join("") : '<div class="nfpl-wait">Aucun r\u00e9sultat</div>';
          g.querySelectorAll("[data-x-i]").forEach(function (el) {
            el.addEventListener("click", function () {
              var r = list[parseInt(el.getAttribute("data-x-i"), 10)];
              if (kindR === "Series") pickExtSeries(r); else pickExtMovie(r);
            });
          });
        }).catch(function (err) {
          if (tk !== sTok) return;
          b.querySelector(".g-ext").innerHTML = '<div class="nfpl-wait">Recherche TMDB indisponible (' + esc(errMsg(err)) + ")</div>";
        });
    }

    function renderItems() {
      var box = b.querySelector(".nfpl-items");
      if (!box) return;
      box.innerHTML = (e.items || []).map(function (x, i) {
        return '<div><span>' + (i + 1) + ". " + (x.ext ? "\ud83c\udf10 " : "") + esc((x.series ? x.series + " \u00b7 " : "") + x.name + (x.ext && x.year ? " (" + x.year + ")" : "")) + "</span>" +
          '<button type="button" class="nfpl-ic" data-x="up" data-i="' + i + '"><span class="material-icons">arrow_upward</span></button>' +
          '<button type="button" class="nfpl-ic" data-x="down" data-i="' + i + '"><span class="material-icons">arrow_downward</span></button>' +
          '<button type="button" class="nfpl-ic" data-x="rm" data-i="' + i + '"><span class="material-icons">close</span></button></div>';
      }).join("") || '<p class="nfpl-hint">Ajoute des \u00e9l\u00e9ments avec la recherche : ils seront regard\u00e9s dans cet ordre.</p>';
      var sel = b.querySelector(".e-ep");
      if (sel) {
        var cur = Math.min(baseIndex(e, (e.items || []).map(function (x) { return { Id: x.id }; })), Math.max(0, (e.items || []).length - 1));
        sel.innerHTML = (e.items || []).map(function (x, i) {
          return '<option value="' + i + '" data-id="' + x.id + '"' + (i === cur ? " selected" : "") + ">" + (i + 1) + ". " + esc(x.name) + "</option>";
        }).join("");
      }
    }

    function loadEpisodesSel() {
      var sel = b.querySelector(".e-ep");
      var tmp = { kind: "series", seriesId: e.seriesId, ext: e.ext, specials: b.querySelector(".e-sp") ? b.querySelector(".e-sp").checked : e.specials };
      contentList(tmp).then(function (list) {
        epList = list;
        if (!list.length) { sel.innerHTML = "<option>Aucun \u00e9pisode trouv\u00e9</option>"; return; }
        var cur;
        if (e.anchor) cur = Math.min(Math.max(0, startIndex(Object.assign({}, e, { specials: tmp.specials }), list, nextUpcomingKey(e))), list.length - 1);
        else {
          cur = 0;
          for (var i = 0; i < list.length; i++) if (!(list[i].UserData && list[i].UserData.Played)) { cur = i; break; }
        }
        sel.innerHTML = list.map(function (ep, i) {
          return '<option value="' + i + '" data-id="' + ep.Id + '"' + (i === cur ? " selected" : "") + ">" + esc(entryLabel(ep)) + (ep.UserData && ep.UserData.Played ? " \u2713" : "") + "</option>";
        }).join("");
        sel.setAttribute("data-orig", String(cur));
        previewDur();
      });
    }

    /* --- récurrence --- */
    function renderRec() {
      seg("rec", e.rec.type);
      var box = b.querySelector(".e-rec"), r = e.rec;
      if (r.type === "once") {
        box.innerHTML = '<div class="nfpl-grid"><label class="nfpl-f"><span>Date</span><input type="date" class="r-date" value="' + escA(r.date || dkey(new Date())) + '"></label></div>';
        return;
      }
      var days = r.days && r.days.length ? r.days : [5];
      box.innerHTML = '<div class="nfpl-days">' + [1, 2, 3, 4, 5, 6, 0].map(function (dd) {
        return '<label class="' + (days.indexOf(dd) >= 0 ? "on" : "") + '"><input type="checkbox" value="' + dd + '"' + (days.indexOf(dd) >= 0 ? " checked" : "") + ">" + JOURS_C[dd] + "</label>";
      }).join("") + "</div>" +
        '<div class="nfpl-grid" style="margin-top:.6rem"><label class="nfpl-f"><span>Fr\u00e9quence</span><select class="r-every">' +
          [[1, "Chaque semaine"], [2, "Une semaine sur deux"], [3, "Toutes les 3 semaines"], [4, "Toutes les 4 semaines"]].map(function (x) {
            return '<option value="' + x[0] + '"' + ((r.every || 1) === x[0] ? " selected" : "") + ">" + x[1] + "</option>";
          }).join("") + "</select></label>" +
          '<label class="nfpl-f"><span>\u00c0 partir du</span><input type="date" class="r-start" value="' + escA(r.start || dkey(new Date())) + '"></label>' +
          '<label class="nfpl-f"><span>Jusqu\u2019au (facultatif)</span><input type="date" class="r-until" value="' + escA(r.until || "") + '"></label></div>';
      box.querySelectorAll(".nfpl-days input").forEach(function (cb) {
        cb.addEventListener("change", function () { cb.parentNode.classList.toggle("on", cb.checked); });
      });
    }

    /* --- participants --- */
    var who = [].concat(e.who || []);
    getJ("Users").then(function (users) {
      var names = (users || []).map(function (u) { return u.Name; });
      b.querySelector(".e-who").innerHTML = names.map(function (n) {
        return '<label><input type="checkbox" value="' + escA(n) + '"' + (who.indexOf(n) >= 0 ? " checked" : "") + "> " + esc(n) + "</label>";
      }).join("");
      b.querySelector(".e-whox").value = who.filter(function (n) { return names.indexOf(n) < 0; }).join(", ");
    }).catch(function () { b.querySelector(".e-whox").value = who.join(", "); });

    b.addEventListener("click", function (ev2) {
      var s = ev2.target.closest(".nfpl-seg button");
      if (s) {
        var g = s.parentNode.getAttribute("data-g"), v = s.getAttribute("data-v");
        if (g === "kind" && v !== e.kind) { e.kind = v; e.anchor = null; renderContent(); }
        if (g === "track") { e.track = v === "1"; renderContent(); }
        if (g === "rec") { readRec(); e.rec.type = v; if (v === "once" && !e.rec.date) e.rec.date = e.rec.start || dkey(new Date()); renderRec(); }
        return;
      }
      var c = ev2.target.closest("[data-color]");
      if (c) { e.color = c.getAttribute("data-color"); paintColor(); return; }
      var x = ev2.target.closest("[data-x]");
      if (!x) return;
      var act = x.getAttribute("data-x"), i = parseInt(x.getAttribute("data-i"), 10);
      if (act === "unpick") { e.seriesId = null; e.seriesName = ""; e.ext = null; e.anchor = null; renderContent(); }
      else if (act === "extupd" && e.ext) {
        var inf = b.querySelector(".e-extinfo");
        if (inf) inf.textContent = "Mise \u00e0 jour\u2026";
        var xx = e.ext;
        fetchExtEpisodes(xx).then(function () { if (e.ext === xx) renderContent(); }, function () { if (inf) inf.textContent = "\u26a0 \u00c9chec de la mise \u00e0 jour"; });
      }
      else if (act === "rm") { e.items.splice(i, 1); renderItems(); }
      else if (act === "up" && i > 0) { var t1 = e.items[i - 1]; e.items[i - 1] = e.items[i]; e.items[i] = t1; renderItems(); }
      else if (act === "down" && i < e.items.length - 1) { var t2 = e.items[i + 1]; e.items[i + 1] = e.items[i]; e.items[i] = t2; renderItems(); }
    });
    b.addEventListener("change", function (ev2) {
      if (ev2.target.classList.contains("e-sp")) loadEpisodesSel();
      if (ev2.target.classList.contains("e-tmdbkey")) {
        lsSet("nf_tmdb_key", ev2.target.value.trim());
        toast(ev2.target.value.trim() ? "Cl\u00e9 TMDB enregistr\u00e9e sur cet appareil" : "Cl\u00e9 TMDB supprim\u00e9e");
        if (e.ext) { var xx2 = e.ext; fetchExtEpisodes(xx2).then(function () { if (e.ext === xx2) renderContent(); }, function () {}); }
      }
    });

    function readRec() {
      var r = e.rec;
      if (r.type === "once") { var dt = b.querySelector(".r-date"); if (dt) r.date = dt.value; return; }
      var days = [];
      b.querySelectorAll(".nfpl-days input").forEach(function (cb) { if (cb.checked) days.push(parseInt(cb.value, 10)); });
      if (days.length) r.days = days;
      var ev3 = b.querySelector(".r-every"); if (ev3) r.every = parseInt(ev3.value, 10) || 1;
      var s0 = b.querySelector(".r-start"); if (s0) r.start = s0.value || dkey(new Date());
      var u0 = b.querySelector(".r-until"); if (u0) r.until = u0.value || "";
    }

    function save(dd) {
      readRec();
      e.title = b.querySelector(".e-title").value.trim();
      e.time = b.querySelector(".e-time").value || "21:00";
      readDur(e);
      e.note = b.querySelector(".e-note").value.trim();
      var w = [];
      b.querySelectorAll(".e-who input:checked").forEach(function (cb) { w.push(cb.value); });
      e.who = w.concat(b.querySelector(".e-whox").value.split(",").map(function (s) { return s.trim(); }).filter(Boolean));
      if (e.kind === "series" && !e.seriesId && !e.ext) { toast("Choisis une s\u00e9rie"); return false; }
      if (e.kind === "series" && e.track !== false && !e.seriesId && !(e.ext.eps || []).length) { toast("La liste des \u00e9pisodes n\u2019est pas encore charg\u00e9e (ou choisis \u00ab Pas d\u2019\u00e9pisode pr\u00e9cis \u00bb)"); return false; }
      if (e.kind === "series" && e.ext) e.seriesName = e.ext.name;
      if (e.kind === "list" && !(e.items || []).length) { toast("Ajoute au moins un film ou un \u00e9pisode"); return false; }
      if (e.rec.type === "once" && !e.rec.date) { toast("Choisis une date"); return false; }
      if (e.rec.type === "weekly" && !(e.rec.days || []).length) { toast("Choisis au moins un jour"); return false; }
      if (e.kind === "series" && e.track === false) {
        /* pas d'épisode précis : on garde l'ancien point de départ au cas où on réactive le suivi */
      } else if (e.kind !== "free") {
        e.auto = b.querySelector(".e-auto").value !== "0";
        var sp = b.querySelector(".e-sp");
        e.specials = !!(sp && sp.checked);
        var sel = b.querySelector(".e-ep");
        if (sel && sel.selectedIndex >= 0 && sel.options[sel.selectedIndex].getAttribute("data-id")) {
          var idx = parseInt(sel.value, 10), changed = sel.getAttribute("data-orig") !== String(idx) || !e.anchor;
          if (e.kind === "list") changed = !e.anchor || baseIndex(e, (e.items || []).map(function (x) { return { Id: x.id }; })) !== idx;
          if (changed) e.anchor = anchorFor(e.kind === "series" ? epList[idx] : { Id: ((e.items || [])[idx] || {}).id }, idx, nextUpcomingKey(e));
        }
        if (!e.anchor) e.anchor = { idx: 0, date: nextUpcomingKey(e) };
        if (e.auto === false && e.anchor) delete e.anchor.date;
        if (e.auto !== false && e.anchor && !e.anchor.date) e.anchor.date = nextUpcomingKey(e);
      } else {
        delete e.anchor;
      }
      if (JSON.stringify(e.anchor || null) === origAnchor) { /* inchangé */ }
      delete e._lib;
      if (e.img && !Object.keys(e.img).length) delete e.img;
      // durée de référence = celle de la prochaine séance (sert aussi à l'export .ics)
      var estP = durAuto(e) ? contentList(e).then(function (list) { e.dur = sessionMinWith(e, list, nextUpcomingKey(e)); }).catch(function () {}) : Promise.resolve();
      return estP.then(function () { return savePlan(function (dt) {
        var i = -1;
        dt.events.forEach(function (x, j) { if (x.id === e.id) i = j; });
        if (i >= 0) dt.events[i] = e; else dt.events.push(e);
      }, noteFor(e, isNew ? "S\u00e9ance cr\u00e9\u00e9e" : "S\u00e9ance modifi\u00e9e")); }).then(function () { toast(isNew ? "S\u00e9ance cr\u00e9\u00e9e" : "S\u00e9ance enregistr\u00e9e"); if (tab === "past") tab = "cal"; return true; });
    }

    renderContent();
    renderRec();
    paintColor();
    renderImgs();
    var _rc = renderContent;
    renderContent = function () { _rc(); renderImgs(); syncDurUi(); };
    syncDurUi();
    b.addEventListener("input", function (ev4) {
      if (ev4.target.matches(".e-per, .e-dur, .e-pause, .e-time, .r-date, .r-start")) previewDur();
    });
    b.addEventListener("change", function (ev4) {
      if (ev4.target.matches(".e-epmode, .e-durmode")) syncDurUi();
      else if (ev4.target.matches(".e-ep, .e-sp, .r-every, .r-until, .nfpl-days input")) previewDur();
    });
    b.addEventListener("click", function (ev4) { if (ev4.target.closest(".nfpl-seg button")) setTimeout(syncDurUi, 0); });
  }

  /* ---------- Export .ics ---------- */
  function icsDate(d) { return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "T" + pad(d.getHours()) + pad(d.getMinutes()) + "00"; }
  function icsEsc(s) { return String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n"); }
  function downloadIcs(evs, name) {
    var now = new Date(), stamp = now.getUTCFullYear() + pad(now.getUTCMonth() + 1) + pad(now.getUTCDate()) + "T" + pad(now.getUTCHours()) + pad(now.getUTCMinutes()) + "00Z";
    var L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Jellyflix//Planning//FR", "CALSCALE:GREGORIAN"];
    evs.forEach(function (ev) {
      var r = ev.rec || {}, first = firstKey(ev);
      if (!first) return;
      L.push("BEGIN:VEVENT", "UID:" + ev.id + "@jellyflix", "DTSTAMP:" + stamp, "DTSTART:" + icsDate(atTime(first, ev.time)), "DURATION:PT" + sessionMin(ev, nextUpcomingKey(ev)) + "M",
        "SUMMARY:" + icsEsc("\ud83c\udfac " + titleOf(ev)));
      if (r.type !== "once") {
        var rule = "RRULE:FREQ=WEEKLY;INTERVAL=" + (r.every || 1) + ";BYDAY=" + (r.days && r.days.length ? r.days : [pkey(first).getDay()]).map(function (x) { return ICS_DAYS[x]; }).join(",");
        if (r.until) rule += ";UNTIL=" + r.until.replace(/-/g, "") + "T235959";
        L.push(rule);
        var ex = Object.keys(ev.ov || {}).filter(function (k) { return ev.ov[k].cancel || ev.ov[k].hide; });
        if (ex.length) L.push("EXDATE:" + ex.map(function (k) { return icsDate(atTime(k, ev.time)); }).join(","));
      }
      L.push("DESCRIPTION:" + icsEsc([ev.note, ev.who && ev.who.length ? "Avec : " + [].concat(ev.who).join(", ") : "", "Jellyflix"].filter(Boolean).join("\n")));
      L.push("BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", "DESCRIPTION:" + icsEsc(titleOf(ev)), "END:VALARM", "END:VEVENT");
    });
    L.push("END:VCALENDAR");
    var blob = new Blob([L.join("\r\n")], { type: "text/calendar;charset=utf-8" });
    var u = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = u; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
  }

  /* ---------- Bloc « Au programme » sur l'accueil ---------- */
  function upcoming(maxDays, max) {
    var now = new Date(), out = [];
    plan.events.forEach(function (ev) {
      if (ev.enabled === false) return;
      occurrences(ev, now, addDays(now, maxDays)).forEach(function (o) { if (!o.cancelled && o.end > now) out.push(o); });
    });
    out.sort(function (a, b) { return a.start - b.start; });
    return out.slice(0, max);
  }

  function homeHost() {
    var mh = document.querySelector("#nf-mhome .nfl-body");
    if (mh) return { parent: mh, before: mh.querySelector(".nfl-rows") };
    var c = null;
    document.querySelectorAll(".homeSectionsContainer").forEach(function (el) { if (!c && el.offsetParent !== null) c = el; });
    if (c) return { parent: c.parentElement, before: c };
    return null;
  }

  function isHomeRoute() { var h = location.hash; return (h === "" || h === "#/" || (/^#\/home/.test(h) && !/[?&]tab=[1-9]/.test(h))) && !PAGE_RE.test(h); }

  var homeSig = "";
  function renderHome() {
    if (!isHomeRoute() || !loaded || denied || lsGet("nf_plan_home", "1") === "0") { removeHome(); return; }
    var host = homeHost();
    if (!host) return;
    var list = upcoming(14, 6);
    var sec = host.parent.querySelector(":scope > .nfpl-home");
    if (!list.length) { if (sec) sec.remove(); return; }
    var sig = list.map(function (o) { return o.ev.id + o.key + (o.ov ? JSON.stringify(o.ov) : ""); }).join("|") + "@" + new Date().getHours();
    if (sec && sec.getAttribute("data-sig") === sig) {
      if (host.before && sec.nextElementSibling !== host.before) host.parent.insertBefore(sec, host.before);
      return;
    }
    if (!sec) { sec = document.createElement("div"); sec.className = "nfpl-home"; }
    sec.setAttribute("data-sig", sig);
    var now = new Date(), a = api();
    sec.innerHTML = '<h2>\ud83d\udcc5 Au programme <a data-plan-open>Tout le planning \u203a</a></h2><div class="nfpl-hrow">' + list.map(function (o) {
      var live = o.start <= now && o.end > now, bg = visuals(o.ev).bg;
      return '<div class="nfpl-hcard" style="--c:' + escA(o.ev.color || "#e50914") + ";" + (bg ? "background-image:url('" + bg + "')" : "") + '" data-ev="' + o.ev.id + '" data-k="' + o.key + '"><div>' +
        '<div class="nfpl-when">' + esc(dayLabel(o.start)) + " \u00b7 " + hm(o.start) + (live ? ' <span class="nfpl-badge live">En cours</span>' :
          o.start - now < 6 * 3600000 ? ' <span class="nfpl-badge soon">' + untilLabel(o.start - now) + "</span>" : "") + "</div>" +
        "<b>" + esc(titleOf(o.ev)) + "</b>" + (o.ev.kind !== "free" ? '<small data-hfill="' + o.ev.id + '" data-k="' + o.key + '">\u2026</small>' : "<small>" + esc(o.ev.note || "") + "</small>") +
        "</div>" + (o.ev.kind !== "free" ? '<button class="nfpl-btn white sm" data-hplay><span class="material-icons">play_arrow</span>Lancer</button>' : "") +
        (hasFiche(o.ev) ? '<button class="nfpl-hinfo" data-hinfo title="Voir la fiche" aria-label="Voir la fiche"><span class="material-icons">info</span></button>' : "") + "</div>";
    }).join("") + "</div>";
    if (!sec.isConnected || (host.before && sec.nextElementSibling !== host.before)) host.parent.insertBefore(sec, host.before || null);
    sec.querySelectorAll("[data-hfill]").forEach(function (sm) {
      var ev = evById(sm.getAttribute("data-hfill")), k = sm.getAttribute("data-k");
      contentList(ev).then(function (l) {
        var en = sessionEntries(ev, l, k);
        if (isFreeEp(ev, k)) {
          sm.textContent = "\ud83c\udfb2 \u00c9pisode au choix";
          if (!(ev.kind === "series" && (ev.seriesId || ev._lib))) {
            var hp0 = sm.closest(".nfpl-hcard") && sm.closest(".nfpl-hcard").querySelector("[data-hplay]");
            if (hp0) hp0.remove();
          }
          return;
        }
        sm.textContent = (en.length && en.every(function (x) { return x.ext; }) ? "\ud83c\udf10 " : "") +
          (en.length ? en.map(function (x) { return entryLabel(x).split(" \u00b7 ")[0]; }).join(", ") + (en.length === 1 && en[0].Type === "Episode" ? " \u00b7 " + (en[0].Name || "") : "") : "Fin de la liste \ud83c\udf89");
        if (en.length && en.every(function (x) { return x.ext; })) {
          var hp = sm.closest(".nfpl-hcard") && sm.closest(".nfpl-hcard").querySelector("[data-hplay]");
          if (hp) hp.remove();
        }
      });
    });
  }
  function removeHome() { document.querySelectorAll(".nfpl-home").forEach(function (s) { s.remove(); }); }

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest("[data-plan-open]")) { e.preventDefault(); openOverlay({ tab: "cal" }); return; }
    var card = t.closest(".nfpl-hcard");
    if (card) {
      e.preventDefault();
      e.stopPropagation();
      if (t.closest("[data-hplay]")) onAct("play", card.getAttribute("data-ev"), card.getAttribute("data-k"));
      else if (t.closest("[data-hinfo]")) onAct("info", card.getAttribute("data-ev"), card.getAttribute("data-k"));
      else openOverlay({ tab: "cal", day: card.getAttribute("data-k") });
      return;
    }
    var link = t.closest('.nf-link[data-kind="planning"]');
    if (link) { e.preventDefault(); openOverlay({ tab: "cal" }); }
  }, true);

  /* ---------- Rappels ---------- */
  function remind() {
    if (!loaded || denied || lsGet("nf_plan_remind", "1") === "0" || /^#\/video/.test(location.hash)) return;
    var now = new Date(), cand = upcoming(1, 5);
    for (var i = 0; i < cand.length; i++) {
      var o = cand[i], before = o.start - now, kind = before > 0 && before <= 3600000 ? "soon" : before <= 0 && -before < 900000 ? "start" : null;
      if (!kind) continue;
      var key = "nf_plan_r_" + o.ev.id + "_" + o.key + "_" + kind;
      if (lsGet(key, "")) continue;
      lsSet(key, "1");
      showReminder(o, kind);
      return;
    }
  }
  function showReminder(o, kind) {
    var old = document.getElementById("nfpl-remind");
    if (old) old.remove();
    var el = document.createElement("div");
    el.id = "nfpl-remind";
    el.style.setProperty("--c", o.ev.color || "#e50914");
    el.innerHTML = '<button class="x" aria-label="Fermer">\u00d7</button><div class="k">' + (kind === "start" ? "C\u2019est l\u2019heure !" : "S\u00e9ance " + untilLabel(o.start - new Date())) + "</div>" +
      "<b>" + esc(titleOf(o.ev)) + "</b><small>" + esc(hm(o.start)) + (o.ov && o.ov.note ? " \u00b7 " + esc(o.ov.note) : o.ev.note ? " \u00b7 " + esc(o.ev.note) : "") + "</small>" +
      (o.ev.kind !== "free" ? '<small class="r-eps">\u2026</small>' : "") +
      '<div class="nfpl-acts">' + (o.ev.kind !== "free" ? '<button class="nfpl-btn white sm" data-r="play"><span class="material-icons">play_arrow</span>Lancer</button>' : "") +
      '<button class="nfpl-btn sm" data-r="open">Planning</button></div>';
    document.body.appendChild(el);
    if (o.ev.kind !== "free") contentList(o.ev).then(function (l) {
      var en = sessionEntries(o.ev, l, o.key), s = el.querySelector(".r-eps");
      if (s) s.textContent = isFreeEp(o.ev, o.key) ? "\ud83c\udfb2 \u00c9pisode au choix" : en.map(entryLabel).join(" \u2192 ");
    });
    el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-r], .x");
      if (!b) return;
      el.remove();
      if (b.getAttribute("data-r") === "play") onAct("play", o.ev.id, o.key);
      else if (b.getAttribute("data-r") === "open") openOverlay({ tab: "cal", day: o.key });
    });
    setTimeout(function () { if (el.isConnected) el.remove(); }, 45000);
  }

  /* ---------- Accès : page Réglages et menu du tableau de bord (Jellyflix Core) ---------- */
  var panelBtn = false, dashLink = false;
  function ensureLaunchers() {
    if (!uid()) return;
    if (!panelBtn && loaded && !denied) {   // raccourci de la page Réglages (Jellyflix Core), seulement avec l'accès
      panelBtn = true;
      Jellyflix.settings.button({ id: "nfpl-panel-btn", label: "\ud83d\udcc5 Planning des s\u00e9ances", order: 30, onClick: function () { openOverlay({ tab: "cal" }); } });
    }
    checkAdmin().then(function (ad) {
      var l = document.getElementById("nfpl-launch");
      if (!ad) { if (l) l.remove(); return; }
      if (Jellyflix.dashboard) {   // Core 1.3 et plus : entrée dans le menu du tableau de bord
        if (!dashLink) { dashLink = true; Jellyflix.dashboard.link({ id: "nfpl-dash", label: "Planning", icon: "event", order: 30, run: function () { openOverlay({ tab: "events" }); } }); }
        if (l) l.remove();
        return;
      }
      if (!l) {   // Core plus ancien : bouton flottant sur les pages d'administration
        l = document.createElement("button");
        l.id = "nfpl-launch";
        l.innerHTML = '<span class="material-icons">event</span>Planning';
        l.addEventListener("click", function () { openOverlay({ tab: "events" }); });
        document.body.appendChild(l);
      }
      l.classList.toggle("on", !onPage() && /^#\/(dashboard|metadata|libraries|library|tasks|plugins|users|logs|devices|activity)/i.test(location.hash));
    });
  }

  /* ---------- Clavier ---------- */
  window.addEventListener("keydown", function (e) {
    var dlg = document.querySelectorAll(".nfpl-dlg-wrap");
    if (!dlg.length) return;
    var t = e.target, typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); dlg[dlg.length - 1].remove(); return; }
    if (!typing) e.stopPropagation();
  }, true);

  /* ---------- Boucle ---------- */
  function refreshAll() {
    render();
    homeSig = "";
    document.querySelectorAll(".nfpl-home").forEach(function (s) { s.removeAttribute("data-sig"); });
    renderHome();
  }

  var pending = false;
  function tick() {
    pending = false;
    if (!uid()) return;
    if (onPage() && (!root || root.hidden)) syncRoute(false);
    if (!planP) loadPlan().then(function () { renderHome(); remind(); });
    else renderHome();
  }
  function schedule() { if (!pending) { pending = true; setTimeout(tick, 250); } }
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  window.addEventListener("hashchange", schedule);
  setInterval(function () {
    if (!uid()) return;
    loadPlan().then(function () { renderHome(); remind(); render(); });
    ensureLaunchers();
  }, 60000);
  setInterval(ensureLaunchers, 2500);
  document.addEventListener("visibilitychange", function () { if (!document.hidden && uid()) loadPlan(true).then(function () { renderHome(); remind(); }); });

  setInterval(function () { if (root && !root.hidden && loaded) renderHero(); }, 30000);
  setTimeout(function () { syncRoute(false); }, 1500);

  window.nfPlanning = { open: openOverlay, close: closeOverlay, reload: function () { return loadPlan(true).then(refreshAll); } };
  Object.defineProperty(window.nfPlanning, "allowed", { get: function () { return !denied; } });
})();
