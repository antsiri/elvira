import numpy as np
import pandas as pd

from water.Config.config import Config
from water.Simulation.bucket import SoilParams
from water.Simulation.calibrate import BOUNDS, calibrate, mae, simulate_wp, zone_series

CFG = Config()
TRUE = SoilParams(taw_mm=100.0, kc=0.6, wp_fc=-0.3, wp_dry=-5.0)


def _season(prm: SoilParams) -> pd.DataFrame:
    """90 invented days whose wp is produced by the bucket itself."""
    rng = np.random.default_rng(0)
    days = pd.date_range("2026-05-01", periods=90, freq="D")
    z = pd.DataFrame({"et_mm": rng.uniform(2, 6, 90), "rainfall_mm": 0.0}, index=days)
    z["litri_irrigati"] = 0.0
    z.iloc[40::5, 2] = 15000.0
    z[CFG.target] = simulate_wp(z, prm)
    return z


def test_first_day_is_d0():
    wp = simulate_wp(_season(TRUE), TRUE, d0=0.0)
    assert wp.iloc[0] == TRUE.wp_fc


def test_mae_zero_with_true_params():
    assert mae(_season(TRUE), TRUE, CFG) == 0.0


def test_calibration_finds_the_curve():
    z = _season(TRUE)
    res = calibrate(z, CFG)
    assert res.mae < 0.05 and res.mae < res.mae_mean
    for name, (lo, hi) in BOUNDS.items():
        assert lo <= getattr(res.params, name) <= hi


def test_zone_series_fills_missing_days():
    days = pd.to_datetime(["2026-06-01", "2026-06-03"])
    daily = pd.DataFrame(
        {CFG.date_col: days, CFG.zone_col: 1, "et_mm": [4.0, 6.0], "rainfall_mm": 1.0}
    )
    daily["litri_irrigati"] = 100.0
    daily[CFG.target] = -1.0
    z = zone_series(daily, 1, CFG)
    assert len(z) == 3 and z["et_mm"].iloc[1] == 5.0
    assert z["litri_irrigati"].iloc[1] == 0.0 and np.isnan(z[CFG.target].iloc[1])


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
