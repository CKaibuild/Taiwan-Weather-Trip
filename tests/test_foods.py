"""Unit tests validating public/foods.json and scripts/build_foods.py integrity."""

from __future__ import annotations

import json
import unittest
from collections import Counter, defaultdict

from scripts import build_foods as bf
from scripts.foods_parts.common import VALID_MEAL_TIMES, VALID_WEATHER_TYPES


class TestFoodsDataset(unittest.TestCase):
    def test_foods_json_covers_all_22_cities_and_aligns_with_spots_and_weather(self) -> None:
        self.assertTrue(bf.OUTPUT_PATH.is_file(), "public/foods.json 必須存在")

        foods_payload = json.loads(bf.OUTPUT_PATH.read_text(encoding="utf-8"))
        spots_payload = json.loads(bf.SPOTS_PATH.read_text(encoding="utf-8"))
        weather_payload = json.loads(bf.WEATHER_V2_PATH.read_text(encoding="utf-8"))

        foods = foods_payload["foods"]
        self.assertEqual(foods_payload["totalCities"], 22)
        self.assertEqual(foods_payload["totalFoods"], len(foods))

        food_cities = {item["city"] for item in foods}
        spot_cities = {item["cityName"] for item in spots_payload["spots"]}
        weather_cities = set(weather_payload["cities"].keys())

        self.assertEqual(len(food_cities), 22)
        self.assertEqual(food_cities, spot_cities)
        self.assertEqual(food_cities, weather_cities)

    def test_required_fields_unique_ids_and_valid_enums(self) -> None:
        foods_payload = json.loads(bf.OUTPUT_PATH.read_text(encoding="utf-8"))
        foods = foods_payload["foods"]

        # Re-run strict builder validation on loaded JSON
        bf.validate_foods(foods)

        ids = [item["id"] for item in foods]
        self.assertEqual(len(ids), len(set(ids)), "美食 ID 不可重複")

        counts = Counter(item["city"] for item in foods)
        for city, count in counts.items():
            self.assertGreaterEqual(count, 8, f"{city} 至少需收錄 8 筆美食")
            self.assertLessEqual(count, 12, f"{city} 最多收錄 12 筆美食")

        for item in foods:
            for key in ("id", "name", "city", "district", "weatherType", "category", "description", "mapQuery"):
                self.assertIn(key, item)
                self.assertIsInstance(item[key], str)
                self.assertTrue(item[key].strip(), f"{item['id']} 欄位 {key} 不可為空")
            self.assertIn(item["weatherType"], VALID_WEATHER_TYPES)
            self.assertIsInstance(item["mealTime"], list)
            self.assertGreater(len(item["mealTime"]), 0)
            for tag in item["mealTime"]:
                self.assertIn(tag, VALID_MEAL_TIMES)

    def test_each_city_supports_sunny_and_rainy_day_trip_slots(self) -> None:
        """Ensure every city has indoor lunch/afternoon/dinner plus outdoor/night_market options."""
        foods_payload = json.loads(bf.OUTPUT_PATH.read_text(encoding="utf-8"))
        by_city: dict[str, list[dict]] = defaultdict(list)
        for item in foods_payload["foods"]:
            by_city[item["city"]].append(item)

        for city, items in by_city.items():
            indoor_lunch = [f for f in items if f["weatherType"] == "indoor" and "lunch" in f["mealTime"]]
            indoor_tea = [f for f in items if f["weatherType"] == "indoor" and "afternoon_tea" in f["mealTime"]]
            indoor_dinner = [f for f in items if f["weatherType"] == "indoor" and "dinner" in f["mealTime"]]
            night_or_outdoor = [
                f for f in items if f["weatherType"] == "outdoor" or "night_market" in f["mealTime"]
            ]

            self.assertGreaterEqual(len(indoor_lunch), 2, f"{city} 需至少 2 間室內午餐")
            self.assertGreaterEqual(len(indoor_tea), 1, f"{city} 需至少 1 間室內下午茶／咖啡")
            self.assertGreaterEqual(len(indoor_dinner), 2, f"{city} 需至少 2 間室內晚餐")
            self.assertGreaterEqual(len(night_or_outdoor), 1, f"{city} 需至少 1 筆夜市或戶外美食")

    def test_validator_rejects_duplicate_id_and_invalid_weather_type(self) -> None:
        foods = bf.collect_all_foods()
        dup = [dict(foods[0]), dict(foods[0])]
        with self.assertRaises(ValueError):
            bf.validate_foods(dup)

        bad_weather = [dict(item) for item in foods]
        bad_weather[0]["weatherType"] = "semi-outdoor"
        with self.assertRaises(ValueError):
            bf.validate_foods(bad_weather)


if __name__ == "__main__":
    unittest.main()
