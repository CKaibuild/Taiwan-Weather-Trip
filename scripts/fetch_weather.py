"""Fetch latest 36-hour weather forecast for all 22 counties/cities in Taiwan from CWA API.

Reads CWA_API_KEY from environment variables (or local .env via python-dotenv),
calls CWA F-C0032-001 OpenData API, and writes UTF-8 JSON to public/weather.json.
"""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import requests
from dotenv import load_dotenv

API_URL = "https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-C0032-001"
EXPECTED_CITY_COUNT = 22
EXPECTED_PERIOD_COUNT = 3
TAIWAN_TZ = timezone(timedelta(hours=8))

PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV_PATH = PROJECT_ROOT / ".env"
OUTPUT_PATH = PROJECT_ROOT / "public" / "weather.json"

# Standard north-to-south, east, and offshore island ordering for clean JSON output.
CITY_ORDER = [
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


def configure_console_encoding() -> None:
    """Avoid UnicodeEncodeError when printing Traditional Chinese on Windows."""
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8")
            except Exception:
                pass


def load_api_key() -> str:
    """Load CWA_API_KEY from .env (if present) and process environment."""
    load_dotenv(dotenv_path=ENV_PATH)
    api_key = os.getenv("CWA_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "找不到環境變數 CWA_API_KEY。請在專案根目錄的 .env 檔案或系統環境變數中設定中央氣象署授權碼。"
        )
    return api_key


def fetch_cwa_forecast(api_key: str) -> dict[str, Any]:
    """Call CWA F-C0032-001 API for all 22 Taiwan counties/cities."""
    response = requests.get(
        API_URL,
        params={"Authorization": api_key},
        timeout=20,
    )
    response.raise_for_status()
    payload = response.json()

    if str(payload.get("success", "")).lower() != "true":
        raise RuntimeError("中央氣象署 API 回傳失敗（success != true）。")

    return payload


def parse_location_weather(location: dict[str, Any], updated_at: str) -> dict[str, Any]:
    """Extract Wx, PoP, MinT, MaxT for all 3 12-hour forecast periods (time[0..2])."""
    location_name = str(location.get("locationName", "")).strip()
    if not location_name:
        raise ValueError("API 資料中存在缺少 locationName 的項目。")

    element_times: dict[str, list[dict[str, Any]]] = {}
    for element in location.get("weatherElement", []):
        name = element.get("elementName")
        times = element.get("time") or []
        if name and isinstance(times, list) and times:
            element_times[name] = times

    required_elements = ("Wx", "PoP", "MinT", "MaxT")
    missing = [key for key in required_elements if key not in element_times]
    if missing:
        raise ValueError(f"{location_name} 缺少必要天氣欄位：{', '.join(missing)}")

    available_periods = min(len(element_times[key]) for key in required_elements)
    if available_periods < EXPECTED_PERIOD_COUNT:
        raise ValueError(
            f"{location_name} 預報時段不足：預期 {EXPECTED_PERIOD_COUNT} 個，實際僅 {available_periods} 個。"
        )

    periods: list[dict[str, Any]] = []
    for idx in range(EXPECTED_PERIOD_COUNT):
        wx_slot = element_times["Wx"][idx]
        pop_slot = element_times["PoP"][idx]
        mint_slot = element_times["MinT"][idx]
        maxt_slot = element_times["MaxT"][idx]
        periods.append(
            {
                "startTime": str(wx_slot.get("startTime", "")),
                "endTime": str(wx_slot.get("endTime", "")),
                "wx": str(wx_slot["parameter"]["parameterName"]).strip(),
                "pop": int(pop_slot["parameter"]["parameterName"]),
                "minT": int(mint_slot["parameter"]["parameterName"]),
                "maxT": int(maxt_slot["parameter"]["parameterName"]),
            }
        )

    first = periods[0]
    return {
        "locationName": location_name,
        "wx": first["wx"],
        "pop": first["pop"],
        "minT": first["minT"],
        "maxT": first["maxT"],
        "startTime": first["startTime"],
        "endTime": first["endTime"],
        "updatedAt": updated_at,
        "periods": periods,
    }


def build_weather_dataset(payload: dict[str, Any]) -> dict[str, Any]:
    """Transform raw CWA API payload into the frontend-ready weather.json structure."""
    records = payload.get("records") or {}
    locations = records.get("location") or []
    if not isinstance(locations, list) or not locations:
        raise RuntimeError("中央氣象署 API 未回傳任何縣市天氣資料。")

    updated_at = datetime.now(TAIWAN_TZ).isoformat(timespec="seconds")

    parsed_by_city: dict[str, dict[str, Any]] = {}
    for location in locations:
        city_weather = parse_location_weather(location, updated_at)
        parsed_by_city[city_weather["locationName"]] = city_weather

    ordered_cities: dict[str, dict[str, Any]] = {}
    for city_name in CITY_ORDER:
        if city_name in parsed_by_city:
            ordered_cities[city_name] = parsed_by_city[city_name]
    for city_name in sorted(parsed_by_city):
        if city_name not in ordered_cities:
            ordered_cities[city_name] = parsed_by_city[city_name]

    if len(ordered_cities) != EXPECTED_CITY_COUNT:
        raise RuntimeError(
            f"預期取得 {EXPECTED_CITY_COUNT} 個縣市資料，但實際取得 {len(ordered_cities)} 個。"
        )

    dataset_description = str(records.get("datasetDescription") or "三十六小時天氣預報").strip()

    return {
        "updatedAt": updated_at,
        "source": f"中央氣象署 F-C0032-001 {dataset_description}",
        "totalCities": len(ordered_cities),
        "cities": ordered_cities,
    }


def write_weather_json(dataset: dict[str, Any], output_path: Path = OUTPUT_PATH) -> None:
    """Write weather dataset to UTF-8 JSON file, creating parent directories if needed."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8", newline="\n") as fp:
        json.dump(dataset, fp, ensure_ascii=False, indent=2)
        fp.write("\n")


def main() -> int:
    configure_console_encoding()
    try:
        api_key = load_api_key()
        payload = fetch_cwa_forecast(api_key)
        dataset = build_weather_dataset(payload)
        write_weather_json(dataset)
    except requests.RequestException as exc:
        print(f"[錯誤] 呼叫中央氣象署 API 失敗：{exc.__class__.__name__}", file=sys.stderr)
        return 1
    except Exception as exc:
        print(f"[錯誤] {exc}", file=sys.stderr)
        return 1

    print(
        f"成功更新全台 {dataset['totalCities']} 縣市（每縣市 {EXPECTED_PERIOD_COUNT} 個 12 小時預報時段）"
        f" -> {OUTPUT_PATH}"
    )
    print(f"更新時間（台灣時間）：{dataset['updatedAt']}")
    for sample_city in ("臺北市", "臺中市", "高雄市", "花蓮縣"):
        item = dataset["cities"].get(sample_city)
        if item:
            period_summary = " ／ ".join(
                f"{p['pop']}%({p['minT']}–{p['maxT']}°C)" for p in item.get("periods", [])
            )
            print(f"  - {sample_city}：{item['wx']}｜3 時段：{period_summary}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
