"""Unit tests for scripts/fetch_weather.py (V2 Phase 1 dual CWA API pipeline).

All tests run completely offline using unittest.mock and validate:
- Dual API fetching & merging (F-D0047-089 3-day 3h + F-D0047-091 1-week 12h)
- PascalCase JSON parsing with Chinese ElementName values
- Defensive null conversion for empty strings, '-', and missing fields
- 22-city '台/臺' normalization aligned directly against public/spots.json
"""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from unittest import mock

from scripts import fetch_weather as fw

CWA_22_CITIES = [
    "基隆市",
    "臺北市",
    "新北市",
    "桃園市",
    "新竹市",
    "新竹縣",
    "苗栗縣",
    "臺中市",
    "彰化縣",
    "南投縣",
    "雲林縣",
    "嘉義市",
    "嘉義縣",
    "臺南市",
    "高雄市",
    "屏東縣",
    "宜蘭縣",
    "花蓮縣",
    "臺東縣",
    "澎湖縣",
    "金門縣",
    "連江縣",
]


def _make_3h_location(
    city_name: str,
    base_date: datetime,
    *,
    inject_missing: bool = False,
) -> dict[str, Any]:
    """Build a realistic PascalCase F-D0047-089 location entry covering 3 days."""
    wx_times: list[dict[str, Any]] = []
    temp_times: list[dict[str, Any]] = []
    pop_times: list[dict[str, Any]] = []

    for day_offset in range(3):
        day_start = base_date + timedelta(days=day_offset)
        for hour in (0, 3, 6, 9, 12, 15, 18, 21):
            start_dt = day_start.replace(hour=hour, minute=0, second=0)
            end_dt = start_dt + timedelta(hours=3)
            start_iso = fw.format_tw_iso(start_dt)
            end_iso = fw.format_tw_iso(end_dt)

            is_missing_slot = inject_missing and day_offset == 1 and hour == 12
            is_dash_slot = inject_missing and day_offset == 1 and hour == 15

            wx_label = "陰短暫雨" if (day_offset == 0 and hour >= 12) else "多雲時晴"
            wx_times.append(
                {
                    "StartTime": start_iso,
                    "EndTime": end_iso,
                    "ElementValue": [{"Weather": "" if is_missing_slot else wx_label, "WeatherCode": "03"}],
                }
            )

            temp_val: Any = str(16 + day_offset + (hour // 6))
            if is_missing_slot:
                temp_val = ""
            elif is_dash_slot:
                temp_val = "-"
            temp_times.append(
                {
                    "DataTime": start_iso,
                    "ElementValue": [{"Temperature": temp_val}],
                }
            )

            pop_val: Any = "60" if (day_offset == 0 and hour >= 12) else "20"
            if is_missing_slot:
                pop_val = ""
            elif is_dash_slot:
                pop_val = "-"
            pop_times.append(
                {
                    "StartTime": start_iso,
                    "EndTime": end_iso,
                    "ElementValue": [{"ProbabilityOfPrecipitation": pop_val}],
                }
            )

    return {
        "LocationName": city_name,
        "WeatherElement": [
            {"ElementName": "天氣現象", "Time": wx_times},
            {"ElementName": "溫度", "Time": temp_times},
            {"ElementName": "3小時降雨機率", "Time": pop_times},
        ],
    }


def _make_12h_location(
    city_name: str,
    base_date: datetime,
    *,
    inject_missing_tail: bool = False,
) -> dict[str, Any]:
    """Build a realistic PascalCase F-D0047-091 location entry covering 7 days."""
    wx_times: list[dict[str, Any]] = []
    max_t_times: list[dict[str, Any]] = []
    min_t_times: list[dict[str, Any]] = []
    pop_times: list[dict[str, Any]] = []

    for day_offset in range(7):
        day_base = base_date + timedelta(days=day_offset)
        # Day period: 06:00-18:00, Night period: 18:00-06:00(+1d)
        intervals = [
            (day_base.replace(hour=6, minute=0, second=0), day_base.replace(hour=18, minute=0, second=0), True),
            (
                day_base.replace(hour=18, minute=0, second=0),
                (day_base + timedelta(days=1)).replace(hour=6, minute=0, second=0),
                False,
            ),
        ]
        for start_dt, end_dt, is_day in intervals:
            start_iso = fw.format_tw_iso(start_dt)
            end_iso = fw.format_tw_iso(end_dt)

            wx_val = "晴時多雲" if is_day else "多雲"
            if day_offset == 4:
                wx_val = "陰短暫雨"

            # CWA F-D0047-091 frequently returns '-' or '' for PoP on days 4..7
            if inject_missing_tail and day_offset >= 5:
                pop_val: Any = "-" if is_day else ""
            else:
                pop_val = "70" if day_offset == 4 else ("10" if is_day else "20")

            min_val: Any = "-" if (inject_missing_tail and day_offset == 6 and not is_day) else str(15 + day_offset)
            max_val: Any = str(21 + day_offset) if is_day else str(18 + day_offset)

            wx_times.append(
                {
                    "StartTime": start_iso,
                    "EndTime": end_iso,
                    "ElementValue": [{"Weather": wx_val, "WeatherCode": "02"}],
                }
            )
            max_t_times.append(
                {
                    "StartTime": start_iso,
                    "EndTime": end_iso,
                    "ElementValue": [{"MaxTemperature": max_val}],
                }
            )
            min_t_times.append(
                {
                    "StartTime": start_iso,
                    "EndTime": end_iso,
                    "ElementValue": [{"MinTemperature": min_val}],
                }
            )
            pop_times.append(
                {
                    "StartTime": start_iso,
                    "EndTime": end_iso,
                    "ElementValue": [{"ProbabilityOfPrecipitation": pop_val}],
                }
            )

    return {
        "LocationName": city_name,
        "WeatherElement": [
            {"ElementName": "天氣現象", "Time": wx_times},
            {"ElementName": "最高溫度", "Time": max_t_times},
            {"ElementName": "最低溫度", "Time": min_t_times},
            {"ElementName": "12小時降雨機率", "Time": pop_times},
        ],
    }


def _make_dual_payloads(
    base_date: datetime | None = None,
    *,
    inject_missing: bool = False,
) -> tuple[dict[str, Any], dict[str, Any]]:
    # 2026-12-25 is Friday -> Day 1 (12/26) is Saturday, Day 2 (12/27) is Sunday
    base = base_date or datetime(2026, 12, 25, 0, 0, 0, tzinfo=fw.TAIWAN_TZ)
    payload_3h = {
        "success": "true",
        "records": {
            "Locations": [
                {
                    "DatasetDescription": "臺灣各縣市天氣預報資料及未來3天天氣預報",
                    "Location": [
                        _make_3h_location(city, base, inject_missing=(inject_missing and city == "臺北市"))
                        for city in CWA_22_CITIES
                    ],
                }
            ]
        },
    }
    payload_12h = {
        "success": "true",
        "records": {
            "Locations": [
                {
                    "DatasetDescription": "臺灣各縣市天氣預報資料及未來1週天氣預報",
                    "Location": [
                        _make_12h_location(city, base, inject_missing_tail=(inject_missing and city == "臺北市"))
                        for city in CWA_22_CITIES
                    ],
                }
            ]
        },
    }
    return payload_3h, payload_12h


class TestFetchWeatherV2(unittest.TestCase):
    def test_dual_api_merge_7_days_structure(self) -> None:
        payload_3h, payload_12h = _make_dual_payloads()
        dataset = fw.build_weather_v2_dataset(
            payload_3h,
            payload_12h,
            updated_at="2026-12-25T10:00:00+08:00",
        )

        self.assertEqual(dataset["updatedAt"], "2026-12-25T10:00:00+08:00")
        self.assertEqual(dataset["totalCities"], 22)
        self.assertIn("台北市", dataset["cities"])
        self.assertNotIn("臺北市", dataset["cities"])

        taipei = dataset["cities"]["台北市"]
        self.assertEqual(taipei["locationName"], "台北市")
        days = taipei["days"]
        self.assertEqual(len(days), 7)

        # Days 0..2: 3h granularity with slots
        self.assertEqual(days[0]["date"], "2026-12-25")
        self.assertEqual(days[0]["weekday"], "週五")
        self.assertFalse(days[0]["isWeekend"])
        self.assertEqual(days[0]["granularity"], "3h")
        self.assertIn("slots", days[0])
        self.assertNotIn("periods", days[0])
        self.assertEqual(len(days[0]["slots"]), 8)
        self.assertEqual(days[0]["slots"][2]["label"], "06-09")
        self.assertEqual(days[0]["slots"][-1]["label"], "21-00")
        self.assertEqual(days[0]["maxPop"], 60)
        self.assertEqual(days[0]["summaryWx"], "陰短暫雨")

        # Weekend flags for Saturday (12/26) and Sunday (12/27)
        self.assertEqual(days[1]["weekday"], "週六")
        self.assertTrue(days[1]["isWeekend"])
        self.assertEqual(days[1]["granularity"], "3h")
        self.assertEqual(days[2]["weekday"], "週日")
        self.assertTrue(days[2]["isWeekend"])
        self.assertEqual(days[2]["granularity"], "3h")

        # Days 3..6: 12h granularity with day/night periods
        for idx in range(3, 7):
            day = days[idx]
            self.assertEqual(day["granularity"], "12h")
            self.assertIn("periods", day)
            self.assertNotIn("slots", day)
            self.assertIsNotNone(day["periods"]["day"])
            self.assertIsNotNone(day["periods"]["night"])
            self.assertIn("minTemp", day["periods"]["day"])
            self.assertIn("maxTemp", day["periods"]["day"])
            self.assertIn("pop", day["periods"]["day"])
            self.assertIn("wx", day["periods"]["day"])

        # Day 4 (2026-12-29) had 70% rain
        self.assertEqual(days[4]["maxPop"], 70)
        self.assertEqual(days[4]["summaryWx"], "陰短暫雨")

    def test_missing_and_dash_values_convert_safely_to_none(self) -> None:
        self.assertIsNone(fw.safe_parse_int(""))
        self.assertIsNone(fw.safe_parse_int("-"))
        self.assertIsNone(fw.safe_parse_int("  --  "))
        self.assertIsNone(fw.safe_parse_int(None))
        self.assertIsNone(fw.safe_parse_pop("-"))
        self.assertEqual(fw.safe_parse_pop("120%"), 100)
        self.assertEqual(fw.safe_parse_pop("-5"), 0)

        payload_3h, payload_12h = _make_dual_payloads(inject_missing=True)
        dataset = fw.build_weather_v2_dataset(
            payload_3h,
            payload_12h,
            updated_at="2026-12-25T10:00:00+08:00",
        )
        taipei_days = dataset["cities"]["台北市"]["days"]

        # Day 1 slots at 12-15 (empty string) and 15-18 (dash '-')
        slot_12 = next(s for s in taipei_days[1]["slots"] if s["label"] == "12-15")
        slot_15 = next(s for s in taipei_days[1]["slots"] if s["label"] == "15-18")
        self.assertIsNone(slot_12["temp"])
        self.assertIsNone(slot_12["pop"])
        self.assertEqual(slot_12["wx"], "多雲")  # fallback string for empty wx
        self.assertIsNone(slot_15["temp"])
        self.assertIsNone(slot_15["pop"])

        # Days 5 and 6 had '-' and '' for 12h PoP -> maxPop must be None, not crash
        self.assertIsNone(taipei_days[5]["periods"]["day"]["pop"])
        self.assertIsNone(taipei_days[5]["periods"]["night"]["pop"])
        self.assertIsNone(taipei_days[5]["maxPop"])

        # Day 6 night had '-' for MinTemperature -> minTemp is None on night period
        self.assertIsNone(taipei_days[6]["periods"]["night"]["minTemp"])
        self.assertIsNotNone(taipei_days[6]["minTemp"])

    def test_all_22_cities_align_with_spots_json(self) -> None:
        spots_payload = json.loads(fw.SPOTS_PATH.read_text(encoding="utf-8"))
        spots_cities = {item["cityName"] for item in spots_payload["spots"]}
        self.assertEqual(len(spots_cities), 22)

        payload_3h, payload_12h = _make_dual_payloads()
        dataset = fw.build_weather_v2_dataset(payload_3h, payload_12h)
        weather_cities = set(dataset["cities"].keys())

        self.assertEqual(weather_cities, spots_cities)
        self.assertEqual(list(dataset["cities"].keys()), fw.CITY_ORDER)

    def test_six_hour_pop_interval_maps_onto_three_hour_slots(self) -> None:
        base = datetime(2026, 12, 25, 6, 0, 0, tzinfo=fw.TAIWAN_TZ)
        location = {
            "LocationName": "臺北市",
            "WeatherElement": [
                {
                    "ElementName": "天氣現象",
                    "Time": [
                        {
                            "StartTime": fw.format_tw_iso(base),
                            "EndTime": fw.format_tw_iso(base + timedelta(hours=3)),
                            "ElementValue": [{"Weather": "多雲"}],
                        },
                        {
                            "StartTime": fw.format_tw_iso(base + timedelta(hours=3)),
                            "EndTime": fw.format_tw_iso(base + timedelta(hours=6)),
                            "ElementValue": [{"Weather": "多雲短暫雨"}],
                        },
                    ],
                },
                {
                    "ElementName": "溫度",
                    "Time": [
                        {"DataTime": fw.format_tw_iso(base), "ElementValue": [{"Temperature": "19"}]},
                        {"DataTime": fw.format_tw_iso(base + timedelta(hours=3)), "ElementValue": [{"Temperature": "21"}]},
                    ],
                },
                {
                    "ElementName": "6小時降雨機率",
                    "Time": [
                        {
                            "StartTime": fw.format_tw_iso(base),
                            "EndTime": fw.format_tw_iso(base + timedelta(hours=6)),
                            "ElementValue": [{"ProbabilityOfPrecipitation": "50"}],
                        }
                    ],
                },
            ],
        }

        slots_by_date = fw._parse_city_3h_slots(location)
        slots = slots_by_date["2026-12-25"]
        self.assertEqual(len(slots), 2)
        self.assertEqual(slots[0]["pop"], 50)
        self.assertEqual(slots[1]["pop"], 50)

    def test_fetch_dual_and_main_with_mock_no_network(self) -> None:
        payload_3h, payload_12h = _make_dual_payloads(inject_missing=True)

        def fake_fetch(url: str, api_key: str, timeout: int = 25) -> dict[str, Any]:
            self.assertEqual(api_key, "TEST-KEY-ONLY")
            if url == fw.API_3H_URL:
                return payload_3h
            if url == fw.API_12H_URL:
                return payload_12h
            raise AssertionError(f"Unexpected URL: {url}")

        with tempfile.TemporaryDirectory() as tmpdir:
            out_file = Path(tmpdir) / "weather_v2.json"
            with (
                mock.patch.dict(os.environ, {"CWA_API_KEY": "TEST-KEY-ONLY"}, clear=False),
                mock.patch.object(fw, "fetch_cwa_endpoint", side_effect=fake_fetch) as mock_fetch,
                mock.patch.object(fw, "OUTPUT_PATH", out_file),
            ):
                exit_code = fw.main()

            self.assertEqual(exit_code, 0)
            self.assertEqual(mock_fetch.call_count, 2)
            self.assertTrue(out_file.is_file())

            written = json.loads(out_file.read_text(encoding="utf-8"))
            self.assertEqual(written["totalCities"], 22)
            self.assertEqual(len(written["cities"]["台北市"]["days"]), 7)
            self.assertIsNone(written["cities"]["台北市"]["days"][5]["maxPop"])

    def test_missing_api_key_and_incomplete_cities_raise(self) -> None:
        with (
            mock.patch.dict(os.environ, {"CWA_API_KEY": ""}, clear=False),
            mock.patch.object(fw, "load_dotenv", None),
            mock.patch.object(fw, "_load_dotenv_fallback", lambda _p: None),
        ):
            with self.assertRaises(RuntimeError):
                fw.load_api_key()

        partial_3h = {
            "success": "true",
            "records": {"Locations": [{"Location": [_make_3h_location("臺北市", datetime(2026, 12, 25, tzinfo=fw.TAIWAN_TZ))]}]},
        }
        partial_12h = {"success": "true", "records": {"Locations": [{"Location": []}]}}
        with self.assertRaises(RuntimeError):
            fw.build_weather_v2_dataset(partial_3h, partial_12h)

    def test_taiwan_national_holidays_classified_as_holidays(self) -> None:
        # 2026-12-29 (Tue) through 2027-01-04 (Mon) includes 2027-01-01 (Fri, 元旦)
        base = datetime(2026, 12, 29, 0, 0, 0, tzinfo=fw.TAIWAN_TZ)
        payload_3h, payload_12h = _make_dual_payloads(base_date=base)
        dataset = fw.build_weather_v2_dataset(payload_3h, payload_12h)
        days = dataset["cities"]["台北市"]["days"]

        # 2026-12-29 (Tue): regular weekday
        self.assertEqual(days[0]["date"], "2026-12-29")
        self.assertFalse(days[0]["isWeekend"])
        self.assertFalse(days[0]["isHoliday"])
        self.assertIsNone(days[0]["holidayName"])

        # 2027-01-01 (Fri): 元旦 national holiday -> isHoliday=True even though Friday
        jan1 = next(d for d in days if d["date"] == "2027-01-01")
        self.assertEqual(jan1["weekday"], "週五")
        self.assertFalse(jan1["isWeekend"])
        self.assertTrue(jan1["isHoliday"])
        self.assertEqual(jan1["holidayName"], "元旦")

        # 2027-01-02 (Sat): regular weekend -> isHoliday=True, holidayName=None
        jan2 = next(d for d in days if d["date"] == "2027-01-02")
        self.assertTrue(jan2["isWeekend"])
        self.assertTrue(jan2["isHoliday"])
        self.assertIsNone(jan2["holidayName"])

        # 2026-12-25 (Fri, 行憲紀念日) & 2027-03-01 (Mon, 和平紀念日補假)
        self.assertEqual(fw.get_taiwan_holiday_name("2026-12-25"), "行憲紀念日")
        self.assertEqual(fw.get_taiwan_holiday_name("2027-03-01"), "和平紀念日補假")
        self.assertEqual(fw.get_taiwan_holiday_name("2027-12-31"), "元旦補假")
        self.assertIsNone(fw.get_taiwan_holiday_name("2026-12-30"))

    def test_python_and_typescript_holiday_tables_match_exactly(self) -> None:
        ts_path = fw.PROJECT_ROOT / "src" / "data" / "taiwanHolidays.ts"
        ts_text = ts_path.read_text(encoding="utf-8")
        import re

        block_match = re.search(
            r"TAIWAN_NATIONAL_HOLIDAYS:\s*Record<string,\s*string>\s*=\s*\{(.*?)\};",
            ts_text,
            re.S,
        )
        self.assertIsNotNone(block_match)
        ts_entries = dict(
            re.findall(r"'(\d{4}-\d{2}-\d{2})':\s*'([^']+)'", block_match.group(1))
        )
        self.assertEqual(ts_entries, fw.TAIWAN_NATIONAL_HOLIDAYS)


if __name__ == "__main__":
    unittest.main()
