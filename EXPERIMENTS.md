# CEREALIS AI — Journal des expériences

Trois origines de chiffres, signalées dans le texte :

- **pipeline** : produit par `dvc repro` (`reports/train_summary.json`, `reports/evaluation.json`,
  `reports/metrics.json`, `reports/drift.json`, `reports/latency_benchmark.json`) et par MLflow
  (`mlflow.db`) ;
- **analyse** : calculé hors pipeline, en lecture seule, sur les artefacts du pipeline
  (`models/backtest/candidates.parquet`, `models/backtest/intervals.parquet`,
  `data/processed/*.parquet`) ; méthode et code en annexe, résultats reproductibles (graine 0) ;
- **session** : connu uniquement par l'historique de la session de développement, non vérifiable
  dans le dépôt Git ; jamais présenté comme un fait établi.

Aucune valeur n'est saisie à la main.

## 1. Protocole

| Élément | Valeur |
|---|---|
| Cible | rendement céréales (blé tendre + blé dur + orge), Σ production / Σ superficie, t/ha (affiché qx/ha) |
| Unités | 33 unités provinciales harmonisées (UPH) modélisées sur 36 |
| Données d'entraînement | campagnes 1996-97 → 2022-23 (850 cibles céréales valides, 28 à 33 UPH par campagne) |
| Backtest | origine glissante (expanding window) : chaque campagne test est prédite par un modèle entraîné **uniquement** sur les campagnes antérieures ([backtest.py:42-43](src/cerealis/models/backtest.py#L42-L43)) |
| Test officiel | 5 dernières campagnes publiées : 2018-19, 2019-20, 2020-21, 2021-22, 2022-23 (162 observations : 32, 33, 32, 32, 33) ([train.py:98-101](src/cerealis/pipeline/train.py#L98-L101)) |
| Stabilité (hors décision) | 2013-14 → 2017-18 |
| Observations évaluées | identiques pour tous les modèles : cible valide + historique provincial + météo disponible à la coupure ([backtest.py:30-31](src/cerealis/models/backtest.py#L30-L31)) |
| Information à la date de prévision | météo jusqu'à la coupure (phases terminées seulement) ; rendements valides des campagnes antérieures du même segment ; climatologie fixe 1981-82 → 2009-10 |
| Hypothèse de publication | le backtest suppose publié le rendement de la campagne précédente (voir §6.1) |
| Coupure principale | 31 mai (saison complète) ; 6 coupures précoces pour la prévision progressive |
| Graine | 42 ; FLAML en nombre d'essais fixe (40) → reproductible |
| Métrique principale | MAE non pondérée sur les 162 couples UPH × campagne, en qx/ha ([metrics.py:23](src/cerealis/models/metrics.py#L23)) |

## 2. Modèles comparés (11 configurations, MLflow `run_type=candidate`) — pipeline

MAE/RMSE/biais en qx/ha, test = 5 dernières campagnes.

| Modèle | MAE test | RMSE | R² | Biais | WAPE | MAE stabilité | MAE 10 campagnes |
|---|---|---|---|---|---|---|---|
| Forêt contrainte (anomalie) — **challenger** | **5,68** | 6,94 | 0,50 | +1,12 | 40,5 % | 4,11 | **4,89** |
| ElasticNet (anomalie) | 5,86 | 7,31 | 0,44 | +1,01 | 41,7 % | 4,19 | 5,02 |
| FLAML AutoML (ratio) | 5,87 | 7,10 | 0,48 | +2,47 | 41,8 % | 4,18 | 5,02 |
| Baseline — moyenne historique — **champion** | 6,07 | 7,68 | 0,39 | −0,02 | 43,3 % | 6,51 | 6,29 |
| Ridge (anomalie) | 6,12 | 7,47 | 0,42 | +1,45 | 43,6 % | 4,22 | 5,16 |
| Forêt contrainte (ratio) | 6,16 | 7,44 | 0,42 | +1,29 | 43,9 % | 4,08 | 5,11 |
| Ridge (ratio) | 6,18 | 7,42 | 0,43 | +0,76 | 44,0 % | 4,04 | 5,10 |
| Ridge (niveau) | 6,24 | 7,67 | 0,39 | +0,97 | 44,5 % | 4,26 | 5,24 |
| Baseline — moyenne 3 campagnes | 6,47 | 8,24 | 0,30 | +1,75 | 46,1 % | 5,69 | 6,08 |
| Boosting contraint (ratio) | 6,67 | 8,16 | 0,31 | −0,40 | 47,6 % | 3,94 | 5,30 |
| Baseline — dernière valeur | 9,73 | 12,32 | −0,58 | +1,43 | 69,4 % | 7,46 | 8,59 |

Le R² est calculé sur les données regroupées : il mesure surtout l'écart de niveau entre provinces,
pas la capacité à prévoir une année (voir §6.5).

MAE par campagne test (qx/ha) — pipeline :

| Modèle | 18-19 | 19-20 | 20-21 | 21-22 | 22-23 | 5 campagnes |
|---|---|---|---|---|---|---|
| Moyenne historique (champion) | 4,06 | 5,84 | 9,38 | 6,09 | 5,04 | 6,07 |
| Moyenne 3 campagnes | 4,89 | 9,51 | 8,42 | 6,09 | 3,42 | 6,47 |
| Dernière valeur | 8,80 | 6,83 | 13,94 | 13,15 | 6,17 | 9,73 |
| Forêt contrainte (anomalie) | 5,78 | 6,86 | 5,57 | 5,60 | 4,58 | 5,68 |
| ElasticNet (anomalie) | 4,60 | 8,37 | 5,80 | 6,08 | 4,41 | 5,86 |
| FLAML (ratio) | 6,78 | 7,81 | 4,76 | 5,85 | 4,12 | 5,87 |
| Ridge (anomalie) | 4,59 | 8,59 | 6,35 | 5,99 | 5,05 | 6,12 |
| Forêt contrainte (ratio) | 6,42 | 7,66 | 5,88 | 5,60 | 5,24 | 6,16 |
| Ridge (ratio) | 6,28 | 7,40 | 6,29 | 5,89 | 5,03 | 6,18 |
| Ridge (niveau) | 4,56 | 8,53 | 7,54 | 5,66 | 4,89 | 6,24 |
| Boosting contraint (ratio) | 6,20 | 7,42 | 8,40 | 5,57 | 5,79 | 6,67 |

MAE par campagne de stabilité (qx/ha) — pipeline :

| Modèle | 13-14 | 14-15 | 15-16 | 16-17 | 17-18 |
|---|---|---|---|---|---|
| Moyenne historique | 4,06 | 8,95 | 5,66 | 5,56 | 8,29 |
| Forêt contrainte (anomalie) | 3,13 | 4,70 | 5,08 | 2,69 | 4,92 |
| FLAML | 2,85 | 4,21 | 6,41 | 3,10 | 4,28 |
| ElasticNet | 3,40 | 4,50 | 5,46 | 3,37 | 4,18 |

## 3. Règle de décision et résultat (CADRAGE.md §4) — pipeline

- La règle (a) MAE ≤ 0,9 × meilleure baseline et (b) au moins 3 campagnes gagnées sur 5 figure
  dans le premier commit du dépôt (voir §7) ; elle n'a pas été modifiée depuis.
- Meilleure baseline sur le test : moyenne historique provinciale, MAE_ref = **6,07 qx/ha**.
- Seuil : 0,9 × 6,07 = **5,47 qx/ha** et ≥ 3 campagnes gagnées sur 5.
- Modèle de MAE test la plus basse : forêt contrainte, **5,68 qx/ha** (−6,5 %), 3 campagnes
  gagnées sur 5.
- **Critère non atteint** → champion = moyenne historique ; challenger = forêt contrainte.

Ce résultat est la conséquence de la règle. Il ne démontre pas que la moyenne historique
généralise mieux que les modèles météo, ni l'inverse (§4).

Période de stabilité (2013-14 → 2017-18, hors décision) : les modèles météo font 3,94 à 4,26 qx/ha
contre 5,69 pour la meilleure baseline de cette période (moyenne 3 campagnes), soit **25 à 31 %**
d'erreur en moins ; contre la moyenne historique (6,51), la réduction est de 35 à 40 %. Sur la
période test, le meilleur modèle ne gagne que 6,5 %. Cette différence entre périodes est un
constat ; ses causes sont discutées en §5 et §6.2.

## 4. Incertitude des résultats — analyse

**Avertissement.** Le test compte 162 observations, mais seulement 5 campagnes. Les UPH d'une
même campagne subissent la même année climatique et leurs erreurs sont fortement corrélées :
l'échantillon effectif est plus proche de 5 que de 162. Les résultats ci-dessous sont descriptifs
et ne constituent pas une preuve de généralisation.

### 4.1 Écart à la moyenne historique, par campagne (qx/ha ; négatif = modèle meilleur)

| Modèle | 18-19 | 19-20 | 20-21 | 21-22 | 22-23 | Écart moyen | Campagnes gagnées |
|---|---|---|---|---|---|---|---|
| Forêt contrainte (anomalie) | +1,73 | +1,02 | −3,81 | −0,49 | −0,46 | −0,40 | 3/5 |
| ElasticNet (anomalie) | +0,54 | +2,53 | −3,57 | −0,02 | −0,63 | −0,23 | 3/5 |
| FLAML (ratio) | +2,73 | +1,97 | −4,61 | −0,24 | −0,92 | −0,22 | 3/5 |
| Ridge (anomalie) | +0,53 | +2,75 | −3,03 | −0,10 | +0,01 | +0,03 | 2/5 |
| Forêt contrainte (ratio) | +2,37 | +1,81 | −3,50 | −0,49 | +0,20 | +0,08 | 2/5 |
| Ridge (ratio) | +2,23 | +1,56 | −3,09 | −0,20 | −0,01 | +0,10 | 3/5 |
| Ridge (niveau) | +0,50 | +2,69 | −1,84 | −0,43 | −0,15 | +0,16 | 3/5 |
| Boosting contraint (ratio) | +2,14 | +1,58 | −0,98 | −0,53 | +0,75 | +0,59 | 2/5 |

Les 8 modèles météo sont **moins bons** que la moyenne historique en 2018-19 et 2019-20, et tous
meilleurs en 2020-21.

### 4.2 Sensibilité : retrait successif de chaque campagne (écart moyen sur les 4 restantes)

| Modèle | sans 18-19 | sans 19-20 | sans 20-21 | sans 21-22 | sans 22-23 |
|---|---|---|---|---|---|
| Forêt contrainte (anomalie) | −0,94 | −0,76 | **+0,45** | −0,38 | −0,39 |
| ElasticNet (anomalie) | −0,42 | −0,92 | **+0,60** | −0,28 | −0,13 |
| FLAML (ratio) | −0,95 | −0,76 | **+0,88** | −0,21 | −0,04 |

**L'avantage de la forêt contrainte dépend de la campagne 2020-21** : sans elle, la forêt est en
moyenne moins bonne que la moyenne historique (+0,45 qx/ha). Il en va de même pour ElasticNet et
FLAML.

### 4.3 Permutation des signes et intervalles par campagne

- Test de permutation exact des signes sur les 5 écarts par campagne (32 combinaisons, bilatéral).
- Intervalle à 95 % par rééchantillonnage des campagnes (on tire 5 campagnes avec remise et l'on
  recalcule l'écart de MAE regroupée ; 5 000 tirages, graine 0).

| Modèle | p (permutation des signes) | IC 95 % de l'écart (rééchantillonnage par campagne) |
|---|---|---|
| Forêt contrainte (anomalie) | 0,81 | [−2,16 ; +1,00] |
| ElasticNet (anomalie) | 0,69 | [−2,15 ; +1,39] |
| FLAML (ratio) | 0,88 | [−2,52 ; +1,83] |
| Ridge (anomalie) | 0,94 | [−1,73 ; +1,64] |
| Forêt contrainte (ratio) | 0,94 | [−1,81 ; +1,71] |
| Ridge (ratio) | 1,00 | [−1,56 ; +1,51] |
| Ridge (niveau) | 0,81 | [−1,09 ; +1,51] |
| Boosting contraint (ratio) | 0,38 | [−0,44 ; +1,63] |

Aucun écart n'est statistiquement établi. Même en traitant à tort les 162 observations comme
indépendantes (rééchantillonnage simple), l'intervalle de la forêt est [−0,93 ; +0,12] et contient
0. **La supériorité de la forêt contrainte sur la moyenne historique n'est pas démontrée.**
Avec 5 campagnes, ces tests ont aussi une faible puissance : ils ne démontrent pas non plus
l'équivalence des modèles.

### 4.4 Instabilité des classements entre périodes

Rang des 8 modèles de machine learning (1 = MAE la plus basse) :

| Modèle | Rang stabilité (2013-18) | Rang test (2018-23) |
|---|---|---|
| Boosting contraint (ratio) | 1 | 8 |
| Ridge (ratio) | 2 | 6 |
| Forêt contrainte (ratio) | 3 | 5 |
| Forêt contrainte (anomalie) | 4 | 1 |
| FLAML (ratio) | 5 | 3 |
| ElasticNet (anomalie) | 6 | 2 |
| Ridge (anomalie) | 7 | 4 |
| Ridge (niveau) | 8 | 7 |

Corrélation de rang de Spearman entre les deux périodes : 0,16 sur les 11 configurations, −0,29 sur
les 8 modèles de machine learning. Un classement établi sur 5 campagnes ne prédit pas le classement
sur les 5 suivantes ; le choix d'un « meilleur » modèle sur un tel échantillon comporte une large
part de hasard (§6.4).

### 4.5 MAE pondérée par la superficie (métrique secondaire, CADRAGE.md §3) — pipeline

| Modèle | MAE non pondérée (principale) | MAE pondérée par la superficie publiée |
|---|---|---|
| Forêt contrainte (anomalie) | 5,68 | 6,08 |
| FLAML (ratio) | 5,87 | 6,30 |
| ElasticNet (anomalie) | 5,86 | 6,45 |
| Forêt contrainte (ratio) | 6,16 | 6,51 |
| Ridge (ratio) | 6,18 | 6,85 |
| Moyenne historique (champion) | 6,07 | 6,89 |
| Ridge (anomalie) | 6,12 | 6,93 |
| Boosting contraint (ratio) | 6,67 | 6,98 |
| Ridge (niveau) | 6,24 | 7,05 |
| Moyenne 3 campagnes | 6,47 | 7,64 |
| Dernière valeur | 9,73 | 11,35 |

Sur cette métrique secondaire, la forêt fait −11,8 % par rapport à la moyenne historique. La
décision reste fondée sur la métrique principale pré-enregistrée (MAE non pondérée) ; changer de
métrique après avoir vu les résultats serait un choix opportuniste. Cette pondération utilise la
superficie réelle de la campagne évaluée, inconnue au moment d'une vraie prévision ; elle sert
uniquement à l'évaluation.

### 4.6 Couverture des intervalles de prédiction à 80 %, par campagne (céréales, 31 mai) — analyse

| Rôle | 18-19 | 19-20 | 20-21 | 21-22 | 22-23 | 5 campagnes (n = 162) |
|---|---|---|---|---|---|---|
| Champion | 94 % | 70 % | **56 %** | 81 % | 97 % | 80 % |
| Challenger | 66 % | 61 % | 84 % | 75 % | 85 % | 74 % |

La couverture globale du champion atteint 80 %, mais elle varie de 56 % à 97 % selon la campagne :
les intervalles sont calibrés **en moyenne** sur ces 5 campagnes, pas pour une campagne donnée
(voir aussi §6.3).

### 4.7 Ce que l'on peut conclure, et ce que l'on ne peut pas

- On peut dire : sur les 5 campagnes test, la forêt contrainte a la MAE la plus basse (5,68 contre
  6,07), un RMSE plus bas (6,94 contre 7,68) et une erreur quadratique réduite de 18,3 % par rapport
  à la moyenne historique ; elle gagne 3 campagnes sur 5.
- On ne peut pas dire : que cette supériorité est établie, qu'elle se reproduira, ni que la moyenne
  historique « généralise mieux ». Le champion est désigné par une règle fixée à l'avance, pas par
  une preuve de supériorité.

## 5. Lecture des campagnes test — analyse

Méthode : rendement national = Σ production / Σ superficie des UPH modélisées ; pluie = cumul
1er sept. → 31 mai rapporté à la moyenne 1981-82 → 2009-10, moyenne des UPH pondérée par leur
superficie publiée de la campagne ; phases = médiane sur les UPH du rapport « pluie de la phase /
moyenne 1981-82 → 2009-10 de la même UPH ». Rendement national moyen 1996-97 → 2022-23 : 1,31 t/ha.

| Campagne | Rendement national | Production | Pluie (% normale) | Profil par phase | Biais champion / forêt (qx/ha) |
|---|---|---|---|---|---|
| 2018-19 | 1,47 t/ha | 5,17 Mt | 101 % | cumul normal ; mai à 17 % | −0,14 / +4,42 |
| 2019-20 | **0,74 t/ha** | 3,20 Mt | 84 % | tallage 22 %, montaison 193 %, remplissage 142 % | +5,11 / +6,35 |
| 2020-21 | 2,43 t/ha | 10,01 Mt | 155 % | tallage 155 %, montaison 126 % | **−9,13** / −4,98 |
| 2021-22 | **0,97 t/ha** | 3,39 Mt | 67 % | préparation 29 %, semis 57 %, tallage 17 % | +4,42 / +2,44 |
| 2022-23 | 1,50 t/ha | 5,50 Mt | 67 % | montaison 8 %, épiaison 19 %, remplissage 150 % | −0,50 / −2,69 |

Lecture :

- **2019-20** : sécheresse hivernale (tallage à 22 % de la normale) suivie de pluies tardives. Le
  cumul de campagne (84 %) masque cette séquence et le rendement s'effondre ; tous les modèles
  surestiment.
- **2021-22** : la sécheresse la plus sévère du test, dès l'automne (production de 3,39 Mt). Tous
  les modèles surestiment, la forêt un peu moins que le champion.
- **2022-23** : printemps très sec (montaison 8 %, épiaison 19 %) mais rendement de 1,50 t/ha,
  au-dessus de la moyenne nationale 1996-97 → 2022-23 ; la forêt sous-estime.
- **2020-21** : année humide de rebond (10,01 Mt). La moyenne historique sous-estime de 9 qx/ha
  en moyenne ; c'est la campagne qui décide de l'écart entre modèles (§4.2).
- **2018-19** : année proche de la normale, où tous les modèles météo font moins bien que la
  moyenne historique (la forêt surestime de 4,4 qx/ha).

L'hypothèse d'un « changement de régime » entre 2013-18 et 2018-23 n'est pas démontrable avec
5 campagnes : l'écart de performance peut aussi relever de la variabilité d'échantillonnage (§4.4)
ou, en partie, du biais décrit en §6.2.

## 6. Limites méthodologiques déclarées

### 6.1 Délai de publication des rendements
- Faits : la source extraite le 7 décembre 2026 (FEWS NET, `data/raw/fews/*.meta.json`) s'arrête à
  la campagne 2022-23. Dans le backtest, 160 des 162 lignes test utilisent comme dernière valeur
  le rendement de la campagne précédente (ancienneté 1 ; 1 ligne à 2, 1 à 3). La prévision réelle
  de 2026-27 utilise un historique d'ancienneté 4 pour les 33 UPH.
- Conséquence : le backtest suppose une information plus récente que celle dont on dispose
  réellement ; il est donc optimiste pour les variables d'historique (dernière valeur, moyenne
  3 campagnes, et dans une moindre mesure moyenne historique). Tous les modèles météo utilisent
  aussi ces variables.
- Inconnu : le délai propre au HCP (par rapport au délai d'intégration dans FEWS NET) et l'effet
  de ce délai sur les erreurs, qui n'a pas été mesuré.

### 6.2 Poids météo issus des superficies 2016-2018
- Faits : la météo de chaque UPH est une moyenne de ses points ADM2 pondérée par la superficie
  céréalière moyenne publiée sur 2016-2018 (58 points sur 69 ; les 11 autres reçoivent la médiane
  des autres membres de leur UPH) ; ces poids s'appliquent à **toutes** les campagnes.
- Conséquence : ils sont antérieurs aux 5 campagnes test (2018-19 → 2022-23), mais contemporains ou
  postérieurs aux campagnes de stabilité (2013-14 → 2017-18) et aux données d'entraînement : léger
  regard vers l'avenir dans l'analyse de stabilité, celle-là même où les modèles météo paraissent
  meilleurs. Effet non mesuré.
- Autres décisions prises avec l'ensemble de l'historique : contrôle des pics de superficie
  (médiane de toutes les campagnes du segment, [harmonize.py:117-124](src/cerealis/data/harmonize.py#L117-L124))
  et construction des UPH (`config/units.yaml`).

### 6.3 Calibration des intervalles sur les campagnes test
- Le quantile conforme déployé et le drapeau « calibré » (qui conditionne l'affichage d'un
  intervalle) sont calculés sur les 5 campagnes test ([train.py:189-191](src/cerealis/pipeline/train.py#L189-L191)).
- La tolérance de ±6,3 points suppose 162 observations indépendantes
  ([conformal.py:62](src/cerealis/models/conformal.py#L62)) ; or la couverture varie de 56 % à 97 %
  selon la campagne (§4.6).
- Les intervalles évalués campagne par campagne sont, eux, calibrés sur les 5 campagnes précédentes
  hors échantillon.

### 6.4 Sélection du challenger sur le même test
Le challenger est le meilleur des 8 modèles de machine learning sur les 5 campagnes qui servent à
l'évaluer ([train.py:142-143](src/cerealis/pipeline/train.py#L142-L143)). Sa MAE de 5,68 est donc
optimiste (effet du « vainqueur »), d'autant que les classements sont instables (§4.4). La même
remarque vaut, plus faiblement, pour la référence : la meilleure des 3 baselines est aussi choisie
sur le test, ce qui rend le seuil plus exigeant.

### 6.5 Interprétation du R² et du biais global
- Le R² regroupé inclut les écarts de niveau entre UPH ; la réduction d'erreur quadratique par
  rapport à la moyenne historique (forêt 18,3 %, FLAML 14,5 %, ElasticNet 9,3 %) mesure mieux
  l'apport des modèles sur l'aléa annuel.
- Le biais global quasi nul du champion (−0,02 qx/ha) est la moyenne de biais forts et de signes
  opposés selon la campagne (−9,13 à +5,11, §5).

### 6.6 FLAML
La perte de validation interne de FLAML (0,32 à 0,46) est exprimée dans l'espace de la cible
transformée (ratio) et n'est pas comparable à la MAE test : l'absence de surapprentissage n'est pas
démontrée. Seul constat : 4,18 qx/ha en stabilité contre 5,87 en test, un écart du même ordre que
celui des autres modèles.

### 6.7 Unités traitées à égalité
La métrique principale donne le même poids à une petite UPH (Casablanca, environ 35 kha) qu'à
Settat–Berrechid (environ 436 kha). La MAE pondérée (§4.5) complète cette vue.

## 7. Historique du protocole et traçabilité

### Vérifiable dans Git
| Élément | Preuve |
|---|---|
| La règle (a) 0,90 × meilleure baseline, (b) ≥ 3/5 campagnes et le repli sur la meilleure baseline figurent dans le premier commit | `git show b50733a:CADRAGE.md` (commit du 2026-12-07 18:18:26) |
| Le premier code de modélisation (train, sélection, modèles) est commité après | commit `4dd5680` (2026-12-07 19:13:54) |
| Le rôle « challenger » (phrase ajoutée au point 4) et l'analyse de stabilité (point 5) ont été ajoutés à `CADRAGE.md` dans le même commit que les premiers résultats | `git diff b50733a 4dd5680 -- CADRAGE.md` |
| La règle (a)/(b) n'a pas été modifiée depuis | `git diff b50733a HEAD -- CADRAGE.md` |

Limite de cette preuve : les dates de commit Git sont locales. Elles établissent l'ordre des
commits, pas la chronologie exacte des calculs ; les versions intermédiaires du code
d'entraînement n'ont jamais été commitées.

### Connu uniquement par l'historique de la session (non vérifiable dans le dépôt)
1. Un premier backtest exploratoire, incluant les campagnes test, a été lu avant que la liste des
   modèles ne soit figée. La cible relative `ratio` et l'élargissement de la grille alpha ont
   ensuite été choisis sur la seule période de stabilité.
2. Une règle de décision intermédiaire a été codée et exécutée : sélection sur 2013-18, puis
   confirmation sur le test avec repli sur la baseline sélectionnée en 2013-18. Elle désignait la
   moyenne 3 campagnes comme champion (MAE test 6,47). Elle a été remplacée par la règle
   pré-enregistrée de `CADRAGE.md`, qui désigne la moyenne historique (6,07). Les deux règles
   aboutissent à une baseline.
3. FLAML avec un budget en secondes a donné 6,01 puis 6,45 qx/ha selon la charge CPU ; il a été
   remplacé par un nombre d'essais fixe (40), qui donne 5,87.
4. Le magasin MLflow de développement a été réinitialisé (premier entraînement en échec, puis
   protocole intermédiaire) avant les deux entraînements officiels (v1, v2), qui totalisent
   136 exécutions.
5. Du code a été modifié pendant un `dvc repro` ; l'étape `train` a ensuite été relancée de force
   pour que `dvc.lock` corresponde au code (version v2 du registre).

## 8. AutoML FLAML vs baseline — pipeline

- Espace borné : `lgbm` (20–400 arbres, 4–16 feuilles, ≥ 10 échantillons/feuille, régularisation),
  `rf`, `extra_tree` (50–400 arbres, 4–32 feuilles) ; validation interne **chronologique** (3
  dernières campagnes d'entraînement, `CampaignExpandingSplit`), métrique MAE, 40 essais.
- Configurations retenues par fold : `rf` (2019 : 120 arbres, 6 feuilles), puis `extra_tree`
  (109–119 arbres, 7–13 feuilles, max_features 0,53–0,73) — toujours des arbres peu profonds.
- Résultat : 5,87 qx/ha (−3,4 % vs baseline, non significatif, §4.3), biais +2,47 qx/ha et pire
  campagne 2019-20 (7,81). FLAML ne fait pas mieux qu'une forêt contrainte réglée à la main. Avec
  650 à 780 lignes par fold et environ 25 campagnes, une recherche automatique a peu de marge ;
  l'absence de surapprentissage n'est pas démontrée (§6.6).

## 9. Prévision progressive (challenger, céréales, test) — pipeline

| Coupure | 30 nov. | 31 déc. | 31 janv. | fin févr. | 31 mars | 30 avr. | 31 mai |
|---|---|---|---|---|---|---|---|
| MAE challenger | 8,49 | 7,10 | 6,46 | 5,64 | 5,76 | 5,67 | 5,68 |
| MAE moyenne historique | 6,07 | 6,07 | 6,07 | 6,07 | 6,07 | 6,07 | 6,07 |

Aux coupures du 30 novembre au 31 janvier, le challenger est moins précis que la moyenne
historique : l'interface l'affiche (« signal peu fiable à cette date ») au lieu de présenter
l'écart comme un impact. À partir de fin février, il est un peu meilleur, sans que cet écart soit
plus établi que celui de la coupure finale.

## 10. Cultures (coupure 31 mai, test) — pipeline

| Culture | Champion | Challenger |
|---|---|---|
| Céréales | 6,07 | 5,68 |
| Blé tendre | 6,52 | 6,27 |
| Blé dur | 6,73 | 5,75 |
| Orge | 5,59 | 5,15 |

Les mêmes réserves d'incertitude (§4) s'appliquent ; elles n'ont pas été recalculées par culture.

## 11. Équité (UPH plus / moins arrosées) — pipeline

Groupes : pluie cumulée climatologique sept.–mai 1981-82→2009-10 (NASA POWER) ; seuil = médiane
des 33 UPH = **412 mm** (17 UPH plus arrosées, 16 moins arrosées).

| Modèle | MAE moins arrosées | MAE plus arrosées | WAPE moins / plus |
|---|---|---|---|
| Moyenne historique | 6,01 | 6,13 | 62,5 % / 34,0 % (ratio 1,84) |
| Forêt contrainte | 5,38 | 5,95 | 56,0 % / 33,0 % (ratio 1,70) |

En absolu les erreurs sont proches ; en relatif elles sont bien plus fortes dans les UPH sèches
(rendements bas et très variables). Le ratio est un peu plus faible pour la forêt, mais avec 16 et
17 UPH sur 5 campagnes et sans intervalle de confiance, cette différence est descriptive.

## 12. Explicabilité — pipeline

Permutation par famille (challenger, folds test) : historique de rendement +2,89 qx/ha, humidité
du sol +0,13, pluie +0,07, températures +0,03 ; chaleur, gel, rayonnement ≈ 0. Le modèle s'appuie
d'abord sur le niveau provincial ; la météo apporte un ajustement modeste sur la période test.
Explication locale : contribution par ablation (variable → médiane d'entraînement), non additive,
non causale. Sur les folds 2021 à 2023, la validation interne du Ridge (anomalie) retient un alpha
de 1 000, ce qui réduit fortement le poids des variables météo.

## 13. MLflow, registre, rollback — pipeline

- 68 exécutions par entraînement : 11 candidats + 2 rôles × 4 cultures × 7 coupures + 1 final ;
  136 au total (2 entraînements officiels : 22 candidats, 112 de grille, 2 finales). Paramètres,
  métriques (test, stabilité, par fold, couverture), artefacts (prédictions, journal des folds)
  consignés.
- Registre `cerealis-yield-cereals` : v1 (7 déc. 18:43) puis v2 (7 déc. 19:06, FLAML déterministe).
- Démonstration réelle (8 déc.) sur l'API en cours d'exécution :

```text
AVANT    registry_version 2
make rollback → rollback: champion v2 -> v1 ; exported v1 to models/serving ; API rechargée (200)
APRÈS    registry_version 1
make promote V=2 → {'previous': 1, 'current': 2} ; API rechargée (200)
```
Historique (`reports/registry_history.json`) : promote ∅→1, promote 1→2, rollback 2→1, promote 1→2.

## 14. DVC et cache — pipeline

`dvc repro` exécute 7 étapes (ingestion agricole, limites, météo, construction du jeu, train,
evaluate, monitor). Seconde exécution sans changement (`scripts/dvc_cache_demo.py`, 8 déc.) :
**7/7 étapes sautées en 1,26 s**, `dvc status` = « Data and pipelines are up to date ».

## 15. Monitoring (dérive des entrées) — pipeline

| Fenêtre | Coupure | Alertes | Principales variables (PSI / seuil effectif) |
|---|---|---|---|
| 2023-24 → 2025-26 | 31 mai | 8 → alerte globale | pluie de mai 3,55 / 0,93 ; rayonnement de mai 2,12 / 1,61 ; pluie d'avril 1,96 / 1,72 ; pluie de semis 1,29 / 0,88 |
| 2023-24 → 2026-27 | 30 nov. | 3 → alerte globale | cumul de pluie 0,92 / 0,78 ; température 30 derniers jours 0,90 / 0,20 ; humidité du sol 0,24 / 0,20 |

Diagnostic : mai 2024, 2025 et 2026 ont reçu 0,14–0,23 mm/j contre 0,81 en moyenne 1983–2023
(source MERRA-2/SYN1deg vérifiée : pas un changement de source). Procédure : réentraîner dès la
publication d'une nouvelle campagne par la source ; la performance réelle de ces campagnes n'est
pas mesurable tant que la vérité terrain n'est pas publiée.

## 16. Latence de l'API (benchmark défini, 200 requêtes, uvicorn 1 worker, MacBook Intel) — pipeline

| Requête | p50 | p95 |
|---|---|---|
| health | 1,5 ms | 1,8 ms |
| overview | 208 ms | 254 ms |
| forecast UPH (challenger + explication) | 81 ms | 90 ms |
| forecast/map | 15 ms | 17 ms |
| forecast/progressive | 259 ms | 305 ms |
| scenarios | 148 ms | 166 ms |
| twins | 27 ms | 29 ms |

Optimisation mesurée : l'explication par ablation passait par 45 prédictions séparées d'une forêt
en `n_jobs=4` (p50 1 920 ms) ; prédiction groupée + `n_jobs=1` au service → 81 ms.

## 17. Docker (8 décembre 2026)

- `docker compose build` : `cerealis-ai-api:1.0.0` (996 Mo) et `cerealis-ai-web:1.0.0` (78 Mo) ;
  seconde construction : toutes les couches `CACHED` (dépendances copiées avant le code).
- `docker compose up -d` (ports hôtes 8010/8090, 8000/8080 étant occupés par un autre projet
  local) : API `healthy` (healthcheck interne), store chargé en 9 s.
- `scripts/docker_smoke_test.sh` : « OK : API (health, 401, 403, 200) et web (SPA + proxy /api)
  fonctionnels ». Clé d'API absente des fichiers servis (0 occurrence). Overview rendu sans erreur
  console via nginx.
- Les journaux d'accès d'uvicorn et de nginx enregistrent les adresses IP clientes (voir
  `MODEL_CARD.md`, section loi 09-08).

## Annexe — code des analyses (§4 à §6)

Exécuté en lecture seule depuis la racine du dépôt, avec l'environnement du projet
(`.venv/bin/python -B`). Il ne fait pas partie du pipeline DVC (recommandation : l'intégrer à
l'étape `evaluate`).

```python
import itertools
import numpy as np
import pandas as pd

P = pd.read_parquet("models/backtest/candidates.parquet")
test = [2019, 2020, 2021, 2022, 2023]
A = P[P.fold.isin(test)].assign(ae=lambda d: (d.y_pred - d.y_true).abs() * 10)
pf = A.groupby(["model", "fold"]).ae.mean().unstack()           # MAE par campagne (qx/ha)
base = pf.loc["baseline_hist_mean"]

def audit(model, n_boot=5000, seed=0):
    d = (pf.loc[model] - base)[test]                             # écart par campagne
    loco = {c: d.drop(c).mean() for c in test}                   # retrait d'une campagne
    flips = [np.mean(d.values * np.array(s)) for s in itertools.product([1, -1], repeat=5)]
    p = np.mean(np.abs(flips) >= abs(d.mean()) - 1e-12)          # permutation exacte des signes
    rng = np.random.default_rng(seed)
    g = {c: (A[(A.model == model) & (A.fold == c)].sort_values("unit_id").ae.values,
             A[(A.model == "baseline_hist_mean") & (A.fold == c)].sort_values("unit_id").ae.values)
         for c in test}
    boot = []
    for _ in range(n_boot):                                       # rééchantillonnage par campagne
        cs = rng.choice(test, 5, replace=True)
        boot.append(np.concatenate([g[c][0] for c in cs]).mean()
                    - np.concatenate([g[c][1] for c in cs]).mean())
    return d, loco, p, np.percentile(boot, [2.5, 97.5])
```

Les autres chiffres (couverture par campagne, MAE pondérée, campagnes, ancienneté de l'historique,
corrélation de rang) proviennent de `models/backtest/intervals.parquet`, `reports/evaluation.json`,
`data/processed/{yields,features,panel,weather_points}.parquet` et
`data/raw/fews/ma_cropproductionfacts.csv.gz.meta.json`, avec les méthodes décrites en §4 et §5.
