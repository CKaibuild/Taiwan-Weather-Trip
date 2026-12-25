"""Shared metadata and builders for Taiwan 22-city food datasets."""

from __future__ import annotations

from typing import Any

from scripts.spots_parts.common import CITY_SPEC_BY_ID, CITY_SPECS

VALID_MEAL_TIMES = (
    "breakfast",
    "lunch",
    "afternoon_tea",
    "dinner",
    "night_market",
)
VALID_WEATHER_TYPES = ("indoor", "outdoor")

# Compact tuple schema for regional food entries:
# (id_suffix, name, district, meal_times, weather_type, category, description, map_query_override_or_empty)
FoodTuple = tuple[str, str, str, tuple[str, ...], str, str, str, str]


def build_city_foods(city_id: str, entries: list[FoodTuple]) -> list[dict[str, Any]]:
    """Expand compact regional food tuples into standard FoodItem dicts."""
    spec = CITY_SPEC_BY_ID[city_id]
    prefix = spec["prefix"]
    city_name = spec["name"]
    results: list[dict[str, Any]] = []

    for entry in entries:
        (
            idx_suffix,
            name,
            district,
            meal_times,
            weather_type,
            category,
            description,
            map_query_override,
        ) = entry
        map_query = map_query_override.strip() or f"{city_name} {district} {name}"
        results.append(
            {
                "id": f"{prefix}-food-{idx_suffix}",
                "name": name,
                "city": city_name,
                "district": district,
                "mealTime": list(meal_times),
                "weatherType": weather_type,
                "category": category,
                "description": description,
                "mapQuery": map_query,
            }
        )
    return results


__all__ = [
    "CITY_SPECS",
    "CITY_SPEC_BY_ID",
    "VALID_MEAL_TIMES",
    "VALID_WEATHER_TYPES",
    "FoodTuple",
    "build_city_foods",
]
