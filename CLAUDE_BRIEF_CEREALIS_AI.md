# CEREALIS AI — Cahier des charges compact pour Claude Code

## Mission
Construire dans le repository ouvert une plateforme MLOps complète, exécutable et défendable pour le sujet **11 — Prévision du rendement céréalier par province au Maroc**. Objectif métier : estimer avant récolte le rendement attendu à partir des conditions météo de la campagne, afin d'éclairer l'analyse de la production et des besoins d'importation. Le résultat doit être un vrai produit logiciel, avec une interface SaaS premium, pas une maquette statique.

## Règles absolues
- Auditer le repository avant de modifier quoi que ce soit. Réutiliser le code et la stack utiles. Ne rien supprimer brutalement.
- Travailler par phases, écrire réellement les fichiers, exécuter les commandes et tests, corriger les erreurs. Ne pas se limiter à un plan.
- Ne jamais inventer des données agricoles, géographiques, météo, KPI, classements, scores ou résultats. Toute donnée doit avoir source, période, unité et provenance.
- Distinguer explicitement données réelles, données partielles et données synthétiques de démonstration. Tout écran utilisant du synthétique doit porter un bandeau `DEMO MODE — SYNTHETIC DATA`.
- Pas de fuite temporelle : aucun split aléatoire pour l'évaluation, aucune feature indisponible à la date de prévision, aucune transformation apprise sur le futur.
- Garder l'architecture légère et adaptée à un MacBook Intel, 16 Go RAM, CPU. Pas de Kubernetes, Spark ou deep learning non justifiés.
- Si une donnée manque, construire un adaptateur, documenter le blocage et continuer sans simuler des données réelles.
- Faire des commits Git atomiques et réguliers à chaque phase, sans inclure secrets, environnements ou gros datasets non prévus.

## Audit et environnement
Commencer par inspecter arborescence, README, dépendances, versions Python/Node, Git, Docker, DVC, MLflow et frontend existant. Préférer Python 3.12 si compatible. Créer `PROJECT_PLAN.md`, puis avancer immédiatement. Verrouiller les versions des dépendances utilisées (requirements/lockfile) après vérification de compatibilité.

## Architecture cible — garder uniquement ce qui est justifié
- Data : Python, Pandas, NumPy, Requests; GeoPandas seulement si besoin.
- ML : scikit-learn; FLAML pour AutoML comparatif; XGBoost/CatBoost seulement si la validation justifie leur usage; SHAP seulement si adapté.
- Reproductibilité : DVC + Git.
- Suivi des expériences et modèles : MLflow.
- API : FastAPI + Pydantic.
- Frontend : React + TypeScript + Vite + Tailwind + Recharts + Leaflet + Lucide.
- Déploiement local : Docker/Docker Compose si pertinent.
- CI/CD : GitHub Actions.
- **Ne pas ajouter Prefect, PostgreSQL, Prometheus ou Grafana** : le barème les retire car non justifiés par le volume. Préférer des fichiers structurés/Parquet et des journaux légers. Ne pas multiplier les services.

## Données et cible
Sources prévues :
1. HCP : production, superficie récoltée, campagne, culture, idéalement par province.
2. FAOSTAT : références agricoles nationales / validation contextuelle; ne jamais répartir artificiellement les données nationales entre provinces.
3. NASA POWER : séries météo quotidiennes par coordonnées représentatives des provinces; vérifier les paramètres et unités dans la documentation officielle.
4. Limites administratives/coordonnées : uniquement source géographique documentée; centroïdes si calculés à partir de géométries valides. Sinon coordonnées représentatives clairement signalées.

Cible : `yield = production / harvested_area`, après harmonisation des unités. Stockage interne cohérent (par ex. t/ha), conversion en qx/ha uniquement pour affichage. Pour un agrégat multicéréales, calculer `somme(production) / somme(superficie correspondante)`, jamais la moyenne simple des rendements. Clé analytique au minimum : province, campagne, culture. Conserver source, référence, extraction, unités et règles de transformation.

Créer des connecteurs robustes : timeout, retry/backoff, cache, logs, validation, sauvegarde des réponses brutes, reprise sur erreur. Construire un dictionnaire de données et un rapport qualité (manquants, doublons, unités, valeurs impossibles, campagnes/provinces absentes, cohérence production-superficie-rendement). Ne jamais imputer une cible manquante comme si elle était observée.

## Feature engineering agricole et temporel
Créer, lorsque les données le permettent : cumul/pluie mensuelle, jours secs, anomalies/déficits de pluie, températures min/moy/max, jours de chaleur selon seuil agronomique sourcé, rayonnement/humidité si pertinents, indicateurs par phases (semis, tallage, montaison, épiaison, remplissage). Calendriers de phases configurables et documentés, jamais supposés comme dates exactes sans source. Les features de rendement retardées et moyennes mobiles doivent utiliser exclusivement les campagnes antérieures au fold/test. SPI/anomalies seulement si historique et méthode suffisants.

## DVC obligatoire
Créer `dvc.yaml` et `params.yaml`, au minimum ces étapes reproductibles :
1. `ingest_agricultural_data` (HCP/FAOSTAT).
2. `ingest_weather_data` (NASA POWER).
3. `build_agricultural_dataset` (jointure explicite province × campagne × culture et feature engineering).
4. `train`.
5. `evaluate` (backtesting, métriques, rapports).
Déclarer dépendances, paramètres et outputs. `dvc repro` doit fonctionner avec les données nécessaires. Documenter et démontrer le cache : seconde exécution sans changement ne doit pas recalculer les étapes inchangées. Remote DVC optionnel, fonctionnement local possible.

## Machine Learning et protocole scientifique
Petit nombre de campagnes/province : commencer simple, étudier un modèle global panel plutôt qu'un modèle indépendant par province. Comparer au minimum : dernière valeur provinciale disponible, moyenne des 3 campagnes antérieures, moyenne historique provinciale, Ridge/ElasticNet, puis modèles d'arbres contraints si pertinents.

**Barème AutoML :** ajouter FLAML comme recherche automatique, comparer à une référence simple, expliquer ses résultats et ses limites dans `EXPERIMENTS.md`. Ne pas laisser AutoML surapprendre : espace de recherche borné, folds temporels, réglages adaptés au faible volume.

**Backtesting obligatoire :** évaluer les cinq dernières campagnes disponibles, campagne par campagne (rolling/expanding origin). Pour chaque campagne test, entraîner seulement sur les campagnes antérieures, avec mêmes observations d'évaluation pour tous les modèles. Rapporter MAE, RMSE, R² si interprétable et MAPE/mesure relative avec précautions pour valeurs nulles/faibles. Résultats globaux, par campagne, par province et distributions d'erreurs. Si un fold est impossible, justifier et le signaler; ne pas fabriquer de score.

Sélectionner le modèle selon robustesse et comparaison aux baselines, pas selon un unique score. Une baseline peut gagner. Calibrer les intervalles (quantiles/conformal) avant de les présenter comme fiables. Tester explicitement l'absence de fuite temporelle.

## Exigences supplémentaires du barème — ne rien oublier
- `CADRAGE.md` : problème métier, métrique principale justifiée, critère de succès chiffré et méthode pour fixer ce seuil à partir des baselines.
- Requirements/dépendances verrouillés avec versions exactes compatibles.
- MLflow : au moins **15 exécutions comparables** (configurations/modèles/folds clairement consignés), paramètres, métriques et artefacts; enregistrer le meilleur modèle; utiliser l'alias **`champion`**; créer `make rollback` qui remet l'alias sur la version précédente et pouvoir le démontrer. Ne pas fabriquer de runs ou de métriques.
- AutoML FLAML et baseline simple comparés et commentés.
- Équité : comparer les erreurs entre deux groupes de provinces définis soit par une source documentée, soit par la pluviométrie historique moyenne réellement calculée (par ex. groupes plus/moins arrosés, seuil/méthode documentés). Ne jamais inventer les groupes.
- `MODEL_CARD.md` : inclure une section loi marocaine 09-08 et préciser qu'aucune donnée personnelle n'est collectée ou traitée, si c'est bien le cas.
- Docker : Dockerfile optimisé pour le cache (copier les fichiers de dépendances avant le code), image construite, conteneur démarré et testé.
- API : authentification par clé via header `X-API-Key` (secret depuis variable d'environnement, jamais en dur); mesurer la latence p50/p95 sur des requêtes définies et afficher les mesures dans le MLOps Center.
- Frontend : PWA responsive; mode hors ligne montrant les dernières prévisions mises en cache avec un bandeau explicite indiquant qu'elles sont anciennes/hors ligne.
- Monitoring : suivre qualité/distribution des features et drift. Configurer un seuil chiffré et justifié, ex. PSI > 0.2 (à documenter), avec alerte, procédure de réentraînement et rollback. Ne pas prétendre surveiller la performance réelle sans nouvelles vérités terrain.
- Ajouter la fonctionnalité **Campagnes jumelles** : retrouver les campagnes passées les plus proches climatiquement à partir de distances réellement calculées sur des variables standardisées; afficher variables, distance/méthode et limites. Pas de faux rapprochements.
- Déploiement en ligne (Render ou Fly.io) comme bonus, sans exposer de secrets ni prétendre qu'il est effectué si non testé.

## Innovation métier
1. **Prévision progressive** : prévisions à différentes dates de coupure pendant la campagne. Chaque prévision utilise uniquement la météo réellement disponible jusqu'à cette date. Backtester chaque cutoff avec les mêmes contraintes historiques; sinon présenter comme simulation historique clairement signalée.
2. **Explainable AI** : importance globale et explication locale reposant sur méthodes et calculs réels; pas de causalité affirmée à partir de SHAP/importance.
3. **What-if climat** : variation pluie/température/chaleur appliquée au modèle. Afficher baseline, scénario, différence et avertissement : analyse de sensibilité, pas prédiction météo ni preuve causale.
4. **Campagnes jumelles** : similarité climatique mesurée, traçable et explicable.

## API et application
FastAPI avec routes typées et documentées pour health, metadata, provinces, campagnes, overview, métriques/backtesting, détail province, prévision, forecast progressif, scénarios, info modèle, qualité données, statut pipeline et latence. Séparer routes, services, schémas et logique ML. Ajouter validation, erreurs propres, logs, CORS et tests.

## Direction artistique frontend — référence visuelle à reproduire
La capture de référence doit guider la composition. Nom **CEREALIS AI**; baseline `Anticipate. Understand. Act.`. Viser un SaaS enterprise de climate/agri intelligence, pas un template générique.

- Mode sombre profond : fond #070C10 / #0B1218 / forêt #071D18; surfaces #101A20 / #111E20 / #14251F.
- Accents émeraude #00D68F et #39E879, vert #178B51; lime subtil #B8EB62; blé doré #E9BC4D; bleu #48A6E8; alertes #F15B5B. Texte blanc cassé, secondaire gris sauge.
- Typo Inter, Manrope ou Plus Jakarta Sans; beaucoup de lisibilité, titres nets, chiffres KPI forts, marges généreuses.
- Cartes sombres, fines bordures, rayons cohérents, ombres et glow émeraude très subtils. Pas de néon partout, pas de glassmorphism excessif, pas d'encombrement.
- Desktop d'abord (cible 1440 px); responsive tablette/mobile; sidebar fixe ~250–260 px; interactions rapides, animations discrètes et respect de `prefers-reduced-motion`.

### Composition exacte de l'écran Overview
1. Sidebar gauche sombre : logo feuille/épi `CEREALIS AI`, navigation Overview, Agricultural Map, Yield Forecast, Climate Intelligence, Scenario Simulator, Model Performance, MLOps Center, Data Explorer, Settings. Élément actif sur fond vert sombre, texte/icône émeraude, fine barre lumineuse à gauche. En bas, profil générique sans identité inventée.
2. Header : recherche/autocomplete de province à gauche; sélecteur campagne, indicateur de fraîcheur des données et notifications à droite. Météo courante seulement si source réelle.
3. Hero panoramique : titre `Prévision du Rendement Céréalier par Province`, sous-titre `Anticiper aujourd'hui, récolter mieux demain`, icône épi dorée à gauche et photo grand format de champs céréaliers marocains au lever/coucher du soleil à droite, fondue par un gradient sombre.
4. Quatre KPI sur une ligne : rendement moyen prévisionnel (qx/ha), province la plus performante, indicateur climatique défini, indicateur national réellement calculable. Pas d'estimation d'importation sans données fiables de consommation, stocks et approvisionnement. Tous les KPI viennent de l'API.
5. Zone centrale en deux colonnes équilibrées : à gauche grande carte choroplèthe interactive du Maroc par province (géométries officielles, vraie légende, zoom, tooltips, sélection); à droite courbe des rendements observés et prévisions réellement évaluées sur les cinq campagnes, lignes/couleurs distinctes et axes explicites.
6. Zone basse en trois cartes : Top 5 provinces avec barres horizontales; impact/indicateurs météo et mini-trend; Insights clés avec faits calculés et illustration végétale/blé discrète. Les clics ouvrent les détails.

### Pages cohérentes avec la même identité
- Yield Forecast : province/culture/campagne/date de coupure, action Generate Forecast, rendement/unité, intervalle uniquement si calibré, historique progressif, facteurs et version modèle.
- Climate Intelligence : pluie, températures, stress thermique, déficits, timeline des phases, filtres province/campagne.
- Scenario Simulator : sliders et presets, référence vs scénario, variation et facteurs, disclaimer sensibilité.
- Model Performance : baselines, FLAML/modèles, 5 folds chronologiques, MAE/RMSE/R², erreurs par province/campagne, prédictions vs observations, MLflow.
- MLOps Center : étapes DVC et cache, version dataset/modèle, alias champion, historique d'exécution, drift/PSI, procédure retraining/rollback, latence p50/p95, état réel du service.
- Data Explorer : tableau filtrable, sources, unités, valeurs manquantes, qualité, export.
- PWA : état réseau visible et dernière prévision en cache clairement datée.

Composants réutilisables, TypeScript strict, design tokens, routes réelles, API layer, charts connectés, loading/skeleton, empty/error states, filtres/boutons fonctionnels, accessibilité. Une vraie carte exige un GeoJSON officiel. Si absent, afficher un état vide élégant plutôt que dessiner de fausses frontières. Ne jamais copier les chiffres de la capture de référence.

## Documentation et tests à livrer
Créer/maintenir : `README.md`, `PROJECT_PLAN.md`, `ARCHITECTURE.md`, `CADRAGE.md`, `DATA_DICTIONARY.md`, `MODEL_CARD.md`, `EXPERIMENTS.md`, `.env.example`, `dvc.yaml`, `params.yaml`, Dockerfile, compose si utile, Makefile.
Tests data (unités, rendement, jointures, clés), ML (rolling split, leakage, features retardées, reproductibilité), API (auth, validation, erreurs, endpoints) et frontend (navigation, états, filtres, responsive, PWA). Utiliser des données synthétiques uniquement pour tests et démo explicitement marquée.

## Ordre de travail
A. Audit + plan + cadrage. B. Sources et audit données. C. Ingestion + DVC + cache. D. Features. E. Baselines + FLAML + backtesting 5 campagnes + fairness. F. MLflow (15+ runs comparables, champion, rollback). G. API sécurisée + mesures latence. H. Frontend premium écran par écran. I. campagnes jumelles + prévision progressive + explainability + scénarios. J. monitoring/PWA/Docker/CI. K. tests bout en bout, documentation et démonstration.

À chaque phase : résumer fichiers changés, commandes, résultats réels des tests, blocages, prochaine étape; faire un commit atomique. Terminer seulement quand l'application démarre, les flux essentiels fonctionnent, les tests pertinents passent et les limites sont documentées.
