# Rapport de projet — CEREALIS AI et CEREALIS Mobile

*Anticipate. Understand. Act.*

Prévision du rendement céréalier au Maroc : données, pipeline, modélisation, mise à disposition et application
mobile. État au 8 décembre 2026.

**Sommaire** : 1. Contexte · 2. Données · 3. Pipeline · 4. Modélisation · 5. MLflow · 6. API et sécurité ·
7. Web et Docker · 8. Application mobile · 9. Monitoring · 10. Tests · 11. Limites et perspectives ·
12. Guide de reprise · Annexe : à vérifier avant remise

---

## Résumé

CEREALIS AI est une plateforme MLOps qui estime, avant la récolte, le rendement des céréales (blé tendre, blé
dur, orge) par unité territoriale harmonisée au Maroc. Elle comprend un pipeline DVC en 7 étapes, un registre
MLflow, une API FastAPI de 25 routes, une interface web React et une application mobile Expo.

Le résultat principal est volontairement prudent : le modèle servi (champion) est la **moyenne historique
provinciale** (MAE test 6,07 qx/ha). Une forêt aléatoire contrainte fait mieux sur le test (5,68 qx/ha), mais
n'atteint pas le gain de 10 % fixé à l'avance et son avantage n'est pas statistiquement établi. Elle reste un
**challenger**.

## 1. Contexte et problématique

La production céréalière marocaine dépend fortement des conditions climatiques et varie beaucoup d'une
campagne à l'autre. Disposer d'une estimation du rendement avant la récolte aide à anticiper.

**Question traitée** : à une date de coupure donnée de la campagne, quel rendement céréalier attendre dans
chaque unité territoriale, avec quelle incertitude et à partir de quels facteurs ?

- Sept dates de coupure : 30 novembre, 31 décembre, 31 janvier, 28 février, 31 mars, 30 avril, 31 mai.
- Fenêtre de campagne : 1er septembre (année N-1) au 31 mai (année N).
- Phases retenues (approximatives et paramétrables) : préparation du sol (septembre-octobre), semis
  (novembre-décembre), tallage (janvier-février), montaison (mars), épiaison (avril), remplissage du grain
  (mai).

**Unité de prévision.** L'unité provinciale harmonisée (UPH) regroupe des provinces afin de conserver des
séries comparables dans le temps. Le projet définit **36 UPH, dont 33 modélisées** (superficie céréalière
médiane d'au moins 10 000 ha). Les 36 UPH ne sont pas les provinces administratives actuelles.

**Cible.** Rendement = production / superficie publiée. L'agrégat « céréales » est la somme des productions
divisée par la somme des superficies des trois cultures.

## 2. Données

| Source | Contenu utilisé | Licence ou mention |
|---|---|---|
| HCP, diffusé par le FEWS NET Data Warehouse | production et superficie par province, à partir de la campagne 1996-97 | données publiques, citation |
| NASA POWER | météo quotidienne depuis le 1er janvier 1981 | accès ouvert |
| FAOSTAT | totaux nationaux, **contrôle uniquement** (jamais répartis entre provinces) | CC BY 4.0 |
| geoBoundaries (gbOpen MAR ADM2) | limites administratives | ODbL 1.0 |
| Données ouvertes dat.gov.ma | **à confirmer** : aucune mention dans les documents du projet | à confirmer |

HCP et FEWS NET forment une seule chaîne : le HCP produit les statistiques, FEWS NET les diffuse.

**Variables météo téléchargées** : précipitations, température moyenne, maximale et minimale, rayonnement
solaire, humidité relative, humidité du sol en zone racinaire. La date de fin est figée (6 décembre 2026) pour
que le jeu de données soit reproductible.

**Seuils météo** : jour chaud à partir de 30 °C, gel à 0 °C, jour sec sous 1 mm. Climatologie de référence :
campagnes 1981-82 à 2009-10.

**Contrôle de qualité** (extraits des paramètres) :

| Règle | Seuil | Effet |
|---|---|---|
| Superficie minimale | 1 000 ha | rendement non utilisé comme cible |
| Pic de superficie (agrégat) | > 2 × la médiane des autres campagnes | bloquant |
| Pic de superficie (par culture) | > 4 × | bloquant |
| Rendement invraisemblable | > 6 t/ha | bloquant |
| Chute de superficie, rendement extrême | ratio 0,4 ; écart d'un facteur 4 | information seulement |
| Culture manquante | > 10 % de la superficie habituelle | agrégat invalide |

Aucune donnée n'est inventée : les valeurs rejetées deviennent manquantes. La météo d'une UPH est pondérée par
les superficies des campagnes 2016 à 2018.

## 3. Pipeline DVC en 7 étapes

| Étape | Rôle | Principales sorties |
|---|---|---|
| 1. `ingest_agricultural_data` | télécharge FEWS NET et FAOSTAT | `data/raw/`, tables intermédiaires |
| 2. `ingest_geo_boundaries` | télécharge et harmonise les limites | géométries, points météo |
| 3. `ingest_weather_data` | télécharge la météo NASA POWER aux points | météo quotidienne |
| 4. `build_agricultural_dataset` | harmonisation, contrôle qualité, variables | jeu de données, rapport qualité |
| 5. `train` | entraînement, backtest, champion | `models/`, résumé d'entraînement |
| 6. `evaluate` | évaluation et métriques | `evaluation.json`, `metrics.json` |
| 7. `monitor` | dérive des entrées (PSI) | `drift.json` |

Les étapes 1 et 2 sont indépendantes ; l'étape 3 utilise les points produits par l'étape 2. L'étape 4 réunit
les trois.

**Reproductibilité** : paramètres centralisés dans `params.yaml`, graine fixée à 42, FLAML limité à un nombre
d'essais fixe, téléchargements bruts conservés pour reprendre après un échec. Une reproduction complète prend
environ 10 minutes.

## 4. Modélisation

### 4.1 Modèles comparés

| Famille | Réglages principaux |
|---|---|
| Baselines | moyenne historique provinciale, moyenne des 3 dernières campagnes, dernière valeur |
| Ridge | pénalités de 1 à 3 000 |
| ElasticNet | pénalités 0,003 à 0,1 ; ratio L1 0,2 / 0,5 / 0,8 |
| Forêt aléatoire contrainte | 300 arbres, profondeur 4, au moins 10 observations par feuille |
| Boosting à histogrammes (HGB) | profondeur 3, taux 0,05, 200 itérations, au moins 20 observations par feuille |
| FLAML (AutoML) | 40 essais ; LightGBM, forêt, extra-trees ; 3 campagnes de validation interne |

Les contraintes (profondeur faible, feuilles larges, régularisation) répondent au petit volume de données.

### 4.2 Protocole temporel

Les années désignent l'année de récolte.

| Période | Campagnes | Usage |
|---|---|---|
| Validation | 2014 à 2018 (5 campagnes) | sélection des modèles |
| Test | 2019 à 2023, soit 2018-19 à 2022-23 | évaluation finale, 162 couples UPH × campagne |

Au moins 8 campagnes d'entraînement sont exigées. Les intervalles de prédiction à 80 % sont calibrés par
prédiction conforme sur les 5 campagnes hors échantillon précédentes. Des tests automatisés vérifient
l'absence de fuite temporelle.

### 4.3 Résultats sur le test

MAE et RMSE en quintaux par hectare.

| Modèle | Rôle | MAE | RMSE | R² |
|---|---|---|---|---|
| Moyenne historique provinciale | **champion (servi)** | **6,07** | 7,68 | 0,39 |
| Forêt contrainte (anomalie) | challenger | 5,68 | 6,94 | 0,50 |
| ElasticNet (anomalie) | comparaison | 5,86 | 7,31 | 0,44 |
| FLAML (ratio) | comparaison | 5,87 | 7,10 | 0,48 |
| Moyenne 3 campagnes | référence | 6,47 | 8,24 | 0,30 |
| Dernière valeur | référence | 9,73 | 12,32 | −0,58 |

Ridge et HGB ont aussi été évalués ; leurs résultats détaillés sont dans `EXPERIMENTS.md`.

### 4.4 Objectif de 10 % non atteint

La règle, fixée à l'avance, exigeait **les deux conditions** :

1. MAE ≤ 0,9 × celle de la meilleure baseline, soit **≤ 5,47 qx/ha** ;
2. au moins **3 campagnes gagnées sur 5**.

La forêt obtient 5,68 qx/ha, soit **−6,5 %** : le seuil n'est pas atteint. De plus :

- l'avantage n'est **pas statistiquement significatif** (p = 0,81) ;
- il dépend fortement de la campagne 2020-21 ;
- le test ne compte que 5 campagnes, et le challenger a été choisi en lien avec ce même test.

La moyenne historique est donc conservée. Conséquence à expliciter devant les utilisateurs : **le champion
n'utilise pas la météo**, sa prévision ne change pas avec la date de coupure.

## 5. MLflow : registre et cycle de vie

- Les exécutions et le registre sont stockés dans une base SQLite locale (`mlflow.db`).
- Modèle enregistré : `cerealis-yield-cereals`.
- L'alias **`champion`** désigne la version servie.
- À la fin de l'entraînement, le modèle servi est exporté vers `models/serving/`, lu par l'API.
- `make promote V=<version>` promeut une version ; `make rollback` revient à la précédente ;
  `make registry` affiche l'état ; `make mlflow-ui` ouvre l'interface (port 5000).
- En déploiement Docker, le modèle est inclus dans l'image : après une promotion ou un rollback, il faut
  reconstruire l'image.

## 6. API FastAPI et sécurité

### 6.1 Les 25 routes

| Groupe | Routes (préfixe `/api/v1`) |
|---|---|
| Santé et administration | `health`, `admin/reload` |
| Référentiels | `metadata`, `campaigns`, `provinces`, `provinces/{unit_id}`, `geo/units`, `geo/adm2` |
| Prévision et analyse | `overview`, `forecast`, `forecast/map`, `forecast/progressive`, `twins`, `scenarios`, `scenarios/presets`, `climate` |
| Qualité et données | `metrics/backtest`, `model`, `data-quality`, `data/explorer`, `data/export.csv` |
| MLOps | `pipeline`, `registry`, `drift`, `latency` |

Les entrées sont validées par Pydantic et les erreurs normalisées. Six routes ont un modèle de réponse typé ;
les 19 autres renvoient un dictionnaire non décrit par le schéma OpenAPI.

Latences mesurées (Mac Intel, 1 processus) : `health` médiane 1,5 ms ; `overview` médiane 208 ms, 95e
centile 254 ms.

### 6.2 Authentification

- Une seule route est publique : `health`. Les 24 autres exigent l'en-tête `X-API-Key`.
- Comparaison en temps constant ; clé absente côté serveur : 503 ; en-tête manquant : 401 ; clé fausse : 403.
- La clé est fournie par un fichier `.env` ignoré par Git.

### 6.3 Proxy nginx et durcissement

Le web et le mobile n'embarquent aucune clé : le serveur nginx l'ajoute à chaque requête relayée.

L'audit a montré que le proxy initial relayait **toutes** les routes, y compris `admin/reload`, sans limite.
Durcissement appliqué :

| Mesure | Réglage |
|---|---|
| Liste blanche des routes | méthodes GET et POST seulement |
| Administration | `/api/v1/admin/*` refusé (403) |
| Autres chemins `/api/` | 404 |
| Limite de débit | 10 requêtes par seconde, rafale de 40 |
| Taille du corps | 16 ko |

**Limite assumée** : le proxy n'authentifie pas les utilisateurs. Toute machine qui atteint le port 8090
utilise l'API. L'usage est réservé à un réseau privé. Les adresses IP journalisées sont des données
personnelles au sens de la loi 09-08.

## 7. Front web React et Docker Compose

**Web** : application React 19 (Vite 7, Tailwind 4, Recharts, Leaflet), installable, avec consultation hors
ligne. Elle compte 9 pages, dont la vue d'ensemble, la carte, la prévision, le climat, les scénarios, la
performance, l'explorateur de données et le suivi MLOps.

**Docker Compose** : deux services.

| Service | Rôle | Port sur la machine |
|---|---|---|
| `api` | FastAPI, avec données et modèle | **8010** |
| `web` | fichiers web et proxy nginx | **8090** |

Les ports viennent des variables `CEREALIS_API_PORT` et `CEREALIS_WEB_PORT` (valeurs par défaut : 8000 et
8080). Le service `web` démarre une fois l'API déclarée saine. Tailles d'images relevées le 8 décembre 2026 :
environ 996 Mo (API) et 78 Mo (web). Aucun déploiement en ligne n'a été réalisé.

## 8. Application mobile CEREALIS Mobile

### 8.1 Objectif et choix techniques

Un nouveau client de l'API existante, sans dupliquer le modèle ni le pipeline. Expo SDK 58, React Native 0.88,
TypeScript, expo-router, TanStack Query, interface en français, thème crème et vert forêt. La démonstration se
fait sur iPhone avec Expo Go.

```
iPhone (Expo Go) ──HTTP, réseau local──► nginx :8090 ──ajoute la clé──► API FastAPI
```

| Dossier | Contenu |
|---|---|
| `app/` | écrans et navigation |
| `components/` | interface, graphiques, carte |
| `features/` | blocs métier |
| `services/`, `hooks/` | appels HTTP, erreurs, requêtes |
| `types/` | types issus du schéma OpenAPI et compléments |
| `theme/`, `utils/`, `storage/` | style, formats, préférences locales |

### 8.2 Écrans

| Écran | Contenu | État |
|---|---|---|
| Démarrage et présentation | logo, signature, mission | fait (lot 1) |
| Accueil | indicateurs, évolution, météo, modèle champion, alertes de dérive | lot 2 |
| Carte et liste | unités, recherche, filtre par campagne | lot 2 |
| Détail d'une unité | historique, observé et prévu, incertitude, météo | lot 2 |
| Prévision | unité, campagne, coupure, résultat avec modèle et intervalle | lot 2 |
| Météo et explicabilité (écran complet) | pluie, température, phases, contributions | lot 3, à faire |
| Monitoring | PSI, variables, niveaux d'alerte | lot 3, à faire |
| À propos et méthodologie | sources, modèles, limites | lot 3, à faire (état du serveur déjà affiché) |

**Avancement** : lot 1 terminé et vérifié sur iPhone. Lot 2 codé et vérifié contre l'API ; sa validation sur
iPhone reste à faire.

Règles de présentation : valeurs observées et prévues distinguées ; champion et challenger toujours
étiquetés ; la forêt n'est jamais présentée comme déployée ; l'absence de donnée est affichée comme telle.

### 8.3 Fonctionnement hors ligne (prévu, non réalisé)

Le lot 3 prévoit un mode en lecture seule : cache des dernières données consultées, badge « Hors ligne », date
de mise à jour. Aucune nouvelle prévision ne sera calculée hors ligne, le modèle n'étant pas embarqué.

### 8.4 Sécurité mobile

- Aucune clé API dans le code ni dans le paquet livré au téléphone.
- Seule l'adresse du serveur, non secrète, est configurable (`EXPO_PUBLIC_API_BASE_URL`).
- Connexion en HTTP sur réseau privé ; HTTPS et authentification seraient nécessaires pour un déploiement.

## 9. Monitoring : dérive et dégradation

**Méthode** : l'indice de stabilité de population (PSI) compare la distribution des variables d'entrée des
campagnes non publiées à celle des campagnes d'entraînement. Cinq classes ; vigilance à 0,1, alerte à 0,2 ;
alerte globale à partir de 3 variables en alerte.

**Situation** : le suivi signale des alertes globales, avec des variables de pluie parmi les variables
concernées (détail à reporter depuis `reports/drift.json`, voir l'annexe).

**Distinction essentielle** :

| | Dérive des données | Dégradation du modèle |
|---|---|---|
| Ce qui est mesuré | les entrées changent | l'erreur augmente |
| Besoin de la valeur réelle | non | oui |
| Mesurable aujourd'hui | oui | non au-delà de 2022-23 |

Une alerte de dérive indique des conditions inhabituelles ; elle **ne prouve pas** que le modèle est devenu
moins précis. Elle appelle un diagnostic (qualité des entrées, anomalie climatique réelle). L'application
mobile ne déclenche aucun réentraînement.

## 10. Tests et qualité

| Contrôle | Résultat | Condition |
|---|---|---|
| `ruff check src tests scripts` | 0 erreur | 8 décembre 2026 |
| `pytest` | **16 réussis, 15 ignorés** (31 tests) | sans les données ni le modèle |

| Fichier | Tests | Réussis | Ignorés |
|---|---|---|---|
| `tests/test_api.py` | 12 | 0 | 12 |
| `tests/test_data.py` | 9 | 7 | 2 |
| `tests/test_ml.py` | 10 | 9 | 1 |

Les 15 tests ignorés demandent les artefacts du pipeline, absents de Git. **Ils ne sont donc pas validés par ce
résultat** ; en particulier, aucun test de l'API n'a été exécuté dans ces conditions.

Autres dispositifs : 8 tests Vitest et 5 tests Playwright pour le web (non exécutés lors de l'audit),
intégration continue (lint, tests, vérification de types, construction). L'application mobile dispose d'une
vérification TypeScript, mais **pas encore de tests automatisés** (lot 4).

## 11. Limites et perspectives

### Limites scientifiques

- 5 campagnes de test : les résultats sont descriptifs.
- Rendements publiés jusqu'à 2022-23 ; le backtest suppose une information plus récente que celle réellement
  disponible au moment de prévoir.
- Pondération météo fondée sur les superficies 2016-2018.
- Intervalles calibrés et challenger choisi en lien avec le test.
- La source publie une seule superficie, pas la superficie récoltée.
- Aucune prévision météo ; 3 UPH sans prévision.

### Limites techniques

- Pas de déploiement en ligne ni d'authentification des utilisateurs.
- Pas de dépôt DVC distant : chaque poste doit reproduire ou recevoir les artefacts.
- La plupart des réponses de l'API ne sont pas typées dans le schéma OpenAPI.
- Mobile : lots 3 et 4 non réalisés ; textes métier du serveur uniquement en français.

### Perspectives

| Axe | Actions |
|---|---|
| Déploiement | hébergement, HTTPS, authentification, clé d'administration distincte, gestion des journaux |
| Reproductibilité | dépôt DVC distant partagé, transmission du modèle servi |
| Modèle | intégrer les nouvelles campagnes publiées, étudier des variables supplémentaires (par exemple satellitaires), réappliquer la même règle de décision sans l'assouplir |
| Mobile | terminer les lots 3 et 4, tester sur Android |

Les pistes d'amélioration du modèle sont des propositions : aucune n'a été évaluée.

## 12. Guide de reprise

Détails et dépannage : [README.md](../README.md) et [mobile/README.md](../mobile/README.md).

**Prérequis** : sous Windows, WSL2 (Ubuntu), Docker Desktop, `uv` et Node dans Ubuntu, Node sous Windows pour
le mobile. Travailler hors de OneDrive.

**Plateforme** (dans Ubuntu) :

```bash
git clone https://github.com/malaksabirr/cerealis-ai.git
cd cerealis-ai
make setup
cp .env.example .env      # renseigner la clé, CEREALIS_API_PORT=8010, CEREALIS_WEB_PORT=8090
make repro                # environ 10 min, accès Internet requis la première fois
docker compose up -d --build
curl http://localhost:8090/api/v1/health
```

Si Docker est lancé depuis un autre dossier que celui du pipeline, copier d'abord les artefacts (README,
étape 5).

**Mobile** (PowerShell) :

```powershell
cd mobile
copy .env.example .env    # EXPO_PUBLIC_API_BASE_URL=http://IP_DU_PC:8090
npm install
npx expo start -c
```

Autoriser les ports 8090 et 8081 dans le pare-feu (réseau privé) et placer l'iPhone sur le même réseau.

**Avant une démonstration** : ne pas lancer `train`, `promote`, `rollback`, `refresh-data` ni
`refresh-weather`.

---

## Annexe — À vérifier avant remise

**Contenu**

- [ ] **dat.gov.ma** : confirmer l'utilisation (jeu de données, rôle, licence), sinon retirer la ligne de la
      section 2.
- [ ] **Dérive** : compléter la section 9 depuis `reports/drift.json` (variables en alerte, nombres par
      coupure). Ne pas écrire que seules les variables de pluie sont concernées sans l'avoir vérifié.
- [ ] **Protocole** : confirmer dans `CADRAGE.md` quelle période (validation ou test) porte chaque décision
      (champion, challenger, seuil de 10 %).
- [ ] **Chiffres** : plusieurs fichiers de `reports/` apparaissaient modifiés dans Git. Vérifier que les MAE, la
      valeur p et les latences correspondent à la version remise.
- [ ] **Ridge et HGB** : ajouter leurs résultats depuis `EXPERIMENTS.md` si le jury attend le tableau complet.
- [ ] **Contexte** : ajouter, si souhaité, des chiffres nationaux de production avec leur source
      (`CADRAGE.md`).

**Tests et démonstration**

- [ ] Relancer `ruff` et `pytest` avec les artefacts présents et mettre à jour la section 10.
- [ ] Exécuter les tests web et le test des conteneurs (`make docker-test`).
- [ ] Valider le lot 2 sur iPhone et mettre à jour la section 8.
- [ ] Rejouer le guide de reprise sur un clone vierge.

**Cohérence avec le cahier des charges**

- [ ] Il demande une démonstration **Android** et des tests Android ; la démonstration retenue est sur
      **iPhone**. Faire valider cet écart par l'encadrant.
- [ ] Il mentionne l'adresse IP d'un Mac ; le poste de démonstration est sous Windows.

**Remise**

- [ ] `docs/audit-mobile.md` décrit l'état avant développement (artefacts absents, cahier des charges non
      encore fourni) et contient des chemins personnels : le relire avant de le joindre.
- [ ] Ajouter la page de garde : auteurs, encadrant, établissement, année.
- [ ] Vérifier qu'aucun fichier `.env` ni aucune clé ne figure dans les documents remis.
- [ ] Commiter les documents et le code après accord.
