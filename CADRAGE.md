# CEREALIS AI — Cadrage

## 1. Problème métier

La production céréalière marocaine (blé tendre, blé dur, orge) est dominée par le pluvial et
varie d'un facteur 3 entre campagnes (ex. 3,4 Mt en 2021-22 contre 10,3 Mt en 2020-21 selon
la source). Les acteurs (analystes du marché, services agricoles, planification des
importations) ont besoin, **avant la récolte**, d'une estimation du rendement attendu par
province pour anticiper la production et les besoins d'approvisionnement.

**Question opérationnelle** : à une date de coupure donnée de la campagne (30 novembre →
31 mai), quel rendement céréalier attendre dans chaque unité provinciale, avec quelle
incertitude, et quels facteurs climatiques l'expliquent ?

Hors périmètre : estimation des importations (exige consommation, stocks et
approvisionnement fiables, non disponibles ici) ; prévision météorologique.

## 2. Cible

- `yield_t_ha = production_t / superficie_ha` par **unité provinciale harmonisée (UPH)** ×
  campagne × culture ; agrégat « céréales » = Σ production / Σ superficie des trois cultures
  (jamais une moyenne de rendements). Stockage en t/ha, affichage en qx/ha (× 10).
- **Écart assumé avec la formulation « superficie récoltée »** : la source officielle (HCP via
  FEWS NET) ne publie qu'une superficie par culture ; la superficie récoltée est nulle/absente
  dans 100 % des enregistrements, et le rendement officiel publié est égal à
  production / superficie publiée dans 100 % des 3 488 cas vérifiés
  (`data/processed/quality_report.json → target_definition`). Nous retenons donc la
  **définition officielle de la source**. Conséquence : en année de sécheresse, la superficie
  peut inclure des surfaces peu ou pas récoltées → rendements très bas, réels, conservés.
- Les valeurs rejetées par le contrôle qualité (erreurs de saisie avérées) deviennent
  manquantes ; aucune cible n'est imputée.

## 3. Métrique principale

**MAE (erreur absolue moyenne) en qx/ha** sur l'agrégat céréales, calculée sur les cinq
dernières campagnes publiées en backtesting chronologique (origine glissante, chaque campagne
test prédite par un modèle entraîné uniquement sur les campagnes antérieures), sur les mêmes
observations pour tous les modèles.

Justification :
- unité métier directe (qx/ha), lisible par les agronomes ;
- robuste aux campagnes extrêmes (une sécheresse ne domine pas toute l'évaluation comme avec
  le RMSE) ;
- le MAPE est instable car les rendements de sécheresse tendent vers 0 (ex. 0,03 t/ha) → il est
  rapporté seulement sur les observations ≥ 0,5 t/ha, avec le WAPE (Σ|e| / Σy).

Métriques secondaires : RMSE (pénalise les grosses erreurs), R² (si interprétable), biais,
WAPE, MAE pondérée par la superficie (proxy de l'impact sur la production), couverture des
intervalles.

## 4. Critère de succès et méthode de fixation du seuil

Le seuil n'est pas fixé a priori : il est **dérivé des baselines** évaluées sur exactement le
même protocole.

1. Calculer la MAE backtest des trois baselines naïves : dernière valeur provinciale
   disponible, moyenne des 3 campagnes antérieures, moyenne historique provinciale.
2. `MAE_ref` = meilleure (plus faible) de ces trois MAE.
3. **Critère de succès** : le modèle retenu doit
   - (a) obtenir une MAE ≤ 0,90 × `MAE_ref` (gain ≥ 10 %, seuil choisi pour dépasser la
     variabilité d'une campagne à l'autre des baselines), **et**
   - (b) battre la meilleure baseline sur au moins 3 des 5 campagnes test (robustesse, pas
     un seul score agrégé).
4. Si aucun modèle ne satisfait (a) et (b), la meilleure baseline est retenue comme champion
   (une baseline peut gagner). Le meilleur modèle non retenu est conservé comme
   **challenger** (rôle distinct, étiqueté comme tel dans l'API et l'interface) pour les
   analyses de sensibilité et la comparaison continue.
5. Les cinq campagnes précédant la période test sont backtestées avec le même protocole et
   rapportées comme **analyse de stabilité** ; elles n'interviennent pas dans la décision.

Les valeurs numériques obtenues sont consignées en section 5 et dans `EXPERIMENTS.md`.

## 5. Valeurs obtenues (dvc repro du 7 décembre 2026)

| Élément | Valeur |
|---|---|
| Meilleure baseline (test 2018-19 → 2022-23) | moyenne historique provinciale, MAE_ref = 6,07 qx/ha |
| Seuil de succès | 0,9 × 6,07 = 5,47 qx/ha et ≥ 3/5 campagnes gagnées |
| Meilleur modèle | forêt aléatoire contrainte (anomalie), MAE 5,68 qx/ha (−6,5 %), 3/5 campagnes |
| Décision | **critère non atteint** → champion = moyenne historique ; challenger = forêt contrainte |
| Stabilité 2013-14 → 2017-18 (hors décision) | forêt 4,11 vs meilleure baseline 5,69 qx/ha (−28 %) |

Détails et diagnostic du changement de régime : `EXPERIMENTS.md`.

## 6. Contraintes

- Aucune donnée inventée ; tout chiffre affiché vient de l'API, elle-même alimentée par le
  pipeline (source, période, unité, provenance).
- Aucune fuite temporelle : splits chronologiques, historiques de rendement strictement
  antérieurs, climatologie de référence 1981-82 → 2009-10 (antérieure à toute campagne test),
  imputation/standardisation apprises sur le seul jeu d'entraînement de chaque fold.
- Exécution sur CPU (MacBook Intel 16 Go) : pipeline complet en quelques minutes.
- Aucune donnée personnelle (voir `MODEL_CARD.md`, loi 09-08).
