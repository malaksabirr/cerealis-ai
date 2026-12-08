"""Tests données : unités, rendement, jointures/rattachements, clés, contrôle qualité."""

from __future__ import annotations

import math
from pathlib import Path

import pandas as pd
import pytest

from cerealis.config import T_HA_TO_QX_HA, campaign_label
from cerealis.data.harmonize import MappingError, harmonize, map_rows
from cerealis.features.weather import cutoff_date
from tests.conftest import fews_rows, requires_artifacts

AP, QP = "Area Planted", "Quantity Produced"


def test_units_and_labels():
    assert T_HA_TO_QX_HA == 10.0  # 1 t = 10 quintaux de 100 kg
    assert campaign_label(2023) == "2022-23"
    assert campaign_label(2000) == "1999-00"


def test_cutoff_dates_handle_leap_years():
    assert cutoff_date(2024, "02-28").isoformat() == "2024-02-29"
    assert cutoff_date(2023, "02-28").isoformat() == "2023-02-28"
    assert cutoff_date(2023, "11-30").isoformat() == "2022-11-30"  # coupure d'automne = année N-1


def _three_crops(a1, a2, year, area, prod):
    out = []
    for crop, share in (("soft_wheat", 0.5), ("durum_wheat", 0.2), ("barley", 0.3)):
        out += [(a1, a2, year, crop, AP, area * share), (a1, a2, year, crop, QP, prod[crop])]
    return out


def test_aggregate_is_sum_over_sum_not_mean_of_yields():
    recs = []
    for y in range(2010, 2016):
        recs += _three_crops("Chaouia", "Settat", y, 100_000, {"soft_wheat": 100_000, "durum_wheat": 20_000,
                                                                "barley": 15_000})
    res = harmonize(fews_rows(recs))
    cer = res["yields"].query("crop == 'cereals' and campaign == 2012").iloc[0]
    assert cer["area_ha"] == pytest.approx(100_000)
    assert cer["production_t"] == pytest.approx(135_000)
    assert cer["yield_t_ha"] == pytest.approx(1.35)  # Σprod/Σsup
    mean_of_yields = (100_000 / 50_000 + 20_000 / 20_000 + 15_000 / 30_000) / 3
    assert not math.isclose(cer["yield_t_ha"], mean_of_yields)


def test_split_province_is_merged_into_its_harmonized_unit():
    recs = _three_crops("X", "Settat", 2011, 450_000, {"soft_wheat": 1, "durum_wheat": 1, "barley": 1})
    recs += _three_crops("X", "Settat", 2012, 300_000, {"soft_wheat": 1, "durum_wheat": 1, "barley": 1})
    recs += _three_crops("X", "Berrechid", 2012, 140_000, {"soft_wheat": 1, "durum_wheat": 1, "barley": 1})
    mapped, _ = map_rows(fews_rows(recs))
    assert set(mapped["unit_id"]) == {"settat_berrechid"}
    res = harmonize(fews_rows(recs))
    cer = res["yields"].query("crop == 'cereals'").set_index("campaign")
    assert cer.loc[2012, "area_ha"] == pytest.approx(440_000)
    assert cer.loc[2012, "n_source_units"] == 2


def test_unmapped_unit_raises():
    with pytest.raises(MappingError):
        map_rows(fews_rows([("Nowhere", "Atlantis", 2015, "barley", AP, 10.0)]))


def test_qc_flags_area_spike_and_never_imputes_target():
    recs = []
    for y in range(2005, 2013):
        area = 1_000_000 if y == 2010 else 300_000  # erreur de saisie typique (×3)
        recs += _three_crops("D", "El Jadida", y, area, {"soft_wheat": 200_000, "durum_wheat": 50_000,
                                                          "barley": 100_000})
    y = harmonize(fews_rows(recs))["yields"].query("crop == 'cereals'").set_index("campaign")
    assert "area_spike" in y.loc[2010, "qc_flags"]
    assert not y.loc[2010, "is_valid"] and pd.isna(y.loc[2010, "yield_t_ha"])
    assert y.loc[2009, "is_valid"] and y.loc[2009, "yield_t_ha"] == pytest.approx(350_000 / 300_000)


def test_qc_keeps_real_drought_collapse():
    recs = []
    for y in range(2005, 2013):
        prod = 9_000 if y == 2007 else 500_000  # effondrement de sécheresse : conservé (pas une erreur de saisie)
        recs += _three_crops("C", "Settat", y, 400_000, {"soft_wheat": prod * 0.6, "durum_wheat": prod * 0.2,
                                                          "barley": prod * 0.2})
    y = harmonize(fews_rows(recs))["yields"].query("crop == 'cereals'").set_index("campaign")
    assert y.loc[2007, "is_valid"]
    assert y.loc[2007, "yield_t_ha"] == pytest.approx(9_000 / 400_000)


@requires_artifacts
def test_processed_keys_unique_and_units_consistent():
    y = pd.read_parquet("data/processed/yields.parquet")
    assert not y.duplicated(["unit_id", "campaign", "crop"]).any()
    v = y[y["is_valid"]]
    assert (v["yield_t_ha"] > 0).all() and (v["yield_t_ha"] <= 6.0).all()
    assert ((v["production_t"] / v["area_ha"] - v["yield_t_ha"]).abs() < 1e-9).all()
    p = pd.read_parquet("data/processed/panel.parquet")
    assert not p.duplicated(["unit_id", "campaign", "crop"]).any()


@requires_artifacts
def test_quality_report_target_definition_and_national_consistency():
    import json

    q = json.loads(Path("data/processed/quality_report.json").read_text())
    assert q["target_definition"]["official_yield_equals_production_over_area_share"] > 0.99
    assert q["target_definition"]["area_harvested_positive_share"] == 0.0
    assert abs(q["national_consistency_summary"]["median_production_ratio_2004plus"] - 1) < 0.01
