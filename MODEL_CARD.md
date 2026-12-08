# Fiche modèle — CEREALIS AI `cerealis-yield-cereals` (v2, alias `champion`)

## Usage prévu
Estimer, avant récolte, le rendement céréalier (blé tendre, blé dur, orge et agrégat) de
33 unités provinciales harmonisées (UPH) du Maroc, à 7 dates de coupure (30 nov. → 31 mai),
pour éclairer l'analyse de la production. **Hors usage** : décisions individuelles
d'exploitation, assurance, estimation d'importations, prévision météorologique.

## Rôles servis
| Rôle | Modèle | Pourquoi |
|---|---|---|
| Champion | Moyenne historique provinciale (campagnes publiées antérieures, segment homogène) | Aucun modèle n'atteint le critère pré-enregistré (−10 % de MAE et ≥ 3/5 campagnes) |
| Challenger | Forêt aléatoire contrainte (300 arbres, profondeur 4, ≥ 10 obs./feuille), cible = écart à la moyenne historique | MAE test la plus basse des 8 modèles de machine learning (5,68 vs 6,07 qx/ha), choisie sur ces mêmes campagnes ; avantage non significatif et dépendant de 2020-21 ; utilisé pour la sensibilité climatique, étiqueté |

Les deux rôles sont déclinés en 28 modèles (4 cultures × 7 coupures), entraînés sur 1996-97 →
2022-23.

## Données
- Cible : HCP, *Official agricultural statistics, Morocco* (via FEWS NET Data Warehouse, politique
  Public) ; production (t) / superficie publiée (ha). La superficie récoltée n'est pas publiée
  (0 dans 100 % des cas) ; le rendement officiel = production / superficie dans 100 % des 3 488
  cas vérifiés.
- Variables : NASA POWER quotidien (pluie corrigée, T2M/Tmax/Tmin, rayonnement, humidité
  relative, humidité racinaire), agrégés par phase culturale et coupure ; historiques de
  rendement strictement antérieurs.
- Géographie : geoBoundaries gbOpen MAR ADM2 (ODbL), centroïdes en projection équivalente.

## Performance (backtest glissant, 5 dernières campagnes, 162 observations)
| | MAE | RMSE | R² | Biais |
|---|---|---|---|---|
| Champion | 6,07 qx/ha | 7,68 | 0,39 | −0,02 |
| Challenger | 5,68 qx/ha | 6,94 | 0,50 | +1,12 |

- MAE par campagne (champion / challenger) : 4,06 / 5,78 ; 5,84 / 6,86 ; 9,38 / 5,57 ; 6,09 / 5,60 ;
  5,04 / 4,58 (2018-19 → 2022-23). L'écart moyen (−0,40 qx/ha) n'est pas significatif (permutation
  des signes p = 0,81) et devient +0,45 qx/ha sans 2020-21 (`EXPERIMENTS.md` §4).
- MAE pondérée par la superficie (secondaire) : champion 6,89, challenger 6,08 qx/ha.
- Le R² regroupé reflète surtout les écarts de niveau entre UPH ; le biais quasi nul du champion
  masque des biais de −9,1 à +5,1 qx/ha selon la campagne.
- Intervalles conformes 80 % : couverture de 80 % sur les 162 observations (champion, céréales,
  31 mai), mais de 56 % à 97 % selon la campagne ; calibration décidée sur ces mêmes campagnes.
  Ils sont calibrés en moyenne, pas garantis pour une campagne donnée.

Détails par campagne, UPH, culture, coupure et groupe : `EXPERIMENTS.md`.

## Limites connues
- Faible profondeur temporelle (environ 25 campagnes d'entraînement, 5 campagnes test) : les
  modèles météo réduisent l'erreur de 25 à 31 % sur 2013-18 mais de 6,5 % au plus sur 2018-23, et
  les classements des modèles ne se conservent pas d'une période à l'autre. Un changement de régime
  climatique est une hypothèse possible, non démontrable avec si peu de campagnes.
- Le backtest suppose publié le rendement de la campagne précédente (160 lignes test sur 162) ; en
  conditions réelles, la source s'arrête à 2022-23 et la prévision 2026-27 utilise un historique
  vieux de 4 campagnes. Le backtest est donc optimiste sur ce point ; l'effet n'est pas mesuré.
- Les poids spatiaux de la météo (superficies 2016-2018) sont appliqués à toutes les campagnes,
  y compris celles de l'analyse de stabilité 2013-18.
- Le challenger a été sélectionné sur les campagnes qui servent à l'évaluer : sa performance
  affichée est optimiste.
- Météo réanalysée (~0,5°) en un point par province, pondéré par la superficie céréalière
  2016–2018 : ne représente ni l'irrigation ni la variabilité intra-provinciale.
- Superficie publiée ≈ superficie déclarée : en sécheresse, elle peut inclure des surfaces non
  récoltées (rendements très bas réels, conservés).
- Ruptures de découpage gérées par lignées (UPH) ; deux ruptures de composition documentées
  (Chefchaouen–Ouezzane 2010, Tiznit–Sidi Ifni 2009).
- La source s'arrête en 2022-23 : les campagnes 2023-24 → 2026-27 n'ont pas de vérité terrain ;
  la performance réelle n'y est pas mesurable. Le monitoring signale une dérive des entrées
  (printemps 2024–2026 très secs).
- Explications : sensibilités par ablation et importances par permutation = associations
  apprises, jamais des effets causaux. Les forêts n'extrapolent pas hors du domaine observé.

## Équité
Erreur relative (WAPE) plus forte dans les UPH moins arrosées (ratio 1,84 pour le champion, 1,70
pour le challenger) ; erreurs absolues proches. Groupes définis par la pluviométrie
climatologique réellement calculée (seuil médian 412 mm). Avec 16 et 17 UPH sur 5 campagnes et
sans intervalle de confiance, l'écart entre les deux modèles est descriptif.

## Surveillance et maintenance
PSI sur fenêtre de service, seuil effectif max(0,2 ; p95 historique), alerte si ≥ 3 variables ;
procédure de réentraînement (`make refresh-data && dvc repro`), promotion par règle, `make
rollback` démontré (v2 → v1 → v2).

## Loi marocaine 09-08 (protection des données personnelles)
Constat technique, sans valeur d'avis juridique :

- **Données métier** : uniquement des statistiques agricoles agrégées par province, des données
  météorologiques maillées et des limites administratives ; aucune donnée sur des personnes ou des
  exploitants.
- **Pas** de compte utilisateur ni de cookie de suivi ; la clé d'API est un secret technique
  partagé, non nominatif ; les préférences d'affichage restent dans le stockage local du
  navigateur.
- **Journaux d'accès** : uvicorn (API) enregistre l'adresse IP et le port du client, la méthode et
  le chemin de chaque requête ; nginx (web) enregistre l'adresse IP, la date, la requête, le
  referer et le user-agent. Ces journaux sont actifs par défaut (aucune directive ne les désactive
  dans `Dockerfile` ni `docker/nginx.conf.template`) et leur durée de conservation n'est pas
  configurée explicitement. Une adresse IP peut constituer une donnée à caractère personnel.

Le régime applicable au titre de la loi n° 09-08 (déclaration ou non auprès de la CNDP) n'a pas été
vérifié juridiquement. Pistes techniques, non appliquées : désactiver ou anonymiser ces journaux,
ou en limiter la durée de conservation (`EXPERIMENTS.md` §17).

## Traçabilité
Version de données `3f71a4004b6a` (empreinte panel + features), `dvc.lock`, exécution MLflow
finale enregistrée dans le registre, `reports/train_summary.json`.
