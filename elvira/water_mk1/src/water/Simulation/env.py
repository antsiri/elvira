# Created by Antonio Sirignano
# 19-12-2026 08:36:33

from __future__ import annotations

import numpy as np
import pandas as pd

from water.Config.config import Config
from water.Simulation.bucket import SoilParams, step_depletion, wp_from_depletion


class VineyardEnv:
    """Simulated vineyard: real weather, soil=FAO-56 bucket, probe= f(D) + noise"""

    def __init__(
        self,
        weather: pd.DataFrame,
        cfg: Config,
        params: SoilParams | None = None,
        seed: int = 0,
    ):
        self.cfg = cfg
        self.params = params or SoilParams()
        self.seed = seed

        w = weather[[cfg.date_col, "et_mm", "rainfall_mm"]].copy()
        w[cfg.date_col] = pd.to_datetime(w[cfg.date_col]).dt.normalize()
        w = w.groupby(cfg.date_col).mean().sort_index().asfreq("D")
        w["et_mm"] = w["et_mm"].interpolate(limit_direction="both")
        w["rainfall_mm"] = w["rainfall_mm"].fillna(0.0)
        self.weather = w

        self.day: pd.Timestamp | None = None
        self.d = 0.0
        self.rng = np.random.default_rng(seed)
        self.history: list[dict] = []

    def reset(self, start: str | pd.Timestamp, d0: float = 0.0) -> pd.Series:
        day = pd.Timestamp(start).normalize()
        if day not in self.weather.index:
            raise ValueError(f"{day.date()} not in weather data")
        if not 0 <= d0 <= self.params.taw_mm:
            raise ValueError("d0 must be in [0, TAW]")
        self.day, self.d = day, d0
        self.rng = np.random.default_rng(self.seed)
        self.history = []
        return self._observe()

    def step(self, liters: float) -> tuple[pd.Series, bool]:
        if self.day is None:
            raise RuntimeError("call reset() first")
        if liters < 0:
            raise ValueError("liters must be >= 0")
        if self.day >= self.weather.index[-1]:
            raise RuntimeError("weather data finisched: call reset()")

        today = self.weather.loc[self.day]
        self.d = step_depletion(
            self.d, today["et_mm"], today["rainfall_mm"], liters, self.params
        )
        self.history.append(
            {self.cfg.date_col: self.day, "litri_t": liters, "depletion_mm": self.d}
        )

        self.day = self.day + pd.Timedelta(days=1)
        done = self.day == self.weather.index[-1]
        return self._observe(), done

    def _observe(self) -> pd.Series:
        cfg, w = self.cfg, self.weather.loc[self.day]
        wp = wp_from_depletion(self.d, self.params) + self.rng.normal(
            0.0, self.params.noise_sd
        )
        return pd.Series(
            {
                cfg.date_col: self.day,
                cfg.zone_col: 1,
                "et_mm": w["et_mm"],
                "rainfall_mm": w["rainfall_mm"],
                cfg.target: min(wp, 0.0),
                "depletion_mm": self.d,  # True state: the advisor must NOT use it
            }
        )

    def history_frame(self) -> pd.DataFrame:
        return pd.DataFrame(self.history)
