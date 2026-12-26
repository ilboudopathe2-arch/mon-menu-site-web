(function () {
  'use strict';

  // Adresse de l'API Mon Menu. Aucun paramètre d'URL ne peut la modifier : une page qui
  // reçoit un mot de passe ne doit jamais l'envoyer à une adresse choisie par un tiers.
  var API_BASE = 'https://api-monmenu.powerexpertsconnect.com/public/index.php';

  var formulaire = document.getElementById('formulaire');
  var champTelephone = document.getElementById('telephone');
  var champMotDePasse = document.getElementById('mot-de-passe');
  var caseConfirmation = document.getElementById('confirmation');
  var bouton = document.getElementById('bouton');
  var libelleBouton = document.getElementById('libelle-bouton');
  var boutonAnnuler = document.getElementById('annuler');
  var boutonBascule = document.getElementById('bascule');
  var oeilFerme = document.getElementById('oeil-ferme');
  var oeilOuvert = document.getElementById('oeil-ouvert');
  var zoneMessage = document.getElementById('message');

  function afficher(type, texte) {
    zoneMessage.className = 'message ' + (type === 'succes' ? 'succes' : (type === 'info' ? 'info' : 'erreur'));
    zoneMessage.textContent = texte; // textContent : jamais de HTML injecté
  }

  function effacerMessage() {
    zoneMessage.className = 'message';
    zoneMessage.textContent = '';
  }

  function occupe(etat) {
    bouton.disabled = etat;
    boutonAnnuler.disabled = etat;
    libelleBouton.textContent = etat ? 'Suppression en cours…' : 'Supprimer mon compte';
  }

  // Même format que l'application : +226 suivi de 8 chiffres, sans espace.
  function normaliserTelephone(brut) {
    var nettoye = String(brut).replace(/[\s.\-()]/g, '');
    if (/^\d{8}$/.test(nettoye)) { return '+226' + nettoye; }
    if (/^226\d{8}$/.test(nettoye)) { return '+' + nettoye; }
    if (/^00226\d{8}$/.test(nettoye)) { return '+' + nettoye.slice(2); }
    return nettoye;
  }

  function appeler(methode, ressource, action, corps, jeton) {
    var entetes = { 'Content-Type': 'application/json' };
    if (jeton) { entetes['Authorization'] = 'Bearer ' + jeton; }
    var url = API_BASE + '?resource=' + encodeURIComponent(ressource) + '&action=' + encodeURIComponent(action);
    return fetch(url, {
      method: methode,
      headers: entetes,
      body: JSON.stringify(corps),
      credentials: 'omit',
      cache: 'no-store'
    }).then(function (reponse) {
      return reponse.json().catch(function () { return null; }).then(function (donnees) {
        return { statut: reponse.status, donnees: donnees };
      });
    });
  }

  function messageServeur(reponse, parDefaut) {
    return (reponse.donnees && typeof reponse.donnees.message === 'string' && reponse.donnees.message) ? reponse.donnees.message : parDefaut;
  }

  // Œil : afficher / masquer le mot de passe
  boutonBascule.addEventListener('click', function () {
    var visible = champMotDePasse.type === 'text';
    champMotDePasse.type = visible ? 'password' : 'text';
    oeilFerme.hidden = !visible;
    oeilOuvert.hidden = visible;
    boutonBascule.setAttribute('aria-pressed', visible ? 'false' : 'true');
    boutonBascule.setAttribute('aria-label', visible ? 'Afficher le mot de passe' : 'Masquer le mot de passe');
  });

  // Annuler : on vide le formulaire, rien n'est envoyé, le compte n'est pas modifié
  boutonAnnuler.addEventListener('click', function () {
    formulaire.reset();
    champMotDePasse.type = 'password';
    oeilFerme.hidden = false;
    oeilOuvert.hidden = true;
    afficher('info', "Suppression annulée. Votre compte n'a pas été modifié.");
  });

  formulaire.addEventListener('submit', function (evenement) {
    evenement.preventDefault();
    effacerMessage();

    var telephone = normaliserTelephone(champTelephone.value);
    var motDePasse = champMotDePasse.value;

    if (!telephone || !motDePasse) {
      afficher('erreur', 'Veuillez renseigner votre numéro de téléphone et votre mot de passe.');
      return;
    }
    if (!caseConfirmation.checked) {
      afficher('erreur', 'Cochez la case pour confirmer que la suppression est définitive.');
      return;
    }

    occupe(true);
    // Le jeton et le jeton de renouvellement restent dans ces variables : jamais dans l'URL,
    // jamais dans le stockage du navigateur, et abandonnés à la fin de l'opération.
    var jeton = null;
    var jetonRenouvellement = null;
    var supprime = false;

    appeler('POST', 'auth', 'login', { phone: telephone, password: motDePasse }, null)
      .then(function (reponse) {
        if (reponse.statut === 429) {
          throw messageServeur(reponse, 'Trop de tentatives. Veuillez réessayer dans quelques minutes.');
        }
        var donnees = reponse.donnees && reponse.donnees.data;
        if (reponse.statut === 403 && donnees && donnees.needs_verification) {
          throw "Ce compte n'a jamais été vérifié. Écrivez-nous à contactmonmenubf@gmail.com pour demander sa suppression.";
        }
        if (reponse.statut !== 200 || !donnees || !donnees.token) {
          throw messageServeur(reponse, 'Numéro de téléphone ou mot de passe incorrect.');
        }
        jeton = donnees.token;
        jetonRenouvellement = donnees.refresh_token || null;
        return appeler('POST', 'profile', 'deleteAccount', { password: motDePasse }, jeton);
      })
      .then(function (reponse) {
        if (reponse.statut === 200) {
          supprime = true;
          return;
        }
        throw messageServeur(reponse, 'La suppression a échoué. Veuillez réessayer plus tard.');
      })
      .then(function () {
        formulaire.querySelectorAll('.champ, .aide-champ, .confirmation, .boutons').forEach(function (element) {
          element.style.display = 'none';
        });
        afficher('succes', "Votre compte a été supprimé. Vos données personnelles ont été effacées. Merci d'avoir utilisé Mon Menu.");
      })
      .catch(function (erreur) {
        afficher('erreur', typeof erreur === 'string' ? erreur : 'Connexion au serveur impossible. Vérifiez votre connexion Internet et réessayez.');
      })
      .then(function () {
        // Si la suppression a été refusée, on ferme la session ouverte par cette page.
        if (!supprime && jetonRenouvellement) {
          appeler('POST', 'auth', 'logout', { refresh_token: jetonRenouvellement }, null).catch(function () {});
        }
        jeton = null;
        jetonRenouvellement = null;
        champMotDePasse.value = '';
        if (!supprime) { occupe(false); }
      });
  });
})();
