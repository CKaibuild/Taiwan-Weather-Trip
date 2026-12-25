"""Merge regional Taiwan food datasets into public/foods.json and verify integrity.

Checks performed on every build:
1. Exactly 22 counties/cities are present.
2. Every county/city has between 8 and 12 representative food spots.
3. Every food ID is globally unique, and food names are unique within each city.
4. All required fields exist with valid types, mealTime tags, and weatherType values.
5. Exact 22-city alignment against public/spots.json and public/weather_v2.json (no 台/臺 drift).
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

from scripts.foods_parts.central import get_central_foods
from scripts.foods_parts.common import CITY_SPECS, VALID_MEAL_TIMES, VALID_WEATHER_TYPES
from scripts.foods_parts.east import get_east_foods
from scripts.foods_parts.islands import get_islands_foods
from scripts.foods_parts.north import get_north_foods
from scripts.foods_parts.south import get_south_foods

OUTPUT_PATH = PROJECT_ROOT / "public" / "foods.json"
SPOTS_PATH = PROJECT_ROOT / "public" / "spots.json"
WEATHER_V2_PATH = PROJECT_ROOT / "public" / "weather_v2.json"
TAIWAN_TZ = timezone(timedelta(hours=8))

EXPECTED_CITY_COUNT = 22
MIN_PER_CITY = 8
MAX_PER_CITY = 12

REQUIRED_STRING_FIELDS = (
    "id",
    "name",
    "city",
    "district",
    "weatherType",
    "category",
    "description",
    "mapQuery",
)


def configure_console_encoding() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8")
            except Exception:
                pass


def collect_all_foods() -> list[dict[str, Any]]:
    return [
        *get_north_foods(),
        *get_central_foods(),
        *get_south_foods(),
        *get_east_foods(),
        *get_islands_foods(),
    ]


def validate_foods(foods: list[dict[str, Any]]) -> None:
    expected_cities = {spec["name"] for spec in CITY_SPECS}
    seen_ids: set[str] = set()
    names_by_city: dict[str, set[str]] = defaultdict(set)
    counts_by_city: Counter[str] = Counter()
    weather_by_city: dict[str, set[str]] = defaultdict(set)

    valid_meals = set(VALID_MEAL_TIMES)
    valid_weather = set(VALID_WEATHER_TYPES)

    for idx, item in enumerate(foods):
        for field in REQUIRED_STRING_FIELDS:
            val = item.get(field)
            if not isinstance(val, str) or not val.strip():
                raise ValueError(f"第 {idx + 1} 筆美食缺少必要欄位 {field}：{item}")

        food_id = item["id"].strip()
        if food_id in seen_ids:
            raise ValueError(f"發現重複美食 ID：{food_id}")
        seen_ids.add(food_id)

        city = item["city"].strip()
        if city not in expected_cities:
            raise ValueError(f"美食 {food_id} 的縣市名稱不符規範（需對齊 spots.json）：{city}")

        name_key = item["name"].strip()
        if name_key in names_by_city[city]:
            raise ValueError(f"縣市 {city} 出現重複美食名稱：{name_key}")
        names_by_city[city].add(name_key)

        weather_type = item["weatherType"].strip()
        if weather_type not in valid_weather:
            raise ValueError(f"美食 {food_id} 的 weatherType 不合法：{weather_type}")
        weather_by_city[city].add(weather_type)

        meal_times = item.get("mealTime")
        if not isinstance(meal_times, list) or not meal_times:
            raise ValueError(f"美食 {food_id} 的 mealTime 必須為非空陣列")
        for tag in meal_times:
            if not isinstance(tag, str) or tag not in valid_meals:
                raise ValueError(f"美食 {food_id} 包含不合法的 mealTime：{tag}")
        if len(set(meal_times)) != len(meal_times):
            raise ValueError(f"美食 {food_id} 的 mealTime 包含重複項目：{meal_times}")

        counts_by_city[city] += 1

    missing_cities = sorted(expected_cities - set(counts_by_city.keys()))
    if missing_cities:
        raise ValueError(f"缺少以下縣市美食資料：{', '.join(missing_cities)}")

    for city in sorted(expected_cities):
        count = counts_by_city[city]
        if not (MIN_PER_CITY <= count <= MAX_PER_CITY):
            raise ValueError(
                f"{city} 美食數量為 {count}，預期應介於 {MIN_PER_CITY}～{MAX_PER_CITY} 之間"
            )
        if "indoor" not in weather_by_city[city]:
            raise ValueError(f"{city} 缺少室內雨天友善美食（indoor）")

    # Cross-check exact city names against spots.json and weather_v2.json
    if SPOTS_PATH.exists():
        spots_data = json.loads(SPOTS_PATH.read_text(encoding="utf-8"))
        spots_cities = {s["cityName"] for s in spots_data.get("spots", [])}
        if spots_cities != set(counts_by_city.keys()):
            raise ValueError(
                f"foods.json 與 spots.json 縣市名稱不一致："
                f"差集={sorted(spots_cities ^ set(counts_by_city.keys()))}"
            )

    if WEATHER_V2_PATH.exists():
        weather_data = json.loads(WEATHER_V2_PATH.read_text(encoding="utf-8"))
        weather_cities = set((weather_data.get("cities") or {}).keys())
        if weather_cities != set(counts_by_city.keys()):
            raise ValueError(
                f"foods.json 與 weather_v2.json 縣市名稱不一致："
                f"差集={sorted(weather_cities ^ set(counts_by_city.keys()))}"
            )


def build_foods_dataset(updated_at: str | None = None) -> dict[str, Any]:
    foods = collect_all_foods()
    validate_foods(foods)
    return {
        "updatedAt": updated_at or datetime.now(TAIWAN_TZ).isoformat(timespec="seconds"),
        "totalCities": EXPECTED_CITY_COUNT,
        "totalFoods": len(foods),
        "foods": foods,
    }


def main() -> int:
    configure_console_encoding()
    dataset = build_foods_dataset()

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT_PATH.open("w", encoding="utf-8", newline="\n") as fp:
        json.dump(dataset, fp, ensure_ascii=False, indent=2)
        fp.write("\n")

    print(f"成功產出 {OUTPUT_PATH}")
    print(
        f"驗證通過：{dataset['totalCities']} 個縣市，共 {dataset['totalFoods']} 筆台灣在地美食"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
