"""
 * author Antonio Sirignano
 * created on 12-10-2026-14h-24m
 * github: https://github.com/antsiri
 * copyright 2026
"""

from __future__ import annotations

import pandas as pd

from tqdm import tqdm

from water.Config.config import Config

BAR_TREND_ORDER: dict[str, int] = {
    "in rapida discesa": -2,
    "in lenta discesa": -1,
    "stabile": 0,
    "in lenta salita": 1,
    "in rapida salita": 2,
}

DAILY_REQUIRED = (
    'irrigated', 'giorno', 'et_mm',
    'rainfall_mm', 'bar_trend_cat', 'water_potential_last',
    'direct_reading_last', 'watermark_available', 'litri_irrigati',
)

SOLEM_REQUIRED = (
    'day', 'liters_irrigation', 'n_sessions',
    'min_duration',
)

class DataLoader:
    def __init__(self, cfg: Config):
        self.cfg = cfg


#   DAILY ------------------------------------------------------------------------------------------

    def load_daily(self) -> pd.DataFrame:
        cfg = self.cfg
        with tqdm(total=4, desc='Loading Daily', unit='step') as bar:
            df = pd.read_csv(cfg.daily_path)
            bar.update()

            self._check_columns(df, DAILY_REQUIRED, cfg.daily_path.name)
            bar.update()

            df[cfg.date_col] = pd.to_datetime(df[cfg.date_col])
            df[cfg.zone_col] = df[cfg.zone_col].astype(int)
            df = self._encode_bar_trend(df)
            bar.update()

            df = df.sort_values([cfg.zone_col, cfg.date_col]).reset_index(drop=True)
            dup = df.duplicated([cfg.zone_col, cfg.date_col]).sum()
            if dup:
                raise ValueError(f'Duplicated rows {dup} for (zona, giorno) in daily')
            bar.update()

        n_target = int(df[cfg.target].notna().sum())
        tqdm.write(
            f'daily: {len(df)} rows, {df[cfg.date_col].min().date()} -> '
            f'{df[cfg.date_col].max().date()}, {n_target} as target'
        )

        return df

    @staticmethod
    def _encode_bar_trend(df: pd.DataFrame) -> pd.DataFrame:
        unknown = set(df['bar_trend_cat'].dropna().unique()) - set(BAR_TREND_ORDER)
        if unknown:
            raise ValueError(f'bar_trend_cat categories not allowed: {sorted(unknown)}')
        df['bar_trend_ord'] = df['bar_trend_cat'].map(BAR_TREND_ORDER)
        return df.drop(columns='bar_trend_cat')

#   PARTIAL DAYS -----------------------------------------------------------------------------------

    def hours_per_day(self) -> pd.DataFrame:
        cfg = self.cfg
        hourly = pd.read_csv(cfg.hourly_path, usecols=['ts', cfg.zone_col], parse_dates=['ts'])
        hourly[cfg.date_col] = hourly['ts'].dt.normalize()
        return (
            hourly.groupby([cfg.zone_col, cfg.date_col])
            .size()
            .rename('n_hours')
            .reset_index()
        )

    def drop_partail_days(self, daily: pd.DataFrame) -> pd.DataFrame:
        cfg = self.cfg
        min_hours = 24 - cfg.max_missing_hours_per_day
        counts = self.hours_per_day()

        merged = daily.merge(counts, on=[cfg.zone_col, cfg.date_col], how='left')
        merged['n_hours'] = merged['n_hours'].fillna(0).astype(int)
        partial = merged['n_hours'] < min_hours

        n_drop = int(partial.sum())
        n_drop_target = int((partial & merged[cfg.target].notna()).sum())
        tqdm.write(
            f'partial days (< {min_hours} hours): {n_drop} dropped, '
            f'where {n_drop_target} with target'
        )

        if n_drop:
            dropped = merged.loc[partial, [cfg.zone_col, cfg.date_col, 'n_hours']]
            for row in dropped.itertuples(index=False):
                tqdm.write(f'\t zone {row[0]} {row[1].date()}: {row[2]} hours')

        return merged.loc[~partial].drop(columns='n_hours').reset_index(drop=True)

#   SOLEM  -----------------------------------------------------------------------------------------

    def load_solem(self) -> pd.DataFrame:
        cfg = self.cfg
        df = pd.read_csv(cfg.solem_path)
        self._check_columns(df, SOLEM_REQUIRED, cfg.solem_path.name)
        df[cfg.date_col] = pd.to_datetime(df[cfg.date_col])
        return df.sort_values(cfg.date_col).reset_index(drop=True)

#   HELPERS ----------------------------------------------------------------------------------------

    @staticmethod
    def _check_columns(df: pd.DataFrame, required: tuple[str, ...], name: str) -> None:
        missing = [c for c in required if c not in df.columns]
        if missing:
            raise ValueError(f'{name}: missung columns {missing}')