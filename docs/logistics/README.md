# Module 5 : Logistique et matériel des stands

**Promesse :** chaque équipement et chaque carton de produits est suivi du dépôt jusqu'au stand, puis au retour. On sait toujours où il est, dans quel état, qui l'a touché et combien il coûte.

Le module est construit par lots courts, chacun montrable seul. Il est **indépendant des autres modules** jusqu'à l'intégration, et ne recrée rien de ce qu'ils font.

## Ce qu'on ne refait pas (on s'y branchera)

| Chez qui | Concept | Notre lien futur |
|---|---|---|
| Module 1, espaces (branche `rayen`) | Magasin, espace, réservation, `customization.accessories`, `equipmentProvided` | Une réservation acceptée crée une commande de matériel. Ce que le magasin fournit déjà n'est pas livré. |
| Module 2, campagnes (branche `emna`) | Campagne, budget, dépenses `materiel` / `logistique`, factures | Le coût d'une livraison ou d'une casse devient une `CampaignExpense`. |
| Module 4, chef de projet (Oussema, dans `main`) | Catalogue de magasins, `stands[]` (6 modèles de stand), inspections (`stock` = problème) | Un modèle de stand donne le kit de matériel à prévoir. Un contrôle « stock : problème » déclenche un réassort. |

En attendant, nos lieux portent des références vides (`refs.bookingId`, `storeId`, `standId`, `campaignId`).

## Lots (🎯 immersif, 🤖 IA)

| Lot | Contenu | Immersif / IA | État |
|---|---|---|---|
| **1. Passeport matériel + QR** | Dépôts et sites, un code unique par pièce, étiquettes QR imprimables, scan caméra → passeport (où, état, historique), déplacements en rafale. Puis : lieux choisis sur une carte, carte des lieux, modification et retrait des pièces, sélection multiple, annulation, scanner pro (son, lampe, hors ligne complet) | 🎯 scan caméra, cartes, chronologie, position GPS du scan | **Fait** |
| **2. Commandes & transport** | Commande par catégorie et quantité pour un site et une période, préparation au dépôt par scan, tournée dans l'ordre le plus court, lien chauffeur sans compte, position en direct et heure d'arrivée | 🎯 carte en direct · ordre de tournée calculé | **Fait** |
| **3. Plan de chargement 3D** | Rangement des pièces d'une tournée dans son véhicule (catalogue d'utilitaires ou autre modèle), vue 3D étape par étape, taux de remplissage, pièces qui ne rentrent pas, pour la marque et le chauffeur | 🎯 3D · 🤖 dimensions d'un véhicule absent du catalogue | **Fait** |
| **4. Réception sur place** | QR du bon de livraison (sans compte), pièces cochées par scan, photos du stand et des dégâts, GPS, écarts transformés en incidents, hors ligne complet | 🎯 scan + photo · 🤖 lecture du bon de livraison (Gemini) | **Fait** |
| **5. Consommables & inventaire** | Produits, échantillons, flyers et goodies comptés en quantité, stock par lieu, dans les commandes et les tournées, comptage sur site par QR sans compte (code-barres, hors ligne), prévision de rupture | 🎯 scan des codes-barres · prévision par calcul | **Fait** |
| **6. Retours, casse & maintenance** | Matériel à récupérer, retour en tournée avec chauffeur, contrôle au dépôt par scan, dossiers de réparation, pièce perdue | 🎯 scan, carte 3D, plan de chargement · 🤖 détection de dégâts sur photo | **Fait** |
| 7. Prestataires | Rôle `SUPPLIER` (transport, impression, montage), devis, commande, note | 🤖 score et résumé des devis | À faire |
| 8. Tableau de bord & intégrations | **Fait :** tableau de bord du module (utilisation, pièces immobilisées, coûts, qualité, alertes) et coûts logistiques par campagne pour le module 2 (`costsForCampaign`). **À faire :** branchements avec les modules 1 et 4 | 🤖 alertes | En cours |

**Principes IA :**
* Gemini en offre gratuite, via le Vercel AI SDK (`ai` + `@ai-sdk/google`) comme le reste de l'application, dans un adaptateur unique (`src/lib/ai/`) : changer de fournisseur (Claude, OpenAI, Groq) ne touche que ce fichier.
* L'IA propose, l'humain confirme.
* Aucune donnée personnelle n'est envoyée.
* Sans clé, tout fonctionne à la main.

## Lot 1 : Passeport matériel + QR

### Démo en une minute
1. Connexion avec un compte marque → **Logistique** → **Lieux**. Ajouter un dépôt (« Dépôt Ben Arous ») et un site (« Hypermarché Nord, allée 7 »).
2. **Ajouter du matériel** : « Roll-up Été », catégorie Roll-up, 5 pièces → 5 codes sont créés → **Imprimer leurs étiquettes**.
3. Scanner une étiquette avec l'appareil photo du téléphone : le passeport de la pièce s'ouvre.
4. **Scanner** → **Déplacer en rafale** → destination « Sur site · Hypermarché Nord » → scanner les 5 étiquettes (une vibration par pièce) → **Déplacer : 5 pièces**.
5. Ouvrir un passeport : la chronologie montre « De Dépôt Ben Arous vers Hypermarché Nord », l'heure, qui, et le lien vers la position du scan.

### Ce qui existe
| Partie | Fichier |
|---|---|
| Codes de 6 caractères sans 0/O/1/I, lecture d'un code ou de l'URL du QR | `src/lib/logistics/codes.ts` (+ test) |
| Schémas, statuts, catégories, états, règles de destination | `src/lib/logistics/schemas.ts` |
| Service (portée par marque, création en lot, rafale, état, lieux) | `src/lib/logistics/assets.ts` |
| Données | `src/models/{LogisticsPlace,Asset,AssetEvent}.ts` |
| API | `src/app/api/logistics/{places,assets}/**` |
| Écrans : matériel, lieux, passeport, étiquettes, scanner | `src/app/(app)/app/logistique/**`, `src/components/logistics/*` |
| Lecteur QR iPhone (zxing en WebAssembly), servi localement | `public/vendor/zxing-wasm-<version>/` (+ `vendor.test.ts`) |

### API (rôle COMPANY)
| Méthode | Chemin | Rôle |
|---|---|---|
| GET, POST | `/api/logistics/places` | Lister, ajouter un dépôt ou un site |
| PATCH | `/api/logistics/places/{id}` | Renommer, archiver (409 `PLACE_NOT_EMPTY` s'il reste du matériel) |
| GET, POST | `/api/logistics/assets` | Lister (filtres statut, catégorie, lieu, recherche) ; ajouter 1 à 50 pièces dans un dépôt |
| GET | `/api/logistics/assets/{code}` | Passeport : la pièce et sa chronologie |
| POST | `/api/logistics/assets/moves` | Session de scan : jusqu'à 100 codes vers une même destination, codes inconnus dans `notFound` |
| POST | `/api/logistics/assets/{code}/condition` | Signaler un état (bon, usé, endommagé) |

### Règles
* **Portée :** une marque ne voit que ses lieux, son matériel et son historique (`companyId` = l'appelant, dans chaque requête). Un code d'une autre marque répond comme un code inexistant.
* **Destinations :**
  * « au dépôt » exige un dépôt, « sur site » exige un site ;
  * « en transit » peut nommer la destination ;
  * « maintenance » et « perdu » n'ont pas de lieu ;
  * une nouvelle pièce commence toujours dans un dépôt.
* **Historique :** chaque création, déplacement ou état ajoute une ligne qui n'est jamais modifiée. Il indique qui, quand, d'où vers où, et la position GPS si la personne l'a acceptée.
* **Étiquettes :** le QR contient l'URL du passeport, construite avec l'adresse utilisée pour ouvrir la page. Pour tester avec un téléphone, imprimez depuis `http://<nom-du-mac>.local:3001` (voir « Test on a phone » dans `docs/COMMANDS.md`). Elles sont toujours noir sur blanc, et le menu de l'application est masqué à l'impression.
* **Scanner :**
  * Android Chrome utilise le `BarcodeDetector` du navigateur ;
  * sur iPhone, le même lecteur passe par zxing en WebAssembly, chargé seulement à l'ouverture du scanner ;
  * la caméra du navigateur exige HTTPS (sauf `localhost`) ; sans HTTPS, scannez avec l'appareil photo du téléphone ou tapez le code.

### Améliorations de confort (après le lot 1)
| Domaine | Ce qui existe |
|---|---|
| **Cartes** | Lieu choisi sur une carte : recherche d'adresse (OpenStreetMap via notre serveur, `GET /api/logistics/geocode`, sur validation uniquement), épingle à poser ou faire glisser, « Ma position », adresse remplie depuis l'épingle (`GET /api/logistics/geocode/reverse`). Carte des lieux (interrupteur Liste / Carte, mémorisé). Mini-carte des positions de scan sur le passeport, numérotées comme l'historique. |
| **CRUD** | Modifier une pièce (`PATCH /api/logistics/assets/{code}`), la retirer du parc (`POST …/retire`, définitif, avec confirmation, filtre « Pièces retirées »). Page d'un lieu (`/app/logistique/lieux/{id}`) avec son matériel, « Scanner vers ce lieu », ses étiquettes. Sélection multiple dans les listes → déplacer ou imprimer d'un coup. « Ajouter des pièces identiques ». Un code exact dans la recherche ouvre la fiche (compatible douchette USB). |
| **Retours** | Messages éphémères avec **Annuler** après un déplacement (`POST /api/logistics/assets/moves/{batchId}/undo`, 15 minutes, les pièces redéplacées depuis sont laissées). Liste de démarrage en 4 étapes cochées automatiquement. Confirmation en deux temps pour archiver et retirer. Erreurs affichées sous le bon champ. |
| **Scanner** | Bip et vibration différents selon que la pièce est connue ou non (son désactivable), lampe torche si le téléphone la gère, les codes scannés hors ligne sont nommés depuis la copie gardée sur le téléphone. |
| **Hors ligne** | **Automatique, comme une app sociale** : la connexion coupe, la page passe sur place en vue hors ligne (pastille « Vous êtes hors ligne ») ; elle revient, la pastille passe au vert « De retour en ligne », les changements partent et la vraie page revient seule, sans bouton (`LogisticsFrame`, `OfflineSync`). **Même interface, mêmes écrans** : chaque page est un composant partagé (`src/components/logistics/views/`) nourri par le serveur en ligne et par la copie du téléphone hors ligne (`/offline/logistique?from=<page>`, même habillage, navigation sans rechargement, retour arrière). **Copie** : `GET /api/logistics/snapshot` (pièces y compris retirées, lieux, historique de chaque pièce), rafraîchie à chaque page vue en ligne, effacée à la déconnexion. **File d'attente** : déplacements, états, modifications et retraits attendent sur le téléphone, s'affichent tout de suite (« En attente d'envoi » dans la liste et l'historique), peuvent être annulés tant qu'ils ne sont pas partis, et partent dans l'ordre au retour du réseau, une seule fois (`batchId`). Un seul message résume l'envoi. Ajouter du matériel ou un lieu demande le réseau (codes créés par le serveur, recherche d'adresse) et le dit. L'application installée ouvre directement la logistique hors ligne. |

Les cartes utilisent le même moteur que le reste de l'application (MapLibre, tuiles OpenFreeMap sans clé, fichiers dans `public/vendor`) avec des composants propres au module (`src/components/logistics/map/`).

### Lots 2 et 4 : commandes, tournées, réception
| Étape | Ce qui existe |
|---|---|
| **Commande** | `/app/logistique/commandes` : un site, un dépôt de départ, une période, une quantité par catégorie. Brouillon, à préparer, en préparation, prête, en route, livrée (ou livrée avec écarts), annulée. |
| **Préparation** | `/commandes/{id}/preparer` : on scanne les pièces au dépôt (`POST /api/logistics/orders/{id}/pick`). Une pièce n'est prise que si elle est dans ce dépôt, libre (aucune autre commande active), pas retirée, et d'une catégorie encore demandée ; sinon l'écran dit pourquoi. Le même `batchId` ne compte qu'une fois. |
| **Tournée** | `/app/logistique/tournees` : commandes prêtes d'un même dépôt, ordre calculé (le plus proche d'abord puis 2-opt, à vol d'oiseau, `route-plan.ts`), réordonnable. Au départ, les pièces passent « en route » vers leur site. Coût en TND réparti entre les commandes (raccord prévu avec le budget de campagne d'Emna). |
| **Chauffeur** | Lien sans compte `/livraison/{jeton}` (HMAC signé avec le secret du serveur, `tokens.ts` ; un nouveau lien annule l'ancien ; valable jusqu'au lendemain de la tournée). Itinéraire vers chaque arrêt, « Démarrer », « Je suis arrivé », position envoyée toutes les 30 s tant que la page est ouverte (écran maintenu allumé). La marque voit le camion bouger sur la carte et l'heure d'arrivée estimée (35 km/h + 10 min par arrêt). |
| **Réception** | QR du bon de livraison → `/reception/{jeton}` (sans compte, une seule livraison). Pièces cochées par scan ou au doigt, pièce abîmée avec note et photo, photos du stand et du bon, nom de la personne, GPS. À la validation : pièces cochées sur site, abîmées en état « endommagé », manquantes restées en route ; manquantes, en trop et abîmées deviennent des **écarts** visibles sur la commande. Fonctionne hors ligne (IndexedDB) et part une seule fois au retour du réseau. Photos réduites sur le téléphone, gardées dans MongoDB et visibles seulement par la marque. |
| **Hors ligne (lots 2 et 4)** | La copie du téléphone contient aussi les commandes et les tournées : les pages Commandes, Tournées et la préparation s'ouvrent sans réseau. Un scan de préparation hors ligne est vérifié sur le téléphone avec les règles du serveur (dépôt, catégorie, pièce libre), affiché tout de suite, puis envoyé une seule fois (`batchId`). Côté chauffeur, « Démarrer » et « Je suis arrivé » sont gardés et envoyés au retour du réseau. Les tuiles de carte déjà vues sont gardées par le service worker (`thirdeye-tiles-v1`, 4000 au plus) : la carte de conduite reste utilisable dans les zones déjà parcourues ; sinon la liste des arrêts prend le relais, et une carte qui ne peut pas se charger ne fait jamais tomber la page. |
| **Suivi en direct 3D** | Côté marque : carte inclinée avec bâtiments 3D, tournée tracée par les routes, camion 3D (three.js dans MapLibre, `map/truck-layer.ts`, construit en code) qui glisse et tourne selon son cap, actualisé toutes les 5 s, « Suivre le camion ». Côté chauffeur : mode **Conduite** (son camion 3D, la carte tourne avec lui, prochaine consigne en grand : « Dans 300 m, tournez à droite… », prochain arrêt, distance et heure d'arrivée par la route), pour qu'il n'ait pas à quitter l'app. Tracés par les routes : OSRM (`road.ts`, `OSRM_URL`, ligne droite si indisponible), routes `GET /api/logistics/driver/{jeton}/path` et `GET /api/logistics/tours/{id}/path`. Position envoyée toutes les 5 s en roulant, 30 s à l'arrêt, avec cap et vitesse. Écran maintenu allumé (Wake Lock, mini vidéo de secours) ; un téléphone verrouillé à la main arrête quand même la page. |
| **IA** | « Lire le bon avec l'IA » : Gemini lit le bon papier (numéro, date, transporteur, lignes) et les lignes sont rapprochées des catégories de la commande. L'IA propose, la personne vérifie. Adaptateur unique `src/lib/ai/gemini.ts` (Vercel AI SDK, `generateText` avec une sortie structurée vérifiée par un schéma Zod), clé `GEMINI_API_KEY` côté serveur seulement, modèles essayés dans l'ordre (`GEMINI_MODELS`, par défaut `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-3.8-flash`), un second essai sur les erreurs serveur. Sans clé, le bouton n'apparaît pas. Offre gratuite : Google peut utiliser ce qui est envoyé ; seule la photo du bon part, à la demande. |

### Lot 3 : plan de chargement

| Sujet | Comment |
|---|---|
| **Véhicule** | Une tournée a un texte libre (nom, immatriculation) et un `cargo` : un modèle du catalogue `src/lib/logistics/vehicles.ts` (Kangoo, Berlingo, Trafic, Master, Boxer, Sprinter, Daily, camion 20 m³, dimensions des fiches constructeur, source notée) ou un autre modèle saisi avec L × l × h. La largeur est celle entre les passages de roues : le plan ne compte jamais sur une place qui n'existe pas au sol. Pour un modèle absent, « Proposer les dimensions (IA) » (`POST /api/logistics/vehicles/lookup`, Gemini via le Vercel AI SDK) propose une taille à vérifier ; une réponse hors bornes est refusée. |
| **Pièces** | Une taille par catégorie (`sizes.ts`), corrigible sur la fiche d'une pièce (`load`), avec « toujours debout » et « on peut poser dessus ». |
| **Calcul** | `planLoad` (`load-plan.ts`, pur, testé) : le dernier arrêt est chargé d'abord, contre la cabine ; chaque pièce prend la place libre la plus au fond, puis la plus basse, dans son sens le plus stable ; une pièce en hauteur repose sur au moins 70 % de sa base, jamais sur une pièce « rien dessus », et jamais derrière une pièce d'un arrêt plus lointain. Heuristique gloutonne : environ 50 ms pour 200 pièces. |
| **Écrans** | Page de la tournée (marque) : choix du véhicule tant que la tournée est prévue, estimation en direct, vue 3D (three.js) avec les étapes, trois vues, la liste textuelle et la couleur de chaque arrêt (jetons `--stop-1…6`, numéro toujours écrit). Création d'une tournée : remplissage estimé et alerte si des pièces ne rentrent pas. Lien chauffeur : onglet « Chargement » (`GET /api/logistics/driver/{token}/load`), gardé sur le téléphone pour le hors ligne. Page de la marque hors ligne : le plan est calculé depuis la copie. |

### Lot 6 : retours, casse et maintenance

| Sujet | Comment |
|---|---|
| **Un retour est une commande** | `LogisticsOrder` avec `kind: 'return'` et `returnOf`, du site vers le dépôt, ses pièces connues dès le départ, `ready` tout de suite. Il profite des tournées, du lien chauffeur, de la carte, du plan de chargement, de la page de réception et du hors ligne. |
| **À récupérer** | `returnable()` (`returns.ts`, pur, testé) : les commandes livrées dont des pièces sont encore sur le site et pas déjà dans un retour actif, les périodes finies en premier. `POST /api/logistics/orders/{id}/return` crée le retour, avec toutes les pièces restantes ou seulement `codes`. |
| **Tournée de retour** | Une tournée porte `kind`, et une tournée mixte est refusée (409 `MIXED_RUN`). Au départ les pièces ne bougent pas. À chaque arrêt, le chauffeur confirme « Matériel chargé » (`POST .../stops/{orderId}/loaded`, compté une fois, gardé sur le téléphone hors ligne) : les pièces passent en route vers le dépôt. Le chargement s'inverse : le premier ramassage au fond. |
| **Contrôle au dépôt** | La page de réception en mode retour, sans compte, par le QR de la page du retour : les pièces cochées rentrent au dépôt, les écarts deviennent des incidents, une pièce abîmée ouvre un dossier de réparation. Une pièce manquante reste enregistrée où elle était, et « Déclarer perdue » la passe en `lost` en affichant sa valeur. |
| **IA dégâts** | Sur la photo d'une pièce abîmée, au retour comme à la réception sur site : « Analyser la photo (IA) » (`POST /api/logistics/reception/{token}/damage`) propose un état et une phrase, qui préremplit la note. La personne décide. Sans clé ou hors ligne, le bouton n'apparaît pas. |
| **Réparations** | `AssetRepair`, un dossier ouvert par pièce (`todo`, `at_repairer`, `done`, `scrapped`) avec problème, photo, réparateur et coût. Tant qu'il est ouvert, `Asset.inRepair` refuse la pièce à la préparation (`in_repair`), y compris hors ligne. `send` passe la pièce en maintenance, `done` la remet en bon état au dépôt choisi, `scrap` la retire du parc. Page `/app/logistique/reparations`, et section sur la fiche d'une pièce. |
| **Démo** | `npm run seed:logistics -- --returns` : un retour prêt et des dossiers de réparation dans chaque état. |

### Lot 5 : consommables et inventaire

#### Démo en une minute
1. `npm run seed:logistics -- --supplies` (après la démo de base) : 4 produits avec code-barres, du stock au Dépôt Charguia, des comptages sur Monoprix Lac 2 et Géant Tunis City, et une commande de réassort à préparer. Le script affiche le lien de comptage et les codes-barres.
2. **Logistique** → **Consommables** : **Ajouter un produit** crée son code-barres, à imprimer. Les flyers de Monoprix Lac 2 sont « bientôt en rupture », avec le rythme par jour et la quantité conseillée. **Commander** ouvre une commande déjà remplie.
3. Ouvrir le lien de comptage sur un téléphone, scanner un code-barres (ou le taper) : chaque scan ajoute 1. **Envoyer le comptage**, même hors ligne.
4. La commande de réassort : **Préparer** → **Tout est prêt** → tournée → départ : le stock quitte le dépôt. Sur la page de réception : **Tout est arrivé**, ou le nombre compté. Un écart devient un incident avec sa quantité.

| Sujet | Comment |
|---|---|
| **Produit** | `Consumable` : nom, type (`product`, `sample`, `flyer`, `goodies`), code-barres EAN-13, coût unitaire, stock minimum sur un site. Un produit retiré reste dans l'historique. |
| **Code-barres** | Créé à l'ajout du produit, rien à saisir (`newEan`, `ean.ts`) : un EAN-13 qui commence par 2, la plage réservée aux codes internes, donc jamais celui d'un produit vendu en magasin. Unique par marque. Il s'imprime depuis **Imprimer les codes-barres** (`/app/logistique/consommables/etiquettes`, dessiné dans la page par `eanBars`, sans dépendance, aussi hors ligne), pour le coller sur les cartons. Un produit qui a déjà son code sur l'emballage peut le prendre en modifiant le produit. |
| **Stock** | Jamais stocké : c'est la somme de `ConsumableMove`, un journal jamais modifié (`in` au dépôt, `out` avec une commande, `received`, `count`). Le `batchId` est unique : un comptage ou une réception renvoyé (hors ligne, réseau instable) ne compte qu'une fois. Un comptage garde le nombre vu ; son écart est calculé au moment où il a été fait, et un comptage plus ancien qu'un autre déjà enregistré est gardé pour mémoire, sans effet. |
| **Comptage sur site** | Chaque site a un QR de comptage (`/comptage/<token>`, signé, sans compte) à imprimer depuis sa fiche ; **Nouveau QR** coupe l'ancien (`countLinkVersion`). Comptage à l'aveugle : aucun nombre n'est proposé, les produits non comptés ne changent pas. Le comptage en cours survit à un rechargement, et un comptage fait hors ligne part au retour du réseau. |
| **Dans les commandes** | Une commande peut demander des pièces, des consommables, ou les deux. Ils sont mis de côté au dépôt par nombre (`POST /api/logistics/orders/{id}/supplies`), la commande n'est prête que si tout l'est, ils quittent le stock du dépôt au départ de la tournée et entrent dans celui du site à la réception, au nombre compté. Un retour reprend ce qui reste de la livraison sur le site, compté au dépôt. |
| **Prévision** | `forecast()` (`supply-forecast.ts`, pur, testé) : le rythme est mesuré entre les comptages des 60 derniers jours (ce qui est arrivé entre deux comptages n'est pas compté comme consommé), puis le stock du jour est estimé. Rupture prévue avant la fin de la commande en cours sur le site (ou dans la semaine), ou stock sous le minimum : alerte, avec la quantité à renvoyer. Moins de deux comptages : pas de rythme inventé. C'est un calcul, pas de l'IA : il marche hors ligne et se vérifie. |
| **Où** | `/app/logistique/consommables`, la section « Consommables » de la fiche d'un site, l'alerte « bientôt en rupture » du tableau de bord, et la page hors ligne. |
| **Pas fait** | Comptage assisté sur photo (non retenu). Les cartons de consommables n'apparaissent pas dans le plan de chargement 3D. Préparation et réception par nombre, pas par scan. |

#### API
| Méthode | Chemin | Accès | Rôle |
|---|---|---|---|
| GET, POST | `/api/logistics/supplies` | COMPANY | Produits, stock par lieu et mouvements des 90 derniers jours ; ajouter un produit (409 `EAN_TAKEN`) |
| PATCH | `/api/logistics/supplies/{id}` | COMPANY | Modifier, retirer ou réutiliser un produit |
| POST | `/api/logistics/supplies/{id}/stock` | COMPANY | Entrée au dépôt (`in`) ou comptage dans un lieu (`count`) |
| POST | `/api/logistics/orders/{id}/supplies` | COMPANY | Consommables mis de côté pour une commande |
| GET, POST | `/api/logistics/count/{token}` | lien sans compte | La page de comptage d'un site ; envoyer un comptage |

### Lot 8, étape 2 : coûts dans le budget des campagnes (module 2)

| Sujet | Comment |
|---|---|
| **Lien** | Une commande peut servir une campagne de la marque (`campaignId`, facultatif) : choisie à la création, ou corrigée sur la page de la commande, à tout moment. Un retour reprend la campagne de sa livraison. La campagne est vérifiée par le service public d'Emna (`getCampaign`), jamais par ses modèles ; une campagne archivée n'en prend pas de nouvelle. |
| **Fonction offerte** | `costsForCampaign(companyId, campaignId)` dans `src/lib/logistics/public.ts`. Emna n'appelle que cette fonction. Chaque coût : `id` fixe, `category` (`logistique` ou `materiel`), `label`, `amount` en TND, `spentOn` (AAAA-MM-JJ). Le même `id` peut changer de montant : mise à jour par `id`. |
| **Transport** (`order:<id>`, logistique) | La part de la commande dans le coût de sa tournée, une fois la tournée terminée et son coût supérieur à 0, à la date de la tournée. Le coût est partagé à parts égales entre les arrêts, au centime près (les centimes restants vont aux premiers arrêts). Les tournées de retour comptent aussi. |
| **Réparation** (`repair:<id>`, materiel) | Un dossier ouvert depuis le retour d'une commande de la campagne, une fois son coût supérieur à 0, à sa date de clôture (d'ouverture tant qu'il est ouvert). Une réparation ouverte depuis la fiche d'une pièce n'est liée à aucune campagne. |
| **Perte** (`loss:<idPièce>`, materiel) | La valeur de remplacement d'une pièce manquante à une réception d'une commande de la campagne puis déclarée perdue, à la date de la déclaration. La ligne disparaît si la pièce est retrouvée. |
| **Depuis la page campagne** | `/app/logistique/commandes?campaign=<id>` ouvre « Nouvelle commande » avec cette campagne choisie et ses dates (à partir d'aujourd'hui au plus tôt). Les commandes d'une campagne : `listOrders(principal, { campaignId })`, filtré par la base (pas de limite de 200 à contourner côté client). |
| **Tests** | `test/campaign-costs.e2e.test.ts`. |

### Lot 8, étape 1 : tableau de bord

| Sujet | Comment |
|---|---|
| **Où** | `/app/logistique/tableau-de-bord`, bouton sur l'accueil Logistique. Uniquement les données du module : aucun fichier ni aucune donnée des autres modules. |
| **Calcul** | `logisticsStats()` (`stats.ts`, pur, testé) tourne sur le téléphone, sur les données de la page ou la copie hors ligne : changer de période ne recharge rien, et il n'y a pas de route en plus. La page n'envoie de l'historique que les dates et les statuts (`statsHistory`), jamais les notes, les noms ou les positions. |
| **Utilisation** | Part du temps passé sur site sur le temps où la pièce existait dans la période, d'après ses déplacements. L'historique de la copie est plafonné à 5000 lignes : à recalculer côté serveur si un parc l'atteint. |
| **Coûts** | Transport à la date de la tournée, réparation à l'ouverture du dossier, perte à la date du passage en `lost` (une pièce retrouvée ne compte plus). Le graphique utilise les jetons `--chart-1…3`, validés pour les daltoniens dans chaque thème, avec un tableau de données. |
| **Alertes** | Matériel à récupérer après la fin de période, retours à contrôler, commandes prêtes pour demain sans tournée, réparations ouvertes depuis plus de 14 jours, pièces manquantes non traitées, consommables bientôt en rupture (lot 5). Chacune mène à la bonne page. |

### Tests
* `npm test` : `src/lib/logistics/{codes,geocode}.test.ts`, `src/lib/client/field-errors.test.ts`, `src/components/logistics/{vendor,offline-store}.test.ts`, `src/lib/logistics/{route-plan,note-match}.test.ts`.
* `npm run test:e2e` : `test/logistics.e2e.test.ts`, `test/delivery.e2e.test.ts` et `test/supplies.e2e.test.ts` (consommables, comptage par lien, commandes) (commandes, préparation, tournées, liens sans compte, réception, isolation entre marques). Il couvre :
  * l'accès réservé aux marques, et le mot de passe temporaire bloqué ;
  * l'isolation entre marques ;
  * la création en lot ;
  * la rafale avec GPS et l'ordre de l'historique ;
  * les destinations, l'archivage refusé et les entrées invalides ;
  * le géocodage (validé sans appel réseau), la position des lieux, la modification et le retrait d'une pièce, le `batchId` rejoué sans effet, l'annulation (pièce redéplacée ignorée, autre marque 404, délai dépassé 409).
