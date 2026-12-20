from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class SoilParams:
    taw_mm: float = 120  # total available in the root zone
    p: float = 0.5  # fraction of TAW usable without stress
    kc: float = 0.5  # grapevine crop coefficient
    liters_per_mm: float = 1100.0  # A / eta: liters to raise the bucket by 1 mm
    rain_min_mm: float = 2.0  # rain below this threshold is lost
    wp_fc: float = -0.1  # wp at field capacity (D=0)
    wp_dry: float = -6.0  # wp with empty bucket (D=TAW)
    shape: float = 2.0  # curvature of f(D)
    noise_sd: float = 0.1  # probe noise

    def __post_init__(self) -> None:
        if self.taw_mm <= 0 or self.liters_per_mm <= 0:
            raise ValueError("taw_mm and liters_per_mm must be > 0")
        if not 0 < self.p < 1:
            raise ValueError("p must be in (0, 1)")
        if self.wp_dry >= self.wp_fc:
            raise ValueError("wp_dry must be < wp_fc")


def ks(d: float, prm: SoilParams) -> float:
    """Water stress: 1 while D <= p*TAW, then linearly down to 0."""
    raw = prm.p * prm.taw_mm
    if d <= raw:
        return 1.0
    return max(0.0, (prm.taw_mm - d) / (prm.taw_mm - raw))


def effective_rain(rain_mm: float, prm: SoilParams) -> float:
    return rain_mm if rain_mm >= prm.rain_min_mm else 0.0


def step_depletion(
    d: float, et_mm: float, rain_mm: float, liters: float, prm: SoilParams
) -> float:
    """One day: D_t = clip(D_{t-1} + Ks*Kc*ET - P_eff - I/(A/eta), 0, TAW)."""
    irr_mm = liters / prm.liters_per_mm
    d_new = d + ks(d, prm) * prm.kc * et_mm - effective_rain(rain_mm, prm) - irr_mm
    return min(prm.taw_mm, max(0.0, d_new))


def wp_from_depletion(d: float, prm: SoilParams) -> float:
    """f(D): wp_fc when full, wp_dry when empty, decreasing."""
    x = d / prm.taw_mm
    return prm.wp_fc + (prm.wp_dry - prm.wp_fc) * x**prm.shape
