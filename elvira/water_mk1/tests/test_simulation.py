import pandas as pd

from water.Config.config import Config
from water.Simulation.bucket import SoilParams, ks, step_depletion, wp_from_depletion
from water.Simulation.env import VineyardEnv

P = SoilParams()


def test_dry_day_increases_depletion():
    assert (
        step_depletion(10.0, et_mm=6.0, rain_mm=0.0, liters=0.0, prm=P) == 13.0
    )  # 10 + 0.5*6


def test_1100_liters_is_one_mm():
    assert step_depletion(10.0, et_mm=0.0, rain_mm=0.0, liters=1100.0, prm=P) == 9.0


def test_small_rain_is_lost():
    assert step_depletion(10.0, et_mm=0.0, rain_mm=1.5, liters=0.0, prm=P) == 10.0


def test_bounds():
    assert step_depletion(5.0, 0.0, 50.0, 0.0, P) == 0.0  # never below 0
    assert step_depletion(119.0, 100.0, 0.0, 0.0, P) <= P.taw_mm  # never above TAW


def test_ks():
    assert ks(0.0, P) == 1.0 and ks(P.taw_mm, P) == 0.0


def test_wp_decreasing():
    wps = [wp_from_depletion(d, P) for d in range(0, 121, 10)]
    assert wps[0] == P.wp_fc and abs(wps[-1] - P.wp_dry) < 1e-9
    assert all(a > b for a, b in zip(wps, wps[1:]))


def _env() -> VineyardEnv:
    cfg = Config()
    days = pd.date_range("2026-06-01", periods=10, freq="D")
    weather = pd.DataFrame({cfg.date_col: days, "et_mm": 5.0, "rainfall_mm": 0.0})
    return VineyardEnv(weather, cfg, seed=42)


def test_env_irrigation_helps():
    env = _env()
    env.reset("2026-06-01")
    for _ in range(5):
        dry, _ = env.step(0.0)
    env.reset("2026-06-01")
    for _ in range(5):
        wet, _ = env.step(2200.0)
    assert wet["depletion_mm"] < dry["depletion_mm"]


def test_env_reproducible_and_done():
    env = _env()
    a = env.reset("2026-06-01")
    b = env.reset("2026-06-01")
    assert a.equals(b)
    done = False
    n = 0
    while not done:
        _, done = env.step(0.0)
        n += 1
    assert n == 9 and len(env.history_frame()) == 9


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
