"""Merge regional Taiwan spot datasets into public/spots.json and verify integrity.

Checks performed on every build:
1. Exactly 22 counties/cities are present.
2. Every county/city has exactly 10 outdoor + 10 indoor spots (440 total).
3. Every spot ID is globally unique, and spot names are unique within each city.
4. All required SpotItem fields are non-empty strings.
5. If public/weather.json exists, verifies all 22 cities match weather.json via 台/臺 normalization.
"""

from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from scripts.spots_parts.central import get_central_spots
from scripts.spots_parts.common import CITY_SPECS
from scripts.spots_parts.east import get_east_spots
from scripts.spots_parts.islands import get_islands_spots
from scripts.spots_parts.north import get_north_spots
from scripts.spots_parts.south import get_south_spots

OUTPUT_PATH = PROJECT_ROOT / "public" / "spots.json"
WEATHER_PATH = PROJECT_ROOT / "public" / "weather.json"
WEATHER_V2_PATH = PROJECT_ROOT / "public" / "weather_v2.json"
TAIWAN_TZ = timezone(timedelta(hours=8))

EXPECTED_CITY_COUNT = 22
EXPECTED_PER_MODE = 10
EXPECTED_TOTAL = EXPECTED_CITY_COUNT * EXPECTED_PER_MODE * 2

REQUIRED_FIELDS = (
    "id",
    "cityId",
    "cityName",
    "mode",
    "name",
    "district",
    "category",
    "duration",
    "bestTime",
    "summary",
    "highlight",
    "transit",
    "weatherTip",
    "nearbyFood",
    "imageUrl",
    "imageAlt",
)


def configure_console_encoding() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8")
            except Exception:
                pass


def normalize_city_name(name: str) -> str:
    return name.strip().replace("台", "臺")


def is_external_url(url: str) -> bool:
    lowered = url.strip().lower()
    return lowered.startswith("https://") or lowered.startswith("http://")


def build_curated_spots() -> list[dict[str, Any]]:
    """Return the 440 curated editorial spots across all 22 Taiwan cities."""
    spots: list[dict[str, Any]] = [
        *get_north_spots(),
        *get_central_spots(),
        *get_south_spots(),
        *get_east_spots(),
        *get_islands_spots(),
    ]
    for spot in spots:
        spot.setdefault("fallbackImageUrl", spot["imageUrl"])
        spot.setdefault("isCurated", True)
    return spots


def validate_spots(
    spots: list[dict[str, Any]],
    *,
    exact_curated_only: bool = True,
    min_total: int | None = None,
) -> None:
    expected_city_ids = [spec["id"] for spec in CITY_SPECS]
    seen_ids: set[str] = set()
    names_by_city: dict[str, set[str]] = defaultdict(set)
    counts: dict[str, Counter[str]] = defaultdict(Counter)

    for idx, spot in enumerate(spots):
        for field in REQUIRED_FIELDS:
            val = spot.get(field)
            if not isinstance(val, str) or not val.strip():
                raise ValueError(f"第 {idx + 1} 筆景點缺少必要欄位 {field}：{spot}")

        spot_id = spot["id"]
        if spot_id in seen_ids:
            raise ValueError(f"發現重複景點 ID：{spot_id}")
        seen_ids.add(spot_id)

        mode = spot["mode"]
        if mode not in ("outdoor", "indoor"):
            raise ValueError(f"景點 {spot_id} 的 mode 不合法：{mode}")

        city_id = spot["cityId"]
        name_key = spot["name"].strip()
        if name_key in names_by_city[city_id]:
            raise ValueError(f"縣市 {city_id} 出現重複景點名稱：{name_key}")
        names_by_city[city_id].add(name_key)

        image_url = spot["imageUrl"].strip()
        if is_external_url(image_url):
            fallback_url = spot.get("fallbackImageUrl")
            if not isinstance(fallback_url, str) or not fallback_url.strip():
                raise ValueError(
                    f"景點 {spot_id} 使用外部圖片網址，必須提供本機 fallbackImageUrl"
                )
            fallback_rel = fallback_url.strip().lstrip("./").lstrip("/")
            if not (PROJECT_ROOT / "public" / fallback_rel).exists():
                raise ValueError(
                    f"景點 {spot_id} 的 fallbackImageUrl 不存在於 public/：{fallback_rel}"
                )
        else:
            image_rel = image_url.lstrip("./").lstrip("/")
            if not (PROJECT_ROOT / "public" / image_rel).exists():
                raise ValueError(f"景點 {spot_id} 圖片不存在於 public/：{image_rel}")

        counts[city_id][mode] += 1

    missing_cities = [cid for cid in expected_city_ids if cid not in counts]
    if missing_cities:
        raise ValueError(f"缺少縣市資料：{', '.join(missing_cities)}")

    extra_cities = [cid for cid in counts if cid not in expected_city_ids]
    if extra_cities:
        raise ValueError(f"存在未定義的縣市 ID：{', '.join(extra_cities)}")

    for spec in CITY_SPECS:
        cid = spec["id"]
        out_count = counts[cid]["outdoor"]
        in_count = counts[cid]["indoor"]
        if exact_curated_only:
            if out_count != EXPECTED_PER_MODE or in_count != EXPECTED_PER_MODE:
                raise ValueError(
                    f"{spec['name']} ({cid}) 數量不符：戶外 {out_count}、室內 {in_count}（預期各 {EXPECTED_PER_MODE}）"
                )
        else:
            if out_count < EXPECTED_PER_MODE or in_count < EXPECTED_PER_MODE:
                raise ValueError(
                    f"{spec['name']} ({cid}) 數量不足：戶外 {out_count}、室內 {in_count}（每模式至少需 {EXPECTED_PER_MODE}）"
                )

    if exact_curated_only and len(spots) != EXPECTED_TOTAL:
        raise ValueError(f"總景點數為 {len(spots)}，預期應為 {EXPECTED_TOTAL}")
    if min_total is not None and len(spots) < min_total:
        raise ValueError(f"總景點數為 {len(spots)}，低於最低門檻 {min_total}")

    weather_check_path = WEATHER_V2_PATH if WEATHER_V2_PATH.exists() else WEATHER_PATH
    if weather_check_path.exists():
        weather_data = json.loads(weather_check_path.read_text(encoding="utf-8"))
        weather_cities = {
            normalize_city_name(name) for name in (weather_data.get("cities") or {}).keys()
        }
        spot_cities = {normalize_city_name(spec["name"]) for spec in CITY_SPECS}
        unmatched = spot_cities - weather_cities
        if unmatched:
            raise ValueError(
                f"以下縣市無法對應 {weather_check_path.name}：{', '.join(sorted(unmatched))}"
            )


def main() -> int:
    configure_console_encoding()

    spots = build_curated_spots()
    validate_spots(spots, exact_curated_only=True)

    dataset = {
        "updatedAt": datetime.now(TAIWAN_TZ).isoformat(timespec="seconds"),
        "totalCities": EXPECTED_CITY_COUNT,
        "totalSpots": len(spots),
        "spotsPerMode": EXPECTED_PER_MODE,
        "realPhotoCount": 0,
        "spots": spots,
    }

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT_PATH.open("w", encoding="utf-8", newline="\n") as fp:
        json.dump(dataset, fp, ensure_ascii=False, indent=2)
        fp.write("\n")

    print(f"成功產出 {OUTPUT_PATH}")
    print(
        f"驗證通過：{dataset['totalCities']} 個縣市 × "
        f"(10 晴天戶外 + 10 雨天室內) = 共 {dataset['totalSpots']} 個精選景點"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
