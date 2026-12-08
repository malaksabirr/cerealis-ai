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
| Challenger | Forêt aléatoire contrainte (300 arbres, profondeur 4, ≥ 10 obs./feuille), cible = écart à la moyenne historique | Meilleur modèle test (5,68 vs 6,07 qx/ha) ; utilisé pour la sensibilité climatique, étiqueté |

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

Intervalles conformes 80 % : couverture empirique 80 % (champion, céréales, 31 mai). Détails par
campagne, UPH, culture, coupure et groupe : `EXPERIMENTS.md`.

## Limites connues
- Faible profondeur temporelle (~25 campagnes) et changement de régime 2018-19 → 2022-23
  (sécheresses atypiques) : le gain des modèles météo observé en 2013-18 ne se transfère pas.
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
climatologique réellement calculée (seuil médian 412 mm).

## Surveillance et maintenance
PSI sur fenêtre de service, seuil effectif max(0,2 ; p95 historique), alerte si ≥ 3 variables ;
procédure de réentraînement (`make refresh-data && dvc repro`), promotion par règle, `make
rollback` démontré (v2 → v1 → v2).

## Loi marocaine 09-08 (protection des données personnelles)
CEREALIS AI **ne collecte ni ne traite aucune donnée à caractère personnel** au sens de la loi
n° 09-08 du 18 février 2009 : statistiques agricoles agrégées par province, données météorologiques
maillées, limites administratives. Pas de compte utilisateur, pas de cookie de suivi, pas de
journalisation d'adresse IP par l'application ; la clé d'API est un secret technique partagé, non
nominatif ; les préférences d'affichage restent dans le stockage local du navigateur. Aucune
déclaration ou autorisation auprès de la CNDP n'est donc requise pour ce traitement ; toute
évolution introduisant des comptes nominatifs ou des données d'exploitants devra être réévaluée.

## Traçabilité
Version de données `3f71a4004b6a` (empreinte panel + features), `dvc.lock`, exécution MLflow
finale enregistrée dans le registre, `reports/train_summary.json`.
