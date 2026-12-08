# CEREALIS AI — Dictionnaire de données

Clé analytique : **`unit_id` × `campaign` × `crop`**. `campaign` = année de récolte
(2023 = campagne 2022-23, semée à l'automne 2022). Rendements stockés en **t/ha**, affichés en
**qx/ha** (× 10). Toutes les données de l'application sont réelles (`data_status = "real"`) ; les
seules données synthétiques du dépôt sont dans `tests/` et `frontend/src/test/`.

## 1. Sources

| Source | Contenu utilisé | Période | Unités | Licence / politique | Accès |
|---|---|---|---|---|---|
| HCP — *Official agricultural statistics, Morocco* via FEWS NET Data Warehouse | Superficie (« Area Planted »), production, rendement officiel ; blé tendre (Wheat Grain), blé dur, orge ; niveaux province et région | récoltes 1997 → 2023 (dernière campagne disponible à l'extraction du 7 déc. 2026) | ha, t, t/ha | Public (attribution FEWS NET) | `fdw.fews.net/api/cropproductionfacts/?country=MA&format=csv` |
| FAOSTAT QCL (bulk Afrique) | Wheat, Barley — superficie récoltée, production, rendement, Maroc | 1961 → 2024 | ha, t, kg/ha | CC BY 4.0 | validation nationale uniquement |
| NASA POWER Daily, communauté AG | PRECTOTCORR, T2M, T2M_MAX, T2M_MIN, ALLSKY_SFC_SW_DWN, RH2M, GWETROOT | 1981-01-01 → 2026-12-01 | mm/j, °C, MJ/m²/j, %, fraction 0–1 | données ouvertes NASA | 69 points ADM2 |
| geoBoundaries gbOpen MAR ADM2 | 75 provinces/préfectures (découpage 2015), géométrie simplifiée | 2017 | WGS84 | ODbL 1.0 (OSM/Wambacher) | API geoBoundaries |

Chaque réponse brute est conservée (`data/raw/**`, gzip) avec un fichier `.meta.json` (URL,
paramètres, statut HTTP, sha256, taille, horodatage, tentatives).

## 2. `data/processed/yields.parquet` (cibles harmonisées)

| Colonne | Type | Unité | Description |
|---|---|---|---|
| `unit_id`, `unit_name`, `region` | str | — | UPH (voir `config/units.yaml`) |
| `campaign`, `campaign_label` | int, str | — | année de récolte, libellé « 2022-23 » |
| `crop` | str | — | `soft_wheat`, `durum_wheat`, `barley`, `cereals` (agrégat) |
| `area_ha` | float | ha | Σ superficies publiées des unités sources |
| `production_t` | float | t | Σ productions publiées |
| `yield_raw_t_ha` | float | t/ha | production / superficie (avant contrôle) |
| `yield_t_ha` | float | t/ha | **cible** ; NaN si rejetée (jamais imputée) |
| `is_valid` | bool | — | cible utilisable |
| `qc_flags` | str | — | drapeaux séparés par « \| » (voir §5) |
| `area_ratio_to_median` | float | — | superficie / médiane des autres campagnes du segment |
| `yield_log_residual` | float | — | résidu log après effets UPH et campagne |
| `segment` | int | — | segment homogène (ruptures `series_breaks`) |
| `n_source_units`, `source_units`, `source_fnids`, `publications` | — | — | provenance FEWS NET |
| `data_status`, `source` | str | — | « real », libellé de source |

## 3. `data/processed/features.parquet` (indicateurs météo par coupure)

Une ligne par `unit_id` × `campaign` × `cutoff` (`11-30`, `12-31`, `01-31`, `02-28`, `03-31`,
`04-30`, `05-31`). `available = False` si la météo n'existe pas encore à cette date : toutes les
valeurs sont alors NaN (aucun remplissage).

| Variable | Unité | Définition (jours ≤ coupure, campagne = 1er sept. → 31 mai) |
|---|---|---|
| `rain_cum` | mm | pluie cumulée depuis le 1er sept. |
| `rain_cum_clim` | mm | moyenne 1981-82 → 2009-10 du même cumul |
| `rain_cum_ratio` | — | `rain_cum / rain_cum_clim` |
| `dry_days_cum` | jours | jours < 1 mm (seuil ETCCDI) |
| `gwet_last30`, `tmean_last30` | fraction, °C | moyennes des 30 derniers jours |
| `rain_{phase}` | mm | pluie de la phase (si terminée) |
| `tmean_{phase}`, `gwet_{phase}` | °C, fraction | moyennes de la phase |
| `heat_days_{heading,grain_filling}` | jours | Tmax > 30 °C (Porter & Gawith 1999) |
| `tmax_{heading,grain_filling}`, `rad_{…}` | °C, MJ/m²/j | moyennes |
| `frost_days_{stem_elongation,heading}` | jours | Tmin < 0 °C |
| `dry_days_{sowing,tillering}` | jours | jours < 1 mm |

Phases (approximatives, configurables dans `params.yaml`, pas des dates de stade observées) :
`soil_prep` sept.–oct., `sowing` nov.–déc., `tillering` janv.–févr., `stem_elongation` mars,
`heading` avril, `grain_filling` mai.

## 4. `data/processed/panel.parquet` (table de modélisation)

UPH modélisées × campagnes 1997 → 2027 × 4 cultures (4 092 lignes) : cible, statut
(`observed`, `invalid_or_missing`, `not_yet_published`), historiques retardés et variables de la
coupure finale.

| Historique | Définition (cibles **valides** des campagnes < N du même segment) |
|---|---|
| `yield_lag1`, `yield_lag1_age` | dernière valeur disponible, ancienneté (campagnes) |
| `yield_mean3` | moyenne des 3 dernières valeurs disponibles |
| `yield_hist_mean`, `yield_hist_std`, `yield_hist_n` | moyenne, écart-type, nombre |
| `campaign_index` | campagne − 2000 (tendance) |

## 5. Drapeaux qualité

| Drapeau | Règle | Effet |
|---|---|---|
| `missing_area`, `missing_production` | valeur absente | bloquant |
| `area_zero` | superficie ≤ 0 | bloquant |
| `small_area` | 0 < superficie < 1 000 ha | bloquant |
| `area_spike` | superficie > 2 × médiane des autres campagnes (> 4 × par culture) | bloquant (erreur de saisie) |
| `yield_above_max` | rendement > 6 t/ha | bloquant |
| `zero_production` | production = 0 avec superficie ≥ 1 000 ha (manquant codé 0 ou échec total : indécidable) | bloquant |
| `corrupted_component` | une culture de l'agrégat est `area_spike`/`yield_above_max` | bloquant |
| `missing_crop` | culture absente pesant > 10 % de la superficie habituelle | bloquant |
| `area_drop` | superficie < 0,4 × médiane | informatif (sécheresses réelles) |
| `yield_extreme` | \|résidu log\| > ln 4 | informatif |

## 6. Autres fichiers

| Fichier | Contenu |
|---|---|
| `units.parquet` | UPH, membres ADM2, noms FEWS, preuve de lignée, superficie médiane, statut modélisé |
| `weather_daily_units.parquet` | météo quotidienne pondérée par UPH (poids = superficie céréalière moyenne 2016–2018 de chaque province membre ; 58 points sur 69, les 11 autres reçoivent la médiane des autres membres de leur UPH). Ces poids fixes s'appliquent à toutes les campagnes, y compris antérieures à 2016 (voir `EXPERIMENTS.md` §6.2) |
| `weather_monthly.parquet` | agrégats mensuels + complétude |
| `weather_points.parquet` | point par ADM2 (centroïde LAEA), poids et origine du poids |
| `geo/units.geojson`, `geo/adm2.geojson` | géométries UPH (union ADM2) et 75 ADM2 avec `has_data` |
| `quality_report.json` | définition de la cible, unités, lignes exclues, doublons, drapeaux, couverture, continuité des lignées, cohérence FAOSTAT, manquants météo |
| `dataset_meta.json` | campagnes, dernière date météo, variables par coupure |

## 7. Contrôles chiffrés (rapport qualité)

- 16 516 lignes FEWS céréales ; 3 771 enregistrements harmonisés ; 0 doublon ; lignes régionales
  résiduelles exclues avec motif (Chaouia-Ouardigha 1997, Doukkala-Abda 1997, Gharb 1997,
  Marrakech-Tensift 1997–1999).
- 850 cibles céréales valides pour les 33 UPH modélisées (28 à 33 par campagne).
- Σ UPH / FAOSTAT : ratio médian 1,000 (production et superficie, 2004+).
- Drapeaux (agrégat céréales) : area_spike 23, corrupted_component 27, missing_crop 6,
  zero_production 3, small_area 3 ; informatifs : area_drop 46, yield_extreme 47.
