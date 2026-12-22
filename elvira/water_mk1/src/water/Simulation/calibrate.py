from __future__ import annotations

from dataclasses import dataclass, replace

import numpy as np
import pandas as pd
from scipy.optimize import differential_evolution

from water.Config.config import Config
from water.Simulation.bucket import SoilParams, step_depletion, wp_from_depletion

# parameter -> (min, max): physically reasonable ranges
BOUNDS: dict[str, tuple[float, float]] = {
    "taw_mm": (40.00, 250.0),
    "kc": (0.2, 1.0),
    "liters_per_mm": (300.0, 3000.0),
    "wp_fc": (-1.5, 0.0),
    "wp_dry": (-10.0, -2.0),
    "shape": (0.5, 4.0),
}


@dataclass(frozen=True)
class CalibrationResult:
    params: SoilParams
    mae: float
    mae_mean: float  # MAE of the constant prediction (mean of wp)
    at_bounds: list[str]  # parameters stuck on a limit: not reliable


def zone_series(daily: pd.DataFrame, zone: int, cfg: Config) -> pd.DataFrame:
    """One row per day: real weather, real liters, observed wp (NaN if missing)"""
    cols = ["et_mm", "rainfall_mm", "litri_irrigati", cfg.target]
    z = daily[daily[cfg.zone_col] == zone].set_index(cfg.date_col)[cols]
    z = z.sort_index().asfreq("D")
    z["et_mm"] = z["et_mm"].interpolate(limit_direction="both")
    z["rainfall_mm"] = z["rainfall_mm"].fillna(0.0)
    z["litri_irrigati"] = z["litri_irrigati"].fillna(0.0)
    return z


def simulate_wp(z: pd.DataFrame, prm: SoilParams, d0: float = 0.0) -> pd.Series:
    """Simulated wp (no noise). wp of day t is read BEFORE weather and liters of t."""
    d, out = d0, []
    for et, rain, liters in zip(z["et_mm"], z["rainfall_mm"], z["litri_irrigati"]):
        out.append(wp_from_depletion(d, prm))
        d = step_depletion(d, et, rain, liters, prm)
    return pd.Series(out, index=z.index)


def mae(z: pd.DataFrame, prm: SoilParams, cfg: Config) -> float:
    return float((simulate_wp(z, prm) - z[cfg.target]).abs().mean())


def calibrate(z: pd.DataFrame, cfg: Config, seed: int = 0) -> CalibrationResult:
    """Find the parameters in BOUNDS that minimize the MAE on the observed wp."""
    obs = z[cfg.target]
    if obs.notna().sum() < 20:
        raise ValueError("at least 20 observed wp are needed")

    names = list(BOUNDS)

    def build(x: np.ndarray) -> SoilParams:
        return replace(SoilParams(), **dict(zip(names, map(float, x))))

    def loss(x: np.ndarray) -> float:
        prm = build(x)
        return mae(z, prm, cfg)

    res = differential_evolution(
        loss, list(BOUNDS.values()), seed=seed, maxiter=80, popsize=12, tol=1e-4
    )

    best = build(res.x)
    resid = (obs - simulate_wp(z, best)).dropna()
    best = replace(best, noise_sd=float(resid.std()))

    at_bounds = [
        n
        for n, v, (lo, hi) in zip(names, res.x, BOUNDS.values())
        if min(v - lo, hi - v) < 0.01 * (hi - lo)
    ]

    return CalibrationResult(
        params=best,
        mae=mae(z, best, cfg),
        mae_mean=float((obs - obs.mean()).abs().mean()),
        at_bounds=at_bounds,
    )
