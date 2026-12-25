"""Shared metadata and builders for Taiwan 22-city spot datasets."""

from __future__ import annotations

from typing import Any

IMAGE_MAP: dict[str, tuple[str, str]] = {
    "outdoor_nature": (
        "images/taiwan_outdoor_nature_1797867694528.jpg",
        "陽光灑落的台灣山林步道與自然景觀",
    ),
    "outdoor_waterfront": (
        "images/taiwan_outdoor_waterfront_1797867695035.jpg",
        "晴空下的台灣海岸步道與水岸風景",
    ),
    "outdoor_culture": (
        "images/taiwan_outdoor_culture_1797867697587.jpg",
        "晴天光影映照的台灣歷史街屋與文化街區",
    ),
    "indoor_museum": (
        "images/taiwan_indoor_museum_1797867697128.jpg",
        "雨天落地窗光影下的現代展覽館與美術館空間",
    ),
    "indoor_creative": (
        "images/taiwan_indoor_creative_1797867697378.jpg",
        "溫暖燈光與木質書架交織的室內文創與主題館空間",
    ),
    "indoor_teahouse": (
        "images/taiwan_indoor_teahouse_1797867698828.jpg",
        "雨天溫潤木質茶席與靜謐室內休憩空間",
    ),
}

# Tuple schema for concise, readable regional entries:
# (id_suffix, name, district, category, duration, best_time, summary,
#  highlight, transit, weather_tip, nearby_food, image_key)
SpotTuple = tuple[str, str, str, str, str, str, str, str, str, str, str, str]

CITY_SPECS: list[dict[str, Any]] = [
    # 北部地區 (6)
    {"id": "keelung", "prefix": "kl", "name": "基隆市", "region": "north"},
    {"id": "taipei", "prefix": "tp", "name": "台北市", "region": "north"},
    {"id": "new-taipei", "prefix": "nt", "name": "新北市", "region": "north"},
    {"id": "taoyuan", "prefix": "ty", "name": "桃園市", "region": "north"},
    {"id": "hsinchu-city", "prefix": "hcc", "name": "新竹市", "region": "north"},
    {"id": "hsinchu-county", "prefix": "hcx", "name": "新竹縣", "region": "north"},
    # 中部地區 (5)
    {"id": "miaoli", "prefix": "ml", "name": "苗栗縣", "region": "central"},
    {"id": "taichung", "prefix": "tc", "name": "台中市", "region": "central"},
    {"id": "changhua", "prefix": "ch", "name": "彰化縣", "region": "central"},
    {"id": "nantou", "prefix": "nan", "name": "南投縣", "region": "central"},
    {"id": "yunlin", "prefix": "yl", "name": "雲林縣", "region": "central"},
    # 南部地區 (5)
    {"id": "chiayi-city", "prefix": "cyc", "name": "嘉義市", "region": "south"},
    {"id": "chiayi-county", "prefix": "cyx", "name": "嘉義縣", "region": "south"},
    {"id": "tainan", "prefix": "tn", "name": "台南市", "region": "south"},
    {"id": "kaohsiung", "prefix": "kh", "name": "高雄市", "region": "south"},
    {"id": "pingtung", "prefix": "pt", "name": "屏東縣", "region": "south"},
    # 東部地區 (3)
    {"id": "yilan", "prefix": "il", "name": "宜蘭縣", "region": "east"},
    {"id": "hualien", "prefix": "hl", "name": "花蓮縣", "region": "east"},
    {"id": "taitung", "prefix": "tt", "name": "台東縣", "region": "east"},
    # 離島地區 (3)
    {"id": "penghu", "prefix": "ph", "name": "澎湖縣", "region": "islands"},
    {"id": "kinmen", "prefix": "km", "name": "金門縣", "region": "islands"},
    {"id": "lienchiang", "prefix": "lc", "name": "連江縣", "region": "islands"},
]

CITY_SPEC_BY_ID: dict[str, dict[str, Any]] = {spec["id"]: spec for spec in CITY_SPECS}


def build_city_spots(
    city_id: str,
    outdoor_entries: list[SpotTuple],
    indoor_entries: list[SpotTuple],
) -> list[dict[str, Any]]:
    """Expand compact regional spot tuples into standard SpotItem dicts."""
    spec = CITY_SPEC_BY_ID[city_id]
    prefix = spec["prefix"]
    city_name = spec["name"]
    results: list[dict[str, Any]] = []

    for mode, mode_code, entries in (
        ("outdoor", "out", outdoor_entries),
        ("indoor", "in", indoor_entries),
    ):
        for entry in entries:
            (
                idx_suffix,
                name,
                district,
                category,
                duration,
                best_time,
                summary,
                highlight,
                transit,
                weather_tip,
                nearby_food,
                image_key,
            ) = entry
            image_url, image_desc = IMAGE_MAP[image_key]
            results.append(
                {
                    "id": f"{prefix}-{mode_code}-{idx_suffix}",
                    "cityId": city_id,
                    "cityName": city_name,
                    "mode": mode,
                    "name": name,
                    "district": district,
                    "category": category,
                    "duration": duration,
                    "bestTime": best_time,
                    "summary": summary,
                    "highlight": highlight,
                    "transit": transit,
                    "weatherTip": weather_tip,
                    "nearbyFood": nearby_food,
                    "imageUrl": image_url,
                    "imageAlt": f"{city_name}{name}（{image_desc}）",
                }
            )
    return results
