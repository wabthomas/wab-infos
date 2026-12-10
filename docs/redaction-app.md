# Application rédaction mobile — Wab-infos

Interface mobile-first pour les journalistes (~10 comptes) : rédaction, publication, flash info, modération et statistiques.

## Accès

- **URL recommandée** : `https://wab-infos.com/redaction/login` (même domaine que le site — fonctionne sur réseaux qui bloquent les sous-domaines `*.app`)
- **Legacy** : `https://redaction.app.wab-infos.com` → redirige vers l’URL canonique si `NEXT_PUBLIC_REDACTION_URL` pointe sur `wab-infos.com/redaction`
- **Admin Strapi complet** : `https://cms.app.wab-infos.com/admin` (ou `/connexion` sur le site public → redirect)

Hébergement : voir `deploy/public_html/passenger-web-with-redaction-path.htaccess.example` (Passenger `BaseURI /redaction` sur le domaine principal).

### Écran de connexion

Une seule page (`/login`, composant `redaction-login-form.tsx`), identique sur ordinateur et sur mobile : le dégradé de la charte (rouge → bordeaux → bleu nuit) remplit tout l’écran, avec un motif de points discret et deux halos flous. Le formulaire est une carte blanche centrée verticalement et horizontalement, largeur limitée à 28 rem (350 px environ sur mobile), posée sur le dégradé. Au-dessus : le logo blanc (variante `mono`, image `logo-dark.png`), la mention « Rédaction », le titre Playfair « Connexion à la rédaction » et une accroche. Sous la carte : retour au site, mention « Connexion sécurisée » et bandeau « Installer l’app rédaction ». La bascule clair/sombre reste en haut à droite, lisible sur le fond sombre (`tone="inverse"`).

Les deux formats partagent les mêmes champs (e-mail, mot de passe avec affichage, « Rester connecté »), la connexion Google (masquée si `NEXT_PUBLIC_REDACTION_GOOGLE_AUTH=0`) et les messages d’erreur accessibles (`role="alert"`). Le fichier ne contient aucun commentaire de code ; la variante couleur du logo reste le défaut ailleurs, y compris sur la page de retour Google.

## Configuration

Variables dans `apps/redaction/.env.local` (voir `apps/redaction/.env.example`).

```env
STRAPI_API_TOKEN=votre-token-full-access
STRAPI_URL=https://cms.app.wab-infos.com
REVALIDATION_SECRET=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_VAPID_KEY=...
FIREBASE_SERVICE_ACCOUNT_JSON=...
```

Le token doit permettre : articles (CRUD), auteurs, catégories, commentaires, abonnements push, upload.

### 2. Permissions Users & Permissions

**Settings → Users & Permissions → Roles → Public**

- Cocher **Auth → Local** (connexion `/api/auth/local`)
- Cocher **Auth → callback** et **Auth → connect** (requis pour Google)

**Settings → Users & Permissions → Roles → Authenticated**

- Cocher **User → me** (vérification de session)

### 2bis. Connexion Google (optionnel)

1. Google Cloud Console → Credentials → OAuth client **Web**
2. **Authorized redirect URI** (obligatoire) :
   `https://redaction.app.wab-infos.com/api/redaction/auth/google/oauth-callback`
   (ancien URI CMS `/api/connect/google/callback` : laisser si besoin, mais le login rédaction ne l’utilise plus)
3. **APK Android** : client OAuth **Android** dans Google Cloud Console :
   - Type : **Android**
   - Nom du package : `com.wabinfos.app`
   - Empreinte SHA-1 : certificat **release** (`android/keystore.properties` → `storeFile`)
   ```bash
   keytool -list -v -keystore apps/reader-android/android/wab-infos-release.jks -alias wab-infos
   ```
   (sans ce client, le sélecteur Google natif renvoie une erreur « connexion annulée » / code 10)
4. **WAF N0C / LiteSpeed** : Google ajoute `iss=https://accounts.google.com` au retour OAuth **GET**. Le pare-feu bloque souvent cette URL (403/503). Contournements :
   - **Navigateur web** : en prod, OAuth utilise `response_mode=form_post` → Google **POST** le code (sans `iss=` dans l’URL).
   - **APK** : connexion Google native (sélecteur in-app) + retrait de `iss=` si un retour web arrive dans le WebView.
   - **Secours** : e-mail / mot de passe, ou exception ModSecurity N0C sur le callback.
3. Variables **rédaction** (OAuth direct — secrets requis côté app) :
   - `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET`
   - `REDACTION_GOOGLE_ALLOWED_DOMAINS=wab-infos.com,gmail.com` (domaines autorisés, séparés par des virgules)
   - `REDACTION_GOOGLE_OAUTH_REDIRECT_URI=https://redaction.app.wab-infos.com/api/redaction/auth/google/oauth-callback`
   - `NEXT_PUBLIC_REDACTION_GOOGLE_AUTH=false` seulement pour masquer le bouton (affiché par défaut)
4. Variables **CMS** (toujours utiles pour `/api/auth/google/callback` JWT) :
   - Provider Google activé au bootstrap si les secrets CMS sont présents
   - Public role : Auth → **callback**
5. Sur `/login` : **Continuer avec Google** → Google → `/api/redaction/auth/google/oauth-callback` → `/auth/google/callback`.

Désactiver l’inscription publique Users & Permissions pour éviter qu’un compte Gmail quelconque crée un user.

### 3. Créer les comptes journalistes

**Content Manager → User** (collection Users)

Pour chaque rédacteur :

1. **Add new entry**
2. Username, Email, Password (confirmed)
3. Role : **Authenticated**
4. **Save**

L’app lie automatiquement le compte à un profil **Auteur** (par e-mail) ou en crée un à la première connexion.

## Installation PWA (mobile)

**Une seule application** Wab-infos pour tous (lecteurs et rédaction), installable depuis n’importe quelle page du site.

| Contexte | Comportement |
|----------|--------------|
| **Site public** (accueil, articles…) | Bandeau « Installer Wab-infos » en bas d’écran ; splash au lancement : **Wab-infos** |
| **`/redaction/login`** | Bandeau « Installer l’app rédaction » ; si installé depuis cette page, splash au lancement : **Rédaction** |

1. **Lecteurs** : ouvrir `https://app.wab-infos.com` → bandeau d’installation ou Chrome ⊕ / Safari Partager
2. **Journalistes** : ouvrir `https://app.wab-infos.com/redaction/login` → même procédure (variante rédaction mémorisée)
3. Se connecter — accepter les **notifications push** pour la modération commentaires

Technique : manifest unique `/manifest.webmanifest`, service worker `sw.js` (scope `/`), icônes PNG 192×512.

Générer les icônes PNG après clone : `npm run pwa:icons --workspace=apps/web`

## Bandeau de mise à jour de l’APK Rédaction

Dans l’APK Android **Rédaction** uniquement (pas le navigateur, la PWA ni l’APK Lecteurs), l’application compare le `versionCode` installé au manifeste publié via `/api/redaction/apk-version` sur la même origine. Elle affiche un bandeau compact indiquant la version actuelle, la nouvelle version, les notes de publication et « Mettre à jour » seulement si la nouvelle version est supérieure. La vérification est renouvelée au retour de l’application au premier plan. Le bouton déclenche le mécanisme Android existant (Play Store si applicable, sinon téléchargement de l’APK), sans présumer que l’installation a abouti. « Plus tard » rappelle la même version après 24 heures ; une installation abandonnée est reproposée après une heure ; une **nouvelle** version n’est pas masquée par ces délais. Le bandeau reste invisible si le manifeste ou la version installée sont indisponibles. Publier le manifeste et l’APK **ensemble**, après vérification de leur signature et du code de version ; ce bandeau ne déploie pas lui-même un APK.

### Notification automatique lors d’une nouvelle APK

Un rédacteur abonné aux push est notifié **automatiquement**, une seule fois par version. Le cron du site `POST /api/cron/publish-scheduled` (chaque minute, `x-revalidation-secret`) lit le `versionCode` du manifeste publié (`/api/redaction/apk-version`) et le compare à la dernière version annoncée, conservée dans le single-type Strapi **`apk-push-log`** (`versionCode`, `versionName`, `sentAt`, `recipients`). Si la version publiée est supérieure, il appelle `POST /api/redaction/push/apk-update` sur l’app Rédaction, qui diffuse via `notifyAllEditors` (jetons FCM des rédacteurs). La version est **réservée** dans le journal avant l’envoi (deux instances du cron ne peuvent donc pas notifier deux fois), puis rectifiée avec le nombre de destinataires ; si rien n’est parti, la réservation est annulée et le cron suivant réessaie.

- **Aucun push rétroactif** : au tout premier passage, la version courante est simplement enregistrée comme point de départ.
- **Aucun doublon** : le journal comparé au manifeste bloque les renvois, et la route Rédaction répond `already_sent` à une seconde demande pour le même `versionCode`.
- **Sans gravité si indisponible** : manifeste illisible, CMS muet ou Firebase non configuré → aucun envoi, jamais d’erreur bloquante pour les autres tâches du cron. Ces cas ne sont pas enregistrés comme annoncés (`reason` = `manifest_unavailable`, `log_unavailable`, `firebase_not_configured`) : rien n’est perdu, le cron réessaie.
- **Contenu** : « Nouvelle application Rédaction *versionName* » + résumé de publication du manifeste, notification ouverte sur `/profil` (bandeau de mise à jour).
- **Droits Strapi** : le jeton API du site doit pouvoir lire/écrire `apk-push-log`, et l’app Rédaction `editor-push-subscription` (déjà requis pour le push manuel).

Déclenchement manuel (rejeu immédiat sans attendre la minute suivante) :

```bash
curl -X POST https://wab-infos.com/api/cron/apk-push \
  -H "x-revalidation-secret: $REVALIDATION_SECRET"
```

Réponse : champ `apkPush` (`{ ok, skipped?, reason, sent?, failed?, versionCode, versionName }`) avec `reason` = `manifest_unavailable`, `baseline_recorded`, `log_unavailable`, `already_announced`, `firebase_not_configured`, `already_sent` ou l’erreur d’envoi. Le cron `publish-scheduled` renvoie le même objet.

Quand publier : lancer `npm run reader-android:release` (produit `READER_ANDROID_PRODUCT=redaction`) puis `npm run reader-android:copy-apk:redaction`, qui incrémente `versionCode`/`versionName` dans `build.gradle` et réécrit `apps/web/public/downloads/wab-redaction-apk-version.json`. Déployer ensuite le site : le cron suivant détecte la version supérieure et notifie une seule fois. Si `releaseNotes` est renseigné dans le manifeste, il sert de texte à la notification.

## Retour au premier plan

Dans l'APK Rédaction, minimiser l'application puis y revenir **conserve l'écran consulté** : le WebView restaure sa page et son historique, y compris un écran RH. Aucun retour automatique à l'accueil Rédaction n'est déclenché par une simple réouverture (l'activité est en `singleTask`, l'icône repasse par `onNewIntent`). Seul un lien profond ou une notification ouvre une page précise ; une page ouverte depuis une notification puis minimisée n'est pas perdue non plus. Si Android a arrêté le processus, la dernière page de l'application est mémorisée localement (hors page de connexion et écran hors ligne) puis reprise ; l'APK Lecteurs, lui, revient à l'accueil. Changer d'espace reste une décision explicite de l'utilisateur (« Retour à la rédaction », « Mon espace RH »).

## Fonctionnalités

| Fonction | Description |
|----------|-------------|
| Rédaction | Titre, chapô, contenu, rubrique, image à la une |
| Brouillon / Publier | Enregistrement ou publication directe |
| Planification | Date/heure + bouton « Planifier » (cron serveur) |
| Flash info | Toggle `isBreaking` |
| Modération | `/redaction/comments` — approuver / refuser |
| Push | Notification à chaque nouveau commentaire en attente |
| Stats | Vues cumulées, top articles, brouillons, planifiés |
| Mes articles | Liste filtrée par statut |

### Barre latérale et barre supérieure (desktop)

La barre latérale reprend le dégradé de la charte (rouge → bordeaux → bleu nuit, classe `redaction-sidebar--gradient` dans `globals.css`) : textes et icônes passent en blanc, l’élément actif est surligné en blanc translucide avec un liseré blanc, les badges de comptage sont blancs sur texte rouge. Le bouton d’étirement utilise les **chevrons** (`ChevronsLeft` / `ChevronsRight`) plutôt que l’icône de panneau, dans la barre latérale comme dans la barre supérieure.

La barre supérieure ne contient plus la cloche **RH** (les alertes RH restent disponibles sur mobile et dans l’espace RH) ; la cloche éditoriale (commentaires en attente) est conservée. À droite, le menu Profil n’affiche que la **photo de profil** et un chevron : le nom et le rôle apparaissent dans le menu déroulant, et restent accessibles en `aria-label` et en infobulle.

Sur « Accueil », les six cartes indicateurs (publiés, brouillons, planifiés, vues, flash, push) passent en **six colonnes dès 1280 px** avec un rembourrage réduit, des pastilles d’icône plus petites et des chiffres plus compacts.

## Publication planifiée (cron)

Un cron appelle toutes les minutes (ou 5 min) :

```bash
curl -X POST https://app.wab-infos.com/api/cron/publish-scheduled \
  -H "x-revalidation-secret: VOTRE_REVALIDATION_SECRET"
```

Exemple crontab PlanetHoster :

```cron
* * * * * curl -s -X POST https://app.wab-infos.com/api/cron/publish-scheduled -H "x-revalidation-secret: ..." > /dev/null
```

Les articles avec `status=scheduled` et `scheduledAt <= now` passent en publié automatiquement.

Le même cron déclenche l’**agrégation actus** (flux RSS → brouillons rédaction) : jusqu’à `NEWS_INGEST_MAX_PER_RUN` nouveaux articles par source à chaque minute, plafond journalier `NEWS_INGEST_DAILY_QUOTA`. Variables dans `apps/web/.env` — voir `.env.example`.

### Assistant IA rédaction

Le cron site appelle aussi `POST {REDACTION}/api/redaction/ai/process-imports` (secret de revalidation). L’IA reformule les brouillons `isImported` non encore traités, remplit le SEO (`analyzeArticleSeo`), signe **Rédaction Wab-infos**, et **publie automatiquement** si `AI_AUTO_PUBLISH=true` et score ≥ `AI_SEO_MIN_SCORE` (défaut 70), sans checks `fail`. Sinon le texte reste en brouillon (`aiAssisted`, `aiProcessedAt`).

UI admin : **Paramètres** → panneau Assistant IA (clés fournisseurs, chaîne de repli, auto-publish, seuils, quotas, file, test, proposition de sujet). Action liste : **Reformuler (IA)** sur un import.

Stockage : single-type Strapi `ai-setting` (prioritaire). Le `.env` (`AI_*`) reste un repli. Chaîne multi-fournisseurs calquée sur Wab-Market.

## Publication réseaux sociaux (Facebook & X)

À chaque publication d’un article récent (≤ 48 h), Strapi appelle `POST /api/social/publish-article` sur le site Next.js.

**Guide détaillé pas à pas** : [social-publish-setup.md](./social-publish-setup.md) (obtention des tokens Facebook & X, tests, dépannage).

### Configuration (`apps/web/.env`)

```env
SOCIAL_PUBLISH_ENABLED=true
SOCIAL_SEND_ON_PUBLISH=true

# Facebook — Page Wab-infos
FACEBOOK_PAGE_ID=votre-page-id
FACEBOOK_PAGE_ACCESS_TOKEN=token-longue-duree-avec-pages_manage_posts

# X (Twitter) — OAuth 1.0a (Developer Portal → Keys and tokens)
X_API_KEY=...
X_API_SECRET=...
X_ACCESS_TOKEN=...
X_ACCESS_TOKEN_SECRET=...
```

Côté CMS (`apps/cms/.env`) : `SOCIAL_SEND_ON_PUBLISH=true` et `NEXT_PUBLIC_SITE_URL` identiques à la prod.

Chaque plateforme enregistre `facebookPostedAt` / `xPostedAt` sur l’article pour éviter les doublons.

## Rémunérations, retraits et relevés

**Barre basse mobile** : l’onglet « Paiement » ouvre les rémunérations (`/mon-rh/remunerations` côté collaborateur, `/rh/remunerations` côté gestion), qui regroupent le solde, l’historique et l’accès aux retraits. Les retraits restent accessibles par la tuile « Retraits » et les liens du bandeau.

**Bandeaux financiers** : les écrans de solde partagent `BalanceHero` (`components/redaction/rh/balance-hero.tsx`) au dégradé bleu dominant (`RH_GRADIENT_FINANCE`, `lib/redaction/rh/brand.ts`). Le reste de la charte RH garde le dégradé rouge → bordeaux → bleu nuit.

**Solde** : masqué par défaut (`••••••`), y compris les tuiles de détail. Le bouton œil (cercle blanc) à côté du montant affiche ou masque la valeur ; le choix est mémorisé sur l’appareil. Le titre « Mon solde disponible » est en casse normale et porte l’icône portefeuille.

**Relevé de compte** : `/mon-rh/releve` (collaborateur) et `/rh/releves` (gestion, par collaborateur). Sélection mensuelle ou annuelle, devise CDF ou USD, aperçu à l’écran puis téléchargement ou impression d’un PDF A4 généré côté serveur (`lib/redaction/rh/statement-pdf.ts`) avec entête, pied de page, sceau et signature de la Direction.

![Relevé de compte A4](apercus/releve-pdf.png)

Le relevé ne compte que les mouvements validés. Si un solde initial couvre déjà une partie de la période, seuls les mois postérieurs à l’ouverture apparaissent — jamais de double comptage. Les retraits en attente sont affichés sans réduire le solde. Sans solde initial, la clôture est « non établie » plutôt qu’un zéro inventé.

| Route | Accès | Contenu |
| --- | --- | --- |
| `GET /api/redaction/rh/mon-espace/releve` | collaborateur lié | relevé en JSON |
| `GET /api/redaction/rh/mon-espace/releve/pdf` | collaborateur lié | PDF, `private, no-store` |
| `GET /api/redaction/rh/releves/pdf` | `finance_read` | PDF d’un collaborateur |

## Sécurité

**En-têtes HTTP** (`apps/redaction/next.config.ts`, appliqués à toutes les routes) : `Content-Security-Policy` restrictive (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `upgrade-insecure-requests`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` (caméra, micro, géolocalisation, paiement, USB coupés), `Strict-Transport-Security` et `poweredByHeader: false`. Les réponses `/api/*` sont marquées `Cache-Control: private, no-store`.

**Connexion** : limitation de tentatives en mémoire, 8 essais par compte et 40 par adresse sur 10 minutes (`lib/redaction/security/rate-limit.ts`), avec `Retry-After` et `X-RateLimit-*`. Le compteur du compte est remis à zéro après une connexion réussie. Cette limite est locale au processus : derrière plusieurs instances, elle se comporte comme une limite par instance.

**Cookies de session** : `HttpOnly`, `Path` limité au préfixe de déploiement (`/redaction` en sous-chemin), `SameSite=strict` en production (`lax` en développement pour la navigation locale) et, lorsque l’application est servie à la racine en HTTPS, préfixe `__Host-` (`__Host-redaction_jwt`). Les routes de lecture et de déconnexion acceptent aussi l’ancien nom, la migration se fait donc sans déconnexion.

**Origines** : la connexion Google et les mutations RH n’acceptent que les origines configurées ; `localhost` n’est toléré qu’en développement (`isAllowedRedactionOrigin(origin, development)`).

## Notifications push (Firebase Cloud Messaging)

1. Créer un projet sur [Firebase Console](https://console.firebase.google.com/)
2. Ajouter une app Web, activer **Cloud Messaging**, copier la config et la clé Web Push (VAPID)
3. Générer un compte de service (JSON) pour `firebase-admin`

Copier dans `apps/web/.env.local` :

```env
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...
NEXT_PUBLIC_FIREBASE_VAPID_KEY=...
FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
```

Puis générer la config du service worker :

```bash
npm run pwa:fcm --workspace=apps/web
```

`REVALIDATION_SECRET` doit être identique côté CMS (`apps/cms/.env`) pour que Strapi déclenche `/api/redaction/push/notify` à la création d’un commentaire.

## Commentaires publics

Les lecteurs peuvent commenter en bas de chaque article. Les commentaires arrivent en `pending` dans Strapi et déclenchent une push aux rédacteurs abonnés.

## Développement local

```bash
npm run dev:web
npm run dev:cms
npm run dev:redaction
```

Créer un utilisateur test dans Strapi admin, puis :

`http://localhost:3001/login`

## Déploiement PlanetHoster (N0C)

L’app rédaction est **séparée** du site public (`apps/web`). Un build `.next` valide ne suffit pas : **Passenger** doit pointer vers `apps/redaction/server.js`.

### Symptômes

| Test SSH | HTTPS |
|----------|-------|
| `node server.js` → `Next.js rédaction ready` | `503` sur redaction.app |

→ Problème de **domaine / Passenger**, pas de build.

### 1. Application Node.js (panneau N0C)

**Langues → Node.js → Créer une application** (ou modifier si elle existe) :

| Champ | Valeur |
|-------|--------|
| URL | `redaction.app.wab-infos.com` |
| Racine | `/home/anvvbzrr/wab-infos/apps/redaction` |
| Fichier de démarrage | `server.js` |
| Version Node | 20 |

Cliquer **Créer** puis **Redémarrer**. Utiliser **Installer module NPM** une fois.

### 2. Racine document du sous-domaine

**Domaines** → `redaction.app.wab-infos.com` → racine document, par ex. `~/redaction`.

Le panneau Node.js y écrit en général le bloc Passenger dans `~/redaction/.htaccess`. Sinon, copier le modèle :

`deploy/public_html/passenger-redaction.htaccess.example`

### 3. Build sur le serveur

```bash
cd ~/wab-infos
git pull origin main
npm install
npm run pwa:fcm --prefix apps/redaction

# Archive uploadée depuis le PC :
rm -rf apps/redaction/.next
tar -xzf redaction-next-build.tar.gz -C apps/redaction
test -f apps/redaction/.next/BUILD_ID && echo OK
```

> Si `npm install --workspace=apps/redaction` échoue (« No workspaces found »), rester à la racine `~/wab-infos` pour `npm install`, puis `npm install --prefix apps/redaction --include=dev`.

**Important (503)** : Passenger utilise le **nodevenv rédaction** (`~/nodevenv/wab-infos/apps/redaction/20/`). Sans `next` dedans, l’app crash au démarrage. Vérifier :

```bash
cd ~/wab-infos/apps/redaction
~/nodevenv/wab-infos/apps/redaction/20/bin/node -e "require('next'); console.log('OK')"
```

Si erreur → **N0C → Langues → Node.js → app rédaction → Installer module NPM**, puis Redémarrer.

> Si npm ne marche toujours pas en SSH ou après le bouton N0C : voir **[depannage-noc-npm.md](./depannage-noc-npm.md)** et lancer `bash scripts/noc-npm-install.sh redaction`.

### 4. Vérification

```bash
curl -sI https://redaction.app.wab-infos.com/login | head -1
# HTTP/2 200
```

Debug Passenger : voir `docs/depannage-nodejs-5000.md` (sections 4–5).

